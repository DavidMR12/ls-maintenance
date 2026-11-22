// =============================================================
// Module Pointage — commandes serveur et rappels (cahier des charges V1.1, étape 1 : sans argent)
//
// Collections (écrites uniquement ici) :
//   pointage_config/config        { heure, fin, heureSoir, finSoir, actif, superviseurs, superviseurUids, rhUids }
//   pointage_equipes/tous         { membres: [{ cle, nom, uid, fonction }] } — liste unique des personnes attendues
//                                 (les chauffeurs ne sont pas fixes sur un site : le site est déclaré chaque matin)
//   pointage_jours/{date}_{cle}   une journée par personne : situation du matin, détails, photo, GPS, état,
//                                 rappels, historique ; `soir` = pointage de fin de journée (compteur de fin)
//   pointage_compteurs/{vehicule} dernier compteur déclaré (contrôle VEH-04)
// Deux pointages par jour (précision de David du 14/10/2026) : matin (8 h) et soir (21 h). Les responsables
// (superviseurs) sont communs à tous les sites, car ils changent de site.
// Commandes (branchées dans traiterCommande) : declarerSituation, declarerFinDeJournee, decisionPointage,
// enregistrerEquipePointage, enregistrerConfigPointage, congesDuJourPointage. Planificateur : rappelsPointage (toutes
// les 15 min). Lien RH (cahier RH V2, §09) : une personne en congé validé n'est plus attendue ni relancée ; l'écran du
// responsable n'en reçoit que le nom, jamais la nature ni le motif.
// Hors connexion (TEC-03, TEC-04) : une déclaration porte `horsLigneId` (une seule prise en compte, `horsLigneIds`) et
// `heureAppareil` ; reprise de la file (`depuisFile`), une déclaration qui ne peut pas être retenue n'est jamais perdue :
// elle reste sur la journée (`tentatives`), visible du responsable. Pointage assisté hors connexion : envoyé par le
// responsable, code personnel saisi ; la date de saisie reste visible, jamais antidatée en silence (NTF-05).
//   pointage_alertes/{clé}_{début}  alerte J20 / J22 d'une série de jours travaillés (une seule, mise à jour ; close au repos)
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { synthesePointageJour } from "./shared/operations/accueil.js";
import {
  situationDe, controlerDeclaration, fusionnerConfigPointage, avecCoordinateurs, nettoyerEquipe, cleSite, idJour, horloge, participantsDe, ID_PARTICIPANTS, avecSuperviseurs,
  attendusTous, avecComptes, avecChauffeursDuPersonnel, membreConnecte, rangDu, fenetreClose, fenetre, RANG_ESCALADE, MOTIFS_SANS_CAMION, controlerFinDeJournee, nettoyerChangement, soirAttendu, veilleDe, finDeVeillePossible, HEURE_LIMITE_VEILLE, estResponsableNomme, periodeService,
} from "./shared/pointage/index.js";
import { dateDeclaration } from "./shared/pointage/attente.js";
import { peutCorrigerPointage, correctionPointage, bloqueParRations, resumeCorrection } from "./shared/pointage/correction.js";
import { compteurJours, palierDe, ecartPlanning, SEUIL_ALERTE, localisationManquante, MESSAGE_LOCALISATION_ECART } from "./shared/pointage/compteur.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { enCongeLe } from "./shared/rh/tracabilite.js";
import { cleNom } from "./shared/rh/dossiers.js";
import { tousLesSites } from "./shared/sites.js";
import { clePersonneOps, rapprochementPointage } from "./shared/operations/index.js";
import { exigerDeverrouillage } from "./code-personnel.js";
import { exigerMotDePasse } from "./mot-de-passe.js";
import { planningSiBlocage, casesDesMois } from "./planning.js";
import { bloquerSiSanction, lireSanctions } from "./sanctions-blocage.js";
import { sanctionLe } from "./shared/rh/sanctions.js";
import { inscrit, MESSAGE_NON_INSCRIT } from "./shared/planning/index.js";
import { droitDuJour } from "./shared/planning/grille.js";

const db = () => getFirestore();
const SITUATIONS_AU_TRAVAIL = ["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"];

class ErreurPointage extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurPointage(code, m); };

/** Compte actif ; `admin` = Direction ou support */
function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", admin: t.c === "DG" || t.t === true, c: t.c || null, support: t.t === true };
}

// Coordinateurs des Opérations ajoutés aux responsables (05/11/2026)
const lireConfig = async () => {
  const [p, o] = await Promise.all([db().doc("pointage_config/config").get(), db().doc("ops_config/config").get()]);
  return avecCoordinateurs(fusionnerConfigPointage(p.data()), o.data());
};

const PREFIXE_PHOTO = "photos/pointage/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";
/** Photo envoyée par l'application : seuls les fichiers du pointage sont acceptés */
function photoPropre(p, galerie = false) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith(PREFIXE_PHOTO) || !String(p.url || "").startsWith(PREFIXE_URL)) return null;
  // Photo importée de la galerie (04/11/2026) : acceptée, mais signalée au responsable (elle peut être ancienne)
  return { id: String(p.id || "").slice(0, 80), path: p.path, url: String(p.url), at: Number(p.at) || Date.now(), ...(galerie ? { galerie: true } : {}) };
}
/** Position ponctuelle (facultative) */
function gpsPropre(g) {
  const lat = Number(g?.lat); const lng = Number(g?.lng); const precision = Number(g?.precision);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, precision: Number.isFinite(precision) ? Math.round(precision) : null };
}
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cleVehicule = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || "X";

/** Personnes attendues au pointage (liste unique, ou anciennes équipes par site) */
async function lireParticipants() {
  const snap = await db().collection("pointage_equipes").get();
  const personnel = (await db().doc("caisse_config/personnel").get()).data()?.personnel || [];
  const liste = avecChauffeursDuPersonnel(participantsDe(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), personnel);
  const config = await lireConfig();
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }));
  // Décision de David du 08/11/2026 : tout le personnel est proposé aux superviseurs, planifié ou non, en repos ou non
  // Superviseurs et coordinateurs du Pointage dans la liste (09/11/2026), sous la clé de leur compte
  return avecComptes(avecSuperviseurs(attendusTous(liste, (await db().collection("planning").get()).docs.map((d) => d.data())), config), comptes);
}

/** Clés des personnes en congé validé par les RH ce jour-là */
async function personnesEnConge(participants, date) {
  const conges = (await db().collection("rh_conges").where("jours", "array-contains", date).get()).docs.map((d) => d.data());
  const enConge = enCongeLe(conges, date);
  return new Set(participants.filter((m) => enConge.has(cleNom(m.nom))).map((m) => m.cle));
}

/** Un responsable (superviseur, commun à tous les sites) ou la Direction */
const estResponsable = (u, config) => u.admin || config.superviseurUids.includes(u.uid) || estResponsableNomme(u.nom);

/**
 * Déclaration de la situation du jour, par la personne elle-même ou, en pointage assisté (PNT-05),
 * par un responsable (ou la Direction) : auteur, motif et heure sont conservés.
 * Une seule journée par personne et par date ; une journée confirmée ne se modifie plus ici.
 */
async function declarerSituation(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const v = request.data || {};
  const participants = await lireParticipants();
  // Pour soi : la personne retrouvée par son compte (clé de la liste gardée), ou le superviseur lui-même
  const soi = !v.cle || v.cle === `u:${u.uid}` || participants.some((m) => m.cle === v.cle && m.uid === u.uid);
  const moi = soi ? membreConnecte(participants, u, config) : null;
  const cle = soi ? moi?.cle || `u:${u.uid}` : String(v.cle);
  const assiste = !soi;
  // Pointage assisté : la date du téléphone seulement à la reprise de la file, signalée (NTF-05)
  const { date, horsLigne, horlogeSuspecte, tropAncienne } = dateDeclaration(assiste && !v.depuisFile ? {} : v);
  const idHorsLigne = texte(v.horsLigneId, 60);
  if (!config.actif) refus("Le pointage n'est pas encore en service.");
  if (tropAncienne) refus("Déclaration trop ancienne : à régulariser avec les RH.");
  const membre = moi || participants.find((m) => m.cle === cle);
  if (!membre) refus("Cette personne n'est pas dans la liste des personnes attendues au pointage.");
  // Sanction validée (mise à pied, licenciement) : aucun pointage ce jour-là (David, 10/11/2026)
  await bloquerSiSanction([{ nom: membre.nom, date }]);
  // Décision de David du 08/11/2026 : le planning ne bloque plus le pointage (personne non planifiée ou en repos : pointable) ;
  // l'écart avec une case du planning reste signalé dans la journée (ecartPlanning)
  const ajouts = (await db().doc("config/sites").get()).data()?.ajouts || [];
  const site = texte(v.site, 80);
  if (site && !tousLesSites(ajouts).includes(site)) refus("Site inconnu.", "invalid-argument");
  if (assiste && !estResponsable(u, config)) {
    refus("Seul un responsable peut pointer pour une autre personne.", "permission-denied");
  }
  if (assiste) await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const s = situationDe(v.situation);
  const details = {
    ...(s?.vehicule ? { vehicule: texte(v.vehicule, 40).toUpperCase(), compteur: v.compteur === "" || v.compteur == null ? "" : Number(v.compteur), unite: v.unite === "h" ? "h" : "km" } : {}),
    ...(s?.motif ? { motif: MOTIFS_SANS_CAMION.includes(v.motif) ? v.motif : "" } : {}),
    ...(s?.lieu ? { lieu: texte(v.lieu, 120) } : {}),
    ...(s?.commentaire || v.commentaire ? { commentaire: texte(v.commentaire, 300) } : {}),
  };
  const photo = photoPropre(v.photo, v.photoGalerie === true);
  // Lien avec les Opérations : site d'affectation et écart avec le site déclaré (cahier Opérations V5, §5.2 et §7.3)
  const affectation = (await db().doc(`ops_affectations/${clePersonneOps(membre.nom)}`).get()).data();
  const rappro = rapprochementPointage(affectation, site);
  // Écart avec une case remplie du planning (NTF-08) : signalé au responsable, sans rien bloquer
  const ecart = ecartPlanning(await casesDesMois([date.slice(0, 7)]), membre.nom, date, s?.k, site);
  // Décisions de David du 09/11/2026 : en cas d'écart avec le planning, la localisation du téléphone est obligatoire,
  // sauf en pointage assisté (le responsable pointe pour une autre personne)
  if (!assiste && localisationManquante(ecart, gpsPropre(v.gps))) refus(`${ecart}. ${MESSAGE_LOCALISATION_ECART}`, "failed-precondition");
  const refJour = db().doc(`pointage_jours/${idJour(date, cle)}`);
  const refCompteur = s?.vehicule ? db().doc(`pointage_compteurs/${cleVehicule(details.vehicule)}`) : null;
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const jour = await tx.get(refJour);
    const compteur = refCompteur ? await tx.get(refCompteur) : null;
    if (idHorsLigne && (jour.data()?.horsLigneIds || []).includes(idHorsLigne)) return;
    const etat = jour.exists ? jour.data().etat : "attendu";
    if (etat === "validee") refus("Cette journée est déjà confirmée par le responsable : demandez-lui une correction.");
    // Reprise de la file : une déclaration plus récente, ou d'une autre personne, n'est pas remplacée en silence
    const existante = jour.data()?.situation ? jour.data().declaration : null;
    if (v.depuisFile && existante && (existante.par?.uid !== u.uid || (existante.heureAppareil || existante.recuLe || 0) > Number(v.heureAppareil))) {
      refus("Une autre déclaration existe déjà pour ce jour.");
    }
    // Un relevé plus récent du véhicule est déjà connu : il ne sert pas de borne et reste le dernier relevé
    const plusRecent = compteur?.exists && compteur.data().date > date;
    // Dernier relevé d'un autre jour (une nouvelle déclaration le même jour remplace la précédente)
    const dernier = plusRecent ? null : compteur?.exists && compteur.data().date !== date ? Number(compteur.data().valeur) : compteur?.exists ? Number(compteur.data().avant ?? NaN) : null;
    const erreurs = controlerDeclaration({ ...v, ...details, site, photo }, {
      dernierCompteur: Number.isFinite(dernier) ? dernier : null, assiste,
    });
    if (erreurs.length) refus(erreurs[0], "invalid-argument");
    const auteur = { uid: u.uid, nom: u.nom };
    const histo = (jour.exists ? jour.data().histo || [] : []).concat([{
      at: now, par: auteur, action: `${etat === "attendu" ? "Situation déclarée" : "Situation corrigée"}${horsLigne ? " (hors connexion)" : ""}`,
      situation: s.k, ...(assiste ? { assiste: true, motif: texte(v.motifAssistance, 200) } : {}),
    }]);
    tx.set(refJour, {
      date, cle, nom: membre.nom, uid: membre.uid || null, fonction: membre.fonction || "",
      site, siteKey: cleSite(site), superviseurUids: config.superviseurUids,
      affectationOps: rappro ? { site: rappro.siteAffecte, transit: rappro.transit } : null, ecartSite: !!rappro?.ecart, ecartPlanning: ecart,
      etat: "declaree", situation: s.k, details, photo: photo || null, gps: gpsPropre(v.gps),
      declaration: {
        par: auteur, assiste, motifAssistance: assiste ? texte(v.motifAssistance, 200) : "",
        heureAppareil: Number(v.heureAppareil) || null, recuLe: now, horsLigne, horlogeSuspecte,
      },
      decision: null, histo, majLe: FieldValue.serverTimestamp(),
      ...(idHorsLigne ? { horsLigneIds: FieldValue.arrayUnion(idHorsLigne) } : {}),
      ...(jour.exists ? {} : { rappels: [], escalade: null }),
    }, { merge: true });
    if (refCompteur && !plusRecent) {
      const avant = compteur?.exists ? (compteur.data().date === date ? compteur.data().avant ?? null : compteur.data().valeur) : null;
      tx.set(refCompteur, { vehicule: details.vehicule, valeur: details.compteur, unite: details.unite, date, cle, avant, majLe: FieldValue.serverTimestamp() });
    }
  });
  return { ok: true, date };
}

/**
 * Pointage du soir (fin de journée, PNT-04 / VEH-02) : compteur de fin pour un véhicule (≥ départ ; même
 * valeur avec un motif), photo obligatoire. Par la personne, ou par un responsable en pointage assisté.
 */
async function declarerFinDeJournee(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const v = request.data || {};
  const participants = await lireParticipants();
  const soi = !v.cle || v.cle === `u:${u.uid}` || participants.some((m) => m.cle === v.cle && m.uid === u.uid);
  const cle = soi ? membreConnecte(participants, u, config)?.cle || `u:${u.uid}` : String(v.cle);
  const assiste = !soi;
  const d = dateDeclaration(assiste && !v.depuisFile ? {} : v);
  const { horsLigne, horlogeSuspecte, tropAncienne } = d;
  // Service de nuit (08/11/2026) : la fin de journée de la veille se pointe le lendemain matin, jusqu'à midi
  const veille = v.veille === true;
  if (veille && !finDeVeillePossible(horsLigne && !horlogeSuspecte ? Number(v.heureAppareil) : Date.now())) {
    refus(`La fin de service de la veille se pointe avant ${HEURE_LIMITE_VEILLE} h : au-delà, à régulariser avec les RH.`);
  }
  const date = veille ? veilleDe(d.date) : d.date;
  const idHorsLigne = texte(v.horsLigneId, 60);
  if (tropAncienne) refus("Déclaration trop ancienne : à régulariser avec les RH.");
  if (assiste && !estResponsable(u, config)) refus("Seul un responsable peut pointer pour une autre personne.", "permission-denied");
  if (assiste) await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const photo = photoPropre(v.photo, v.photoGalerie === true);
  const ref = db().doc(`pointage_jours/${idJour(date, cle)}`);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (idHorsLigne && (s.data()?.horsLigneIds || []).includes(idHorsLigne)) return;
    if (!s.exists || !soirAttendu(s.data())) refus(veille ? "Aucune journée de la veille à fermer pour cette personne." : "Déclarez d'abord la situation du matin.");
    const j = s.data();
    const vehicule = situationDe(j.situation)?.vehicule;
    // Changement de camion pendant la journée (13/11/2026) : le compteur de fin est celui du nouveau camion
    const changement = vehicule ? nettoyerChangement(v.changement) : null;
    const refCompteur = vehicule && j.details?.vehicule ? db().doc(`pointage_compteurs/${cleVehicule(j.details.vehicule)}`) : null;
    const refNouveau = changement ? db().doc(`pointage_compteurs/${cleVehicule(changement.vehicule)}`) : null;
    const compteur = refCompteur ? await tx.get(refCompteur) : null;
    const nouveau = refNouveau ? await tx.get(refNouveau) : null;
    // Dernier relevé du nouveau camion (même règle que le matin) : un relevé plus récent ne sert pas de borne
    const nPlusRecent = !!(nouveau?.exists && nouveau.data().date > date);
    const nDernier = !nouveau?.exists || nPlusRecent ? null : nouveau.data().date !== date ? Number(nouveau.data().valeur)
      : nouveau.data().cle === cle ? Number(nouveau.data().avant ?? NaN) : Number(nouveau.data().valeur);
    const erreurs = controlerFinDeJournee({ ...v, photo }, j, { assiste, dernierNouveau: Number.isFinite(nDernier) ? nDernier : null });
    if (erreurs.length) refus(erreurs[0], "invalid-argument");
    const auteur = { uid: u.uid, nom: u.nom };
    const soir = {
      etat: "declaree",
      ...(vehicule ? { compteurFin: Number(v.compteurFin), motifEcart: texte(v.motifEcart, 200), changement } : {}),
      commentaire: texte(v.commentaire, 300), photo, gps: gpsPropre(v.gps),
      declaration: { par: auteur, assiste, motifAssistance: assiste ? texte(v.motifAssistance, 200) : "", heureAppareil: Number(v.heureAppareil) || null, recuLe: now, horsLigne, horlogeSuspecte },
      rappels: j.soir?.rappels || [], escalade: j.soir?.escalade || null,
    };
    tx.update(ref, {
      soir,
      histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `${j.soir?.etat === "declaree" ? "Fin de journée corrigée" : "Fin de journée pointée"}${veille ? " le lendemain (service de nuit)" : ""}${horsLigne ? " (hors connexion)" : ""}${changement ? ` · changement de camion : ${j.details?.vehicule} → ${changement.vehicule}` : ""}`,
        ...(assiste ? { assiste: true, motif: soir.declaration.motifAssistance } : {}) }),
      majLe: FieldValue.serverTimestamp(),
      ...(idHorsLigne ? { horsLigneIds: FieldValue.arrayUnion(idHorsLigne) } : {}),
    });
    if (refCompteur && !(compteur.exists && compteur.data().date > date)) {
      tx.set(refCompteur, {
        vehicule: j.details.vehicule, valeur: changement ? Number(changement.compteurRemise) : Number(v.compteurFin), unite: j.details.unite, date, cle, fin: true, majLe: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    if (refNouveau && !nPlusRecent) {
      // Le nouveau camion garde son relevé précédent (« avant ») : une correction de cette fin de journée reste contrôlée
      const avant = nouveau?.exists ? (nouveau.data().date === date && nouveau.data().cle === cle ? nouveau.data().avant ?? null : nouveau.data().valeur) : null;
      tx.set(refNouveau, {
        vehicule: changement.vehicule, valeur: Number(v.compteurFin), unite: changement.unite, date, cle, fin: true, avant, changement: true, majLe: FieldValue.serverTimestamp(),
      });
    }
  });
  return { ok: true };
}

/** Le responsable confirme une journée, ou la retourne avec motif (VAL-01) */
async function decisionPointage(request) {
  const u = utilisateur(request);
  const id = String(request.data?.id || "");
  const valider = request.data?.decision === "valider";
  const motif = texte(request.data?.motif, 200);
  if (!valider && motif.length < 4) refus("Indiquez le motif du retour.", "invalid-argument");
  const ref = db().doc(`pointage_jours/${id}`);
  const config = await lireConfig();
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Journée introuvable.", "not-found");
    const j = s.data();
    if (!estResponsable(u, config)) refus("Réservé aux responsables.", "permission-denied");
    if (j.uid && j.uid === u.uid) refus("Vous ne pouvez pas confirmer votre propre journée.", "permission-denied");
    if (!["declaree", "retournee", "validee"].includes(j.etat)) refus("Aucune situation déclarée à confirmer.");
    const decision = { par: { uid: u.uid, nom: u.nom }, at: Date.now(), valide: valider, motif };
    tx.update(ref, {
      etat: valider ? "validee" : "retournee", decision,
      histo: FieldValue.arrayUnion({ at: decision.at, par: decision.par, action: valider ? "Confirmée" : "Retournée", motif }),
      majLe: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true };
}

/** Direction (ou support) : liste unique des personnes attendues (les responsables sont dans la configuration) */
async function enregistrerEquipePointage(request) {
  const u = utilisateur(request);
  if (!u.admin) refus("Réservé à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const e = nettoyerEquipe(request.data || {});
  await db().doc(`pointage_equipes/${ID_PARTICIPANTS}`).set({ ...e, majLe: FieldValue.serverTimestamp(), majPar: { uid: u.uid, nom: u.nom } });
  return { ok: true, membres: e.membres.length };
}

/** Direction (ou support) : heures des deux pointages, sites en service, responsables, destinataires RH */
async function enregistrerConfigPointage(request) {
  const u = utilisateur(request);
  if (!u.admin) refus("Réservé à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const c = fusionnerConfigPointage(request.data || {});
  const service = periodeService(await lireConfig(), c.actif, horloge().date);
  await db().doc("pointage_config/config").set({ ...c, ...service, majLe: FieldValue.serverTimestamp(), majPar: { uid: u.uid, nom: u.nom } });
  // Responsables (superviseurs) : mot de passe personnel obligatoire (décision de David du 14/10/2026)
  const comptes = await exigerMotDePasse("pointage", c.superviseurUids);
  return { ok: true, comptes };
}

/** Équipe du jour : personnes en congé aujourd'hui (clés seulement) */
async function congesDuJourPointage(request) {
  const u = utilisateur(request);
  if (!estResponsable(u, await lireConfig())) refus("Réservé aux responsables.", "permission-denied");
  return { cles: [...await personnesEnConge(await lireParticipants(), horloge().date)] };
}

/** Reprise de la file du téléphone : ce que le serveur ne peut pas retenir reste sur la journée, pour le responsable */
const avecTentative = (commande) => async (request) => {
  const v = request.data || {};
  try { return await commande(request); } catch (e) {
    if (!v.depuisFile || !v.horsLigneId || !(e instanceof ErreurPointage) || !["failed-precondition", "invalid-argument"].includes(e.code)) throw e;
    const u = utilisateur(request);
    const config = await lireConfig();
    const cle = v.cle ? String(v.cle) : `u:${u.uid}`;
    if (cle !== `u:${u.uid}` && !estResponsable(u, config)) throw e;
    const date = v.veille === true ? veilleDe(dateDeclaration(v).date) : dateDeclaration(v).date;
    const ref = db().doc(`pointage_jours/${idJour(date, cle)}`);
    const jour = await ref.get();
    const id = texte(v.horsLigneId, 60);
    if ((jour.data()?.horsLigneIds || []).includes(id)) return { ok: true };
    const membre = (await lireParticipants()).find((m) => m.cle === cle) || { cle, nom: u.nom, uid: u.uid };
    await ref.set({
      ...(jour.exists ? {} : { ...baseJour(date, membre, config), etat: date < horloge().date ? "non_renseignee" : "attendu" }),
      horsLigneIds: FieldValue.arrayUnion(id),
      tentatives: FieldValue.arrayUnion({ id, at: Date.now(), par: { uid: u.uid, nom: u.nom }, heureAppareil: Number(v.heureAppareil) || null, motif: e.message, moment: request.data?.compteurFin !== undefined ? "soir" : "matin",
        situation: texte(v.situation, 40), site: texte(v.site, 80), vehicule: texte(v.vehicule, 40).toUpperCase(), compteur: texte(v.compteur ?? v.compteurFin, 20), photo: photoPropre(v.photo) }),
      majLe: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { ok: true, nonRetenue: e.message };
  }
};

/** Dernier relevé connu d'un véhicule (affiché au pointage, pour le corriger s'il est faux) */
async function dernierCompteurPointage(request) {
  utilisateur(request);
  const vehicule = texte(request.data?.vehicule, 40).toUpperCase();
  if (!vehicule) return { releve: null };
  const x = (await db().doc(`pointage_compteurs/${cleVehicule(vehicule)}`).get()).data();
  if (!x || x.valeur === "" || x.valeur == null) return { releve: null };
  const jour = x.cle && x.date ? (await db().doc(`pointage_jours/${idJour(x.date, x.cle)}`).get()).data() : null;
  return { releve: { valeur: Number(x.valeur), unite: x.unite || "km", date: x.date || "", fin: !!x.fin, nom: jour?.nom || "", corrige: x.corrige || null } };
}

/**
 * Correction d'un relevé de compteur mal saisi (demande d'un superviseur du 08/11/2026) : un responsable, avec son code
 * personnel, remplace la dernière valeur connue du véhicule par la bonne, avec un motif. La journée du relevé est corrigée
 * aussi (compteur du matin ou du soir), l'ancienne valeur et l'auteur restent dans l'historique.
 */
async function corrigerDernierCompteur(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const v = request.data || {};
  if (!estResponsable(u, config)) refus("Seul un responsable peut corriger un relevé de compteur.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const vehicule = texte(v.vehicule, 40).toUpperCase();
  const valeur = Number(v.valeur);
  const motif = texte(v.motif, 200);
  if (!vehicule) refus("Indiquez le véhicule.", "invalid-argument");
  if (v.valeur === "" || v.valeur == null || !Number.isFinite(valeur) || valeur < 0) refus("Indiquez la bonne valeur du compteur.", "invalid-argument");
  if (motif.length < 4) refus("Indiquez le motif de la correction.", "invalid-argument");
  const refCompteur = db().doc(`pointage_compteurs/${cleVehicule(vehicule)}`);
  const now = Date.now();
  const auteur = { uid: u.uid, nom: u.nom };
  let resultat = null;
  await db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    if (!c.exists) refus("Aucun relevé connu pour ce véhicule.", "not-found");
    const x = c.data();
    const ancienne = Number(x.valeur);
    if (ancienne === valeur) refus("C'est déjà la valeur enregistrée.", "invalid-argument");
    const refJour = x.cle && x.date ? db().doc(`pointage_jours/${idJour(x.date, x.cle)}`) : null;
    const jour = refJour ? await tx.get(refJour) : null;
    const correction = { at: now, par: auteur, ancienne, nouvelle: valeur, motif, moment: x.fin ? "soir" : "matin" };
    if (jour?.exists) {
      const j = jour.data();
      const ch = j.soir?.changement;
      // Après un changement de camion : le soir du nouveau camion = compteur de fin (borne : la prise) ; l'ancien = sa remise
      const surNouveau = !!(x.fin && ch && cleVehicule(ch.vehicule) === cleVehicule(vehicule));
      const surRemise = !!(x.fin && ch && !surNouveau);
      if (x.fin) {
        const depart = surNouveau ? Number(ch.compteurPrise) : Number(j.details?.compteur);
        if ((surNouveau ? ch.compteurPrise : j.details?.compteur) !== "" && Number.isFinite(depart) && valeur < depart) {
          refus(surNouveau ? `Le compteur du soir ne peut pas être inférieur à celui de la prise du camion (${depart}).`
            : `Le compteur du soir ne peut pas être inférieur à celui du matin (${depart}) : corrigez d'abord le relevé du matin avec le responsable.`, "invalid-argument");
        }
      }
      const unite = x.unite === "h" ? "h" : "km";
      tx.update(refJour, {
        ...(surRemise ? { "soir.changement.compteurRemise": valeur } : x.fin ? { "soir.compteurFin": valeur } : { "details.compteur": valeur }),
        correctionsCompteur: FieldValue.arrayUnion(correction),
        histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `Compteur ${x.fin ? "du soir" : "du matin"} corrigé : ${ancienne} → ${valeur} ${unite}`, motif }),
        majLe: FieldValue.serverTimestamp(),
      });
    }
    tx.update(refCompteur, { valeur, corrige: correction, majLe: FieldValue.serverTimestamp() });
    resultat = { ancienne, valeur, date: x.date || "" };
  });
  return { ok: true, ...resultat };
}

/**
 * Correction d'un pointage par la RAF, la Direction ou le support (demande de David du 22/11/2026 : les superviseurs se
 * trompent parfois) : situation, site, camion, compteurs, précisions ; motif obligatoire, ancien et nouveau contenu tracés
 * (`corrections`, `histo`). L'état de la journée (confirmée ou non) est gardé. Une journée comprise dans un lot de rations
 * non libéré ne change ni de situation ni de site.
 */
async function corrigerPointage(request) {
  const u = utilisateur(request);
  if (!peutCorrigerPointage({ role: u.c, support: u.support })) refus("Modification réservée à la RAF, à la Direction et au support.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const v = request.data || {};
  const id = texte(v.id, 160);
  const motif = texte(v.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de la modification.", "invalid-argument");
  const ajouts = (await db().doc("config/sites").get()).data()?.ajouts || [];
  const ref = db().doc(`pointage_jours/${id}`);
  const now = Date.now();
  const auteur = { uid: u.uid, nom: u.nom };
  let resume = "";
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || !s.data().situation) refus("Pointage introuvable.", "not-found");
    const j = s.data();
    const droit = await tx.get(db().doc(`rations_droits/${j.date}_${j.cle}`));
    const c = correctionPointage(j, v, tousLesSites(ajouts));
    if (c.erreurs.length) refus(c.erreurs[0], "invalid-argument");
    const bloque = bloqueParRations(droit.exists ? droit.data() : null, c.champs);
    if (bloque) refus(bloque);
    resume = resumeCorrection(c.champs);
    tx.update(ref, {
      ...c.maj, siteKey: cleSite(c.maj.site),
      ...(c.sansSoir ? { soir: FieldValue.delete() } : {}),
      corrections: FieldValue.arrayUnion({ at: now, par: auteur, motif, champs: c.champs }),
      histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `Pointage modifié : ${resume}`, motif }),
      majLe: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true, resume };
}

/**
 * Suppression d'un pointage par la RAF, la Direction ou le support (même demande) : la journée est copiée dans
 * `suppressions` (contenu, auteur, date, motif) avant d'être supprimée ; la personne redevient « à pointer » ce jour-là.
 */
async function supprimerPointage(request) {
  const u = utilisateur(request);
  if (!peutCorrigerPointage({ role: u.c, support: u.support })) refus("Suppression réservée à la RAF, à la Direction et au support.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const id = texte(request.data?.id, 160);
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de la suppression.", "invalid-argument");
  const ref = db().doc(`pointage_jours/${id}`);
  const trace = db().collection("suppressions").doc();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Pointage introuvable (déjà supprimé ?).", "not-found");
    const j = s.data();
    const droit = await tx.get(db().doc(`rations_droits/${j.date}_${j.cle}`));
    const bloque = bloqueParRations(droit.exists ? droit.data() : null);
    if (bloque) refus(bloque);
    tx.set(trace, { collection: "pointage_jours", libelle: `Pointage du ${j.date} — ${j.nom}`, docId: id, donnees: j, motif, par: { uid: u.uid, nom: u.nom }, at: Date.now() });
    tx.delete(ref);
  });
  return { ok: true, trace: trace.id };
}

export const COMMANDES_POINTAGE = { corrigerPointage, supprimerPointage, declarerSituation: avecTentative(declarerSituation), declarerFinDeJournee: avecTentative(declarerFinDeJournee), decisionPointage, enregistrerEquipePointage, enregistrerConfigPointage, congesDuJourPointage, dernierCompteurPointage, corrigerDernierCompteur };

// ---------------------------------------------------------------
// Rappels (sections 21 à 23) : une sollicitation par personne attendue et par jour ; rappels selon la
// cadence ; alerte nominative aux responsables après le 2e rappel ; à la fin de la fenêtre, « non
// renseignée » (jamais une absence) et point aux responsables et aux RH. Une réponse arrête tout.
// ---------------------------------------------------------------
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

export async function envoyer(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?module=pointage" }, "pointage");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=pointage", tag: message.tag },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  const echecs = res.responses.map((r, i) => (r.success ? null : `${r.error?.code || "?"} : ${r.error?.message || ""}`)).filter(Boolean);
  if (echecs.length) console.warn(`Échecs d'envoi (${echecs.length}) :`, [...new Set(echecs)].join(" | "));
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

/** Champs communs d'une journée créée ou complétée par le planificateur */
const baseJour = (date, m, config) => ({
  date, cle: m.cle, nom: m.nom, uid: m.uid || null, fonction: m.fonction || "", superviseurUids: config.superviseurUids,
});

export async function tournerRappels(maintenant = Date.now()) {
  const config = await lireConfig();
  if (!config.actif) return { personnes: 0 };
  const { date, minutes } = horloge(maintenant);
  // Un passage utile seulement pendant une fenêtre (matin ou soir) ou juste après sa clôture
  const dans = (moment) => { const f = fenetre(config, moment); return minutes >= f.debut && minutes < f.fin + 30; };
  const moments = ["matin", "soir"].filter(dans);
  if (!moments.length) return { personnes: 0 };
  const participants = await lireParticipants();
  // Pas de rappel du matin aux personnes en congé, ni (blocage actif) à celles que l'Équipe du jour n'attend pas
  const enConge = await personnesEnConge(participants, date);
  const planning = await planningSiBlocage();
  const cases = planning ? await casesDesMois([date.slice(0, 7)]) : null;
  const sanctions = await lireSanctions();
  const dispense = (m) => enConge.has(m.cle) || !!sanctionLe(sanctions, m.nom, date) || (planning && !droitDuJour(planning.index, cases, m.nom, date, { situation: true }).ok);
  let envois = 0;
  for (const moment of moments) {
    const soirMoment = moment === "soir";
    const close = fenetreClose(config, minutes, moment);
    {
      const manquants = [];
      for (const m of participants) {
        const ref = db().doc(`pointage_jours/${idJour(date, m.cle)}`);
        const snap = await ref.get();
        const j = snap.exists ? snap.data() : null;
        // Matin : tant que la situation n'est pas déclarée. Soir : seulement après une situation de travail
        // ou de présence, tant que la fin de journée n'est pas pointée. Une réponse arrête tout (NTF-03).
        const enAttente = soirMoment ? soirAttendu(j) && j.soir?.etat !== "declaree" && j.soir?.etat !== "non_renseignee"
          : (j?.etat || "attendu") === "attendu";
        if (!enAttente || (!soirMoment && dispense(m))) continue;
        const suivi = soirMoment ? j.soir || {} : j || {};
        if (close) {
          await ref.set(soirMoment
            ? { soir: { ...suivi, etat: "non_renseignee", clotureLe: maintenant }, majLe: FieldValue.serverTimestamp() }
            : { ...baseJour(date, m, config), etat: "non_renseignee", clotureLe: maintenant, majLe: FieldValue.serverTimestamp() }, { merge: true });
          manquants.push(m.nom);
          continue;
        }
        const rang = rangDu(config, minutes, (suivi.rappels || []).map((r) => r.rang), moment);
        if (rang === null) continue;
        const titre = soirMoment
          ? (rang === 0 ? "🌙 Pointage du soir : fin de journée" : `⏰ Rappel ${rang} : fin de journée non pointée`)
          : (rang === 0 ? "🕗 Pointage : déclarez votre situation du jour" : `⏰ Rappel ${rang} : situation du jour non déclarée`);
        const n = m.uid ? await envoyer([m.uid], { titre, corps: "Touchez pour pointer", tag: `pointage-${moment}-${date}` }) : 0;
        envois += n;
        const rappels = [...(suivi.rappels || []), { rang, at: maintenant, remis: n > 0 }];
        // Après le 2e rappel (ou tout de suite pour une personne sans compte) : alerte aux responsables
        const escalader = (rang >= RANG_ESCALADE || !m.uid) && !suivi.escalade;
        const escalade = escalader ? { at: maintenant, rang } : suivi.escalade || null;
        await ref.set(soirMoment
          ? { soir: { ...suivi, etat: "attendu", rappels, escalade }, majLe: FieldValue.serverTimestamp() }
          : { ...baseJour(date, m, config), etat: "attendu", rappels, escalade, majLe: FieldValue.serverTimestamp() }, { merge: true });
        if (escalader) manquants.push(m.nom);
      }
      if (manquants.length) {
        const quoi = soirMoment ? "fin(s) de journée" : "situation(s) du jour";
        envois += await envoyer([...config.superviseurUids, ...(close ? config.rhUids : [])], {
          titre: close ? `📋 Pointage : ${manquants.length} ${quoi} non renseignée(s)` : `⚠️ Pointage : ${manquants.length} ${quoi} non pointée(s)`,
          corps: manquants.slice(0, 8).join(", ") + (manquants.length > 8 ? "…" : "") + (close ? "" : " — relancez ou pointez pour eux"),
          tag: `pointage-equipe-${date}-${moment}${close ? "-fin" : ""}`,
        });
      }
    }
  }
  return { personnes: participants.length, moments, envois };
}

/** ALT05 : alerte aux responsables, aux RH et aux Opérations à J20 puis J22 ; mise à jour de la même alerte, close au repos */
export async function tournerAlertesJours(maintenant = Date.now()) {
  const config = await lireConfig();
  if (!config.actif || !config.enServiceDepuis) return { alertes: 0 };
  const { date } = horloge(maintenant);
  const lignes = (await db().collection("pointage_jours").where("date", ">=", config.enServiceDepuis).get()).docs.map((d) => d.data());
  const ouvertes = (await db().collection("pointage_alertes").where("statut", "==", "active").get()).docs;
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const destinataires = [...config.superviseurUids, ...config.rhUids, ...cfgOps.responsables.map((x) => x.uid)];
  const vues = new Set();
  let envois = 0;
  for (const m of await lireParticipants()) {
    const c = compteurJours(lignes.filter((j) => j.cle === m.cle), date, config.enServiceDepuis);
    const palier = palierDe(c.n);
    if (!palier) continue;
    const id = `${m.cle}_${c.debut}`;
    vues.add(id);
    const ref = db().doc(`pointage_alertes/${id}`);
    const avant = (await ref.get()).data();
    await ref.set({ cle: m.cle, nom: m.nom, n: c.n, palier, debut: c.debut, incomplet: c.incomplet, statut: "active", superviseurUids: config.superviseurUids,
      at: avant?.at || maintenant, maj: maintenant }, { merge: true });
    if (palier > (avant?.palier || 0)) {
      envois += await envoyer(destinataires, { titre: palier >= SEUIL_ALERTE ? `🔴 ${c.incomplet ? "Au moins " : ""}${c.n} jours travaillés : relève à organiser` : `⚠️ ${c.incomplet ? "Au moins " : ""}${c.n} jours travaillés : relève à préparer`,
        corps: `${m.nom}, sans repos confirmé`, tag: `pointage-jours-${id}-${palier}` });
    }
  }
  await Promise.all(ouvertes.filter((d) => !vues.has(d.id)).map((d) => d.ref.update({ statut: "close", closeLe: maintenant })));
  return { alertes: vues.size, envois };
}
export const alertesJoursPointage = onSchedule({ schedule: "30 22 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 }, () => tournerAlertesJours());

export const rappelsPointage = onSchedule(
  { schedule: "every 15 minutes", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 },
  async () => { const r = await tournerRappels(); if (r.personnes) console.log("Rappels pointage :", JSON.stringify(r)); }
);

/**
 * Synthèse du jour par site (sans nom) pour l'accueil des Opérations : déclarés, au travail, repos, malades, congés.
 * Recalculée à chaque journée écrite ; lisible par tout compte actif (`pointage_synthese/{date}`).
 */
export async function recalculerSynthesePointage(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return null;
  const jours = (await db().collection("pointage_jours").where("date", "==", date).get()).docs.map((d) => d.data());
  const parSite = synthesePointageJour(jours);
  await db().doc(`pointage_synthese/${date}`).set({ date, parSite, maj: Date.now() });
  return parSite;
}
export const onPointageJourEcrit = onDocumentWritten({ document: "pointage_jours/{id}", region: "europe-west1" }, async (event) => {
  const d = event.data?.after?.data() || event.data?.before?.data();
  if (d?.date) await recalculerSynthesePointage(d.date).catch((e) => console.error("Synthèse pointage :", e.message));
});

