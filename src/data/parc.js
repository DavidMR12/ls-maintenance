// =============================================================
// Registre du parc LS : partagé par la Maintenance (App.jsx) et la Caisse
// (choix du camion / engin dans une demande).
// =============================================================
// Parc : repris du registre « REGISTRE_PARC_LS 2026-10-05 » (79 engins) + attelages.
// `id` = identifiant unique enregistré dans les entrées (champ `camion`).
// `alias` = autres écritures rencontrées (plaques provisoires WW-CI, anciennes
// orthographes de l'application) : elles sont ramenées automatiquement vers `id`.
// `compteur` = "km", "h" (heures moteur) ou null (attelage sans compteur).
// Les engins sans immatriculation ont un code provisoire LS-0NN (n° du registre).
export const FAMILLES = [
  { id: "SEMI-REMORQUES", label: "Semi-remorques (tracteur + attelage)" },
  { id: "BENNES", label: "Bennes 12 roues" },
  { id: "CITERNES", label: "Citernes" },
  { id: "PLATEAUX", label: "Plateaux" },
  { id: "PORTE-CHAR", label: "Porte-chars" },
  { id: "TRACTEURS", label: "Tracteurs seuls" },
  { id: "CHANTIER", label: "Engins BTP (pelles, niveleuse, bull, compacteur)" },
  { id: "VL", label: "Véhicules légers" },
  { id: "MOTOS", label: "Motos / tricycles" },
  { id: "ATTELAGES", label: "Attelages / remorques" },
];

const HOWO = "SINOTRUCK HOWO 8X4";
const HOWO_NX = "SINOTRUCK HOWO 8X4 371 HP NX";
const HOHAN = "HOHAN 8X4 25 m³";
export const ENGINS = [
  { n: 1, id: "1745KE01", famille: "SEMI-REMORQUES", marque: "RENAULT", compteur: "km", attelage: "853KG01" },
  { n: 2, id: "1746KE01", famille: "SEMI-REMORQUES", marque: "RENAULT", compteur: "km", attelage: "854KG01" },
  { n: 3, id: "5494KV01", famille: "SEMI-REMORQUES", marque: "MERCEDES", compteur: "km", attelage: "4393KV01" },
  { n: 4, id: "AA-696-EH01", famille: "SEMI-REMORQUES", marque: "FOTON", compteur: "km", attelage: "4391KV01", alias: ["8525WWCI01"] },
  { n: 7, id: "1792LR01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 8, id: "1791LR01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 9, id: "1794LR01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 10, id: "1795LR01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 11, id: "1793LR01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 12, id: "AA-034-CK", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["36967WWCI01", "AA-034-CK01"] },
  { n: 13, id: "AA-033-CK", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["36968WWCI01", "AA-033-CK01"] },
  { n: 14, id: "AA-107-FY01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["5246WWCI01"] },
  { n: 15, id: "AA-619-FZ01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["5247WWCI01"] },
  { n: 16, id: "AA-721-FZ01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["5248WWCI01"] },
  { n: 17, id: "AA-570-FY01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["5249WWCI01"] },
  { n: 18, id: "AA-098-FY01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["5250WWCI01"] },
  { n: 19, id: "AA-094-FY01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["5251WWCI01"] },
  { n: 20, id: "441WWCI01", famille: "BENNES", marque: HOHAN, compteur: "km" },
  { n: 21, id: "442WWCI01", famille: "BENNES", marque: HOHAN, compteur: "km" },
  { n: 22, id: "443WWCI01", famille: "BENNES", marque: HOHAN, compteur: "km" },
  { n: 23, id: "444WWCI01", famille: "BENNES", marque: HOHAN, compteur: "km" },
  { n: 24, id: "AA-052-JV01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 25, id: "AA-603-JR01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 26, id: "AA-615-JR01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 27, id: "AA-618-JV01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 28, id: "AA-617-JR01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 29, id: "AA-395-JT01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 30, id: "AA-078-JV01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 31, id: "AA-075-JV01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 32, id: "AA-635-JV01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 33, id: "AA-609-JV01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 34, id: "AA-412-JT01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 35, id: "AA-410-JT01", famille: "BENNES", marque: "FAW", compteur: "km" },
  { n: 36, id: "3990WWCI01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 37, id: "0492WWCI01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["492WWCI01"] },
  { n: 38, id: "0494WWCI01", famille: "BENNES", marque: HOWO, compteur: "km", alias: ["494WWCI01"] },
  { n: 39, id: "6390WWCI01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 40, id: "6391WWCI01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 41, id: "6392WWCI01", famille: "BENNES", marque: HOWO, compteur: "km" },
  { n: 42, id: "6393WWCI01", famille: "BENNES", marque: HOWO, compteur: "km" },
  // Bennes LS du tableau de bord de septembre, absentes du registre : à rapprocher
  { id: "AA254TG01", famille: "BENNES", marque: "Benne (à rapprocher du registre)", compteur: "km" },
  { id: "AA698NA", famille: "BENNES", marque: "Benne (à rapprocher du registre)", compteur: "km" },
  { n: 43, id: "22824WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 44, id: "22825WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 45, id: "22826WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 46, id: "22827WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 47, id: "22828WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 48, id: "22858WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 49, id: "22857WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 50, id: "22856WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 51, id: "22855WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 52, id: "22854WWCI01", famille: "BENNES", marque: HOWO_NX, compteur: "km" },
  { n: 53, id: "20LB01", famille: "CITERNES", marque: "DAF — huile de palme", compteur: "km", attelage: "2605WWC01" },
  { n: 54, id: "1112LC01", famille: "CITERNES", marque: "DAF — huile de palme", compteur: "km", attelage: "2604WWCI01" },
  { n: 55, id: "AB901KT01", famille: "CITERNES", marque: "SINOTRUCK HOWO-TX 25 — carburant", compteur: "km", alias: ["LS-055"] },
  { n: 56, id: "AA-025-BJ01", famille: "PLATEAUX", marque: "Porteur plateau (FORCE PLUS GARAGE)", compteur: "km", attelage: "AA-986-CF01" },
  { n: 57, id: "AA-631-BJ01", famille: "PLATEAUX", marque: "Porteur plateau (FORCE PLUS GARAGE)", compteur: "km", attelage: "AA-820-AM01" },
  { n: 58, id: "1106WWCI01", famille: "PORTE-CHAR", marque: "XCMG", compteur: "km" },
  { n: 59, id: "1103WWCI01", famille: "PORTE-CHAR", marque: "XCMG", compteur: "km", alias: ["20261103WWCI01"] },
  { n: 60, id: "3138LU01", famille: "TRACTEURS", marque: "VOLVO FM 430", compteur: "km" },
  { n: 61, id: "3147LU01", famille: "TRACTEURS", marque: "VOLVO FM 430", compteur: "km" },
  { n: 62, id: "3194LU01", famille: "TRACTEURS", marque: "VOLVO FM 430", compteur: "km" },
  { n: 63, id: "E7A53311", famille: "CHANTIER", marque: "CAT 330GC — pelle à chenilles", compteur: "h", alias: ["FEK40280"] },
  { n: 64, id: "LPY330330", famille: "CHANTIER", marque: "KOMATSU PC300-8M0 — pelle", compteur: "h" },
  { n: 65, id: "TJT30168", famille: "CHANTIER", marque: "CAT 333 — pelle hydraulique", compteur: "h" },
  { n: 66, id: "TJT30325", famille: "CHANTIER", marque: "CAT 333 — pelle hydraulique", compteur: "h" },
  { n: 67, id: "W9F00894", famille: "CHANTIER", marque: "CAT 140GC — niveleuse", compteur: "h" },
  { n: 68, id: "HXA10349", famille: "CHANTIER", marque: "CAT D7 — bulldozer", compteur: "h" },
  { n: 69, id: "57N00168", famille: "CHANTIER", marque: "CAT CS16 — compacteur", compteur: "h" },
  { n: 70, id: "4833HB01", famille: "VL", marque: "KIA K2700", compteur: "km" },
  { n: 71, id: "19847WWCI01", famille: "VL", marque: "MAZDA TF587-P", compteur: "km" },
  { n: 72, id: "AA-410-RF01", famille: "VL", marque: "MITSUBISHI L200", compteur: "km" },
  { n: 73, id: "LS-073", famille: "VL", marque: "JAC pick-up", compteur: "km", aImmatriculer: true },
  { n: 74, id: "LS-074", famille: "VL", marque: "JAC pick-up", compteur: "km", aImmatriculer: true },
  { n: 75, id: "R1614737", famille: "MOTOS", marque: "APSONIC", compteur: "km" },
  { n: 76, id: "H42179", famille: "MOTOS", marque: "VIFA X1 (3 roues)", compteur: "km" },
  { n: 77, id: "H4224", famille: "MOTOS", marque: "VIFA X1 (3 roues)", compteur: "km" },
  { n: 78, id: "H42299", famille: "MOTOS", marque: "VIFA X1 (3 roues)", compteur: "km" },
  { n: 79, id: "H42301", famille: "MOTOS", marque: "VIFA X1 (3 roues)", compteur: "km" },
  // Attelages (sans compteur) : lignes ajoutées pour suivre pneus et réparations
  { id: "853KG01", famille: "ATTELAGES", marque: "COMET — attelé à 1745KE01", compteur: null },
  { id: "854KG01", famille: "ATTELAGES", marque: "COMET — attelé à 1746KE01", compteur: null },
  { id: "4393KV01", famille: "ATTELAGES", marque: "COMET — attelé à 5494KV01", compteur: null },
  { id: "4391KV01", famille: "ATTELAGES", marque: "COMET — attelé à AA-696-EH01", compteur: null },
  { id: "2605WWC01", famille: "ATTELAGES", marque: "COMET — attelé à 20LB01", compteur: null },
  { id: "2604WWCI01", famille: "ATTELAGES", marque: "COMET — attelé à 1112LC01", compteur: null },
  { id: "AA-986-CF01", famille: "PLATEAUX", marque: "Plateau COMET — tiré par AA-025-BJ01", compteur: null, alias: ["AA-986-CF"] },
  { id: "AA-820-AM01", famille: "PLATEAUX", marque: "Plateau COMET — tiré par AA-631-BJ01", compteur: null, alias: ["AA-820-AM"] },
  { n: 5, id: "LS-005", famille: "ATTELAGES", marque: "Semi-remorque SALIF", compteur: null, aImmatriculer: true },
  { n: 6, id: "LS-006", famille: "ATTELAGES", marque: "Semi-remorque SALIF", compteur: null, aImmatriculer: true },
];

/** Clé de comparaison d'une immatriculation : majuscules, sans espaces ni tirets */
export const plateKey = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const ENGIN_BY_KEY = (() => {
  const m = {};
  for (const e of ENGINS) {
    m[plateKey(e.id)] = e;
    (e.alias || []).forEach((a) => { m[plateKey(a)] = e; });
  }
  return m;
})();

/** Engin du registre correspondant à une immatriculation (quelle que soit son écriture) */
export const getEngin = (plate) => (plate ? ENGIN_BY_KEY[plateKey(plate)] || null : null);

/** Identifiant unique d'un engin (ramène plaques provisoires et anciennes écritures) */
export const enginId = (plate) => getEngin(plate)?.id || plate || null;
