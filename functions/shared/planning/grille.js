// =============================================================
// Grille du planning, jour par jour (dossier RH du 31/10/2026, repris dans le module Planning v147).
// Décisions de David du 31/10/2026 : seule la RH saisit ; la paie se base sur le jour de présence, jamais sur les heures
// (ni heures ni heures supplémentaires ici). Règle LS : jamais plus de 22 jours de travail d'affilée.
// Une personne a un jeu de cases { "AAAA-MM-JJ": { c, s, n } } : code, site (vide = site d'affectation), note.
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { clePlanning, MESSAGE_NON_INSCRIT, TYPES_NOURRITURE } from "./index.js";

export const MAX_JOURS_AFFILEE = 22;
export const EFFACER = "EFFACER";
/** groupe : travail (jour de présence), repos, conge, permission, maladie, absence */
export const CODES_GRILLE = {
  J: { libelle: "Poste de jour", groupe: "travail", classe: "bg-emerald-100 text-emerald-900" },
  N: { libelle: "Poste de nuit", groupe: "travail", classe: "bg-indigo-100 text-indigo-900" },
  V: { libelle: "En voyage / mission", groupe: "travail", classe: "bg-sky-100 text-sky-900" },
  M: { libelle: "Maintenance / garage", groupe: "travail", classe: "bg-orange-100 text-orange-900" },
  B: { libelle: "Base Abidjan / attente", groupe: "travail", classe: "bg-teal-100 text-teal-900" },
  F: { libelle: "Formation", groupe: "travail", classe: "bg-violet-100 text-violet-900" },
  R: { libelle: "Repos / récupération", groupe: "repos", classe: "bg-slate-200 text-slate-700" },
  C: { libelle: "Congé", groupe: "conge", classe: "bg-yellow-100 text-yellow-900" },
  P: { libelle: "Permission", groupe: "permission", classe: "bg-lime-100 text-lime-900" },
  MA: { libelle: "Maladie", groupe: "maladie", classe: "bg-pink-100 text-pink-900" },
  AB: { libelle: "Absent non justifié", groupe: "absence", classe: "bg-red-200 text-red-900" },
};
export const estTravail = (c) => CODES_GRILLE[c]?.groupe === "travail";

const texte = (s, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const jourValide = (j) => /^\d{4}-\d{2}-\d{2}$/.test(String(j || "")) && !Number.isNaN(Date.parse(`${j}T00:00:00Z`));
export const ajouterJours = (j, n) => new Date(Date.parse(`${j}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export function joursEntre(du, au) {
  const r = [];
  for (let d = du; d <= au; d = ajouterJours(d, 1)) r.push(d);
  return r;
}
export const joursDuMois = (mois) => {
  const [a, m] = mois.split("-").map(Number);
  return joursEntre(`${mois}-01`, `${mois}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`);
};
/** Mois à relire pour contrôler la règle : une série peut venir du mois d'avant ou continuer le mois d'après */
export function moisAutour(du, au) {
  const m = joursEntre(ajouterJours(du, -MAX_JOURS_AFFILEE), ajouterJours(au, MAX_JOURS_AFFILEE)).map((j) => j.slice(0, 7));
  return [...new Set(m)];
}

export const MAX_PERSONNES_SAISIE = 200;
export const MAX_JOURS_SAISIE = 31;
export function nettoyerSaisie(v = {}) {
  const r = v.rotation;
  return {
    cles: [...new Set((Array.isArray(v.cles) ? v.cles : []).map(clePlanning).filter(Boolean))],
    du: jourValide(v.du) ? v.du : "", au: jourValide(v.au) ? v.au : "",
    code: CODES_GRILLE[v.code] || v.code === EFFACER ? v.code : "", site: texte(v.site, 60), note: texte(v.note, 200),
    rotation: r ? { travail: Math.floor(Number(r.travail)) || 0, repos: Math.floor(Number(r.repos)) || 0 } : null,
    ecraser: v.ecraser !== false, placerRepos: v.placerRepos === true,
  };
}
/** Message d'erreur, ou "" */
export function controlerSaisie(s) {
  if (!s.cles.length) return "Choisir au moins une personne.";
  if (s.cles.length > MAX_PERSONNES_SAISIE) return `${MAX_PERSONNES_SAISIE} personnes au maximum par saisie.`;
  if (!s.code) return "Choisir un code.";
  if (!s.du || !s.au) return "Indiquer les dates.";
  if (s.au < s.du) return "La date de fin est avant la date de début.";
  if (joursEntre(s.du, s.au).length > MAX_JOURS_SAISIE) return `${MAX_JOURS_SAISIE} jours au maximum par saisie.`;
  if (s.rotation) {
    if (!estTravail(s.code)) return "Une rotation demande un code de travail.";
    if (s.rotation.travail < 1 || s.rotation.repos < 1) return "Rotation : indiquer les jours de travail et de repos.";
    if (s.rotation.travail > MAX_JOURS_AFFILEE) return `Rotation refusée : ${MAX_JOURS_AFFILEE} jours de travail d'affilée au maximum.`;
  }
  return "";
}
/** Cases demandées, jour par jour : [{ date, case }] (case nulle = effacer) */
export function casesDeSaisie(s) {
  return joursEntre(s.du, s.au).map((date, i) => {
    if (s.code === EFFACER) return { date, case: null };
    const repos = s.rotation && i % (s.rotation.travail + s.rotation.repos) >= s.rotation.travail;
    return { date, case: repos ? { c: "R", s: "", n: s.note } : { c: s.code, s: s.site, n: s.note } };
  });
}
/** Applique les cases ; sans `ecraser`, les jours déjà planifiés ne changent pas. Renvoie { jours, ecrits } */
export function appliquerCases(jours, cases, { ecraser = true } = {}) {
  const r = { ...jours }; const ecrits = [];
  for (const x of cases) {
    if (!ecraser && r[x.date]) continue;
    if (x.case) r[x.date] = x.case; else delete r[x.date];
    ecrits.push(x.date);
  }
  return { jours: r, ecrits };
}

/** Séries de jours de travail d'affilée */
function series(jours) {
  const dates = Object.keys(jours).filter((d) => estTravail(jours[d]?.c)).sort();
  const res = [];
  for (const d of dates) {
    const s = res[res.length - 1];
    if (s && ajouterJours(s[s.length - 1], 1) === d) s.push(d); else res.push([d]);
  }
  return res;
}
/**
 * Date du jour de trop (le 23e) d'une série qui contient un jour saisi, ou null.
 * Une série trop longue déjà présente et non touchée n'empêche pas de saisir ; un repos n'est donc jamais refusé.
 */
export function depassement(jours, ecrits, limite = MAX_JOURS_AFFILEE) {
  const saisis = new Set(ecrits);
  const s = series(jours).find((x) => x.length > limite && x.some((d) => saisis.has(d)));
  return s ? s[limite] : null;
}
/** Pose un repos à chaque jour de trop ; le reste de la saisie est gardé. Renvoie { jours, poses } */
export function placerReposObligatoires(jours, ecrits, limite = MAX_JOURS_AFFILEE) {
  const r = { ...jours }; const poses = [];
  for (let d = depassement(r, ecrits, limite); d; d = depassement(r, ecrits, limite)) {
    r[d] = { c: "R", s: "", n: "Repos obligatoire (22 jours d'affilée)", auto: true };
    poses.push(d);
  }
  return { jours: r, poses };
}
/** Nombre de jours de travail d'affilée à la fin de cette date */
export function serieA(jours, date) {
  let n = 0;
  for (let d = date; estTravail(jours[d]?.c); d = ajouterJours(d, -1)) n++;
  return n;
}

/** Synthèse du mois en jours : la paie se base sur les jours de présence (`presence`) */
export function syntheseMois(jours, mois, siteAffectation = "") {
  const r = { presence: 0, repos: 0, conge: 0, permission: 0, maladie: 0, absence: 0, nonPlanifies: 0, surSite: {} };
  for (const d of joursDuMois(mois)) {
    const x = jours[d];
    const g = CODES_GRILLE[x?.c]?.groupe;
    if (!g) { r.nonPlanifies++; continue; }
    if (g === "travail") {
      r.presence++;
      const site = x.s || siteAffectation || "—";
      r.surSite[site] = (r.surSite[site] || 0) + 1;
    } else r[g]++;
  }
  r.plusLongueSerie = Math.max(0, ...series(jours).map((s) => s.filter((d) => d.startsWith(mois)).length && s.length));
  return r;
}

/** Cases d'une personne à partir de ses documents de mois { mois, j: { JJ: case } } */
export function joursDesLignes(lignes = []) {
  const r = {};
  for (const l of lignes) for (const [jj, x] of Object.entries(l?.j || {})) r[`${l.mois}-${jj}`] = x;
  return r;
}
/** Répartit les cases d'une personne par mois : { "AAAA-MM": { JJ: case } } */
export function lignesParMois(jours, mois) {
  const r = Object.fromEntries(mois.map((m) => [m, {}]));
  for (const [d, x] of Object.entries(jours)) { const m = d.slice(0, 7); if (r[m]) r[m][d.slice(8)] = x; }
  return r;
}
/** Cases de chaque personne : Map clé → { "AAAA-MM-JJ": case } */
export function casesParPersonne(lignes = []) {
  const m = new Map();
  for (const l of lignes) m.set(l.cle, { ...(m.get(l.cle) || {}), ...joursDesLignes([l]) });
  return m;
}
/**
 * Le calendrier commande le pointage et les rations (décision de David du 31/10/2026) : une case remplie décide (travail ou
 * non) ; un jour vide retombe sur la fiche, pour que personne ne soit bloqué par un calendrier pas encore rempli.
 * `situation` : pointage = la fiche doit être « en activité » ; sinon la seule inscription suffit.
 */
export function droitDuJour(index, cases, nom, date, { situation = false } = {}) {
  const cle = clePlanning(nom);
  const fiche = index.get(cle);
  if (!fiche) return { ok: false, libelle: MESSAGE_NON_INSCRIT };
  const x = cases.get(cle)?.[date];
  if (x) return { ok: estTravail(x.c), libelle: `${CODES_GRILLE[x.c]?.libelle || x.c} au planning` };
  if (situation && fiche.situation !== "activite") return { ok: false, libelle: "En repos" };
  return { ok: true, libelle: "" };
}
/** Personnes nourries avec le jour concerné : date de la ligne, sinon date de la demande */
export function nourrituresDatees(d) {
  if (!TYPES_NOURRITURE.includes(d?.type)) return [];
  const r = [];
  for (const l of Array.isArray(d.lignes) ? d.lignes : []) {
    if (!l?.benef || (d.type === "transport_admin" && !/ration/i.test(l.nature || ""))) continue;
    r.push({ nom: String(l.benef).toUpperCase().trim(), date: l.date || d.date || "" });
  }
  const deja = new Set(r.map((x) => x.nom));
  const autres = d.type === "ration" ? d.beneficiaires || [] : d.type === "repas" ? (d.groupe || []).map((g) => g?.nom) : [];
  for (const n of autres) {
    const nom = String(n || "").toUpperCase().trim();
    if (nom && !deja.has(nom)) r.push({ nom, date: d.date || "" });
  }
  return r;
}
/** Nourritures sans droit : [{ nom, date, libelle }] */
export function refusNourriture(d, index, cases) {
  return nourrituresDatees(d).map((x) => ({ ...x, ...droitDuJour(index, cases, x.nom, x.date) })).filter((x) => !x.ok);
}
export const moisDesNourritures = (d) => [...new Set(nourrituresDatees(d).map((x) => String(x.date).slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))];
const ligneRefus = (x) => `${x.nom}${x.date ? ` le ${x.date.split("-").reverse().join("/")}` : ""} (${x.libelle})`;
export const listeRefusNourriture = (refus) => refus.map(ligneRefus).join(", ");
export const texteRefusNourriture = (refus) => `Pas de droit à la nourriture selon le planning : ${listeRefusNourriture(refus)}. Voir la chargée RH.`;

export const COLONNES_PRESENCE = ["Nom", "Poste", "Site d'affectation", "Jours de présence", "Repos", "Congés", "Permissions", "Maladie", "Absences", "Non planifiés", "Plus longue série"];
/** Fichier pour la paie (tableur français : séparateur point-virgule) */
export function csvPresence(lignes) {
  const champ = (v) => { const t = String(v ?? ""); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return [COLONNES_PRESENCE, ...lignes.map((l) => [l.nom, l.poste, l.site, l.s.presence, l.s.repos, l.s.conge, l.s.permission, l.s.maladie, l.s.absence, l.s.nonPlanifies, l.s.plusLongueSerie])]
    .map((x) => x.map(champ).join(";")).join("\r\n");
}
