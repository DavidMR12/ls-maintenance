// =============================================================
// Lot P2 — compatibilités et équivalences (spécification « Identification des pièces et rattachement aux tickets »
// du 19/10/2026, §3 règle UX, §5, §10 « Incompatibilité », recette « Modèle proche » et « Référence équivalente »).
// Deux relations distinctes, gardées dans la fiche article :
//   compatibilites : pièce ↔ matériel (un matériel précis par son immatriculation, ou un modèle, éventuellement
//                    limité à une version / motorisation et à une plage de numéros de série), position, source,
//                    statut (confirmée constructeur, validée LS, à confirmer, incompatible), auteur, date ;
//   equivalences   : pièce ↔ pièce (interchangeable sans adaptation, sous conditions, non interchangeable), validée
//                    par la Maintenance avant d'être proposée à l'achat.
// Jamais de compatibilité « devinée » sur la ressemblance d'un nom : seul ce qui est enregistré compte. Une version
// renseignée sur la compatibilité exige la même version sur le matériel (deux versions proches ne reçoivent pas
// automatiquement les mêmes pièces). Aucune dépendance Firebase.
// =============================================================
import { norm } from "./pieces.js";

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const STATUTS_COMPAT = {
  confirmee_constructeur: { nom: "Confirmée constructeur", couleur: "#00B050", confirmee: true },
  validee_ls: { nom: "Validée LS", couleur: "#2F75B5", confirmee: true },
  a_confirmer: { nom: "À confirmer", couleur: "#FFC000" },
  incompatible: { nom: "Incompatible", couleur: "#C00000" },
};
export const RELATIONS = {
  interchangeable: "Interchangeable sans adaptation",
  sous_conditions: "Utilisable sous conditions",
  non_interchangeable: "Non interchangeable",
};
export const STATUTS_EQUIV = { a_valider: "À valider", validee: "Validée", rejetee: "Rejetée" };

/** Niveaux du résultat pour un matériel donné */
export const NIVEAUX_COMPAT = {
  confirmee: { nom: "Compatible (confirmée)", couleur: "#00B050" },
  equivalence: { nom: "Compatible par équivalence validée", couleur: "#2F75B5" },
  a_confirmer: { nom: "Compatibilité à confirmer", couleur: "#FFC000" },
  a_verifier: { nom: "Version / n° de série du matériel à vérifier", couleur: "#ED7D31" },
  inconnue: { nom: "Compatibilité non renseignée", couleur: "#7F7F7F" },
  incompatible: { nom: "Incompatible", couleur: "#C00000" },
};
/** Seuls ces niveaux permettent le visa technique sans confirmation spécifique */
export const niveauConfirme = (n) => n === "confirmee" || n === "equivalence";

// ---------------------------------------------------------------- Matériel
/** Constructeur = premier mot du libellé du registre ; modèle = le libellé sans précision après « — » */
export const constructeurDe = (marque) => texte(String(marque || "").split(/\s+/)[0], 40).toUpperCase();
export const modeleDe = (marque) => texte(String(marque || "").split(" — ")[0], 80).toUpperCase();
/**
 * Identité technique d'un matériel : registre du parc (immatriculation, libellé) complété par la fiche technique
 * `mnt_materiels/{immat}` (version / motorisation, n° de série ; le VIN des fiches engins sert de n° par défaut).
 */
export function materielDe({ id, marque, famille = "" } = {}, technique = {}, vin = "") {
  return { id: texte(id, 30).toUpperCase(), famille, constructeur: constructeurDe(marque), modele: modeleDe(marque),
    version: texte(technique?.version, 60), motorisation: texte(technique?.motorisation, 60), serie: texte(technique?.serie || vin, 40).toUpperCase() };
}
export function nettoyerMateriel(v) {
  return { version: texte(v?.version, 60), motorisation: texte(v?.motorisation, 60), serie: texte(v?.serie, 40).toUpperCase() };
}

// ---------------------------------------------------------------- Saisie
export function nettoyerCompatibilite(e) {
  const portee = e?.portee === "materiel" ? "materiel" : "modele";
  return {
    id: texte(e?.id, 40) || `c${Math.random().toString(36).slice(2, 10)}`, portee,
    immat: portee === "materiel" ? texte(e?.immat, 30).toUpperCase() : "",
    constructeur: portee === "modele" ? texte(e?.constructeur, 40).toUpperCase() || constructeurDe(e?.modele) : "",
    modele: portee === "modele" ? texte(e?.modele, 80).toUpperCase() : "",
    version: texte(e?.version, 60), serieDe: texte(e?.serieDe, 40).toUpperCase(), serieA: texte(e?.serieA, 40).toUpperCase(),
    position: texte(e?.position, 80), statut: STATUTS_COMPAT[e?.statut] ? e.statut : "a_confirmer", source: texte(e?.source, 300),
    archivee: e?.archivee === true,
    preuve: e?.preuve?.path && e?.preuve?.url ? { path: texte(e.preuve.path, 200), url: String(e.preuve.url).slice(0, 600), nom: texte(e.preuve.nom, 80) } : null,
  };
}
export function controlerCompatibilite(e) {
  const pb = [];
  if (e.portee === "materiel" && !e.immat) pb.push("Choisir le matériel (immatriculation).");
  if (e.portee === "modele" && !e.modele) pb.push("Choisir le modèle.");
  if ((e.serieDe || e.serieA) && e.portee !== "modele") pb.push("La plage de n° de série s'applique à un modèle.");
  if (STATUTS_COMPAT[e.statut]?.confirmee && texte(e.source).length < 3) pb.push("Indiquer la source / preuve (catalogue constructeur, essai, notice…).");
  return pb;
}
/** Libellé lisible d'une compatibilité */
export const libelleCompat = (e) => (e.portee === "materiel" ? `Matériel ${e.immat}`
  : `${e.modele}${e.version ? ` · version ${e.version}` : ""}${e.serieDe || e.serieA ? ` · n° ${e.serieDe || "…"} à ${e.serieA || "…"}` : ""}`) + (e.position ? ` · ${e.position}` : "");

// ---------------------------------------------------------------- Calcul pour un matériel
/** Une entrée s'applique-t-elle au matériel ? oui | non | incertain (version ou n° de série du matériel inconnus) */
function sApplique(e, m) {
  if (e.archivee) return "non";
  if (e.portee === "materiel") return norm(e.immat) && norm(e.immat) === norm(m.id) ? "oui" : "non";
  if (!norm(e.modele) || norm(e.modele) !== norm(m.modele)) return "non";
  if (e.version) {
    if (!m.version) return "incertain";
    if (norm(e.version) !== norm(m.version)) return "non";
  }
  if (e.serieDe || e.serieA) {
    if (!m.serie) return "incertain";
    const s = norm(m.serie);
    if ((e.serieDe && s < norm(e.serieDe)) || (e.serieA && s > norm(e.serieA))) return "non";
  }
  return "oui";
}
/**
 * Compatibilité d'une fiche avec un matériel : la règle la plus précise l'emporte (matériel précis avant modèle) ;
 * à précision égale, « incompatible » l'emporte, puis « confirmée », puis « à confirmer ».
 * Renvoie { niveau, entree, raison }.
 */
export function compatibilite(article, m) {
  if (!m?.id && !m?.modele) return { niveau: "inconnue", entree: null, raison: "Matériel non choisi" };
  const entrees = (article?.compatibilites || []).map((e) => ({ e, r: sApplique(e, m) }));
  const rang = (e) => (e.statut === "incompatible" ? 0 : STATUTS_COMPAT[e.statut]?.confirmee ? 1 : 2);
  for (const portee of ["materiel", "modele"]) {
    const ok = entrees.filter((x) => x.r === "oui" && x.e.portee === portee).sort((a, b) => rang(a.e) - rang(b.e));
    if (ok.length) {
      const e = ok[0].e;
      const niveau = e.statut === "incompatible" ? "incompatible" : STATUTS_COMPAT[e.statut]?.confirmee ? "confirmee" : "a_confirmer";
      return { niveau, entree: e, raison: `${STATUTS_COMPAT[e.statut].nom} : ${libelleCompat(e)}${e.source ? ` (${e.source})` : ""}` };
    }
  }
  const incertain = entrees.find((x) => x.r === "incertain");
  if (incertain) return { niveau: "a_verifier", entree: incertain.e, raison: `Règle limitée à ${libelleCompat(incertain.e)} : version ou n° de série du matériel ${m.id || m.modele} à renseigner` };
  return { niveau: "inconnue", entree: null, raison: `Aucune compatibilité enregistrée pour ${m.modele || m.id}` };
}
/**
 * Compatibilité en tenant compte des équivalences VALIDÉES : une pièce non déclarée sur ce matériel mais équivalente
 * (interchangeable ou sous conditions, validée) à une pièce confirmée l'est « par équivalence ». Une équivalence non
 * validée n'est jamais présentée comme certaine (« à confirmer »).
 */
export function compatibiliteEtendue(article, m, articles = []) {
  const directe = compatibilite(article, m);
  if (["confirmee", "incompatible"].includes(directe.niveau)) return directe;
  const parId = new Map(articles.map((a) => [a.id, a]));
  let aConfirmer = null;
  for (const q of article?.equivalences || []) {
    if (q.relation === "non_interchangeable" || q.statut === "rejetee") continue;
    const autre = parId.get(q.articleId);
    if (!autre || compatibilite(autre, m).niveau !== "confirmee") continue;
    if (q.statut === "validee") {
      return { niveau: "equivalence", entree: null, equivalence: q,
        raison: `Équivalente (${RELATIONS[q.relation].toLowerCase()}${q.conditions ? ` : ${q.conditions}` : ""}) à ${autre.code}, compatible avec ${m.modele || m.id}` };
    }
    aConfirmer = aConfirmer || { niveau: "a_confirmer", entree: null, equivalence: q, raison: `Équivalence avec ${autre.code} non validée : validation technique nécessaire` };
  }
  return aConfirmer && ["inconnue", "a_verifier"].includes(directe.niveau) ? aConfirmer : directe;
}

/** Fiches à proposer en premier pour un matériel (§3) : compatibles confirmées ou par équivalence validée */
export const articlesCompatibles = (articles, m) => articles.filter((a) => niveauConfirme(compatibiliteEtendue(a, m, articles).niveau));

// ---------------------------------------------------------------- Équivalences
export function nettoyerEquivalence(q) {
  return {
    articleId: texte(q?.articleId, 60), relation: RELATIONS[q?.relation] ? q.relation : "interchangeable", conditions: texte(q?.conditions, 300),
    source: texte(q?.source, 300),
  };
}
export function controlerEquivalence(q, a, autre) {
  const pb = [];
  if (!autre) pb.push("Choisir la pièce équivalente.");
  if (autre && autre.id === a.id) pb.push("Une pièce ne peut pas être équivalente à elle-même.");
  if (q.relation === "sous_conditions" && q.conditions.length < 4) pb.push("Préciser les conditions d'utilisation.");
  if (texte(q.source).length < 3) pb.push("Indiquer la source / preuve de l'équivalence.");
  return pb;
}
/** Remplace (ou ajoute) l'équivalence vers `articleId` dans une liste */
export const avecEquivalence = (liste = [], q) => [...liste.filter((x) => x.articleId !== q.articleId), q];

/** Instantané gardé sur la ligne d'une demande (§5 Historique : version et règle retenues au moment de la demande) */
export const instantaneCompat = (c, article) => ({ niveau: c.niveau, raison: texte(c.raison, 300), regle: c.entree?.id || null, equivalence: c.equivalence?.articleId || null,
  version: article?.versionCompat || 0 });
