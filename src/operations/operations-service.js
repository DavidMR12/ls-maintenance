// =============================================================
// Module Opérations — accès aux données depuis l'application.
// Lecture : abonnements Firestore. Écriture : jamais directe, toujours par une commande serveur
// (appeler → traiterCommande → functions/operations.js).
// =============================================================
import { collection, doc, onSnapshot, query, orderBy, limit, where, getDocs } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../firebase";
import { compresserImage } from "../caisse/caisse-service";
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

/**
 * Lecture ponctuelle d'une période [du, au] (AAAA-MM-JJ) pour le tableau de bord et les exports (lot O4) : une requête par
 * collection sur un seul champ (pas d'index composé). Les créneaux des camions sont lus depuis 31 jours avant la période.
 */
export async function lirePeriodeOps({ du, au }) {
  const d = Date.parse(`${du}T00:00:00Z`); const f = Date.parse(`${au}T00:00:00Z`) + 86400000;
  const lire = async (nom, q) => { try { return versListe(await getDocs(q)); } catch (e) { console.error(`${nom} :`, e); return []; } };
  const c = (nom) => collection(db, nom);
  const [convois, preenregistrements, mouvements, etats, rapports, attestations, equipes, alertes, tickets, tentatives] = await Promise.all([
    lire("Convois", query(c("ops_convois"), where("date", ">=", du), where("date", "<=", au))),
    lire("Pré-enregistrements", query(c("ops_preenregistrements"), where("departPrevu", ">=", du), where("departPrevu", "<=", `${au}T99`))),
    lire("Mouvements", query(c("ops_mouvements"), where("jusqu", ">=", d))),
    lire("États camions", query(c("ops_etats_camions"), where("debut", ">=", d - 31 * 86400000), where("debut", "<", f))),
    lire("Rapports", query(c("ops_rapports"), where("date", ">=", du), where("date", "<=", au))),
    lire("Attestations", query(c("ops_attestations"), where("date", ">=", du), where("date", "<=", au))),
    lire("Équipes", query(c("ops_equipes"), where("date", ">=", du), where("date", "<=", au))),
    lire("Alertes", query(c("ops_alertes"), where("at", ">=", d), where("at", "<", f))),
    lire("Tickets", query(c("ops_tickets"), where("at", ">=", d), where("at", "<", f))),
    lire("Tentatives", query(c("ops_tentatives"), where("at", ">=", d), where("at", "<", f))),
  ]);
  return { convois, preenregistrements, mouvements, etats, rapports, attestations, equipes, alertes, tickets, tentatives };
}

export const commandeOps = (type, data) => appeler(type, data);

/** Photo du bon de livraison (réduite sur le téléphone) : photos/bl/… ; renvoie { path, url, at } à joindre à la ligne */
export async function envoyerPhotoBL(fichier) {
  const blob = await compresserImage(fichier);
  const path = `photos/bl/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return { path, url: await getDownloadURL(r), at: Date.now() };
}

// ---------------------------------------------------------------- Accueil « tableau de bord » (sources des autres modules)
/** État technique de la Maintenance (source unique de la disponibilité) */
export const suivreParcMaintenance = (callback) => suivre(collection(db, "mnt_parc"), "Parc Maintenance", (l) => callback(l.filter((m) => !m.retire)));
/** Pannes, accidents et incidents de pneus de la Maintenance (ticket unique, OT) */
export const suivreEvenementsMaintenance = (callback) =>
  suivre(query(collection(db, "entries"), where("type", "in", ["panne", "accident", "incident_pneu"])), "Pannes", callback);
/** Anomalies matériel signalées par les Opérations */
export const suivreAnomaliesMateriel = (callback) => suivre(collection(db, "ops_anomalies_materiel"), "Anomalies matériel", callback);
/** Demandes d'achat de la Maintenance (dernières mises à jour) */
export const suivreDemandesAchat = (callback) => suivre(query(collection(db, "mnt_demandes"), orderBy("majLe", "desc"), limit(40)), "Demandes d'achat", callback);
/** Synthèse du Pointage du jour par site (sans nom) */
export const suivreSynthesePointage = (date, callback) => onSnapshot(doc(db, "pointage_synthese", date), (s) => callback(s.exists() ? s.data() : null), () => callback(null));
