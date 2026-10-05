// =============================================================
// Session : connexion individuelle (nom + code à 6 chiffres) et rôles.
// Les comptes sont gérés par les Cloud Functions (functions/comptes.js) ;
// les rôles arrivent dans le jeton de connexion (« custom claims ») :
//   m = rôle Maintenance (responsable | saisie | consultation)
//   c = rôle Caisse (DG | RAF | TECH | OPS | CAISSE | SUP)
// =============================================================
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider,
} from "firebase/auth";
import {
  collection, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "./firebase";

const DELAI_REPONSE_MS = 90000;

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
    type, data, par: auth.currentUser?.uid || null, statut: "en_attente", at: serverTimestamp(),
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
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("invalid-login")) return "Code incorrect.";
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
async function profil(user) {
  const res = await user.getIdTokenResult(navigator.onLine);
  const t = res.claims || {};
  return {
    uid: user.uid,
    nom: user.displayName || "",
    roleMaintenance: t.m || null,
    roleCaisse: t.c || null,
    testeur: t.t === true,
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

/** Suit la session : callback(null) si déconnecté, sinon callback(profil) */
export function suivreSession(callback) {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) return callback(null);
    try {
      const p = await profil(user);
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

export const seConnecter = (email, code) => signInWithEmailAndPassword(auth, email, code);
export const seDeconnecter = () => {
  try { localStorage.removeItem(CLE_PROFIL); } catch {}
  return signOut(auth);
};

/** Change son propre code : vérifie l'ancien, puis enregistre le nouveau */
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
};
