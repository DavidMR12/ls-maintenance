// =============================================================
// Module RH — accès aux données depuis l'application.
// Lecture : abonnements Firestore. Écriture : jamais directe, toujours par une commande serveur
// (appeler → traiterCommande → functions/rh.js).
// =============================================================
import { collection, doc, getDoc, onSnapshot, query, where, orderBy, limit } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfigRH } from "../../functions/shared/rh/index.js";
import { fusionnerReferentiel } from "../../functions/shared/rh/dossiers.js";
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

// ---------------------------------------------------------------- Dossiers salariés (RH V2, lot RH1)
const suivreListe = (q, nom, callback) => onSnapshot(q, (snap) => callback(versListe(snap)), (err) => { console.error(`${nom} :`, err); callback([]); });
export const suivreSalaries = (callback) => suivreListe(collection(db, "rh_salaries"), "Salariés", callback);
export const suivreDocumentsRH = (callback) => suivreListe(collection(db, "rh_documents"), "Pièces RH", callback);
export const suivreAlertesRH = (callback) => suivreListe(query(collection(db, "rh_alertes"), orderBy("at", "desc"), limit(200)), "Alertes RH", callback);
export const suivreAuditSalarie = (matricule, callback) =>
  suivreListe(query(collection(db, "rh_audit"), where("matricule", "==", matricule), limit(200)), "Journal RH", (l) => callback(l.sort((a, b) => b.at - a.at)));
export function suivreReferentielRH(callback) {
  return onSnapshot(doc(db, "rh_config", "referentiel"), (snap) => callback(fusionnerReferentiel(snap.exists() ? snap.data() : null)),
    (err) => { console.error("Référentiel RH :", err); callback(fusionnerReferentiel(null)); });
}
/** Le salarié connecté : sa fiche et ses pièces non confidentielles */
export const suivreMaFiche = (uid, callback) =>
  suivreListe(query(collection(db, "rh_salaries"), where("uid", "==", uid), limit(1)), "Ma fiche RH", (l) => callback(l[0] || false));
export const suivreMesPieces = (uid, callback) =>
  suivreListe(query(collection(db, "rh_documents"), where("uid", "==", uid), where("confidentiel", "==", false)), "Mes pièces", callback);

/** Fichier d'une pièce du dossier : déposé sans lien de lecture (ouverture par lien signé du serveur) */
export async function envoyerFichierDossier(file, matricule) {
  const pdf = file.type === "application/pdf";
  if (!pdf && !/^image\//.test(file.type)) throw new Error("Formats acceptés : PDF, JPG, PNG.");
  if (pdf && file.size > 10 * 1024 * 1024) throw new Error("PDF trop lourd (10 Mo au plus).");
  const blob = pdf ? file : await compresserImage(file);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `rh/dossiers/${matricule}/${id}.${pdf ? "pdf" : "jpg"}`;
  await uploadBytes(ref(storage, path), blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
  return { path, nom: file.name || "Document", pdf };
}
/** Ouvre une pièce : lien valable 5 minutes, ouverture tracée dans le journal */
export async function ouvrirPieceDossier(id) {
  const fenetre = window.open("", "_blank");
  try {
    const r = await appeler("ouvrirPieceRH", { id });
    if (fenetre) fenetre.location.href = r.url; else window.location.href = r.url;
  } catch (e) { fenetre?.close(); throw e; }
}

export const commandeRH = (type, data) => appeler(type, data);

// ---------------------------------------------------------------- Signalements et courriers (formation du 19/10/2026, point 18)
/** Tout (gestionnaires RH, module déverrouillé) */
export const suivreSignalementsRH = (callback) => suivreListe(query(collection(db, "rh_signalements"), orderBy("at", "desc"), limit(300)), "Signalements RH", callback);
export const suivreSanctionsRH = (callback) => suivreListe(query(collection(db, "rh_sanctions"), orderBy("at", "desc"), limit(500)), "Sanctions RH", callback);
export const suivreCourriersRH = (callback) => suivreListe(query(collection(db, "rh_courriers"), orderBy("at", "desc"), limit(500)), "Courriers RH", callback);
/** Ce que la personne a émis (Opérations, Maintenance) */
export const suivreMesSignalements = (uid, callback) => suivreListe(query(collection(db, "rh_signalements"), where("par.uid", "==", uid)), "Mes signalements", callback);
export const suivreMesCourriers = (uid, callback) => suivreListe(query(collection(db, "rh_courriers"), where("par.uid", "==", uid)), "Mes demandes d'explication", callback);
