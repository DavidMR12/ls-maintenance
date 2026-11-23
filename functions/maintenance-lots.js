// =============================================================
// Avenant V94 (§5, lot V94b) : lots de pneus reçus dans la Maintenance (« séries à compléter »), numéros de série
// ajoutés au fil de l'eau, reprise contrôlée des pneus saisis comme pièces, relance quotidienne. Logique :
// shared/maintenance/lots-pneus.js. Le registre `pneus` reste unique (un pneu = un numéro de série) : la Caisse ne
// reçoit plus de lots, elle consulte (achats, factures, paiements).
//
// Collections :
//   lots_pneus/{PN-AAMM-NNN}   lot : site, quantité reçue, séries identifiées, statut, origine (réception, demande
//                              d'achat, reprise), fournisseur, facture / BL, prix unitaire
//   pneus/{serie}, journal_pneus  fiche créée à chaque numéro saisi (STOCK sur le site du lot) + ligne de journal
//   stock, entries             reprise : article pièce remis à 0 avec une saisie « ajustement d'inventaire » motivée
//   mnt_relances_series/{date}_{site}  une relance par site et par jour
// =============================================================
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { nettoyerLot, controlerLot, etatLot, ajouterSeries, peutReceptionnerLot, destinatairesLots, lotDeReprise, relancesSeries, nettoyerLignes, poserPneuEnAttente, separationFiche } from "./shared/maintenance/lots-pneus.js";
import { estPneu } from "./shared/maintenance/pieces.js";
import { cleSerie, extraireSeries } from "./shared/caisse/pneus.js";
import { cleCompteur, formaterNumero, moisDe } from "./shared/caisse/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { couperAuMot } from "./shared/texte.js";

const db = () => getFirestore();
class ErreurLot extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurLot(code, m); };
const metier = (f) => { try { return f(); } catch (e) { if (e instanceof ErreurLot) throw e; refus(e.message); } };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
const jour = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?module=maintenance&vue=stock" }, "maintenance");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=maintenance&vue=stock", tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
async function uidsResponsablesMaintenance() {
  const s = await db().collection("utilisateurs").where("roleMaintenance", "==", "responsable").get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}

/** Ligne de journal des pneus pour une entrée en stock depuis un lot (même format que la Maintenance) */
function ligneJournal(p, { now, u, lot }) {
  const iso = new Date(now).toISOString();
  return { ts: iso, date: iso.slice(0, 10), heure: iso.slice(11, 16), site: p.lieu, immat: "", km: null, pneumaticien: "", superviseur: "", bon: lot.num,
    obs: `Lot ${lot.num}${lot.fournisseur ? ` · ${lot.fournisseur}` : ""}${lot.fact ? ` · ${lot.fact}` : ""}`, saisiPar: u?.nom || "", origine: "maintenance", type: "STOCK - ENTREE",
    seriePose: p.serial, etatPose: p.etat, dimension: [p.marque, p.dimension].filter(Boolean).join(" / "), createdAt: FieldValue.serverTimestamp() };
}

/** Ligne de journal d'une pose (pneu neuf du lot posé à la réception, ou pneu en attente posé ensuite) */
function lignePose(p, { now, u, bon = "", obs = "" }) {
  const iso = new Date(now).toISOString();
  return { ts: iso, date: iso.slice(0, 10), heure: iso.slice(11, 16), site: "", immat: p.immat, km: null, pneumaticien: "", superviseur: "", bon, obs, saisiPar: u?.nom || "",
    origine: "maintenance", type: `POSE - PNEU ${p.etat}`, position: p.position, serieRetire: "", motif: "", sculptRetire: null, destination: "",
    seriePose: p.serial, etatPose: p.etat, dimension: [p.marque, p.dimension].filter(Boolean).join(" / "), sculptPose: null, createdAt: FieldValue.serverTimestamp() };
}
/** Positions déjà occupées sur les camions concernés (lu dans la transaction) : { "IMMAT|POS": série } */
async function positionsOccupees(tx, immats) {
  const occ = {};
  for (const immat of [...new Set(immats.filter(Boolean))]) {
    const q = await tx.get(db().collection("pneus").where("immat", "==", immat));
    q.docs.forEach((d) => { const p = d.data(); if (p.location === "CAMION" && p.position) occ[`${immat}|${p.position}`] = p.serial; });
  }
  return occ;
}
/** Écrit les fiches d'un ajout (entrée en stock, et pose si un camion est choisi) */
function ecrireFiches(tx, pneus, { now, u, lot }) {
  for (const pn of pneus) {
    tx.set(db().doc(`pneus/${pn.cle}`), { ...pn, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db().collection("journal_pneus").doc(), ligneJournal({ ...pn, lieu: pn.lieu || lot.site }, { now, u, lot }));
    if (pn.location === "CAMION") tx.set(db().collection("journal_pneus").doc(), lignePose(pn, { now, u, bon: lot.num, obs: `Posé à la réception du lot ${lot.num}` }));
  }
}

/**
 * Prépare un lot dans une transaction : lit le compteur PN-AAMM (à appeler AVANT toute écriture) et renvoie une
 * fonction qui écrit le lot. Utilisé par la réception sur site, la reprise et la réception d'une demande d'achat.
 */
export async function preparerLot(tx, l, { origine, par, extra = {} }) {
  const mois = moisDe(l.date);
  const refC = db().doc(`compteurs/${cleCompteur("PN", mois)}`);
  const n = ((await tx.get(refC)).data()?.n || 0) + 1;
  const num = formaterNumero("PN", mois, n);
  const lot = { num, ...l, origine, series: [], ...extra };
  return {
    lot,
    ecrire: () => {
      tx.set(refC, { n, at: FieldValue.serverTimestamp() });
      const e = etatLot(lot);
      tx.set(db().doc(`lots_pneus/${num}`), { ...lot, identifies: e.identifies, reste: e.reste, statut: e.statut, total: (l.pu || 0) * l.qte, par, createdAt: Date.now(), histo: [{ at: Date.now(), par, action: "Lot reçu" }] });
    },
  };
}

/** Réception d'un lot sur site : quantité totale ; les numéros connus peuvent être saisis tout de suite, le reste plus tard */
async function receptionnerLotMaintenance(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const l = nettoyerLot(request.data);
  const pb = controlerLot(l);
  if (pb.length) refus(pb[0]);
  if (!peutReceptionnerLot(u, cfg, l.site)) refus(`Réception réservée aux superviseurs de ${l.site}, aux responsables des opérations, au coordinateur et au responsable Maintenance.`, "permission-denied");
  const saisie = nettoyerLignes(request.data?.lignes ?? request.data?.series ?? []);
  const now = Date.now();
  const num = await db().runTransaction(async (tx) => {
    const p = await preparerLot(tx, l, { origine: "manuel", par: signature(u) });
    const existants = {};
    for (const x of saisie) { const s = await tx.get(db().doc(`pneus/${cleSerie(x.serie)}`)); if (s.exists) existants[s.id] = s.data(); }
    const occupes = await positionsOccupees(tx, saisie.map((x) => x.immat));
    const ajout = saisie.length ? metier(() => ajouterSeries(p.lot, saisie, existants, { now, par: signature(u), occupes })) : { pneus: [], series: [] };
    p.lot.series = ajout.series;
    p.ecrire();
    ecrireFiches(tx, ajout.pneus, { now, u, lot: p.lot });
    return p.lot.num;
  });
  return { ok: true, num };
}

/** Numéros de série d'un lot : chaque numéro crée la fiche du pneu ; le lot passe « complet » quand il ne manque rien */
async function completerSeriesLot(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const num = texte(request.data?.num, 30);
  const ref = db().doc(`lots_pneus/${num}`);
  const saisie = nettoyerLignes(request.data?.lignes ?? request.data?.series ?? []).slice(0, 500);
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Lot introuvable.", "not-found");
    const lot = { num, ...s.data() };
    if (!peutReceptionnerLot(u, cfg, lot.site)) refus(`Réservé aux superviseurs de ${lot.site}, aux responsables des opérations, au coordinateur et au responsable Maintenance.`, "permission-denied");
    const existants = {};
    for (const x of saisie) { const k = cleSerie(x.serie); const p = await tx.get(db().doc(`pneus/${k}`)); if (p.exists) existants[k] = p.data(); }
    const occupes = await positionsOccupees(tx, saisie.map((x) => x.immat));
    const ajout = metier(() => ajouterSeries(lot, saisie, existants, { now, par: signature(u), occupes }));
    const series = [...(lot.series || []), ...ajout.series];
    const e = etatLot({ ...lot, series });
    ecrireFiches(tx, ajout.pneus, { now, u, lot });
    tx.update(ref, { series, identifies: e.identifies, reste: e.reste, statut: e.statut, ...(e.statut === "complet" ? { completLe: now } : {}),
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `${ajout.series.length} série(s) ajoutée(s)` }) });
    return { ok: true, ...e };
  });
}

/**
 * Reprise contrôlée (avenant V94, §5.1 : 80 pneus de Tongon saisis comme pièce) : l'article du stock pièces est remis à 0
 * avec une saisie « ajustement d'inventaire » motivée, et un lot « séries à compléter » de la même quantité est créé sur
 * le même site. Responsable Maintenance, Direction ou support.
 */
async function reprendrePneusDuStock(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!(u.support || u.roleCaisse === "DG" || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid))) refus("Reprise réservée au responsable Maintenance et à la Direction.", "permission-denied");
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de la reprise.");
  const refA = db().doc(`stock/${texte(request.data?.stockId, 80)}`);
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const s = await tx.get(refA);
    if (!s.exists) refus("Article introuvable.", "not-found");
    const a = s.data();
    if (!estPneu(a.part)) refus("Cet article n'est pas un pneu.");
    if (!(Number(a.quantity) >= 1)) refus("Quantité nulle : rien à reprendre.");
    const l = lotDeReprise(a, { date: jour(now), motif });
    const p = await preparerLot(tx, l, { origine: "reprise", par: signature(u), extra: { stockId: refA.id, article: a.part } });
    p.ecrire();
    tx.update(refA, { quantity: 0, updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp(), reprisPneus: { lot: p.lot.num, at: now } });
    tx.set(db().collection("entries").doc(), { ts: Timestamp.fromMillis(now), type: "ajustement_stock", maintenancier: u.nom, statut: "termine", site: a.site, piece: a.part,
      quantite: -Number(a.quantity), ancienne_quantite: Number(a.quantity), nouvelle_quantite: 0, stockId: refA.id,
      description: `Reprise vers Pneumatiques (lot ${p.lot.num}, séries à compléter) : ${motif}`, origine: "reprise_pneus" });
    return { ok: true, num: p.lot.num, quantite: l.qte };
  });
}

/**
 * Pneu « en attente » (en stock) posé quand on l'utilise : on touche le pneu, on choisit le camion et la position sur
 * le schéma (demande de Léonie, 17/10/2026). Tout compte de la Maintenance ou habilité à recevoir les lots du site.
 */
async function poserPneuEnAttenteCmd(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const cle = cleSerie(request.data?.serie);
  const immat = texte(request.data?.immat, 30).toUpperCase();
  const position = texte(request.data?.position, 6).toUpperCase();
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const s = await tx.get(db().doc(`pneus/${cle}`));
    if (!s.exists) refus("Pneu introuvable : vérifier le n° de série.", "not-found");
    const p = s.data();
    if (!(u.roleMaintenance || peutReceptionnerLot(u, cfg, p.lieu))) refus("Pose réservée à la Maintenance et aux responsables du site.", "permission-denied");
    const occupes = await positionsOccupees(tx, [immat]);
    const n = metier(() => poserPneuEnAttente(p, { immat, position, date: jour(now), occupes }));
    tx.set(s.ref, { ...n, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db().collection("journal_pneus").doc(), lignePose(n, { now, u, bon: p.lot || "", obs: `Pneu en attente posé (stock ${p.lieu || "?"})` }));
    return { ok: true, immat, position };
  });
}

/**
 * Correction d'une fiche qui contient plusieurs numéros (liste collée dans « Entrée d'un seul pneu ») : un pneu par
 * numéro (en stock sur le site choisi), lot « correction » complet, fiche erronée supprimée, journal de correction ;
 * en option, l'article « pneu » du stock pièces de ce site est remis à 0 (ajustement motivé) pour ne rien compter deux
 * fois. Responsable Maintenance, Direction ou support.
 */
async function separerFicheMultiple(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!(u.support || u.roleCaisse === "DG" || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid))) refus("Correction réservée au responsable Maintenance et à la Direction.", "permission-denied");
  const refFiche = db().doc(`pneus/${texte(request.data?.cle, 200)}`);
  const site = texte(request.data?.site, 60);
  const stockId = texte(request.data?.stockId, 80);
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const f = await tx.get(refFiche);
    if (!f.exists) refus("Fiche introuvable.", "not-found");
    const fiche = f.data();
    const candidats = extraireSeries(fiche.serial);
    const existants = {};
    for (const x of candidats) { const s = await tx.get(db().doc(`pneus/${cleSerie(x)}`)); if (s.exists && s.id !== f.id) existants[s.id] = s.data(); }
    const { series, lot: l } = metier(() => separationFiche(fiche, { site, existants, date: jour(now) }));
    const refA = stockId ? db().doc(`stock/${stockId}`) : null;
    const article = refA ? await tx.get(refA) : null;
    if (refA && !article.exists) refus("Article du stock introuvable.", "not-found");
    const p = await preparerLot(tx, l, { origine: "correction", par: signature(u), extra: { ficheOrigine: f.id } });
    const ajout = metier(() => ajouterSeries(p.lot, series, {}, { now, par: signature(u) }));
    p.lot.series = ajout.series;
    p.ecrire();
    tx.delete(refFiche);
    ecrireFiches(tx, ajout.pneus, { now, u, lot: p.lot });
    const iso = new Date(now).toISOString();
    tx.set(db().collection("journal_pneus").doc(), { ts: iso, date: iso.slice(0, 10), heure: iso.slice(11, 16), site, immat: "", km: null, pneumaticien: "", superviseur: "", bon: p.lot.num,
      obs: `Fiche à ${series.length} numéros séparée en ${series.length} pneus (lot ${p.lot.num})`, saisiPar: u.nom, origine: "maintenance", type: "CORRECTION - SEPARATION", seriePose: "", etatPose: fiche.etat || "", dimension: "", createdAt: FieldValue.serverTimestamp() });
    if (article) {
      const a = article.data();
      tx.update(refA, { quantity: 0, updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp(), reprisPneus: { lot: p.lot.num, at: now } });
      tx.set(db().collection("entries").doc(), { ts: Timestamp.fromMillis(now), type: "ajustement_stock", maintenancier: u.nom, statut: "termine", site: a.site, piece: a.part,
        quantite: -Number(a.quantity || 0), ancienne_quantite: Number(a.quantity || 0), nouvelle_quantite: 0, stockId: refA.id,
        description: `Pneus enregistrés un par un dans Pneumatiques (lot ${p.lot.num}) : article pièce remis à 0`, origine: "reprise_pneus" });
    }
    return { ok: true, num: p.lot.num, pneus: series.length };
  });
}

export const COMMANDES_LOTS = { receptionnerLotMaintenance, completerSeriesLot, reprendrePneusDuStock, poserPneuEnAttente: poserPneuEnAttenteCmd, separerFicheMultiple };

/** Relance quotidienne (11 h) : par site, lots dont des numéros de série manquent ; une par site et par jour */
export async function tournerRelanceSeries(maintenant = Date.now()) {
  const lots = (await db().collection("lots_pneus").where("statut", "==", "series_a_completer").get()).docs.map((d) => ({ num: d.id, ...d.data() }));
  const cfg = await lireCfgOps();
  const resp = await uidsResponsablesMaintenance();
  let n = 0;
  for (const r of relancesSeries(lots)) {
    const ref = db().doc(`mnt_relances_series/${jour(maintenant)}_${String(r.site).replace(/[^A-Za-z0-9_-]/g, "_")}`);
    try { await ref.create({ site: r.site, reste: r.reste, lots: r.lots.map((x) => x.num), at: maintenant }); } catch { continue; }
    await prevenir([...destinatairesLots(cfg, r.site), ...resp], { titre: `🛞 Séries de pneus à compléter : ${r.site} (${r.reste})`, corps: couperAuMot(r.texte, 220), tag: `series-${r.site}-${jour(maintenant)}` }).catch(() => {});
    n++;
  }
  return n;
}
export const relanceSeriesPneus = onSchedule({ schedule: "0 11 * * *", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  const n = await tournerRelanceSeries();
  console.log(`Relance des séries de pneus : ${n} site(s)`);
});
