// =============================================================
// Comptes et rôles — connexion individuelle par le nom
//
// Firebase Auth (e-mail + mot de passe) : l'e-mail est technique
// (prenom-nom-xxxx@comptes.lslogistic-transport.com, jamais utilisé pour écrire).
// Trois sortes de comptes, selon le rôle Caisse :
//   - sans rôle Caisse (maintenanciers) : pas de mot de passe à saisir. Le compte a un
//     mot de passe aléatoire gardé par le serveur (comptes_prives/{uid}) et renvoyé par
//     la commande connexionSansMotDePasse quand la personne touche son nom.
//   - rôle Caisse RAF / TECH / OPS / CAISSE / SUP : mot de passe COMMUN de la caisse,
//     défini par le support ou la DG (definirMotDePasseCaisse, gardé dans
//     config_privee/caisse et appliqué à tous ces comptes).
//   - DG : mot de passe personnel (choisi au premier lancement, modifiable dans le menu).
// Les rôles sont posés en « custom claims » (lus par les règles Firestore et l'application) :
//   m : rôle Maintenance — "responsable" | "saisie" | "consultation" | absent
//   c : rôle Caisse      — "DG" | "RAF" | "TECH" | "OPS" | "CAISSE" | "SUP" | absent
//   actif : true | false
//   t : true pour un compte de support technique : accès complet (comptes compris),
//       change lui-même son rôle Caisse, et INVISIBLE (ni annuaire, ni utilisateurs).
//       Seuls les comptes dont l'uid figure dans COMPTES_SUPPORT (functions/.env)
//       peuvent le devenir ; ils sont créés à la main dans la console Firebase.
//
// Collections :
//   annuaire/{uid}       { nom, categorie, email, actif, motDePasse: null | "commun" | "personnel" } — lisible sans connexion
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

const REGION = "europe-west1";
const DOMAINE = "comptes.lslogistic-transport.com";
const ROLES_M = ["responsable", "saisie", "consultation"];
const ROLES_C = ["DG", "RAF", "TECH", "OPS", "CAISSE", "SUP"];
const NOM_SUPPORT = "SUPPORT TECHNIQUE";

const db = () => getFirestore();
const motDePasseAleatoire = () => randomBytes(24).toString("base64url");
const motDePasseValide = (m) => typeof m === "string" && m.length >= 6 && m.length <= 64;
/** Mot de passe commun de la caisse : 8 caractères minimum, au moins une lettre et un chiffre */
const motDePasseCaisseValide = (m) => typeof m === "string" && m.length >= 8 && m.length <= 64 && /[A-Za-z]/.test(m) && /\d/.test(m);

/** Sorte de mot de passe selon le rôle Caisse */
/**
 * Sorte de mot de passe d'un compte ({ roleCaisse, categorie, motDePassePersonnel }) :
 *   - « personnel » : DG, ou mot de passe personnel défini par l'administrateur (administratif, oct. 2026) ;
 *   - « commun »    : rôle Caisse, ou membre de l'administratif sans mot de passe personnel (jamais sans mot de passe) ;
 *   - null          : maintenancier, connexion en touchant son nom.
 */
const estAdministratif = (p) => String(p?.categorie || "").toUpperCase() === "ADMINISTRATION";
const sorteMotDePasse = (p) => (p?.roleCaisse === "DG" || p?.motDePassePersonnel === true ? "personnel"
  : p?.roleCaisse || estAdministratif(p) ? "commun" : null);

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

async function lireMotDePasseCaisse() {
  const s = await db().doc("config_privee/caisse").get();
  return s.exists ? s.data().motDePasse || null : null;
}

/**
 * Mot de passe d'un compte selon son rôle Caisse :
 * sans rôle → aléatoire gardé par le serveur ; rôle Caisse (et nouveau DG) → mot de passe commun
 * (aléatoire tant qu'il n'est pas défini : la connexion attend alors sa définition).
 */
async function appliquerMotDePasse(uid, p) {
  const sorte = sorteMotDePasse(p);
  if (sorte === "personnel") return; // mot de passe personnel : on n'y touche pas
  if (!sorte) {
    const mdp = motDePasseAleatoire();
    await getAuth().updateUser(uid, { password: mdp });
    await db().doc(`comptes_prives/${uid}`).set({ mdp });
    return;
  }
  await getAuth().updateUser(uid, { password: (await lireMotDePasseCaisse()) || motDePasseAleatoire() });
  await db().doc(`comptes_prives/${uid}`).delete();
}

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

/** Mot de passe commun de la caisse : enregistré puis appliqué à tous les comptes Caisse (hors DG) */
async function definirMotDePasseCaisse(request) {
  exigerDG(request);
  const motDePasse = request.data?.motDePasse;
  if (!motDePasseCaisseValide(motDePasse)) {
    throw new HttpsError("invalid-argument", "8 caractères minimum, avec au moins une lettre et un chiffre.");
  }
  await db().doc("config_privee/caisse").set({ motDePasse, modifieLe: FieldValue.serverTimestamp(), modifiePar: request.auth.uid });
  // Date visible dans l'écran Comptes (le mot de passe lui-même reste dans config_privee)
  await db().doc("caisse_config/motDePasse").set({ definiLe: FieldValue.serverTimestamp() });
  const comptes = (await db().collection("utilisateurs").get()).docs
    .filter((d) => sorteMotDePasse(d.data()) === "commun");
  for (const d of comptes) await getAuth().updateUser(d.id, { password: motDePasse });
  return { comptes: comptes.length };
}

/** Crée les comptes de la liste validée qui manquent */
async function creerComptesInitiaux(request) {
  exigerDG(request);
  return { crees: await creerManquants(request.auth.uid) };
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
  const { uid, roleMaintenance = null, roleCaisse = null, actif = true } = request.data || {};
  if (!uid) throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid)) throw new HttpsError("permission-denied", "Compte non modifiable.");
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
  exigerDG(request);
  const { uid, motDePasse } = request.data || {};
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Compte manquant.");
  if (estSupport(uid) || uid === request.auth.uid) throw new HttpsError("failed-precondition", "Changez votre propre mot de passe depuis votre menu.");
  if (!motDePasseCaisseValide(motDePasse)) throw new HttpsError("invalid-argument", "8 caractères minimum, avec au moins une lettre et un chiffre.");
  const u = await db().doc(`utilisateurs/${uid}`).get();
  if (!u.exists) throw new HttpsError("not-found", "Compte introuvable.");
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

const COMMANDES = {
  initialiserComptes, connexionSansMotDePasse, definirMotDePasseCaisse, definirMotDePasseCompte, creerComptesInitiaux, creerCompte,
  modifierCompte, activerSupport, changerRoleTest,
  ...COMMANDES_CAISSE,
};
/** Commandes possibles sans connexion (les règles Firestore appliquent la même liste) */
const SANS_CONNEXION = ["initialiserComptes", "connexionSansMotDePasse"];
/** Commandes dont les données contiennent un mot de passe : effacées dès le traitement */
const DONNEES_SECRETES = ["initialiserComptes", "definirMotDePasseCaisse", "definirMotDePasseCompte"];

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
