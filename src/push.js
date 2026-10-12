// Notifications « push » de ce téléphone (Maintenance et Caisse) : permission, jeton Firebase Cloud
// Messaging, enregistrement dans push_tokens (lu par les Cloud Functions). Le jeton porte l'uid du
// compte pour que la Caisse puisse prévenir une personne précise (valideur suivant).
import { app as firebaseApp, VAPID_PUBLIC_KEY } from "./firebase";
import { abonnerPushToken } from "./firestore-service";

const CLE_JETON = "ls-push-token";
const CLE_UID = "ls-push-uid";
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrireLocal = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* stockage indisponible */ } };

/** Ce téléphone reçoit-il déjà les notifications de ce compte ? */
export const pushActifPour = (uid) => !!lire(CLE_JETON) && !!uid && lire(CLE_UID) === uid;

/** Demande la permission, récupère le jeton et l'enregistre ; renvoie le jeton (lève une Error lisible) */
export async function activerPushTelephone({ uid, nom, sujets }) {
  if (!VAPID_PUBLIC_KEY) throw new Error("La clé Web Push n'est pas encore configurée (src/firebase.js).");
  const { isSupported, getMessaging, getToken } = await import("firebase/messaging");
  if (!(await isSupported()) || !("serviceWorker" in navigator)) {
    throw new Error("Ce téléphone ou ce navigateur ne permet pas les notifications push. Sur iPhone, installez d'abord l'application sur l'écran d'accueil.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications refusées : autorisez-les dans les réglages du téléphone pour ce site.");
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(firebaseApp), { vapidKey: VAPID_PUBLIC_KEY, serviceWorkerRegistration: registration });
  if (!token) throw new Error("Aucun jeton reçu de Firebase.");
  await abonnerPushToken(token, { uid, nom, sujets, appareil: navigator.userAgent.slice(0, 200) });
  ecrireLocal(CLE_JETON, token);
  ecrireLocal(CLE_UID, uid || "");
  return token;
}

export const oublierPushLocal = () => { ecrireLocal(CLE_JETON, null); ecrireLocal(CLE_UID, null); };
