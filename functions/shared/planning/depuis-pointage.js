// =============================================================
// Le planning se remplit avec le pointage (décision de David du 08/11/2026) : chaque journée pointée (déclarée ou confirmée)
// remplit la case du jour dans la grille (présent, repos, malade, congé…) avec le site et le camion, et une personne pointée
// qui n'est pas encore au planning y est inscrite d'office avec son site. Une case saisie par la RH n'est jamais remplacée ;
// une case venue du pointage (`src: "pointage"`) suit le pointage. Logique pure (aucune dépendance Firebase).
// =============================================================
import { clePlanning, cleSansOrdre, POSTES_PLANNING } from "./index.js";
import { estTravail } from "./grille.js";

/** Code de la grille pour chaque situation du pointage */
export const CODE_DE_SITUATION = {
  en_fonction_camion: "J", sans_camion: "J", demi_journee: "J", mixte: "J", autre: "J",
  mission: "V", repos: "R", malade: "MA", conge: "C",
};
const LIBELLE_SITUATION = {
  en_fonction_camion: "avec camion", sans_camion: "sans camion", demi_journee: "demi-journée", mixte: "journée mixte", autre: "autre",
  mission: "mission", repos: "repos sur site", malade: "malade", conge: "congé / permission",
};
export const ETATS_REPRIS = ["declaree", "validee"];
export const JOURS_REPRISE = 40;

/** Journée reprise dans le planning ? */
export const journeeReprise = (j) => !!(j?.nom && /^\d{4}-\d{2}-\d{2}$/.test(String(j.date || "")) && ETATS_REPRIS.includes(j.etat) && CODE_DE_SITUATION[j.situation]);

/** Case de la grille d'après une journée du pointage */
export function caseDepuisPointage(j) {
  const c = CODE_DE_SITUATION[j.situation];
  const vehicule = String(j.details?.vehicule || "").toUpperCase().trim();
  return {
    c, s: j.site || "", n: `Pointage : ${LIBELLE_SITUATION[j.situation]}${j.etat === "validee" ? " (confirmé)" : " (à confirmer)"}`,
    ...(vehicule && estTravail(c) ? { e: vehicule } : {}), src: "pointage", etat: j.etat,
  };
}
/** Une case venue du pointage (la RH ne l'a pas saisie) */
export const caseDuPointage = (x) => x?.src === "pointage";

/** Fiche du planning de la personne : même nom, sinon mêmes mots dans un autre ordre (une seule fiche) */
export function ficheDe(fiches, nom) {
  const k = clePlanning(nom);
  const exacte = fiches.find((f) => f.id === k || clePlanning(f.nom) === k);
  if (exacte) return exacte;
  const proches = fiches.filter((f) => cleSansOrdre(f.nom) === cleSansOrdre(nom));
  return proches.length === 1 ? proches[0] : null;
}

/** Poste du planning deviné d'après la fonction du pointage */
export function posteDepuisFonction(fonction) {
  const t = clePlanning(fonction);
  if (/SUPERV/.test(t)) return "superviseur";
  if (/MAINTEN|MECANI|ELECTRI|SOUDE|PNEU/.test(t)) return "maintenancier";
  if (/CONDUC|CHAUFF|OPERATEUR|ENGIN|POIDS LOURD/.test(t)) return "chauffeur";
  return t ? "administratif" : "chauffeur";
}

/** Inscription d'office d'une personne pointée : site et poste de sa dernière journée, début = première journée */
export function inscriptionDepuisPointage(journees) {
  const l = [...journees].sort((a, b) => a.date.localeCompare(b.date));
  const avecSite = l.filter((j) => j.site);
  if (!avecSite.length) return null;
  const derniere = avecSite[avecSite.length - 1];
  const poste = posteDepuisFonction(derniere.fonction);
  return { nom: String(derniere.nom).toUpperCase().trim(), poste: POSTES_PLANNING[poste] ? poste : "chauffeur", site: derniere.site, debut: l[0].date, finPrevue: "", situation: "activite", note: "Inscrit(e) d'office : déjà pointé(e)", origine: "pointage" };
}

/**
 * Cases d'une personne après reprise de ses journées : { jours, ecrits }. Un jour saisi par la RH reste tel quel ;
 * un jour vide ou déjà venu du pointage prend la case du pointage.
 */
export function appliquerPointage(jours, journees) {
  const r = { ...jours }; const ecrits = [];
  for (const j of journees) {
    if (!journeeReprise(j)) continue;
    const avant = r[j.date];
    if (avant && !caseDuPointage(avant)) continue;
    const x = caseDepuisPointage(j);
    if (avant && JSON.stringify({ ...avant, par: undefined, at: undefined }) === JSON.stringify({ ...x, par: undefined, at: undefined })) continue;
    r[j.date] = x; ecrits.push(j.date);
  }
  return { jours: r, ecrits };
}
