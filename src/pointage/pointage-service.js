// =============================================================
// Pointage — accès aux données depuis l'application.
// Lecture : abonnements Firestore (configuration, équipes, journées). Écriture : jamais directe,
// toujours par une commande serveur (appeler → traiterCommande → functions/pointage.js).
// =============================================================
import { collection, doc, getDoc, onSnapshot, query, where, orderBy, limit } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfigPointage } from "../../functions/shared/pointage/index.js";
import { clePersonneOps } from "../../functions/shared/operations/index.js";

/** Fiche du compte connecté : son poste donne son métier pour les rapports d'activité */
export const suivreMonCompte = (uid, callback) => onSnapshot(doc(db, "utilisateurs", uid), (s) => callback(s.data() || null), () => callback(null));

/** Affectation Opérations de la personne (site proposé au pointage du matin) ; null si aucune ou illisible */
export async function lireAffectationOps(nom) {
  try {
    const s = await getDoc(doc(db, "ops_affectations", clePersonneOps(nom)));
    return s.exists() ? s.data() : null;
  } catch { return null; }
}

export function suivreConfigPointage(callback) {
  return onSnapshot(doc(db, "pointage_config", "config"),
    (snap) => callback(fusionnerConfigPointage(snap.exists() ? snap.data() : null)),
    (err) => { console.error("Configuration pointage :", err); callback(fusionnerConfigPointage(null)); });
}

/** Équipes de tous les sites (superviseurs et membres) */
export function suivreEquipes(callback) {
  return onSnapshot(collection(db, "pointage_equipes"),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Équipes pointage :", err); callback([]); });
}

const versListe = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** Mes journées (les plus récentes d'abord) */
export function suivreMesJours(uid, callback) {
  return onSnapshot(query(collection(db, "pointage_jours"), where("uid", "==", uid), orderBy("date", "desc"), limit(31)),
    (snap) => callback(versListe(snap)), (err) => { console.error("Mes journées :", err); callback([]); });
}

/** Journées d'une date : celles de mes équipes (responsable), ou toutes (Direction) */
export function suivreJoursDuJour(date, uidResponsable, callback) {
  const tout = query(collection(db, "pointage_jours"), where("date", "==", date));
  if (!uidResponsable) return onSnapshot(tout, (snap) => callback(versListe(snap)), (err) => { console.error("Journées du jour :", err); callback([]); });
  // Responsable : toutes les journées si les règles le permettent (coordinateur des Opérations, 05/11/2026 : y compris
  // les journées créées avant sa désignation), sinon celles qui le nomment parmi les responsables
  let arret = () => {};
  const repli = () => { arret = onSnapshot(query(collection(db, "pointage_jours"), where("superviseurUids", "array-contains", uidResponsable), where("date", "==", date)),
    (snap) => callback(versListe(snap)), (err) => { console.error("Journées du jour :", err); callback([]); }); };
  arret = onSnapshot(tout, (snap) => callback(versListe(snap)), () => repli());
  return () => arret();
}

/**
 * Pointage → Opérations (04/11/2026) : journées nominatives du jour, toutes si le compte les lit toutes,
 * sinon celles de ses équipes ; `null` si le compte n'y a pas accès (les chiffres restent dans pointage_synthese)
 */
export function suivrePresentsDuJour(date, uid, callback) {
  let arret = () => {};
  const repli = () => { arret = onSnapshot(query(collection(db, "pointage_jours"), where("superviseurUids", "array-contains", uid), where("date", "==", date)),
    (snap) => callback(versListe(snap)), () => callback(null)); };
  arret = onSnapshot(query(collection(db, "pointage_jours"), where("date", "==", date)), (snap) => callback(versListe(snap)), () => repli());
  return () => arret();
}

/** Envoie la photo de pointage (déjà réduite) ; renvoie la référence à joindre */
export async function envoyerPhotoPointage(blob) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `photos/pointage/${id}.jpg`;
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return { id, path, url: await getDownloadURL(r), at: Date.now() };
}

/** Position ponctuelle (facultative) : null si refusée, indisponible ou trop lente */
export function positionPonctuelle(delai = 10000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }),
      () => resolve(null), { enableHighAccuracy: true, timeout: delai, maximumAge: 60000 });
  });
}

export const commandePointage = (type, data) => appeler(type, data);

/** Alertes J20 / J22 ouvertes : toutes (Direction, responsables nommés), ou celles du responsable */
export function suivreAlertesJours(uidResponsable, callback) {
  const base = collection(db, "pointage_alertes");
  const q = uidResponsable ? query(base, where("superviseurUids", "array-contains", uidResponsable), where("statut", "==", "active")) : query(base, where("statut", "==", "active"));
  return onSnapshot(q, (snap) => callback(versListe(snap)), () => callback([]));
}
