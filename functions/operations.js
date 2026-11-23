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
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { createHash } from "node:crypto";
import { msDe } from "./shared/caisse/index.js";
import {
  HORS_SITE, contextesOps, fusionnerConfigOps, personnesOps, clePersonneOps, cleVehiculeOps, estChauffeur,
  peutEcrireSur, peutDeclarerEquipe, peutPreenregistrer, ecritPartout, peutParametrerOps,
  estSiteConvoi, peutConvoyer, infosVehicule, immatSousTraitant, idJournee, lignesARelancer, joursDeRetard, NOMS_DESTINATAIRES_PRODUCTION, productionRenseignee,
  conflitAffectation, messageConflit, controlerHorsSite, controlerPreenregistrement, preOuvert, controlerHeureReelle,
  idConvoi, nettoyerLigneConvoi, controlerConvoi, conducteurDe, controlerArriveeConvoi, dureeConvoi, chevauche,
  ETATS_CAMION, controlerEtatCamion, conflitEtat, indisponibiliteA, SERVICES_EQUIPE, controlerEquipe, servicesManquants,
  jourLocal, jsonStable, contenuRapport, estResponsableOps, peutTraiterTicket, STATUTS_TICKET, joursDeSejour, niveauSejour,
  serieService, SEUIL_CAMION, panneDepasse, cleAlerte,
} from "./shared/operations/index.js";
import { tousLesSites } from "./shared/sites.js";
import { bloquerSiSanction } from "./sanctions-blocage.js";
import { couperAuMot } from "./shared/texte.js";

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
    const infos = infosVehicule(v);
    // Sous-traitant : immatriculation préfixée « ST » (demande des Opérations du 21/10/2026)
    const immat = infos.sousTraitant ? immatSousTraitant(texte(v.immat, 30)) : texte(v.immat, 30).toUpperCase();
    if (immat.replace(/^ST /, "").length < 3) refus("Immatriculation manquante.", "invalid-argument");
    // Formation du 19/10/2026 (point 8) : engin ou camion, sous-traitant éventuel, modèle (véhicule hors registre)
    return { type: "vehicule", cle: cleVehiculeOps(immat), nom: immat, ...infos };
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
  await journaliser(liste, { ...message, url: "/?module=operations" }, "operations");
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
    if (active && active.contexte === cible.contexte && !active.transit && active.statut === "actif") {
      // Déjà là : seules les informations du véhicule (nature, sous-traitant, modèle) peuvent être complétées
      if (ressource.type === "vehicule" && ["nature", "sousTraitant", "modele"].some((k) => (active[k] ?? null) !== (ressource[k] ?? null) && (ressource[k] || active[k]))) {
        tx.update(ref, { nature: ressource.nature, sousTraitant: ressource.sousTraitant, modele: ressource.modele, majLe: Date.now() });
      }
      return null;
    }
    if (active?.statut === "actif") {
      tx.set(db().collection("ops_mouvements").doc(), { ...active, cle: ressource.cle, statut: "clos", jusqu: at, closPar: signature(u), motifCloture: motif || "Transfert" });
      if (active.sejourId) tx.update(db().doc(`ops_sejours/${active.sejourId}`), { departAt: at, clos: true, closPar: signature(u) });
    }
    const sejourRef = ressource.type === "personne" && cible.contexte !== HORS_SITE && !cible.transit ? db().collection("ops_sejours").doc() : null;
    if (sejourRef) tx.set(sejourRef, { cle: ressource.cle, nom: ressource.nom, site: cible.contexte, arriveeAt: at, departAt: null, clos: false, par: signature(u) });
    tx.set(ref, {
      cle: ressource.cle, type: ressource.type, nom: ressource.nom, poste: ressource.poste || "", uid: ressource.uid || null, statut: "actif",
      contexte: cible.contexte, lieu: cible.lieu || "", mission: cible.mission || "", transit: !!cible.transit,
      preenregistrementId: cible.preenregistrementId || null, depuis: at, sejourId: sejourRef?.id || null,
      ...(ressource.type === "vehicule" ? { nature: ressource.nature || "camion", sousTraitant: ressource.sousTraitant || null, modele: ressource.modele || "" } : {}),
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
  await db().collection("ops_alertes").add({ regle: "AFF-001", niveau: "rouge", contexte: conflit.demande, contexteOrigine: conflit.origine, ressource: ressource.nom,
    titre: `⛔ Affectation refusée : ${ressource.nom}`, corps: `Déjà à ${conflit.origine} ; tentative sur ${conflit.demande} par ${u.nom}`, statut: "active", at: now, lus: {}, ticket: null });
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
    ...p, nom: personne.nom, poste: personne.poste, uid: personne.uid || null, etat: "prevu", par: signature(u), at: now, departAt: null, arriveeAt: null,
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
  const ressource = { type: "personne", cle: pre.cle, nom: pre.nom, poste: pre.poste, uid: pre.uid || null };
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
/**
 * Formation du 19/10/2026 (point 2) : une date de plus de 24 h dans le passé (affectation, arrivée, sortie) est
 * rétroactive : réservée à la Direction générale (et au support), tracée dans le journal des Opérations.
 */
const RETROACTIF_MS = 24 * 3600000;
const estDirection = (u) => u.support === true || u.roleCaisse === "DG";
function controlerRetroactif(u, at) {
  const t = Date.parse(at);
  if (Number.isFinite(t) && Date.now() - t > RETROACTIF_MS && !estDirection(u)) refus("Date de plus de 24 h dans le passé : seule la Direction générale peut saisir une date rétroactive.", "permission-denied");
  return Number.isFinite(t) && Date.now() - t > RETROACTIF_MS;
}
async function tracerRetroactif(u, ressource, contexte, at, action) {
  await db().collection("ops_journal").add({ at: Date.now(), par: signature(u), action: `${action} à date rétroactive (${quand(at)})`, cle: ressource.cle, nom: ressource.nom, contexte });
}

/** Correction, par la Direction, de la date de début d'une affectation en cours (et du séjour), tracée */
async function corrigerDateAffectation(request) {
  const u = utilisateur(request);
  if (!estDirection(u)) refus("Réservé à la Direction générale.", "permission-denied");
  const cle = texte(request.data?.cle, 90);
  const at = texte(request.data?.at, 30);
  const motif = texte(request.data?.motif);
  const erreur = controlerHeureReelle(at);
  if (erreur) refus(erreur);
  if (motif.length < 4) refus("Indiquer le motif de la correction.");
  const ref = db().doc(`ops_affectations/${cle}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().statut !== "actif") refus("Aucune affectation en cours pour cette ressource.", "not-found");
    const a = s.data();
    tx.update(ref, { depuis: Date.parse(at), majLe: Date.now(), corrections: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), avant: a.depuis, apres: Date.parse(at), motif }) });
    if (a.sejourId) tx.update(db().doc(`ops_sejours/${a.sejourId}`), { arriveeAt: Date.parse(at) });
    journal(tx, u, `Date d'affectation corrigée : ${quand(a.depuis)} → ${quand(at)}`, { cle, nom: a.nom, contexte: a.contexte, motif });
  });
  return { ok: true };
}

/** Destinataires des alertes de production (point 10) : liste des Paramètres, sinon Mme TANO et Mme KONE (par leur nom) */
async function destinatairesProduction(cfg) {
  if (cfg.destinatairesProduction?.length) return cfg.destinatairesProduction.map((x) => x.uid);
  const s = await db().collection("utilisateurs").where("nom", "in", NOMS_DESTINATAIRES_PRODUCTION).get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}

/**
 * « Camion journalier » (formation du 19/10/2026, points 5 et 11) : sur un site sans convoi, la journée de travail est
 * enregistrée en une fois : une ligne par camion en production (chauffeur, production au tonnage / à la journée / à la
 * demi-journée / à l'heure, BL). Même document que les convois (`ops_convois`, mode « journee », réalisé), donc mêmes
 * chiffres de l'accueil, même suivi des BL et des alertes. Un camion en panne ouverte dans la Maintenance est refusé.
 */
async function enregistrerJourneeProduction(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const contexte = texte(v.contexte, 60);
  const date = texte(v.date, 10);
  if (!(await lireContextes()).includes(contexte) || contexte === HORS_SITE) refus("Choisir le site.", "invalid-argument");
  if (estSiteConvoi(cfg, contexte)) refus(`${contexte} fonctionne en convois : utilisez « Créer un convoi ».`);
  if (!peutEcrireSur(u, cfg, contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${contexte}.`, "permission-denied");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > jourLocal(Date.now())) refus("Date de la journée invalide (pas dans le futur).");
  if (Date.now() - Date.parse(`${date}T00:00:00Z`) > 2 * 86400000 && !(u.support || u.roleCaisse === "DG")) refus("Journée de plus de 48 h : seule la Direction peut l'enregistrer.", "permission-denied");
  const vehicules = lignesConvoi(v.vehicules, await lirePersonnes());
  if (!vehicules.length) refus("Ajouter au moins un camion en production.");
  await bloquerChauffeurs(vehicules, date);
  const vus = new Set();
  for (const l of vehicules) {
    if (!l.immat) refus("Immatriculation obligatoire pour chaque camion.");
    if (vus.has(l.cleVehicule)) refus(`${l.immat} figure deux fois.`);
    vus.add(l.cleVehicule);
    if (await panneOuverte(l.immat)) refus(`${l.immat} : panne ouverte dans la Maintenance, pas en production.`);
  }
  const refCompteur = db().doc(`ops_compteurs/JR_${cleVehiculeOps(contexte)}_${date}`);
  const now = Date.now();
  const id = await db().runTransaction(async (tx) => {
    const s = await tx.get(refCompteur);
    const n = ((s.exists && s.data().n) || 0) + 1;
    const ident = idJournee(contexte, date, n);
    tx.set(refCompteur, { n });
    tx.set(db().doc(`ops_convois/${ident}`), {
      id: ident, mode: "journee", contexte, date, mission: "Journée de production", depart: contexte, destination: contexte, lieu: "", vehicules,
      statut: "arrive", departAt: Date.parse(`${date}T06:00:00Z`), arriveeAt: Date.parse(`${date}T18:00:00Z`), duree: null, aCompleter: [], par: signature(u), at: now,
      histo: [{ at: now, par: signature(u), action: "Journée de production enregistrée" }],
    });
    journal(tx, u, "Camion journalier enregistré", { convoi: ident, contexte });
    return ident;
  });
  return { ok: true, id };
}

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
  const retroArrivee = controlerRetroactif(u, at);
  const ressource = pre ? { type: "personne", cle: pre.cle, nom: pre.nom, poste: pre.poste, uid: pre.uid || null } : await ressourceDe({ type: "personne", cle: texte(v.cle, 90) });
  // Formation du 19/10/2026 (point 8) : l'arrivée sans pré-enregistrement est ouverte à tout le personnel (chauffeurs
  // compris), confirmée visuellement sur place par le superviseur du site d'accueil ; pour un chauffeur, motif tracé
  const exception = !pre && ressource.chauffeur;
  if (exception && texte(v.motif).length < 4) refus("Chauffeur arrivé sans pré-enregistrement : indiquer le motif (ex. monté plus tôt, présence constatée sur le site).");
  await activer(u, cfg, ressource, { contexte: site, preenregistrementId: refPre?.id || null, depuis: Date.parse(at) }, { motif: texte(v.motif) });
  if (retroArrivee) await tracerRetroactif(u, ressource, site, at, "Arrivée confirmée");
  // Formation du 19/10/2026 (point 10) : arrivée constatée après la date prévue → alerte Opérations, service financier, Direction
  const retard = pre ? joursDeRetard(pre.arriveePrevue, Date.parse(at)) : 0;
  if (retard > 0) {
    const fin = await destinatairesProduction(cfg);
    await creerAlerte(`RET-001_${refPre.id}`, { regle: "RET-001", niveau: "orange", contexte: site, ressource: ressource.nom,
      titre: `⏰ Arrivée en retard : ${ressource.nom}`, corps: `${site} · arrivé(e) le ${quand(at)} au lieu du ${String(pre.arriveePrevue).slice(0, 10).split("-").reverse().join("/")} (${retard} j de retard)` },
    [...cfg.responsables, ...cfg.coordinateurs, ...cfg.preenregistreurs].map((x) => x.uid).concat(fin, await uidsParRole(["DG", "RAF"]))).catch((e) => console.error("Alerte retard :", e));
  }
  if (refPre) await refPre.update({ etat: "arrive", arriveeAt: Date.parse(at), ...(retard ? { retardJours: retard } : {}), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Arrivée confirmée à ${site} le ${quand(at)}` }) });
  if (exception) {
    await db().collection("ops_journal").add({ at: Date.now(), par: signature(u), action: "Arrivée sans pré-enregistrement (présence constatée sur le site)", cle: ressource.cle, nom: ressource.nom, contexte: site, motif: texte(v.motif) });
    await prevenir(cfg.preenregistreurs.map((x) => x.uid), { titre: `Arrivée non pré-enregistrée : ${ressource.nom}`, corps: `${site} · constatée par ${u.nom} · ${texte(v.motif)}`, tag: `ops-exception-${ressource.cle}` }).catch(() => {});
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
  const retro = controlerRetroactif(u, texte(v.at, 30));
  const ressource = await ressourceDe(v);
  // Demande du 18/10/2026 : un chauffeur déjà présent sur un site peut y être affecté directement, avec un motif tracé ;
  // un déplacement vers un site passe toujours par le pré-enregistrement puis la confirmation d'arrivée
  const motifChauffeur = texte(v.motifChauffeur, 200);
  if (ressource.chauffeur && contexte !== HORS_SITE && motifChauffeur.length < 4) refus("Chauffeur affecté directement : indiquer le motif (ex. déjà présent sur le site). Pour un déplacement, utiliser le pré-enregistrement (onglet Départs).");
  let fermerAvant = false;
  if (v.transfert) {
    const actuelle = (await db().doc(`ops_affectations/${ressource.cle}`).get()).data();
    if (actuelle?.statut === "actif" && !peutEcrireSur(u, cfg, actuelle.contexte)) refus(`Transfert impossible : vous n'avez pas les droits sur ${actuelle.contexte}. Le site d'origine doit d'abord faire la sortie.`, "permission-denied");
    fermerAvant = true;
  }
  await activer(u, cfg, ressource, cible, { fermerAvant, motif: texte(v.motif) });
  if (retro) await tracerRetroactif(u, ressource, contexte, texte(v.at, 30), "Affectation");
  if (ressource.chauffeur && contexte !== HORS_SITE) {
    await db().collection("ops_journal").add({ at: Date.now(), par: signature(u), action: "Chauffeur affecté directement (sans pré-enregistrement)", cle: ressource.cle, nom: ressource.nom, contexte, motif: motifChauffeur });
  }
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

// =============================================================================================== Lot O2
// Collections : ops_convois/{CV-AAAAMMJJ-SITE-NN} (numéro par ops_compteurs/{site}_{date}), ops_occupations/{cle}
// (camion ou chauffeur engagé dans un convoi en route : verrou pris dans la transaction du départ, levé à l'arrivée),
// ops_etats_camions (créneaux horodatés ; une PANNE crée la panne dans la Maintenance, seule à la clôturer),
// ops_equipes (déclarations Maintenance / HSE par site, date, rotation).

/** Pannes ouvertes d'un camion dans la Maintenance (la clôture est un acte de la Maintenance) */
async function panneOuverte(immat) {
  const snap = await db().collection("entries").where("camion", "==", immat).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).find((e) => e.type === "panne" && e.statut !== "termine") || null;
}
/**
 * Créneaux d'un camion ; la fin d'une PANNE est celle de la Maintenance (fermeture de la tâche) : tant qu'elle
 * n'est pas clôturée là-bas, la panne reste ouverte.
 */
async function lireEtats(cle) {
  const etats = (await db().collection("ops_etats_camions").where("cle", "==", cle).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  return Promise.all(etats.map(async (e) => {
    if (e.etat !== "panne" || !e.entreeMaintenance) return e;
    const m = (await db().doc(`entries/${e.entreeMaintenance}`).get()).data();
    return m?.statut === "termine" ? { ...e, fin: Date.parse(m.closed_at || "") || Date.now() } : e;
  }));
}

/** Sanction validée (David, 10/11/2026) : aucun chauffeur ni suppléant mis à pied ou licencié sur un convoi / une journée */
const bloquerChauffeurs = (lignes, date) => bloquerSiSanction(lignes.flatMap((l) => [l.chauffeurNom, l.suppleantNom].filter(Boolean).map((nom) => ({ nom, date }))));

/** Lignes du convoi : chauffeurs et suppléants pris dans la liste du personnel */
function lignesConvoi(vehicules, personnes) {
  return (Array.isArray(vehicules) ? vehicules : []).slice(0, 30).map((x) => {
    const l = nettoyerLigneConvoi(x);
    const p = personnes.find((y) => y.cle === l.chauffeur);
    const s = l.suppleant ? personnes.find((y) => y.cle === l.suppleant) : null;
    if (l.chauffeur && !p) refus(`${l.immat || "Véhicule"} : chauffeur introuvable dans la liste du personnel.`, "invalid-argument");
    if (l.suppleant && !s) refus(`${l.immat || "Véhicule"} : suppléant introuvable dans la liste du personnel.`, "invalid-argument");
    return { ...l, chauffeurNom: p?.nom || "", suppleantNom: s?.nom || "" };
  });
}

async function creerConvoi(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const c = {
    contexte: texte(v.contexte, 60), lieu: texte(v.lieu, 120), date: texte(v.date, 10), mission: texte(v.mission, 200),
    depart: texte(v.depart, 120), destination: texte(v.destination, 120), vehicules: lignesConvoi(v.vehicules, await lirePersonnes()),
  };
  const erreur = controlerConvoi(c, { contextes: await lireContextes() });
  if (erreur) refus(erreur);
  await bloquerChauffeurs(c.vehicules, c.date);
  // Formation du 19/10/2026 (point 5) : le convoi ne s'applique qu'aux sites à convoi (Tongon) ; ailleurs, journée de travail
  if (c.contexte !== HORS_SITE && !estSiteConvoi(cfg, c.contexte)) refus(`${c.contexte} fonctionne à la journée : utilisez « Camion journalier » (le convoi est réservé à ${(cfg.sitesConvoi || []).join(", ") || "Tongon"}).`);
  if (!peutConvoyer(u, cfg, c.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${c.contexte}.`, "permission-denied");
  const refCompteur = db().doc(`ops_compteurs/${cleVehiculeOps(c.contexte)}_${c.date}`);
  const now = Date.now();
  const id = await db().runTransaction(async (tx) => {
    const s = await tx.get(refCompteur);
    const n = ((s.exists && s.data().n) || 0) + 1;
    const ident = idConvoi(c.contexte, c.date, n);
    tx.set(refCompteur, { n });
    tx.set(db().doc(`ops_convois/${ident}`), {
      ...c, id: ident, statut: "prevu", departAt: null, arriveeAt: null, duree: null, aCompleter: [], par: signature(u), at: now,
      histo: [{ at: now, par: signature(u), action: "Convoi créé (prévu)" }],
    });
    journal(tx, u, "Convoi créé", { convoi: ident, contexte: c.contexte });
    return ident;
  });
  return { ok: true, id };
}

/** Modification d'un convoi encore prévu (véhicules, chauffeurs, mission, trajet) */
async function modifierConvoi(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const ref = db().doc(`ops_convois/${texte(v.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Convoi introuvable.", "not-found");
  const avant = s.data();
  if (avant.statut !== "prevu") refus("Seul un convoi « Prévu » se modifie ; après le départ, saisir l'arrivée.");
  if (!peutConvoyer(u, cfg, avant.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${avant.contexte}.`, "permission-denied");
  const c = { ...avant, mission: texte(v.mission ?? avant.mission, 200), depart: texte(v.depart ?? avant.depart, 120), destination: texte(v.destination ?? avant.destination, 120),
    lieu: texte(v.lieu ?? avant.lieu, 120), vehicules: v.vehicules ? lignesConvoi(v.vehicules, await lirePersonnes()) : avant.vehicules };
  const erreur = controlerConvoi(c, { contextes: await lireContextes() });
  if (erreur) refus(erreur);
  await bloquerChauffeurs(c.vehicules, c.date);
  await ref.update({ mission: c.mission, depart: c.depart, destination: c.destination, lieu: c.lieu, vehicules: c.vehicules, aCompleter: [],
    histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Modifié", note: texte(v.motif) }) });
  return { ok: true };
}

/**
 * Départ réel (CNV-003) : chauffeur effectivement arrivé et affecté au site (pré-enregistrement insuffisant), camion
 * disponible (ni panne ouverte, ni maintenance, lavage ou arrêt en cours), équipes Maintenance et HSE déclarées et
 * présentes (sinon « À compléter », le convoi reste prévu), aucun chevauchement : chaque camion et chaque chauffeur
 * est verrouillé (ops_occupations) dans la même transaction que le départ.
 */
async function departConvoi(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const ref = db().doc(`ops_convois/${texte(v.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Convoi introuvable.", "not-found");
  const convoi = s.data();
  if (convoi.statut !== "prevu") refus("Ce convoi est déjà parti (ou annulé).");
  if (!peutConvoyer(u, cfg, convoi.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${convoi.contexte}.`, "permission-denied");
  const at = texte(v.at, 30);
  const erreurHeure = controlerHeureReelle(at);
  if (erreurHeure) refus(erreurHeure);
  const t = Date.parse(at);
  await bloquerChauffeurs(convoi.vehicules || [], String(at).slice(0, 10));
  // Compléments saisis au départ (kilométrage, BL, tonnage, état, contrôle HSE)
  const complements = new Map((Array.isArray(v.vehicules) ? v.vehicules : []).map((x) => [cleVehiculeOps(x.immat), nettoyerLigneConvoi(x)]));
  const lignes = convoi.vehicules.map((l) => {
    const x = complements.get(l.cleVehicule);
    return x ? { ...l, kmDepart: x.kmDepart ?? l.kmDepart, tonnage: x.tonnage ?? l.tonnage, duree: x.duree ?? l.duree, bl: x.bl || l.bl, blPhoto: x.blPhoto || l.blPhoto || null, etatDepart: x.etatDepart || l.etatDepart, controleHse: x.controleHse || l.controleHse } : l;
  });
  const problemes = [];
  for (const l of lignes) {
    const cond = conducteurDe(l);
    const a = (await db().doc(`ops_affectations/${cond.cle}`).get()).data();
    if (!a || a.statut !== "actif" || a.transit || a.contexte !== convoi.contexte) {
      problemes.push(`${cond.nom} n'est pas arrivé(e) et affecté(e) à ${convoi.contexte}${a?.statut === "actif" ? ` (actuellement : ${a.contexte}${a.transit ? ", en transit" : ""})` : ""}.`);
    }
    const panne = await panneOuverte(l.immat);
    if (panne) problemes.push(`${l.immat} : panne ouverte dans la Maintenance — remise en service à faire dans la Maintenance.`);
    const indispo = indisponibiliteA(await lireEtats(l.cleVehicule), t);
    if (indispo) problemes.push(`${l.immat} : ${ETATS_CAMION[indispo.etat].toLowerCase()} en cours (${quand(indispo.debut)} → ${indispo.fin ? quand(indispo.fin) : "…"}).`);
  }
  // Convois déjà arrivés qui chevauchent un départ antidaté
  const recents = (await db().collection("ops_convois").where("date", ">=", new Date(t - 3 * 86400000).toISOString().slice(0, 10)).get()).docs
    .map((d) => d.data()).filter((x) => x.id !== convoi.id && x.statut === "arrive" && chevauche(t, null, x.departAt, x.arriveeAt));
  for (const x of recents) {
    for (const l of lignes) {
      if (x.vehicules.some((y) => y.cleVehicule === l.cleVehicule)) problemes.push(`${l.immat} : déjà dans le convoi ${x.id} à ce moment-là.`);
      if (x.vehicules.some((y) => conducteurDe(y).cle === conducteurDe(l).cle)) problemes.push(`${conducteurDe(l).nom} : déjà dans le convoi ${x.id} à ce moment-là.`);
    }
  }
  if (problemes.length) refus(`Départ refusé : ${problemes.join(" ")}`);
  // Équipes Maintenance et HSE (EQP-002)
  const equipes = (await db().collection("ops_equipes").where("contexte", "==", convoi.contexte).get()).docs.map((d) => d.data());
  const manquants = servicesManquants(equipes, convoi.contexte, t);
  if (manquants.length) {
    const noms = manquants.map((m) => SERVICES_EQUIPE[m]).join(" et ");
    await ref.update({ aCompleter: manquants, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `À compléter : équipe ${noms} non déclarée ou absente au départ` }) });
    await prevenir(responsablesDe(cfg, [convoi.contexte]), { titre: `À compléter : ${convoi.id}`, corps: `Équipe ${noms} non déclarée ou absente à ${quand(at)} (${convoi.contexte})`, tag: `ops-convoi-${convoi.id}` }).catch(() => {});
    refus(`À COMPLÉTER : équipe ${noms} non déclarée (ou aucun membre présent) à ${convoi.contexte} à ${quand(at)}. Le convoi reste prévu.`);
  }
  // Verrous : chaque camion et chaque chauffeur ne peut être que dans un seul convoi en route
  const cles = [...lignes.map((l) => l.cleVehicule), ...lignes.map((l) => conducteurDe(l).cle)];
  await db().runTransaction(async (tx) => {
    const snaps = await Promise.all(cles.map((cle) => tx.get(db().doc(`ops_occupations/${cle}`))));
    const pris = snaps.map((x, i) => (x.exists && x.data().convoi && x.data().convoi !== convoi.id ? `${cles[i].replace(/^[PV]_/, "").replace(/_/g, " ")} (convoi ${x.data().convoi})` : null)).filter(Boolean);
    if (pris.length) refus(`Départ refusé : déjà en route dans un autre convoi — ${pris.join(", ")}.`, "aborted");
    const c = await tx.get(ref);
    if (c.data().statut !== "prevu") refus("Ce convoi est déjà parti.");
    cles.forEach((cle) => tx.set(db().doc(`ops_occupations/${cle}`), { convoi: convoi.id, depuis: t }));
    tx.update(ref, { statut: "en_route", departAt: t, vehicules: lignes, aCompleter: [],
      histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Parti le ${quand(at)}` }) });
    journal(tx, u, "Départ du convoi", { convoi: convoi.id, contexte: convoi.contexte });
  });
  return { ok: true };
}

/** Arrivée réelle : durée calculée, kilométrages, verrous levés */
async function arriveeConvoi(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const ref = db().doc(`ops_convois/${texte(v.id, 60)}`);
  const at = texte(v.at, 30);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Convoi introuvable.", "not-found");
    const convoi = s.data();
    if (convoi.statut !== "en_route") refus("Ce convoi n'est pas en route.");
    if (!peutConvoyer(u, cfg, convoi.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${convoi.contexte}.`, "permission-denied");
    const kms = new Map((Array.isArray(v.vehicules) ? v.vehicules : []).map((x) => [cleVehiculeOps(x.immat), nettoyerLigneConvoi(x).kmArrivee]));
    const lignes = convoi.vehicules.map((l) => {
      const kmArrivee = kms.get(l.cleVehicule) ?? l.kmArrivee;
      return { ...l, kmArrivee, distance: kmArrivee != null && l.kmDepart != null ? kmArrivee - l.kmDepart : null };
    });
    const erreur = controlerHeureReelle(at) || controlerArriveeConvoi(convoi, { at, vehicules: lignes, motifCompteur: v.motifCompteur });
    if (erreur) refus(erreur);
    const t = Date.parse(at);
    const cles = [...lignes.map((l) => l.cleVehicule), ...lignes.map((l) => conducteurDe(l).cle)];
    const occs = await Promise.all(cles.map((cle) => tx.get(db().doc(`ops_occupations/${cle}`))));
    occs.forEach((o) => { if (o.exists && o.data().convoi === convoi.id) tx.delete(o.ref); });
    tx.update(ref, { statut: "arrive", arriveeAt: t, duree: dureeConvoi(convoi.departAt, t), vehicules: lignes, motifCompteur: texte(v.motifCompteur),
      histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Arrivé le ${quand(at)}` }) });
    journal(tx, u, "Arrivée du convoi", { convoi: convoi.id, contexte: convoi.contexte });
  });
  return { ok: true };
}

/**
 * BL manquant (accueil, tuile « BL & documents ») : n° de BL d'un véhicule complété après le départ, par une personne
 * habilitée sur le site du convoi ; tracé dans l'historique du convoi.
 */
async function completerBLConvoi(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const bl = texte(v.bl, 120);
  // Formation du 19/10/2026 (point 9) : tonnage (ou jours / heures) saisi après coup, avec ou sans le BL
  const prod = v.production ? nettoyerLigneConvoi({ facturation: v.production.facturation, tonnage: v.production.tonnage, duree: v.production.duree }) : null;
  const avecProduction = prod && productionRenseignee(prod);
  if (bl.length < 2 && !avecProduction) refus("Indiquer le n° du bon de livraison ou la production (tonnage, journées, heures).");
  const blPhoto = nettoyerLigneConvoi({ blPhoto: v.photo }).blPhoto;
  const ref = db().doc(`ops_convois/${texte(v.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Convoi introuvable.", "not-found");
    const convoi = s.data();
    if (!["en_route", "arrive"].includes(convoi.statut)) refus("Le BL se complète après le départ du convoi.");
    if (!peutConvoyer(u, cfg, convoi.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${convoi.contexte}.`, "permission-denied");
    const cle = cleVehiculeOps(v.immat);
    if (!convoi.vehicules.some((l) => l.cleVehicule === cle)) refus("Véhicule absent de ce convoi.");
    const vehicules = convoi.vehicules.map((l) => (l.cleVehicule === cle ? { ...l, ...(bl.length >= 2 ? { bl } : {}), ...(blPhoto ? { blPhoto } : {}),
      ...(avecProduction ? { facturation: prod.facturation, tonnage: prod.tonnage, duree: prod.duree, productionSaisieLe: Date.now() } : {}) } : l));
    const quoi = [bl.length >= 2 && `BL ${bl}`, avecProduction && (prod.facturation === "tonnage" ? `${prod.tonnage} t` : `${prod.duree} ${prod.facturation === "heure" ? "h" : prod.facturation === "jour" ? "j" : "demi-j."}`)].filter(Boolean).join(" · ");
    tx.update(ref, { vehicules, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `${quoi} : ${String(v.immat || "").toUpperCase()}` }) });
    journal(tx, u, "BL complété", { convoi: convoi.id, contexte: convoi.contexte });
  });
  return { ok: true };
}

async function annulerConvoi(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const ref = db().doc(`ops_convois/${texte(request.data?.id, 60)}`);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de l'annulation.");
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Convoi introuvable.", "not-found");
    const convoi = s.data();
    if (!["prevu", "en_route"].includes(convoi.statut)) refus("Ce convoi est déjà arrivé ou annulé.");
    if (!peutConvoyer(u, cfg, convoi.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${convoi.contexte}.`, "permission-denied");
    const cles = [...convoi.vehicules.map((l) => l.cleVehicule), ...convoi.vehicules.map((l) => conducteurDe(l).cle)];
    const occs = await Promise.all(cles.map((cle) => tx.get(db().doc(`ops_occupations/${cle}`))));
    occs.forEach((o) => { if (o.exists && o.data().convoi === convoi.id) tx.delete(o.ref); });
    tx.update(ref, { statut: "annule", annulation: { at: Date.now(), par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Annulé", note: motif }) });
    journal(tx, u, "Convoi annulé", { convoi: convoi.id, contexte: convoi.contexte, motif });
  });
  return { ok: true };
}

/**
 * État d'un camion par créneau (CAM-002) : en service, maintenance quotidienne, lavage, arrêt complet, panne.
 * Les créneaux d'indisponibilité d'un même camion ne se chevauchent pas. Une PANNE crée la panne dans la
 * Maintenance (début réel, description) : sa clôture et la remise en service se font dans la Maintenance.
 */
async function declarerEtatCamion(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const e = { immat: texte(v.immat, 30).toUpperCase(), contexte: texte(v.contexte, 60), etat: texte(v.etat, 20), debut: texte(v.debut, 30),
    fin: v.etat === "panne" ? "" : texte(v.fin, 30), motif: texte(v.motif, 300), observations: texte(v.observations, 300) };
  const erreur = controlerEtatCamion(e, { contextes: await lireContextes() });
  if (erreur) refus(erreur);
  // Maintenance V5 (réponse de David du 17/10/2026) : l'état technique (panne, entretien, lavage, arrêt) est déclaré dans la
  // Maintenance, seule source ; les Opérations ne déclarent ici que les créneaux « en service »
  if (e.etat !== "service") refus("L'état technique (panne, entretien, lavage, arrêt) se déclare dans la Maintenance ; il apparaît ici automatiquement.");
  if (!peutConvoyer(u, cfg, e.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${e.contexte}.`, "permission-denied");
  const cle = cleVehiculeOps(e.immat);
  const existants = await lireEtats(cle);
  const conflit = conflitEtat(e, existants);
  if (conflit) refus(`${e.immat} : chevauche « ${ETATS_CAMION[conflit.etat]} » du ${quand(conflit.debut)}${conflit.fin ? ` au ${quand(conflit.fin)}` : ""}.`);
  if (e.etat === "panne" && await panneOuverte(e.immat)) refus(`${e.immat} : une panne est déjà ouverte dans la Maintenance.`);
  const now = Date.now();
  let entree = null;
  if (e.etat === "panne") {
    // Panne réelle : enregistrée dans la Maintenance (source unique), avec l'heure réelle du constat
    const refEntree = db().collection("entries").doc();
    await refEntree.set({
      ts: Timestamp.fromMillis(Date.parse(e.debut)), type: "panne", maintenancier: u.nom, camion: e.immat,
      site: e.contexte === HORS_SITE ? "Hors site" : e.contexte, description: e.motif, statut: "en_cours",
      closed_at: null, closed_by: null, resolution_note: null, duration_ms: null, origine: "operations", photoURL: null,
    });
    entree = refEntree.id;
  }
  const ref = await db().collection("ops_etats_camions").add({
    cle, immat: e.immat, contexte: e.contexte, etat: e.etat, debut: Date.parse(e.debut), fin: e.fin ? Date.parse(e.fin) : null,
    motif: e.motif, observations: e.observations, entreeMaintenance: entree, par: signature(u), at: now,
  });
  await db().collection("ops_journal").add({ at: now, par: signature(u), action: `État camion : ${ETATS_CAMION[e.etat]}`, nom: e.immat, contexte: e.contexte });
  return { ok: true, id: ref.id, entreeMaintenance: entree };
}

/** Fin d'un créneau (lavage, maintenance quotidienne, en service) ; une panne se clôture dans la Maintenance */
async function terminerEtatCamion(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const ref = db().doc(`ops_etats_camions/${texte(request.data?.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Créneau introuvable.", "not-found");
  const e = s.data();
  if (e.etat === "panne") refus("Une panne se clôture dans la Maintenance (fermeture de la tâche et remise en service).");
  if (e.fin) refus("Ce créneau est déjà terminé.");
  if (!peutConvoyer(u, cfg, e.contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${e.contexte}.`, "permission-denied");
  const fin = texte(request.data?.fin, 30);
  const erreur = controlerHeureReelle(fin, { apres: new Date(e.debut).toISOString() });
  if (erreur) refus(erreur);
  await ref.update({ fin: Date.parse(fin), finPar: signature(u) });
  await db().collection("ops_journal").add({ at: Date.now(), par: signature(u), action: `Fin : ${ETATS_CAMION[e.etat]}`, nom: e.immat, contexte: e.contexte });
  return { ok: true };
}

/** Déclaration d'équipe Maintenance ou HSE (EQP-001) : membres issus du personnel affecté au site */
async function declarerEquipe(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const personnes = await lirePersonnes();
  const eq = {
    contexte: texte(v.contexte, 60), date: texte(v.date, 10), service: texte(v.service, 20), rotation: texte(v.rotation, 40),
    chef: texte(v.chef, 90), activites: (Array.isArray(v.activites) ? v.activites : []).map((x) => texte(x, 40)).filter(Boolean).slice(0, 20),
    observations: texte(v.observations, 500),
    membres: (Array.isArray(v.membres) ? v.membres : []).slice(0, 60).map((m) => {
      const p = personnes.find((y) => y.cle === m.cle);
      return { cle: texte(m.cle, 90), nom: p?.nom || "?", fonction: p?.poste || "", presence: texte(m.presence, 20), debut: texte(m.debut, 5), fin: texte(m.fin, 5) };
    }),
  };
  if (!peutDeclarerEquipe(u, cfg, eq.contexte, eq.service)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${eq.contexte}.`, "permission-denied");
  const affectes = (await db().collection("ops_affectations").where("contexte", "==", eq.contexte).get()).docs
    .map((d) => d.data()).filter((a) => a.statut === "actif" && !a.transit).map((a) => a.cle);
  const erreur = controlerEquipe(eq, { contextes: await lireContextes(), affectes });
  if (erreur) refus(erreur);
  const chef = eq.membres.find((m) => m.cle === eq.chef);
  const now = Date.now();
  const id = texte(v.id, 60);
  if (id) {
    const ref = db().doc(`ops_equipes/${id}`);
    const s = await ref.get();
    if (!s.exists) refus("Équipe introuvable.", "not-found");
    await ref.update({ ...eq, chefNom: chef?.nom || "", histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Modifiée" }) });
    return { ok: true, id };
  }
  const ref = await db().collection("ops_equipes").add({ ...eq, chefNom: chef?.nom || "", par: signature(u), at: now, histo: [{ at: now, par: signature(u), action: "Déclarée" }] });
  await db().collection("ops_journal").add({ at: now, par: signature(u), action: `Équipe ${SERVICES_EQUIPE[eq.service]} déclarée`, contexte: eq.contexte });
  return { ok: true, id: ref.id };
}

// =============================================================================================== Lot O3
// Collections : ops_rapports/{site}_{date} (version courante, empreinte, contenu, versions), ops_attestations/{rapport}_v{n}
// (preuve de lecture par version), ops_alertes/{clé d'idempotence} (boîte d'alertes : niveau, statut, lectures),
// ops_tickets/{id} (tickets Maintenance des alertes camion 9 jours et panne > 48 h). Planificateur : alertesOperations.

const empreinte = (contenu) => createHash("sha256").update(jsonStable(contenu)).digest("hex");
const idRapport = (contexte, date) => `${cleVehiculeOps(contexte).slice(2)}_${date}`;
const listeDe = async (col, champ, valeur) => (await db().collection(col).where(champ, "==", valeur).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

/** Soumission (ou nouvelle version) du rapport d'un site pour une date : photographie du jour et empreinte */
async function soumettreRapport(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const v = request.data || {};
  const contexte = texte(v.contexte, 60); const date = texte(v.date, 10);
  if (!(await lireContextes()).includes(contexte)) refus("Site inconnu.", "invalid-argument");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > jourLocal(Date.now())) refus("Date du rapport invalide (pas dans le futur).");
  if (!peutEcrireSur(u, cfg, contexte)) refus(`Vous n'êtes pas habilité(e) à saisir pour ${contexte}.`, "permission-denied");
  if (v.neant && texte(v.motifNeant).length < 4) refus("Rapport « Aucune activité » : indiquer le motif.");
  const [convois, affectations, equipes, etats, alertes] = await Promise.all([
    listeDe("ops_convois", "contexte", contexte), listeDe("ops_affectations", "contexte", contexte), listeDe("ops_equipes", "contexte", contexte),
    listeDe("ops_etats_camions", "contexte", contexte), listeDe("ops_alertes", "contexte", contexte),
  ]);
  const contenu = contenuRapport({ contexte, date, convois, affectations: affectations.filter((a) => a.statut === "actif"), equipes, etats, alertes,
    observations: v.observations, neant: !!v.neant, motifNeant: v.motifNeant });
  const hash = empreinte(contenu);
  const ref = db().doc(`ops_rapports/${idRapport(contexte, date)}`);
  const now = Date.now();
  const version = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const avant = s.exists ? s.data() : null;
    if (avant && avant.hash === hash) refus(`Aucun changement depuis la version ${avant.version} : rien à soumettre.`);
    const n = (avant?.version || 0) + 1;
    tx.set(ref, {
      id: ref.id, contexte, date, version: n, hash, contenu, statut: "soumis", soumisPar: signature(u), soumisAt: now,
      versions: [...(avant?.versions || []), { version: n, hash, at: now, par: signature(u) }], rappelAt: null,
    });
    journal(tx, u, `Rapport soumis (version ${n})`, { contexte, date });
    return n;
  });
  await prevenir(cfg.responsables.map((x) => x.uid), {
    titre: `📋 Rapport à lire : ${contexte} — ${date.split("-").reverse().join("/")}`, corps: `Version ${version}${v.neant ? " (aucune activité)" : ""} · soumis par ${u.nom}`, tag: `ops-rapport-${ref.id}`,
  }).catch(() => {});
  return { ok: true, id: ref.id, version };
}

/**
 * Attestation personnelle de lecture (LCT-001) : seul le responsable des opérations, pour la version et l'empreinte
 * actuelles ; une attestation par rapport, site et version (jamais plusieurs sites d'un coup).
 */
async function attesterLecture(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  if (!estResponsableOps(u, cfg)) refus("Seul le responsable des opérations peut attester la lecture d'un rapport.", "permission-denied");
  const id = texte(request.data?.id, 120);
  const version = Number(request.data?.version);
  const s = await db().doc(`ops_rapports/${id}`).get();
  if (!s.exists) refus("Rapport introuvable.", "not-found");
  const r = s.data();
  if (r.version !== version) refus(`Une nouvelle version (${r.version}) a été soumise : relisez-la avant d'attester.`);
  const now = Date.now();
  const refA = db().doc(`ops_attestations/${id}_v${version}`);
  await db().runTransaction(async (tx) => {
    const a = await tx.get(refA);
    if (a.exists) refus("Cette version est déjà attestée.");
    tx.set(refA, { rapport: id, version, hash: r.hash, contexte: r.contexte, date: r.date, par: signature(u), role: "RESPONSABLE_OPERATIONS", at: now });
    tx.update(db().doc(`ops_rapports/${id}`), { statut: "lu", luVersion: version, luAt: now });
    journal(tx, u, `Lecture attestée (version ${version})`, { contexte: r.contexte, date: r.date });
  });
  return { ok: true };
}

/** Accusé de lecture d'une alerte (prise de connaissance, sans la fermer) */
async function accuserAlerte(request) {
  const u = utilisateur(request);
  const ref = db().doc(`ops_alertes/${texte(request.data?.id, 200)}`);
  if (!(await ref.get()).exists) refus("Alerte introuvable.", "not-found");
  await ref.update({ [`lus.${u.uid}`]: { nom: u.nom, at: Date.now() } });
  return { ok: true };
}

/** Résolution d'une alerte par un responsable habilité, avec justification (historique conservé) */
async function resoudreAlerte(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  const ref = db().doc(`ops_alertes/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists) refus("Alerte introuvable.", "not-found");
  const a = s.data();
  const autorise = ecritPartout(u, cfg) || (["CAM-001", "PAN-001"].includes(a.regle) && peutTraiterTicket(u, cfg)) || (a.contexte && peutEcrireSur(u, cfg, a.contexte));
  if (!autorise) refus("Vous ne pouvez pas résoudre cette alerte.", "permission-denied");
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer la justification de la résolution.");
  if (a.statut !== "active") refus("Cette alerte n'est plus active.");
  await ref.update({ statut: "resolue", resolution: { at: Date.now(), par: signature(u), motif } });
  return { ok: true };
}

/** Suivi d'un ticket Maintenance : à traiter → pris en charge → en attente de justificatif → clôturé (motif et action) */
async function majTicket(request) {
  const u = utilisateur(request);
  const cfg = await lireConfig();
  if (!peutTraiterTicket(u, cfg)) refus("Réservé aux responsables Maintenance et au responsable des opérations.", "permission-denied");
  const ref = db().doc(`ops_tickets/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists) refus("Ticket introuvable.", "not-found");
  const statut = texte(request.data?.statut, 30);
  if (!STATUTS_TICKET[statut]) refus("Statut inconnu.", "invalid-argument");
  const note = texte(request.data?.note);
  if (statut === "cloture" && note.length < 4) refus("Clôture : indiquer le motif et l'action réalisée.");
  if (s.data().statut === "cloture") refus("Ce ticket est déjà clôturé.");
  await ref.update({ statut, ...(statut === "cloture" ? { cloture: { at: Date.now(), par: signature(u), note } } : {}),
    histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: STATUTS_TICKET[statut], note }) });
  return { ok: true };
}

// ---------------------------------------------------------------- Moteur d'alertes (planificateur horaire)
/** Crée l'alerte si sa clé n'existe pas encore (une seule notification par épisode et par niveau) ; renvoie true si créée */
async function creerAlerte(cle, alerte, destinataires, ticket = null) {
  const ref = db().doc(`ops_alertes/${cle}`);
  const creee = await db().runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return false;
    let ticketId = null;
    if (ticket) {
      const refT = db().collection("ops_tickets").doc();
      ticketId = refT.id;
      tx.set(refT, { ...ticket, alerte: cle, statut: "a_traiter", at: Date.now(), histo: [{ at: Date.now(), par: { uid: null, nom: "Système" }, action: "Ticket ouvert" }] });
    }
    tx.set(ref, { ...alerte, cle, statut: "active", at: Date.now(), lus: {}, ticket: ticketId });
    return true;
  });
  if (creee) {
    await prevenir(destinataires, { titre: alerte.titre, corps: alerte.corps, tag: `ops-alerte-${cle}` }).catch((e) => console.error("Notification alerte :", e));
  }
  return creee;
}

export async function tournerAlertesOps(maintenant = Date.now()) {
  const debut = Date.now();
  const cfg = await lireConfig();
  const [dg, raf, rhCfg] = await Promise.all([uidsParRole(["DG"]), uidsParRole(["RAF"]), db().doc("rh_config/config").get()]);
  const rh = [...raf, ...(rhCfg.data()?.habiliteUids || [])];
  const maint = (cfg.maintenance || []).map((x) => x.uid);
  const bilan = { sejours: 0, camions: 0, pannes: 0, resolues: 0, rappels: 0, tonnage: 0, bl: 0 };
  const aujourdhui = jourLocal(maintenant);

  // Formation du 19/10/2026 (point 10) : tonnage non renseigné 3 jours après l'opération (une alerte par camion et par
  // opération) ; BL manquant, relancé tous les 7 jours ; destinataires : Mme TANO et Mme KONE (ou la liste des Paramètres)
  {
    const fin = await destinatairesProduction(cfg);
    const recents = (await db().collection("ops_convois").where("date", ">=", jourLocal(maintenant - 90 * 86400000)).get()).docs.map((d) => d.data());
    for (const x of lignesARelancer(recents, aujourdhui, { sorte: "tonnage", jours: 3 })) {
      if (await creerAlerte(`TON-001_${x.convoi}_${x.cle}`, { regle: "TON-001", niveau: "orange", contexte: x.contexte, ressource: x.immat,
        titre: `⚖️ Production non renseignée : ${x.immat}`, corps: `${x.contexte} · ${x.convoi} du ${x.date.split("-").reverse().join("/")} · ${x.jours} jours sans tonnage / durée` }, fin)) bilan.tonnage++;
    }
    for (const x of lignesARelancer(recents, aujourdhui, { sorte: "bl", jours: 7 })) {
      if (await creerAlerte(`BL-001_${x.convoi}_${x.cle}_${x.rang}`, { regle: "BL-001", niveau: "orange", contexte: x.contexte, ressource: x.immat,
        titre: `📄 BL manquant : ${x.immat}`, corps: `${x.contexte} · ${x.convoi} du ${x.date.split("-").reverse().join("/")} · ${x.jours} jours sans bon de livraison` }, fin)) bilan.bl++;
    }
  }

  // 0. Compte de la personne sur les affectations qui n'en ont pas (affectations d'avant la v82) : la personne peut lire la
  //    sienne, et le pointage du matin lui propose son site
  const docsActifs = (await db().collection("ops_affectations").where("statut", "==", "actif").get()).docs;
  const sansCompte = docsActifs.filter((d) => d.data().type === "personne" && !d.data().uid);
  if (sansCompte.length) {
    const personnes = await lirePersonnes();
    await Promise.all(sansCompte.map((d) => { const p = personnes.find((x) => x.cle === d.id); return p?.uid ? d.ref.update({ uid: p.uid }) : null; }));
  }
  // 1. Séjours prolongés (SEJ-001) : orange au 21e jour, rouge au 31e ; une alerte par séjour et par niveau
  const affectations = docsActifs.map((d) => d.data());
  for (const a of affectations.filter((x) => x.type === "personne" && !x.transit && x.contexte !== HORS_SITE)) {
    const jours = joursDeSejour(a.depuis, maintenant);
    const niveau = niveauSejour(jours);
    if (niveau !== "orange" && niveau !== "rouge") continue;
    const episode = a.sejourId || `${a.cle}_${a.depuis}`;
    const ok = await creerAlerte(cleAlerte("SEJ-001", episode, niveau), {
      regle: "SEJ-001", niveau, contexte: a.contexte, ressource: a.nom, episode,
      titre: `${niveau === "rouge" ? "🔴" : "🟠"} Séjour prolongé : ${a.nom} (${jours} jours)`, corps: `${a.contexte} depuis le ${jourLocal(a.depuis).split("-").reverse().join("/")} — ${niveau === "rouge" ? "escalade Direction" : "préparer la relève"}`,
    }, [...responsablesDe(cfg, [a.contexte]), ...rh, ...(niveau === "rouge" ? dg : [])]);
    if (ok) bilan.sejours++;
  }
  // Séjours terminés : leurs alertes sont archivées (résolues par la sortie du site)
  const actifsSejours = new Set(affectations.map((a) => a.sejourId || `${a.cle}_${a.depuis}`));
  const alertesActives = (await db().collection("ops_alertes").where("statut", "==", "active").get()).docs;
  for (const d of alertesActives) {
    const a = d.data();
    if (a.regle === "SEJ-001" && !actifsSejours.has(a.episode)) { await d.ref.update({ statut: "resolue", resolution: { at: maintenant, par: { uid: null, nom: "Système" }, motif: "Sortie du site (séjour clos)" } }); bilan.resolues++; }
  }

  // 2. Camions au 9e jour consécutif en service (CAM-001) : alerte orange + ticket, une fois par série
  const depuis60 = jourLocal(maintenant - 60 * 86400000);
  const convois = (await db().collection("ops_convois").where("date", ">=", depuis60).get()).docs.map((d) => d.data());
  const etats = (await db().collection("ops_etats_camions").where("debut", ">=", maintenant - 60 * 86400000).get()).docs.map((d) => d.data());
  const camions = new Set([...convois.flatMap((c) => (c.vehicules || []).map((l) => l.immat)), ...etats.map((e) => e.immat)]);
  for (const immat of camions) {
    const donnees = { convois: convois.filter((c) => (c.vehicules || []).some((l) => l.immat === immat)), etats: etats.filter((e) => e.immat === immat), maintenant };
    const serie = serieService(aujourdhui, donnees);
    if (serie.jours < SEUIL_CAMION) continue;
    const dernier = [...donnees.convois].sort((x, y) => (y.departAt || 0) - (x.departAt || 0))[0];
    const contexte = dernier?.contexte || donnees.etats[0]?.contexte || "";
    const ok = await creerAlerte(cleAlerte("CAM-001", `${immat}_${serie.debut}`, "orange"), {
      regle: "CAM-001", niveau: "orange", contexte, ressource: immat, episode: `${immat}_${serie.debut}`,
      titre: `🟠 ${immat} : ${serie.jours} jours en service sans arrêt`, corps: `Depuis le ${serie.debut.split("-").reverse().join("/")} — ticket Maintenance ouvert`,
    }, [...maint, ...responsablesDe(cfg, [contexte])], { regle: "CAM-001", ressource: immat, contexte, priorite: "Normale", titre: `Camion ${immat} : ${SEUIL_CAMION}e jour sans journée d'arrêt` });
    if (ok) bilan.camions++;
  }

  // 3. Pannes de la Maintenance ouvertes depuis plus de 48 h (PAN-001) : alerte rouge, résolue à la clôture. Avenant V94
  // (ancien doublon D7) : plus de ticket Opérations séparé, l'alerte renvoie au ticket et à l'OT uniques de la Maintenance.
  const pannes = (await db().collection("entries").where("type", "==", "panne").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const ouvertes = new Set();
  for (const p of pannes.filter((x) => x.statut !== "termine")) {
    ouvertes.add(p.id);
    const debutPanne = msDe(p.ts);
    if (!debutPanne || !panneDepasse(debutPanne, maintenant)) continue;
    const heures = Math.floor((maintenant - debutPanne) / 3600000);
    const ok = await creerAlerte(cleAlerte("PAN-001", p.id, "rouge"), {
      regle: "PAN-001", niveau: "rouge", contexte: p.site || "", ressource: p.camion || "", episode: p.id,
      titre: `🔴 Panne de plus de 48 h : ${p.camion || "engin"}`, corps: `${p.ot_numero ? `${p.ot_numero} · ` : ""}${p.site || ""} · depuis ${heures} h · ${couperAuMot(p.description, 80)}`,
      panne: p.id, ot: p.ot_numero || null,
    }, [...maint, ...responsablesDe(cfg, [p.site]), ...dg]);
    if (ok) bilan.pannes++;
  }
  for (const d of alertesActives) {
    const a = d.data();
    if (a.regle === "PAN-001" && !ouvertes.has(a.episode)) { await d.ref.update({ statut: "resolue", resolution: { at: maintenant, par: { uid: null, nom: "Système" }, motif: "Panne clôturée dans la Maintenance (remise en service)" } }); bilan.resolues++; }
  }

  // 4. Rapports soumis non attestés depuis plus de 12 h : relance du responsable (au plus une par jour)
  const soumis = (await db().collection("ops_rapports").where("statut", "==", "soumis").get()).docs;
  for (const d of soumis) {
    const r = d.data();
    if (maintenant - r.soumisAt < 12 * 3600000 || (r.rappelAt && maintenant - r.rappelAt < 24 * 3600000)) continue;
    await prevenir(cfg.responsables.map((x) => x.uid), { titre: `📋 Rapport toujours à lire : ${r.contexte}`, corps: `${r.date.split("-").reverse().join("/")} · version ${r.version}`, tag: `ops-rapport-${d.id}` }).catch(() => {});
    await d.ref.update({ rappelAt: maintenant });
    bilan.rappels++;
  }
  console.log(`Alertes Opérations : ${JSON.stringify(bilan)} en ${Date.now() - debut} ms`);
  return bilan;
}

export const alertesOperations = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  await tournerAlertesOps();
});

export const COMMANDES_OPERATIONS = { completerBLConvoi,
  enregistrerConfigOps, creerPreenregistrement, modifierPreenregistrement, annulerPreenregistrement,
  declarerDepart, confirmerArrivee, affecterRessource, sortirRessource,
  creerConvoi, modifierConvoi, departConvoi, arriveeConvoi, annulerConvoi, declarerEtatCamion, terminerEtatCamion, declarerEquipe,
  soumettreRapport, attesterLecture, accuserAlerte, resoudreAlerte, majTicket, corrigerDateAffectation, enregistrerJourneeProduction,
};

/**
 * Panne déclarée dans les Opérations puis clôturée dans la Maintenance (fermeture de la tâche, remise en service) :
 * la fin est reportée sur le créneau du camion, pour que l'écran Camions le montre de nouveau disponible.
 */
export const onPanneOperationsEcrite = onDocumentWritten({ document: "entries/{id}", region: "europe-west1" }, async (event) => {
  const e = event.data?.after?.exists ? event.data.after.data() : null;
  if (!e || e.type !== "panne" || e.origine !== "operations" || e.statut !== "termine") return;
  const snap = await db().collection("ops_etats_camions").where("entreeMaintenance", "==", event.params.id).get();
  const fin = Date.parse(e.closed_at || "") || Date.now();
  await Promise.all(snap.docs.filter((d) => !d.data().fin).map((d) => d.ref.update({ fin, finPar: { uid: null, nom: e.closed_by || "Maintenance" }, clotureMaintenance: true })));
});
