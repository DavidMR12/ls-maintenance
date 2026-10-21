// =============================================================
// Formation du 19/10/2026 — point 18 (demande de Mme Olivia, service RH) : signalements, demandes d'explication,
// maladie (descente du site) et courriers (demandes d'explication, lettres d'avertissement) comptés par personne.
// Droits (décision de David du 21/10/2026) : émettent les responsables et le coordinateur des Opérations, les
// superviseurs de site, les dispatcheurs, la Maintenance (responsable), la Direction et le support ; lisent et
// traitent les gestionnaires RH (RAF, Direction, habilités RH) ; l'émetteur voit seulement ce qu'il a émis.
// Logique pure (aucune dépendance Firebase), importée par l'application et par les fonctions.
// =============================================================
import { estChauffeur } from "../operations/index.js";

/** Ce que les Opérations envoient aux RH */
export const SORTES_SIGNALEMENT = {
  signalement: { libelle: "Signalement", icone: "🚩", aide: "Chauffeur ou agent qui ne respecte pas les règles, ou absence constatée par les Opérations." },
  explication: { libelle: "Demande d'explication", icone: "✉️", aide: "Demande d'explication établie dans l'application, reçue directement par le service RH." },
  maladie: { libelle: "Maladie (descente du site)", icone: "🤒", aide: "Chauffeur ou agent malade qui doit descendre du site : le service RH est prévenu tout de suite." },
};
export const MOTIFS_SIGNALEMENT = ["Non-respect des règles", "Absence constatée", "Retard", "Comportement", "Sécurité / HSE", "Conduite / véhicule", "Autre"];
export const STATUTS_SIGNALEMENT = {
  recu: { libelle: "Reçu par les RH", couleur: "bg-amber-100 text-amber-900" },
  en_cours: { libelle: "En cours de traitement", couleur: "bg-ls-blue-50 text-ls-blue-800" },
  clos: { libelle: "Clos", couleur: "bg-emerald-100 text-emerald-800" },
};

/** Courriers conservés dans l'onglet RH (point 18 d) */
export const SORTES_COURRIER = {
  explication: { libelle: "Demande d'explication", court: "Explications" },
  avertissement: { libelle: "Lettre d'avertissement", court: "Avertissements" },
};
export const STATUTS_COURRIER = {
  emise: { libelle: "Émise — réponse attendue", couleur: "bg-amber-100 text-amber-900" },
  repondue: { libelle: "Réponse reçue", couleur: "bg-ls-blue-50 text-ls-blue-800" },
  remise: { libelle: "Remise à l'agent", couleur: "bg-ls-blue-50 text-ls-blue-800" },
  close: { libelle: "Classée", couleur: "bg-emerald-100 text-emerald-800" },
};

/** Chauffeurs / conducteurs d'engins, personnel administratif, autres (comptage des courriers par population) */
export const POPULATIONS = { conducteurs: "Chauffeurs et conducteurs", administratif: "Personnel administratif", autres: "Autre personnel" };
export function populationDe(p) {
  if (!p) return "autres";
  if (estChauffeur(p)) return "conducteurs";
  if (/ADMINISTRATION/i.test(p.categorie || "")) return "administratif";
  return "autres";
}

const contient = (liste, uid) => (liste || []).some((x) => x?.uid === uid);
/** Qui émet un signalement, une demande d'explication ou une déclaration de maladie */
export function peutSignalerRH(u, cfgOps = {}) {
  if (!u?.uid) return false;
  if (u.support === true || (u.roleCaisse || u.c) === "DG") return true;
  if (u.roleMaintenance === "responsable" || u.m === "responsable") return true;
  return ["responsables", "coordinateurs", "superviseurs", "dispatcheurs", "maintenance"].some((k) => contient(cfgOps[k], u.uid));
}

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const long = (s, max = 3000) => String(s ?? "").replace(/[ \t]+/g, " ").trim().slice(0, max);

/** Signalement nettoyé (la personne est relue par le serveur dans la liste du personnel) */
export function nettoyerSignalement(v = {}) {
  const sorte = SORTES_SIGNALEMENT[v.sorte] ? v.sorte : "";
  return {
    sorte,
    cle: texte(v.cle, 90),
    site: texte(v.site, 60),
    date: texte(v.date, 10),
    motif: sorte === "maladie" ? "Maladie" : texte(v.motif, 80),
    precision: texte(v.precision, 120),
    description: long(v.description),
    descente: sorte === "maladie" ? v.descente !== false : undefined,
  };
}

/** Message d'erreur, ou "" */
export function controlerSignalement(s, { aujourdhui = new Date().toISOString().slice(0, 10) } = {}) {
  if (!s.sorte) return "Choisir : signalement, demande d'explication ou maladie.";
  if (!s.cle) return "Choisir la personne concernée.";
  if (!s.site) return "Indiquer le site.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date) || s.date > aujourdhui) return "Date des faits invalide (pas dans le futur).";
  if (s.sorte !== "maladie" && !s.motif) return "Choisir le motif.";
  if (s.motif === "Autre" && s.precision.length < 3) return "Préciser le motif.";
  if (s.description.length < 10) return s.sorte === "maladie" ? "Décrire la situation (symptômes, besoin de descendre du site…)." : "Décrire les faits (au moins 10 caractères).";
  return "";
}

/** Courrier saisi par les RH (demande d'explication ou lettre d'avertissement) */
export function nettoyerCourrier(v = {}) {
  return {
    sorte: SORTES_COURRIER[v.sorte] ? v.sorte : "",
    cle: texte(v.cle, 90),
    date: texte(v.date, 10),
    objet: texte(v.objet, 200),
    texte: long(v.texte, 6000),
    signalementId: texte(v.signalementId, 60) || null,
  };
}
export function controlerCourrier(c, { aujourdhui = new Date().toISOString().slice(0, 10) } = {}) {
  if (!c.sorte) return "Choisir : demande d'explication ou lettre d'avertissement.";
  if (!c.cle) return "Choisir la personne concernée.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || c.date > aujourdhui) return "Date du courrier invalide.";
  if (c.objet.length < 4) return "Indiquer l'objet du courrier.";
  return "";
}

/**
 * Nombre de courriers par personne (point 18 d) : demandes d'explication et lettres d'avertissement, hors courriers
 * annulés ; `annee` facultative (AAAA). Trié du plus grand nombre de lettres d'avertissement au plus petit.
 */
export function compteursCourriers(courriers = [], { annee = "" } = {}) {
  const par = new Map();
  for (const c of courriers) {
    if (c.annule || !SORTES_COURRIER[c.sorte]) continue;
    if (annee && !String(c.date || "").startsWith(annee)) continue;
    const k = c.personne?.cle || c.personne?.nom;
    if (!k) continue;
    if (!par.has(k)) par.set(k, { cle: k, nom: c.personne.nom, poste: c.personne.poste || "", population: c.personne.population || populationDe(c.personne), explication: 0, avertissement: 0, dernier: "" });
    const x = par.get(k);
    x[c.sorte]++;
    if (String(c.date) > x.dernier) x.dernier = String(c.date);
  }
  return [...par.values()].sort((a, b) => b.avertissement - a.avertissement || b.explication - a.explication || a.nom.localeCompare(b.nom));
}

/** Totaux par population (chauffeurs, administratif, autres) */
export function totauxParPopulation(compteurs = []) {
  const t = Object.fromEntries(Object.keys(POPULATIONS).map((k) => [k, { personnes: 0, explication: 0, avertissement: 0 }]));
  for (const c of compteurs) {
    const x = t[c.population] || t.autres;
    x.personnes++; x.explication += c.explication; x.avertissement += c.avertissement;
  }
  return t;
}
