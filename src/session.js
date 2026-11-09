// =============================================================
// Session : connexion individuelle par le nom, et rôles.
// Maintenanciers (sans rôle Caisse) : le nom suffit. Caisse : mot de passe commun.
// Direction générale : mot de passe personnel.
// Les comptes sont gérés par les Cloud Functions (functions/comptes.js) ;
// les rôles arrivent dans le jeton de connexion (« custom claims ») :
//   m = rôle Maintenance (responsable | saisie | consultation)
//   c = rôle Caisse (DG | RAF | TECH | OPS | CAISSE | SUP)
//   t = support technique (accès complet, absent des listes du personnel)
// =============================================================
import { oublierVues } from "./vuePersistante";
import {
  onIdTokenChanged, signInWithEmailAndPassword, signOut,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider,
} from "firebase/auth";
import {
  collection, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "./firebase";

const DELAI_REPONSE_MS = 90000;
const DOMAINE_COMPTES = "comptes.lslogistic-transport.com";
export const LONGUEUR_MIN_MDP = 6;
// Connexion support en cours : le suivi de session attend la fin de connexionSupport
let supportEnCours = false;

/**
 * Demande une action au serveur (Cloud Function `traiterCommande`).
 * Pas de fonctions « callables » : la politique de l'organisation Google du projet
 * interdit de les ouvrir à tous. L'application dépose une commande dans Firestore,
 * attend la réponse écrite par la fonction, puis supprime la commande.
 */
export async function appeler(type, data = {}) {
  if (!navigator.onLine) throw Object.assign(new Error("Connexion Internet requise pour cette action."), { code: "unavailable" });
  const ref = doc(collection(db, "commandes"));
  // La commande doit exister avant l'écoute de la réponse (les règles refusent la
  // lecture d'un document absent, ce qui arrêterait l'écoute).
  await setDoc(ref, {
    // Données sans champ « undefined » (refusé par Firestore) : un champ facultatif non rempli est simplement omis
    type, data: JSON.parse(JSON.stringify(data ?? {})), par: auth.currentUser?.uid || null, statut: "en_attente", at: serverTimestamp(),
  });
  return new Promise((resolve, reject) => {
    let unsub = () => {};
    const minuterie = setTimeout(() => {
      unsub();
      reject(Object.assign(new Error("Le serveur ne répond pas. Réessayez dans un instant."), { code: "deadline-exceeded" }));
    }, DELAI_REPONSE_MS);
    unsub = onSnapshot(ref, (snap) => {
      const d = snap.data();
      if (!d || d.statut === "en_attente") return;
      clearTimeout(minuterie);
      unsub();
      deleteDoc(ref).catch(() => {});
      if (d.statut === "ok") resolve(d.resultat || {});
      else reject(Object.assign(new Error(d.message || "Action refusée."), { code: d.code }));
    }, (err) => {
      clearTimeout(minuterie);
      reject(err);
    });
  });
}

/** Message d'erreur lisible (Firebase Auth / Functions) */
export function messageErreur(e) {
  const code = e?.code || "";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("invalid-login") || code.includes("user-not-found")) return "Mot de passe incorrect.";
  if (code.includes("weak-password")) return `Mot de passe trop court (${LONGUEUR_MIN_MDP} caractères minimum).`;
  if (code.includes("too-many-requests")) return "Trop d'essais : patientez quelques minutes avant de réessayer.";
  if (code.includes("user-disabled")) return "Ce compte est désactivé. Voyez avec la Direction.";
  if (code.includes("operation-not-allowed")) {
    return "Connexion par compte non activée dans Firebase (Authentication → Mode de connexion → Adresse e-mail/Mot de passe).";
  }
  if (code.includes("network-request-failed") || code.includes("unavailable")) return "Pas de connexion Internet.";
  if (code.includes("requires-recent-login")) return "Reconnectez-vous puis recommencez.";
  if (code.includes("permission-denied") && !e?.message) return "Action non autorisée.";
  return e?.message || "Erreur inconnue.";
}

/** Profil de session à partir de l'utilisateur Firebase (rôles lus dans le jeton) */
async function profil(user, rafraichir = navigator.onLine) {
  const res = await user.getIdTokenResult(rafraichir);
  const t = res.claims || {};
  return {
    uid: user.uid,
    nom: user.displayName || "",
    roleMaintenance: t.m || null,
    roleCaisse: t.c || null,
    support: t.t === true,
    actif: t.actif !== false,
  };
}

// Dernier profil connu, gardé sur le téléphone : sans réseau, un jeton expiré ne peut
// pas être relu, et la personne ne doit pas perdre ses droits pour autant.
const CLE_PROFIL = "ls-session";
const memoriser = (p) => { try { localStorage.setItem(CLE_PROFIL, JSON.stringify(p)); } catch {} };
const profilMemorise = (uid) => {
  try {
    const p = JSON.parse(localStorage.getItem(CLE_PROFIL) || "null");
    return p && p.uid === uid ? p : null;
  } catch { return null; }
};

let rolesRelus = false;

/** Suit la session : callback(null) si déconnecté, sinon callback(profil).
 *  Réagit aussi au renouvellement du jeton (nouveaux rôles). */
export function suivreSession(callback) {
  return onIdTokenChanged(auth, async (user) => {
    if (!user) return callback(null);
    // Connexion support : droits pas encore posés, connexionSupport relancera le suivi
    if (supportEnCours) return;
    // Au démarrage, relire les rôles sur le serveur (modifiés par la Direction depuis)
    if (!rolesRelus && navigator.onLine) {
      rolesRelus = true;
      try { await user.getIdToken(true); } catch { /* hors-ligne : jeton en cache */ }
    }
    try {
      const p = await profil(user, false);
      memoriser(p);
      callback(p);
    } catch (e) {
      console.warn("Lecture du profil impossible, dernier profil connu utilisé :", e);
      callback(profilMemorise(user.uid)
        || { uid: user.uid, nom: user.displayName || "", roleMaintenance: null, roleCaisse: null, actif: true });
    }
  });
}

/** Relit les rôles (après une modification par la Direction) */
export async function rafraichirSession() {
  return auth.currentUser ? profil(auth.currentUser) : null;
}

export const seConnecter = (email, motDePasse) => signInWithEmailAndPassword(auth, email, motDePasse);

/** Maintenancier (compte sans rôle Caisse) : connexion sans mot de passe à saisir */
export async function connexionSansMotDePasse(personne) {
  const r = await appeler("connexionSansMotDePasse", { uid: personne.uid });
  await seConnecter(r.email, r.mdp);
}

/** Première connexion (rôle Caisse ou administratif) : la personne choisit son mot de passe, puis se connecte */
export async function definirPremierMotDePasse(personne, motDePasse) {
  await appeler("definirPremierMotDePasse", { uid: personne.uid, motDePasse });
  await seConnecter(personne.email, motDePasse);
}

/**
 * Accès du support technique (compte absent de la liste des noms) : connexion, puis
 * droits posés par le serveur (activerSupport), puis renouvellement du jeton qui relance
 * le suivi de session avec ces droits. `onEtape(texte)` affiche l'avancement.
 * En cas d'échec, déconnexion et erreur renvoyée (affichée par l'écran).
 */
export async function connexionSupport(identifiant, motDePasse, onEtape = () => {}) {
  const id = identifiant.trim().toLowerCase();
  const email = id.includes("@") ? id : `${id}@${DOMAINE_COMPTES}`;
  supportEnCours = true;
  try {
    onEtape("Vérification du mot de passe…");
    const { user } = await signInWithEmailAndPassword(auth, email, motDePasse);
    onEtape("Activation de l'accès support…");
    await appeler("activerSupport");
    await user.reload(); // nom posé par le serveur
    onEtape("Chargement…");
  } catch (e) {
    supportEnCours = false;
    if (auth.currentUser) await signOut(auth).catch(() => {});
    throw e;
  }
  supportEnCours = false;
  await auth.currentUser.getIdToken(true);
}
export const seDeconnecter = () => {
  oublierVues();
  try { localStorage.removeItem(CLE_PROFIL); } catch {}
  return signOut(auth);
};

/** Change son propre mot de passe : vérifie l'ancien, puis enregistre le nouveau */
export async function changerMonCode(ancien, nouveau) {
  const user = auth.currentUser;
  if (!user) throw new Error("Non connecté.");
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, ancien));
  await updatePassword(user, nouveau);
}

/** Annuaire public (écran de connexion) : [{ uid, nom, categorie, email, actif }] */
export function suivreAnnuaire(callback) {
  return onSnapshot(
    collection(db, "annuaire"),
    (snap) => callback(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
      .sort((a, b) => a.nom.localeCompare(b.nom))),
    (err) => {
      console.error("Annuaire :", err);
      callback(null);
    }
  );
}

/** Profils complets (écran Comptes) */
export function suivreUtilisateurs(callback) {
  return onSnapshot(
    collection(db, "utilisateurs"),
    (snap) => callback(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
      .sort((a, b) => a.nom.localeCompare(b.nom))),
    (err) => {
      console.error("Utilisateurs :", err);
      callback([]);
    }
  );
}

/** Date de définition du mot de passe commun de la caisse (jamais le mot de passe lui-même) */
export function suivreEtatMotDePasseCaisse(callback) {
  return onSnapshot(doc(db, "caisse_config", "motDePasse"),
    (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

/** Sites ajoutés par l'administrateur (config/sites) : liste de noms ([] si aucun) */
export function suivreSitesAjoutes(callback) {
  return onSnapshot(doc(db, "config", "sites"),
    (snap) => callback(snap.exists() && Array.isArray(snap.data().ajouts) ? snap.data().ajouts : []),
    () => callback([]));
}

export const LIBELLES_ROLE_MAINTENANCE = {
  responsable: "Responsable (validations, synthèse)",
  saisie: "Saisie",
  consultation: "Consultation",
};
export const LIBELLES_ROLE_CAISSE = {
  DG: "Directrice générale",
  RAF: "Resp. administratif & financier",
  TECH: "Resp. technique (maintenance)",
  OPS: "Resp. opérations",
  CAISSE: "Caisse / payeur",
  SUP: "Demandeur",
  COURSIER: "Coursier",
  N1: "Valideur N1 (transport et ration)",
  HSE: "HSE (demandeur)",
};
