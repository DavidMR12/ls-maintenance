// =============================================================
// Rations (cahier V1.1, §15 à §17) : calcul depuis les journées confirmées du Pointage, exception « sans camion », lot envoyé en Caisse.
// Logique pure : shared/rations/index.js. Collections écrites uniquement ici :
//   rations_lots/{id}            { site, du, au, lignes, total, demande, num, par, at } : photographie du lot
//   rations_droits/{date}_{cle}  { lot, demande, montant } : un droit journalier engagé une seule fois (RAT-02, CAI-05)
// Une demande rejetée ou annulée libère ses journées pour un nouveau lot. L'argent reste à la Caisse : le lot crée une demande de
// ration qui suit son circuit (N1, RAF, validation finale) ; rien n'est payé ici.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { calculerRations, demandeDuLot, actionsException, avancerException, MAX_LIGNES_LOT } from "./shared/rations/index.js";
import { fusionnerConfig, avecEtat, estMobileMoney, cleCompteur, formaterNumero } from "./shared/caisse/index.js";
import { fusionnerConfigPointage, estResponsableNomme } from "./shared/pointage/index.js";
import { indexPlanning, clePlanning } from "./shared/planning/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { exigerDeverrouillage } from "./code-personnel.js";

const db = () => getFirestore();
class ErreurRation extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRation(code, m); };
const dateIso = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : refus("Période invalide.", "invalid-argument"));

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || null, support: t.t === true };
}
/** Droits de la personne : préparer le lot, justifier (RH), transmettre (Opérations), valider (Direction, jamais le support) */
async function droitsDe(u) {
  const pointage = fusionnerConfigPointage((await db().doc("pointage_config/config").get()).data());
  const ops = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const direction = u.c === "DG" && !u.support;
  const nomme = estResponsableNomme(u.nom);
  return {
    preparer: direction || u.support || nomme || pointage.superviseurUids.includes(u.uid),
    rh: nomme || direction || u.support,
    ops: ["OPS", "N1"].includes(u.c) || ops.responsables.some((x) => x.uid === u.uid),
    direction,
  };
}

/** Journées engagées dans un lot dont la demande n'est ni rejetée ni annulée */
async function clesEngagees(du, au) {
  const snap = await db().collection("rations_droits").where("date", ">=", du).where("date", "<=", au).get();
  const engages = new Set();
  for (const d of snap.docs) {
    const dem = (await db().doc(`demandes/${d.data().demande}`).get()).data();
    if (dem && !["refuse", "annule"].includes(dem.statut)) engages.add(d.id);
  }
  return engages;
}

async function calcul(v) {
  const site = String(v.site || "").slice(0, 80);
  const du = dateIso(v.du); const au = dateIso(v.au);
  if (!site || au < du) refus("Choisissez un site et une période.", "invalid-argument");
  const jours = (await db().collection("pointage_jours").where("date", ">=", du).where("date", "<=", au).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const index = indexPlanning((await db().collection("planning").get()).docs.map((d) => d.data()));
  const posteDe = (nom) => index.get(clePlanning(nom))?.poste || "";
  return { site, du, au, r: calculerRations(jours, { site, du, au, posteDe, engages: await clesEngagees(du, au) }) };
}

/** Calcul proposé, sans rien écrire */
async function apercuRations(request) {
  const u = utilisateur(request);
  const droits = await droitsDe(u);
  if (!droits.preparer && !droits.ops && !["RAF", "CAISSE"].includes(u.c)) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const { r } = await calcul(request.data || {});
  const avecActions = (l) => ({ ...l, actions: l.exceptionPossible ? actionsException(l.exception, droits) : [] });
  const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
  return { ...r, aConfirmer: r.aConfirmer.map(avecActions), sansDroit: r.sansDroit.map(avecActions), droits: r.droits.map(avecActions), modes: config.modes, peutEnvoyer: droits.preparer };
}

/** Exception « sans camion » : la RH justifie, les Opérations transmettent, la Direction décide */
async function exceptionRation(request) {
  const u = utilisateur(request);
  const droits = await droitsDe(u);
  const { id, action, motif } = request.data || {};
  const ref = db().doc(`pointage_jours/${String(id || "x").slice(0, 120)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Journée introuvable.", "not-found");
    const j = s.data();
    if (j.situation !== "sans_camion" || j.etat !== "validee") refus("Exception possible seulement sur une journée « sans camion » confirmée.");
    if ((await tx.get(db().doc(`rations_droits/${j.date}_${j.cle}`))).exists) refus("Cette journée est déjà dans un lot.");
    let exception;
    try { exception = avancerException(j.exception, action, droits, { now: Date.now(), par: { uid: u.uid, nom: u.nom }, motif }); }
    catch (e) { refus(e.message); }
    tx.update(ref, { exception, histo: FieldValue.arrayUnion({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, action: `Exception ration : ${action}` }) });
  });
  return { ok: true };
}

/** Lot du site et de la période : photographie des droits et demande de ration dans la Caisse, dans la même transaction */
async function soumettreLotRations(request) {
  const u = utilisateur(request);
  if (!(await droitsDe(u)).preparer) refus("Réservé aux responsables du pointage.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const v = request.data || {};
  const { site, du, au, r } = await calcul(v);
  if (!r.droits.length) refus("Aucun droit à envoyer sur cette période.");
  if (r.droits.length > MAX_LIGNES_LOT) refus(`${MAX_LIGNES_LOT} lignes au plus par lot : réduisez la période.`);
  const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
  const mode = String(v.mode || "");
  if (!config.modes.includes(mode)) refus("Choisissez le mode de paiement.", "invalid-argument");
  const wave = String(v.wave || "").replace(/\s/g, "");
  if (estMobileMoney(mode) && !/^0\d{9}$/.test(wave)) refus("Indiquez le numéro Wave du superviseur (10 chiffres).", "invalid-argument");
  const now = Date.now();
  const mois = new Date(now).toISOString().slice(0, 7);
  const refCompteur = db().doc(`compteurs/${cleCompteur("LS", mois)}`);
  const refLot = db().collection("rations_lots").doc();
  const refDemande = db().doc(`demandes/rat-${refLot.id}`);
  const refsDroits = r.droits.map((l) => db().doc(`rations_droits/${l.date}_${l.cle}`));
  return db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    for (const ref of refsDroits) {
      const x = await tx.get(ref);
      if (!x.exists) continue;
      const dem = (await tx.get(db().doc(`demandes/${x.data().demande}`))).data();
      if (dem && !["refuse", "annule"].includes(dem.statut)) refus("Une journée vient d'être engagée dans un autre lot : relancez le calcul.");
    }
    const n = ((c.exists && c.data().n) || 0) + 1;
    const num = formaterNumero("LS", mois, n);
    const lignes = r.droits.map(({ date, cle, nom, poste, engin, situation, montant, raison }) => ({ date, cle, nom, poste, engin, situation, montant, raison }));
    const lot = { id: refLot.id, num, site, du, au, lignes, total: r.total, nbAConfirmer: r.aConfirmer.length, nbSansDroit: r.sansDroit.length, demande: refDemande.id, par: { uid: u.uid, nom: u.nom }, at: now };
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(refLot, lot);
    tx.set(refDemande, avecEtat(demandeDuLot(lot, { config, now, demandeur: { uid: u.uid, nom: u.nom }, mode, wave })));
    refsDroits.forEach((ref, i) => tx.set(ref, { date: lignes[i].date, cle: lignes[i].cle, lot: refLot.id, demande: refDemande.id, montant: lignes[i].montant, at: now }));
    return { id: refDemande.id, num, total: r.total, lignes: lignes.length };
  });
}

export const COMMANDES_RATIONS = { apercuRations, exceptionRation, soumettreLotRations };
