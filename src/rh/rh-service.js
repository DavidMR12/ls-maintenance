// =============================================================
// Module RH — accès aux données depuis l'application.
// Lecture : abonnements Firestore. Écriture : jamais directe, toujours par une commande serveur
// (appeler → traiterCommande → functions/rh.js).
// =============================================================
import { collection, doc, getDoc, onSnapshot } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfigRH } from "../../functions/shared/rh/index.js";
import { compresserImage } from "../caisse/caisse-service";

export function suivreConfigRH(callback) {
  return onSnapshot(doc(db, "rh_config", "config"),
    (snap) => callback(fusionnerConfigRH(snap.exists() ? snap.data() : null)),
    (err) => { console.error("Configuration RH :", err); callback(fusionnerConfigRH(null)); });
}

const versListe = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

export function suivreAbsences(callback) {
  return onSnapshot(collection(db, "rh_absences"), (snap) => callback(versListe(snap)),
    (err) => { console.error("Absences :", err); callback([]); });
}

export function suivreConges(callback) {
  return onSnapshot(collection(db, "rh_conges"), (snap) => callback(versListe(snap)),
    (err) => { console.error("Congés :", err); callback([]); });
}

/** Fichier joint (image réduite, ou PDF tel quel) dans un dossier du module RH */
async function envoyer(file, dossier) {
  const pdf = file.type === "application/pdf";
  if (pdf && file.size > 10 * 1024 * 1024) throw new Error("PDF trop lourd (10 Mo au plus).");
  const blob = pdf ? file : await compresserImage(file);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `photos/rh/${dossier}/${id}.${pdf ? "pdf" : "jpg"}`;
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
  return { r, path, nom: file.name || "Pièce jointe", pdf };
}

/** Justificatif d'une absence, note d'accord d'un congé exceptionnel */
export async function envoyerPieceRH(file) {
  const { r, path, nom, pdf } = await envoyer(file, "pieces");
  return { path, url: await getDownloadURL(r), nom, pdf };
}

/** Certificat médical : déposé sans lien de lecture (seules la RAF et la Direction peuvent l'ouvrir) */
export async function envoyerCertificatRH(file) {
  const { path, nom, pdf } = await envoyer(file, "certificats");
  return { path, nom, pdf };
}

/** Lien du certificat d'un congé maladie (RAF, Direction) */
export async function lienCertificat(congeId) {
  const snap = await getDoc(doc(db, "rh_certificats", congeId));
  if (!snap.exists()) throw new Error("Certificat introuvable.");
  return { url: await getDownloadURL(ref(storage, snap.data().path)), pdf: !!snap.data().pdf };
}

export const commandeRH = (type, data) => appeler(type, data);
