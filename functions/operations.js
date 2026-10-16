// =============================================================
// Module OPÉRATIONS — lot O1 : commandes serveur (cahier des charges V5.0 du 16/10/2026)
// Logique : shared/operations/index.js. Toutes les écritures passent ici (règles : lecture seule côté application).
//
// Collections :
//   ops_config/config            rôles nominatifs (responsables, coordinateurs, superviseurs des départs, superviseurs de site)
//   ops_affectations/{cle}       affectation ACTIVE d'une ressource (une seule : P_<nom> ou V_<plaque>) ; la lecture et
//                                l'écriture dans une transaction garantissent l'exclusivité, même en saisies simultanées
//   ops_mouvements/{id}          historique des affectations (ouverture, clôture, transfert)
//   ops_preenregistrements/{id}  chauffeurs attendus : prévu → parti (transit Hors site) → arrivé, ou annulé
//   ops_sejours/{id}             présence continue sur un site physique, de l'arrivée confirmée à la sortie
//   ops_tentatives/{id}          affectations refusées (double affectation), avec alerte rouge
//   ops_journal/{id}             journal d'audit de toutes les actions
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import {
  HORS_SITE, contextesOps, fusionnerConfigOps, personnesOps, clePersonneOps, cleVehiculeOps, estChauffeur,
  peutEcrireSur, peutPreenregistrer, ecritPartout, peutParametrerOps,
  conflitAffectation, messageConflit, controlerHorsSite, controlerPreenregistrement, preOuvert, controlerHeureReelle,
} from "./shared/operations/index.js";
import { tousLesSites } from "./shared/sites.js";

const db = () => getFirestore();

class ErreurOps extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurOps(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const lireConfig = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const lireContextes = async () => contextesOps(tousLesSites((await db().doc("config/sites").get()).data()?.ajouts || []));
async function lirePersonnes() {
  const [personnel, comptes] = await Promise.all([db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get()]);
  return personnesOps(personnel.data()?.personnel || [], comptes.docs.map((d) => ({ uid: d.id, ...d.data() })));
}
const quand = (at) => new Date(at).toISOString().slice(0, 16).replace("T", " ");

/** Ressource désignée par la commande : personne de la liste, ou véhicule (plaque) */
async function ressourceDe(v) {
  if (v.type === "vehicule") {
    const immat = texte(v.immat, 30).toUpperCase();
    if (immat.length < 3) refus("Immatriculation manquante.", "invalid-argument");
    return { type: "vehicule", cle: cleVehiculeOps(immat), nom: immat };
  }
  const p = (await lirePersonnes()).find((x) => x.cle === v.cle);
  if (!p) refus("Choisir la personne dans la liste du personnel.", "invalid-argument");
  return { type: "personne", cle: p.cle, nom: p.nom, poste: p.poste, categorie: p.categorie, uid: p.uid, chauffeur: estChauffeur(p) };
}

// ---------------------------------------------------------------- Notifications
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) { console.log(`${message.tag} : aucun téléphone abonné pour ${liste.length} compte(s)`); return 0; }
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=operations", tag: message.tag },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });
  const echecs = res.responses.map((r) => (r.success ? null : `${r.error?.code || "?"} : ${r.error?.message || ""}`)).filter(Boolean);
  if (echecs.length) console.warn(`Échecs d'envoi (${echecs.length}) :`, [...new Set(echecs)].join(" | "));
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/** Responsables d'un ou plusieurs contextes : superviseurs de ces sites, responsables des opérations, coordinateurs */
const responsablesDe = (cfg, contextes) => [
  ...cfg.superviseurs.filter((s) => contextes.some((c) => (c === HORS_SITE ? s.horsSite : s.sites.includes(c)))).map((s) => s.uid),
  ...cfg.responsables.map((x) => x.uid), ...cfg.coordinateurs.map((x) => x.uid),
];
async function uidsParRole(roles) {
  const snap = await db().collection("utilisateurs").where("roleCaisse", "in", roles).get();
  return snap.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}
const journal = (tx, u, action, details) =>
  tx.set(db().collection("ops_journal").doc(), { at: Date.now(), par: signature(u), action, ...details });

// ---------------------------------------------------------------- Affectation (cœur de l'exclusivité)
/**
 * Dans une transaction : ferme l'affectation active (si `fermer`) et active `cible` pour la ressource.
 * Refus 409 (conflit) si la ressource est active ailleurs : la tentative est alors enregistrée et notifiée.
 */
async function activer(u, cfg, ressource, cible, { fermerAvant = false, motif = "" } = {}) {
  const ref = db().doc(`ops_affectations/${ressource.cle}`);
  const at = cible.depuis;
  const conflit = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const active = snap.exists ? snap.data() : null;
    if (!fermerAvant) {
      const c = conflitAffectation(active, cible);
      if (c) return c;
    }
    if (active && active.contexte === cible.contexte && !active.transit && active.statut === "actif") return null; // déjà là
    if (active?.statut === "actif") {
      tx.set(db().collection("ops_mouvements").doc(), { ...active, cle: ressource.cle, statut: "clos", jusqu: at, closPar: signature(u), motifCloture: motif || "Transfert" });
      if (active.sejourId) tx.update(db().doc(`ops_sejours/${active.sejourId}`), { departAt: at, clos: true, closPar: signature(u) });
    }
    const sejourRef = ressource.type === "personne" && cible.contexte !== HORS_SITE && !cible.transit ? db().collection("ops_sejours").doc() : null;
    if (sejourRef) tx.set(sejourRef, { cle: ressource.cle, nom: ressource.nom, site: cible.contexte, arriveeAt: at, departAt: null, clos: false, par: signature(u) });
    tx.set(ref, {
      cle: ressource.cle, type: ressource.type, nom: ressource.nom, poste: ressource.poste || "", statut: "actif",
      contexte: cible.contexte, lieu: cible.lieu || "", mission: cible.mission || "", transit: !!cible.transit,
      preenregistrementId: cible.preenregistrementId || null, depuis: at, sejourId: sejourRef?.id || null,
      par: signature(u), majLe: Date.now(),
    });
    journal(tx, u, cible.transit ? "Départ / transit" : "Affectation", { cle: ressource.cle, nom: ressource.nom, contexte: cible.contexte, lieu: cible.lieu || "", avant: active?.statut === "actif" ? active.contexte : null });
    return null;
  });
  if (!conflit) return;
  // Double affectation : tentative tracée, alerte rouge aux deux sites, RH et Direction, puis refus
  const now = Date.now();
  const tentative = { cle: ressource.cle, nom: ressource.nom, type: ressource.type, origine: conflit.origine, demande: conflit.demande, par: signature(u), at: now, motif: texte(motif) };
  await db().collection("ops_tentatives").add(tentative);
  await db().collection("ops_journal").add({ at: now, par: signature(u), action: "Affectation refusée (double affectation)", cle: ressource.cle, nom: ressource.nom, contexte: conflit.demande, origine: conflit.origine });
  const origineSite = conflit.origine.split(" (")[0];
  await prevenir([...responsablesDe(cfg, [origineSite, conflit.demande]), ...(await uidsParRole(["DG", "RAF"]))], {
    titre: `⛔ Affectation refusée : ${ressource.nom}`,
    corps: `Déjà enregistré(e) à ${conflit.origine} ; tentative sur ${conflit.demande} par ${u.nom}`, tag: `ops-conflit-${ressource.cle}`,
  }).catch((e) => console.error("Notification Opérations :", e));
  refus(messageConflit(ressource.nom, conflit, quand(now)), "aborted");
}

// ---------------------------------------------------------------- Commandes
async function enregistrerConfigOps(request) {
  const u = utilisateur(request);
  if (!peutParametrerOps(u)) refus("Réservé à la Direction.", "permission-denied");
  const cfg = fusionnerConfigOps(request.data || {});
  await db().doc("ops_config/config").set({ ...cfg, majLe: FieldValue.serverTimestamp(), majPar: signature(u) });
  await db().collection("ops_journal").add({ at: Date.now(), par: signature(u), action: "Rôles Opérations modifiés" });
  return { ok: true };
}

/** Pré-enregistrement d'un chauffeur avant départ (M. Ibrahim Traoré, responsable des opérations, coordinateur) */
async function creerPreenregistrement(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  if (!peutPreenregistrer(u, cfg)) refus("Réservé au superviseur des départs, au responsable des opérations et au coordinateur.", "permission-denied");
  const v = request.data || {};
  const p = { cle: texte(v.cle, 90), origine: texte(v.origine, 60), destination: texte(v.destination, 60), departPrevu: texte(v.departPrevu, 30), arriveePrevue: texte(v.arriveePrevue, 30), vehicule: texte(v.vehicule, 30).toUpperCase() };
  const [contextes, liste] = await Promise.all([lireContextes(), lirePersonnes()]);
  const erreur = controlerPreenregistrement(p, { contextes, personnes: liste });
  if (erreur) refus(erreur);
  const personne = liste.find((x) => x.cle === p.cle);
  const ouverts = (await db().collection("ops_preenregistrements").where("cle", "==", p.cle).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const deja = preOuvert(ouverts, p.cle);
  if (deja) refus(`${personne.nom} a déjà un pré-enregistrement ouvert vers ${deja.destination}. Modifiez-le ou annulez-le.`);
  const now = Date.now();
  const ref = await db().collection("ops_preenregistrements").add({
    ...p, nom: personne.nom, poste: personne.poste, etat: "prevu", par: signature(u), at: now, departAt: null, arriveeAt: null,
    histo: [{ at: now, par: signature(u), action: `Pré-enregistré vers ${p.destination}` }],
  });
  await db().collection("ops_journal").add({ at: now, par: signature(u), action: "Pré-enregistrement", cle: p.cle, nom: personne.nom, contexte: p.destination });
  await prevenir(responsablesDe(cfg, [p.destination]), {
    titre: `🚚 Chauffeur attendu à ${p.destination}`, corps: `${personne.nom} · départ prévu ${quand(p.departPrevu)}${p.origine ? ` depuis ${p.origine}` : ""}`, tag: `ops-pre-${ref.id}`,
  }).catch((e) => console.error("Notification Opérations :", e));
  return { ok: true, id: ref.id };
}

/** Modification avant départ (destination, dates, véhicule) ; ancien et nouveau sites prévenus */
async function modifierPreenregistrement(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  if (!peutPreenregistrer(u, cfg)) refus("Réservé au superviseur des départs, au responsable des opérations et au coordinateur.", "permission-denied");
  const v = request.data || {};
  const ref = db().doc(`ops_preenregistrements/${texte(v.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Pré-enregistrement introuvable.", "not-found");
  const avant = s.data();
  if (avant.etat !== "prevu") refus("Seul un pré-enregistrement « Prévu » se modifie (pas après le départ).");
  const p = { cle: avant.cle, origine: texte(v.origine ?? avant.origine, 60), destination: texte(v.destination ?? avant.destination, 60), departPrevu: texte(v.departPrevu ?? avant.departPrevu, 30), arriveePrevue: texte(v.arriveePrevue ?? avant.arriveePrevue, 30), vehicule: texte(v.vehicule ?? avant.vehicule, 30).toUpperCase() };
  const erreur = controlerPreenregistrement(p, { contextes: await lireContextes(), personnes: await lirePersonnes() });
  if (erreur) refus(erreur);
  const motif = texte(v.motif);
  const now = Date.now();
  await ref.update({ ...p, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: avant.destination !== p.destination ? `Destination changée : ${avant.destination} → ${p.destination}` : "Modifié", note: motif }) });
  if (avant.destination !== p.destination) {
    await prevenir(responsablesDe(cfg, [avant.destination, p.destination]), {
      titre: `🔁 Destination changée : ${avant.nom}`, corps: `${avant.destination} → ${p.destination}${motif ? ` · ${motif}` : ""}`, tag: `ops-pre-${ref.id}`,
    }).catch((e) => console.error("Notification Opérations :", e));
  }
  return { ok: true };
}

async function annulerPreenregistrement(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  if (!peutPreenregistrer(u, cfg)) refus("Réservé au superviseur des départs, au responsable des opérations et au coordinateur.", "permission-denied");
  const ref = db().doc(`ops_preenregistrements/${texte(request.data?.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Pré-enregistrement introuvable.", "not-found");
  if (s.data().etat !== "prevu") refus("Seul un pré-enregistrement « Prévu » s'annule ; après le départ, confirmer l'arrivée ou faire une sortie.");
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de l'annulation.");
  await ref.update({ etat: "annule", histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Annulé", note: motif }) });
  await prevenir(responsablesDe(cfg, [s.data().destination]), { titre: `Annulé : ${s.data().nom}`, corps: `Arrivée à ${s.data().destination} annulée · ${motif}`, tag: `ops-pre-${ref.id}` }).catch(() => {});
  return { ok: true };
}

/** Départ réel : l'affectation actuelle est close, le chauffeur passe en transit (Hors site) vers sa destination */
async function declarerDepart(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const ref = db().doc(`ops_preenregistrements/${texte(v.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Pré-enregistrement introuvable.", "not-found");
  const pre = s.data();
  if (pre.etat !== "prevu") refus("Ce départ est déjà déclaré (ou annulé).");
  const actuelle = (await db().doc(`ops_affectations/${pre.cle}`).get()).data();
  const lieuActuel = actuelle?.statut === "actif" ? actuelle.contexte : pre.origine;
  if (!peutPreenregistrer(u, cfg) && !(lieuActuel && peutEcrireSur(u, cfg, lieuActuel))) refus("Vous ne pouvez pas déclarer ce départ.", "permission-denied");
  const at = texte(v.at, 30);
  const erreur = controlerHeureReelle(at);
  if (erreur) refus(erreur);
  const ressource = { type: "personne", cle: pre.cle, nom: pre.nom, poste: pre.poste };
  await activer(u, cfg, ressource, { contexte: HORS_SITE, lieu: `En transit vers ${pre.destination}`, mission: "Transit", transit: true, preenregistrementId: ref.id, depuis: Date.parse(at) },
    { fermerAvant: true, motif: `Départ vers ${pre.destination}` });
  await ref.update({ etat: "parti", departAt: Date.parse(at), provenanceReelle: lieuActuel || "", histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Parti${lieuActuel ? ` de ${lieuActuel}` : ""} le ${quand(at)}` }) });
  return { ok: true };
}

/**
 * Arrivée physique confirmée par le superviseur du site d'accueil (ou responsable / coordinateur) : affectation
 * active et séjour à partir de l'heure réelle. Chauffeur sans pré-enregistrement : refusé, sauf exception tracée
 * (responsable des opérations ou coordinateur, motif obligatoire, superviseurs des départs prévenus).
 */
async function confirmerArrivee(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const at = texte(v.at, 30);
  let pre = null; let refPre = null; let site = texte(v.site, 60);
  if (v.id) {
    refPre = db().doc(`ops_preenregistrements/${texte(v.id, 60)}`);
    const s = await refPre.get();
    if (!s.exists) refus("Pré-enregistrement introuvable.", "not-found");
    pre = s.data();
    if (!["prevu", "parti"].includes(pre.etat)) refus("Ce chauffeur n'est plus attendu (déjà arrivé ou annulé).");
    site = pre.destination;
  }
  if (!(await lireContextes()).includes(site) || site === HORS_SITE) refus("Site d'arrivée inconnu.", "invalid-argument");
  if (!peutEcrireSur(u, cfg, site)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${site}.`, "permission-denied");
  const erreur = controlerHeureReelle(at, { apres: pre?.departAt ? new Date(pre.departAt).toISOString() : null });
  if (erreur) refus(erreur);
  const ressource = pre ? { type: "personne", cle: pre.cle, nom: pre.nom, poste: pre.poste } : await ressourceDe({ type: "personne", cle: texte(v.cle, 90) });
  const exception = !pre && ressource.chauffeur;
  if (exception) {
    if (!ecritPartout(u, cfg)) refus("Chauffeur non pré-enregistré : arrivée refusée. Seuls le responsable des opérations ou le coordinateur peuvent régulariser, avec un motif.");
    if (texte(v.motif).length < 4) refus("Régularisation exceptionnelle : motif obligatoire.");
  }
  await activer(u, cfg, ressource, { contexte: site, preenregistrementId: refPre?.id || null, depuis: Date.parse(at) }, { motif: texte(v.motif) });
  if (refPre) await refPre.update({ etat: "arrive", arriveeAt: Date.parse(at), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Arrivée confirmée à ${site} le ${quand(at)}` }) });
  if (exception) {
    await db().collection("ops_journal").add({ at: Date.now(), par: signature(u), action: "Arrivée sans pré-enregistrement (régularisation exceptionnelle)", cle: ressource.cle, nom: ressource.nom, contexte: site, motif: texte(v.motif) });
    await prevenir(cfg.preenregistreurs.map((x) => x.uid), { titre: `Arrivée non pré-enregistrée : ${ressource.nom}`, corps: `${site} · régularisée par ${u.nom} · ${texte(v.motif)}`, tag: `ops-exception-${ressource.cle}` }).catch(() => {});
  }
  return { ok: true };
}

/**
 * Affectation directe (personnel non chauffeur, véhicules, missions Hors site) ; `transfert` : clôture de
 * l'affectation actuelle et activation de la nouvelle dans la même transaction, si la personne qui saisit
 * a les droits sur les deux contextes. Sinon une affectation active ailleurs est refusée (double affectation).
 */
async function affecterRessource(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const contexte = texte(v.contexte, 60);
  if (!(await lireContextes()).includes(contexte)) refus("Site inconnu.", "invalid-argument");
  if (!peutEcrireSur(u, cfg, contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${contexte}.`, "permission-denied");
  const cible = { contexte, lieu: texte(v.lieu, 120), mission: texte(v.mission, 200), depuis: Date.parse(texte(v.at, 30)) };
  const erreur = controlerHorsSite(cible) || controlerHeureReelle(texte(v.at, 30));
  if (erreur) refus(erreur);
  const ressource = await ressourceDe(v);
  if (ressource.chauffeur && contexte !== HORS_SITE) refus("Chauffeur : son arrivée sur un site passe par le pré-enregistrement (onglet Départs), puis la confirmation d'arrivée.");
  let fermerAvant = false;
  if (v.transfert) {
    const actuelle = (await db().doc(`ops_affectations/${ressource.cle}`).get()).data();
    if (actuelle?.statut === "actif" && !peutEcrireSur(u, cfg, actuelle.contexte)) refus(`Transfert impossible : vous n'avez pas les droits sur ${actuelle.contexte}. Le site d'origine doit d'abord faire la sortie.`, "permission-denied");
    fermerAvant = true;
  }
  await activer(u, cfg, ressource, cible, { fermerAvant, motif: texte(v.motif) });
  return { ok: true };
}

/** Sortie du site (fin d'affectation, fin du séjour) */
async function sortirRessource(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const ref = db().doc(`ops_affectations/${texte(v.cle, 90)}`);
  const at = texte(v.at, 30);
  const erreur = controlerHeureReelle(at);
  if (erreur) refus(erreur);
  const motif = texte(v.motif);
  if (motif.length < 3) refus("Indiquer le motif de la sortie (repos, fin de mission, mutation…).");
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().statut !== "actif") refus("Aucune affectation active.");
    const a = s.data();
    if (!peutEcrireSur(u, cfg, a.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${a.contexte}.`, "permission-denied");
    tx.set(db().collection("ops_mouvements").doc(), { ...a, statut: "clos", jusqu: Date.parse(at), closPar: signature(u), motifCloture: motif });
    if (a.sejourId) tx.update(db().doc(`ops_sejours/${a.sejourId}`), { departAt: Date.parse(at), clos: true, closPar: signature(u) });
    tx.update(ref, { statut: "clos", jusqu: Date.parse(at), majLe: Date.now(), par: signature(u) });
    journal(tx, u, "Sortie", { cle: a.cle, nom: a.nom, contexte: a.contexte, motif });
  });
  return { ok: true };
}

export const COMMANDES_OPERATIONS = {
  enregistrerConfigOps, creerPreenregistrement, modifierPreenregistrement, annulerPreenregistrement,
  declarerDepart, confirmerArrivee, affecterRessource, sortirRessource,
};
