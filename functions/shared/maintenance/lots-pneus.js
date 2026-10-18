// =============================================================
// Avenant V94 (§5, lot V94b) : stock Maintenance unique, pneus suivis un par un. Un lot de pneus peut être reçu
// provisoirement avec sa quantité totale et le statut « séries à compléter » : les unités sans numéro de série ne sont
// ni disponibles, ni transférables, ni montables (elles n'existent pas dans le registre `pneus`) ; chaque numéro saisi
// crée la fiche du pneu. Relance quotidienne tant que des séries manquent. Aucune dépendance Firebase.
// Réponse de David (17/10/2026) : les lots sont reçus par les superviseurs, les responsables des opérations et le
// coordinateur (et le responsable Maintenance, la Direction, le support).
// =============================================================
import { normaliserSerie, cleSerie, plusieursSeries, extraireSeries, MESSAGE_UNE_SERIE } from "../caisse/pneus.js";
import { HORS_SITE } from "../operations/index.js";
import { estCodePosition } from "./schema-pneus.js";

export const MAX_LOT = 500;
export const ORIGINES_LOT = { manuel: "Réception sur site", demande: "Demande d'achat", reprise: "Reprise du stock pièces", correction: "Correction d'une saisie", caisse: "Réception Caisse (avant V94)" };
export const QUALITES_LOT = ["Neuf", "Occasion", "Rechapé"];
const texte = (s, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Peut recevoir un lot / compléter les séries sur ce site */
export function peutReceptionnerLot(u, cfg, site) {
  if (!u?.uid) return false;
  if (u.support || u.roleCaisse === "DG" || u.roleMaintenance === "responsable") return true;
  const dans = (l) => (l || []).some((x) => x.uid === u.uid);
  if (dans(cfg?.responsables) || dans(cfg?.coordinateurs) || dans(cfg?.maintenance)) return true;
  // Tout superviseur de la liste, sur tous les sites (décision du 18/10/2026)
  return (cfg?.superviseurs || []).some((s) => s.uid === u.uid);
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
 * Lignes saisies (demande de Léonie, 17/10/2026) : une ligne par pneu reçu = n° de série, camion affecté et position
 * choisie sur le schéma ; sans camion, le pneu reste « en attente » en stock sur le site. Accepte aussi une simple
 * liste de numéros. Lignes sans numéro ignorées (séries à compléter plus tard).
 */
export function nettoyerLignes(saisie = []) {
  return (Array.isArray(saisie) ? saisie : []).map((x) => (typeof x === "string" ? { serie: x } : x || {}))
    .map((x) => ({ serie: normaliserSerie(x.serie), immat: texte(x.immat, 30).toUpperCase(), position: texte(x.position, 6).toUpperCase() }))
    .filter((x) => x.serie);
}
/**
 * Poses demandées à la réception : position connue, camion et position ensemble, pas deux pneus sur la même position
 * (dans la saisie ou déjà montés : `occupes` = { "IMMAT|POS": série }). Renvoie la liste des problèmes.
 */
export function controlerPoses(lignes, occupes = {}) {
  const pb = []; const vues = new Set();
  for (const l of lignes) {
    if (!l.immat && !l.position) continue;
    if (!l.immat || !l.position) { pb.push(`${l.serie} : choisir le camion ET la position (ou laisser les deux vides : pneu en attente).`); continue; }
    if (!estCodePosition(l.position)) { pb.push(`${l.serie} : position inconnue (${l.position}).`); continue; }
    const k = `${l.immat}|${l.position}`;
    if (vues.has(k)) pb.push(`${l.immat} ${l.position} choisie pour deux pneus.`);
    else if (occupes[k]) pb.push(`${l.immat} ${l.position} : déjà occupée par le pneu ${occupes[k]} (le démonter d'abord dans Pneumatiques).`);
    vues.add(k);
  }
  return pb;
}

/**
 * Ajout de numéros de série à un lot : chaque numéro devient une fiche du registre, en stock sur le site du lot (en
 * attente) ou monté sur le camion et la position choisis. Refus : numéro trop court, en double dans la saisie, déjà
 * connu du registre, plus de numéros que de pneus restants, position invalide ou occupée.
 * Renvoie { pneus: [fiche], series: [numéros ajoutés] } ; lève une Error sinon.
 */
export function ajouterSeries(lot, saisie = [], existants = {}, { now, par, occupes = {} } = {}) {
  const { reste } = etatLot(lot);
  if (!reste) throw new Error("Toutes les séries de ce lot sont déjà enregistrées.");
  const lignes = nettoyerLignes(saisie);
  const series = lignes.map((l) => l.serie);
  if (!series.length) throw new Error("Saisir au moins un numéro de série.");
  if (series.length > reste) throw new Error(`Trop de numéros : il reste ${reste} pneu(s) à identifier dans ce lot.`);
  const vus = new Set();
  for (const s of series) {
    if (plusieursSeries(s)) throw new Error(MESSAGE_UNE_SERIE);
    const k = cleSerie(s);
    if (s.length < 4) throw new Error(`N° de série trop court : ${s}`);
    if (vus.has(k)) throw new Error(`N° saisi deux fois : ${s}`);
    if (existants[k]) throw new Error(`Le pneu ${s} existe déjà dans le registre.`);
    vus.add(k);
  }
  const poses = controlerPoses(lignes, occupes);
  if (poses.length) throw new Error(poses[0]);
  const date = new Date(now ?? Date.now()).toISOString().slice(0, 10);
  const pneus = lignes.map((l) => ({
    serial: l.serie, cle: cleSerie(l.serie), marque: lot.marque || "", dimension: lot.dim || "", etat: lot.qual === "Occasion" ? "OCCASION" : lot.qual === "Rechapé" ? "RECHAPE" : "NEUF",
    sculpture: null, location: l.immat ? "CAMION" : "STOCK", immat: l.immat || "", position: l.position || "", lieu: l.immat ? "" : lot.site,
    ...(l.immat ? { datePose: date, kmPose: null } : {}),
    pu: lot.pu || 0, lot: lot.num, fournisseur: lot.fournisseur || "", fact: lot.fact || "",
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

/** Pose d'un pneu en attente (stock) : camion et position libres ; renvoie la fiche mise à jour ou lève une Error */
export function poserPneuEnAttente(pneu, { immat, position, date, occupes = {} }) {
  if (!pneu) throw new Error("Pneu introuvable dans le registre.");
  if (pneu.location !== "STOCK") throw new Error(`Le pneu ${pneu.serial} n'est pas en stock (${pneu.location === "CAMION" ? `monté sur ${pneu.immat} ${pneu.position}` : pneu.location}).`);
  const l = { serie: pneu.serial, immat: texte(immat, 30).toUpperCase(), position: texte(position, 6).toUpperCase() };
  if (!l.immat || !l.position) throw new Error("Choisir le camion et la position.");
  const pb = controlerPoses([l], occupes);
  if (pb.length) throw new Error(pb[0]);
  return { ...pneu, location: "CAMION", immat: l.immat, position: l.position, lieuAvantPose: pneu.lieu || "", lieu: "", datePose: date, kmPose: null };
}

/**
 * Fiche du registre qui contient plusieurs numéros (liste collée dans le champ série, ex. les 80 pneus de Tongon du
 * 17/10/2026) : numéros retrouvés et lot de correction « complet » à créer sur le site choisi. Lève une Error si la
 * fiche ne contient pas plusieurs numéros ou si l'un d'eux existe déjà.
 */
export function separationFiche(fiche, { site, existants = {}, date }) {
  const series = extraireSeries(fiche?.serial);
  if (series.length < 2) throw new Error("Cette fiche ne contient qu'un numéro de série.");
  if (!site) throw new Error("Choisir le site où se trouvent ces pneus.");
  const deja = series.find((x) => existants[cleSerie(x)]);
  if (deja) throw new Error(`Le pneu ${deja} existe déjà dans le registre.`);
  const qual = fiche.etat === "OCCASION" ? "Occasion" : fiche.etat === "RECHAPE" ? "Rechapé" : "Neuf";
  const lot = nettoyerLot({ site, qte: series.length, marque: fiche.marque || "", dim: fiche.dimension || "à préciser", qual, fournisseur: fiche.fournisseur || "", fact: fiche.fact || "",
    pu: fiche.pu || 0, date: /^\d{4}-\d{2}-\d{2}$/.test(fiche.dateEntree || "") ? fiche.dateEntree : date,
    note: `Correction : ${series.length} numéros saisis dans une seule fiche${fiche.lieu ? ` (lieu saisi : ${fiche.lieu})` : ""}${fiche.sculpture != null && fiche.sculpture !== "" ? ` ; sculpture saisie : ${fiche.sculpture}` : ""}${fiche.note ? ` ; ${fiche.note}` : ""}` });
  return { series, lot };
}
