// =============================================================
// Module RH V2 — lot RH1 (cahier « Module RH » V2.0 du 16/10/2026, §1–3, §10–11) : référentiel des salariés
// (matricule interne unique, groupe RH), dossier documentaire versionné (pièces, statuts, échéances), alertes
// d'expiration J-90 / J-30 / J-7 / jour J, complétude par groupe. Aucune dépendance Firebase.
// Réponses de David (17/10/2026) : matricules définis par l'application ; le support garde l'accès ; un salarié ne
// voit son dossier que s'il a un mot de passe personnel ; pièces obligatoires du cahier, modifiables.
// =============================================================

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const JOUR_MS = 86400000;
/** Clé de rapprochement d'un nom (majuscules, sans accents ni espaces doublés) : jamais un identifiant à elle seule */
export const cleNom = (nom) => String(nom || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- Groupes RH (§1)
export const GROUPES_RH = {
  administratifs: "Administratifs",
  administratifs_terrain: "Administratifs terrain",
  chauffeurs: "Chauffeurs",
  conducteurs_engins: "Conducteurs d'engins",
  maintenance: "Maintenance",
  hse: "HSE",
  manutention: "Manutention / bâchage",
  services_generaux: "Services généraux",
};
/** Groupe RH proposé d'après la catégorie de la paie et le poste (modifiable sur la fiche) */
export function groupeDe(p) {
  const cat = cleNom(p?.categorie); const poste = cleNom(p?.poste);
  if (/(^|[^A-Z])R?HSE([^A-Z]|$)/.test(poste)) return "hse";
  if (cat === "CONDUITE POIDS LOURDS") return "chauffeurs";
  if (cat === "CONDUITE D'ENGINS") return "conducteurs_engins";
  if (cat === "MAINTENANCE") return "maintenance";
  if (cat === "DIRECTION DE SITE") return "administratifs_terrain";
  if (cat === "MANUTENTION") return "manutention";
  if (cat === "SERVICES GENERAUX") return "services_generaux";
  if (cat === "ADMINISTRATION") return "administratifs";
  if (/CHAUFFEUR/.test(poste)) return "chauffeurs";
  if (/OPERATEUR|CONDUCTEUR/.test(poste)) return "conducteurs_engins";
  return "administratifs";
}
export const CONDUCTEURS = ["chauffeurs", "conducteurs_engins"];

// ---------------------------------------------------------------- Matricules (§2)
export const PREFIXE_MATRICULE = "LS-";
export const formatMatricule = (n) => `${PREFIXE_MATRICULE}${String(n).padStart(4, "0")}`;
export const numeroMatricule = (m) => (/^LS-\d{4,}$/.test(String(m || "")) ? Number(String(m).slice(3)) : 0);

/**
 * Salariés à créer depuis la liste du personnel et les comptes (un salarié par personne de la liste ; un compte sans
 * ligne dans la liste devient un salarié à part) ; ceux qui existent déjà (même nom, ou même compte) sont ignorés.
 * Matricules attribués à la suite du plus grand existant, dans l'ordre alphabétique des noms.
 */
export function salariesACreer(personnel = [], comptes = [], existants = []) {
  const prisNoms = new Set(existants.map((s) => cleNom(s.nom)));
  const prisUids = new Set(existants.map((s) => s.uid).filter(Boolean));
  const parNom = new Map(comptes.filter((c) => c?.nom && c.actif !== false).map((c) => [cleNom(c.nom), c]));
  const vus = new Set();
  const candidats = [];
  for (const p of personnel) {
    const cle = cleNom(p?.nom);
    if (!cle || prisNoms.has(cle) || vus.has(cle)) continue;
    vus.add(cle);
    const compte = parNom.get(cle);
    candidats.push({ nom: texte(p.nom, 80).toUpperCase(), poste: texte(p.poste || compte?.poste, 80), categorie: texte(p.categorie || compte?.categorie, 60),
      site: texte(p.site, 60), uid: compte?.uid && !prisUids.has(compte.uid) ? compte.uid : null });
  }
  for (const c of comptes) {
    const cle = cleNom(c?.nom);
    if (!cle || c.actif === false || prisNoms.has(cle) || vus.has(cle) || prisUids.has(c.uid)) continue;
    vus.add(cle);
    candidats.push({ nom: texte(c.nom, 80).toUpperCase(), poste: texte(c.poste, 80), categorie: texte(c.categorie, 60), site: "", uid: c.uid || null });
  }
  let n = Math.max(0, ...existants.map((s) => numeroMatricule(s.matricule)));
  return candidats.sort((a, b) => a.nom.localeCompare(b.nom)).map((s) => ({ ...s, matricule: formatMatricule(++n), groupe: groupeDe(s) }));
}

/** Contrôle d'une fiche salarié saisie à la main (homonymes autorisés : le matricule les distingue) */
export function controlerSalarie(s) {
  if (texte(s?.nom).length < 3) return "Indiquer le nom complet.";
  if (!GROUPES_RH[s?.groupe]) return "Choisir le groupe RH.";
  if (s?.dateEntree && !estDate(s.dateEntree)) return "Date d'entrée invalide.";
  return null;
}

// ---------------------------------------------------------------- Référentiel des pièces (§3)
export const RUBRIQUES = {
  identite: "État civil et identité",
  qualifications: "Qualifications et recrutement",
  contrat: "Contrat et évolution",
  permis: "Permis et autorisations",
  autres: "Autres documents",
};
/** echeance : aucune (jamais de fausse expiration), facultative (CDD…), obligatoire */
export const TYPES_PIECE_DEFAUT = [
  { id: "identite", libelle: "Pièce d'identité (CNI / passeport)", rubrique: "identite", echeance: "obligatoire", numero: true, obligatoirePour: Object.keys(GROUPES_RH), confidentiel: false },
  { id: "permis", libelle: "Permis de conduire", rubrique: "permis", echeance: "obligatoire", numero: true, categories: true, obligatoirePour: ["chauffeurs", "conducteurs_engins"], confidentiel: false },
  { id: "habilitation", libelle: "Certification / habilitation (engin, HSE…)", rubrique: "permis", echeance: "facultative", numero: false, obligatoirePour: ["conducteurs_engins", "hse"], confidentiel: false },
  { id: "cv", libelle: "CV", rubrique: "qualifications", echeance: "aucune", numero: false, obligatoirePour: ["administratifs", "administratifs_terrain"], confidentiel: false },
  { id: "diplome", libelle: "Diplôme / certificat", rubrique: "qualifications", echeance: "aucune", numero: false, obligatoirePour: ["administratifs"], confidentiel: false },
  { id: "contrat", libelle: "Contrat / avenant", rubrique: "contrat", echeance: "facultative", numero: false, obligatoirePour: Object.keys(GROUPES_RH), confidentiel: true },
  { id: "aptitude", libelle: "Aptitude au poste (conclusion seulement, sans diagnostic)", rubrique: "contrat", echeance: "facultative", numero: false, obligatoirePour: [], confidentiel: true },
  { id: "autre", libelle: "Autre document", rubrique: "autres", echeance: "facultative", numero: false, obligatoirePour: [], confidentiel: false },
];
export const ECHEANCES = { aucune: "Sans échéance", facultative: "Échéance facultative", obligatoire: "Échéance obligatoire" };
export const CATEGORIES_PERMIS = ["A", "B", "C", "D", "E", "BE", "CE", "DE", "F"];
export const PALIERS_DEFAUT = [90, 30, 7];

/** Référentiel enregistré complété : types par défaut gardés (on peut les modifier, pas les supprimer) */
export function fusionnerReferentiel(r) {
  const enreg = Array.isArray(r?.types) ? r.types : [];
  const propre = (t) => ({
    id: texte(t.id, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_"), libelle: texte(t.libelle, 100), rubrique: RUBRIQUES[t.rubrique] ? t.rubrique : "autres",
    echeance: ECHEANCES[t.echeance] ? t.echeance : "facultative", numero: !!t.numero, categories: !!t.categories,
    obligatoirePour: (Array.isArray(t.obligatoirePour) ? t.obligatoirePour : []).filter((g) => GROUPES_RH[g]), confidentiel: !!t.confidentiel,
  });
  const types = TYPES_PIECE_DEFAUT.map((d) => propre({ ...d, ...(enreg.find((t) => t.id === d.id) || {}), id: d.id }));
  enreg.filter((t) => t?.id && !types.some((x) => x.id === t.id) && texte(t.libelle)).forEach((t) => types.push(propre(t)));
  const paliers = (Array.isArray(r?.paliers) ? r.paliers : PALIERS_DEFAUT).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 365);
  return { types: types.filter((t) => t.id && t.libelle), paliers: [...new Set(paliers.length ? paliers : PALIERS_DEFAUT)].sort((a, b) => b - a) };
}
export const typePiece = (ref, id) => ref.types.find((t) => t.id === id) || null;

// ---------------------------------------------------------------- Pièces : statuts, versions, échéances
export const STATUTS_PIECE = {
  a_verifier: "À vérifier", valide: "Validée", rejete: "Rejetée", expire: "Expirée", remplace: "Remplacée (version précédente)", archive: "Archivée",
};
/** Numéro affiché masqué : seuls les 3 derniers caractères restent lisibles */
export const masquer = (n) => { const s = texte(n, 40).replace(/\s/g, ""); return s ? `${"•".repeat(Math.max(3, s.length - 3))}${s.slice(-3)}` : ""; };

/** Contrôle d'une pièce déposée (le fichier est vérifié côté serveur) */
export function controlerPiece(p, ref) {
  const t = typePiece(ref, p?.type);
  if (!t) return "Choisir le type de pièce.";
  if (p.dateDocument && !estDate(p.dateDocument)) return "Date du document invalide.";
  if (t.echeance === "obligatoire" && !estDate(p.fin)) return `${t.libelle} : indiquer la date de fin de validité.`;
  if (p.fin && !estDate(p.fin)) return "Date de fin de validité invalide.";
  if (t.echeance === "aucune" && p.fin) return `${t.libelle} : pas de date d'expiration pour ce type de pièce.`;
  if (p.fin && p.dateDocument && p.fin < p.dateDocument) return "La fin de validité précède la date du document.";
  if (t.categories && !(Array.isArray(p.categories) && p.categories.length)) return "Indiquer la ou les catégories du permis.";
  if (t.id === "autre" && texte(p.titre).length < 3) return "Indiquer le titre du document.";
  return null;
}

/** Pièce en vigueur : ni remplacée, ni archivée, ni rejetée */
export const enVigueur = (d) => !["remplace", "archive", "rejete"].includes(d?.statut);
/** État affiché d'une pièce à une date : « expire » dès le jour de fin dépassé (statut enregistré inchangé) */
export function etatPiece(d, aujourdhui) {
  if (!enVigueur(d)) return d.statut;
  if (d.fin && d.fin < aujourdhui) return "expire";
  return d.statut;
}
/** Jours restants avant la fin de validité (négatif : expirée depuis) ; null sans échéance */
export const joursRestants = (d, aujourdhui) => (d?.fin ? Math.round((Date.parse(`${d.fin}T00:00:00Z`) - Date.parse(`${aujourdhui}T00:00:00Z`)) / JOUR_MS) : null);

/**
 * Palier d'alerte atteint par une pièce en vigueur : 0 = jour J ou expirée ; sinon le plus petit palier ≥ jours restants
 * (90, 30, 7) ; null hors alerte. Une pièce rejetée ou remplacée n'alerte jamais.
 */
export function palierAlerte(d, aujourdhui, paliers = PALIERS_DEFAUT) {
  if (!enVigueur(d) || !d.fin) return null;
  const j = joursRestants(d, aujourdhui);
  if (j <= 0) return 0;
  const p = [...paliers].sort((a, b) => a - b).find((x) => j <= x);
  return p ?? null;
}
export const libellePalier = (p) => (p === 0 ? "Expirée / échéance du jour" : `Échéance à J-${p}`);
/** Clé d'idempotence : une alerte par pièce et par palier */
export const cleAlerteRH = (docId, palier) => `EXP_${String(docId).replace(/[^A-Za-z0-9_-]/g, "_")}_J${palier}`;

/**
 * Complétude du dossier : pièces obligatoires du groupe sans pièce en vigueur (manquantes), en attente de
 * vérification, expirées. Un diplôme sans échéance n'est jamais « expiré ».
 */
export function completude(salarie, pieces, ref, aujourdhui) {
  const obligatoires = ref.types.filter((t) => t.obligatoirePour.includes(salarie?.groupe));
  const vivantes = pieces.filter((p) => p.matricule === salarie?.matricule && enVigueur(p));
  const manquantes = []; const aVerifier = []; const expirees = [];
  for (const t of obligatoires) {
    const ps = vivantes.filter((p) => p.type === t.id);
    if (!ps.length) { manquantes.push(t); continue; }
    if (ps.every((p) => etatPiece(p, aujourdhui) === "expire")) expirees.push(t);
    else if (!ps.some((p) => etatPiece(p, aujourdhui) === "valide")) aVerifier.push(t);
  }
  const ok = obligatoires.length - manquantes.length - aVerifier.length - expirees.length;
  return { obligatoires: obligatoires.length, ok, manquantes, aVerifier, expirees, complet: obligatoires.length > 0 && ok === obligatoires.length,
    pourcent: obligatoires.length ? Math.round((ok / obligatoires.length) * 100) : 100 };
}

// ---------------------------------------------------------------- Droits (§1, §11)
const role = (u) => u?.roleCaisse || u?.c || "";
/** Gestionnaires RH : RAF, Direction, support, personnes habilitées (même accès que les absences) */
export const gereDossiers = (u, config) => !!u && (u.support === true || ["DG", "RAF"].includes(role(u)) || (config?.habiliteUids || []).includes(u.uid));
/** Pièces confidentielles (contrat, aptitude…) : Direction, RAF, support */
export const voitConfidentiel = (u) => !!u && (u.support === true || ["DG", "RAF"].includes(role(u)));
/** Le salarié lui-même : seulement avec un mot de passe personnel (décision de David du 17/10/2026) */
export const accesMonDossier = (u, profil) => !!u?.uid && (role(u) === "DG" || profil?.motDePassePersonnel === true);
/** Pièces visibles par le salarié : les siennes, hors confidentielles */
export const visibleParSalarie = (piece, uid) => !!uid && piece?.uid === uid && !piece.confidentiel;

export const ACTIONS_AUDIT = {
  creation_salarie: "Création de la fiche", modification_salarie: "Modification de la fiche", depot: "Dépôt d'une pièce",
  nouvelle_version: "Nouvelle version", verification: "Pièce validée", rejet: "Pièce rejetée", archivage: "Pièce archivée",
  ouverture: "Ouverture d'un fichier", numero: "Consultation du numéro complet", referentiel: "Référentiel des pièces modifié", export: "Export",
  historique: "Consultation de l'historique (pointages, sommes, dépenses)",
};
