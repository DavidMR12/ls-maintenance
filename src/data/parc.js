// =============================================================
// Registre du parc LS : partagé par la Maintenance (App.jsx), la Caisse, les Opérations, le Pointage et le Planning.
// Base : functions/shared/maintenance/parc-base.js ; ajouts, modifications et retraits faits dans l'application
// (Maintenance > « Flotte : camions et engins », v184) : mnt_config/parc, fusionnés par fusionnerRegistre.
// La dernière version lue est gardée sur le téléphone (ls-parc-registre) et appliquée dès le chargement ; une
// modification reçue en cours de route met à jour ENGINS et getEngin tout de suite, les listes calculées une fois
// au chargement d'un écran la verront à sa prochaine ouverture.
// =============================================================
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { FAMILLES, plateKey } from "../../functions/shared/maintenance/parc-base.js";
import { fusionnerRegistre } from "../../functions/shared/maintenance/registre.js";

export { FAMILLES, plateKey };

const CLE_CACHE = "ls-parc-registre";
const lireCache = () => { try { return JSON.parse(localStorage.getItem(CLE_CACHE) || "null") || {}; } catch { return {}; } };

/** Registre complet, retirés compris (fiches, historique) */
export const REGISTRE = [];
/** Matériels en service : toutes les listes de choix */
export const ENGINS = [];
let index = {};
let empreinte = "";
const abonnes = new Set();

function appliquer(fiches = {}) {
  const tous = fusionnerRegistre(fiches);
  REGISTRE.splice(0, REGISTRE.length, ...tous);
  ENGINS.splice(0, ENGINS.length, ...tous.filter((e) => !e.retire));
  // Un matériel en service passe avant un matériel retiré qui aurait eu la même écriture
  index = {};
  for (const e of [...ENGINS, ...tous.filter((x) => x.retire)]) {
    for (const k of [e.id, e.cle, ...(e.alias || [])].map(plateKey)) if (k && !index[k]) index[k] = e;
  }
  empreinte = JSON.stringify(fiches);
}
appliquer(lireCache().fiches);

/** Abonnement au registre modifiable (lancé par App.jsx à la connexion) */
export function suivreRegistreParc() {
  return onSnapshot(doc(db, "mnt_config", "parc"), (s) => {
    const d = s.exists() ? s.data() : {};
    const fiches = d.fiches || {};
    if (JSON.stringify(fiches) === empreinte) return;
    appliquer(fiches);
    try { localStorage.setItem(CLE_CACHE, JSON.stringify({ fiches })); } catch { /* stockage plein ou interdit */ }
    abonnes.forEach((f) => f());
  }, (e) => console.error("Registre du parc :", e));
}
/** Prévenu à chaque changement du registre (écran Flotte) */
export const surChangementParc = (f) => { abonnes.add(f); return () => abonnes.delete(f); };

/**
 * Liste tirée du registre, tenue à jour (v374, revue des listes de camions du 02/12/2026) : les listes calculées une
 * fois au chargement d'un module (Caisse, Pointage, Planning, pannes, pneus, référentiel) gardaient le registre du
 * démarrage ; un matériel ajouté ou retiré dans « Flotte » n'y apparaissait qu'après un redémarrage complet (téléphone
 * neuf ou données effacées : registre de base seulement). Même tableau, contenu remplacé à chaque changement.
 */
export function listeVivante(calcul) {
  const liste = [];
  const maj = () => liste.splice(0, liste.length, ...calcul());
  maj();
  abonnes.add(maj);
  return liste;
}

/** Engin du registre correspondant à une immatriculation (quelle que soit son écriture), retirés compris */
export const getEngin = (plate) => (plate ? index[plateKey(plate)] || null : null);

/** Identifiant unique d'un engin (ramène plaques provisoires et anciennes écritures) */
export const enginId = (plate) => getEngin(plate)?.id || plate || null;
