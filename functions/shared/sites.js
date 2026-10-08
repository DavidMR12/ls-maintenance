// =============================================================
// Liste unique des sites LS (Maintenance et Caisse) — liste du tableau de bord
// transmise par la Direction le 08/10/2026 (22 sites et rubriques).
//
// Les anciennes écritures (saisies de la Maintenance, première configuration de la
// Caisse) sont ramenées vers le nom actuel À LA LECTURE par `siteActuel()` :
// rien n'est réécrit en base. Un nom inconnu est laissé tel quel (historique).
// =============================================================

export const SITES = [
  "Siège LS", "Abidjan", "Tongon", "Tengréla", "PFO Grand-Béréby", "CML", "Nassian", "Hiré",
  "Olodio", "Gabiadji", "PFO Soubré", "Tongon Machine", "Keda Ceramic", "CIAPOL", "CIMPOR", "EPC",
  "Kasséré-Tongon", "Toupah", "CIM Ivoire", "Fonondara/Boundiali", "Hors site", "Korhogo",
];

/** Anciennes écritures → site actuel (décisions de la Direction, octobre 2026) */
const ANCIENS_SITES = {
  // Maintenance (jusqu'à la v36)
  "Mine Tengrela": "Tengréla",
  "Kasseré": "Tengréla",
  "CML (Mine Lauzoua)": "CML",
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

/** Nom actuel d'un site (« Kasseré » → « Tengréla », « TONGON » → « Tongon ») ; inconnu : inchangé */
export const siteActuel = (s) => (s && typeof s === "string" ? PAR_CLE.get(cle(s)) || s : s);
