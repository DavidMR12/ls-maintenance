// Outils communs du module Caisse (formatage, normalisation, dates).

/** Texte normalisé pour les comparaisons : minuscules, sans accents, espaces simplifiés */
export const norm = (s) =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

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
