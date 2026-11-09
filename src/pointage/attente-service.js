// =============================================================
// Pointage hors connexion : file des déclarations gardées sur le téléphone (IndexedDB), photo comprise.
// Logique : functions/shared/pointage/attente.js. La file est propre à chaque compte (téléphone partagé).
// Elle porte aussi la remise des rations (réception, émargement : `remise`), envoyée comme le pointage assisté, code personnel saisi.
// =============================================================
import { horloge } from "../../functions/shared/pointage/index.js";
import { erreurReseau, viderFile } from "../../functions/shared/pointage/attente.js";
import { envoyerPhotoPointage, commandePointage } from "./pointage-service";

const BASE = "ls-pointage-attente";
const MAGASIN = "entrees";
const DELAI_DIRECT_MS = 30000;
const DELAI_FILE_MS = 90000;

function ouvrir() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN, { keyPath: "id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function action(mode, faire) {
  const d = await ouvrir();
  try {
    return await new Promise((resolve, reject) => {
      const tx = d.transaction(MAGASIN, mode);
      const r = faire(tx.objectStore(MAGASIN));
      tx.oncomplete = () => resolve(r?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { d.close(); }
}

const abonnes = new Set();
const lister = async (uid) => ((await action("readonly", (m) => m.getAll())) || []).filter((e) => e.uid === uid).sort((a, b) => a.at - b.at);
const prevenir = () => abonnes.forEach((f) => f());
const retirer = async (id) => { await action("readwrite", (m) => m.delete(id)); prevenir(); };

/** Déclarations en attente de ce compte, sans les photos */
export function suivreAttente(uid, callback) {
  const lire = () => lister(uid).then((l) => callback(l.map(({ photo, ...e }) => e))).catch(() => callback([]));
  abonnes.add(lire);
  lire();
  return () => abonnes.delete(lire);
}

function avecDelai(promesse, ms) {
  let minuterie;
  const delai = new Promise((_, reject) => { minuterie = setTimeout(() => reject(Object.assign(new Error("Réseau trop lent."), { code: "deadline-exceeded" })), ms); });
  return Promise.race([promesse, delai]).finally(() => clearTimeout(minuterie));
}

async function envoyerEntree(e, depuisFile) {
  const photo = e.photo ? await envoyerPhotoPointage(e.photo) : null;
  return commandePointage(e.type, { ...e.data, photo, ...(depuisFile ? { depuisFile: true } : {}) });
}

/**
 * Pointage de la personne elle-même : envoyé tout de suite si le réseau répond, sinon gardé sur le téléphone.
 * Un refus du serveur remonte à l'écran. Renvoie { enAttente }.
 */
/** Identifiant de pointage : crypto.randomUUID n'existe pas sur les navigateurs anciens (Landry, 09/11/2026) */
function identifiantUnique() {
  try { if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID(); } catch { /* contexte non sécurisé */ }
  const o = new Uint8Array(16);
  try { crypto.getRandomValues(o); } catch { for (let i = 0; i < 16; i++) o[i] = Math.floor(Math.random() * 256); }
  o[6] = (o[6] & 0x0f) | 0x40; o[8] = (o[8] & 0x3f) | 0x80;
  const h = [...o].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function pointer({ uid, type, data, photo, assiste = false, nomPersonne = "", remise = false, par = null }) {
  const id = identifiantUnique();
  const at = Date.now();
  const entree = { id, uid, type, at, date: horloge(at).date, photo: photo || null, assiste, nomPersonne, remise, par, data: { ...data, horsLigneId: id, heureAppareil: at } };
  if (navigator.onLine) {
    try { await avecDelai(envoyerEntree(entree, false), DELAI_DIRECT_MS); return { enAttente: false }; }
    catch (e) { if (!erreurReseau(e)) throw e; }
  }
  await action("readwrite", (m) => m.put(entree));
  prevenir();
  return { enAttente: true };
}

let enCours = null;
/**
 * Envoie la file de ce compte : au démarrage, au retour du réseau et à intervalle régulier. Les pointages assistés
 * attendent que le responsable les envoie depuis l'Équipe du jour, code personnel saisi (`assistes`).
 */
export function synchroniserPointage(uid, { assistes = false } = {}) {
  if (!uid || !navigator.onLine || typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!enCours) {
    enCours = viderFile({ lister: async () => (await lister(uid)).filter((e) => assistes || !e.assiste), retirer, envoyer: (e) => avecDelai(envoyerEntree(e, true), DELAI_FILE_MS) })
      .catch(() => null).finally(() => { enCours = null; });
  }
  return enCours;
}
