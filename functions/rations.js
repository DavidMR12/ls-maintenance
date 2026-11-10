// =============================================================
// Rations (cahier V1.1, §15 à §17) : calcul depuis les journées confirmées du Pointage, exception « sans camion », lot envoyé en Caisse.
// Logique pure : shared/rations/index.js. Collections écrites uniquement ici :
//   pointage_config/baremes      { lignes, journal } : barèmes décidés par la Direction, toujours à une date à venir (REF-06)
//   rations_lots/{id}            { site, du, au, lignes, total, demande, num, par, at } : photographie du lot
//   rations_droits/{date}_{cle}  { lot, demande, montant, libere } : un droit journalier engagé une seule fois (RAT-02, CAI-05)
//   rations_lots/{id}.remise     réceptions sur site, émargements, retours, clôture (shared/rations/remise.js)
//   rations_emargements/{lot}_{cle} { lot, cle, nom, montant, dates, signature, par, at } : preuve nominative (CAI-04)
//   rations_ajustements/{id}     correction après paiement, liée à son lot (COR-01, shared/rations/ajustements.js)
// Un complément validé devient un mini-lot (complementDe) avec sa demande de Caisse ; un trop payé revient par `retour_ration`.
// Sans réseau, réception et émargement attendent sur le téléphone (src/pointage/attente-service.js) et partent avec le code personnel.
// Ce que le serveur ne peut pas retenir à l'arrivée n'est jamais perdu : il reste dans remise.tentatives, signature comprise.
// Une demande rejetée ou annulée libère ses journées pour un nouveau lot. L'argent reste à la Caisse : le lot crée une demande de
// ration qui suit son circuit (N1, RAF, validation finale) ; rien n'est payé ici. Une journée non remise est libérée à la clôture du lot.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { calculerRations, demandeDuLot, actionsException, avancerException, MAX_LIGNES_LOT, baremesDe, ajouterBareme, annulerBareme } from "./shared/rations/index.js";
import { fusionnerConfig, avecEtat, estMobileMoney, cleCompteur, formaterNumero, modesPermis, MESSAGE_RATION_WAVE } from "./shared/caisse/index.js";
import { fusionnerConfigPointage, estResponsableNomme, horloge } from "./shared/pointage/index.js";
import { indexPlanning, clePlanning } from "./shared/planning/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { exigerDeverrouillage, verifierCodePersonnel } from "./code-personnel.js";
import { ajouterReception, emarger, declarerRetour, confirmerRetour, cloturer, bilanRemise, etatRemise, personnesDuLot, remiseDe, blocagesCloture, signatureValide, MAX_FEUILLES } from "./shared/rations/remise.js";
import { dateDeclaration } from "./shared/pointage/attente.js";
import { proposerAjustement, deciderAjustement, lotDuComplement, reglerRemboursement, abandonnerRemboursement } from "./shared/rations/ajustements.js";
import { journaliser } from "./journal-notifications.js";
import { COMPTES, montantPaye, resteAPayer } from "./shared/caisse/index.js";
import { lireSanctions } from "./sanctions-blocage.js";
import { sanctionLe } from "./shared/rh/sanctions.js";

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

/** Journées engagées dans un lot dont la demande n'est ni rejetée ni annulée, et montants corrigés qui restent attachés aux journées */
async function etatDroits(du, au) {
  const snap = await db().collection("rations_droits").where("date", ">=", du).where("date", "<=", au).get();
  const engages = new Set();
  const corriges = new Map();
  for (const d of snap.docs) {
    if (typeof d.data().montantCorrige === "number") corriges.set(d.id, d.data().montantCorrige);
    const dem = (await db().doc(`demandes/${d.data().demande}`).get()).data();
    if (dem && !d.data().libere && !["refuse", "annule"].includes(dem.statut)) engages.add(d.id);
  }
  return { engages, corriges };
}

const refBaremes = () => db().doc("pointage_config/baremes");

async function calcul(v) {
  const site = String(v.site || "").slice(0, 80);
  const du = dateIso(v.du); const au = dateIso(v.au);
  if (!site || au < du) refus("Choisissez un site et une période.", "invalid-argument");
  const jours = (await db().collection("pointage_jours").where("date", ">=", du).where("date", "<=", au).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const index = indexPlanning((await db().collection("planning").get()).docs.map((d) => d.data()));
  const posteDe = (nom) => index.get(clePlanning(nom))?.poste || "";
  const baremes = baremesDe((await refBaremes().get()).data());
  const sanctions = await lireSanctions();
  const sanctionDe = (nom, date) => sanctionLe(sanctions, nom, date);
  return { site, du, au, baremes, r: calculerRations(jours, { site, du, au, posteDe, baremes, sanctionDe, ...(await etatDroits(du, au)) }) };
}

/** Calcul proposé, sans rien écrire */
async function apercuRations(request) {
  const u = utilisateur(request);
  const droits = await droitsDe(u);
  if (!droits.preparer && !droits.ops && !["RAF", "CAISSE"].includes(u.c)) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const { r, baremes } = await calcul(request.data || {});
  const avecActions = (l) => ({ ...l, actions: l.exceptionPossible ? actionsException(l.exception, droits) : [] });
  const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
  return { ...r, aConfirmer: r.aConfirmer.map(avecActions), sansDroit: r.sansDroit.map(avecActions), droits: r.droits.map(avecActions), modes: modesPermis("ration", config.modes), peutEnvoyer: droits.preparer, baremes };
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
  if (!modesPermis("ration", config.modes).includes(mode)) refus(MESSAGE_RATION_WAVE, "invalid-argument");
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
      if (!x.exists || x.data().libere) continue;
      const dem = (await tx.get(db().doc(`demandes/${x.data().demande}`))).data();
      if (dem && !["refuse", "annule"].includes(dem.statut)) refus("Une journée vient d'être engagée dans un autre lot : relancez le calcul.");
    }
    const n = ((c.exists && c.data().n) || 0) + 1;
    const num = formaterNumero("LS", mois, n);
    const lignes = r.droits.map(({ date, cle, nom, poste, engin, situation, montant, raison, corrige }) => ({ date, cle, nom, poste, engin, situation, montant, raison, ...(corrige ? { corrige } : {}) }));
    const lot = { id: refLot.id, num, site, du, au, lignes, total: r.total, nbAConfirmer: r.aConfirmer.length, nbSansDroit: r.sansDroit.length, demande: refDemande.id, par: { uid: u.uid, nom: u.nom }, at: now };
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(refLot, lot);
    tx.set(refDemande, avecEtat(demandeDuLot(lot, { config, now, demandeur: { uid: u.uid, nom: u.nom }, mode, wave })));
    refsDroits.forEach((ref, i) => tx.set(ref, { date: lignes[i].date, cle: lignes[i].cle, lot: refLot.id, demande: refDemande.id, montant: lignes[i].montant, at: now, ...(lignes[i].corrige ? { montantCorrige: lignes[i].montant } : {}) }));
    return { id: refDemande.id, num, total: r.total, lignes: lignes.length };
  });
}

// ---------------------------------------------------------------- Barème (REF-06)
/** Barèmes en vigueur et à venir, journal ; seule la Direction les change (jamais le support) */
async function lireBaremesRations(request) {
  const u = utilisateur(request);
  const droits = await droitsDe(u);
  if (!droits.preparer && !droits.ops && !["RAF", "CAISSE"].includes(u.c)) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const doc = (await refBaremes().get()).data();
  return { baremes: baremesDe(doc), journal: doc?.journal || [], aujourdhui: horloge(Date.now()).date, peutModifier: droits.direction };
}
async function modifierBaremeRations(request) {
  const u = utilisateur(request);
  if (!(await droitsDe(u)).direction) refus("Réservé à la Direction.", "permission-denied");
  const v = request.data || {};
  const now = Date.now();
  const ctx = { aujourdhui: horloge(now).date, now, par: { uid: u.uid, nom: u.nom } };
  return db().runTransaction(async (tx) => {
    const doc = (await tx.get(refBaremes())).data() || null;
    let suite;
    try { suite = v.annuler ? annulerBareme(doc, String(v.annuler), ctx) : ajouterBareme(doc, v, ctx); }
    catch (e) { refus(e.message); }
    tx.set(refBaremes(), suite);
    return { ok: true };
  });
}

// ---------------------------------------------------------------- Remise sur site et émargement (CAI-04, CAI-05)
const nomPar = (u) => ({ uid: u.uid, nom: u.nom });
const metier = (fn) => { try { return fn(); } catch (e) { return refus(e.message); } };
const finance = (u) => u.support || ["RAF", "DG"].includes(u.c);

/** Droits sur la remise : le responsable agit sur site, la caisse et la Finance contrôlent */
async function droitsRemise(u) {
  const d = await droitsDe(u);
  const profil = u.c === "CAISSE" || u.c === "RAF" ? await db().doc(`utilisateurs/${u.uid}`).get() : null;
  const payeur = profil?.exists === true && profil.data().payeur === true;
  return { ...d, finance: finance(u), confirmer: finance(u) || payeur, codeRequis: !finance(u), voir: d.preparer || d.ops || finance(u) || u.c === "CAISSE" };
}
const exigerResponsable = async (u) => {
  if (!(await droitsDe(u)).preparer) refus("Réservé aux responsables du pointage.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
};

/** Corrections du lot, relues dans la transaction : une décision et une signature ne peuvent pas se croiser */
const corrections = async (tx, idLot) => Promise.all((await tx.get(db().collection("rations_ajustements").where("lot", "==", idLot))).docs.map(async (d) => {
  const a = d.data();
  if (!a.complement) return a;
  const dem = (await tx.get(db().doc(`demandes/${a.complement.demande}`))).data();
  return { ...a, rejete: !dem || ["refuse", "annule"].includes(dem.statut) };
}));

/** Modifie la remise d'un lot : lot et demande relus dans la transaction */
async function surLot(id, fn) {
  const refLot = db().doc(`rations_lots/${String(id || "x").slice(0, 120)}`);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(refLot);
    if (!s.exists) refus("Lot introuvable.", "not-found");
    const lot = s.data();
    const dem = (await tx.get(db().doc(`demandes/${lot.demande}`))).data();
    if (!dem || ["refuse", "annule"].includes(dem.statut)) refus("La demande de ce lot est rejetée ou annulée.");
    return fn(tx, refLot, lot, dem);
  });
}

/** Lots d'un site, les plus récents d'abord, avec leur rapprochement */
async function listeRemises(request) {
  const u = utilisateur(request);
  if (!(await droitsRemise(u)).voir) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const site = String(request.data?.site || "").slice(0, 80);
  if (!site) refus("Choisissez un site.", "invalid-argument");
  const lots = (await db().collection("rations_lots").where("site", "==", site).get()).docs.map((d) => d.data()).sort((a, b) => b.at - a.at).slice(0, 40);
  const aDecider = (await db().collection("rations_ajustements").where("site", "==", site).get()).docs.map((d) => d.data()).filter((a) => ["proposee", "a_rembourser"].includes(a.etat));
  const lignes = [];
  for (const lot of lots) {
    const dem = (await db().doc(`demandes/${lot.demande}`).get()).data();
    if (!dem || ["refuse", "annule"].includes(dem.statut)) continue;
    const paye = montantPaye(dem);
    lignes.push({ id: lot.id, num: lot.num, complementDe: lot.complementDe || null, corrections: aDecider.filter((a) => a.lot === lot.id).length, site: lot.site, du: lot.du, au: lot.au, personnes: personnesDuLot(lot).length, etat: etatRemise(lot, paye), bilan: bilanRemise(lot, paye) });
  }
  return { lots: lignes };
}

/** Fiche d'un lot : rapprochement, personnes, signatures, et ce que la personne connectée peut faire */
async function ficheRemise(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.voir) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const s = await db().doc(`rations_lots/${String(request.data?.id || "x").slice(0, 120)}`).get();
  if (!s.exists) refus("Lot introuvable.", "not-found");
  const lot = s.data();
  const dem = (await db().doc(`demandes/${lot.demande}`).get()).data() || {};
  const paye = montantPaye(dem);
  const ajustements = await ajustementsDuLot(lot.id);
  const preuves = (await db().collection("rations_emargements").where("lot", "==", lot.id).get()).docs.map((d) => d.data());
  const signatures = new Map(preuves.filter((x) => !x.tentative).map((x) => [x.cle, x]));
  const brute = remiseDe(lot);
  const r = { ...brute, tentatives: brute.tentatives.map((t) => ({ ...t, signature: preuves.find((x) => x.tentative === t.id)?.signature || null })) };
  const personnes = personnesDuLot(lot).map((p) => ({ ...p, emargement: signatures.get(p.cle) || null }));
  const reste = resteAPayer(dem);
  const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
  return {
    ajustements, baremes: baremesDe((await refBaremes().get()).data()), modes: config.modes,
    id: lot.id, num: lot.num, site: lot.site, du: lot.du, au: lot.au, par: lot.par, remise: r, personnes, lignes: lot.lignes.map(({ date, cle, nom, poste, montant }) => ({ date, cle, nom, poste, montant })),
    etat: etatRemise(lot, paye), bilan: bilanRemise(lot, paye), statutDemande: dem.statut, numDemande: dem.num,
    blocages: blocagesCloture(lot, { paye, resteAPayer: reste, direction: droits.direction, motif: "motif", ajustements }),
    peut: { uid: u.uid, agir: droits.preparer && !r.cloture, confirmer: droits.confirmer, cloturer: droits.finance && !r.cloture, direction: droits.direction, codeRequis: droits.codeRequis,
      corriger: droits.preparer && paye > 0 && !lot.complementDe, decider: decideCorrection(u), feuille: droits.preparer || droits.finance },
  };
}

/** Heure de l'opération : celle du téléphone si elle a été faite sans réseau et que l'horloge est crédible */
function momentDe(v) {
  const recuLe = Date.now();
  const d = dateDeclaration(v, recuLe);
  return v.horsLigneId && !d.horlogeSuspecte ? { now: Math.min(Number(v.heureAppareil) || recuLe, recuLe), recuLe, horlogeSuspecte: false } : { now: recuLe, recuLe, horlogeSuspecte: d.horlogeSuspecte };
}
/** Opération arrivée de la file que les règles refusent : elle a eu lieu sur site, on la garde pour décision */
function garderTentative(tx, ref, lot, u, v, { sorte, nom, montant, raison, cle = "" }) {
  const { now, recuLe } = momentDe(v);
  const r = remiseDe(lot);
  tx.update(ref, { remise: { ...r, tentatives: [...r.tentatives, { id: v.horsLigneId, sorte, cle, nom, montant, at: now, recuLe, par: nomPar(u), raison }] } });
  if (v.signature) tx.set(db().doc(`rations_emargements/${lot.id}_t_${v.horsLigneId}`), { lot: lot.id, cle, nom, montant, signature: v.signature, par: nomPar(u), at: now, tentative: v.horsLigneId });
  return { ok: true, nonRetenue: `${nom} : ${raison}` };
}
const dejaTraitee = (lot, id) => !!id && (remiseDe(lot).emarges.some((x) => x.horsLigneId === id) || remiseDe(lot).receptions.some((x) => x.id === id) || remiseDe(lot).tentatives.some((x) => x.id === id));
/** Le lot lui-même n'est plus utilisable : une entrée de la file ne doit pas bloquer les suivantes */
const depuisFileSansBlocage = async (v, travail) => {
  try { return await travail(); }
  catch (e) { if (v.depuisFile && e instanceof ErreurRation && e.code !== "permission-denied") return { ok: true, nonRetenue: e.message }; throw e; }
};

async function recevoirFondsRations(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  return depuisFileSansBlocage(v, () => surLot(v.id, (tx, ref, lot, dem) => {
    if (dejaTraitee(lot, v.horsLigneId)) return { ok: true };
    const { now, recuLe } = momentDe(v);
    let remise;
    try { remise = ajouterReception(lot, v, { now, par: nomPar(u), paye: montantPaye(dem), id: v.horsLigneId || db().collection("rations_lots").doc().id, ...(v.horsLigneId ? { recuLe } : {}) }); }
    catch (e) {
      if (!v.depuisFile) refus(e.message);
      return garderTentative(tx, ref, lot, u, v, { sorte: "reception", nom: "Réception sur site", montant: Number(v.montant) || 0, raison: e.message });
    }
    tx.update(ref, { remise });
    return { ok: true };
  }));
}

/** Émargement : la signature de la personne est gardée à part, l'argent disponible est contrôlé dans la transaction */
async function emargerRation(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  if (!signatureValide(v.signature)) refus("La signature de la personne est obligatoire.", "invalid-argument");
  return depuisFileSansBlocage(v, () => surLot(v.id, async (tx, ref, lot, dem) => {
    if (dejaTraitee(lot, v.horsLigneId)) return { ok: true };
    const ajustements = await corrections(tx, lot.id);
    const { now, recuLe, horlogeSuspecte } = momentDe(v);
    const cle = String(v.cle || "");
    let resultat;
    try { resultat = emarger(lot, cle, { now, par: nomPar(u), paye: montantPaye(dem), horsLigneId: v.horsLigneId || null, recuLe, ajustements }); }
    catch (e) {
      if (!v.depuisFile) refus(e.message);
      const p = personnesDuLot(lot).find((x) => x.cle === cle);
      return garderTentative(tx, ref, lot, u, v, { sorte: "emargement", cle, nom: p?.nom || cle, montant: p?.montant || 0, raison: e.message });
    }
    const { remise, personne } = resultat;
    tx.set(db().doc(`rations_emargements/${lot.id}_${personne.cle}`), { lot: lot.id, cle: personne.cle, nom: personne.nom, montant: personne.montant, dates: personne.dates, signature: v.signature, par: nomPar(u), at: now, ...(v.horsLigneId ? { horsLigneId: v.horsLigneId, recuLe, horlogeSuspecte } : {}) });
    tx.update(ref, { remise });
    return { ok: true };
  }));
}

/** Photo de la feuille d'émargement papier signée : responsables du pointage et Finance, même après la clôture ; réseau obligatoire */
async function joindreFeuilleEmargement(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.preparer && !droits.finance) refus("Réservé aux responsables du pointage et à la Finance.", "permission-denied");
  const v = request.data || {};
  const photo = preuvePropre(v.photo);
  if (!photo) refus("La photo de la feuille est obligatoire.", "invalid-argument");
  return surLot(v.id, (tx, ref, lot) => {
    const remise = remiseDe(lot);
    if (remise.feuilles.length >= MAX_FEUILLES) refus(`${MAX_FEUILLES} photos de feuille au plus par lot.`);
    const feuille = { id: db().collection("rations_lots").doc().id, ...photo, ...(v.galerie === true ? { galerie: true } : {}), par: nomPar(u), at: Date.now() };
    tx.update(ref, { remise: { ...remise, feuilles: [...remise.feuilles, feuille] } });
    return { ok: true };
  });
}

async function declarerRetourRations(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  return surLot(v.id, (tx, ref, lot, dem) => {
    const remise = metier(() => declarerRetour(lot, v, { now: Date.now(), par: nomPar(u), paye: montantPaye(dem), id: db().collection("rations_lots").doc().id }));
    tx.update(ref, { remise });
    return { ok: true };
  });
}

/** La caisse confirme l'argent revenu : il entre sur le compte choisi, avec son mouvement, dans la même transaction */
async function confirmerRetourRations(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.confirmer) refus("Réservé à la RAF, à la Direction et à la caisse habilitée.", "permission-denied");
  const v = request.data || {};
  if (droits.codeRequis) await verifierCodePersonnel(u.uid, v.code);
  const compte = COMPTES[v.compte] && v.compte !== "banque" ? v.compte : refus("Choisissez le compte qui reçoit l'argent.", "invalid-argument");
  return surLot(v.id, (tx, ref, lot, dem) => {
    const now = Date.now();
    const { remise, montant } = metier(() => confirmerRetour(lot, String(v.retour || ""), { now, par: nomPar(u), compte }));
    tx.update(ref, { remise });
    tx.set(db().doc(`caisse_solde/${COMPTES[compte].doc}`), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(db().collection("caisse_mouvements").doc(), {
      type: "retour_ration", compte, montant, at: now, par: nomPar(u), note: `Reliquat du lot ${lot.num}`, enregistreLe: FieldValue.serverTimestamp(),
      demande: { id: lot.demande, num: dem.num, objet: dem.objet, benef: dem.benef, mode: dem.paiement?.mode || dem.mode, site: dem.site || "", service: dem.service || "", type: dem.type || "", typeNom: dem.typeNom || "", demandeur: dem.demandeur?.nom || "" },
    });
    return { ok: true };
  });
}

/** Clôture par la Finance : rapprochement figé, journées non remises libérées pour un nouveau lot */
async function cloturerRemiseRations(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.finance) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  const v = request.data || {};
  return surLot(v.id, async (tx, ref, lot, dem) => {
    const ajustements = await corrections(tx, lot.id);
    const { remise, lignesLiberees, montantsCorriges } = metier(() => cloturer(lot, { now: Date.now(), par: nomPar(u), paye: montantPaye(dem), resteAPayer: resteAPayer(dem), direction: droits.direction, motif: v.motif, ajustements }));
    tx.update(ref, { remise });
    lignesLiberees.forEach((cle) => tx.update(db().doc(`rations_droits/${cle}`), { libere: true, ...(cle in montantsCorriges ? { montantCorrige: montantsCorriges[cle] } : {}) }));
    return { ok: true, liberees: lignesLiberees.length };
  });
}

// ---------------------------------------------------------------- Correction après paiement (COR-01)
const decideCorrection = (u) => ["RAF", "DG"].includes(u.c) && !u.support;

/** Corrections d'un lot ; un complément rejeté ou annulé en Caisse est signalé et ne compte pas */
async function ajustementsDuLot(idLot) {
  const liste = (await db().collection("rations_ajustements").where("lot", "==", idLot).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  return Promise.all(liste.map(async (a) => {
    if (!a.complement) return a;
    const dem = (await db().doc(`demandes/${a.complement.demande}`).get()).data();
    return { ...a, complementNum: a.complement.num, rejete: !dem || ["refuse", "annule"].includes(dem.statut) };
  }));
}
async function prevenirFinance(a) {
  try {
    const s = await db().collection("utilisateurs").where("roleCaisse", "in", ["RAF", "DG"]).get();
    await journaliser(s.docs.filter((d) => d.data().actif !== false).map((d) => d.id), { titre: "Correction de ration à décider", corps: `${a.nom}, ${a.date} : ${a.avant} F → ${a.apres} F (${a.site}, lot ${a.lotNum})`, url: "/?module=pointage", tag: "correction-ration" }, "pointage");
  } catch (e) { console.error("Correction de ration :", e.message); }
}

async function proposerCorrectionRation(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  const baremes = baremesDe((await refBaremes().get()).data());
  const ajustements = await ajustementsDuLot(String(v.id || "x").slice(0, 120));
  const ref = db().collection("rations_ajustements").doc();
  const a = await surLot(v.id, (tx, _r, lot, dem) => {
    const doc = metier(() => proposerAjustement(lot, ajustements, { date: String(v.date || ""), cle: String(v.cle || ""), valeur: String(v.valeur || ""), motif: v.motif, preuve: preuvePropre(v.preuve) }, { paye: montantPaye(dem), baremes, now: Date.now(), par: nomPar(u) }));
    tx.set(ref, doc);
    return doc;
  });
  await prevenirFinance(a);
  return { ok: true, id: ref.id };
}
const PREFIXE_PREUVE = "photos/pointage/";
const preuvePropre = (p) => (p && String(p.path || "").startsWith(PREFIXE_PREUVE) && String(p.url || "").startsWith("https://firebasestorage.googleapis.com/") ? { path: p.path, url: p.url } : null);

/** Décision, remboursement ou abandon d'une correction */
async function traiterCorrectionRation(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  const v = request.data || {};
  const ref = db().doc(`rations_ajustements/${String(v.id || "x").slice(0, 120)}`);
  const now = Date.now();
  const par = nomPar(u);
  if (v.sorte === "decider") {
    if (!decideCorrection(u)) refus("Réservé à la RAF et à la Direction.", "permission-denied");
    const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
    const mode = String(v.mode || ""); const wave = String(v.wave || "").replace(/\s/g, "");
    const mois = new Date(now).toISOString().slice(0, 7);
    const refCompteur = db().doc(`compteurs/${cleCompteur("LS", mois)}`);
    const refLot = db().collection("rations_lots").doc();
    const refDemande = db().doc(`demandes/rat-${refLot.id}`);
    return db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Correction introuvable.", "not-found");
      const a = { id: ref.id, ...s.data() };
      const lotCorrige = (await tx.get(db().doc(`rations_lots/${a.lot}`))).data();
      const emarge = remiseDe(lotCorrige).emarges.some((x) => x.cle === a.cle);
      const suite = metier(() => deciderAjustement(a, v.decision, { now, par, motif: v.motif, emarge }));
      if (suite.etat !== "complement") { const { id, ...doc } = suite; tx.set(ref, doc); return { ok: true }; }
      if (!config.modes.includes(mode)) refus("Choisissez le mode de paiement.", "invalid-argument");
      if (estMobileMoney(mode) && !/^0\d{9}$/.test(wave)) refus("Indiquez le numéro Wave du responsable (10 chiffres).", "invalid-argument");
      const c = await tx.get(refCompteur);
      const n = ((c.exists && c.data().n) || 0) + 1;
      const num = formaterNumero("LS", mois, n);
      const mini = lotDuComplement(a, { id: refLot.id, num, demande: refDemande.id, now, par: lotCorrige.par });
      tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
      tx.set(refLot, mini);
      tx.set(refDemande, avecEtat(demandeDuLot(mini, { config, now, demandeur: lotCorrige.par, mode, wave })));
      const { id, ...doc } = suite;
      tx.set(ref, { ...doc, complement: { lot: refLot.id, demande: refDemande.id, num } });
      return { ok: true, num };
    });
  }
  if (v.sorte === "rembourser") {
    if (!droits.confirmer) refus("Réservé à la RAF, à la Direction et à la caisse habilitée.", "permission-denied");
    if (droits.codeRequis) await verifierCodePersonnel(u.uid, v.code);
    const compte = COMPTES[v.compte] && v.compte !== "banque" ? v.compte : refus("Choisissez le compte qui reçoit l'argent.", "invalid-argument");
    return db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Correction introuvable.", "not-found");
      const a = s.data();
      const suite = metier(() => reglerRemboursement(a, { now, par, compte }));
      const dem = (await tx.get(db().doc(`demandes/${a.demande}`))).data() || {};
      const montant = -a.ecart;
      tx.set(ref, suite);
      tx.set(db().doc(`caisse_solde/${COMPTES[compte].doc}`), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
      tx.set(db().collection("caisse_mouvements").doc(), {
        type: "retour_ration", compte, montant, at: now, par, note: `Remboursement de ${a.nom}, journée du ${a.date}, lot ${a.lotNum}`, enregistreLe: FieldValue.serverTimestamp(),
        demande: { id: a.demande, num: dem.num || "", objet: dem.objet || "", benef: a.nom, mode: dem.paiement?.mode || dem.mode || "", site: a.site, service: dem.service || "", type: dem.type || "ration", typeNom: dem.typeNom || "", demandeur: dem.demandeur?.nom || "" },
      });
      return { ok: true };
    });
  }
  if (v.sorte === "abandonner") {
    if (!droits.direction) refus("Réservé à la Direction.", "permission-denied");
    return db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Correction introuvable.", "not-found");
      tx.set(ref, metier(() => abandonnerRemboursement(s.data(), { now, par, motif: v.motif })));
      return { ok: true };
    });
  }
  return refus("Action inconnue.", "invalid-argument");
}

export const COMMANDES_RATIONS = { proposerCorrectionRation, traiterCorrectionRation, apercuRations, exceptionRation, soumettreLotRations, lireBaremesRations, modifierBaremeRations, listeRemises, ficheRemise, recevoirFondsRations, emargerRation, joindreFeuilleEmargement, declarerRetourRations, confirmerRetourRations, cloturerRemiseRations };
