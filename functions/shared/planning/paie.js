// =============================================================
// Synthèse mensuelle de paie (réponse de David du 10/11/2026, option B) : mois civil, synthèse arrêtée le 24
// (les salaires se paient à partir du 25). Les jours du 25 à la fin du mois sont comptés d'après le planning
// prévu à l'arrêt ; l'écart avec ce qui s'est réellement passé est repris sur la paie du mois suivant.
// Récupérée par la RAF et la RH. Logique pure, partagée par l'application et les Cloud Functions.
// Décembre 2026 (consigne de la Direction transmise par la RAF) : paie « du 20 au 20 », payée le 20 ;
// « la synthèse s'arrête la veille de la paie » (David, 10/11/2026) : le 24 jusqu'en novembre, le 19 ensuite.
// Transition : décembre 2026 = du 01/12 au 19/12 (novembre est déjà payé jusqu'au 30) ; puis du 20 du mois précédent au 19.
// =============================================================
import { CODES_GRILLE, joursDuMois, joursEntre } from "./grille.js";

/** Premier mois payé « du 20 au 20 » */
export const MOIS_PAIE_20 = "2026-12";
export const moisPrecedent = (mois) => { const [a, m] = mois.split("-").map(Number); return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7); };
const estTravail = (c) => CODES_GRILLE[c]?.groupe === "travail";
const jour = (mois, j) => `${mois}-${String(j).padStart(2, "0")}`;

/** Période de paie d'un mois : { debut, fin, paie (jour de paie), arret (la veille de la paie) } */
export function periodePaie(mois) {
  if (mois < MOIS_PAIE_20) { const jours = joursDuMois(mois); return { debut: jours[0], fin: jours.at(-1), paie: jour(mois, 25), arret: jour(mois, 24) }; }
  return { debut: mois === MOIS_PAIE_20 ? jour(mois, 1) : jour(moisPrecedent(mois), 20), fin: jour(mois, 19), paie: jour(mois, 20), arret: jour(mois, 19) };
}
/** Jours de la période de paie */
export const joursPaie = (mois) => { const p = periodePaie(mois); return joursEntre(p.debut, p.fin); };
export const arretPaie = (mois) => periodePaie(mois).arret;

/** Présence, repos, congés… sur les jours de la période de paie */
export function synthesePeriode(jours, mois) {
  const r = { presence: 0, repos: 0, conge: 0, permission: 0, maladie: 0, absence: 0, nonPlanifies: 0 };
  for (const d of joursPaie(mois)) {
    const g = CODES_GRILLE[jours[d]?.c]?.groupe;
    if (!g) r.nonPlanifies++;
    else if (g === "travail") r.presence++;
    else if (g in r) r[g]++;
  }
  return r;
}

/** La synthèse d'un mois peut être arrêtée à partir du 24, et jusqu'à la fin du mois suivant */
export function peutArreter(mois, aujourdhui) {
  if (aujourdhui < arretPaie(mois)) return `La synthèse de ${mois.split("-").reverse().join("/")} s'arrête la veille de la paie, à partir du ${arretPaie(mois).split("-").reverse().join("/")}.`;
  if (aujourdhui.slice(0, 7) > moisSuivant(mois)) return "Ce mois est clos : sa synthèse ne se modifie plus.";
  return null;
}
export const moisSuivant = (mois) => { const [a, m] = mois.split("-").map(Number); return new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 7); };

/** Jours de la période après l'arrêt, avec le code prévu à l'arrêt ({ date: code | "" }) */
export function prevusApresArret(jours, mois) {
  const r = {};
  for (const d of joursPaie(mois)) if (d > arretPaie(mois)) r[d] = jours[d]?.c || "";
  return r;
}

/** Écart du mois précédent pour une personne : jours de travail réels − jours de travail prévus à l'arrêt (après l'arrêt) */
export function ecartApresArret(prevus, jours) {
  const detail = [];
  let ecart = 0;
  for (const [d, prevu] of Object.entries(prevus || {}).sort()) {
    const reel = jours[d]?.c || "";
    const n = (estTravail(reel) ? 1 : 0) - (estTravail(prevu) ? 1 : 0);
    if (reel !== prevu) detail.push({ date: d, prevu, reel });
    ecart += n;
  }
  return { ecart, detail };
}

/**
 * Lignes de la synthèse arrêtée.
 * personnes : [{ cle, nom, poste, site }] ; casesDe(cle) → { date: case } (mois et mois précédent) ;
 * precedente : synthèse arrêtée du mois précédent (ou null).
 */
export function lignesSynthese(personnes, casesDe, mois, precedente = null) {
  const prec = new Map((precedente?.lignes || []).map((l) => [l.cle, l]));
  const vues = new Set();
  const lignes = [];
  const ajouter = (p) => {
    if (vues.has(p.cle)) return;
    vues.add(p.cle);
    const jours = casesDe(p.cle);
    const s = synthesePeriode(jours, mois);
    const avant = prec.get(p.cle);
    const { ecart, detail } = avant ? ecartApresArret(avant.prevus, jours) : { ecart: 0, detail: [] };
    const prevus = prevusApresArret(jours, mois);
    const travailPrevu = Object.values(prevus).filter(estTravail).length;
    if (!s.presence && !ecart && !s.repos && !s.conge && !s.permission && !s.maladie && !s.absence) return;
    lignes.push({ cle: p.cle, nom: p.nom, poste: p.poste || "", site: p.site || "", s, presencePrevue: travailPrevu, prevus,
      ecartPrecedent: ecart, detailEcart: detail, aPayer: Math.max(0, s.presence + ecart) });
  };
  personnes.forEach(ajouter);
  for (const l of precedente?.lignes || []) ajouter({ cle: l.cle, nom: l.nom, poste: l.poste, site: l.site });
  return lignes.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export const COLONNES_PAIE = ["Nom", "Poste", "Site d'affectation", "Jours de présence de la période", "dont prévus après l'arrêt", "Écart du mois précédent", "Jours à payer", "Repos", "Congés", "Permissions", "Maladie", "Absences"];
/** Fichier de la synthèse arrêtée (tableur français : point-virgule) */
export function csvSynthesePaie(lignes) {
  const champ = (v) => { const t = String(v ?? ""); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return [COLONNES_PAIE, ...lignes.map((l) => [l.nom, l.poste, l.site, l.s.presence, l.presencePrevue, l.ecartPrecedent, l.aPayer, l.s.repos, l.s.conge, l.s.permission, l.s.maladie, l.s.absence])]
    .map((x) => x.map(champ).join(";")).join("\r\n");
}
