// =============================================================
// Contrats de travail dans les dossiers RH (demande de Mme SOULAMA du 23/10/2026, tableur
// `Downloads/Personnel_roulant_contrats_pour_import_RH.xlsx` : N°, Nom et prénoms, Fonction, Catégorie, Date de début,
// Date de fin, Type de contrat, Contact, Observation). Notification à la Direction et aux RH 5 jours avant la fin.
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { cleNom } from "./dossiers.js";

export const TYPES_CONTRAT = { cdd: "Durée déterminée (CDD)", cdi: "Durée indéterminée (CDI)" };
export const DELAI_ALERTE_CONTRAT = 5; // jours avant la fin
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Date du tableur : AAAA-MM-JJ, JJ/MM/AAAA, numéro de série Excel (1900), objet Date → AAAA-MM-JJ ou "" */
export function dateContrat(v) {
  if (v == null || v === "") return "";
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  const n = Number(s);
  if (Number.isFinite(n) && n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);
  return "";
}
export function typeContrat(v) {
  const s = cleNom(v);
  if (/INDETERMIN|CDI/.test(s)) return "cdi";
  if (/DETERMIN|CDD/.test(s)) return "cdd";
  return "";
}
/** Catégorie du tableur → groupe RH */
export function groupeContrat(categorie = "", fonction = "") {
  const s = cleNom(`${categorie} ${fonction}`);
  if (/OPERATEUR|PELLE|COMPACTEUR|NIVELEUSE|BULDOZER|BULLDOZER|CHARGEUSE|ENGIN/.test(s)) return "conducteurs_engins";
  if (/CONDUCTEUR|CHAUFFEUR|ROUES|POIDS LOURD/.test(s)) return "chauffeurs";
  return "chauffeurs";
}

/** Ligne du tableur (objet aux en-têtes du fichier, ou déjà nettoyée) → contrat propre */
export function nettoyerLigneContrat(r = {}) {
  const v = (k, ...alias) => [k, ...alias].map((x) => r[x]).find((x) => x != null && x !== "");
  const debut = dateContrat(v("debut", "Date de début", "Date de debut"));
  const fin = dateContrat(v("fin", "Date de fin"));
  const type = typeContrat(v("type", "Type de contrat")) || (fin ? "cdd" : "");
  return {
    nom: texte(v("nom", "Nom et prénoms", "Nom et prenoms"), 100).toUpperCase(),
    fonction: texte(v("fonction", "Fonction"), 100),
    categorie: texte(v("categorie", "Catégorie", "Categorie"), 100),
    debut, fin: type === "cdi" ? "" : fin, type,
    contact: texte(v("contact", "Contact"), 80),
    observation: texte(v("observation", "Observation"), 300),
  };
}
/** Message d'erreur, ou "" */
export function controlerContrat(c) {
  if (!c.nom) return "Nom manquant.";
  if (!c.debut && !c.fin && !c.type) return "Ligne sans date ni type de contrat (note ou ligne vide).";
  if (c.debut && c.fin && c.fin < c.debut) return "Date de fin avant la date de début.";
  if (c.type === "cdd" && !c.fin) return "CDD sans date de fin.";
  return "";
}

const jourMs = (j) => Date.parse(`${j}T00:00:00Z`);
/** Jours avant la fin (0 = le jour même, négatif = échu) ; null sans date de fin */
export const joursAvantFin = (c, jour) => (c?.fin ? Math.round((jourMs(c.fin) - jourMs(jour)) / 86400000) : null);
/** État affiché : indetermine | en_cours | fin_proche (≤ 30 j) | alerte (≤ 5 j) | echu | inconnu */
export function etatContrat(c, jour) {
  if (!c || (!c.type && !c.fin)) return "inconnu";
  if (c.type === "cdi" && !c.fin) return "indetermine";
  const j = joursAvantFin(c, jour);
  if (j == null) return "inconnu";
  if (j < 0) return "echu";
  if (j <= DELAI_ALERTE_CONTRAT) return "alerte";
  if (j <= 30) return "fin_proche";
  return "en_cours";
}
export const ETATS_CONTRAT = {
  indetermine: { libelle: "CDI", couleur: "bg-emerald-100 text-emerald-800" },
  en_cours: { libelle: "En cours", couleur: "bg-emerald-100 text-emerald-800" },
  fin_proche: { libelle: "Fin dans moins de 30 jours", couleur: "bg-amber-100 text-amber-900" },
  alerte: { libelle: "Fin dans 5 jours ou moins", couleur: "bg-red-600 text-white" },
  echu: { libelle: "Contrat échu", couleur: "bg-red-100 text-red-800" },
  inconnu: { libelle: "Contrat non renseigné", couleur: "bg-slate-100 text-slate-600" },
};
/** Notification : une fois par contrat (salarié + date de fin), dès qu'on entre dans les 5 derniers jours */
export const alerteContratDue = (c, jour) => { const j = joursAvantFin(c, jour); return j != null && j >= 0 && j <= DELAI_ALERTE_CONTRAT; };
export const cleAlerteContrat = (matricule, fin) => `CONTRAT_${matricule}_${fin}`;

// ---------------------------------------------------------------- Rapprochement des noms (import, 23/10/2026)
/** Distance d'édition (Levenshtein) */
function distance(a, b) {
  const m = a.length; const n = b.length;
  if (!m) return n; if (!n) return m;
  let prec = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cour = [i];
    for (let j = 1; j <= n; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cour;
  }
  return prec[n];
}
/** Ressemblance de deux noms, de 0 à 1 (orthographe proche, mots dans le désordre, un mot en plus) */
export function similariteNoms(a, b) {
  const x = cleNom(a); const y = cleNom(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const brut = 1 - distance(x, y) / Math.max(x.length, y.length);
  const mx = x.split(" "); const my = y.split(" ");
  const [court, long] = mx.length <= my.length ? [mx, my] : [my, mx];
  const parMot = court.reduce((s, w) => s + Math.max(...long.map((v) => 1 - distance(w, v) / Math.max(w.length, v.length))), 0) / court.length;
  return Math.round(Math.max(brut, parMot * 0.97) * 100) / 100;
}
/** Fiches les plus proches d'un nom : [{ matricule, nom, score }] (score ≥ seuil), meilleure d'abord */
export function fichesProches(nom, salaries = [], { seuil = 0.75, max = 3 } = {}) {
  return salaries.map((s) => ({ matricule: s.matricule, nom: s.nom, score: similariteNoms(nom, s.nom) }))
    .filter((x) => x.score >= seuil && x.score < 1).sort((a, b) => b.score - a.score).slice(0, max);
}
