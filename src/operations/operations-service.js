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

const ilYA = (jours) => new Date(Date.now() - jours * 86400000).toISOString().slice(0, 10);
/** Convois des 14 derniers jours (et à venir) */
export const suivreConvois = (callback) => suivre(query(collection(db, "ops_convois"), where("date", ">=", ilYA(14))), "Convois", callback);
/** Créneaux des camions des 14 derniers jours */
export const suivreEtatsCamions = (callback) =>
  suivre(query(collection(db, "ops_etats_camions"), where("debut", ">=", Date.now() - 14 * 86400000)), "États camions", callback);
/** Équipes Maintenance / HSE des 7 derniers jours */
export const suivreEquipesOps = (callback) => suivre(query(collection(db, "ops_equipes"), where("date", ">=", ilYA(7))), "Équipes", callback);

/** Rapports et attestations des 14 derniers jours */
export const suivreRapports = (callback) => suivre(query(collection(db, "ops_rapports"), where("date", ">=", ilYA(14))), "Rapports", callback);
export const suivreAttestations = (callback) => suivre(query(collection(db, "ops_attestations"), where("date", ">=", ilYA(14))), "Attestations", callback);
/** Boîte d'alertes (les 150 plus récentes) et tickets Maintenance */
export const suivreAlertesOps = (callback) => suivre(query(collection(db, "ops_alertes"), orderBy("at", "desc"), limit(150)), "Alertes", callback);
export const suivreTickets = (callback) => suivre(query(collection(db, "ops_tickets"), orderBy("at", "desc"), limit(100)), "Tickets", callback);

export const commandeOps = (type, data) => appeler(type, data);
