// =============================================================
// Pannes par chauffeur (demande du SAF du 29/10/2026) : le chauffeur présent sur le camion est obligatoire à la
// déclaration d'une panne ; le tableau de bord de la Maintenance classe les chauffeurs du plus au moins concerné
// sur la période choisie (jour, semaine, mois). Logique pure.
// =============================================================
import { msDe } from "./tickets.js";

export const PERIODES_PANNES = { jour: "Aujourd'hui", semaine: "Cette semaine", mois: "Ce mois" };

/** Bornes [début, fin[ de la période (Abidjan = UTC) ; la semaine commence le lundi */
export function bornesPeriodePannes(periode, maintenant = Date.now()) {
  const d = new Date(maintenant);
  const minuit = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (periode === "mois") return [Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)];
  if (periode === "semaine") { const debut = minuit - ((d.getUTCDay() + 6) % 7) * 86400000; return [debut, debut + 7 * 86400000]; }
  return [minuit, minuit + 86400000];
}

export const SANS_CHAUFFEUR = "Chauffeur non renseigné";
const cle = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * Pannes de la période regroupées par chauffeur : [{ chauffeur, nombre, pannes }], du plus au moins concerné
 * (à égalité, ordre alphabétique) ; les doublons d'une panne déjà active ne comptent pas ; les pannes sans chauffeur
 * (déclarées avant la règle) sont regroupées à la fin.
 */
export function pannesParChauffeur(entries = [], [debut, fin], { site = "" } = {}) {
  const groupes = new Map();
  for (const e of entries) {
    if (e?.type !== "panne" || e.doublon_de) continue;
    const t = msDe(e.ts);
    if (t == null || t < debut || t >= fin) continue;
    if (site && e.site !== site) continue;
    const nom = cle(e.chauffeur_nom) || SANS_CHAUFFEUR;
    if (!groupes.has(nom)) groupes.set(nom, { chauffeur: nom, nombre: 0, pannes: [] });
    const g = groupes.get(nom);
    g.nombre++;
    g.pannes.push(e);
  }
  return [...groupes.values()]
    .map((g) => ({ ...g, pannes: g.pannes.sort((a, b) => msDe(b.ts) - msDe(a.ts)) }))
    .sort((a, b) => (a.chauffeur === SANS_CHAUFFEUR) - (b.chauffeur === SANS_CHAUFFEUR) || b.nombre - a.nombre || a.chauffeur.localeCompare(b.chauffeur));
}

/** Qui voit le classement : responsable Maintenance, comptabilité (RAF, CAISSE), Direction, support */
export const voitPannesChauffeurs = (s) => !!(s?.support || ["DG", "RAF", "CAISSE"].includes(s?.roleCaisse) || s?.roleMaintenance === "responsable");
