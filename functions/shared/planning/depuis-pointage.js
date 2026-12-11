// =============================================================
// Le planning se remplit avec le pointage (décisions de David du 08/11/2026) : jours passés = pointage confirmé par les
// superviseurs ; jours à venir = ce que la RH a planifié. Une journée confirmée remplit la case du jour (présent, repos,
// malade, congé…) avec le site et le camion, À LA PLACE de ce que la RH avait prévu, gardé dans `prevu` pour voir l'écart.
// Si la journée n'est plus confirmée (retournée), le prévu de la RH revient. Une personne pointée qui n'est pas au planning
// y est inscrite d'office avec son site. Logique pure (aucune dépendance Firebase).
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
export const ETATS_REPRIS = ["validee"];
export const JOURS_REPRISE = 40;

/** Journée reprise dans le planning ? */
export const journeeReprise = (j) => !!(j?.nom && /^\d{4}-\d{2}-\d{2}$/.test(String(j.date || "")) && ETATS_REPRIS.includes(j.etat) && CODE_DE_SITUATION[j.situation]);

/** Case de la grille d'après une journée du pointage */
export function caseDepuisPointage(j) {
  const c = CODE_DE_SITUATION[j.situation];
  const vehicule = String(j.details?.vehicule || "").toUpperCase().trim();
  return {
    c, s: j.site || "", n: `Pointage confirmé : ${LIBELLE_SITUATION[j.situation]}`,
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
  if (/BACHE/.test(t)) return "bacheur";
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

const sansTrace = (x) => JSON.stringify({ ...x, par: undefined, at: undefined });
/** Ce que la RH avait prévu ce jour-là (sans trace d'auteur) */
const prevuDe = (avant) => {
  if (!avant) return null;
  if (caseDuPointage(avant)) return avant.prevu?.c ? avant.prevu : null;
  if (!avant.c) return null; // reste vide (trace seule) : rien de prévu
  const { c, s = "", n = "", e } = avant;
  return { c, s, n, ...(e ? { e } : {}), ...(avant.par ? { par: avant.par } : {}) };
};

/**
 * Cases d'une personne après reprise de ses journées : { jours, ecrits }. Journée confirmée → case du pointage (le prévu de
 * la RH gardé dans `prevu`) ; case du pointage dont la journée n'est plus confirmée → le prévu de la RH revient (ou rien).
 */
export function appliquerPointage(jours, journees) {
  const r = { ...jours }; const ecrits = [];
  // Une personne peut avoir deux journées le même jour (deux entrées au pointage) : la confirmée l'emporte
  const parDate = new Map();
  for (const j of journees) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(j?.date || ""))) continue;
    if (!parDate.has(j.date) || (journeeReprise(j) && !journeeReprise(parDate.get(j.date)))) parDate.set(j.date, j);
  }
  for (const j of parDate.values()) {
    const avant = r[j.date];
    if (journeeReprise(j)) {
      const prevu = prevuDe(avant);
      const x = { ...caseDepuisPointage(j), ...(prevu ? { prevu } : {}) };
      if (avant && sansTrace(avant) === sansTrace(x)) continue;
      r[j.date] = x; ecrits.push(j.date);
    } else if (caseDuPointage(avant)) {
      if (avant.prevu?.c) r[j.date] = avant.prevu; else delete r[j.date];
      ecrits.push(j.date);
    } else if (avant && !avant.c) {
      delete r[j.date]; ecrits.push(j.date); // reste vide d'une ancienne reprise
    }
  }
  return { jours: r, ecrits };
}
