// Outils communs du module Caisse (formatage, normalisation, dates).

/** Texte normalisé pour les comparaisons : minuscules, sans accents, espaces simplifiés */
export const norm = (s) =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * Recherche dans une liste (demande du SAF du 14/10/2026) : sans majuscules ni accents, au début ou au milieu,
 * plusieurs mots (« camara mama »), plaques sans tirets ni espaces (« 1234 » trouve « AB-1234-CI »).
 * option = { libelle, detail?, cherche? }
 */
const compact = (s) => norm(s).replace(/[^a-z0-9]/g, "");
export function correspondRecherche(option, recherche) {
  const texte = norm([option?.libelle, option?.detail, option?.cherche].filter(Boolean).join(" "));
  return norm(recherche).split(" ").filter(Boolean).every((m) => texte.includes(m) || compact(texte).includes(compact(m)));
}

/** Date AAAA-MM-JJ décalée de n jours */
export const decalerJours = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export const pad = (n, l = 2) => String(n).padStart(l, "0");

/** Montant en FCFA : « 150 000 F » (argent en entiers) */
export const formatF = (n) => {
  const v = Math.round(Number(n) || 0);
  return v.toLocaleString("fr-FR").replace(/[  ]/g, " ") + " F";
};

/** AAAA-MM-JJ → JJ/MM/AAAA */
export const formatDate = (iso) => {
  if (!iso) return "";
  const p = String(iso).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso);
};

/** Date du jour (heure locale) au format AAAA-MM-JJ */
export const aujourdhui = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Mois (AAAA-MM) d'une date AAAA-MM-JJ */
export const moisDe = (date) => String(date || "").slice(0, 7);

/** Décale un mois AAAA-MM de `delta` mois */
export const decalerMois = (ym, delta) => {
  let [y, m] = ym.split("-").map(Number);
  m += delta;
  while (m < 1) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  return `${y}-${pad(m)}`;
};

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const libelleMois = (ym) => {
  const [y, m] = ym.split("-");
  return `${MOIS[Number(m) - 1]} ${y}`;
};
