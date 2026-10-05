// =============================================================
// Firebase configuration — LS Logistic Maintenance
// Projet : lst-maintenance
// MODE : HORS-LIGNE POSSIBLE — cache local Firestore persistant (IndexedDB) :
// les saisies faites sans réseau sont gardées sur le téléphone et envoyées
// automatiquement au retour de la connexion.
// =============================================================

import { initializeApp } from "firebase/app";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyBqCoih8nYW1Ttn1WT1a6DjvUocrGAd0Ck",
  authDomain: "lst-maintenance.firebaseapp.com",
  projectId: "lst-maintenance",
  storageBucket: "lst-maintenance.firebasestorage.app",
  messagingSenderId: "303282700556",
  appId: "1:303282700556:web:c23c962fb543af21708929",
  measurementId: "G-PQEYG4WKR5",
};

export const app = initializeApp(firebaseConfig);
// ⚠️ On force le long-polling dès le départ.
// Par défaut (getFirestore), le SDK essaie d'abord un WebSocket puis attend
// son échec avant de basculer en long-polling — cette négociation peut
// prendre plusieurs secondes sur un réseau qui bloque les WebSockets
// (proxy d'entreprise, VPN, certaines extensions). En forçant le
// long-polling directement, on saute cette phase de négociation ratée.
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const storage = getStorage(app);

// Clé publique « Web Push » (console Firebase → Paramètres du projet →
// Cloud Messaging → Certificats Web Push). Vide = notifications push désactivées.
export const VAPID_PUBLIC_KEY = "BBMO4BROlnQ4XwSfS6KaGYnhWHemt64HU45cMUOUx8RfRJgdfnqUkgStq7eofanqnRel771xD-F5rJR3XAYNSxg";
export const auth = getAuth(app);
