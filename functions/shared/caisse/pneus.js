// Pneus côté Caisse : réception par lot (achat) et envois entre le dépôt et les sites.
// Registre UNIQUE partagé avec la Maintenance (collections `pneus` et `journal_pneus`) :
//   - la Caisse crée les pneus (prix, lot, facture) et les déplace entre dépôt et sites ;
//   - la Maintenance les monte sur les positions, les permute, les répare, les réforme.
// Correspondance avec le prototype : « en stock » = location STOCK au dépôt,
// « sur site » = location STOCK avec lieu = le site, « monté » = location CAMION,
// « réformé » = location REBUT.
import { aujourdhui, formatF, formatDate } from "./outils.js";

export const QUALITES_PNEU = { Neuf: "NEUF", "Rechapé": "RECHAPE", Occasion: "OCCASION" };
export const MAX_SERIE_GENEREE = 500;
/** Nombre maximal de pneus par opération de la Caisse (réception, envoi, retour) */
export const MAX_PNEUS_OPERATION = 200;

/** Ligne du journal des pneus écrite par la Caisse (même format que la Maintenance) */
export function ligneJournalCaisse({ now, type, pneu, site = "", utilisateur, obs = "", bon = "" }) {
  const iso = new Date(now).toISOString();
  return {
    ts: iso, date: iso.slice(0, 10), heure: iso.slice(11, 16),
    site, immat: "", km: null, pneumaticien: "", superviseur: "", bon, obs,
    saisiPar: utilisateur?.nom || "", origine: "caisse", type,
    seriePose: pneu.serial, etatPose: pneu.etat || "",
    dimension: [pneu.marque, pneu.dimension].filter(Boolean).join(" / "),
  };
}

/** N° de série normalisé : majuscules, espaces simplifiés */
export const normaliserSerie = (s) => String(s || "").toUpperCase().replace(/\s+/g, " ").trim();

/** Clé technique (id du document) : caractères hors A-Z0-9_.~:@+- remplacés par « - », 190 max */
export function cleSerie(s) {
  let k = normaliserSerie(s).replace(/[^A-Z0-9_.~:@+-]/g, "-").slice(0, 190);
  if (/^\.+$/.test(k)) k = `x${k}`;
  return k;
}

/**
 * Numéros de série contenus dans une saisie libre (liste collée « 1. TA250701218 2. TB250636097 … », une par ligne,
 * séparés par des espaces, « ; » ou « , ») : les numéros d'ordre (« 1. », « 2) ») sont ignorés, doublons retirés.
 */
export function extraireSeries(texte) {
  const vus = new Set(); const res = [];
  for (const t of String(texte || "").toUpperCase().split(/[\s;,]+/)) {
    if (!t || /^\d{1,3}[.)-]?$/.test(t)) continue;
    const s = normaliserSerie(t.replace(/^\d{1,3}[.)]/, ""));
    if (s.length >= 4 && !vus.has(s)) { vus.add(s); res.push(s); }
  }
  return res;
}
/** Une fiche ne porte qu'un numéro : plusieurs numéros dans le champ série = saisie à séparer (avenant V94b) */
export const plusieursSeries = (s) => {
  const n = extraireSeries(s).length;
  // Un numéro peut contenir un espace (« MICH 12345678 ») : deux morceaux ne suffisent que s'il y a une numérotation ou un séparateur
  return n >= 3 || (n === 2 && /(^|\s)\d{1,3}[.)]\s|[;,\n\r\t]/.test(String(s || "")));
};
export const MESSAGE_UNE_SERIE = "Un seul numéro de série par pneu. Pour plusieurs pneus, utilisez « Réception d'un lot (plusieurs pneus) » : une ligne par pneu.";

/** Liste de séries : une par ligne, ou séparées par « ; », « , » ou tabulation */
export const lireSeries = (texte) => String(texte || "").split(/[\n\r;,\t]+/).map(normaliserSerie).filter(Boolean);

/** Suite de numéros : préfixe + nombres de `debut` à `fin`, complétés à `chiffres` chiffres */
export function genererSeries({ prefixe = "", debut, fin, chiffres = 1 }) {
  const a = parseInt(debut, 10);
  const b = parseInt(fin, 10);
  const p = Math.max(1, parseInt(chiffres, 10) || 1);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) throw new Error("Indiquez un début et une fin (fin ≥ début)");
  if (b - a + 1 > MAX_SERIE_GENEREE) throw new Error(`${MAX_SERIE_GENEREE} numéros maximum à la fois`);
  const pre = String(prefixe).trim().toUpperCase();
  const out = [];
  for (let i = a; i <= b; i += 1) out.push(pre + String(i).padStart(p, "0"));
  return out;
}

/** Statut affiché (vocabulaire de la Caisse) à partir de l'emplacement du registre */
export function statutCaisse(pneu, depot) {
  if (pneu.location === "CAMION") return "monte";
  if (pneu.location === "REBUT") return "reforme";
  if (pneu.location === "STOCK") return !pneu.lieu || pneu.lieu === depot ? "stock" : "site";
  return "autre"; // réparation, rechapage, fournisseur : suivis par la Maintenance
}

/**
 * Contrôles d'une réception de lot.
 * @param v    { date, fourn, fact, marque, dim, qual, pu, qte, dem, series: [] }
 * @param ctx  { pneus: { [cle]: pneu }, photos: nb, demandes: [], lotEnCours: num|null, aujourdhui }
 */
export function controlerReception(v, ctx) {
  const deja = new Set();
  const lignes = (v.series || []).map((s) => {
    const cle = cleSerie(s);
    let st = "ok";
    if (s.length < 4) st = "court";
    else if (deja.has(cle)) st = "doublon";
    else {
      const ex = ctx.pneus?.[cle];
      if (ex && !(ctx.lotEnCours && ex.lot === ctx.lotEnCours)) st = "existe";
    }
    deja.add(cle);
    return { s, cle, st };
  });
  const n = lignes.length;
  const checks = [];
  const ok = (m) => checks.push({ s: "ok", m });
  const ko = (m) => checks.push({ s: "ko", m });
  const warn = (m) => checks.push({ s: "warn", m });
  const jour = ctx.aujourdhui || aujourdhui();

  v.date ? ok(`Date : ${formatDate(v.date)}`) : ko("Date de réception manquante");
  if (v.date > jour) warn("Date dans le futur : vérifiez");
  (v.fourn || "").length >= 2 ? ok(`Fournisseur : ${v.fourn}`) : ko("Indiquer le fournisseur");
  (v.fact || "").length >= 2 ? ok(`Facture / BL : ${v.fact}`) : ko("Indiquer le n° de facture ou du bon de livraison");
  v.marque ? ok(`Marque : ${v.marque}`) : ko("Indiquer la marque");
  v.dim ? ok(`Dimension : ${v.dim}`) : ko("Indiquer la dimension");
  v.pu > 0 ? ok(`Prix unitaire : ${formatF(v.pu)} · valeur du lot ${formatF(v.pu * v.qte)}`) : ko("Prix unitaire obligatoire");
  v.qte > 0 ? ok(`${v.qte} pneu(x) achetés`) : ko("Indiquer le nombre de pneus achetés");
  if (v.qte > 0) {
    n === v.qte
      ? ok(`${n} numéros de série pour ${v.qte} pneus`)
      : ko(`${n} numéro(s) saisi(s) pour ${v.qte} pneus : ${n < v.qte ? `il en manque ${v.qte - n}` : `il y en a ${n - v.qte} en trop`}`);
  }
  const liste = (st) => lignes.filter((r) => r.st === st).map((r) => r.s);
  const apercu = (l) => l.slice(0, 5).join(", ") + (l.length > 5 ? "…" : "");
  const dup = liste("doublon");
  const ex = liste("existe");
  const court = liste("court");
  if (dup.length) ko(`${dup.length} doublon(s) dans la liste : ${apercu(dup)}`);
  if (ex.length) ko(`${ex.length} numéro(s) déjà en stock : ${apercu(ex)}`);
  if (court.length) ko(`${court.length} numéro(s) trop court(s) (4 caractères minimum) : ${apercu(court)}`);
  if (n && !dup.length && !ex.length && !court.length) ok("Tous les numéros de série sont uniques");
  ctx.photos ? ok("Photo de la facture jointe") : warn("Photo de la facture / du bon de livraison recommandée");
  if (v.dem) {
    const d = (ctx.demandes || []).find((x) => x.num === v.dem);
    if (!d) warn(`Demande ${v.dem} introuvable (autre mois ?)`);
    else if (v.pu > 0 && v.qte > 0 && Math.round(d.montant) !== Math.round(v.pu * v.qte)) {
      warn(`La demande ${v.dem} est de ${formatF(d.montant)} ; ce lot vaut ${formatF(v.pu * v.qte)}`);
    } else if (d.statut !== "valide") warn(`La demande ${v.dem} n’est pas encore validée`);
    else ok(`Demande ${v.dem} : montant concordant`);
  }
  return { lignes, checks, bloquant: checks.some((c) => c.s === "ko"), n };
}

/** Pneus créés par une réception (format du registre partagé avec la Maintenance) */
export function pneusDeReception(v, { lot, depot, now, utilisateur }) {
  return (v.series || []).map((s) => ({
    serial: normaliserSerie(s), cle: cleSerie(s),
    marque: String(v.marque || "").toUpperCase(), dimension: v.dim, etat: QUALITES_PNEU[v.qual] || "NEUF",
    sculpture: null, location: "STOCK", immat: "", position: "", lieu: depot,
    pu: Math.round(Number(v.pu) || 0), lot, fournisseur: v.fourn, fact: v.fact, dateAchat: v.date,
    dateEntree: v.date, note: "",
    creePar: { uid: utilisateur.uid || null, nom: utilisateur.nom || "" }, createdAt: now,
  }));
}

/** Envoi vers un site (pneus au dépôt ou déjà sur un site, non montés) */
export function transfererVersSite(pneu, { site, remisA, convoi = "" }) {
  if (pneu.location !== "STOCK") throw new Error(`Le pneu ${pneu.serial} n’est pas disponible (monté ou hors stock).`);
  if (!site) throw new Error("Choisissez le site de destination");
  if (String(remisA || "").trim().length < 3) throw new Error("Indiquez à qui les pneus sont remis");
  const note = `Remis à ${String(remisA).trim()}${convoi ? ` · transport ${String(convoi).toUpperCase()}` : ""}`;
  return { pneu: { ...pneu, lieu: site, immat: "", position: "" }, type: `STOCK - TRANSFERT → ${site}`, note };
}

/** Retour au dépôt d'un pneu resté sur un site (non monté) */
export function retourAuDepot(pneu, { depot, motif = "" }) {
  if (pneu.location !== "STOCK" || !pneu.lieu || pneu.lieu === depot) {
    throw new Error(`Le pneu ${pneu.serial} n’est pas sur un site (déjà au dépôt, ou monté : démontage par la Maintenance).`);
  }
  return { pneu: { ...pneu, lieu: depot }, type: `STOCK - RETOUR → ${depot}`, note: String(motif).trim() };
}
