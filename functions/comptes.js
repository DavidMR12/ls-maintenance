// =============================================================
// Comptes et rôles — connexion individuelle (nom + mot de passe personnel)
//
// Firebase Auth (e-mail + mot de passe) : l'e-mail est technique
// (prenom-nom-xxxx@comptes.lslogistic-transport.com, jamais utilisé pour écrire).
// La Direction crée les comptes « à activer » (mot de passe aléatoire inconnu) ;
// chacun choisit son mot de passe en sélectionnant son nom pour la première fois
// (commande definirMotDePasse, sans connexion). Les rôles sont posés en « custom
// claims » (lus par les règles Firestore et par l'application) :
//   m : rôle Maintenance — "responsable" | "saisie" | "consultation" | absent
//   c : rôle Caisse      — "DG" | "RAF" | "TECH" | "OPS" | "CAISSE" | "SUP" | absent
//   actif : true | false
//   t : true pour un compte de support technique : accès complet (comptes compris),
//       change lui-même son rôle Caisse, et INVISIBLE (ni annuaire, ni utilisateurs).
//       Seuls les comptes dont l'uid figure dans COMPTES_SUPPORT (functions/.env)
//       peuvent le devenir ; ils sont créés à la main dans la console Firebase.
//
// Collections :
//   annuaire/{uid}     { nom, categorie, email, actif, aActiver } — lisible sans connexion (écran de connexion)
//   utilisateurs/{uid} { nom, poste, categorie, site, roleMaintenance, roleCaisse, actif, aActiver, activeLe, … }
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

const REGION = "europe-west1";
const DOMAINE = "comptes.lslogistic-transport.com";
const ROLES_M = ["responsable", "saisie", "consultation"];
const ROLES_C = ["DG", "RAF", "TECH", "OPS", "CAISSE", "SUP"];
const NOM_SUPPORT = "SUPPORT TECHNIQUE";

const db = () => getFirestore();
const motDePasseAleatoire = () => randomBytes(24).toString("base64url");
const motDePasseValide = (m) => typeof m === "string" && m.length >= 6 && m.length <= 64;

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

/**
 * Crée un compte (Auth + annuaire + profil).
 * Sans mot de passe : compte « à activer », la personne choisira le sien à sa première connexion.
 */
async function creer(p, parUid, motDePasse = null) {
  rolesValides(p.roleMaintenance, p.roleCaisse);
  const nom = String(p.nom || "").trim().toUpperCase();
  if (nom.length < 3) throw new HttpsError("invalid-argument", "Nom manquant.");
  const aActiver = !motDePasse;
  const email = `${slug(nom)}-${randomInt(1000, 9999)}@${DOMAINE}`;
  const user = await getAuth().createUser({ email, password: motDePasse || motDePasseAleatoire(), displayName: nom });
  const profil = {
    nom, poste: p.poste || "", categorie: p.categorie || "", site: p.site || "",
    roleMaintenance: p.roleMaintenance || null, roleCaisse: p.roleCaisse || null, actif: true,
  };
  await getAuth().setCustomUserClaims(user.uid, claims(profil));
  const batch = db().batch();
  batch.set(db().doc(`annuaire/${user.uid}`), { nom, categorie: profil.categorie, email, actif: true, aActiver });
  batch.set(db().doc(`utilisateurs/${user.uid}`), {
    ...profil, email, aActiver, activeLe: aActiver ? null : FieldValue.serverTimestamp(),
    creeLe: FieldValue.serverTimestamp(), creePar: parUid || null,
  });
  await batch.commit();
  return { uid: user.uid, nom };
}

/** Crée les comptes de la liste validée qui n'existent pas encore (tous « à activer ») */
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
 * Premier lancement : crée le compte de la Directrice générale avec le mot de passe
 * qu'elle choisit, puis ceux du personnel (à activer). Possible une seule fois.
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

/** Première connexion : la personne choisit son mot de passe (compte « à activer » uniquement) */
async function definirMotDePasse(request) {
  const { uid, motDePasse } = request.data || {};
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Compte manquant.");
  if (!motDePasseValide(motDePasse)) throw new HttpsError("invalid-argument", "Le mot de passe doit faire au moins 6 caractères.");
  const ref = db().doc(`annuaire/${uid}`);
  // Réserve l'activation (deux téléphones en même temps : un seul réussit)
  await db().runTransaction(async (tx) => {
    const a = await tx.get(ref);
    if (!a.exists || a.data().actif === false) throw new HttpsError("not-found", "Compte introuvable ou désactivé.");
    if (a.data().aActiver !== true) {
      throw new HttpsError("failed-precondition", "Ce compte a déjà un mot de passe. En cas d'oubli, demandez à la Direction de le réinitialiser.");
    }
    tx.update(ref, { aActiver: false });
  });
  try {
    await getAuth().updateUser(uid, { password: motDePasse });
  } catch (e) {
    await ref.update({ aActiver: true });
    throw new HttpsError("internal", "Mot de passe non enregistré, réessayez.");
  }
  await db().doc(`utilisateurs/${uid}`).set({ aActiver: false, activeLe: FieldValue.serverTimestamp() }, { merge: true });
  return { ok: true };
}

/** Crée les comptes de la liste validée qui manquent (tous « à activer ») */
async function creerComptesInitiaux(request) {
  exigerDG(request);
  return { crees: await creerManquants(request.auth.uid) };
}

/** Crée un compte individuel (nouvel arrivant), « à activer » */
async function creerCompte(request) {
  exigerDG(request);
  const existe = await db().collection("annuaire").where("nom", "==", String(request.data?.nom || "").trim().toUpperCase()).limit(1).get();
  if (!existe.empty) throw new HttpsError("already-exists", "Un compte existe déjà à ce nom.");
  return creer(request.data || {}, request.auth.uid);
}

/** Modifie les rôles, ou active / désactive un compte */
async function modifierCompte(request) {
  exigerDG(request);
  const { uid, roleMaintenance = null, roleCaisse = null, actif = true } = request.data || {};
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid)) throw new HttpsError("permission-denied", "Compte non modifiable.");
  if (uid === request.auth.uid && (roleCaisse !== "DG" || actif === false)) {
    throw new HttpsError("failed-precondition", "Vous ne pouvez pas retirer vos propres droits de Direction.");
  }
  rolesValides(roleMaintenance, roleCaisse);
  const profil = { roleMaintenance, roleCaisse, actif: actif !== false };
  await getAuth().setCustomUserClaims(uid, claims(profil));
  await getAuth().updateUser(uid, { disabled: !profil.actif });
  if (!profil.actif) await getAuth().revokeRefreshTokens(uid);
  const batch = db().batch();
  batch.set(db().doc(`utilisateurs/${uid}`), { ...profil, modifieLe: FieldValue.serverTimestamp(), modifiePar: request.auth.uid }, { merge: true });
  batch.set(db().doc(`annuaire/${uid}`), { actif: profil.actif }, { merge: true });
  await batch.commit();
  return { ok: true };
}

/** Mot de passe oublié (ou compte pris par erreur) : le compte repasse « à activer » */
async function reinitialiserMotDePasse(request) {
  exigerDG(request);
  const uid = request.data?.uid;
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid) || uid === request.auth.uid) throw new HttpsError("failed-precondition", "Changez votre propre mot de passe depuis votre menu.");
  await getAuth().updateUser(uid, { password: motDePasseAleatoire() });
  await getAuth().revokeRefreshTokens(uid);
  const batch = db().batch();
  batch.set(db().doc(`annuaire/${uid}`), { aActiver: true }, { merge: true });
  batch.set(db().doc(`utilisateurs/${uid}`), {
    aActiver: true, activeLe: null, reinitialiseLe: FieldValue.serverTimestamp(), reinitialisePar: request.auth.uid,
  }, { merge: true });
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

const COMMANDES = {
  initialiserComptes, definirMotDePasse, creerComptesInitiaux, creerCompte, modifierCompte,
  reinitialiserMotDePasse, activerSupport, changerRoleTest,
  ...COMMANDES_CAISSE,
};
/** Commandes possibles sans connexion (les règles Firestore appliquent la même liste) */
const SANS_CONNEXION = ["initialiserComptes", "definirMotDePasse"];

/** Exécute une commande déposée par l'application et y écrit la réponse */
export const traiterCommande = onDocumentCreated(
  { document: "commandes/{id}", region: REGION, timeoutSeconds: 300 },
  async (event) => {
    const snap = event.data;
    const cmd = snap?.data();
    if (!cmd || cmd.statut !== "en_attente") return;
    // Les mots de passe ne restent pas dans la commande
    const effacer = SANS_CONNEXION.includes(cmd.type) ? { data: FieldValue.delete() } : {};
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
