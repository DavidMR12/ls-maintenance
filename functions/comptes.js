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
//
// Collections :
//   annuaire/{uid}     { nom, categorie, email, actif } — lisible sans connexion (écran de connexion)
//   utilisateurs/{uid} { nom, poste, categorie, site, roleMaintenance, roleCaisse, actif, … }
// Seules ces fonctions écrivent dans ces collections (Admin SDK).
// =============================================================
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { randomInt } from "node:crypto";
import comptesInitiaux from "./shared/comptes-initiaux.json" with { type: "json" };

const REGION = "europe-west1";
const DOMAINE = "comptes.lslogistic-transport.com";
const ROLES_M = ["responsable", "saisie", "consultation"];
const ROLES_C = ["DG", "RAF", "TECH", "OPS", "CAISSE", "SUP"];

const db = () => getFirestore();
const nouveauCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
const codeValide = (c) => /^\d{6}$/.test(String(c || ""));

const slug = (nom) => String(nom).normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "compte";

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
  actif: p.actif !== false,
});

/** Crée un compte (Auth + annuaire + profil) et renvoie son code */
async function creer(p, parUid, code = nouveauCode()) {
  rolesValides(p.roleMaintenance, p.roleCaisse);
  const nom = String(p.nom || "").trim().toUpperCase();
  if (nom.length < 3) throw new HttpsError("invalid-argument", "Nom manquant.");
  const email = `${slug(nom)}-${randomInt(1000, 9999)}@${DOMAINE}`;
  const user = await getAuth().createUser({ email, password: code, displayName: nom });
  const profil = {
    nom, poste: p.poste || "", categorie: p.categorie || "", site: p.site || "",
    roleMaintenance: p.roleMaintenance || null, roleCaisse: p.roleCaisse || null, actif: true,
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
export const initialiserComptes = onCall({ region: REGION }, async (request) => {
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
});

/** Crée les comptes de la liste validée qui n'existent pas encore ; renvoie les codes à distribuer */
export const creerComptesInitiaux = onCall({ region: REGION, timeoutSeconds: 300 }, async (request) => {
  exigerDG(request);
  const existants = new Set((await db().collection("annuaire").get()).docs.map((d) => d.data().nom));
  const codes = [];
  for (const p of comptesInitiaux.comptes) {
    if (existants.has(p.nom.toUpperCase())) continue;
    codes.push(await creer(p, request.auth.uid));
  }
  return { crees: codes };
});

/** Crée un compte individuel (nouvel arrivant) */
export const creerCompte = onCall({ region: REGION }, async (request) => {
  exigerDG(request);
  const existe = await db().collection("annuaire").where("nom", "==", String(request.data?.nom || "").trim().toUpperCase()).limit(1).get();
  if (!existe.empty) throw new HttpsError("already-exists", "Un compte existe déjà à ce nom.");
  return creer(request.data || {}, request.auth.uid);
});

/** Modifie les rôles, ou active / désactive un compte */
export const modifierCompte = onCall({ region: REGION }, async (request) => {
  exigerDG(request);
  const { uid, roleMaintenance = null, roleCaisse = null, actif = true } = request.data || {};
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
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
});

/** Nouveau code pour une personne qui a oublié le sien */
export const reinitialiserCode = onCall({ region: REGION }, async (request) => {
  exigerDG(request);
  const uid = request.data?.uid;
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
  const code = nouveauCode();
  await getAuth().updateUser(uid, { password: code });
  await getAuth().revokeRefreshTokens(uid);
  await db().doc(`utilisateurs/${uid}`).set({ codeReinitialiseLe: FieldValue.serverTimestamp() }, { merge: true });
  return { code };
});
