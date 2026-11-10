// =============================================================
// Comptes et rôles — connexion individuelle par le nom
//
// Firebase Auth (e-mail + mot de passe) : l'e-mail est technique
// (prenom-nom-xxxx@comptes.lslogistic-transport.com, jamais utilisé pour écrire).
// Deux sortes de comptes (octobre 2026 : plus de mot de passe commun pour la caisse) :
//   - sans rôle Caisse et hors administratif (maintenanciers) : pas de mot de passe à saisir. Le compte a
//     un mot de passe aléatoire gardé par le serveur (comptes_prives/{uid}) et renvoyé par la commande
//     connexionSansMotDePasse quand la personne touche son nom.
//   - rôle Caisse ou administratif : mot de passe PERSONNEL, choisi par la personne elle-même à sa
//     première connexion (definirPremierMotDePasse, une seule fois par compte), puis modifiable depuis
//     son menu. En cas d'oubli, l'administrateur réinitialise (reinitialiserMotDePasse) et la personne en
//     choisit un nouveau ; il peut aussi en définir un (definirMotDePasseCompte). La DG choisit le sien
//     au premier lancement.
//     L'ancien mot de passe commun est désactivé par supprimerMotDePasseCommun.
// Les rôles sont posés en « custom claims » (lus par les règles Firestore et l'application) :
//   m : rôle Maintenance — "responsable" | "saisie" | "consultation" | absent
//   c : rôle Caisse      — "DG" | "RAF" | "TECH" | "OPS" | "CAISSE" | "SUP" | "COURSIER" | "N1" | "HSE" | absent
//   actif : true | false
//   t : true pour un compte de support technique : accès complet (comptes compris),
//       change lui-même son rôle Caisse, et INVISIBLE (ni annuaire, ni utilisateurs).
//       Seuls les comptes dont l'uid figure dans COMPTES_SUPPORT (functions/.env)
//       peuvent le devenir ; ils sont créés à la main dans la console Firebase.
//
// Collections :
//   annuaire/{uid}       { nom, categorie, email, actif, motDePasse: null | "a_definir" | "personnel" } — lisible sans connexion
//   utilisateurs/{uid}   { nom, poste, categorie, site, roleMaintenance, roleCaisse, actif, … }
//   comptes_prives/{uid} { mdp } et config_privee/caisse { motDePasse } — serveur uniquement
// Seules ces fonctions écrivent dans ces collections (Admin SDK).
//
// Appel depuis l'application : par « commandes » Firestore plutôt que par fonctions
// « callables ». Ces dernières doivent être invocables par allUsers, ce que la
// politique de l'organisation Google du projet interdit. L'application crée
// commandes/{id} = { type, data, par: uid | null, statut: "en_attente" } (les règles
// imposent par == uid connecté) ; traiterCommande exécute et écrit
// { statut: "ok", resultat } ou { statut: "erreur", code, message } ; l'application
// lit la réponse puis supprime la commande.
// =============================================================
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { randomInt, randomBytes } from "node:crypto";
import comptesInitiaux from "./shared/comptes-initiaux.json" with { type: "json" };
import { COMMANDES_CAISSE } from "./caisse.js";
import { COMMANDES_POINTAGE } from "./pointage.js";
import { COMMANDES_ACTIVITES } from "./activites.js";
import { COMMANDES_RATIONS } from "./rations.js";
import { COMMANDES_RH } from "./rh.js";
import { COMMANDES_OPERATIONS } from "./operations.js";
import { COMMANDES_RH_DOSSIERS } from "./rh-dossiers.js";
import { COMMANDES_FINANCIER } from "./financier.js";
import { COMMANDES_RH_TRACABILITE } from "./rh-tracabilite.js";
import { COMMANDES_MAINTENANCE } from "./maintenance-parc.js";
import { COMMANDES_PIECES } from "./maintenance-pieces.js";
import { COMMANDES_PILOTAGE } from "./maintenance-pilotage.js";
import { COMMANDES_LOTS } from "./maintenance-lots.js";
import { COMMANDES_ARTICLES } from "./maintenance-articles.js";
import { COMMANDES_SUPPRESSION } from "./suppressions.js";
import { COMMANDES_PARC } from "./parc-registre.js";
import { COMMANDES_PLANNING } from "./planning.js";
import { COMMANDES_RELANCES } from "./maintenance-relances.js";
import { COMMANDES_CODE } from "./code-personnel.js";
import { COMMANDES_RH_SIGNALEMENTS } from "./rh-signalements.js";
import { COMMANDES_NOTIFICATIONS } from "./journal-notifications.js";
import { COMMANDES_HSE_STOCKS } from "./hse-stocks.js";
import { COMMANDES_HSE_FORMATIONS } from "./hse-formations.js";
import { motDePasseAleatoire, sorteMotDePasse, appliquerMotDePasse, exigerMotDePasse } from "./mot-de-passe.js";
import { droitsDe, appliquerDroits, differences, refusRAF } from "./shared/droits.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { fusionnerConfigPointage } from "./shared/pointage/index.js";
import { fusionnerConfigRH } from "./shared/rh/index.js";

const REGION = "europe-west1";
const DOMAINE = "comptes.lslogistic-transport.com";
const ROLES_M = ["responsable", "saisie", "consultation"];
const ROLES_C = ["DG", "RAF", "TECH", "OPS", "CAISSE", "SUP", "COURSIER", "N1", "HSE"];
const NOM_SUPPORT = "SUPPORT TECHNIQUE";

const db = () => getFirestore();
const motDePasseValide = (m) => typeof m === "string" && m.length >= 6 && m.length <= 64;
/** Mot de passe commun de la caisse : 8 caractères minimum, au moins une lettre et un chiffre */
const motDePasseFortValide = (m) => typeof m === "string" && m.length >= 8 && m.length <= 64 && /[A-Za-z]/.test(m) && /\d/.test(m);

/** Comptes de support (uid séparés par des virgules dans COMPTES_SUPPORT) */
const uidsSupport = () => String(process.env.COMPTES_SUPPORT || "").split(",").map((s) => s.trim()).filter(Boolean);
const estSupport = (uid) => uidsSupport().includes(uid);

const slug = (nom) => String(nom).normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "compte";

/** Erreur renvoyée à l'application (code + message en français) */
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Gestion des comptes : Directrice générale (rôle Caisse DG) ou support technique */
function exigerDG(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif !== true || (t.c !== "DG" && !(t.t === true && estSupport(request.auth.uid)))) {
    throw new HttpsError("permission-denied", "Réservé à la Direction générale.");
  }
}

/**
 * Création et modification des comptes (demande de David du 05/11/2026) : aussi la RAF (Mme TANO AXELLE), mais jamais
 * sur un compte de Direction : elle ne crée pas de compte DG, ne donne pas le rôle DG, ne modifie ni le rôle ni le mot
 * de passe d'un compte DG, ni son propre compte. La liste validée, le mot de passe commun, l'habilitation à payer et
 * les codes personnels restent à la Direction.
 * @returns {{ direction: boolean }}
 */
function exigerGestionComptes(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif === true && t.c === "RAF") return { direction: false };
  exigerDG(request);
  return { direction: true };
}
const MESSAGE_COMPTE_DIRECTION = "Les comptes de la Direction se gèrent par la Direction générale.";

function rolesValides(roleMaintenance, roleCaisse) {
  if (roleMaintenance && !ROLES_M.includes(roleMaintenance)) throw new HttpsError("invalid-argument", "Rôle Maintenance inconnu.");
  if (roleCaisse && !ROLES_C.includes(roleCaisse)) throw new HttpsError("invalid-argument", "Rôle Caisse inconnu.");
  if (!roleMaintenance && !roleCaisse) throw new HttpsError("invalid-argument", "Au moins un rôle (Maintenance ou Caisse).");
}

const claims = (p) => ({
  ...(p.roleMaintenance ? { m: p.roleMaintenance } : {}),
  ...(p.roleCaisse ? { c: p.roleCaisse } : {}),
  actif: p.actif !== false,
});

/** Crée un compte (Auth + annuaire + profil) ; `motDePasse` : mot de passe personnel (DG au premier lancement) */
async function creer(p, parUid, motDePasse = null) {
  rolesValides(p.roleMaintenance, p.roleCaisse);
  const nom = String(p.nom || "").trim().toUpperCase();
  if (nom.length < 3) throw new HttpsError("invalid-argument", "Nom manquant.");
  const email = `${slug(nom)}-${randomInt(1000, 9999)}@${DOMAINE}`;
  const user = await getAuth().createUser({ email, password: motDePasse || motDePasseAleatoire(), displayName: nom });
  if (!motDePasse) await appliquerMotDePasse(user.uid, { roleCaisse: p.roleCaisse || null, categorie: p.categorie });
  const profil = {
    nom, poste: p.poste || "", categorie: p.categorie || "", site: p.site || "",
    roleMaintenance: p.roleMaintenance || null, roleCaisse: p.roleCaisse || null, actif: true,
  };
  await getAuth().setCustomUserClaims(user.uid, claims(profil));
  const batch = db().batch();
  batch.set(db().doc(`annuaire/${user.uid}`), {
    nom, categorie: profil.categorie, email, actif: true, motDePasse: sorteMotDePasse(profil),
  });
  batch.set(db().doc(`utilisateurs/${user.uid}`), {
    ...profil, email, creeLe: FieldValue.serverTimestamp(), creePar: parUid || null,
  });
  await batch.commit();
  return { uid: user.uid, nom };
}

/** Crée les comptes de la liste validée qui n'existent pas encore */
async function creerManquants(parUid) {
  const existants = new Set((await db().collection("annuaire").get()).docs.map((d) => d.data().nom));
  let crees = 0;
  for (const p of comptesInitiaux.comptes) {
    if (existants.has(p.nom.toUpperCase())) continue;
    await creer(p, parUid);
    crees += 1;
  }
  return crees;
}

/**
 * Premier lancement : crée le compte de la Directrice générale avec son mot de passe
 * personnel, puis ceux du personnel de la liste validée. Possible une seule fois.
 */
async function initialiserComptes(request) {
  const motDePasse = request.data?.motDePasse;
  if (!motDePasseValide(motDePasse)) throw new HttpsError("invalid-argument", "Le mot de passe doit faire au moins 6 caractères.");
  const ref = db().doc("config/comptes");
  const deja = await ref.get();
  if (deja.exists || !(await db().collection("annuaire").limit(1).get()).empty) {
    throw new HttpsError("failed-precondition", "L'application est déjà initialisée.");
  }
  await ref.set({ initialiseLe: FieldValue.serverTimestamp() });
  const dg = comptesInitiaux.comptes.find((c) => c.roleCaisse === "DG");
  const cree = await creer(dg, null, motDePasse);
  const crees = await creerManquants(cree.uid);
  return { uid: cree.uid, nom: cree.nom, crees };
}

/** Maintenancier (sans rôle Caisse) : renvoie de quoi se connecter, sans mot de passe à saisir */
async function connexionSansMotDePasse(request) {
  const uid = request.data?.uid;
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Compte manquant.");
  const [a, u, prive] = await Promise.all([
    db().doc(`annuaire/${uid}`).get(), db().doc(`utilisateurs/${uid}`).get(), db().doc(`comptes_prives/${uid}`).get(),
  ]);
  if (!a.exists || !u.exists || a.data().actif === false) throw new HttpsError("not-found", "Compte introuvable ou désactivé.");
  if (sorteMotDePasse(u.data()) || !prive.exists) throw new HttpsError("permission-denied", "Ce compte demande un mot de passe.");
  return { email: a.data().email, mdp: prive.data().mdp };
}

/**
 * Fin du mot de passe commun de la caisse : les comptes qui n'ont pas encore de mot de passe personnel
 * reçoivent un mot de passe aléatoire (bloqués jusqu'à ce que l'administrateur leur en donne un).
 */
async function supprimerMotDePasseCommun(request) {
  exigerDG(request);
  const comptes = (await db().collection("utilisateurs").get()).docs.filter((d) => sorteMotDePasse(d.data()) === "a_definir");
  for (const d of comptes) {
    await getAuth().updateUser(d.id, { password: motDePasseAleatoire() });
    await getAuth().revokeRefreshTokens(d.id);
    await db().doc(`annuaire/${d.id}`).set({ motDePasse: "a_definir" }, { merge: true });
  }
  await db().doc("config_privee/caisse").delete();
  await db().doc("caisse_config/motDePasse").set({ supprimeLe: FieldValue.serverTimestamp(), supprimePar: request.auth.uid });
  return { comptes: comptes.length };
}

/** Crée les comptes de la liste validée qui manquent */
async function creerComptesInitiaux(request) {
  exigerDG(request);
  return { crees: await creerManquants(request.auth.uid) };
}

/** Crée un compte individuel (nouvel arrivant) */
async function creerCompte(request) {
  const { direction } = exigerGestionComptes(request);
  if (!direction && request.data?.roleCaisse === "DG") throw new HttpsError("permission-denied", MESSAGE_COMPTE_DIRECTION);
  const existe = await db().collection("annuaire").where("nom", "==", String(request.data?.nom || "").trim().toUpperCase()).limit(1).get();
  if (!existe.empty) throw new HttpsError("already-exists", "Un compte existe déjà à ce nom.");
  return creer(request.data || {}, request.auth.uid);
}

/** Modifie les rôles, ou active / désactive un compte */
async function modifierCompte(request) {
  const { direction } = exigerGestionComptes(request);
  const { uid, roleMaintenance = null, roleCaisse = null, actif = true } = request.data || {};
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid)) throw new HttpsError("permission-denied", "Compte non modifiable.");
  if (!direction) {
    if (uid === request.auth.uid) throw new HttpsError("permission-denied", "Votre propre compte se modifie par la Direction générale.");
    const cible = await db().doc(`utilisateurs/${uid}`).get();
    if (roleCaisse === "DG" || cible.data()?.roleCaisse === "DG") throw new HttpsError("permission-denied", MESSAGE_COMPTE_DIRECTION);
  }
  if (uid === request.auth.uid && (roleCaisse !== "DG" || actif === false)) {
    throw new HttpsError("failed-precondition", "Vous ne pouvez pas retirer vos propres droits de Direction.");
  }
  rolesValides(roleMaintenance, roleCaisse);
  const avant = await db().doc(`utilisateurs/${uid}`).get();
  const ancien = avant.exists ? avant.data() : {};
  const profil = { roleMaintenance, roleCaisse, actif: actif !== false };
  const nouveau = { ...ancien, roleCaisse };
  // Changement de sorte de mot de passe (ex. un maintenancier qui rejoint la caisse)
  if (sorteMotDePasse(nouveau) !== sorteMotDePasse(ancien)) await appliquerMotDePasse(uid, nouveau);
  await getAuth().setCustomUserClaims(uid, claims(profil));
  await getAuth().updateUser(uid, { disabled: !profil.actif });
  if (!profil.actif) await getAuth().revokeRefreshTokens(uid);
  const batch = db().batch();
  batch.set(db().doc(`utilisateurs/${uid}`), { ...profil, modifieLe: FieldValue.serverTimestamp(), modifiePar: request.auth.uid }, { merge: true });
  batch.set(db().doc(`annuaire/${uid}`), { actif: profil.actif, motDePasse: sorteMotDePasse(nouveau) }, { merge: true });
  await batch.commit();
  return { ok: true };
}

/**
 * Compte de support : pose les droits complets (Maintenance responsable, Caisse DG
 * par défaut) à la première connexion. Rien n'est écrit dans annuaire ni utilisateurs.
 */
async function activerSupport(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connexion requise.");
  if (!estSupport(request.auth.uid)) throw new HttpsError("permission-denied", "Compte inconnu.");
  const user = await getAuth().getUser(request.auth.uid);
  if (!user.displayName) await getAuth().updateUser(user.uid, { displayName: NOM_SUPPORT });
  const roleCaisse = ROLES_C.includes(request.auth.token.c) ? request.auth.token.c : "DG";
  await getAuth().setCustomUserClaims(user.uid, { ...claims({ roleMaintenance: "responsable", roleCaisse }), t: true });
  return { ok: true };
}

/** Support : change lui-même son rôle Caisse (pour essayer chaque étape du circuit) */
async function changerRoleTest(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif !== true || t.t !== true || !estSupport(request.auth.uid)) throw new HttpsError("permission-denied", "Réservé au support technique.");
  const roleCaisse = request.data?.roleCaisse || null;
  if (roleCaisse && !ROLES_C.includes(roleCaisse)) throw new HttpsError("invalid-argument", "Rôle inconnu.");
  await getAuth().setCustomUserClaims(request.auth.uid, { ...claims({ roleMaintenance: "responsable", roleCaisse }), t: true });
  return { roleCaisse };
}

/**
 * Mot de passe personnel d'un compte, défini par l'administrateur (DG ou support) et remis en privé ;
 * la personne peut ensuite le changer depuis son menu. Le compte ne suit plus le mot de passe commun.
 */
async function definirMotDePasseCompte(request) {
  const { direction } = exigerGestionComptes(request);
  const { uid, motDePasse } = request.data || {};
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid) || uid === request.auth.uid) throw new HttpsError("failed-precondition", "Changez votre propre mot de passe depuis votre menu.");
  if (!motDePasseFortValide(motDePasse)) throw new HttpsError("invalid-argument", "8 caractères minimum, avec au moins une lettre et un chiffre.");
  const u = await db().doc(`utilisateurs/${uid}`).get();
  if (!u.exists) throw new HttpsError("not-found", "Compte introuvable.");
  if (!direction && u.data().roleCaisse === "DG") throw new HttpsError("permission-denied", MESSAGE_COMPTE_DIRECTION);
  await getAuth().updateUser(uid, { password: motDePasse });
  await getAuth().revokeRefreshTokens(uid); // les sessions ouvertes avec l'ancien mot de passe se ferment
  const batch = db().batch();
  batch.set(db().doc(`utilisateurs/${uid}`), {
    motDePassePersonnel: true, motDePasseDefiniLe: FieldValue.serverTimestamp(), motDePasseDefiniPar: request.auth.uid,
  }, { merge: true });
  batch.set(db().doc(`annuaire/${uid}`), { motDePasse: "personnel" }, { merge: true });
  batch.delete(db().doc(`comptes_prives/${uid}`));
  await batch.commit();
  return { ok: true };
}

/**
 * Première connexion d'un compte « à définir » (rôle Caisse ou administratif) : la personne choisit
 * son mot de passe. Une seule fois par compte (transaction) ; ensuite, seulement depuis son menu, ou
 * après une réinitialisation par l'administrateur.
 */
async function definirPremierMotDePasse(request) {
  const { uid, motDePasse } = request.data || {};
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Compte manquant.");
  if (!motDePasseValide(motDePasse)) throw new HttpsError("invalid-argument", "Le mot de passe doit faire au moins 6 caractères.");
  if (estSupport(uid)) throw new HttpsError("permission-denied", "Compte inconnu.");
  const ref = db().doc(`utilisateurs/${uid}`);
  await db().runTransaction(async (tx) => {
    const u = await tx.get(ref);
    if (!u.exists || u.data().actif === false) throw new HttpsError("not-found", "Compte introuvable ou désactivé.");
    if (sorteMotDePasse(u.data()) !== "a_definir") {
      throw new HttpsError("failed-precondition", "Ce compte a déjà un mot de passe. En cas d'oubli, demandez à la Direction de le réinitialiser.");
    }
    tx.update(ref, { motDePassePersonnel: true, activeLe: FieldValue.serverTimestamp(), activeParLaPersonne: true });
  });
  try {
    await getAuth().updateUser(uid, { password: motDePasse });
  } catch (e) {
    await ref.update({ motDePassePersonnel: false, activeLe: null });
    throw new HttpsError("internal", "Mot de passe non enregistré, réessayez.");
  }
  await db().doc(`annuaire/${uid}`).set({ motDePasse: "personnel" }, { merge: true });
  await db().doc(`comptes_prives/${uid}`).delete();
  return { ok: true };
}

/** Mot de passe oublié, ou compte pris par quelqu'un d'autre : la personne en choisira un nouveau */
async function reinitialiserMotDePasse(request) {
  exigerGestionComptes(request); // compte DG refusé plus bas pour tous
  const uid = request.data?.uid;
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid) || uid === request.auth.uid) throw new HttpsError("failed-precondition", "Changez votre propre mot de passe depuis votre menu.");
  const u = await db().doc(`utilisateurs/${uid}`).get();
  if (!u.exists) throw new HttpsError("not-found", "Compte introuvable.");
  if (u.data().roleCaisse === "DG") throw new HttpsError("failed-precondition", "Pour un compte de Direction, définissez un nouveau mot de passe personnel.");
  await getAuth().updateUser(uid, { password: motDePasseAleatoire() });
  await getAuth().revokeRefreshTokens(uid);
  const batch = db().batch();
  batch.set(db().doc(`utilisateurs/${uid}`), {
    motDePassePersonnel: false, activeLe: null, reinitialiseLe: FieldValue.serverTimestamp(), reinitialisePar: request.auth.uid,
  }, { merge: true });
  batch.set(db().doc(`annuaire/${uid}`), { motDePasse: sorteMotDePasse({ ...u.data(), motDePassePersonnel: false }) }, { merge: true });
  await batch.commit();
  return { ok: true };
}

/**
 * Cahier SAF, lot 3 (une seule fois, lancé par l'application d'un compte de Direction) :
 * TRAORE IBRAHIMA passe valideur N1 (rôle Caisse N1) ; comptes Caisse habilités à payer,
 * sauf KONE TILOKENI (consultation seulement, décision de David du 12/10/2026).
 * Marqueur : caisse_config/migrations.profils
 */
async function migrerProfilsCaisse(request) {
  exigerDG(request);
  const marqueur = db().doc("caisse_config/migrations");
  if ((await marqueur.get()).data()?.profils) return { ok: true, deja: true };
  const snap = await db().collection("utilisateurs").get();
  for (const doc of snap.docs) {
    const u = doc.data();
    if (u.nom === "TRAORE IBRAHIMA" && u.roleCaisse === "OPS") {
      const profil = { roleMaintenance: u.roleMaintenance || null, roleCaisse: "N1", actif: u.actif !== false };
      await getAuth().setCustomUserClaims(doc.id, claims(profil));
      await doc.ref.set({ roleCaisse: "N1", modifieLe: FieldValue.serverTimestamp(), modifiePar: request.auth.uid }, { merge: true });
    }
    if (u.roleCaisse === "CAISSE" && u.payeur === undefined) {
      await doc.ref.set({ payeur: u.nom !== "KONE TILOKENI" }, { merge: true });
    }
  }
  await marqueur.set({ profils: Date.now() }, { merge: true });
  return { ok: true };
}

/**
 * Fiche des droits d'un employé (demande de David du 09/11/2026) : rôles du compte et droits des modules (Opérations,
 * Maintenance, HSE, Pointage, RH) enregistrés en une fois, chacun là où le module le lit. Direction et support : tout ;
 * RAF : tout sauf le rôle Direction, les comptes de la Direction, le support et son propre compte. Historique :
 * droits_journal (qui, quand, quoi, motif).
 */
export async function enregistrerDroits(request) {
  const { direction } = exigerGestionComptes(request);
  const { uid, compte = null, droits = {}, motif = "" } = request.data || {};
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid)) throw new HttpsError("permission-denied", "Le compte support se gère par le support.");
  const s = await db().doc(`utilisateurs/${uid}`).get();
  if (!s.exists) throw new HttpsError("not-found", "Compte introuvable.");
  const cible = { uid, ...s.data() };
  if (!direction) {
    const r = refusRAF({ cible, moi: request.auth.uid, roleCaisse: compte?.roleCaisse });
    if (r) throw new HttpsError("permission-denied", r);
  }
  const refs = { ops: db().doc("ops_config/config"), pointage: db().doc("pointage_config/config"), rh: db().doc("rh_config/config") };
  const lire = async (get) => Object.fromEntries(await Promise.all(Object.entries(refs).map(async ([k, r]) => [k, (await get(r)).data() || {}])));
  const avant = {
    compte: { actif: cible.actif !== false, roleMaintenance: cible.roleMaintenance || null, roleCaisse: cible.roleCaisse || null },
    droits: droitsDe(uid, await lire((r) => r.get())),
  };
  const voulu = { droits: droits && typeof droits === "object" ? droits : {},
    ...(compte ? { compte: { actif: compte.actif !== false, roleMaintenance: compte.roleMaintenance || null, roleCaisse: compte.roleCaisse || null } } : {}) };
  const lignes = differences(avant, voulu);
  if (!lignes.length) return { ok: true, changements: [] };
  // 1. Compte : mêmes contrôles et mêmes effets que modifierCompte (mot de passe, droits de connexion)
  if (voulu.compte && JSON.stringify(voulu.compte) !== JSON.stringify(avant.compte)) {
    await modifierCompte({ auth: request.auth, data: { uid, ...voulu.compte } });
  }
  // 2. Droits des modules : une transaction sur les trois réglages, seules les listes de cette personne changent
  const par = { uid: request.auth.uid, nom: request.auth.nom || request.auth.token?.name || "" };
  const fusion = { ops: fusionnerConfigOps, pointage: fusionnerConfigPointage, rh: fusionnerConfigRH };
  const ecrits = await db().runTransaction(async (tx) => {
    const cur = await lire((r) => tx.get(r));
    const r = appliquerDroits(cur, { uid, nom: cible.nom }, voulu.droits);
    const sortie = {};
    for (const src of r.changes) {
      sortie[src] = fusion[src](r.configs[src]);
      tx.set(refs[src], { ...sortie[src], majLe: FieldValue.serverTimestamp(), majPar: par }, { merge: true });
    }
    return sortie;
  });
  // 3. Pointage (responsables) et RH (habilités) : mot de passe personnel obligatoire, comme dans leurs Réglages
  if (ecrits.pointage) await exigerMotDePasse("pointage", ecrits.pointage.superviseurUids);
  if (ecrits.rh) await exigerMotDePasse("rh", ecrits.rh.habiliteUids);
  if (ecrits.ops) await db().collection("ops_journal").add({ at: Date.now(), par, action: `Rôles Opérations de ${cible.nom} modifiés (fiche des droits)` });
  await db().collection("droits_journal").add({ uid, nom: cible.nom || "", at: Date.now(), par, changements: lignes, motif: String(motif || "").replace(/\s+/g, " ").trim().slice(0, 300) });
  return { ok: true, changements: lignes };
}

const COMMANDES = {
  initialiserComptes, migrerProfilsCaisse, connexionSansMotDePasse, definirPremierMotDePasse, reinitialiserMotDePasse, supprimerMotDePasseCommun, definirMotDePasseCompte, creerComptesInitiaux, creerCompte,
  modifierCompte, enregistrerDroits, activerSupport, changerRoleTest,
  ...COMMANDES_CAISSE,
  ...COMMANDES_POINTAGE,
  ...COMMANDES_ACTIVITES,
  ...COMMANDES_RATIONS,
  ...COMMANDES_RH,
  ...COMMANDES_OPERATIONS,
  ...COMMANDES_RH_DOSSIERS,
  ...COMMANDES_FINANCIER,
  ...COMMANDES_RH_TRACABILITE,
  ...COMMANDES_MAINTENANCE,
  ...COMMANDES_PIECES,
  ...COMMANDES_PILOTAGE,
  ...COMMANDES_LOTS,
  ...COMMANDES_ARTICLES,
  ...COMMANDES_SUPPRESSION,
  ...COMMANDES_PARC,
  ...COMMANDES_PLANNING,
  ...COMMANDES_RELANCES,
  ...COMMANDES_CODE,
  ...COMMANDES_RH_SIGNALEMENTS,
  ...COMMANDES_NOTIFICATIONS,
  ...COMMANDES_HSE_STOCKS,
  ...COMMANDES_HSE_FORMATIONS,
};
/** Commandes possibles sans connexion (les règles Firestore appliquent la même liste) */
const SANS_CONNEXION = ["initialiserComptes", "connexionSansMotDePasse", "definirPremierMotDePasse"];
/** Commandes dont les données contiennent un mot de passe : effacées dès le traitement */
const DONNEES_SECRETES = ["initialiserComptes", "definirMotDePasseCompte", "definirPremierMotDePasse",
  "payerDemande", "payerAcompteDemande", "approvisionnerCaisse", "definirCodeCaisse", "confirmerRetourRations", "traiterCorrectionRation"];

/** Exécute une commande déposée par l'application et y écrit la réponse */
export const traiterCommande = onDocumentCreated(
  { document: "commandes/{id}", region: REGION, timeoutSeconds: 300 },
  async (event) => {
    const snap = event.data;
    const cmd = snap?.data();
    if (!cmd || cmd.statut !== "en_attente") return;
    const effacer = DONNEES_SECRETES.includes(cmd.type) ? { data: FieldValue.delete() } : {};
    try {
      const traiter = COMMANDES[cmd.type];
      if (!traiter) throw new HttpsError("invalid-argument", "Commande inconnue.");
      if (!cmd.par && !SANS_CONNEXION.includes(cmd.type)) throw new HttpsError("unauthenticated", "Connexion requise.");
      // Identité : les règles Firestore garantissent que `par` est l'auteur connecté ;
      // ses rôles sont relus côté serveur (jamais pris dans la commande).
      let auth = null;
      if (cmd.par) {
        const user = await getAuth().getUser(cmd.par);
        if (user.disabled) throw new HttpsError("permission-denied", "Compte désactivé.");
        auth = { uid: user.uid, nom: user.displayName || "", token: user.customClaims || {} };
      }
      const resultat = await traiter({ data: cmd.data || {}, auth });
      await snap.ref.update({ statut: "ok", resultat: resultat || {}, traiteLe: FieldValue.serverTimestamp(), ...effacer });
    } catch (e) {
      console.error(`Commande ${cmd.type} refusée :`, e.message);
      await snap.ref.update({
        statut: "erreur", code: e.code || "internal", message: e.message || "Erreur inconnue.",
        traiteLe: FieldValue.serverTimestamp(), ...effacer,
      });
    }
  }
);
