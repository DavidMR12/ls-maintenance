// =============================================================
// Caisse — accès aux données depuis l'application.
// Lecture : abonnements Firestore (demandes du mois + toutes les demandes en attente,
// configuration). Écriture : jamais directe, toujours par une commande serveur
// (appeler → traiterCommande → functions/caisse.js).
// =============================================================
import { collection, doc, getDoc, getDocs, onSnapshot, query, where, orderBy, limit } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage, auth } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfig, listeSites, COMPTES, ORDRE_COMPTES, sansEntrainement } from "../../functions/shared/caisse/index.js";
import { siteActuel } from "../../functions/shared/sites.js";

export function suivreConfigCaisse(callback) {
  return onSnapshot(
    doc(db, "caisse_config", "config"),
    (snap) => callback(fusionnerConfig(snap.exists() ? snap.data() : null)),
    (err) => {
      console.error("Configuration caisse :", err);
      callback(fusionnerConfig(null));
    }
  );
}

/** Solde de la caisse (RAF, DG, support) : null tant qu'aucun solde n'a été défini */
export function suivreSolde(callback) {
  return onSnapshot(doc(db, "caisse_solde", "actuel"),
    (snap) => callback(snap.exists() ? snap.data() : null),
    (err) => { console.error("Solde :", err); callback(null); });
}

/** Soldes des comptes { wave, especes, banque } : undefined tant que non lu, null si jamais défini */
export function suivreSoldes(callback) {
  const soldes = {};
  const desabonner = ORDRE_COMPTES.map((c) => onSnapshot(doc(db, "caisse_solde", COMPTES[c].doc),
    (snap) => { soldes[c] = snap.exists() ? snap.data() : null; callback({ ...soldes }); },
    (err) => { console.error(`Solde ${c} :`, err); soldes[c] = null; callback({ ...soldes }); }));
  return () => desabonner.forEach((f) => f());
}

/** Opérations journalières : mouvements d'une période ({ de, a } en ms) ; `types` pour le valideur N1 */
export function suivreOperations({ de, a }, types, callback) {
  const filtres = [where("at", ">=", de), where("at", "<=", a), orderBy("at", "desc")];
  const q = types ? query(collection(db, "caisse_mouvements"), where("demande.type", "in", types), ...filtres)
    : query(collection(db, "caisse_mouvements"), ...filtres);
  return onSnapshot(q, (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Opérations :", err); callback([]); });
}

/**
 * Filtre de dates de la liste (création ou paiement) : demandes de la plage, tous mois confondus.
 * `types` pour le valideur N1 (index composés type + date).
 */
export function suivreDemandesParPlage({ de, a }, champ, types, callback, onErreur) {
  const f = champ === "paiement" ? "paiement.at" : "createdAt";
  const plage = [where(f, ">=", de), where(f, "<=", a)];
  const q = types ? query(collection(db, "demandes"), where("type", "in", types), ...plage) : query(collection(db, "demandes"), ...plage);
  return onSnapshot(q, (snap) => callback(versListe(snap)), (err) => { console.error("Demandes de la période :", err); onErreur?.(err); callback([]); });
}

/** Une demande lue une seule fois (null si absente ou non visible) */
export async function lireDemandeUneFois(id) {
  try { const s = await getDoc(doc(db, "demandes", id)); return s.exists() ? lireDemande(s) : null; } catch { return null; }
}

/** Derniers mouvements de la caisse (approvisionnements, paiements, recomptages) */
export function suivreMouvements(callback) {
  return onSnapshot(query(collection(db, "caisse_mouvements"), orderBy("at", "desc"), limit(200)),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Mouvements :", err); callback([]); });
}

/** Registre des pneus (partagé avec la Maintenance) : liste de pneus */
export function suivrePneus(callback) {
  return onSnapshot(collection(db, "pneus"),
    (snap) => callback(snap.docs.map((d) => ({ cle: d.id, ...d.data() })).filter((p) => p.serial)),
    (err) => { console.error("Pneus :", err); callback([]); });
}

/** Historique d'un pneu (journal partagé), du plus récent au plus ancien */
export function suivreJournalPneu(serial, callback) {
  return onSnapshot(query(collection(db, "journal_pneus"), where("seriePose", "==", serial)),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")))),
    (err) => { console.error("Journal pneu :", err); callback([]); });
}

/** Toutes les demandes, lues une fois (historique des pièces, fournisseurs) : DG, RAF, CAISSE, TECH, OPS */
export async function lireToutesLesDemandes() {
  const snap = await getDocs(collection(db, "demandes"));
  return sansEntrainement(snap.docs.map(lireDemande), auth.currentUser?.uid);
}

/** Liste du personnel (bénéficiaires) : null tant qu'elle n'a pas été chargée */
export function suivrePersonnel(callback) {
  return onSnapshot(doc(db, "caisse_config", "personnel"),
    (snap) => callback(snap.exists() ? snap.data() : null),
    (err) => { console.error("Personnel :", err); callback(null); });
}

/** Demande lue : site ramené au nom actuel (liste commune des sites) */
const lireDemande = (d) => {
  const x = { id: d.id, ...d.data() };
  x.sites = listeSites(x).map(siteActuel);
  x.site = x.sites.join(", ");
  return x;
};
// Sites d'entraînement (v376) : une demande d'entraînement n'apparaît que chez son demandeur (listes, totaux, dépenses, exports)
const versListe = (snap) => sansEntrainement(snap.docs.map(lireDemande), auth.currentUser?.uid);

/** Demandes d'un mois (AAAA-MM) */
export function suivreDemandesDuMois(mois, callback, onErreur) {
  return onSnapshot(query(collection(db, "demandes"), where("mois", "==", mois)),
    (snap) => callback(versListe(snap)), (err) => { console.error("Demandes du mois :", err); onErreur?.(err); });
}

/** Demandes en attente de validation, tous mois confondus */
export function suivreDemandesEnAttente(callback, onErreur) {
  return onSnapshot(query(collection(db, "demandes"), where("statut", "==", "attente")),
    (snap) => callback(versListe(snap)), (err) => { console.error("Demandes en attente :", err); onErreur?.(err); });
}

/** Validées à payer et payées sans justificatif complet, tous mois confondus (champ `etat`, v52) */
export function suivreDemandesATraiter(callback, onErreur) {
  return onSnapshot(query(collection(db, "demandes"), where("etat", "in", ["a_payer", "paiement_partiel", "paye_attente"])),
    (snap) => callback(versListe(snap)), (err) => { console.error("Demandes à payer / à justifier :", err); onErreur?.(err); });
}

/** Marqueurs des mises à jour de données déjà faites (caisse_config/migrations) : null tant que non lu */
export function suivreMigrations(callback) {
  return onSnapshot(doc(db, "caisse_config", "migrations"),
    (snap) => callback(snap.exists() ? snap.data() : {}),
    (err) => { console.error("Migrations :", err); });
}

/** Demandeur, coursier, valideur N1 : ses propres demandes, tous mois confondus (règles Firestore, point 9) */
export function suivreMesDemandes(uid, callback, onErreur) {
  return onSnapshot(query(collection(db, "demandes"), where("demandeur.uid", "==", uid)),
    (snap) => callback(versListe(snap)), (err) => { console.error("Mes demandes :", err); onErreur?.(err); });
}

/** Valideur N1 : demandes de certains types (transport, ration) du mois */
export function suivreDemandesTypesDuMois(types, mois, callback, onErreur) {
  return onSnapshot(query(collection(db, "demandes"), where("type", "in", types), where("mois", "==", mois)),
    (snap) => callback(versListe(snap)), (err) => { console.error("Demandes du mois (N1) :", err); onErreur?.(err); });
}

/** Valideur N1 : demandes de certains types en attente, tous mois confondus */
export function suivreDemandesTypesEnAttente(types, callback, onErreur) {
  return onSnapshot(query(collection(db, "demandes"), where("type", "in", types), where("statut", "==", "attente")),
    (snap) => callback(versListe(snap)), (err) => { console.error("Demandes en attente (N1) :", err); onErreur?.(err); });
}

/** Une demande précise (ouverte depuis un autre mois) */
export function suivreDemande(id, callback) {
  return onSnapshot(doc(db, "demandes", id),
    (snap) => callback(snap.exists() ? lireDemande(snap) : null),
    () => callback(null));
}

/** Réduit une photo : côté max 1400 px, JPEG qualité 0,78 */
export async function compresserImage(file, maxDim = 1400, qualite = 0.78) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    const r = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * r);
    canvas.height = Math.round(img.height * r);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Photo illisible"))), "image/jpeg", qualite));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Envoie une photo réduite dans Storage ; renvoie la référence à joindre à la demande */
export async function envoyerPhotoCaisse(blob, label) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `photos/caisse/${id}.jpg`;
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return { id, label, at: Date.now(), path, url: await getDownloadURL(r) };
}

/** Envoie une proforma (PDF tel quel, 10 Mo au plus ; image réduite) ; renvoie la référence à joindre */
export async function envoyerProforma(file) {
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
  if (!pdf && !String(file.type).startsWith("image/")) throw new Error("Format accepté : PDF, JPG ou PNG.");
  if (pdf && file.size > 10 * 1024 * 1024) throw new Error("PDF trop lourd (10 Mo au plus).");
  const blob = pdf ? file : await compresserImage(file);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `photos/caisse/${id}.${pdf ? "pdf" : "jpg"}`;
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
  return { id, label: "Proforma", at: Date.now(), path, url: await getDownloadURL(r), nom: String(file.name || "").slice(0, 120), pdf };
}

/** Action serveur sur la caisse (voir COMMANDES_CAISSE dans functions/caisse.js) */
export const commandeCaisse = (type, data) => appeler(type, data);

/** Module HSE (04/11/2026) : toutes les demandes du service HSE (comptabilité, Direction, support : ils voient toutes les demandes) */
export function suivreDemandesService(service, callback, onErreur) {
  return onSnapshot(query(collection(db, "demandes"), where("service", "==", service)),
    (snap) => callback(versListe(snap)), (err) => { console.error(`Demandes ${service} :`, err); onErreur?.(err); });
}
