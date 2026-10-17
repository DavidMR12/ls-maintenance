// =============================================================
// Avenant V94 (§5, lot V94b) : stock Maintenance unique, pneus suivis un par un. Un lot de pneus peut être reçu
// provisoirement avec sa quantité totale et le statut « séries à compléter » : les unités sans numéro de série ne sont
// ni disponibles, ni transférables, ni montables (elles n'existent pas dans le registre `pneus`) ; chaque numéro saisi
// crée la fiche du pneu. Relance quotidienne tant que des séries manquent. Aucune dépendance Firebase.
// Réponse de David (17/10/2026) : les lots sont reçus par les superviseurs, les responsables des opérations et le
// coordinateur (et le responsable Maintenance, la Direction, le support).
// =============================================================
import { normaliserSerie, cleSerie } from "../caisse/pneus.js";
import { HORS_SITE } from "../operations/index.js";

export const MAX_LOT = 500;
export const ORIGINES_LOT = { manuel: "Réception sur site", demande: "Demande d'achat", reprise: "Reprise du stock pièces", caisse: "Réception Caisse (avant V94)" };
export const QUALITES_LOT = ["Neuf", "Occasion", "Rechapé"];
const texte = (s, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Peut recevoir un lot / compléter les séries sur ce site */
export function peutReceptionnerLot(u, cfg, site) {
  if (!u?.uid) return false;
  if (u.support || u.roleCaisse === "DG" || u.roleMaintenance === "responsable") return true;
  const dans = (l) => (l || []).some((x) => x.uid === u.uid);
  if (dans(cfg?.responsables) || dans(cfg?.coordinateurs) || dans(cfg?.maintenance)) return true;
  return (cfg?.superviseurs || []).some((s) => s.uid === u.uid && (site === HORS_SITE ? s.horsSite : (s.sites || []).includes(site)));
}
/** Destinataires de la relance d'un site : superviseurs du site, responsables des opérations, coordinateur, responsable Maintenance */
export const destinatairesLots = (cfg, site) => [...new Set([
  ...(cfg?.superviseurs || []).filter((s) => (site === HORS_SITE ? s.horsSite : (s.sites || []).includes(site))).map((s) => s.uid),
  ...(cfg?.responsables || []).map((x) => x.uid), ...(cfg?.coordinateurs || []).map((x) => x.uid), ...(cfg?.maintenance || []).map((x) => x.uid),
].filter(Boolean))];

/** En-tête d'un lot reçu (quantité totale, sans numéros de série obligatoires) */
export function nettoyerLot(v) {
  const qte = parseInt(v?.qte, 10);
  return {
    site: texte(v?.site, 60), qte: Number.isFinite(qte) ? qte : 0, marque: texte(v?.marque, 40).toUpperCase(), dim: texte(v?.dim, 40),
    qual: QUALITES_LOT.includes(v?.qual) ? v.qual : "Neuf", fournisseur: texte(v?.fournisseur, 80), fact: texte(v?.fact, 60),
    pu: Math.max(0, Math.round(Number(v?.pu) || 0)), date: texte(v?.date, 10), note: texte(v?.note, 300),
  };
}
export function controlerLot(l) {
  const pb = [];
  if (!l.site) pb.push("Choisir le site de réception.");
  if (!(l.qte > 0)) pb.push("Indiquer la quantité reçue.");
  if (l.qte > MAX_LOT) pb.push(`${MAX_LOT} pneus au plus par lot.`);
  if (!l.dim) pb.push("Indiquer la dimension des pneus.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date)) pb.push("Indiquer la date de réception.");
  return pb;
}

/** Avancement d'un lot : reçus, identifiés (avec n° de série), reste à compléter, statut */
export function etatLot(lot) {
  const recus = Number(lot?.qte) || 0;
  const identifies = (lot?.series || []).length;
  const reste = Math.max(0, recus - identifies);
  return { recus, identifies, reste, statut: reste > 0 ? "series_a_completer" : "complet" };
}

/**
 * Ajout de numéros de série à un lot : chaque numéro devient une fiche du registre (statut STOCK sur le site du lot).
 * Refus : numéro trop court, en double dans la saisie, déjà connu du registre, ou plus de numéros que de pneus restants.
 * Renvoie { pneus: [fiche], series: [numéros ajoutés] } ; lève une Error sinon.
 */
export function ajouterSeries(lot, saisie = [], existants = {}, { now, par } = {}) {
  const { reste } = etatLot(lot);
  if (!reste) throw new Error("Toutes les séries de ce lot sont déjà enregistrées.");
  const series = (Array.isArray(saisie) ? saisie : []).map(normaliserSerie).filter(Boolean);
  if (!series.length) throw new Error("Saisir au moins un numéro de série.");
  if (series.length > reste) throw new Error(`Trop de numéros : il reste ${reste} pneu(s) à identifier dans ce lot.`);
  const vus = new Set();
  for (const s of series) {
    const k = cleSerie(s);
    if (s.length < 4) throw new Error(`N° de série trop court : ${s}`);
    if (vus.has(k)) throw new Error(`N° saisi deux fois : ${s}`);
    if (existants[k]) throw new Error(`Le pneu ${s} existe déjà dans le registre.`);
    vus.add(k);
  }
  const date = new Date(now ?? Date.now()).toISOString().slice(0, 10);
  const pneus = series.map((s) => ({
    serial: s, cle: cleSerie(s), marque: lot.marque || "", dimension: lot.dim || "", etat: lot.qual === "Occasion" ? "OCCASION" : lot.qual === "Rechapé" ? "RECHAPE" : "NEUF",
    sculpture: null, location: "STOCK", immat: "", position: "", lieu: lot.site, pu: lot.pu || 0, lot: lot.num, fournisseur: lot.fournisseur || "", fact: lot.fact || "",
    dateAchat: lot.date || date, dateEntree: date, note: "", creePar: par || null, createdAt: now ?? Date.now(),
  }));
  return { pneus, series };
}

/** Lot reconstitué à partir d'un article du stock pièces qui contenait des pneus (reprise contrôlée) */
export function lotDeReprise(article, { date, motif }) {
  const t = String(article?.part || "");
  const dim = (t.match(/\d{2,3}\s*\/\s*\d{2}\s*R?\s*\d{2}(?:[.,]\d)?|\d{2}(?:[.,]\d{1,2})?\s*R\s*\d{2}(?:[.,]\d)?/i) || [""])[0].replace(/\s+/g, "");
  return nettoyerLot({ site: article?.site, qte: Math.floor(Number(article?.quantity) || 0), dim: dim || t, marque: "", qual: "Neuf", fournisseur: article?.fournisseur || "",
    pu: article?.prix_unitaire || 0, date, note: `Reprise du stock pièces (${t}) : ${motif}` });
}

/** Lots incomplets regroupés par site pour la relance quotidienne */
export function relancesSeries(lots = []) {
  const parSite = {};
  for (const l of lots) {
    const e = etatLot(l);
    if (e.statut !== "series_a_completer") continue;
    (parSite[l.site || "?"] ||= []).push({ num: l.num, ...e });
  }
  return Object.entries(parSite).map(([site, liste]) => ({
    site, lots: liste, reste: liste.reduce((s, x) => s + x.reste, 0),
    texte: liste.map((x) => `lot ${x.num} : ${x.recus} reçus, ${x.identifies} identifiés, ${x.reste} à compléter`).join(" ; "),
  }));
}
