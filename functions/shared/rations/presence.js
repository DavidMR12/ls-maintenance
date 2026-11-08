// =============================================================
// Rations et plats de la Caisse : pointage confirmé exigé (processus de Mme SOULAMA, décision de David du 08/11/2026).
// 1. la RH planifie la personne sur le site (module Planning) ;
// 2. le superviseur la pointe et confirme sa journée (module Pointage) : il atteste qu'elle est là ;
// 3. alors seulement une demande de ration ou de plat peut être faite pour elle, ce jour-là, sur ce site.
// Sans planning ni pointage confirmé, la demande est impossible. Logique pure (aucune dépendance Firebase).
// =============================================================
import { nourrituresDatees } from "../planning/grille.js";
import { cleSansOrdre } from "../planning/index.js";
import { SITE_SIEGE, HORS_SITE } from "./index.js";

/** Natures de la Caisse soumises au pointage confirmé : ration et plat (repas) */
export const TYPES_PRESENCE = ["ration", "repas"];
export const exigePresence = (type) => TYPES_PRESENCE.includes(type);
/** Situations qui ne se rattachent pas à un seul site (deux sites, déplacement) : le site n'est pas comparé */
const SANS_SITE_UNIQUE = ["mixte", "mission"];

const jourValide = (j) => /^\d{4}-\d{2}-\d{2}$/.test(String(j || ""));
/** Clé nom + date, quel que soit l'ordre des mots du nom */
export const clePresence = (nom, date) => `${date}|${cleSansOrdre(nom)}`;

/** Personnes nourries par la demande avec leur jour (ration et plat seulement) */
export const nourrituresAPointer = (d) => (exigePresence(d?.type) ? nourrituresDatees(d) : []);
/** Jours à vérifier dans le pointage (30 au plus : limite d'une requête) */
export const datesAPointer = (d) => [...new Set(nourrituresAPointer(d).map((x) => x.date).filter(jourValide))].sort().slice(0, 30);

/** Index des journées du pointage par nom et date ; une journée confirmée l'emporte sur une autre du même nom */
export function indexPresences(jours = []) {
  const m = new Map();
  for (const j of jours) {
    if (!j?.nom || !jourValide(j.date)) continue;
    const k = clePresence(j.nom, j.date);
    if (!m.has(k) || (j.etat === "validee" && m.get(k).etat !== "validee")) m.set(k, j);
  }
  return m;
}

/**
 * Présence d'une journée du pointage : { ok, libelle }. Confirmée par le responsable, présente (ni congé, ni malade hors site,
 * ni au siège) et, si la demande porte des sites, pointée sur l'un d'eux.
 */
export function presenceNourriture(j, sitesDemande = []) {
  if (!j || !j.situation || j.etat === "attendu") return { ok: false, libelle: "pas pointé(e) ce jour" };
  if (j.etat !== "validee") return { ok: false, libelle: "pointage pas encore confirmé par le superviseur" };
  if (j.situation === "conge") return { ok: false, libelle: "en congé ou permission au pointage" };
  if (j.situation === "malade" && (!j.site || j.site === HORS_SITE)) return { ok: false, libelle: "malade hors site au pointage" };
  if (j.site === SITE_SIEGE) return { ok: false, libelle: "pointé(e) au siège" };
  const sites = (sitesDemande || []).filter(Boolean);
  if (sites.length && j.site && !SANS_SITE_UNIQUE.includes(j.situation) && !sites.includes(j.site)) return { ok: false, libelle: `pointé(e) à ${j.site}` };
  return { ok: true, libelle: "" };
}

const sitesDe = (d) => (Array.isArray(d?.sites) && d.sites.length ? d.sites : d?.site ? String(d.site).split(",").map((s) => s.trim()) : []).filter(Boolean);

/**
 * Personnes de la demande sans pointage confirmé : [{ nom, date, libelle }].
 * `engages` : clés `clePresence` des journées déjà payées par un lot de rations du Pointage (pas deux fois).
 */
export function refusPresence(d, index = new Map(), engages = new Set()) {
  const sites = sitesDe(d);
  const r = [];
  for (const x of nourrituresAPointer(d)) {
    if (!jourValide(x.date)) { r.push({ ...x, libelle: "date à indiquer" }); continue; }
    const k = clePresence(x.nom, x.date);
    const p = presenceNourriture(index.get(k), sites);
    if (!p.ok) r.push({ ...x, libelle: p.libelle });
    else if (engages.has(k)) r.push({ ...x, libelle: "journée déjà dans un lot de rations du Pointage" });
  }
  return r;
}

/** Personnes proposées pour une ration ou un plat ce jour-là : pointées et confirmées (sur les sites de la demande) */
export function presentsLe(personnes = [], index = new Map(), date, sitesDemande = [], engages = new Set()) {
  if (!jourValide(date)) return [];
  return personnes.filter((p) => {
    const k = clePresence(p.nom, date);
    return presenceNourriture(index.get(k), sitesDemande).ok && !engages.has(k);
  });
}

const ligne = (x) => `${x.nom}${x.date && jourValide(x.date) ? ` le ${x.date.split("-").reverse().join("/")}` : ""} (${x.libelle})`;
export const listeRefusPresence = (refus) => refus.map(ligne).join(", ");
export const texteRefusPresence = (refus) =>
  `Ration ou plat impossible sans pointage confirmé : ${listeRefusPresence(refus)}. La RH planifie la personne, le superviseur la pointe et confirme sa journée, puis la demande peut être faite.`;
