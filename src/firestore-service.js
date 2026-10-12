// =============================================================
// Service Firestore : encapsule toutes les interactions BDD
// =============================================================
import { cleSerie } from "../functions/shared/caisse/pneus.js";
import { siteActuel } from "../functions/shared/sites.js";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  Timestamp,
  writeBatch,
  updateDoc,
  increment,
  arrayUnion,
} from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { db, storage } from "./firebase";

const ENTRIES = "entries";
const STOCK = "stock";

// =============================================================
// ÉCRITURES COMPATIBLES HORS-LIGNE
// Avec le cache local, une écriture est appliquée tout de suite sur le
// téléphone, mais la promesse du SDK ne se termine qu'à la confirmation du
// serveur (donc jamais tant qu'il n'y a pas de réseau). On attend au plus
// quelques secondes : au-delà, l'écriture est « en attente d'envoi » et
// partira toute seule. Une erreur qui arrive plus tard (refus du serveur)
// est signalée à l'application par l'événement « ls-erreur-ecriture ».
// =============================================================
const DELAI_CONFIRMATION_MS = 2500;

/** Renvoie "envoye" (confirmé par le serveur) ou "en_attente" (gardé sur le téléphone) */
async function ecrire(promesse, libelle) {
  let repondu = false;
  promesse.catch((err) => {
    if (!repondu) return; // l'appelant reçoit l'erreur directement
    console.error("Écriture refusée après coup :", libelle, err);
    window.dispatchEvent(new CustomEvent("ls-erreur-ecriture", {
      detail: { libelle, code: err?.code, message: err?.message },
    }));
  });
  const statut = await Promise.race([
    promesse.then(() => "envoye"),
    new Promise((res) => setTimeout(() => res("en_attente"), DELAI_CONFIRMATION_MS)),
  ]);
  repondu = true;
  return statut;
}

// =============================================================
// NOMS DU PERSONNEL — anciennes écritures → nom actuel (liste MAINTENANCIERS_GROUPES d'App.jsx)
// Appliqué à la lecture : statistiques, filtres et exports regroupent la même
// personne ; une entrée réenregistrée prend le nom actuel. Rien n'est réécrit en base.
// =============================================================
export const NOMS_ANCIENS = {
  "Ouattara Ibrahima": "OUATTARA IBRAHIMA",
  "Camara Mamadou": "CAMARA MAMADOU (Assistant superviseur à Kasséré)",
  "Koita sidi": "KOITA SIDI",
  "Koita Sidi": "KOITA SIDI",
  "Coulibaly ( mecanicien LS )": "COULIBALY KATCHEGNININ DRISSA (Mécanicien)",
  "Boris (Resp. Maintenance)": "ANOMAN ASSEMIEN BORIS DIDIER (Responsable Maintenance et Parc)",
  "Anicet (Pneumaticien)": "KOSSOU ANICET (Pneumaticien)",
  "Namory": "TRAORE NAMORY (Coursier maintenancier)",
  "Mickael Yao (Électromécanicien)": "YAO KOUAME MICKAEL (Électro-mécanicien)",
  "Daouda LS (Mécanicien)": "DIANDA DAOUDA (Mécanicien)",
  "Losseni (Mécanicien LS)": "BAMBA LOSSENI (Mécanicien)",
  "Yaya Coulibaly (Pneumaticien/Vulc.)": "COULIBALY YAYA (Aide-pneumaticien CML)",
  "Nana Adama (Pneumaticien)": "NANAN ADAMA (Pneumaticien CML)",
  "SOULAMA LÉONIE (Directrice Générale)": "SOULAMA LEONIE",
};

/** Nom actuel d'une personne : ancienne écriture remplacée, rôle entre parenthèses retiré
 *  (« BAMBA LOSSENI (Mécanicien) » → « BAMBA LOSSENI », comme dans les comptes) */
export const nomActuel = (n) => {
  if (!n || typeof n !== "string") return n;
  return ((NOMS_ANCIENS[n] || n).split(" (")[0]).trim();
};

const CHAMPS_PERSONNE = [
  "maintenancier", "closed_by", "controlledBy", "validatedBy", "paye_par",
  "achat_valide_par", "justificatif_ajoute_par", "updatedBy",
];

/** Noms actuels à la lecture : personnes et sites (anciennes écritures ramenées, rien n'est réécrit) */
function normaliserNoms(data) {
  const out = { ...data };
  ["site", "stock_site"].forEach((k) => { if (typeof out[k] === "string") out[k] = siteActuel(out[k]); });
  CHAMPS_PERSONNE.forEach((k) => { if (typeof out[k] === "string") out[k] = nomActuel(out[k]); });
  if (Array.isArray(out.ot_intervenants)) out.ot_intervenants = out.ot_intervenants.map(nomActuel);
  if (Array.isArray(out.ot_depenses)) out.ot_depenses = out.ot_depenses.map((d) => ({ ...d, par: nomActuel(d.par) }));
  return out;
}

/** Génère un ID compact unique */
export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).substr(2, 6);

/**
 * Normalise un champ `ts` quelle que soit sa forme réelle en base :
 * - vrai Timestamp Firestore (a .toDate()) → ISO string
 * - déjà une chaîne ISO → inchangée
 * - objet mal formé genre {seconds, nanoseconds} (ex: saisi à la main
 *   dans la console Firebase) → reconstruit une date à partir de `seconds`
 * - toute autre valeur invalide → null (au lieu de faire planter l'app)
 */
function normalizeTs(ts) {
  if (!ts) return null;
  if (typeof ts === "string") return ts;
  if (typeof ts.toDate === "function") return ts.toDate().toISOString();
  if (typeof ts.seconds === "number") {
    return new Date(ts.seconds * 1000).toISOString();
  }
  console.warn("Champ ts inattendu, ignoré :", ts);
  return null;
}

/** S'abonne en temps réel à toutes les entrées (récent → ancien) */
export function subscribeEntries(callback) {
  const q = query(collection(db, ENTRIES), orderBy("ts", "desc"));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const items = [];
      snap.forEach((d) => {
        const data = normaliserNoms(d.data());
        items.push({
          id: d.id, ...data, ts: normalizeTs(data.ts),
          _enAttente: d.metadata.hasPendingWrites, // saisie pas encore arrivée sur le serveur
        });
      });
      // Tri côté client : les anciens ts sont stockés en {seconds, nanoseconds}
      // (non triables correctement par Firestore), les nouveaux en vrais Timestamp.
      items.sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")));
      callback(items);
    },
    (err) => {
      console.error("Erreur subscribe:", err);
      callback([]);
    }
  );
}

/** Enlève récursivement toutes les valeurs undefined (Firestore les refuse).
 *  Ne descend que dans les tableaux et objets simples : un Timestamp ou un
 *  serverTimestamp() doit être transmis tel quel, sinon il est enregistré
 *  comme une simple map ({seconds, nanoseconds} / {_methodName}). */
function cleanUndefined(obj) {
  if (obj === null || typeof obj !== "object") return obj;
  if (!Array.isArray(obj) && Object.getPrototypeOf(obj) !== Object.prototype) return obj;
  if (Array.isArray(obj)) {
    return obj
      .filter((v) => v !== undefined)
      .map((v) => cleanUndefined(v));
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue; // on ignore les champs undefined
    out[k] = cleanUndefined(v);
  }
  return out;
}

/** Enregistre (création ou modification).
 *  Renvoie "envoye" ou "en_attente" (pas de réseau : envoi automatique plus tard). */
export async function saveEntry(entry) {
  const id = entry.id || newId();
  let data = { ...entry };
  // Convert ISO string to Firestore Timestamp
  if (typeof data.ts === "string") {
    data.ts = Timestamp.fromDate(new Date(data.ts));
  } else if (!data.ts) {
    data.ts = serverTimestamp();
  }
  delete data.id;
  delete data._enAttente;
  // ⚠️ CRITIQUE : Firestore rejette toute écriture contenant `undefined`.
  // On nettoie l'objet avant l'envoi pour éviter que le save reste bloqué.
  data = cleanUndefined(data);
  return ecrire(setDoc(doc(db, ENTRIES, id), data), "enregistrement");
}

/** Supprime une entrée et sa photo (le cas échéant) */
export async function deleteEntry(id, photoURL) {
  await ecrire(deleteDoc(doc(db, ENTRIES, id)), "suppression");
  if (photoURL && photoURL.startsWith("https://firebasestorage")) {
    try {
      const photoRef = ref(storage, photoURL);
      await deleteObject(photoRef);
    } catch (e) {
      console.warn("Impossible de supprimer la photo:", e);
    }
  }
}

/** Upload d'une photo et retourne son URL publique */
export async function uploadPhoto(file, entryId) {
  if (!file) return null;
  const ext = (file.name && file.name.split(".").pop()) || "jpg";
  const path = `photos/${entryId}/${Date.now()}.${ext}`;
  const photoRef = ref(storage, path);
  await uploadBytes(photoRef, file);
  return await getDownloadURL(photoRef);
}

// =============================================================
// PHOTOS HORS-LIGNE — file d'attente locale (IndexedDB)
// Les photos prises sans réseau sont stockées dans le téléphone,
// puis envoyées automatiquement au retour de la connexion.
// =============================================================
const IDB_NAME = "ls-maintenance-photos";
const IDB_STORE = "pending";

function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(IDB_STORE)) d.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Stocke une photo en attente. coll = "entries" ou "stock" */
export async function queuePhoto(coll, id, blob) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(blob, `${coll}:${id}`);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbAllKeys() {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const r = tx.objectStore(IDB_STORE).getAllKeys();
    r.onsuccess = () => resolve(r.result || []);
    r.onerror = () => reject(r.error);
  });
}

async function idbGet(key) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const r = tx.objectStore(IDB_STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function idbDel(key) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Nombre de photos en attente d'envoi */
export async function countPendingPhotos() {
  try { return (await idbAllKeys()).length; } catch { return 0; }
}

/** Envoie toutes les photos en attente (à appeler au retour du réseau) */
export async function flushPendingPhotos(onProgress) {
  let keys = [];
  try { keys = await idbAllKeys(); } catch { return 0; }
  let sent = 0;
  for (const key of keys) {
    const [coll, id] = String(key).split(":");
    try {
      const blob = await idbGet(key);
      if (!blob) { await idbDel(key); continue; }
      const url = await uploadPhoto(blob, id);
      await setDoc(doc(db, coll, id), { photoURL: url, photoPending: false }, { merge: true });
      await idbDel(key);
      sent++;
      if (onProgress) onProgress(sent, keys.length);
    } catch (e) {
      // Pas de réseau ou erreur : on garde la photo pour réessayer plus tard
      console.warn("Photo en attente non envoyée:", key, e);
    }
  }
  return sent;
}

// =============================================================
// STOCK — réception / inventaire des pièces & matériels par site
// =============================================================

/** S'abonne en temps réel à tout le stock (tous sites) */
export function subscribeStock(callback) {
  return onSnapshot(
    collection(db, STOCK),
    (snap) => {
      const items = [];
      snap.forEach((d) => {
        const data = normaliserNoms(d.data());
        items.push({
          id: d.id,
          ...data,
          receivedAt: normalizeTs(data.receivedAt),
          createdAt: normalizeTs(data.createdAt),
        });
      });
      callback(items);
    },
    (err) => {
      console.error("Erreur subscribe stock:", err);
      callback([]);
    }
  );
}

/** Crée un nouvel article de stock (réception détaillée) */
export async function createStockItem(data) {
  const id = data.id || newId();
  let payload = { ...data };
  if (typeof payload.receivedAt === "string" && payload.receivedAt) {
    payload.receivedAt = Timestamp.fromDate(new Date(payload.receivedAt));
  }
  payload.createdAt = serverTimestamp();
  delete payload.id;
  payload = cleanUndefined(payload);
  await ecrire(setDoc(doc(db, STOCK, id), payload), "article de stock");
  return id;
}

/** Met à jour des champs d'un article de stock */
export async function updateStockItem(id, patch) {
  await ecrire(setDoc(doc(db, STOCK, id), cleanUndefined(patch), { merge: true }), "article de stock");
}

/** Ajuste la quantité (+/-) d'un article. `increment` est appliqué côté serveur :
 *  il fonctionne hors-ligne et reste juste si deux téléphones modifient en même temps
 *  (contrairement à une transaction, impossible sans réseau). */
export async function adjustStockQuantityById(id, delta, who) {
  try {
    await ecrire(updateDoc(doc(db, STOCK, id), {
      quantity: increment(Number(delta) || 0),
      updatedAt: serverTimestamp(),
      updatedBy: who || null,
    }), "quantité de stock");
  } catch (e) {
    console.warn("Ajustement stock échoué:", e);
  }
}

/** Supprime un article du stock (et sa photo si présente) */
export async function deleteStockItem(id, photoURL) {
  await ecrire(deleteDoc(doc(db, STOCK, id)), "suppression d'article");
  if (photoURL && photoURL.startsWith("https://firebasestorage")) {
    try {
      await deleteObject(ref(storage, photoURL));
    } catch (e) {
      console.warn("Impossible de supprimer la photo stock:", e);
    }
  }
}

// =============================================================
// NOTIFICATIONS PUSH — un document par téléphone abonné
// push_tokens/{token} : { token, nom, sujets: ["pannes", "validations"], ... }
// Lu uniquement par les Cloud Functions (functions/index.js).
// =============================================================
export async function savePushToken(token, data) {
  return ecrire(setDoc(doc(db, "push_tokens", token), cleanUndefined({
    ...data, token, majLe: serverTimestamp(),
  })), "activation des notifications");
}

/** Abonne un téléphone sans effacer ses autres sujets ; `uid` sert aux notifications de la Caisse */
export async function abonnerPushToken(token, { uid, nom, sujets, appareil }) {
  return ecrire(setDoc(doc(db, "push_tokens", token), {
    token, uid: uid || null, nom: nom || "", sujets: arrayUnion(...sujets), appareil: appareil || "", majLe: serverTimestamp(),
  }, { merge: true }), "activation des notifications");
}

export async function deletePushToken(token) {
  return ecrire(deleteDoc(doc(db, "push_tokens", token)), "désactivation des notifications");
}

// =============================================================
// PNEUS — suivi par position (module LS PneuSuivi)
// pneus/{serial}        : un document par pneu (emplacement, position, état…)
// journal_pneus/{id}    : une ligne par opération, en ajout seul
// =============================================================
const PNEUS = "pneus";
const JOURNAL_PNEUS = "journal_pneus";

/** Id de document Firestore d'un pneu : même clé que la Caisse (registre unique, voir
 *  functions/shared/caisse/pneus.js) — caractères hors A-Z0-9_.~:@+- remplacés par « - » */
export const pneuDocId = (serial) => cleSerie(serial);

/** S'abonne à tous les pneus : callback({ [serial]: pneu }) */
export function subscribePneus(callback) {
  return onSnapshot(
    collection(db, PNEUS),
    (snap) => {
      const items = {};
      snap.forEach((d) => {
        const t = d.data();
        if (t.serial) items[t.serial] = t;
      });
      callback(items);
    },
    (err) => {
      console.error("Erreur subscribe pneus:", err);
      callback({});
    }
  );
}

/** S'abonne au journal des pneus (récent → ancien) */
export function subscribeJournalPneus(callback) {
  return onSnapshot(
    collection(db, JOURNAL_PNEUS),
    (snap) => {
      const items = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data(), createdAt: undefined }));
      items.sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")));
      callback(items);
    },
    (err) => {
      console.error("Erreur subscribe journal pneus:", err);
      callback([]);
    }
  );
}

/** Applique une opération pneus en une seule écriture atomique :
 *  pneus à créer / mettre à jour, pneus à supprimer (renommage), lignes de journal. */
export async function commitPneus({ set = [], remove = [], journal = [] }) {
  const batch = writeBatch(db);
  for (const t of set) {
    batch.set(doc(db, PNEUS, pneuDocId(t.serial)), { ...cleanUndefined(t), updatedAt: serverTimestamp() });
  }
  for (const serial of remove) batch.delete(doc(db, PNEUS, pneuDocId(serial)));
  for (const l of journal) {
    batch.set(doc(db, JOURNAL_PNEUS, newId()), { ...cleanUndefined(l), createdAt: serverTimestamp() });
  }
  return ecrire(batch.commit(), "opération pneu");
}
