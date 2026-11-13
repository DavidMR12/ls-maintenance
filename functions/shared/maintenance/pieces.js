// =============================================================
// Maintenance V5 — lot M2 (cahier intégral V5.0, §13 à §16) : demande de pièces multi-lignes, quatre validations
// séquentielles (Superviseur → M. Boris Anoma → Mme Tano → Direction générale, toujours, quel que soit le montant :
// réponse de David du 17/10/2026), demande miroir unique dans la Caisse, réception (partielle, non conforme), montage,
// clôture. Aucune dépendance Firebase.
// =============================================================
import { calculerTotaux } from "../caisse/montants.js";
import { moisDe } from "../caisse/outils.js";
import { nettoyerMotifSansTicket, controlerTicketSoumission, controlerTicketFinal } from "./tickets.js";
import { CONFIG_DEFAUT as CONFIG_CAISSE } from "../caisse/config-defaut.js";

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nombre = (v) => { const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
export const norm = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]/g, "");

// ---------------------------------------------------------------- Référentiels
export const ORIGINES = { panne: "Panne", accident: "Accident", entretien: "Entretien", pneus: "Pneus", preventif: "Préventif", autre: "Autre" };
export const NATURES = { nouvelle: "Nouvelle pièce", remplacement: "Remplacement", consommable: "Consommable", prestation: "Reconditionnement / prestation" };
export const URGENCES = { normale: "Normale", urgente: "Urgente", critique: "Critique (matériel immobilisé)" };
export const UNITES = ["pièce", "jeu", "kit", "litre", "mètre", "paire", "carton", "forfait", "heure", "jour"];
/**
 * Deux sortes de demandes (note du service Maintenance du 20/10/2026) : achat de pièces / matériel (fiche article,
 * stock, compatibilité, réception, pose) et règlement de main-d'œuvre / prestation externe (libellé, prestataire,
 * montant, devis ou facture ; ni fiche, ni stock, ni réception : clôturée au paiement). Même circuit de validation.
 */
export const TYPES_DEMANDE = { pieces: "Achat de pièces / matériel", prestation: "Main-d'œuvre / prestation externe" };
export const estPrestation = (d) => d?.typeDemande === "prestation";
/** Moyens de règlement : ceux de la Caisse (même liste, transmis tels quels à la demande de la Caisse) */
export const MODES_REGLEMENT = CONFIG_CAISSE.modes;
export const estModeWave = (m) => /wave|mobile/i.test(String(m || ""));
export const FAMILLES_PIECES = {
  moteur: "Moteur", carburant: "Carburant", refroidissement: "Refroidissement", embrayage: "Embrayage", transmission: "Transmission",
  suspension: "Suspension", direction: "Direction", freinage: "Freinage", electricite: "Électricité", pneumatiques: "Pneumatiques",
  hydraulique: "Hydraulique", carrosserie: "Carrosserie", consommables: "Consommables", lubrifiants: "Huiles et lubrifiants",
  outillage: "Outillage", epi: "EPI", prestation: "Prestation de service", autre: "Autre",
};
/** Avenant V94 (§3) : tout achat de la Maintenance passe par une demande, pièces comme consommables (réponse de David) */
export const MESSAGE_ACHAT_PAR_DEMANDE = "Tout achat de la Maintenance (pièce, consommable, prestation) passe par une demande d'achat : Maintenance > Demandes d'achat. La Caisse la reçoit automatiquement.";
/** La référence (fabricant ou compatible vérifiée) est exigée, sauf pour une prestation */
export const refExigee = (l, d = {}) => l?.famille !== "prestation" && d?.nature !== "prestation";

/**
 * Un pneu (enveloppe) se suit UNIQUEMENT dans le registre Pneumatiques (un pneu = un numéro de série), jamais comme
 * pièce de stock (demande du 17/10/2026 : 80 pneus de Tongon saisis en « pièce » n'apparaissaient pas dans les
 * pneumatiques). Les consommables de pneumatique (chambre à air, valve, rustine, jante…) restent des pièces.
 */
export function estPneu(designation, famille = "") {
  const t = String(designation || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/chambre|valve|rustine|jante|gonfl|compresseur|demonte|cric|ecrou|goujon|enjoliveur|colle|patch|mastic|manometre|\bcle\b/.test(t)) return false;
  return /\bpneu|pneumatique|\benveloppe/.test(t) || (/pneumatique/.test(String(famille || "").toLowerCase()) && !t);
}
export const MESSAGE_PNEU = "Les pneus se suivent un par un (n° de série) : Stock > Pneumatiques > Réception d'un lot (numéros à compléter ensuite si besoin), pas comme une pièce.";

// ---------------------------------------------------------------- Circuit d'approbation (§14)
export const ETAPES = [
  { niveau: 1, cle: "superviseur", label: "Superviseur désigné", qui: "superviseur" },
  { niveau: 2, cle: "technique", label: "M. Boris Anoma (contrôle technique)", qui: "TECH" },
  { niveau: 3, cle: "administratif", label: "Mme Tano (contrôle administratif et financier)", qui: "RAF" },
  { niveau: 4, cle: "direction", label: "Direction générale (accord final)", qui: "DG" },
];
export const STATUTS = {
  brouillon: { nom: "Brouillon", couleur: "#7F7F7F" },
  a_valider: { nom: "À valider", couleur: "#FFC000" },
  renvoyee: { nom: "Renvoyée pour correction", couleur: "#ED7D31" },
  refusee: { nom: "Refusée", couleur: "#C00000" },
  annulee: { nom: "Annulée", couleur: "#7030A0" },
  approuvee: { nom: "Approuvée — achat autorisé", couleur: "#2F75B5" },
  commandee: { nom: "Commandée", couleur: "#2F75B5" },
  en_livraison: { nom: "En livraison", couleur: "#5B9BD5" },
  recue_partielle: { nom: "Reçue partiellement", couleur: "#ED7D31" },
  recue: { nom: "Reçue", couleur: "#00B050" },
  montee: { nom: "Montée / consommée", couleur: "#00B050" },
  cloturee: { nom: "Clôturée", couleur: "#375623" },
};
/**
 * Circuit selon le demandeur (décision de Mme SOULAMA, réunion du 19/10/2026, précisée le 20/10/2026) : les niveaux
 * restent numérotés 1 à 4 (1 superviseur, 2 M. Boris Anoma, 3 RAF, 4 Direction) mais certains sont sautés :
 *  - un superviseur (liste des Opérations, rôle Caisse SUP) ou un responsable de la Maintenance (M. Bouandzi…) fait
 *    sa demande sans superviseur valideur : M. Boris → RAF → Direction ;
 *  - M. Boris (chef de service, rôle TECH) : RAF → Direction ;
 *  - un maintenancier (saisie) : superviseur désigné → M. Boris → RAF → Direction (inchangé).
 * `d.etapes` garde les niveaux de la demande ; une ancienne demande sans `etapes` suit les quatre.
 */
export const MESSAGE_CHAUFFEUR_MAINTENANCE = "Indiquer le chauffeur présent sur le camion (obligatoire pour toute demande de la Maintenance).";
export const etapesDe = (d) => (Array.isArray(d?.etapes) && d.etapes.length ? d.etapes : [1, 2, 3, 4]);
export function etapesPour(u, cfgOps = {}) {
  const sansSuperviseur = u?.roleCaisse === "TECH" || u?.roleCaisse === "SUP" || u?.roleMaintenance === "responsable" || ["DG", "RAF"].includes(u?.roleCaisse)
    || (cfgOps.superviseurs || []).some((x) => x.uid === u?.uid);
  return [...(sansSuperviseur ? [] : [1]), ...(u?.roleCaisse === "TECH" ? [] : [2]), 3, 4];
}
/** Niveau suivant de la demande (ou null après le dernier) */
export const etapeSuivante = (d) => { const l = etapesDe(d); const i = l.indexOf(d.etape); return i >= 0 && i < l.length - 1 ? l[i + 1] : null; };

/**
 * Six catégories disjointes de la liste des demandes d'achat (demande de David du 13/11/2026 : « méli-mélo » des
 * états). Une demande approuvée non payée est « à payer » même si elle est déjà reçue (l'argent reste dû).
 */
export const CATEGORIES_DEMANDE = [
  ["a_valider", "À valider", "#FFC000", "en cours de validation"],
  ["a_corriger", "À corriger", "#ED7D31", "renvoyées, brouillons"],
  ["a_payer", "À payer", "#2F75B5", "approuvées, non payées"],
  ["en_cours", "En cours", "#5B9BD5", "payées : commande, livraison"],
  ["terminees", "Terminées", "#00B050", "reçues, montées, clôturées"],
  ["refusees", "Refusées / annulées", "#808080", ""],
];
export function categorieDemande(d) {
  const s = d?.statut;
  if (s === "refusee" || s === "annulee") return "refusees";
  if (s === "renvoyee" || s === "brouillon") return "a_corriger";
  if (s === "a_valider") return "a_valider";
  if (s === "cloturee") return "terminees";
  if (!d.paiement) return "a_payer";
  if (s === "recue" || s === "montee") return "terminees";
  return "en_cours";
}

export const libelleStatut = (d) => (d?.statut === "a_valider" ? `À valider par ${ETAPES[d.etape - 1]?.label || "?"}` : STATUTS[d?.statut]?.nom || d?.statut);
export const estOuverte = (d) => !["refusee", "annulee", "cloturee", "brouillon"].includes(d?.statut);

/** Rôle Caisse de la personne */
const role = (u) => u?.roleCaisse || u?.c || "";
/** Peut décider à l'étape courante : jamais le demandeur ; superviseur désigné, puis TECH, RAF, DG (pas le support à l'étape finale) */
/**
 * Suppléants de M. Boris Anoma en son absence (décisions de David du 19/10/2026) : la Direction (DG) et Loïc
 * (BOUANDZI ISAAC LOIC KEVANE) — pour la validation des fiches articles, compatibilités, équivalences et pour le visa
 * technique des demandes d'achat. Reconnus par le rôle DG ou par le nom du compte.
 */
export const SUPPLEANTS_VALIDATION = ["BOUANDZI ISAAC LOIC KEVANE"];
export const cleNom = (s) => String(s || "").split(" (")[0].toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
export const estSuppleantTechnique = (u) => role(u) === "DG" || SUPPLEANTS_VALIDATION.some((n) => cleNom(n) === cleNom(u?.nom));
export function peutDecider(d, u) {
  if (d?.statut !== "a_valider" || !u?.uid) return false;
  if (d.demandeur?.uid === u.uid) return false;
  const e = ETAPES[d.etape - 1];
  if (!e) return false;
  // Une même personne ne donne pas deux visas de la même version (ex. la Direction suppléante au visa technique)
  if ((d.visas || []).some((v) => v.decision === "valider" && v.version === (d.version || 1) && v.par?.uid === u.uid)) return false;
  if (e.qui === "superviseur") return d.superviseur?.uid === u.uid;
  if (e.qui === "DG") return role(u) === "DG" && u.support !== true;
  if (e.qui === "TECH" && estSuppleantTechnique(u)) return true;
  return role(u) === e.qui || (u.support === true && e.qui !== "DG");
}

// ---------------------------------------------------------------- Saisie (§13)
export function nettoyerLigne(l) {
  const qte = nombre(l?.qte); const pu = nombre(l?.pu);
  return {
    famille: FAMILLES_PIECES[l?.famille] ? l.famille : "autre", sousSysteme: texte(l?.sousSysteme, 80), composant: texte(l?.composant, 80),
    designation: texte(l?.designation, 160), ref: texte(l?.ref, 60).toUpperCase(), marque: texte(l?.marque, 60), unite: UNITES.includes(l?.unite) ? l.unite : "pièce",
    qte: Number.isFinite(qte) ? qte : 0, pu: Number.isFinite(pu) ? Math.round(pu) : 0, fournisseur: texte(l?.fournisseur, 120),
    motifMalgreStock: texte(l?.motifMalgreStock, 300),
    stockVu: (Array.isArray(l?.stockVu) ? l.stockVu : []).slice(0, 30).map((x) => ({ site: texte(x.site, 60), quantite: Number(x.quantite) || 0 })).filter((x) => x.site && x.quantite > 0),
    photos: (Array.isArray(l?.photos) ? l.photos : []).slice(0, 6).map((p) => ({ path: texte(p.path, 200), url: String(p.url || ""), id: texte(p.id, 80) })).filter((p) => p.path && p.url),
    recue: Number(l?.recue) || 0, nonConforme: Number(l?.nonConforme) || 0, montee: Number(l?.montee) || 0, montages: Array.isArray(l?.montages) ? l.montages : [],
    // Lot P1 : fiche article du référentiel (id technique, code LS et état au moment de la demande)
    articleId: texte(l?.articleId, 60) || null, articleCode: texte(l?.articleCode, 30) || null, articleStatut: texte(l?.articleStatut, 20) || null,
    // Lot P2 : compatibilité avec le matériel au moment de la soumission (instantané, recalculé par le serveur)
    compat: l?.compat && typeof l.compat === "object" ? { niveau: texte(l.compat.niveau, 20), raison: texte(l.compat.raison, 300), regle: texte(l.compat.regle, 40) || null,
      equivalence: texte(l.compat.equivalence, 60) || null, version: Number(l.compat.version) || 0 } : null,
  };
}
// Achat pour plusieurs matériels (consommables, demande de David du 06/11/2026) : `immats` (liste) ; `immat` garde le
// premier matériel (historiques, doublons, réception). Un seul matériel : `immats` reste vide.
export const MAX_MATERIELS = 300;
export function nettoyerImmats(v) {
  const vus = new Set();
  return (Array.isArray(v) ? v : []).map((x) => texte(x, 30).toUpperCase()).filter((x) => x && !vus.has(x) && vus.add(x)).slice(0, MAX_MATERIELS);
}
/** Matériels concernés par la demande (un ou plusieurs) */
export const materielsDe = (d) => (Array.isArray(d?.immats) && d.immats.length > 1 ? d.immats : d?.immat ? [d.immat] : []);
export const plusieursMateriels = (d) => materielsDe(d).length > 1;
/** Libellé court : « LS 101 » ou « 12 matériels (LS 101, LS 102, LS 103, …) » */
export function libelleMateriel(d, max = 3) {
  const m = materielsDe(d);
  return m.length > 1 ? `${m.length} matériels (${m.slice(0, max).join(", ")}${m.length > max ? ", …" : ""})` : d?.immat || "";
}
// Plusieurs chauffeurs, comme dans la Caisse (demande de David du 06/11/2026) : `chauffeurs` (liste) ; `chauffeur`
// garde le texte « A, B » (affichage, recherche, anciens écrans)
export const MAX_CHAUFFEURS_PDR = 20;
export function nettoyerChauffeursPdr(v) {
  const brut = Array.isArray(v?.chauffeurs) && v.chauffeurs.length ? v.chauffeurs : String(v?.chauffeur || "").split(",");
  const vus = new Set();
  return brut.map((n) => texte(n, 100).toUpperCase()).filter((n) => n && !vus.has(n) && vus.add(n)).slice(0, MAX_CHAUFFEURS_PDR);
}
export const chauffeursDe = (d) => nettoyerChauffeursPdr(d);
export const totalLigne = (l) => Math.round((Number(l.qte) || 0) * (Number(l.pu) || 0));
export const totalDemande = (d) => (d?.lignes || []).reduce((s, l) => s + totalLigne(l), 0);
export function nettoyerEntete(v) {
  const immats = nettoyerImmats(v?.immats);
  const chauffeurs = nettoyerChauffeursPdr(v);
  return {
    site: texte(v?.site, 60), immat: immats.length > 1 ? immats[0] : texte(v?.immat, 30).toUpperCase(), immats: immats.length > 1 ? immats : [], marque: texte(v?.marque, 60), compteur: texte(v?.compteur, 20),
    origine: ORIGINES[v?.origine] ? v.origine : "", lien: texte(v?.lien, 60) || null, motif: texte(v?.motif, 500), nature: NATURES[v?.nature] ? v.nature : "",
    urgence: URGENCES[v?.urgence] ? v.urgence : "normale", dateSouhaitee: texte(v?.dateSouhaitee, 10), lieuLivraison: texte(v?.lieuLivraison, 120),
    acheminement: texte(v?.acheminement, 120), receptionnaire: texte(v?.receptionnaire, 80), immobilise: v?.immobilise === true,
    justificationDoublon: texte(v?.justificationDoublon, 300), motifReachat: texte(v?.motifReachat, 300),
    // Lot P3 : ticket lié (instantané posé par le serveur depuis le ticket lui-même) ou motif structuré sans ticket
    motifSansTicket: nettoyerMotifSansTicket(v?.motifSansTicket), justificationDivergence: texte(v?.justificationDivergence, 300),
    // Annexe B « urgence terrain » (réponse de David du 19/10/2026) : demande urgente incomplète (photo / référence
    // manquantes), justifiée, à régulariser avant la validation finale de la Direction
    incomplet: v?.incomplet === true && URGENCES[v?.urgence] && v.urgence !== "normale", justificationIncomplet: texte(v?.justificationIncomplet, 300),
    // Lot P4 : même pièce posée récemment (ou sous garantie) sur ce matériel → décision justifiée
    justificationPoseRapprochee: texte(v?.justificationPoseRapprochee, 300),
    // Paiement par Wave (demande du 20/10/2026) : bénéficiaire et numéro repris dans la demande de la Caisse
    beneficiaire: texte(v?.beneficiaire, 120), wave: String(v?.wave || "").replace(/\D/g, "").slice(0, 10),
    typeDemande: TYPES_DEMANDE[v?.typeDemande] ? v.typeDemande : "pieces", modePaiement: MODES_REGLEMENT.includes(v?.modePaiement) ? v.modePaiement : "",
    // SAF, 29/10/2026 : chauffeur présent sur le camion (demande liée à une panne), repris de la déclaration, modifiable
    chauffeurs, chauffeur: chauffeurs.join(", "),
  };
}
/** Lignes encore à régulariser (urgence incomplète) : photo manquante, ou référence exigée manquante */
// Lignes à régulariser avant l'accord final : photo de la pièce et référence exigée
export const lignesARegulariser = (d, maintenant = Date.now()) => (estPrestation(d) ? [] : (d?.lignes || []).map((l, i) => ({ l, i }))
  .filter(({ l }) => !(l.photos || []).length || (refExigee(l, d) && !String(l.ref || "").trim())));
/** Contrôles avant soumission (le brouillon peut rester incomplet) : renvoie la liste des problèmes */
export function controlerSoumission(d, maintenant = Date.now()) {
  const pb = [];
  if (!d.site) pb.push("Choisir le site.");
  if (!d.immat) pb.push("Choisir l'immatriculation (ou l'identifiant de l'engin).");
  if (etapesDe(d).includes(1)) {
    if (!d.superviseur?.uid) pb.push("Choisir le superviseur valideur dans la liste.");
    if (d.superviseur?.uid && d.superviseur.uid === d.demandeur?.uid) pb.push("Le superviseur valideur ne peut pas être le demandeur.");
  }
  if (d.wave && !/^0\d{9}$/.test(String(d.wave))) pb.push("Numéro Wave : 10 chiffres commençant par 0.");
  if (estModeWave(d.modePaiement) && !d.wave) pb.push("Règlement par Wave : indiquer le numéro Wave du bénéficiaire.");
  const presta = estPrestation(d);
  if (!d.origine) pb.push("Indiquer l'origine (panne, entretien…).");
  // Demande de David du 04/11/2026 : chauffeur exigé pour toute demande de la Maintenance, sans exception (avant : panne seulement)
  if (!String(d.chauffeur || "").trim()) pb.push(MESSAGE_CHAUFFEUR_MAINTENANCE);
  if (!d.nature) pb.push("Indiquer la nature de la demande.");
  if (String(d.motif || "").length < 4) pb.push("Décrire le besoin et l'urgence.");
  if (!(d.lignes || []).length) pb.push("Ajouter au moins une pièce.");
  pb.push(...controlerTicketSoumission(d));
  const urgenceIncomplete = d.incomplet === true && d.urgence !== "normale";
  if (urgenceIncomplete && String(d.justificationIncomplet || "").trim().length < 4) pb.push("Urgence : justifier pourquoi la photo ou la référence manque (à régulariser avant la validation finale).");
  (d.lignes || []).forEach((l, i) => {
    const n = `Ligne ${i + 1}`;
    if (!l.designation) pb.push(`${n} : désignation de la pièce.`);
    if (!(l.qte > 0)) pb.push(`${n} : quantité supérieure à 0.`);
    if (!l.fournisseur) pb.push(`${n} : ${presta ? "prestataire" : "fournisseur"} (obligatoire).`);
    if (presta) { if (!(l.pu > 0)) pb.push(`${n} : montant de la prestation.`); return; }
    if (refExigee(l, d) && !String(l.ref || "").trim() && !urgenceIncomplete) pb.push(`${n} : référence fabricant ou référence compatible vérifiée (obligatoire).`);
    if (estPneu(l.designation, l.famille) && !String(l.ref || "").trim()) pb.push(`${n} : dimension / référence du pneu.`);
    if (!l.photos?.length && !urgenceIncomplete) pb.push(`${n} : au moins une photo de la pièce ou de la référence.`);
    const dispo = l.stockVu || [];
    if (dispo.some((x) => x.quantite >= (Number(l.qte) || 0)) && String(l.motifMalgreStock || "").trim().length < 4) pb.push(`${n} : pièce disponible en stock (${dispo.map((x) => `${x.site} ${x.quantite}`).join(", ")}) : sortie interne, ou motif de l'achat.`);
  });
  return pb;
}
/** ACH-07 : même matériel et même référence (ou désignation) dans une autre demande ouverte → avertissement */
export function doublonsPieces(d, autres = []) {
  const res = [];
  for (const l of d.lignes || []) {
    const k = norm(l.ref) || norm(l.designation);
    if (!k) continue;
    for (const o of autres) {
      if (o.id === d.id || !estOuverte(o) || norm(o.immat) !== norm(d.immat)) continue;
      if ((o.lignes || []).some((x) => (norm(x.ref) || norm(x.designation)) === k)) res.push({ ligne: l.designation, demande: o.id, statut: o.statut });
    }
  }
  return res;
}
/** Le devis est exigé au plus tard avant la validation de Mme Tano (étape 3) */
export const devisFourni = (d) => (d?.devis || []).length > 0;

// ---------------------------------------------------------------- Décisions (§14)
/**
 * Décision au niveau courant : valider (étape suivante, ou « approuvée » après la DG), refuser ou renvoyer pour
 * correction (motif obligatoire, visas conservés dans l'historique). Lève une Error si la décision n'est pas permise.
 */
export function decider(d, { decision, u, note = "", at }) {
  if (!peutDecider(d, u)) throw new Error(d?.demandeur?.uid === u?.uid ? "Vous ne pouvez pas valider votre propre demande." : "Ce n'est pas à vous de décider à cette étape.");
  const e = ETAPES[d.etape - 1];
  const visa = { etape: d.etape, cle: e.cle, label: e.label, decision, par: { uid: u.uid, nom: u.nom }, at, note: texte(note, 500), version: d.version || 1 };
  if (decision !== "valider" && visa.note.length < 4) throw new Error("Indiquer le motif.");
  if (decision === "valider" && d.etape === 3 && !devisFourni(d)) throw new Error("Devis ou proforma obligatoire avant la validation administrative et financière.");
  // Lot P3 : avant l'accord final, ticket exigé pour une panne / un accident, et urgence incomplète régularisée
  if (decision === "valider" && d.etape === ETAPES.length) {
    const t = controlerTicketFinal(d);
    if (t.length) throw new Error(t[0]);
    const r = lignesARegulariser(d);
    if (r.length) throw new Error(`Demande incomplète à régulariser avant la validation finale : ${r.map(({ l, i }) => `ligne ${i + 1} (${l.designation})`).join(", ")} — photo et référence.`);
  }
  const visas = [...(d.visas || []), visa];
  if (decision === "refuser") return { ...d, visas, statut: "refusee" };
  if (decision === "renvoyer") return { ...d, visas, statut: "renvoyee" };
  const suivante = etapeSuivante(d);
  if (!suivante) return { ...d, visas, statut: "approuvee", approuveeLe: at };
  return { ...d, visas, etape: suivante };
}
/** Visas encore valables de la version courante (une correction après visa les annule : tout repart du niveau 1) */
export const visasValables = (d) => (d?.visas || []).filter((v) => v.decision === "valider" && v.version === (d.version || 1));
/** Valideurs à prévenir pour l'étape courante */
export const quiPrevenir = (d) => (d?.statut === "a_valider" ? ETAPES[d.etape - 1]?.qui : null);

// ---------------------------------------------------------------- Réception, montage, clôture (§16)
/**
 * Réception par une personne habilitée du site (pas le demandeur) : quantités reçues conformes par ligne, quantités
 * non conformes en anomalie, BL et photo ; reçue partiellement tant qu'une ligne n'est pas complète.
 */
export function recevoir(d, { lignes = [], bl = "", photo = null, par, at, observation = "" }) {
  if (!["approuvee", "commandee", "en_livraison", "recue_partielle"].includes(d.statut)) throw new Error("Rien à réceptionner pour cette demande.");
  if (par?.uid && par.uid === d.demandeur?.uid) throw new Error("La réception est faite par un responsable habilité du site, pas par le demandeur.");
  if (!texte(bl)) throw new Error("Indiquer le n° du bon de livraison.");
  const nl = d.lignes.map((l, i) => {
    const r = lignes.find((x) => x.index === i) || {};
    const ok = Math.max(0, Number(r.conforme) || 0); const ko = Math.max(0, Number(r.nonConforme) || 0);
    if (l.recue + ok > l.qte - (l.abandonnee || 0)) throw new Error(`Ligne ${i + 1} : quantité reçue supérieure à la quantité demandée.`);
    return { ...l, recue: l.recue + ok, nonConforme: (l.nonConforme || 0) + ko };
  });
  if (!lignes.some((x) => (Number(x.conforme) || 0) + (Number(x.nonConforme) || 0) > 0)) throw new Error("Indiquer au moins une quantité reçue.");
  const complete = nl.every((l) => l.recue + (l.abandonnee || 0) >= l.qte);
  const anomalies = lignes.filter((x) => Number(x.nonConforme) > 0).map((x) => ({ ligne: x.index, quantite: Number(x.nonConforme), motif: texte(x.motif, 200) || "Non conforme", traitee: false }));
  return { ...d, lignes: nl, statut: complete ? "recue" : "recue_partielle",
    receptions: [...(d.receptions || []), { at, par, bl: texte(bl, 60), photo, observation: texte(observation, 300), lignes, anomalies }],
    ...(complete ? { recueLe: at } : {}) };
}
/** Montage d'une quantité reçue sur le matériel (bon de travail, technicien) ; montée quand tout est posé */
export function monter(d, { index, qte, technicien, ot = "", at, par, pose = {} }) {
  const l = d.lignes[index];
  if (!l) throw new Error("Ligne inconnue.");
  const q = Number(qte) || 0;
  if (!(q > 0)) throw new Error("Quantité montée supérieure à 0.");
  if (l.montee + q > l.recue) throw new Error("On ne peut monter que des pièces reçues conformes.");
  if (!texte(technicien)) throw new Error("Indiquer le technicien.");
  const lignes = d.lignes.map((x, i) => (i === index ? { ...x, montee: x.montee + q, montages: [...(x.montages || []), { ...pose, qte: q, technicien: texte(technicien, 80), ot: texte(ot, 30), at, par, immat: pose.immat || d.immat }] } : x));
  const toutMonte = lignes.every((x) => x.montee + (x.abandonnee || 0) >= x.qte);
  return { ...d, lignes, statut: toutMonte ? "montee" : d.statut, ...(toutMonte ? { monteeLe: at } : {}) };
}
/** Clôture : tout monté (ou abandonné), payé dans la Caisse, et aucun écart de réception non traité (lot P4, annexe B) */
export const ecartsOuverts = (d) => (d?.receptions || []).flatMap((r, ri) => (r.anomalies || []).map((a, ai) => ({ ...a, reception: ri, anomalie: ai }))).filter((a) => !a.traitee);
export const peutCloturer = (d) => d?.statut === "montee" && !!d.paiement && !ecartsOuverts(d).length;

// ---------------------------------------------------------------- Demande miroir dans la Caisse (§15)
export const idMiroir = (id) => `pdr-${id}`;
/**
 * Demande de la Caisse correspondante (même structure qu'une demande saisie dans la Caisse) : une ligne par pièce,
 * devis en proformas, circuit des quatre visas donnés uniquement depuis la Maintenance (`maintenance: true`), le
 * dernier étant la validation finale de la Direction ; rien n'est payable avant l'accord final.
 */
export function demandeMiroir(d, { config, now, demandeur }) {
  const presta = estPrestation(d);
  // Plusieurs matériels : pas d'engin par ligne (pas d'« achat répété » faussement attribué au premier camion)
  const multi = plusieursMateriels(d);
  const lignes = d.lignes.map((l) => ({
    lib: `${l.qte} ${l.unite} × ${l.designation}${l.ref ? ` (${l.ref})` : ""} — ${l.fournisseur}`, mt: totalLigne(l), engin: multi ? "" : d.immat,
    ...(presta ? {} : { piece: { fam: l.famille, nom: l.designation, pos: "", spec: l.composant, ref: l.ref, qual: "", qte: l.qte, pu: l.pu, engin: multi ? "" : d.immat } }),
  }));
  const modeWave = (config.modes || []).find((x) => estModeWave(x));
  const mode = (d.modePaiement && (config.modes || []).includes(d.modePaiement) ? d.modePaiement : null) || (d.wave && modeWave) || (config.modes || [])[0] || "";
  const { frais, total } = calculerTotaux(lignes, mode, config.fraisPct);
  const fournisseurs = [...new Set(d.lignes.map((l) => l.fournisseur).filter(Boolean))];
  const date = new Date(now).toISOString().slice(0, 10);
  const circuit = ETAPES.filter((e) => etapesDe(d).includes(e.niveau)).map((e) => ({ label: e.label, roles: e.qui === "superviseur" ? ["SUP"] : [e.qui], niveau: e.cle === "superviseur" ? "Superviseur" : e.qui === "TECH" ? "Resp. maintenance" : e.qui === "RAF" ? "RAF" : "SOULAMA",
    niveauPdr: e.niveau, maintenance: true, ...(e.niveau === ETAPES.length ? { finale: true, strict: true } : {}), fait: null }));
  return {
    type: presta ? "prestation" : "pieces", typeNom: presta ? "Prestation de service" : "Pièces détachées", poste: "", service: "Maintenance", sites: [d.site], site: d.site, date, mois: moisDe(date),
    objet: `${presta ? "Prestation / main-d'œuvre" : "Demande de pièces"} ${d.id} : ${d.lignes.length} ligne(s) pour ${libelleMateriel(d)}`, camions: materielsDe(d), camion: materielsDe(d).join(", "), lignes, montant: totalDemande(d), frais, total, mode,
    benef: d.beneficiaire || fournisseurs.join(", "), groupe: [], beneficiaires: [], wave: d.wave || "", executant: "", executantNom: "", obs: d.motif, modele: d.marque || "",
    fournisseur: fournisseurs.join(", "), chauffeurs: chauffeursDe(d), chauffeur: chauffeursDe(d).join(", "), cause: ORIGINES[d.origine] || "", devis: "", palier: "Demande de pièces (4 visas)",
    proformas: (d.devis || []).map((p, i) => ({ ...p, retenue: i === 0 })), sansProforma: !(d.devis || []).length,
    motifSansProforma: (d.devis || []).length ? "" : "Devis à joindre avant la validation de Mme Tano (module Maintenance)",
    origine: { module: "maintenance", id: d.id, pdr: d.id, type: "demande_pieces", typeNom: "Demande de pièces (Maintenance)", maintenancier: d.demandeur?.nom || "", saisieLe: d.soumiseLe || now, photo: d.lignes[0]?.photos?.[0]?.url || "", ot: d.ticket?.numero || d.lien || "", ticket: d.ticket?.numero || null, description: d.motif },
    num: "", photos: [], circuit, etape: 0, statut: "attente", refus: null, demandeur, paiement: null, recuPaiement: null, justificatif: null, annulation: null,
    createdAt: now, updatedAt: now, urgence: d.urgence,
    histo: [{ at: now, by: { uid: null, nom: d.demandeur?.nom || "Maintenance" }, action: `Demande de pièces ${d.id} soumise dans la Maintenance`, note: "" }],
  };
}
/** Report des visas de la Maintenance dans la demande miroir (étape courante, décisions, statut) */
export function miroirApresDecision(m, d, now) {
  const visas = visasValables(d);
  const circuit = m.circuit.map((c, i) => {
    const v = visas.find((x) => x.etape === (c.niveauPdr ?? i + 1));
    return { ...c, fait: v ? { at: v.at, by: v.par, note: v.note || "Validé dans le module Maintenance" } : null };
  });
  const dernier = (d.visas || []).at(-1);
  const base = { ...m, circuit, updatedAt: now };
  if (d.statut === "refusee") return { ...base, statut: "refuse", refus: { at: dernier.at, by: dernier.par, motif: dernier.note, maintenance: true }, histo: [...m.histo, { at: now, by: dernier.par, action: `Refusée (${dernier.label})`, note: dernier.note }] };
  if (d.statut === "annulee") return { ...base, statut: "annule", annulation: { at: now, by: d.annulation?.par || { uid: null, nom: "Maintenance" }, motif: d.annulation?.motif || "Annulée dans la Maintenance" } };
  if (d.statut === "approuvee") return { ...base, statut: "valide", etape: circuit.length - 1, histo: [...m.histo, { at: now, by: dernier.par, action: "Accord final de la Direction (module Maintenance) : achat autorisé", note: dernier.note }] };
  if (d.statut === "renvoyee") return { ...base, statut: "attente", etape: 0, histo: [...m.histo, { at: now, by: dernier.par, action: `Renvoyée pour correction (${dernier.label})`, note: dernier.note }] };
  const pos = circuit.findIndex((c) => (c.niveauPdr ?? 0) === d.etape);
  return { ...base, statut: "attente", etape: pos >= 0 ? pos : Math.max(0, d.etape - 1), histo: dernier ? [...m.histo, { at: now, by: dernier.par, action: `Validé : ${dernier.label}`, note: dernier.note }] : m.histo };
}

// ---------------------------------------------------------------- Stock disponible et réachats (avenant V94, §3.2 et §4.3)
/** Clé d'une pièce pour le rapprochement : référence normalisée, sinon désignation normalisée */
export const clePiece = (l) => norm(l?.ref) || norm(l?.designation || l?.nom || l?.part);
/** Filtres, décanteurs : consommables de chaque vidange, hors alertes de réachat (même règle que l'achat répété) */
export const estFiltrant = (l) => /filtr|d[ée]canteur/i.test(String(l?.designation || l?.nom || ""));

/**
 * Disponibilités par site dans le stock unique pour une ligne (même référence ou même désignation) : à proposer avant
 * tout nouvel achat (sortie interne) ; acheter quand même exige un motif.
 */
export function stockDisponible(stock = [], l) {
  const k = clePiece(l); const kd = norm(l?.designation);
  if (!k && !kd) return [];
  const par = new Map();
  for (const a of stock) {
    const q = Number(a.quantity) || 0;
    if (q <= 0) continue;
    if (!((norm(a.ref) && norm(a.ref) === norm(l?.ref)) || (kd && norm(a.part) === kd))) continue;
    par.set(a.site || "?", (par.get(a.site || "?") || 0) + q);
  }
  return [...par].map(([site, quantite]) => ({ site, quantite })).sort((a, b) => b.quantite - a.quantite);
}

export const JOURS_REACHAT = 90;
/** Un « achat » = une opération réellement effectuée (payée), jamais le nombre d'unités ni les réceptions successives */
export const achatEffectue = (d) => !!d?.paiement && !["refusee", "annulee"].includes(d?.statut);
/** Achats de la même pièce : demandes de la Maintenance (et achats anciens de la Caisse fournis sous la même forme) */
export function achatsDeLaPiece(l, achats = [], { sauf = null } = {}) {
  const k = clePiece(l);
  if (!k || estFiltrant(l)) return [];
  const res = [];
  for (const d of achats) {
    if (d.id === sauf || !achatEffectue(d)) continue;
    for (const x of d.lignes || []) if (clePiece(x) === k) res.push({ demande: d.id, num: d.caisseNum || d.num || d.id, at: d.paiement.at || d.soumiseLe || 0, site: d.site || "", immat: d.immat || "",
      quantite: Number(x.qte) || 0, pu: Number(x.pu) || 0, fournisseur: x.fournisseur || "" });
  }
  return res.sort((a, b) => b.at - a.at);
}
/**
 * Réachats d'une demande, ligne par ligne : achat de moins de 3 mois (alerte, justification obligatoire, pas de
 * blocage définitif) et rang de l'achat dans l'historique cumulé de l'entreprise (3e achat → Direction générale).
 */
// Lot P4 (§10 « Récurrence ») : périmètre et période de la règle du 3e achat, paramétrables (réponse de David du
// 19/10/2026 : même pièce, même matériel, sur 12 mois). Sans paramètre : toute la flotte, sans limite (ancien calcul).
export const PERIMETRES_ACHAT = { materiel: "Même pièce, même matériel", site: "Même pièce, même site", flotte: "Même pièce, toute la flotte" };
export const CONFIG_ACHATS_DEFAUT = { perimetre: "materiel", mois: 12, joursPoseRapprochee: 180 };
export function fusionnerConfigAchats(c) {
  const mois = Math.round(Number(c?.mois));
  const jours = Math.round(Number(c?.joursPoseRapprochee));
  return { perimetre: PERIMETRES_ACHAT[c?.perimetre] ? c.perimetre : CONFIG_ACHATS_DEFAUT.perimetre, mois: mois >= 1 && mois <= 60 ? mois : CONFIG_ACHATS_DEFAUT.mois,
    joursPoseRapprochee: jours >= 7 && jours <= 1095 ? jours : CONFIG_ACHATS_DEFAUT.joursPoseRapprochee };
}
/** Un achat précédent compte-t-il pour la règle (même matériel / même site, dans la période) ? */
export function dansPerimetre(a, d, { perimetre = "flotte", mois = null } = {}, now = Date.now()) {
  if (mois && a.at < now - mois * 30.4375 * 86400000) return false;
  if (perimetre === "materiel") return !!norm(d?.immat) && norm(a.immat) === norm(d.immat);
  if (perimetre === "site") return !!d?.site && a.site === d.site;
  return true;
}
/** Clé d'une alerte « 3e achat » : une seule fois par pièce, par périmètre et par rang (« une seule fois pour ce seuil ») */
export const cleAlerteAchat = (l, d, { perimetre = "flotte" } = {}, rang) => [clePiece(l), perimetre === "materiel" ? norm(d?.immat) : perimetre === "site" ? norm(d?.site) : "FLOTTE", rang].join("_");
export function reachats(d, achats = [], now = Date.now(), opts = {}) {
  const res = [];
  for (const l of d.lignes || []) {
    if (estPrestation(d) || l.famille === "prestation") continue;
    const prec = achatsDeLaPiece(l, achats, { sauf: d.id });
    if (!prec.length) continue;
    // Achat de moins de 3 mois : la même pièce, où qu'elle ait été achetée (§10 « Achat < 3 mois »)
    const recents = prec.filter((a) => now - a.at <= JOURS_REACHAT * 86400000);
    // Rang : seulement les achats du périmètre et de la période de la règle du 3e achat
    const perimetre = prec.filter((a) => dansPerimetre(a, d, opts, now));
    res.push({ cle: clePiece(l), designation: l.designation, ref: l.ref || "", precedents: perimetre.length, rang: perimetre.length + 1, recents: recents.slice(0, 5), dernier: prec[0],
      operations: perimetre.slice(0, 3), perimetre: opts.perimetre || "flotte", mois: opts.mois || null });
  }
  return res;
}
export const reachatRecent = (r) => (r || []).some((x) => x.recents.length > 0);
export const troisiemeAchat = (r) => (r || []).some((x) => x.rang >= 3);
export const texteReachat = (x) => `${x.designation}${x.ref ? ` (${x.ref})` : ""} : ${x.rang >= 2 ? `${x.rang}e achat${x.perimetre === "materiel" ? " sur ce matériel" : x.perimetre === "site" ? " sur ce site" : ""}${x.mois ? ` en ${x.mois} mois` : ""}` : "déjà achetée"}${x.dernier ? ` — dernier le ${new Date(x.dernier.at).toISOString().slice(0, 10)}, ${x.dernier.site || ""} ${x.dernier.immat || ""}, ${x.dernier.quantite} × ${x.dernier.pu} F, ${x.dernier.fournisseur || "?"} (${x.dernier.num})` : ""}`;
