// =============================================================
// Liste unique des sites LS (Maintenance et Caisse) — liste du tableau de bord
// transmise par la Direction le 08/10/2026 (22 sites et rubriques).
//
// Les anciennes écritures (saisies de la Maintenance, première configuration de la
// Caisse) sont ramenées vers le nom actuel À LA LECTURE par `siteActuel()` :
// rien n'est réécrit en base. Un nom inconnu est laissé tel quel (historique).
// =============================================================

// Site « CML » retiré définitivement (formation du 19/10/2026, décision de David du 21/10/2026) : les anciennes saisies
// gardent leur site tel quel (historique), il n'est plus proposé.
export const SITES = [
  "Siège LS", "Abidjan", "Tongon", "Tengréla", "PFO Grand-Béréby", "Nassian", "Hiré",
  "Olodio", "Gabiadji", "PFO Soubré", "Tongon Machine", "Keda Ceramic", "CIAPOL", "CIMPOR", "EPC",
  "Kasséré-Tongon", "Toupah", "CIM Ivoire", "Fonondara/Boundiali", "Hors site", "Korhogo",
];

/** Anciennes écritures → site actuel (décisions de la Direction, octobre 2026) */
const ANCIENS_SITES = {
  // Maintenance (jusqu'à la v36)
  "Mine Tengrela": "Tengréla",
  "Kasseré": "Tengréla",
  "Abidjan (atelier SOCIDA)": "Abidjan",
  "Soubré": "PFO Soubré",
  "Bouaké": "Hors site", // ville de transit (carburant), pas un site
  "PFO Odienné": "Hors site",
  "ORYX Gaz": "Hors site",
  "En transit / Route": "Hors site",
  "Autre": "Hors site",
  "Fonondara / Boundiali": "Fonondara/Boundiali",
  "Olodio / San Pedro": "Olodio",
  // Caisse (première configuration)
  "PFO ODIENNÉ": "Hors site",
  "TENGRELA / KASSÉRÉ": "Tengréla",
  "OLODIO / SAN PEDRO": "Olodio",
  "FONONDARA / BOUNDIALI": "Fonondara/Boundiali",
};

const cle = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s/]+/g, " ").trim();
const PAR_CLE = new Map([
  ...Object.entries(ANCIENS_SITES).map(([ancien, actuel]) => [cle(ancien), actuel]),
  ...SITES.map((s) => [cle(s), s]),
]);

/**
 * Liste complète : sites de base + sites ajoutés par l'administrateur (config/sites).
 * Un ajout identique (accents, majuscules, « / ») à un site existant est ignoré.
 */
export function tousLesSites(ajouts = []) {
  const vus = new Set(SITES.map(cle));
  const plus = [];
  for (const a of Array.isArray(ajouts) ? ajouts : []) {
    const n = String(a || "").replace(/\s+/g, " ").trim();
    if (n && !vus.has(cle(n))) { vus.add(cle(n)); plus.push(n); }
  }
  return [...SITES, ...plus];
}

/** Nom de site saisi par l'administrateur : nettoyé, ou erreur (texte) */
export function verifierNouveauSite(nom, ajouts = []) {
  const n = String(nom || "").replace(/\s+/g, " ").trim();
  if (n.length < 2 || n.length > 40) return { erreur: "Nom de site : 2 à 40 caractères." };
  if (tousLesSites(ajouts).some((s) => cle(s) === cle(n)) || PAR_CLE.has(cle(n))) return { erreur: `Le site « ${n} » existe déjà.` };
  return { nom: n };
}

/** Nom actuel d'un site (« Kasseré » → « Tengréla », « TONGON » → « Tongon ») ; inconnu : inchangé */
export const siteActuel = (s) => (s && typeof s === "string" ? PAR_CLE.get(cle(s)) || s : s);
