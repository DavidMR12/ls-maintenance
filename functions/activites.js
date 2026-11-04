// =============================================================
// Rapports d'activité (cahier V1.1, §11 à §14) : tous les métiers depuis la v170 ; le métier vient du poste (shared/activites/index.js).
// Logique pure : shared/activites/index.js. Collection écrite uniquement ici :
//   activites/{id}  { date, uid, nom, metier, code, libelle, champs, debut, fin, statut, resultat, motif, preuve, etat, decision, saisiePar, histo }
// Chacun saisit pour lui-même, à la date du jour ; un responsable du terrain peut saisir pour une personne sans téléphone (`saisiePar`).
// Le responsable du métier valide ou retourne chaque ligne, jamais la sienne ni celle qu'il a saisie. Les responsables lisent par commande.
//   activites/… aussi : source, application, verrou (ligne préremplie, ACT-07 : le fait d'origine est écrit ici et ne se modifie pas)
//   activites/… aussi : activité commune (ACT-02) : une seule ligne d'origine (participants, liees) porte le livrable et se décide ;
//   chaque participant a une copie (communeDe) dans son rapport, qui suit la décision et ne compte jamais comme un livrable de plus
//   activites_favoris/{uid}  { liste } : favoris de la personne (ACT-02)
//   activites_taches/{id}  { titre, consigne, echeance, uid, nom, metier, sansCompte, par, at, etat, blocage, ligne, histo } : tâches affectées (ACT-03), lues par commande
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { metierDe, nettoyerActivite, controlerActivite, peutDeciderActivite, metiersValides, metiersAssistes, nettoyerParticipants, peutValiderActivites, peutAssisterActivites, SITUATIONS_SANS_ACTIVITE } from "./shared/activites/index.js";
import { nettoyerTache, controlerTache, agirSurTache, apresLigne, apresDecision, peutAgirSurTache, peutAnnulerTache, tacheOuverte, modifierEcheance, planRappels, planVeille, alertesDirection, joursDeRetard, ETATS_RAPPEL } from "./shared/activites/taches.js";
import { favoriDepuis, ajouterFavori, brouillonsDeLaVeille, suggestionsCaisse, suggestionsMaintenance, suggestionsConvois } from "./shared/activites/prefill.js";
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
  if (SITUATIONS_SANS_ACTIVITE.includes(j?.situation)) refus(`${nom} est déclaré(e) en repos, malade ou en congé aujourd'hui : pas d'activité à enregistrer.`);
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
  // ACT-07 : une ligne préremplie garde le fait d'origine, relu ici ; l'employé complète le reste
  const dejaSource = existante?.exists && existante.data().source ? existante.data() : null;
  const origine = dejaSource || (v.source && !v.id ? await suggestionServeur(u, metier, String(v.source)) : null);
  if (origine) Object.assign(l, { code: origine.code, libelle: origine.libelle, debut: origine.debut, statut: "terminee", motif: "", champs: { ...l.champs, ...origine.verrou } });
  const erreur = controlerActivite(l, metier);
  if (erreur) refus(erreur, "invalid-argument");
  const now = Date.now();
  const auteur = { uid: u.uid, nom: u.nom };
  const preuve = preuvePropre(v.preuve);
  if (existante?.exists && existante.data().communeDe) refus("Activité commune : seule la personne qui l'a saisie peut la corriger.");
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
    await Promise.all((s.data().liees || []).map((id) => db().doc(`activites/${id}`).update({ ...l, etat: "soumise", decision: null })));
    return { ok: true, id: ref.id };
  }
  const date = horloge(now).date;
  await controlerJour(date, pour?.nom || u.nom, pour?.uid || u.uid);
  let noms = [];
  if (!pour) { try { noms = nettoyerParticipants(v.participants, u.nom); } catch (e) { refus(e.message, "invalid-argument"); } }
  const participants = await Promise.all(noms.map(personneDe));
  for (const p of participants) await controlerJour(date, p.nom, p.uid);
  const liens = participants.map(() => db().collection("activites").doc());
  const ref = db().collection("activites").doc();
  await suiteTache(ref.id);
  await ref.set({ ...l, date, uid: pour?.uid || u.uid, nom: pour?.nom || u.nom, metier, preuve, etat: "soumise", decision: null, saisiePar: pour ? auteur : null, tache: refTache?.id || null, tacheTitre: tache?.titre || null, source: origine?.source || null, application: origine?.application || null, verrou: origine?.verrou || null,
    participants: participants.map((p) => ({ uid: p.uid, nom: p.nom })), liees: liens.map((r) => r.id), at: now, histo: [{ at: now, par: auteur, action: pour ? "Saisie pour la personne" : "Soumise" }] });
  await Promise.all(participants.map((p, i) => liens[i].set({ ...l, date, uid: p.uid, nom: p.nom, metier, preuve, etat: "soumise", decision: null, communeDe: ref.id, auteurCommune: auteur, at: now, histo: [{ at: now, par: auteur, action: "Participation déclarée" }] })));
  if (participants.length) await prevenir(participants.map((p) => p.uid), { titre: "Activité commune", corps: `${u.nom} vous a indiqué(e) comme participant(e) : ${l.libelle}.`, tag: `commune-${ref.id}` });
  return { ok: true, id: ref.id };
}

/** Opérations de la personne aujourd'hui, pas encore reprises dans une ligne de son rapport */
async function suggestionsDuJour(u, metier, lignes) {
  const now = Date.now();
  const date = horloge(now).date;
  const debut = Date.parse(`${date}T00:00:00Z`);
  let liste = [];
  if (["finance", "direction"].includes(metier)) {
    const s = await db().collection("demandes").where("updatedAt", ">=", debut).get();
    liste = suggestionsCaisse(s.docs.map((d) => ({ id: d.id, ...d.data() })), u.uid, debut, metier);
  } else if (metier === "maintenance") {
    const s = await db().collection("mnt_activite").where("at", ">=", debut).get();
    const miennes = s.docs.map((d) => d.data()).filter((a) => a.nature === "creation" && a.par?.nom === u.nom && String(a.cle).startsWith("entree_"));
    const entrees = await Promise.all(miennes.map(async (a) => { const id = String(a.cle).slice(7); return { id, at: a.at, ...(await db().doc(`entries/${id}`).get()).data() }; }));
    liste = suggestionsMaintenance(entrees, debut);
  } else if (metier === "chauffeur") {
    const s = await db().collection("ops_convois").where("date", "==", date).get();
    liste = suggestionsConvois(s.docs.map((d) => d.data()), u.nom);
  }
  const prises = new Set(lignes.map((l) => l.source).filter(Boolean));
  return liste.filter((x) => !prises.has(x.source));
}

const mesLignes = async (uid) => (await db().collection("activites").where("uid", "==", uid).get()).docs.map((d) => d.data());

async function suggestionServeur(u, metier, source) {
  const trouvee = (await suggestionsDuJour(u, metier, await mesLignes(u.uid))).find((x) => x.source === source);
  if (!trouvee) refus("Cette opération n'est plus à reprendre : elle est déjà dans votre rapport.");
  return trouvee;
}

/** Aides à la saisie : favoris, opérations du jour, dernière journée, camion du Pointage */
async function aidesActivites(request) {
  const u = await utilisateur(request);
  const metier = metierDe(u);
  if (!metier) return { favoris: [], suggestions: [], veille: { date: null, brouillons: [] }, vehicule: "" };
  const lignes = await mesLignes(u.uid);
  const date = horloge(Date.now()).date;
  const membres = (await db().doc(`pointage_equipes/${ID_PARTICIPANTS}`).get()).data()?.membres || [];
  const m = membres.find((x) => x.uid === u.uid);
  const jour = m ? (await db().doc(`pointage_jours/${idJour(date, m.cle)}`).get()).data() : null;
  return {
    favoris: (await db().doc(`activites_favoris/${u.uid}`).get()).data()?.liste || [],
    suggestions: await suggestionsDuJour(u, metier, lignes), veille: brouillonsDeLaVeille(lignes, date, metier), vehicule: jour?.details?.vehicule || "",
  };
}

async function enregistrerFavori(request) {
  const u = await utilisateur(request);
  const f = favoriDepuis(request.data, metierDe(u));
  if (!f) refus("Choisir l'activité.", "invalid-argument");
  const ref = db().doc(`activites_favoris/${u.uid}`);
  let liste;
  try { liste = ajouterFavori((await ref.get()).data()?.liste || [], f, `f${Date.now()}`); } catch (e) { refus(e.message); }
  await ref.set({ liste });
  return { ok: true };
}

async function retirerFavori(request) {
  const u = await utilisateur(request);
  const ref = db().doc(`activites_favoris/${u.uid}`);
  await ref.set({ liste: ((await ref.get()).data()?.liste || []).filter((f) => f.id !== request.data?.id) });
  return { ok: true };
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

/** Rappels des tâches en retard : un message par personne et par responsable, marqué pour ne pas partir deux fois dans la journée */
export async function tournerRappelsTaches(maintenant = Date.now()) {
  const date = horloge(maintenant).date;
  const s = await db().collection("activites_taches").where("etat", "in", ETATS_RAPPEL).get();
  const taches = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  const { dues, personnes, responsables } = planRappels(taches, date);
  const retard = (t) => { const j = joursDeRetard(t, date); return `${t.titre} (${j} j de retard)`; };
  await Promise.all(personnes.map((p) => prevenir([p.uid], { titre: "Tâche en retard", corps: p.taches.map(retard).join(" ; "), tag: `taches-retard-${date}` })));
  await Promise.all(responsables.map((p) => prevenir([p.uid], { titre: `${p.taches.length} tâche(s) affectée(s) en retard`, corps: p.taches.map((t) => `${t.nom} : ${retard(t)}${t.etat === "bloquee" ? ", bloquée" : ""}`).join(" ; "), tag: `taches-retard-resp-${date}` })));
  await Promise.all(dues.map((t) => db().doc(`activites_taches/${t.id}`).update({ relanceLe: date })));
  const veille = planVeille(taches, date);
  await Promise.all(veille.destinataires.map((p) => prevenir([p.uid], { titre: "Tâche à finir demain", corps: p.taches.map((t) => (t.sansCompte ? `${t.nom} : ${t.titre}` : t.titre)).join(" ; "), tag: `taches-veille-${date}` })));
  await Promise.all(veille.dues.map((t) => db().doc(`activites_taches/${t.id}`).update({ rappelVeille: date })));
  const graves = alertesDirection(taches, date);
  if (graves.length) {
    const direction = (await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get()).docs.filter((d) => d.data().actif !== false).map((d) => d.id);
    await prevenir(direction, { titre: `${graves.length} tâche(s) en retard de plus de deux semaines`, corps: graves.map((t) => `${t.nom} : ${retard(t)}, affectée par ${t.par?.nom}${t.etat === "bloquee" ? ", bloquée" : ""}`).join(" ; "), tag: `taches-direction-${date}` });
    await Promise.all(graves.map((t) => db().doc(`activites_taches/${t.id}`).update({ alerteDirection: date })));
  }
  return { taches: dues.length, veille: veille.dues.length, direction: graves.length };
}
export const rappelsTachesActivite = onSchedule({ schedule: "0 8 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 }, () => tournerRappelsTaches());

/** Prendre en charge, signaler un blocage, annuler */
async function agirTache(request) {
  const u = await utilisateur(request);
  const { id, action, motif } = request.data || {};
  const ref = db().doc(`activites_taches/${String(id || "x").slice(0, 60)}`);
  const t = (await ref.get()).data();
  if (!t) refus("Tâche introuvable.", "not-found");
  if (!(["annuler", "valider"].includes(action) ? peutAnnulerTache(u, t) : peutAgirSurTache(u, t)))
    refus(action === "valider" ? "Seuls le responsable qui a affecté la tâche et la Direction la valident." : "Cette tâche ne vous est pas affectée.", "permission-denied");
  let suite;
  try { suite = agirSurTache(t, action, motif); } catch (e) { refus(e.message); }
  const now = Date.now();
  if (action === "valider") {
    const jours = joursDeRetard(t, horloge(now).date);
    suite.validationDirecte = { ...suite.validationDirecte, at: now, par: { uid: u.uid, nom: u.nom }, enRetardDe: jours > 0 ? jours : 0 };
  }
  await ref.update({ ...suite, histo: FieldValue.arrayUnion({ at: now, par: { uid: u.uid, nom: u.nom }, action, motif: suite.blocage || suite.motifAnnulation || suite.validationDirecte?.note || "" }) });
  if (action === "valider") await prevenir(concernes(t, u), { titre: "Tâche validée", corps: `${t.nom} : ${t.titre}, validée par ${u.nom}.`, tag: `tache-${ref.id}` });
  if (action === "bloquer") await prevenir([t.par.uid], { titre: "Tâche bloquée", corps: `${t.nom} : ${t.titre}. ${suite.blocage}`, tag: `tache-${ref.id}` });
  if (action === "annuler") await prevenir(concernes(t, u), { titre: "Tâche annulée", corps: `${t.nom} : ${t.titre}, par ${u.nom}. ${suite.motifAnnulation}`, tag: `tache-${ref.id}` });
  return { ok: true };
}

/** La personne concernée et, si la Direction agit à sa place, le responsable qui a affecté la tâche */
const concernes = (t, u) => [t.uid, ...(t.par?.uid && t.par.uid !== u.uid ? [t.par.uid] : [])];

/** Nouvelle échéance : par la personne qui a affecté la tâche, ou la Direction */
async function modifierEcheanceTache(request) {
  const u = await utilisateur(request);
  const { id, echeance, motif } = request.data || {};
  const ref = db().doc(`activites_taches/${String(id || "x").slice(0, 60)}`);
  const t = (await ref.get()).data();
  if (!t) refus("Tâche introuvable.", "not-found");
  if (!peutAnnulerTache(u, t)) refus("Réservé à la personne qui a affecté la tâche et à la Direction.", "permission-denied");
  let suite;
  try { suite = modifierEcheance(t, echeance, motif, horloge(Date.now()).date); } catch (e) { refus(e.message); }
  const note = String(motif).replace(/\s+/g, " ").trim().slice(0, 300);
  await ref.update({ ...suite, histo: FieldValue.arrayUnion({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, action: `Échéance : ${t.echeance} → ${suite.echeance}`, motif: note }) });
  await prevenir(concernes(t, u), { titre: "Échéance modifiée", corps: `${t.nom} : ${t.titre}. Nouvelle échéance le ${suite.echeance.split("-").reverse().join("/")}, par ${u.nom}. ${note}`, tag: `tache-${ref.id}` });
  return { ok: true };
}

/** Mes tâches, et celles que j'ai affectées ; les tâches closes restent visibles 14 jours */
async function listerTaches(request) {
  const u = await utilisateur(request);
  const [a, b] = await Promise.all([db().collection("activites_taches").where("uid", "==", u.uid).get(), db().collection("activites_taches").where("par.uid", "==", u.uid).get()]);
  const limite = Date.now() - 14 * 86400000;
  const lire = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((t) => tacheOuverte(t) || t.at >= limite).sort((x, y) => String(x.echeance).localeCompare(String(y.echeance)));
  // Direction et support : toutes les tâches à faire, pour agir sur celles des autres responsables
  const direction = u.roleCaisse === "DG" || u.support;
  const toutes = direction ? lire(await db().collection("activites_taches").where("etat", "in", [...ETATS_RAPPEL, "realisee"]).get()).filter((t) => t.par?.uid !== u.uid) : [];
  return { miennes: lire(a), affectees: lire(b), toutes, aujourdhui: horloge(Date.now()).date };
}

/** Une personne déclarée à tort se retire : la ligne d'origine ne la porte plus, sa copie reste comme trace */
async function contesterParticipation(request) {
  const u = await utilisateur(request);
  const motif = String(request.data?.motif ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (motif.length < 4) refus("Indiquer le motif.", "invalid-argument");
  const ref = db().doc(`activites/${String(request.data?.id || "x").slice(0, 60)}`);
  const s = await ref.get();
  if (!s.exists || s.data().uid !== u.uid || !s.data().communeDe) refus("Participation introuvable.", "not-found");
  if (s.data().etat !== "soumise") refus("Cette activité a déjà été décidée.");
  const refOrigine = db().doc(`activites/${s.data().communeDe}`);
  const o = (await refOrigine.get()).data();
  await ref.update({ etat: "contestee", motif });
  await refOrigine.update({ participants: (o.participants || []).filter((p) => p.uid !== u.uid), liees: (o.liees || []).filter((id) => id !== ref.id), contestations: [...(o.contestations || []), { nom: u.nom, motif, at: Date.now() }] });
  await prevenir([o.uid], { titre: "Participation contestée", corps: `${u.nom} : ${o.libelle}. ${motif}`, tag: `commune-${refOrigine.id}` });
  return { ok: true };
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
    for (const id of s.data().liees || []) tx.update(db().doc(`activites/${id}`), { etat: valider ? "validee" : "retournee", decision });
    tx.update(ref, { etat: valider ? "validee" : "retournee", decision, histo: FieldValue.arrayUnion({ at: decision.at, par: decision.par, action: valider ? "Validée" : "Retournée", motif }) });
  });
  return { ok: true };
}

export const COMMANDES_ACTIVITES = { enregistrerActivite, listerActivites, decisionActivite, affecterTache, agirTache, modifierEcheanceTache, listerTaches, aidesActivites, enregistrerFavori, retirerFavori, contesterParticipation };
