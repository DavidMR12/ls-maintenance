// =============================================================
// Comptes et rôles — connexion individuelle (nom + code personnel à 6 chiffres)
//
// Firebase Auth (e-mail + mot de passe) : l'e-mail est technique
// (prenom-nom-xxxx@comptes.lslogistic-transport.com, jamais utilisé pour écrire),
// le mot de passe est le code personnel. Les rôles sont posés en « custom claims »
// (lus par les règles Firestore et par l'application) :
//   m : rôle Maintenance — "responsable" | "saisie" | "consultation" | absent
//   c : rôle Caisse      — "DG" | "RAF" | "TECH" | "OPS" | "CAISSE" | "SUP" | absent
//   actif : true | false
//   t : true pour un compte « testeur » (support technique) : responsable en
//       Maintenance et libre de changer son propre rôle Caisse, sauf DG
//
// Collections :
//   annuaire/{uid}     { nom, categorie, email, actif } — lisible sans connexion (écran de connexion)
//   utilisateurs/{uid} { nom, poste, categorie, site, roleMaintenance, roleCaisse, actif, … }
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
import { randomInt } from "node:crypto";
import comptesInitiaux from "./shared/comptes-initiaux.json" with { type: "json" };
import { COMMANDES_CAISSE } from "./caisse.js";

const REGION = "europe-west1";
const DOMAINE = "comptes.lslogistic-transport.com";
const ROLES_M = ["responsable", "saisie", "consultation"];
const ROLES_C = ["DG", "RAF", "TECH", "OPS", "CAISSE", "SUP"];

const db = () => getFirestore();
const nouveauCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
const codeValide = (c) => /^\d{6}$/.test(String(c || ""));

const slug = (nom) => String(nom).normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "compte";

/** Erreur renvoyée à l'application (code + message en français) */
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Seule la Directrice générale (rôle Caisse DG) gère les comptes */
function exigerDG(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif !== true || t.c !== "DG") throw new HttpsError("permission-denied", "Réservé à la Direction générale.");
}

function rolesValides(roleMaintenance, roleCaisse) {
  if (roleMaintenance && !ROLES_M.includes(roleMaintenance)) throw new HttpsError("invalid-argument", "Rôle Maintenance inconnu.");
  if (roleCaisse && !ROLES_C.includes(roleCaisse)) throw new HttpsError("invalid-argument", "Rôle Caisse inconnu.");
  if (!roleMaintenance && !roleCaisse) throw new HttpsError("invalid-argument", "Au moins un rôle (Maintenance ou Caisse).");
}

const claims = (p) => ({
  ...(p.roleMaintenance ? { m: p.roleMaintenance } : {}),
  ...(p.roleCaisse ? { c: p.roleCaisse } : {}),
  ...(p.testeur ? { t: true } : {}),
  actif: p.actif !== false,
});

/** Rôles Caisse qu'un testeur peut prendre lui-même (jamais DG : gestion des comptes) */
const ROLES_C_TESTEUR = ROLES_C.filter((r) => r !== "DG");

/** Un testeur est responsable en Maintenance et ne peut pas être DG */
function rolesTesteur(p) {
  if (!p.testeur) return p;
  if (p.roleCaisse === "DG") throw new HttpsError("invalid-argument", "Un compte testeur ne peut pas avoir le rôle DG.");
  return { ...p, roleMaintenance: "responsable" };
}

/** Crée un compte (Auth + annuaire + profil) et renvoie son code */
async function creer(p, parUid, code = nouveauCode()) {
  p = rolesTesteur(p);
  rolesValides(p.roleMaintenance, p.roleCaisse);
  const nom = String(p.nom || "").trim().toUpperCase();
  if (nom.length < 3) throw new HttpsError("invalid-argument", "Nom manquant.");
  const email = `${slug(nom)}-${randomInt(1000, 9999)}@${DOMAINE}`;
  const user = await getAuth().createUser({ email, password: code, displayName: nom });
  const profil = {
    nom, poste: p.poste || "", categorie: p.categorie || "", site: p.site || "",
    roleMaintenance: p.roleMaintenance || null, roleCaisse: p.roleCaisse || null, actif: true,
    testeur: !!p.testeur,
  };
  await getAuth().setCustomUserClaims(user.uid, claims(profil));
  const batch = db().batch();
  batch.set(db().doc(`annuaire/${user.uid}`), { nom, categorie: profil.categorie, email, actif: true });
  batch.set(db().doc(`utilisateurs/${user.uid}`), {
    ...profil, email, creeLe: FieldValue.serverTimestamp(), creePar: parUid || null,
  });
  await batch.commit();
  return { uid: user.uid, nom, code };
}

/**
 * Premier lancement : crée le compte de la Directrice générale avec le code qu'elle choisit.
 * Possible une seule fois (refusé dès qu'un compte existe).
 */
async function initialiserComptes(request) {
  const code = request.data?.code;
  if (!codeValide(code)) throw new HttpsError("invalid-argument", "Le code doit faire 6 chiffres.");
  const ref = db().doc("config/comptes");
  const deja = await ref.get();
  if (deja.exists || !(await db().collection("annuaire").limit(1).get()).empty) {
    throw new HttpsError("failed-precondition", "L'application est déjà initialisée.");
  }
  await ref.set({ initialiseLe: FieldValue.serverTimestamp() });
  const dg = comptesInitiaux.comptes.find((c) => c.roleCaisse === "DG");
  const cree = await creer(dg, null, code);
  return { uid: cree.uid, nom: cree.nom };
}

/** Crée les comptes de la liste validée qui n'existent pas encore ; renvoie les codes à distribuer */
async function creerComptesInitiaux(request) {
  exigerDG(request);
  const existants = new Set((await db().collection("annuaire").get()).docs.map((d) => d.data().nom));
  const codes = [];
  for (const p of comptesInitiaux.comptes) {
    if (existants.has(p.nom.toUpperCase())) continue;
    codes.push(await creer(p, request.auth.uid));
  }
  return { crees: codes };
}

/** Crée un compte individuel (nouvel arrivant) */
async function creerCompte(request) {
  exigerDG(request);
  const existe = await db().collection("annuaire").where("nom", "==", String(request.data?.nom || "").trim().toUpperCase()).limit(1).get();
  if (!existe.empty) throw new HttpsError("already-exists", "Un compte existe déjà à ce nom.");
  return creer(request.data || {}, request.auth.uid);
}

/** Modifie les rôles, ou active / désactive un compte */
async function modifierCompte(request) {
  exigerDG(request);
  const { uid, actif = true, testeur = false } = request.data || {};
  let { roleMaintenance = null, roleCaisse = null } = request.data || {};
  ({ roleMaintenance, roleCaisse } = rolesTesteur({ roleMaintenance, roleCaisse, testeur }));
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
  if (uid === request.auth.uid && (roleCaisse !== "DG" || actif === false)) {
    throw new HttpsError("failed-precondition", "Vous ne pouvez pas retirer vos propres droits de Direction.");
  }
  rolesValides(roleMaintenance, roleCaisse);
  const profil = { roleMaintenance, roleCaisse, actif: actif !== false, testeur: !!testeur };
  await getAuth().setCustomUserClaims(uid, claims(profil));
  await getAuth().updateUser(uid, { disabled: !profil.actif });
  if (!profil.actif) await getAuth().revokeRefreshTokens(uid);
  const batch = db().batch();
  batch.set(db().doc(`utilisateurs/${uid}`), { ...profil, modifieLe: FieldValue.serverTimestamp(), modifiePar: request.auth.uid }, { merge: true });
  batch.set(db().doc(`annuaire/${uid}`), { actif: profil.actif }, { merge: true });
  await batch.commit();
  return { ok: true };
}

/** Nouveau code pour une personne qui a oublié le sien */
async function reinitialiserCode(request) {
  exigerDG(request);
  const uid = request.data?.uid;
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
  const code = nouveauCode();
  await getAuth().updateUser(uid, { password: code });
  await getAuth().revokeRefreshTokens(uid);
  await db().doc(`utilisateurs/${uid}`).set({ codeReinitialiseLe: FieldValue.serverTimestamp() }, { merge: true });
  return { code };
}

/** Compte testeur : change lui-même son rôle Caisse (pour essayer chaque étape du circuit) */
async function changerRoleTest(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif !== true || t.t !== true) throw new HttpsError("permission-denied", "Réservé aux comptes testeurs.");
  const roleCaisse = request.data?.roleCaisse || null;
  if (roleCaisse && !ROLES_C_TESTEUR.includes(roleCaisse)) throw new HttpsError("invalid-argument", "Rôle non disponible pour un testeur.");
  const profil = { roleMaintenance: "responsable", roleCaisse, actif: true, testeur: true };
  await getAuth().setCustomUserClaims(request.auth.uid, claims(profil));
  await db().doc(`utilisateurs/${request.auth.uid}`).set({ roleCaisse, roleMaintenance: "responsable", modifieLe: FieldValue.serverTimestamp() }, { merge: true });
  return { roleCaisse };
}

const COMMANDES = {
  initialiserComptes, creerComptesInitiaux, creerCompte, modifierCompte, reinitialiserCode, changerRoleTest,
  ...COMMANDES_CAISSE,
};

/** Exécute une commande déposée par l'application et y écrit la réponse */
export const traiterCommande = onDocumentCreated(
  { document: "commandes/{id}", region: REGION, timeoutSeconds: 300 },
  async (event) => {
    const snap = event.data;
    const cmd = snap?.data();
    if (!cmd || cmd.statut !== "en_attente") return;
    try {
      const traiter = COMMANDES[cmd.type];
      if (!traiter) throw new HttpsError("invalid-argument", "Commande inconnue.");
      // Identité : les règles Firestore garantissent que `par` est l'auteur connecté ;
      // ses rôles sont relus côté serveur (jamais pris dans la commande).
      let auth = null;
      if (cmd.par) {
        const user = await getAuth().getUser(cmd.par);
        if (user.disabled) throw new HttpsError("permission-denied", "Compte désactivé.");
        auth = { uid: user.uid, nom: user.displayName || "", token: user.customClaims || {} };
      }
      const resultat = await traiter({ data: cmd.data || {}, auth });
      await snap.ref.update({ statut: "ok", resultat: resultat || {}, traiteLe: FieldValue.serverTimestamp() });
    } catch (e) {
      console.error(`Commande ${cmd.type} refusée :`, e);
      await snap.ref.update({
        statut: "erreur", code: e.code || "internal", message: e.message || "Erreur inconnue.",
        traiteLe: FieldValue.serverTimestamp(),
      });
    }
  }
);
