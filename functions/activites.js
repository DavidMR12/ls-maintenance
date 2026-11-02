// =============================================================
// Rapports d'activité (cahier V1.1, §11 à §14) : tous les métiers depuis la v170 ; le métier vient du poste (shared/activites/index.js).
// Logique pure : shared/activites/index.js. Collection écrite uniquement ici :
//   activites/{id}  { date, uid, nom, metier, code, libelle, champs, debut, fin, statut, resultat, motif, preuve, etat, decision, saisiePar, histo }
// Chacun saisit pour lui-même, à la date du jour ; un responsable du terrain peut saisir pour une personne sans téléphone (`saisiePar`).
// Le responsable du métier valide ou retourne chaque ligne, jamais la sienne ni celle qu'il a saisie. Les responsables lisent par commande.
//   activites_taches/{id}  { titre, consigne, echeance, uid, nom, metier, sansCompte, par, at, etat, blocage, ligne, histo } : tâches affectées (ACT-03), lues par commande
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { metierDe, nettoyerActivite, controlerActivite, peutDeciderActivite, metiersValides, metiersAssistes, peutValiderActivites, peutAssisterActivites, SITUATIONS_SANS_ACTIVITE } from "./shared/activites/index.js";
import { nettoyerTache, controlerTache, agirSurTache, apresLigne, apresDecision, peutAgirSurTache, peutAnnulerTache, tacheOuverte } from "./shared/activites/taches.js";
import { envoyer } from "./pointage.js";
import { horloge, idJour, ID_PARTICIPANTS } from "./shared/pointage/index.js";

const db = () => getFirestore();
class ErreurActivite extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurActivite(code, m); };

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const c = (await db().doc(`utilisateurs/${request.auth.uid}`).get()).data() || {};
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true, poste: c.poste || "", categorie: c.categorie || "" };
}
const PREFIXE_PHOTO = "photos/pointage/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";
const preuvePropre = (p) => (p && String(p.path || "").startsWith(PREFIXE_PHOTO) && String(p.url || "").startsWith(PREFIXE_URL) ? { path: p.path, url: p.url, at: Number(p.at) || Date.now() } : null);

/** Personne relue dans la liste du personnel ; elle garde sa ligne si elle a un compte */
async function personneDe(nom) {
  const p = ((await db().doc("caisse_config/personnel").get()).data()?.personnel || []).find((x) => x.nom === nom);
  if (!p) refus("Personne introuvable dans la liste du personnel.", "not-found");
  const comptes = await db().collection("utilisateurs").where("nom", "==", p.nom).limit(1).get();
  const uid = comptes.docs[0]?.id;
  return { uid: uid || `sans-compte:${p.nom}`.replace(/[/\s]+/g, "_"), nom: p.nom, metier: metierDe(p), sansCompte: !uid };
}

async function personneAssistee(u, nom) {
  if (!peutAssisterActivites(u)) refus("Saisie pour une autre personne réservée aux responsables du terrain.", "permission-denied");
  const p = await personneDe(nom);
  if (!metiersAssistes(u).includes(p.metier)) refus("Cette personne saisit elle-même son activité.", "permission-denied");
  return p;
}

/** §14 : pas d'activité un jour de repos, de maladie ou de congé déclaré au Pointage */
async function controlerJour(date, nom, uid) {
  const membres = (await db().doc(`pointage_equipes/${ID_PARTICIPANTS}`).get()).data()?.membres || [];
  const m = membres.find((x) => x.uid === uid || x.nom === nom);
  if (!m) return;
  const j = (await db().doc(`pointage_jours/${idJour(date, m.cle)}`).get()).data();
  if (SITUATIONS_SANS_ACTIVITE.includes(j?.situation)) refus("Cette personne est déclarée en repos, malade ou en congé aujourd'hui : pas d'activité à enregistrer.");
}

/** Nouvelle ligne, ou reprise d'une ligne de la personne (ou saisie pour elle) qui n'est pas encore validée */
async function enregistrerActivite(request) {
  const u = await utilisateur(request);
  const v = request.data || {};
  const refLigne = v.id ? db().doc(`activites/${String(v.id).slice(0, 60)}`) : null;
  const existante = refLigne ? await refLigne.get() : null;
  const pour = !existante && v.pour ? await personneAssistee(u, String(v.pour)) : null;
  const metier = existante?.exists ? existante.data().metier : pour?.metier || metierDe(u);
  if (!metier) refus("Votre poste n'est pas encore rattaché à un métier : demandez à la Direction de le renseigner sur votre compte.", "permission-denied");
  const l = nettoyerActivite(v, metier);
  const erreur = controlerActivite(l, metier);
  if (erreur) refus(erreur, "invalid-argument");
  const now = Date.now();
  const auteur = { uid: u.uid, nom: u.nom };
  const preuve = preuvePropre(v.preuve);
  // ACT-03 : la ligne documente une tâche affectée ; sans tâche, c'est une activité imprévue
  const idTache = existante?.exists ? existante.data().tache : v.tache;
  const refTache = idTache ? db().doc(`activites_taches/${String(idTache).slice(0, 60)}`) : null;
  const tache = refTache ? (await refTache.get()).data() : null;
  if (refTache && (!tache || tache.uid !== (existante?.exists ? existante.data().uid : pour?.uid || u.uid))) refus("Tâche introuvable.", "not-found");
  const suiteTache = async (idLigne) => {
    if (!tache) return;
    let suite;
    try { suite = apresLigne(tache, idLigne, l); } catch (e) { refus(e.message); }
    await refTache.update({ ...suite, histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `Rapport : ${l.statut}`, motif: l.motif }) });
    if (suite.etat === "bloquee") await prevenir([tache.par.uid], { titre: "Tâche bloquée", corps: `${tache.nom} : ${tache.titre}. ${l.motif}`, tag: `tache-${refTache.id}` });
  };
  if (v.id) {
    const s = existante;
    const ref = refLigne;
    if (!s.exists || (s.data().uid !== u.uid && s.data().saisiePar?.uid !== u.uid)) refus("Activité introuvable.", "not-found");
    if (s.data().etat === "validee") refus("Cette activité est déjà validée.");
    await suiteTache(ref.id);
    await ref.update({ ...l, ...(preuve ? { preuve } : {}), etat: "soumise", decision: null, histo: FieldValue.arrayUnion({ at: now, par: auteur, action: "Corrigée" }) });
    return { ok: true, id: ref.id };
  }
  const date = horloge(now).date;
  await controlerJour(date, pour?.nom || u.nom, pour?.uid || u.uid);
  const ref = db().collection("activites").doc();
  await suiteTache(ref.id);
  await ref.set({ ...l, date, uid: pour?.uid || u.uid, nom: pour?.nom || u.nom, metier, preuve, etat: "soumise", decision: null, saisiePar: pour ? auteur : null, tache: refTache?.id || null, tacheTitre: tache?.titre || null, at: now, histo: [{ at: now, par: auteur, action: pour ? "Saisie pour la personne" : "Soumise" }] });
  return { ok: true, id: ref.id };
}

const prevenir = (uids, message) => envoyer(uids.filter((x) => !String(x).startsWith("sans-compte:")), message).catch((e) => console.warn("Notification de tâche :", e.message));

/** ACT-03 : le responsable du métier affecte une tâche avec échéance */
async function affecterTache(request) {
  const u = await utilisateur(request);
  const v = request.data || {};
  const p = await personneDe(String(v.pour || ""));
  if (!metiersValides(u).includes(p.metier)) refus("Vous n'êtes pas responsable de ce métier.", "permission-denied");
  if (p.uid === u.uid) refus("Une tâche s'affecte à une autre personne.");
  if (p.sansCompte && !metiersAssistes(u).includes(p.metier)) refus("Cette personne n'a pas de compte.");
  const t = nettoyerTache(v);
  const now = Date.now();
  const erreur = controlerTache(t, horloge(now).date);
  if (erreur) refus(erreur, "invalid-argument");
  const par = { uid: u.uid, nom: u.nom };
  const ref = db().collection("activites_taches").doc();
  await ref.set({ ...t, uid: p.uid, nom: p.nom, metier: p.metier, sansCompte: p.sansCompte, par, at: now, etat: "affectee", blocage: null, ligne: null, histo: [{ at: now, par, action: "Affectée" }] });
  await prevenir([p.uid], { titre: "Nouvelle tâche", corps: `${t.titre} (échéance ${t.echeance.split("-").reverse().join("/")}), par ${u.nom}`, tag: `tache-${ref.id}` });
  return { ok: true, id: ref.id };
}

/** Prendre en charge, signaler un blocage, annuler */
async function agirTache(request) {
  const u = await utilisateur(request);
  const { id, action, motif } = request.data || {};
  const ref = db().doc(`activites_taches/${String(id || "x").slice(0, 60)}`);
  const t = (await ref.get()).data();
  if (!t) refus("Tâche introuvable.", "not-found");
  if (!(action === "annuler" ? peutAnnulerTache(u, t) : peutAgirSurTache(u, t))) refus("Cette tâche ne vous est pas affectée.", "permission-denied");
  let suite;
  try { suite = agirSurTache(t, action, motif); } catch (e) { refus(e.message); }
  const now = Date.now();
  await ref.update({ ...suite, histo: FieldValue.arrayUnion({ at: now, par: { uid: u.uid, nom: u.nom }, action, motif: suite.blocage || suite.motifAnnulation || "" }) });
  if (action === "bloquer") await prevenir([t.par.uid], { titre: "Tâche bloquée", corps: `${t.nom} : ${t.titre}. ${suite.blocage}`, tag: `tache-${ref.id}` });
  if (action === "annuler") await prevenir([t.uid], { titre: "Tâche annulée", corps: `${t.titre}. ${suite.motifAnnulation}`, tag: `tache-${ref.id}` });
  return { ok: true };
}

/** Mes tâches, et celles que j'ai affectées ; les tâches closes restent visibles 14 jours */
async function listerTaches(request) {
  const u = await utilisateur(request);
  const [a, b] = await Promise.all([db().collection("activites_taches").where("uid", "==", u.uid).get(), db().collection("activites_taches").where("par.uid", "==", u.uid).get()]);
  const limite = Date.now() - 14 * 86400000;
  const lire = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((t) => tacheOuverte(t) || t.at >= limite).sort((x, y) => String(x.echeance).localeCompare(String(y.echeance)));
  return { miennes: lire(a), affectees: lire(b), aujourdhui: horloge(Date.now()).date };
}

/** Lignes que la personne doit décider, et celles qu'elle a saisies pour d'autres */
async function listerActivites(request) {
  const u = await utilisateur(request);
  if (!peutValiderActivites(u) && !peutAssisterActivites(u)) refus("Réservé aux responsables.", "permission-denied");
  const depuis = horloge(Date.now() - 14 * 86400000).date;
  const lignes = (await db().collection("activites").where("date", ">=", depuis).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  return {
    aValider: lignes.filter((l) => l.etat === "soumise" && peutDeciderActivite(u, l)).sort((a, b) => a.at - b.at),
    saisies: lignes.filter((l) => l.saisiePar?.uid === u.uid).sort((a, b) => b.at - a.at),
  };
}

/** ACT-04 : accepter ou retourner une ligne, avec motif */
async function decisionActivite(request) {
  const u = await utilisateur(request);
  const valider = request.data?.decision === "valider";
  const motif = String(request.data?.motif ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!valider && motif.length < 4) refus("Indiquer le motif du retour.", "invalid-argument");
  const ref = db().doc(`activites/${String(request.data?.id || "x").slice(0, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Activité introuvable.", "not-found");
    if (s.data().uid === u.uid || s.data().saisiePar?.uid === u.uid) refus("Vous ne pouvez pas valider votre propre activité ni celle que vous avez saisie.", "permission-denied");
    if (!peutDeciderActivite(u, s.data())) refus("Cette activité est validée par le responsable de ce métier.", "permission-denied");
    if (s.data().etat !== "soumise") refus("Cette activité n'attend pas de décision.");
    const decision = { par: { uid: u.uid, nom: u.nom }, at: Date.now(), valide: valider, motif };
    const refTache = s.data().tache ? db().doc(`activites_taches/${s.data().tache}`) : null;
    const tache = refTache ? await tx.get(refTache) : null;
    const suite = tache?.exists ? apresDecision(tache.data(), ref.id, valider) : null;
    if (suite) tx.update(refTache, suite);
    tx.update(ref, { etat: valider ? "validee" : "retournee", decision, histo: FieldValue.arrayUnion({ at: decision.at, par: decision.par, action: valider ? "Validée" : "Retournée", motif }) });
  });
  return { ok: true };
}

export const COMMANDES_ACTIVITES = { enregistrerActivite, listerActivites, decisionActivite, affecterTache, agirTache, listerTaches };
