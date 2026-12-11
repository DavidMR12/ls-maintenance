// =============================================================
// Module Planning : rotation du personnel sur les sites (demande du SAF du 29/10/2026, point 1).
// Deux rubriques : (a) chauffeurs, maintenanciers, superviseurs de site — en activité (affecté à un site) ou en repos ;
// (b) personnel administratif sur site. Une personne doit d'abord être inscrite au planning pour être pointée sur le
// site et avoir droit à la nourriture (rations, plats). Tenu par la chargée RH seule, Mme YTE FATIMAH KPILE (dite
// Mme SORO, réponse de David du 29/10/2026) ; le blocage s'active par un interrupteur de la Direction.
// Logique pure (aucune dépendance Firebase).
// =============================================================

export const POSTES_PLANNING = { chauffeur: "Chauffeur", maintenancier: "Maintenancier", superviseur: "Superviseur site", bacheur: "Bâcheur", administratif: "Personnel administratif" };
export const RUBRIQUES_PLANNING = {
  terrain: { libelle: "Chauffeurs, maintenanciers, superviseurs site et bâcheurs", postes: ["chauffeur", "maintenancier", "superviseur", "bacheur"] },
  administratif: { libelle: "Personnel administratif sur site", postes: ["administratif"] },
};
export const rubriqueDe = (poste) => (poste === "administratif" ? "administratif" : "terrain");
export const SITUATIONS_PLANNING = { activite: "En activité", repos: "En repos" };
export const MESSAGE_NON_INSCRIT = "Personne non inscrite au planning";
/** Gestionnaires du planning, reconnues par leur nom (demande de David du 02/11/2026) ; la Direction peut en désigner une de plus */
export const GESTIONNAIRES_PLANNING_DEFAUT = ["YTE FATIMAH KPILE", "KONE TILOKENI", "TANO AXELLE MARIE-ANDREE"];

export const clePlanning = (nom) => String(nom || "").split(" (")[0].toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
/** Même personne quel que soit l'ordre des mots (« KONATE OUMAR » = « OUMAR KONATE », 08/11/2026) */
export const cleSansOrdre = (nom) => clePlanning(nom).split(" ").filter(Boolean).sort().join(" ");
/** Fiche d'une personne dans l'index : même nom, sinon mêmes mots dans un autre ordre (une seule fiche) */
export function ficheIndex(index, nom) {
  const exacte = index.get(clePlanning(nom));
  if (exacte || !nom) return exacte || null;
  const k = cleSansOrdre(nom);
  const proches = [...index.values()].filter((f) => cleSansOrdre(f.nom) === k);
  return proches.length === 1 ? proches[0] : null;
}
const texte = (s, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const jourValide = (j) => /^\d{4}-\d{2}-\d{2}$/.test(String(j || ""));

/**
 * Réglages : { gestionnaires: [{ uid, nom }], blocage }. Le blocage est toujours actif (processus de Mme SOULAMA, décision de
 * David du 08/11/2026) : la RH planifie, le superviseur pointe et confirme, puis seulement la ration ou le plat. L'interrupteur
 * de la Direction n'existe plus ; une ancienne valeur `false` enregistrée est ignorée.
 */
export function fusionnerConfigPlanning(c) {
  return { gestionnaires: Array.isArray(c?.gestionnaires) ? c.gestionnaires.filter((g) => g?.uid).map((g) => ({ uid: String(g.uid), nom: texte(g.nom) })) : [], blocage: true };
}
/** Seules les gestionnaires renseignent le planning (les trois noms ci-dessus, celle désignée par la Direction, et le support pour les essais) */
export function estGestionnairePlanning(u, cfg) {
  const c = fusionnerConfigPlanning(cfg);
  return u?.support === true || GESTIONNAIRES_PLANNING_DEFAUT.some((n) => clePlanning(n) === clePlanning(u?.nom)) || c.gestionnaires.some((g) => g.uid === u?.uid);
}
/** Réglages (désigner la gestionnaire, interrupteur du blocage) : Direction et support */
export const peutReglerPlanning = (u) => !!(u?.support || u?.c === "DG" || u?.roleCaisse === "DG" || (Array.isArray(u?.roles) && u.roles.includes("DG")));

export function nettoyerInscription(v = {}) {
  return {
    nom: texte(v.nom, 100).toUpperCase(), poste: POSTES_PLANNING[v.poste] ? v.poste : "", site: texte(v.site, 60),
    debut: jourValide(v.debut) ? v.debut : "", finPrevue: jourValide(v.finPrevue) ? v.finPrevue : "",
    situation: SITUATIONS_PLANNING[v.situation] ? v.situation : "activite", note: texte(v.note, 300),
  };
}
/** Message d'erreur, ou "" */
export function controlerInscription(p) {
  if (!p.nom) return "Choisir la personne dans la liste du personnel.";
  if (!p.poste) return "Choisir le poste.";
  if (p.situation === "activite" && !p.site) return "En activité : choisir le site d'affectation.";
  if (p.poste === "administratif" && !p.site) return "Choisir le site où se trouve la personne.";
  if (!p.debut) return "Indiquer la date de début de la période.";
  if (p.finPrevue && p.finPrevue < p.debut) return "La fin prévue est avant le début.";
  return "";
}

/** Index des inscriptions actives (non retirées) par clé de nom */
export function indexPlanning(docs = []) {
  const m = new Map();
  for (const d of docs) if (d && !d.retire && d.nom) m.set(clePlanning(d.nom), d);
  return m;
}
/**
 * Site de chaque personne d'après le planning (inscription en cours), sinon celui de la liste du personnel ; `groupe` :
 * « 📍 Personnel de <site> » pour les sites de la demande (en tête de liste), sinon la catégorie
 */
export function avecSitesPlanning(personnes = [], index = new Map(), sitesDemande = []) {
  const ici = new Set(sitesDemande);
  const l = personnes.map((p) => {
    const site = ficheIndex(index, p.nom)?.site || p.site || "";
    return { ...p, site, groupe: site && ici.has(site) ? `📍 Personnel de ${site}` : p.categorie || "AUTRES" };
  });
  return [...l.filter((p) => p.groupe.startsWith("📍")), ...l.filter((p) => !p.groupe.startsWith("📍"))];
}
export const inscrit = (index, nom) => !!ficheIndex(index, nom);
export const enActivite = (index, nom) => ficheIndex(index, nom)?.situation === "activite";

// ---------------------------------------------------------------- Nourriture : rations et plats
/** Natures de la Caisse qui donnent droit à la nourriture */
export const TYPES_NOURRITURE = ["ration", "repas", "transport_admin"];
/** Noms des personnes nourries par une demande de la Caisse */
export function personnesNourries(d) {
  if (!TYPES_NOURRITURE.includes(d?.type)) return [];
  const noms = [];
  for (const l of Array.isArray(d.lignes) ? d.lignes : []) {
    if (d.type === "transport_admin" && !/ration/i.test(l?.nature || "")) continue;
    if (l?.benef) noms.push(l.benef);
  }
  if (d.type === "ration") noms.push(...(d.beneficiaires || []));
  if (d.type === "repas") noms.push(...(d.groupe || []).map((g) => g?.nom));
  return [...new Set(noms.filter(Boolean).map((n) => String(n).toUpperCase().trim()))];
}
/** Personnes nourries non inscrites au planning (blocage actif seulement) */
export function nonInscritsNourriture(d, index, cfg) {
  if (!fusionnerConfigPlanning(cfg).blocage) return [];
  return personnesNourries(d).filter((n) => !inscrit(index, n));
}
export const texteNonInscrits = (noms) => `${MESSAGE_NON_INSCRIT} : ${noms.join(", ")}. Pas de droit à la nourriture tant que la chargée RH ne l'a pas inscrite.`;
/** Personnes proposées dans les listes de nourriture et de pointage : blocage actif → inscrits seulement */
export function filtrerPersonnesPlanning(personnes, index, cfg, { activiteSeulement = false } = {}) {
  if (!fusionnerConfigPlanning(cfg).blocage) return personnes;
  return personnes.filter((p) => (activiteSeulement ? enActivite(index, p.nom) : inscrit(index, p.nom)));
}

/** Situation visible dans les listes (avertissement avant le blocage) */
export function etatPlanning(index, nom) {
  const p = ficheIndex(index, nom);
  if (!p) return { code: "non_inscrit", libelle: MESSAGE_NON_INSCRIT };
  return { code: p.situation, libelle: p.situation === "repos" ? "En repos" : `En activité · ${p.site}`, inscription: p };
}
