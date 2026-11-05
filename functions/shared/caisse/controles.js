// Contrôles à la saisie d'une demande : « ok », « warn » (avertit) ou « ko » (bloque l'envoi).
// Repris à l'identique du prototype (caisse-ls-original.html, checksFor).
import { CONSTANTES } from "./config-defaut.js";
import { circuitPour, plafondPrecedent } from "./circuit.js";
import { estMobileMoney } from "./montants.js";
import { waveValide, groupeParTrajet } from "./groupe.js";
import { achatsDePieces } from "./historique.js";
import { norm, formatF, formatDate, aujourdhui, decalerJours } from "./outils.js";
import { controlerProformas, estDemandeMaintenance } from "./proformas.js";
import { peutEtreGroupe } from "./groupe.js";

/**
 * Chauffeur présent sur le camion (demande de David du 04/11/2026) : exigé pour toute demande de paiement du service
 * Maintenance faite dans la Caisse (pièces de la Maintenance : demandes d'achat). Pas pour les rations ni les paiements
 * du personnel (salaires, transport…), qui nomment déjà chaque bénéficiaire.
 */
// Service HSE (décision de David du 04/11/2026) : chauffeur exigé sur toute demande HSE, quelle que soit la nature
// Chauffeur proposé (Maintenance hors rations et paiements du personnel, HSE) ; exigé sauf pour une prestation de
// service, où il devient facultatif (demande de David du 05/11/2026)
export const chauffeurPropose = (v) => estServiceHse(v) || (estDemandeMaintenance(v) && !["ration", "transport_admin"].includes(v?.type) && !peutEtreGroupe(v?.type));
export const chauffeurExige = (v) => chauffeurPropose(v) && v?.type !== "prestation";
// Plusieurs chauffeurs possibles (demande de David du 05/11/2026, plusieurs camions) : `chauffeurs` (liste)
// + `chauffeur` = « A, B » gardé pour l'affichage, les contrôles et les anciennes demandes (un seul nom)
export const MAX_CHAUFFEURS = 20;
export function nettoyerChauffeurs(v) {
  const brut = Array.isArray(v?.chauffeurs) ? v.chauffeurs : String(v?.chauffeur || "").split(",");
  const vus = new Set();
  return brut.map((n) => String(n || "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 100))
    .filter((n) => n && !vus.has(n) && vus.add(n)).slice(0, MAX_CHAUFFEURS);
}
export const MESSAGE_CHAUFFEUR_CAISSE = "Indiquer le chauffeur présent sur le camion (obligatoire pour les demandes de la Maintenance)";
export const MESSAGE_CHAUFFEUR_HSE = "Indiquer le chauffeur concerné (obligatoire pour les demandes HSE)";

/**
 * Module HSE (demande du SAF du 04/11/2026) : toute demande du service HSE porte un poste de dépense HSE, choisi dans
 * `config.postesHse` (liste complétée par l'administrateur dans Caisse > Paramètres > Listes). Les postes de départ
 * sont ceux de l'onglet HSE du tableau de bord (même orthographe : export SAISIE CAISSE).
 */
export const POSTES_HSE_DEFAUT = ["EPI / équipements de protection", "Visites médicales / aptitude", "Formation & sensibilisation sécurité", "Matériel sécurité (extincteurs, trousses, signalisation)", "Audits & certifications HSE", "Divers HSE", "Logement / hébergement", "Heures supplémentaires / primes", "Per diem / déplacement", "Frais de mission"];
export const estServiceHse = (v) => /^hse\b/i.test(String(v?.service || "").trim());
export const postesHse = (config) => (Array.isArray(config?.postesHse) && config.postesHse.filter(Boolean).length ? config.postesHse.filter(Boolean) : POSTES_HSE_DEFAUT);
export const MESSAGE_POSTE_HSE = "Choisir le poste de dépense HSE (EPI, visites médicales, formation…)";
/** Les comptes HSE font leurs demandes dans le module HSE et nulle part ailleurs (service HSE imposé) */
export const MESSAGE_HSE_PAR_LE_MODULE = "Les demandes du profil HSE se font dans le module HSE (service HSE).";
export const demandeHorsModuleHse = (roles = [], v) => (roles || []).includes("HSE") && !estServiceHse(v);
import { controlerLignes, enginsParLigne, camionsDesLignes, sorteLignes } from "./lignes.js";
import { justificatifsExiges, TEXTE_TOLERANCE } from "../justificatifs.js";

export const PHOTO_ANCIENNE_PIECE = CONSTANTES.libellePhotoAncienneePiece;

/** Type de dépense (le dernier type, « Autre », sert de repli) */
export const typeDe = (k, config) => config.types.find((t) => t.k === k) || config.types[config.types.length - 1];

/** Rations sans camion : maintenancier ou personnel au sol, personne malade */
export const CAS_SANS_CAMION = ["PAS DE CAMION", "MALADE"];

/** Pièces achetées pour le magasin du site (pas pour un camion) : camion et modèle facultatifs */
export const POUR_STOCK = "STOCK DU SITE";
export const estPourStock = (camion) => String(camion || "").toUpperCase() === POUR_STOCK;

/** Équipement sans immatriculation (Karcher, groupe électrogène, outillage…) sur une ligne du service Maintenance ; le libellé le nomme */
export const SANS_IMMAT = "SANS IMMATRICULATION";

/** Cas particuliers (pas un engin) : exclusifs, jamais combinés avec des engins */
const CAS_PARTICULIERS = [...CAS_SANS_CAMION, POUR_STOCK];

/** Camions / engins d'une demande : liste `camions`, ou ancien champ `camion` (« A, B ») */
export function listeCamions(d) {
  if (Array.isArray(d?.camions) && d.camions.length) return d.camions;
  return String(d?.camion || "").split(",").map((c) => c.trim()).filter(Boolean);
}

/** Sites d'une demande : liste `sites`, ou ancien champ `site` (« A, B ») */
export function listeSites(d) {
  if (Array.isArray(d?.sites) && d.sites.length) return d.sites;
  return String(d?.site || "").split(",").map((s) => s.trim()).filter(Boolean);
}

/** Sites nettoyés : sans doublon ni vide */
export function nettoyerSites(liste) {
  const vus = new Set();
  return (Array.isArray(liste) ? liste : [])
    .map((s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 60))
    .filter((s) => s && !vus.has(s.toUpperCase()) && vus.add(s.toUpperCase()))
    .slice(0, 50);
}

// Achats répétés (rapport d'évolution du 15/10/2026, réponses de David du 16/10/2026) : une pièce déjà achetée pour
// la même immatriculation dans les 90 derniers jours exige un motif ; la Direction technique (Boris) et le HSE sont
// prévenus. Les éléments filtrants (filtres, décanteurs) ne sont pas concernés : ils se changent souvent.
export const JOURS_REPETITION = 90;
export const estElementFiltrant = (piece) => /filtr|d[ée]canteur/i.test(`${piece?.fam || ""} ${piece?.nom || ""}`);
const cleEngin = (s) => norm(s).replace(/[^a-z0-9]/g, "");

/**
 * Pièces de la demande déjà achetées pour le même engin dans les 90 jours qui précèdent sa date (demandes
 * refusées ou annulées non comptées) : [{ piece, engin, achats: [{ id, num, date }] }]
 */
export function achatsRepetes(v, autres = [], jours = JOURS_REPETITION) {
  if (!v?.date) return [];
  const debut = decalerJours(v.date, -jours);
  const precedents = achatsDePieces((autres || []).filter((d) => !(v.id && d.id === v.id) && !(v.num && d.num === v.num)))
    .filter((a) => a.date >= debut && a.date <= v.date);
  const out = [];
  for (const l of v.lignes || []) {
    const p = l.piece;
    const engin = String(p?.engin || l.engin || "").trim();
    if (!p?.nom || estElementFiltrant(p) || !engin || estPourStock(engin)) continue;
    const achats = precedents.filter((a) => a.cle === norm(p.nom) && cleEngin(a.engin) === cleEngin(engin));
    if (achats.length && !out.some((x) => norm(x.piece) === norm(p.nom) && cleEngin(x.engin) === cleEngin(engin))) {
      out.push({ piece: p.nom, engin, achats: achats.map((a) => ({ id: a.id, num: a.num, date: a.date })) });
    }
  }
  return out;
}
export const texteRepetition = (r) => `${r.piece} déjà achetée pour ${r.engin} dans les ${JOURS_REPETITION} derniers jours (${r.achats.map((a) => `${a.num} du ${formatDate(a.date)}`).join(", ")})`;
export const MOTIF_REPETITION_MIN = 4;

/** Liste nettoyée : majuscules, sans doublon ; un cas particulier coché reste seul */
export function nettoyerCamions(liste) {
  const vus = new Set();
  const propre = (Array.isArray(liste) ? liste : [])
    .map((c) => String(c || "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 40))
    .filter((c) => c && !vus.has(c) && vus.add(c))
    .slice(0, 100);
  const cas = propre.find((c) => CAS_PARTICULIERS.includes(c));
  return cas ? [cas] : propre;
}

/** Types qui se saisissent pièce par pièce */
export const estTypePieces = (k) => k === "pieces" || k === "pneu";

/**
 * Avenant V94 (§3) : tout achat pour la Maintenance (pièces, pneus, consommables, prestations) naît uniquement dans
 * Maintenance > Demandes d'achat ; la Caisse le reçoit sans ressaisie (même identifiant). Une NOUVELLE demande saisie
 * dans la Caisse ne peut donc pas être un achat de pièces / pneus, ni un achat du service Maintenance. Les rations,
 * transports et paiements du personnel du service restent dans la Caisse.
 */
export const TYPES_PERSONNEL = ["ration", "transport", "transport_admin", "salaire", "heures_sup", "repas", "avance", "sante"];
export const MESSAGE_ACHAT_PAR_LA_MAINTENANCE = "Achat de pièces, pneus ou consommables pour la Maintenance : la demande se crée dans Maintenance > Demandes d'achat. Elle arrive ici automatiquement, avec le même numéro. (La main-d'œuvre, le lavage et les prestations se demandent ici, dans la Caisse.)";
// Formation du 19/10/2026 (point 14, décision de David du 21/10/2026) : les prestations, la main-d'œuvre, le lavage et
// toute autre dépense de la Maintenance se demandent de nouveau dans la Caisse ; seuls les achats de pièces, de pneus
// et de consommables / fournitures passent par la demande d'achat de la Maintenance (reçue automatiquement ici).
export const achatMaintenanceHorsCouloir = (v) => !v?.origine?.module
  && (estTypePieces(v?.type) || (v?.service === "Maintenance" && v?.type === "fourn"));

/** Exigences de saisie selon la famille de pièce */
export function exigencesFamille(fam) {
  const n = norm(fam);
  if (n.startsWith("filtr")) return { label: "Dimensions / type", ph: "ex. à visser, Ø 110 × H 260", req: false, pos: false, ref: true };
  if (n.startsWith("lubrif")) return { label: "Grade et volume", ph: "ex. 15W-40 · 20 L", req: true, pos: false, ref: false };
  if (n.startsWith("pneu")) return { label: "Dimension, marque, code pneu", ph: "ex. 315/80 R22.5 Westlake K56AC1299", req: true, pos: true, ref: false };
  if (n.startsWith("frein") || n.startsWith("suspension") || n.startsWith("transmission")) {
    return { label: "Précision (dimensions, nb de dents…)", ph: "détail utile au fournisseur", req: false, pos: true, ref: true };
  }
  if (n.startsWith("electric")) return { label: "Tension / puissance", ph: "ex. 24 V · 180 Ah", req: true, pos: false, ref: false };
  if (n.startsWith("carrosserie") || n.startsWith("autre") || !n) return { label: "Précision", ph: "dimensions, couleur, détail utile", req: false, pos: false, ref: false };
  return { label: "Précision (n° moteur, dimensions…)", ph: "détail utile au fournisseur", req: false, pos: false, ref: true };
}

/**
 * Contrôles d'une demande en cours de saisie.
 * @param v        valeurs du formulaire (type, service, site, date, objet, camion, lignes, montant,
 *                 frais, total, mode, benef, beneficiaires (rations), wave, executant, executantNom, demandeurNom,
 *                 modele, fournisseur, cause, devis)
 * @param ctx      { config, photos: [{label}], autres: demandes existantes (hors celle modifiée), aujourdhui }
 * @returns {{ checks: Array<{s: "ok"|"warn"|"ko", m: string}>, bloquant: boolean, circuit }}
 */
export function controlerDemande(v, ctx) {
  const { config } = ctx;
  const photos = ctx.photos || [];
  const jour = ctx.aujourdhui || aujourdhui();
  const autres = (ctx.autres || []).filter((d) => d.statut !== "annule" && d.statut !== "refuse");
  const out = [];
  const ok = (m) => out.push({ s: "ok", m });
  const ko = (m) => out.push({ s: "ko", m });
  const warn = (m) => out.push({ s: "warn", m });
  const t = typeDe(v.type, config);
  const circ = circuitPour(v.service, v.total, config, v.type);
  const groupe = Array.isArray(v.groupe) && v.groupe.length ? v.groupe : null;
  const pieces = estTypePieces(v.type);
  const lignes = v.lignes || [];

  const sites = nettoyerSites(listeSites(v));
  sites.length ? ok(`Site(s) : ${sites.join(", ")}`) : ko("Choisir le site concerné");
  if (chauffeurPropose(v) && !chauffeurExige(v) && String(v.chauffeur || "").trim()) ok(`Chauffeur : ${v.chauffeur}`);
  if (chauffeurExige(v)) String(v.chauffeur || "").trim() ? ok(`Chauffeur : ${v.chauffeur}`) : ko(estServiceHse(v) ? MESSAGE_CHAUFFEUR_HSE : MESSAGE_CHAUFFEUR_CAISSE);
  if (estServiceHse(v)) String(v.posteHse || "").trim() ? ok(`Poste HSE : ${v.posteHse}`) : ko(MESSAGE_POSTE_HSE);
  (v.objet || "").length >= 8 ? ok("Objet clair") : ko("Décrire l’objet / le motif (8 caractères minimum)");
  lignes.length && v.montant > 0 ? ok(`${lignes.length} ligne(s) · total ${formatF(v.total)}`) : ko("Saisir au moins une ligne avec un montant");
  // Rations et transport administratif : libellé fabriqué à partir de la date, du nom et de la nature
  if (!["ration", "admin"].includes(sorteLignes(v)) && lignes.some((l) => l.mt > 0 && !l.lib)) ko("Chaque montant doit avoir un libellé");
  const trajets = groupeParTrajet(v.type);
  if (trajets && !groupe) ko("Transport du personnel : au moins une ligne (libellé, chauffeur, numéro Wave, montant)");
  if (groupe) {
    ok(trajets ? `Transport du personnel : ${groupe.length} ligne(s)` : `Paiement groupé : ${groupe.length} personne(s)`);
    groupe.forEach((p, i) => {
      const n = `${trajets ? "Ligne" : "Personne"} ${i + 1}${p.nom ? ` (${p.nom})` : ""}`;
      if (trajets && String(p.lib || "").trim().length < 3) ko(`${n} : libellé du trajet manquant`);
      if (String(p.nom || "").trim().length < 3) ko(`${n} : ${trajets ? "chauffeur" : "nom"} manquant`);
      if ((trajets || estMobileMoney(v.mode)) && !waveValide(p.wave)) ko(`${n} : numéro Wave à 10 chiffres obligatoire`);
      if (!(p.montant > 0)) ko(`${n} : montant manquant`);
    });
  } else {
    (v.benef || "").length >= 3 ? ok(`Bénéficiaire nommé : ${v.benef}`) : ko("Indiquer le nom de la personne autorisée à recevoir les fonds");
  }
  // Fournisseur obligatoire pour toute demande (décision de la Direction, octobre 2026)
  String(v.fournisseur || "").trim().length >= 2 ? ok(`Fournisseur : ${v.fournisseur}`) : ko("Indiquer le fournisseur / prestataire (obligatoire)");
  if (estMobileMoney(v.mode) && !groupe) {
    waveValide(v.wave)
      ? ok(`Numéro mobile money : ${v.wave}`)
      : ko("Numéro Wave à 10 chiffres obligatoire pour un paiement mobile money");
  }
  controlerProformas(v, { ok, ko, warn });
  v.executant ? ok(`Exécutant du paiement : ${v.executantNom}`) : ko("Désigner l’exécutant du paiement");
  (v.demandeurNom || "").length >= 3 ? ok(`Demande formulée par ${v.demandeurNom}`) : ko("Indiquer qui formule la demande");
  if (!v.date) ko("Date manquante");
  else if (v.date > jour) warn("Date dans le futur : vérifiez");

  // Formation du 19/10/2026 (point 15) : on demande les fonds, on paie, puis on joint le reçu. La facture n'est plus
  // exigée à la création d'une demande (ex. carburant) ; seules les rations (liste justifiée) et le palier à devis l'exigent.
  // Tolérance de Mme SOULAMA (21/10/2026) : justificatifs facultatifs jusqu'au dimanche 25/10 à 6 h, puis règles reprises
  const exiges = justificatifsExiges(ctx?.maintenant);
  const photoExigee = circ.palier.photo || (t.photo && t.k === "ration");
  if (!exiges) {
    const photoConseillee = circ.palier.photo || t.photo;
    if (photos.length) ok(`Justificatif joint (${photos.length})`);
    else if (photoConseillee) warn(`Devis / facture conseillé (${circ.palier.photo ? `${circ.palier.nom} : au-delà de ${formatF(plafondPrecedent(circ.palier, config.seuils))}` : t.nom}) — ${TEXTE_TOLERANCE}`);
    else warn("Aucune photo jointe — facultatif");
  } else if (!photoExigee && t.photo && !photos.length) warn("Facture ou reçu à joindre après le paiement (pièce justificative)");
  else if (photoExigee) {
    photos.length > 0
      ? ok(`Justificatif joint (${photos.length})`)
      : ko(`Photo du devis / de la facture obligatoire (${circ.palier.photo
        ? `${circ.palier.nom} : au-delà de ${formatF(plafondPrecedent(circ.palier, config.seuils))}`
        : t.nom})`);
  } else if (!photos.length) warn("Aucune photo jointe — recommandé pour la caisse");

  // Rations, pièces et maintenance : immatriculation sur chaque ligne, camions de la demande déduits des lignes
  const camions = enginsParLigne(v) && !groupe ? camionsDesLignes(lignes) : nettoyerCamions(listeCamions(v));
  controlerLignes(v, autres, { ok, ko, warn });
  if (t.camion && !pieces && !camions.length) warn("Immatriculation du camion recommandée pour ce type de dépense");
  if (v.type === "ration") {
    const n = (v.beneficiaires || []).length;
    n ? ok(`${n} bénéficiaire(s) des rations`) : warn("Préciser qui bénéficie des rations");
  }
  if (v.type === "ration" && lignes.some((l) => l.mt > 10000)) {
    warn("Ration supérieure à 10 000 F sur une ligne : vérifiez le barème");
  }

  if (pieces) {
    const stock = camions.length === 1 && estPourStock(camions[0]);
    if (stock) ok(`Achat pour le stock du site${sites.length ? ` : ${sites.join(", ")}` : ""}`);
    else {
      camions.length && !camions.some((c) => CAS_SANS_CAMION.includes(c))
        ? ok(`Camion(s) / engin(s) : ${camions.join(", ")}`) : ko("Immatriculation du camion ou de l’engin obligatoire pour une pièce (ou « Pour le stock du site »)");
      v.modele ? ok(`Véhicule : ${v.modele}`) : ko("Indiquer la marque et le modèle du véhicule (ex. HOWO A7 420)");
    }
    if (!v.cause) ko("Indiquer la cause du remplacement");
    const photoPiece = photos.some((p) => p.label === PHOTO_ANCIENNE_PIECE);
    const recentes = [...autres].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    lignes.forEach((l, i) => {
      const p = l.piece || {};
      const n = `Pièce ${i + 1}${p.nom ? ` (${p.nom})` : ""}`;
      if (!p.fam || !p.nom) { ko(`${n} : choisir la famille et la pièce exacte`); return; }
      const ex = exigencesFamille(p.fam);
      let bad = false;
      if (!(p.qte > 0) || !(p.pu > 0)) { ko(`${n} : quantité et prix unitaire obligatoires`); bad = true; }
      if (ex.req && !p.spec) { ko(`${n} : « ${ex.label} » obligatoire`); bad = true; }
      if (!String(p.pos || "").trim()) { ko(`${n} : localisation de la pièce obligatoire (avant gauche… ou « Sans objet »)`); bad = true; }
      else if (ex.pos && p.pos === "Sans objet") { ko(`${n} : préciser la localisation de la pièce (côté, essieu…)`); bad = true; }
      if (ex.ref && !p.ref) {
        if (photoPiece) warn(`${n} : référence non saisie, identification par la photo seulement`);
        else if (!exiges) warn(`${n} : ni référence ni photo de l’ancienne pièce (conseillé ; obligatoire à partir du 25/10 à 6 h)`);
        else { ko(`${n} : référence de la pièce ou photo de l’ancienne pièce obligatoire`); bad = true; }
      }
      if (!bad) ok(`${n} : ${p.qte} × ${formatF(p.pu)}${p.ref ? ` · réf. ${p.ref}` : ""}`);
      if (p.qual === "Occasion") warn(`${n} : pièce d’occasion, vérifier l’état avant paiement`);
      const meme = (d) => (d.lignes || []).find((x) => x.piece && norm(x.piece.nom) === norm(p.nom));
      const cles = camions.map(norm);
      const deja = !stock && camions.length && recentes.find((d) => listeCamions(d).some((c) => cles.includes(norm(c))) && meme(d));
      if (deja) warn(`${n} : déjà demandée pour ${listeCamions(deja).join(", ")} — ${deja.num} du ${formatDate(deja.date)}`);
      const ref = recentes
        .map((d) => ({ d, x: (d.lignes || []).find((x) => x.piece && norm(x.piece.nom) === norm(p.nom)
          && norm(x.piece.spec) === norm(p.spec) && x.piece.pu > 0) }))
        .find((o) => o.x);
      if (ref && p.pu > ref.x.piece.pu * 1.25) {
        warn(`${n} : prix unitaire +${Math.round((p.pu / ref.x.piece.pu - 1) * 100)} % par rapport à ${ref.d.num} (${formatF(ref.x.piece.pu)})`);
      }
    });
    if (v.devis === "1" && circ.palier !== config.seuils[0]) warn("Un seul devis pour ce montant : comparer au moins 2 fournisseurs");
    if (!photoPiece) warn("Photo de l’ancienne pièce ou de sa plaque recommandée");
  }

  // Achat répété pour le même engin dans les 90 jours : motif obligatoire
  for (const r of achatsRepetes(v, ctx.autres || [])) {
    String(v.motifRepetition || "").trim().length >= MOTIF_REPETITION_MIN
      ? warn(`${texteRepetition(r)} — motif : ${String(v.motifRepetition).trim()}`)
      : ko(`${texteRepetition(r)} : indiquer le motif de ce nouvel achat`);
  }

  // Doublon possible : même bénéficiaire, même total, à ±3 jours
  const nb = norm(v.benef);
  const doublon = nb && v.total > 0 && autres.find((d) => norm(d.benef) === nb
    && Math.round(d.total) === Math.round(v.total)
    && Math.abs((new Date(d.date) - new Date(v.date)) / 86400000) <= 3);
  if (doublon) warn(`Doublon possible : ${doublon.num} du ${formatDate(doublon.date)} (${formatF(doublon.total)}, même bénéficiaire)`);

  return { checks: out, bloquant: out.some((c) => c.s === "ko"), circuit: circ };
}
