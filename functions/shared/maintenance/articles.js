// =============================================================
// Lot P1 — référentiel des pièces (spécification « Identification des pièces et rattachement aux tickets » V1.0 du
// 19/10/2026, §3, §4, §6, §7, §11, annexes A et B). Une fiche article = ce qu'est la pièce : identifiant technique
// immuable (id du document), code LS séquentiel et stable, désignation, famille, références (constructeur, anciennes,
// fournisseurs, compatibles) gardées telles que saisies ET normalisées pour la recherche, caractéristiques selon le
// gabarit de la famille, photos, classification, état (brouillon → à valider → active ; suspendue / obsolète /
// remplacée). Les demandes d'achat pointent sur la fiche. Validation : M. Boris Anoma (TECH) seul (décision du 19/10/2026) ; avant : le responsable
// Maintenance, la Direction ou le support. La Caisse consulte sans modifier. Aucune dépendance Firebase.
// =============================================================
import { FAMILLES_PIECES, UNITES, norm } from "./pieces.js";

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// ---------------------------------------------------------------- États (§4, §11)
export const STATUTS_ARTICLE = {
  brouillon: { nom: "Brouillon", couleur: "#7F7F7F" },
  a_valider: { nom: "À valider", couleur: "#FFC000" },
  active: { nom: "Active", couleur: "#00B050" },
  suspendue: { nom: "Suspendue", couleur: "#ED7D31" },
  obsolete: { nom: "Obsolète", couleur: "#808080" },
  remplacee: { nom: "Remplacée", couleur: "#7030A0" },
};
/** Actions sur l'état d'une fiche : état de départ permis → état d'arrivée ; motif exigé sauf pour valider */
export const ACTIONS_STATUT = {
  valider: { de: ["brouillon", "a_valider", "suspendue"], vers: "active", libelle: "Valider la fiche" },
  suspendre: { de: ["active", "a_valider"], vers: "suspendue", libelle: "Suspendre", motif: true },
  obsolete: { de: ["active", "suspendue", "a_valider", "brouillon"], vers: "obsolete", libelle: "Déclarer obsolète", motif: true },
  remplacer: { de: ["active", "suspendue", "obsolete", "a_valider"], vers: "remplacee", libelle: "Remplacée par une autre fiche", motif: true },
  reactiver: { de: ["suspendue", "obsolete", "remplacee"], vers: "active", libelle: "Réactiver", motif: true },
};
/** Une fiche utilisable pour un achat définitif (annexe B : la fiche provisoire doit être validée avant) */
export const articleUtilisable = (a) => a?.statut === "active";

// ---------------------------------------------------------------- Classification (§4)
export const ORIGINES_ARTICLE = {
  constructeur: "Origine constructeur", compatible: "Compatible validée", adaptable: "Adaptable", reconditionnee: "Reconditionnée", occasion: "Occasion", consommable: "Consommable",
};
export const CRITICITES = { normale: "Normale", critique: "Critique (sécurité / immobilisation)" };
export const TYPES_REFERENCE = { constructeur: "Constructeur", ancienne: "Ancienne référence", fournisseur: "Fournisseur", compatible: "Compatible" };

// ---------------------------------------------------------------- Code LS (§4 : séquentiel, unique, stable)
/** Segment lisible du code selon la famille au moment de la création (le code ne change plus ensuite) */
export const SEGMENTS_FAMILLE = {
  moteur: "MOT", carburant: "CAR", refroidissement: "REF", embrayage: "EMB", transmission: "TRA", suspension: "SUS", direction: "DIR", freinage: "FRE",
  electricite: "ELE", pneumatiques: "PNE", hydraulique: "HYD", carrosserie: "CAB", consommables: "CON", lubrifiants: "LUB", outillage: "OUT", epi: "EPI",
  prestation: "PRE", autre: "DIV",
};
/** LS-PIE-HYD-000124 : n = compteur unique de toutes les fiches (compteurs/ART) */
export const codeArticle = (famille, n) => `LS-PIE-${SEGMENTS_FAMILLE[famille] || "DIV"}-${String(n).padStart(6, "0")}`;

// ---------------------------------------------------------------- Caractéristiques selon la famille (§6)
/**
 * Gabarits par défaut (réponse de David du 19/10/2026 : partir des familles du §6, modifiables ensuite par le
 * responsable Maintenance). `requis` : à renseigner pour valider une fiche CRITIQUE (une fiche normale peut être
 * validée sans) ; une fiche « à valider » peut toujours être enregistrée incomplète.
 */
export const GABARITS_DEFAUT = {
  flexible: { nom: "Flexible hydraulique", attributs: [
    { cle: "longueur", libelle: "Longueur", unite: "mm", requis: true }, { cle: "diametre", libelle: "Diamètre intérieur", unite: "mm", requis: true },
    { cle: "pression", libelle: "Pression nominale", unite: "bar", requis: true }, { cle: "embout1", libelle: "Embout 1 (type / taille / angle)", requis: true },
    { cle: "embout2", libelle: "Embout 2 (type / taille / angle)", requis: true }, { cle: "position", libelle: "Position / circuit" }] },
  batterie: { nom: "Batterie / électrique", attributs: [
    { cle: "tension", libelle: "Tension", unite: "V", requis: true }, { cle: "capacite", libelle: "Capacité", unite: "Ah", requis: true },
    { cle: "demarrage", libelle: "Courant de démarrage", unite: "A", requis: true }, { cle: "polarite", libelle: "Polarité", requis: true },
    { cle: "dimensions", libelle: "Dimensions (L × l × h)", unite: "mm" }, { cle: "connecteur", libelle: "Connecteur / borne" }] },
  pneu: { nom: "Pneu", attributs: [
    { cle: "dimension", libelle: "Dimension", requis: true }, { cle: "indice", libelle: "Indice de charge / vitesse", requis: true },
    { cle: "structure", libelle: "Structure (radiale / diagonale)" }, { cle: "profil", libelle: "Profil (directeur, moteur, mixte…)" }, { cle: "position", libelle: "Position" }] },
  filtre: { nom: "Filtre", attributs: [
    { cle: "dimensions", libelle: "Dimensions (Ø × hauteur)", unite: "mm", requis: true }, { cle: "filetage", libelle: "Diamètre / filetage", requis: true },
    { cle: "filtration", libelle: "Type de filtration (huile, gasoil, air, hydraulique…)", requis: true }] },
  courroie: { nom: "Courroie", attributs: [
    { cle: "profil", libelle: "Profil", requis: true }, { cle: "longueur", libelle: "Longueur", unite: "mm", requis: true },
    { cle: "largeur", libelle: "Largeur", unite: "mm" }, { cle: "nervures", libelle: "Nombre de nervures", requis: true }] },
  freinage: { nom: "Freinage", attributs: [
    { cle: "essieu", libelle: "Essieu et côté", requis: true }, { cle: "dimensions", libelle: "Dimensions", unite: "mm", requis: true },
    { cle: "epaisseur", libelle: "Épaisseur", unite: "mm" }, { cle: "typeFrein", libelle: "Type de frein (disque, tambour…)", requis: true }] },
  roulement: { nom: "Roulement", attributs: [
    { cle: "dInterieur", libelle: "Diamètre intérieur", unite: "mm", requis: true }, { cle: "dExterieur", libelle: "Diamètre extérieur", unite: "mm", requis: true },
    { cle: "largeur", libelle: "Largeur", unite: "mm", requis: true }, { cle: "typeRoulement", libelle: "Type de roulement" }, { cle: "position", libelle: "Essieu et côté" }] },
  lubrifiant: { nom: "Lubrifiant", attributs: [
    { cle: "viscosite", libelle: "Viscosité (ex. 15W40)", requis: true }, { cle: "norme", libelle: "Norme constructeur", requis: true },
    { cle: "conditionnement", libelle: "Conditionnement", requis: true }, { cle: "volume", libelle: "Volume", unite: "L" }, { cle: "application", libelle: "Application autorisée" }] },
};
/** Gabarit proposé d'après la famille et la désignation (modifiable) */
export function gabaritPropose(famille, designation = "") {
  const t = String(designation).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/flexible|durite hydr/.test(t)) return "flexible";
  if (/batterie/.test(t)) return "batterie";
  if (/\bpneu|enveloppe/.test(t) || famille === "pneumatiques") return "pneu";
  if (/filtre|decanteur|cartouche/.test(t)) return "filtre";
  if (/courroie/.test(t)) return "courroie";
  if (/roulement/.test(t)) return "roulement";
  if (/plaquette|disque de frein|machoire|garniture|tambour/.test(t) || famille === "freinage") return "freinage";
  if (/huile|graisse|lubrifiant|liquide/.test(t) || famille === "lubrifiants") return "lubrifiant";
  if (famille === "hydraulique") return "flexible";
  return "";
}

/** Gabarits enregistrés par le responsable (mnt_config/articles) complétés par les gabarits par défaut */
export function fusionnerGabarits(cfg) {
  const g = { ...GABARITS_DEFAUT };
  for (const [k, v] of Object.entries(cfg?.gabarits || {})) {
    if (!/^[a-z0-9_]{2,30}$/.test(k)) continue;
    if (v === null) { delete g[k]; continue; }
    g[k] = nettoyerGabarit(v);
  }
  return g;
}
export function nettoyerGabarit(v) {
  const vus = new Set();
  return {
    nom: texte(v?.nom, 60) || "Sans nom",
    attributs: (Array.isArray(v?.attributs) ? v.attributs : []).slice(0, 20).map((a) => ({
      cle: texte(a?.cle, 30).replace(/[^A-Za-z0-9_]/g, "") || norm(a?.libelle).toLowerCase().slice(0, 30),
      libelle: texte(a?.libelle, 60), unite: texte(a?.unite, 10), requis: a?.requis === true,
    })).filter((a) => a.cle && a.libelle && !vus.has(a.cle) && vus.add(a.cle)),
  };
}

// ---------------------------------------------------------------- Références (§4, §7)
/**
 * Références nettoyées : format d'origine conservé (`valeur`), forme normalisée pour la recherche (`norm` : sans
 * espaces, tirets, points ni casse, zéros significatifs gardés), sans doublon de forme normalisée.
 */
export function nettoyerReferences(liste) {
  const vues = new Set();
  return (Array.isArray(liste) ? liste : []).slice(0, 30).map((r) => ({
    type: TYPES_REFERENCE[r?.type] ? r.type : "constructeur", valeur: texte(r?.valeur, 60), norm: norm(r?.valeur),
    marque: texte(r?.marque, 60), fournisseur: texte(r?.fournisseur, 120),
  })).filter((r) => r.norm && !vues.has(r.norm) && vues.add(r.norm));
}
/** Références normalisées de la fiche (index de recherche `refsNorm`) */
export const refsNorm = (a) => [...new Set((a?.references || []).map((r) => r.norm || norm(r.valeur)).filter(Boolean))];
/** Référence principale affichée : la première constructeur, sinon la première */
export const refPrincipale = (a) => ((a?.references || []).find((r) => r.type === "constructeur") || (a?.references || [])[0])?.valeur || "";

// ---------------------------------------------------------------- Saisie et contrôles (§4, §6)
export function nettoyerArticle(v, gabarits = GABARITS_DEFAUT) {
  const famille = FAMILLES_PIECES[v?.famille] ? v.famille : "autre";
  const gabarit = gabarits[v?.gabarit] ? v.gabarit : "";
  const attributs = {};
  for (const a of gabarits[gabarit]?.attributs || []) { const x = texte(v?.attributs?.[a.cle], 80); if (x) attributs[a.cle] = x; }
  // Caractéristiques libres (hors gabarit) : libellé + valeur
  const libres = (Array.isArray(v?.libres) ? v.libres : []).slice(0, 15).map((x) => ({ libelle: texte(x?.libelle, 60), valeur: texte(x?.valeur, 80) })).filter((x) => x.libelle && x.valeur);
  const references = nettoyerReferences(v?.references);
  return {
    designation: texte(v?.designation, 120), designationDetaillee: texte(v?.designationDetaillee, 500), famille, sousSysteme: texte(v?.sousSysteme, 80), organe: texte(v?.organe, 80),
    unite: UNITES.includes(v?.unite) ? v.unite : "pièce", references, refsNorm: refsNorm({ references }), gabarit, attributs, libres,
    origine: ORIGINES_ARTICLE[v?.origine] ? v.origine : "", criticite: CRITICITES[v?.criticite] ? v.criticite : "normale", stockage: texte(v?.stockage, 200),
    marques: [...new Set((Array.isArray(v?.marques) ? v.marques : []).map((m) => texte(m, 60).toUpperCase()).filter(Boolean))].slice(0, 20),
    photos: (Array.isArray(v?.photos) ? v.photos : []).slice(0, 8).map((p) => ({ path: texte(p?.path, 200), url: String(p?.url || "").slice(0, 600), id: texte(p?.id, 80), libelle: texte(p?.libelle, 40) })).filter((p) => p.path && p.url),
  };
}
/** Problèmes empêchant l'enregistrement (une fiche « à valider » peut être incomplète, pas vide) */
export function controlerArticle(a) {
  const pb = [];
  if (a.designation.length < 3) pb.push("Désignation de la pièce (3 caractères au moins).");
  if (!a.famille) pb.push("Famille.");
  return pb;
}
/** Manques qui empêchent la VALIDATION (§6 : une pièce critique sans ses caractéristiques nécessaires est refusée) */
export function manquesValidation(a, gabarits = GABARITS_DEFAUT) {
  const pb = controlerArticle(a);
  const prestation = a.famille === "prestation";
  if (!prestation && !(a.references || []).length) pb.push("Au moins une référence (constructeur, fournisseur ou compatible vérifiée).");
  if (a.criticite === "critique") {
    for (const x of gabarits[a.gabarit]?.attributs || []) if (x.requis && !a.attributs?.[x.cle]) pb.push(`Pièce critique : « ${x.libelle} » à renseigner.`);
    if (!a.gabarit) pb.push("Pièce critique : choisir le gabarit de caractéristiques (flexible, batterie, filtre…).");
  }
  return pb;
}

// ---------------------------------------------------------------- Droits (§7 gouvernance, §11)
/**
 * Valide, suspend, remplace, fusionne : M. Boris Anoma (rôle TECH, décision de David du 19/10/2026) ; en son absence,
 * la Direction (DG) et Loïc (BOUANDZI ISAAC LOIC KEVANE, assistant maintenance et parc) le remplacent ; le support
 * technique garde l'accès. Chaque décision porte le nom de son auteur (journal de la fiche).
 */
export const SUPPLEANTS_VALIDATION = ["BOUANDZI ISAAC LOIC KEVANE"];
const cleNom = (s) => String(s || "").split(" (")[0].toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
// eslint-disable-next-line no-unused-vars
export const peutValiderArticle = (u, cfgOps = {}) => !!u && (u.support === true || u.roleCaisse === "TECH" || u.roleCaisse === "DG"
  || SUPPLEANTS_VALIDATION.some((n) => cleNom(n) === cleNom(u.nom)));
/** Crée une fiche (à valider) : tout compte de la Maintenance (saisie ou responsable), les superviseurs, les valideurs */
export const peutCreerArticle = (u, cfgOps = {}) => !!u && (peutValiderArticle(u, cfgOps) || ["responsable", "saisie"].includes(u.roleMaintenance)
  || (cfgOps.superviseurs || []).some((x) => x.uid === u.uid));

/** Changement d'état (lève une Error si l'action n'est pas permise) */
export function changerStatut(a, action, { motif = "", remplacant = null, gabarits = GABARITS_DEFAUT } = {}) {
  const x = ACTIONS_STATUT[action];
  if (!x) throw new Error("Action inconnue.");
  if (!x.de.includes(a.statut)) throw new Error(`Impossible depuis l'état « ${STATUTS_ARTICLE[a.statut]?.nom || a.statut} ».`);
  if (x.motif && texte(motif).length < 4) throw new Error("Indiquer le motif.");
  if (x.vers === "active") { const m = manquesValidation(a, gabarits); if (m.length) throw new Error(`Fiche incomplète : ${m[0]}`); }
  if (action === "remplacer" && !remplacant?.id) throw new Error("Choisir la fiche qui remplace celle-ci.");
  if (action === "remplacer" && remplacant.id === a.id) throw new Error("Une fiche ne peut pas se remplacer elle-même.");
  return { statut: x.vers, ...(action === "remplacer" ? { remplacant: { id: remplacant.id, code: remplacant.code } } : {}), ...(action === "reactiver" ? { remplacant: null } : {}) };
}

// ---------------------------------------------------------------- Journal (§11 : ancienne et nouvelle valeur)
const CHAMPS_SUIVIS = { designation: "Désignation", designationDetaillee: "Désignation détaillée", famille: "Famille", sousSysteme: "Sous-système", organe: "Organe", unite: "Unité",
  references: "Références", gabarit: "Gabarit", attributs: "Caractéristiques", libres: "Caractéristiques libres", origine: "Origine", criticite: "Criticité", stockage: "Stockage",
  marques: "Marques / modèles", photos: "Photos" };
const lisible = (k, v) => (k === "references" ? (v || []).map((r) => `${r.valeur} (${TYPES_REFERENCE[r.type] || r.type})`).join(", ")
  : k === "attributs" ? Object.entries(v || {}).map(([c, x]) => `${c} = ${x}`).join(", ")
    : k === "libres" ? (v || []).map((x) => `${x.libelle} = ${x.valeur}`).join(", ")
      : k === "photos" ? `${(v || []).length} photo(s)` : Array.isArray(v) ? v.join(", ") : String(v ?? ""));
/** Différences entre deux versions : [{ champ, libelle, avant, apres }] (valeurs lisibles) */
export function differences(avant, apres) {
  return Object.keys(CHAMPS_SUIVIS).filter((k) => JSON.stringify(avant?.[k] ?? null) !== JSON.stringify(apres?.[k] ?? null))
    .map((k) => ({ champ: k, libelle: CHAMPS_SUIVIS[k], avant: lisible(k, avant?.[k]).slice(0, 300), apres: lisible(k, apres?.[k]).slice(0, 300) }));
}

// ---------------------------------------------------------------- Recherche tolérante et doublons (§7)
const mots = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((m) => m.length >= 2);
/**
 * Score d'une fiche pour une recherche libre : code LS, référence exacte (normalisée) ou partielle, désignation (tous
 * les mots), marque, fournisseur. 0 = ne correspond pas. Une référence n'est jamais confondue avec une autre : seule
 * l'égalité de forme normalisée donne le score maximal.
 */
export function scoreRecherche(a, q) {
  const n = norm(q);
  if (!n) return 1;
  if (norm(a.code) === n) return 100;
  const refs = refsNorm(a);
  if (refs.includes(n)) return 90;
  if (n.length >= 3 && refs.some((r) => r.includes(n))) return 60;
  if (n.length >= 3 && norm(a.code).includes(n)) return 55;
  const ms = mots(q);
  const cible = mots([a.designation, a.designationDetaillee, a.sousSysteme, a.organe, FAMILLES_PIECES[a.famille], ...(a.marques || []), ...(a.references || []).map((r) => `${r.marque} ${r.fournisseur}`)].join(" "));
  if (ms.length && ms.every((m) => cible.some((c) => c.startsWith(m) || (m.length >= 4 && c.includes(m))))) return 40;
  return 0;
}
/** Résultats triés (meilleur score, fiches actives d'abord) ; les fiches remplacées/obsolètes restent trouvables */
export function rechercherArticles(articles = [], q = "", { famille = "", statuts = null } = {}) {
  const ordre = { active: 0, a_valider: 1, brouillon: 2, suspendue: 3, remplacee: 4, obsolete: 5 };
  return articles
    .filter((a) => (!famille || a.famille === famille) && (!statuts || statuts.includes(a.statut)))
    .map((a) => ({ a, s: scoreRecherche(a, q) })).filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || (ordre[x.a.statut] ?? 9) - (ordre[y.a.statut] ?? 9) || String(x.a.designation).localeCompare(String(y.a.designation)))
    .map((x) => x.a);
}
/**
 * Correspondances fortes avant la création d'une fiche (§7) : même référence normalisée (« forte »), ou même famille et
 * désignation très proche (« proche »). Les homonymes techniques restent possibles : l'utilisateur compare avant.
 */
export function doublonsArticle(a, articles = []) {
  const refs = new Set(refsNorm(a));
  const ma = new Set(mots(a.designation));
  const res = [];
  for (const b of articles) {
    if (b.id && b.id === a.id) continue;
    const communes = refsNorm(b).filter((r) => refs.has(r));
    if (communes.length) { res.push({ article: b, force: "forte", raison: `Même référence ${communes[0]}` }); continue; }
    const mb = mots(b.designation);
    const inter = mb.filter((m) => ma.has(m)).length;
    if (ma.size && b.famille === a.famille && inter >= Math.max(2, Math.ceil(Math.min(ma.size, mb.length) * 0.75))) res.push({ article: b, force: "proche", raison: "Désignation proche, même famille" });
  }
  return res.sort((x, y) => (x.force === "forte" ? 0 : 1) - (y.force === "forte" ? 0 : 1));
}
/** Fiche existante à rattacher automatiquement à une ligne de demande : même référence normalisée, la plus utilisable */
export function articlePourLigne(l, articles = []) {
  const r = norm(l?.ref);
  if (!r) return null;
  const ordre = { active: 0, a_valider: 1, brouillon: 2, suspendue: 3 };
  return articles.filter((a) => refsNorm(a).includes(r) && a.statut in ordre).sort((x, y) => ordre[x.statut] - ordre[y.statut])[0] || null;
}
/** Fiche provisoire créée depuis une ligne de demande (pièce introuvable : annexe B) */
export const articleDepuisLigne = (l, { marque = "" } = {}) => ({
  designation: l.designation, famille: l.famille, sousSysteme: l.sousSysteme, organe: l.composant, unite: l.unite,
  references: l.ref ? [{ type: "constructeur", valeur: l.ref, fournisseur: l.fournisseur || "" }] : [], marques: marque ? [marque] : [],
  photos: (l.photos || []).slice(0, 4), gabarit: gabaritPropose(l.famille, l.designation),
});

/** Fusion de deux fiches (§7) : la fiche gardée reçoit les références et marques de l'autre, qui passe « remplacée » */
export function fusion(garde, absorbee) {
  if (!garde?.id || !absorbee?.id || garde.id === absorbee.id) throw new Error("Choisir deux fiches différentes.");
  const references = nettoyerReferences([...(garde.references || []), ...(absorbee.references || []).map((r) => ({ ...r, type: r.type === "constructeur" ? "ancienne" : r.type }))]);
  return {
    garde: { references, refsNorm: refsNorm({ references }), marques: [...new Set([...(garde.marques || []), ...(absorbee.marques || [])])].slice(0, 20),
      photos: [...(garde.photos || []), ...(absorbee.photos || [])].slice(0, 8) },
    absorbee: { statut: "remplacee", remplacant: { id: garde.id, code: garde.code } },
  };
}

/** Stock par site d'une fiche (articles du stock rattachés, ou même référence / même désignation) */
export function stockArticle(a, stock = []) {
  const refs = new Set(refsNorm(a));
  const kd = norm(a.designation);
  const par = new Map();
  for (const s of stock) {
    const ok = s.articleId === a.id || (s.ref && refs.has(norm(s.ref))) || (!s.ref && kd && norm(s.part) === kd);
    if (!ok) continue;
    const q = Number(s.quantity) || 0;
    if (q > 0) par.set(s.site || "?", (par.get(s.site || "?") || 0) + q);
  }
  return [...par.entries()].map(([site, quantite]) => ({ site, quantite })).sort((x, y) => y.quantite - x.quantite);
}

/** Achats d'une fiche dans les demandes d'achat (ligne rattachée, ou même référence) : derniers prix et réceptions */
export function achatsArticle(a, demandes = []) {
  const refs = new Set(refsNorm(a));
  const res = [];
  for (const d of demandes) {
    for (const l of d.lignes || []) {
      if (l.articleId !== a.id && !(l.ref && refs.has(norm(l.ref)))) continue;
      res.push({ demande: d.id, statut: d.statut, at: d.paiement?.at || d.soumiseLe || d.creeLe || 0, site: d.site, immat: d.immat, qte: l.qte, pu: l.pu, fournisseur: l.fournisseur, recue: l.recue || 0, montee: l.montee || 0 });
    }
  }
  return res.sort((x, y) => y.at - x.at);
}
