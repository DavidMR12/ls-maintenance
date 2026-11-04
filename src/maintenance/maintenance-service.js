// =============================================================
// Maintenance V5 (lot M1) — lecture de l'état du parc, des journaux et de l'activité ; écritures par commandes serveur
// (appeler → traiterCommande → functions/maintenance-parc.js).
// =============================================================
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { appeler } from "../session";

const liste = (q, nom, callback) => onSnapshot(q, (s) => callback(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { console.error(`${nom} :`, e); callback([]); });
export const suivreParc = (callback) => liste(collection(db, "mnt_parc"), "Parc", (l) => callback(l.filter((m) => !m.retire)));
/** Activité des dernières 24 h (borne fixée à l'abonnement ; le calcul filtre ensuite à l'instant) */
export const suivreActivite = (callback) => liste(query(collection(db, "mnt_activite"), where("at", ">", Date.now() - 48 * 3600000)), "Activité", callback);
export const suivreJournauxSite = (site, callback) => liste(query(collection(db, "mnt_journaux"), where("site", "==", site)), "Journaux", (l) => callback(l.sort((a, b) => b.date.localeCompare(a.date))));
export const suivreJournal = (id, callback) => onSnapshot(doc(db, "mnt_journaux", id), (s) => callback(s.exists() ? { id: s.id, ...s.data() } : null), () => callback(null));
export const idJournal = (site, date) => `${String(site).replace(/[^A-Za-z0-9]/g, "_")}_${date}`;
export const commandeMnt = (type, data) => appeler(type, data);
