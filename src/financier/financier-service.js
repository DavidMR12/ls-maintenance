// =============================================================
// Module Financier — accès aux données depuis l'application.
// Lecture : abonnements Firestore. Écriture : jamais directe, toujours par une commande serveur
// (appeler → traiterCommande → functions/financier.js).
// =============================================================
import { collection, doc, onSnapshot } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfigFin } from "../../functions/shared/financier/index.js";
import { compresserImage } from "../caisse/caisse-service";

export function suivreConfigFin(callback) {
  return onSnapshot(doc(db, "fin_config", "config"), (snap) => callback(fusionnerConfigFin(snap.exists() ? snap.data() : null)),
    (err) => { console.error("Configuration Financier :", err); callback(fusionnerConfigFin(null)); });
}
export function suivreOperationsFin(callback) {
  return onSnapshot(collection(db, "fin_operations"), (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Opérations Financier :", err); callback([]); });
}

/** Scan d'un chèque, décharge, quittance : image réduite ou PDF tel quel (10 Mo au plus) */
export async function envoyerPieceFin(file) {
  const pdf = file.type === "application/pdf";
  if (!pdf && !/^image\//.test(file.type)) throw new Error("Formats acceptés : PDF, JPG, PNG.");
  if (pdf && file.size > 10 * 1024 * 1024) throw new Error("PDF trop lourd (10 Mo au plus).");
  const blob = pdf ? file : await compresserImage(file);
  const path = `fin/pieces/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${pdf ? "pdf" : "jpg"}`;
  await uploadBytes(ref(storage, path), blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
  return { path, nom: file.name || "Pièce", pdf };
}
/** Lien de lecture d'une pièce (demandé à l'ouverture, jamais enregistré) */
export const lienPieceFin = (path) => getDownloadURL(ref(storage, path));

export function suivreRelevesFin(callback) {
  return onSnapshot(collection(db, "fin_releves"), (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Relevés :", err); callback([]); });
}

export const commandeFin = (type, data) => appeler(type, data);
