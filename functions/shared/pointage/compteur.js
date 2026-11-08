// Compteur de jours travaillés du Pointage (cahier V1.1, JRS-01 à JRS-03, ALT05) et écart avec le planning (NTF-08).
// Décisions de David du 02/11/2026 : un repos confirmé remet le compteur à zéro ; J20 et J22 alertent, sans bloquer.
// Logique pure : ni changement de site, ni nouveau mois, ni changement de camion ne remet le compteur à zéro.
import { CODES_GRILLE, estTravail } from "../planning/grille.js";
import { clePlanning } from "../planning/index.js";

export const SEUIL_PREVENTIF = 20;
export const SEUIL_ALERTE = 22;
const AU_TRAVAIL = ["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"];
const veille = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/**
 * Journées de travail depuis le dernier repos confirmé, jusqu'à `date` incluse (une journée en cours sans réponse ne
 * compte pas). Une journée déclarée compte sans attendre la confirmation ; un repos seulement une fois confirmé remet à
 * zéro. Maladie, congé et « autre » ne comptent pas et ne remettent pas à zéro. Une journée sans donnée ne vaut pas un
 * repos : `incomplet` = le résultat est une borne minimale, comme lorsque le calcul atteint la mise en service (`depuis`).
 */
export function compteurJours(jours = [], date, depuis) {
  const parDate = new Map(jours.map((j) => [j.date, j]));
  const r = { n: 0, debut: null, incomplet: false };
  for (let d = date; d >= depuis; d = veille(d)) {
    const j = parDate.get(d);
    const declaree = ["declaree", "validee"].includes(j?.etat);
    if (j?.situation === "repos" && j.etat === "validee") return r;
    if (declaree && AU_TRAVAIL.includes(j.situation)) { r.n += 1; r.debut = d; } else if (!declaree && d !== date) r.incomplet = true;
  }
  r.incomplet = true;
  return r;
}
export const palierDe = (n) => (n >= SEUIL_ALERTE ? SEUIL_ALERTE : n >= SEUIL_PREVENTIF ? SEUIL_PREVENTIF : 0);

/** NTF-08 : écart entre la situation déclarée et une case remplie du planning ; signalé, sans rien bloquer ni modifier */
export function ecartPlanning(cases, nom, date, situation) {
  const x = cases.get(clePlanning(nom))?.[date];
  if (!x || x.src === "pointage") return null;
  const travaille = estTravail(x.c);
  if (AU_TRAVAIL.includes(situation) && !travaille) return `${CODES_GRILLE[x.c]?.libelle || x.c} au planning`;
  if (["repos", "malade", "conge"].includes(situation) && travaille) return "Travail prévu au planning";
  return null;
}
