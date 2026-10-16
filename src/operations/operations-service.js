// =============================================================
// Module Opérations — accès aux données depuis l'application.
// Lecture : abonnements Firestore. Écriture : jamais directe, toujours par une commande serveur
// (appeler → traiterCommande → functions/operations.js).
// =============================================================
import { collection, doc, onSnapshot, query, orderBy, limit, where } from "firebase/firestore";
import { db } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfigOps } from "../../functions/shared/operations/index.js";

export function suivreConfigOps(callback) {
  return onSnapshot(doc(db, "ops_config", "config"),
    (snap) => callback(fusionnerConfigOps(snap.exists() ? snap.data() : null)),
    (err) => { console.error("Configuration Opérations :", err); callback(fusionnerConfigOps(null)); });
}

const versListe = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const suivre = (q, nom, callback) => onSnapshot(q, (snap) => callback(versListe(snap)), (err) => { console.error(`${nom} :`, err); callback([]); });

/** Affectations (actives et closes : une par ressource) */
export const suivreAffectations = (callback) => suivre(collection(db, "ops_affectations"), "Affectations", callback);
/** Pré-enregistrements ouverts (prévus ou partis) */
export const suivrePreenregistrements = (callback) =>
  suivre(query(collection(db, "ops_preenregistrements"), where("etat", "in", ["prevu", "parti"])), "Pré-enregistrements", callback);
export const suivreTentatives = (callback) =>
  suivre(query(collection(db, "ops_tentatives"), orderBy("at", "desc"), limit(30)), "Tentatives", callback);
export const suivreJournalOps = (callback) =>
  suivre(query(collection(db, "ops_journal"), orderBy("at", "desc"), limit(40)), "Journal Opérations", callback);

export const commandeOps = (type, data) => appeler(type, data);
