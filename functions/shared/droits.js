// =============================================================
// Fiche des droits d'un employé (demande de David du 09/11/2026) : tous les droits d'une personne, rassemblés et
// expliqués, pour que la RAF les donne ou les retire en une fois. Les droits restent enregistrés là où les modules
// les lisent : compte (rôles Maintenance et Caisse, actif), ops_config/config (rôles des Opérations),
// pointage_config/config (responsables, destinataires RH), rh_config/config (personnes habilitées).
// La RAF donne tout, sauf le rôle Direction ; les comptes de la Direction et le support restent à la Direction.
// Logique pure (aucune dépendance Firebase) : serveur (functions/droits.js) et écran (src/Comptes.jsx).
// =============================================================

export const ROLES_MAINTENANCE = {
  consultation: { nom: "Consultation", explication: "Voit le parc, les pannes et les tickets, sans rien saisir." },
  saisie: { nom: "Saisie", explication: "Déclare pannes, entretiens, lavages, pneus et pièces changées ; tient le journal de son site." },
  responsable: { nom: "Responsable Maintenance", explication: "Valide les saisies et les achats, voit la synthèse, gère la flotte et le stock." },
};

export const ROLES_CAISSE = {
  SUP: { nom: "Demandeur", explication: "Fait des demandes de dépense (carburant, frais de route, achats) et suit leur avancement." },
  N1: { nom: "Valideur N1 (transport et ration)", explication: "Valide en premier niveau les demandes de transport et de ration." },
  TECH: { nom: "Responsable technique", explication: "Valide les dépenses de la Maintenance." },
  OPS: { nom: "Responsable des opérations (Caisse)", explication: "Valide les dépenses des Opérations." },
  HSE: { nom: "HSE (demandeur)", explication: "Fait les demandes HSE (équipements, dotations) ; module HSE." },
  COURSIER: { nom: "Coursier", explication: "Reçoit et justifie les sommes remises pour les courses." },
  CAISSE: { nom: "Caisse / payeur", explication: "Paie les demandes validées, tient la caisse ; module Financier." },
  RAF: { nom: "RAF", explication: "Valide toutes les dépenses, gère les comptes, la RH, la paie et le module Financier." },
  DG: { nom: "Direction générale", explication: "Tous les droits, toutes les validations finales." },
};

/**
 * Droits rangés par module. `source` : où il est enregistré ; `liste` : clé de la liste ; `sites` : le droit porte sur
 * des sites (superviseurs, dispatcheurs) ; `horsSite` : case « Hors site » en plus.
 */
export const DROITS = [
  { module: "Opérations", id: "ops_responsable", source: "ops", liste: "responsables", nom: "Responsable des opérations",
    explication: "Saisit sur tous les sites et Hors site, régularise les arrivées, pré-enregistre, reçoit les tickets et les alertes de tous les sites." },
  { module: "Opérations", id: "ops_coordinateur", source: "ops", liste: "coordinateurs", nom: "Coordinateur des opérations",
    explication: "Mêmes droits que le responsable des opérations ; responsable du Pointage d'office (Équipe du jour, confirmations)." },
  { module: "Opérations", id: "ops_superviseur", source: "ops", liste: "superviseurs", sites: true, horsSite: true, nom: "Superviseur de site",
    explication: "Saisit départs, arrivées, affectations et convois (tous les sites) ; Maintenance : journal, états, attestations du site. Les sites cochés ciblent ses notifications." },
  { module: "Opérations", id: "ops_preenregistreur", source: "ops", liste: "preenregistreurs", nom: "Pré-enregistrement des chauffeurs",
    explication: "Enregistre les chauffeurs avant leur départ." },
  { module: "Opérations", id: "ops_dispatcheur", source: "ops", liste: "dispatcheurs", sites: true, nom: "Dispatcheur",
    explication: "Suit les convois de nuit des sites cochés." },
  { module: "Opérations", id: "ops_production", source: "ops", liste: "destinatairesProduction", nom: "Alertes de production",
    explication: "Reçoit les alertes « tonnage non renseigné » et « BL manquant »." },
  { module: "Maintenance", id: "ops_maintenance", source: "ops", liste: "maintenance", nom: "Responsable Maintenance (tickets)",
    explication: "Reçoit les tickets (camion 9 jours sans arrêt, panne de plus de 48 h), atteste les remises en service, sort un matériel d'un site." },
  { module: "HSE", id: "ops_hse", source: "ops", liste: "hse", nom: "Responsable HSE",
    explication: "Déclare les équipes HSE sur tous les sites ; stocks et dotations HSE." },
  { module: "Pointage", id: "pointage_responsable", source: "pointage", liste: "superviseurs", nom: "Responsable du Pointage",
    explication: "Équipe du jour : pointe pour les autres, confirme les journées, valide les rations. Code personnel et mot de passe obligatoires." },
  { module: "Pointage", id: "pointage_rh", source: "pointage", liste: "rhUids", uids: true, nom: "Alertes RH du Pointage",
    explication: "Reçoit les alertes de fin de pointage (absents, journées non confirmées)." },
  { module: "RH", id: "rh_habilite", source: "rh", liste: "habilites", nom: "Habilité(e) RH",
    explication: "Saisit absences et congés, consulte les pointages. Mot de passe obligatoire." },
];
export const MODULES_DROITS = [...new Set(DROITS.map((d) => d.module))];

const nomPropre = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 80);
const listeDe = (cfg, d) => (Array.isArray(cfg?.[d.liste]) ? cfg[d.liste] : []);
const sitesPropres = (l) => [...new Set((Array.isArray(l) ? l : []).map((s) => nomPropre(s)).filter(Boolean))].sort();

/** Droits actuels d'un compte : { [id]: false | true | { sites, horsSite } } */
export function droitsDe(uid, configs = {}) {
  const r = {};
  for (const d of DROITS) {
    const cfg = configs[d.source];
    const l = listeDe(cfg, d);
    if (d.uids) { r[d.id] = l.includes(uid); continue; }
    const x = l.find((p) => p?.uid === uid);
    r[d.id] = !x ? false : d.sites ? { sites: sitesPropres(x.sites), ...(d.horsSite ? { horsSite: x.horsSite === true } : {}) } : true;
  }
  return r;
}

/** Valeur nettoyée d'un droit envoyé par l'écran */
function valeur(d, v) {
  if (!v) return false;
  if (!d.sites) return true;
  return { sites: sitesPropres(v.sites), ...(d.horsSite ? { horsSite: v.horsSite === true } : {}) };
}

/**
 * Applique les droits voulus d'un compte aux configurations (sans toucher aux autres personnes ni aux autres réglages).
 * Renvoie { configs, changes: [sources modifiées] }. Les droits absents de `voulus` ne changent pas.
 */
export function appliquerDroits(configs = {}, { uid, nom }, voulus = {}) {
  const sortie = { ops: { ...(configs.ops || {}) }, pointage: { ...(configs.pointage || {}) }, rh: { ...(configs.rh || {}) } };
  const changes = new Set();
  const actuels = droitsDe(uid, configs);
  for (const d of DROITS) {
    if (!(d.id in voulus)) continue;
    const v = valeur(d, voulus[d.id]);
    if (JSON.stringify(v) === JSON.stringify(actuels[d.id])) continue;
    const cfg = sortie[d.source];
    const l = listeDe(cfg, d);
    if (d.uids) cfg[d.liste] = v ? [...new Set([...l, uid])] : l.filter((x) => x !== uid);
    else {
      const sans = l.filter((p) => p?.uid !== uid);
      cfg[d.liste] = v ? [...sans, { uid, nom: nomPropre(nom), ...(d.sites ? v : {}) }] : sans;
    }
    changes.add(d.source);
  }
  return { configs: sortie, changes: [...changes] };
}

const libelleSites = (v) => [v.sites?.length ? v.sites.join(", ") : "aucun site coché", v.horsSite ? "Hors site" : ""].filter(Boolean).join(", ");

/** Changements en phrases, pour la confirmation et l'historique */
export function differences(avant = {}, apres = {}) {
  const l = [];
  const ac = avant.compte || {}; const pc = apres.compte || {};
  if (pc.actif !== undefined && (ac.actif !== false) !== (pc.actif !== false)) l.push(pc.actif === false ? "Compte désactivé" : "Compte réactivé");
  if (pc.roleMaintenance !== undefined && (ac.roleMaintenance || null) !== (pc.roleMaintenance || null)) {
    l.push(`Maintenance : ${ROLES_MAINTENANCE[ac.roleMaintenance]?.nom || "aucun"} → ${ROLES_MAINTENANCE[pc.roleMaintenance]?.nom || "aucun"}`);
  }
  if (pc.roleCaisse !== undefined && (ac.roleCaisse || null) !== (pc.roleCaisse || null)) {
    l.push(`Caisse : ${ROLES_CAISSE[ac.roleCaisse]?.nom || "aucun"} → ${ROLES_CAISSE[pc.roleCaisse]?.nom || "aucun"}`);
  }
  for (const d of DROITS) {
    if (!apres.droits || !(d.id in apres.droits)) continue;
    const a = avant.droits?.[d.id] || false;
    const p = valeur(d, apres.droits[d.id]);
    if (JSON.stringify(a) === JSON.stringify(p)) continue;
    if (!a) l.push(`${d.module} : ${d.nom} donné${d.sites ? ` (${libelleSites(p)})` : ""}`);
    else if (!p) l.push(`${d.module} : ${d.nom} retiré`);
    else l.push(`${d.module} : ${d.nom}, sites : ${libelleSites(a)} → ${libelleSites(p)}`);
  }
  return l;
}

/** Ce que la RAF ne peut pas faire (null si permis) */
export function refusRAF({ cible = {}, moi, roleCaisse }) {
  if (cible.support) return "Le compte support se gère par le support.";
  if (cible.uid === moi) return "Vos propres droits se modifient par la Direction générale.";
  if (cible.roleCaisse === "DG") return "Les comptes de la Direction se gèrent par la Direction générale.";
  if (roleCaisse === "DG") return "Seule la Direction générale donne le rôle Direction.";
  return null;
}

/** Droits déduits, non modifiables ici (affichés pour information) */
export function droitsDeduits(compte = {}) {
  const r = [];
  if (["DG", "RAF", "CAISSE"].includes(compte.roleCaisse)) r.push("Module Financier (par son rôle Caisse)");
  if (["DG", "RAF"].includes(compte.roleCaisse)) r.push("Module RH complet (par son rôle Caisse)");
  if (compte.payeur === true) r.push("Habilité(e) à payer et approvisionner la caisse (réglé par la Direction)");
  return r;
}

/** Résumé court pour la liste des comptes */
export function resumeDroits(compte = {}, droits = {}) {
  const r = [];
  if (compte.roleMaintenance) r.push(`Maintenance : ${ROLES_MAINTENANCE[compte.roleMaintenance]?.nom || compte.roleMaintenance}`);
  if (compte.roleCaisse) r.push(`Caisse : ${ROLES_CAISSE[compte.roleCaisse]?.nom || compte.roleCaisse}`);
  for (const d of DROITS) if (droits[d.id]) r.push(d.nom + (d.sites && droits[d.id].sites?.length ? ` (${droits[d.id].sites.join(", ")})` : ""));
  return r;
}
