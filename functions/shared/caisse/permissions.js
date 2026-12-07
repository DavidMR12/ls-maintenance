// Permissions sur une demande. Utilisées par l'écran (boutons affichés)
// ET par les Cloud Functions (refus côté serveur) : une seule source de vérité.
//
// utilisateur = { uid, nom, roles: ["DG", "RAF", …] } (rôles Caisse de la personne connectée)

import { estDemandeEntrainement } from "./entrainement.js";

const a = (u, role) => Array.isArray(u?.roles) && u.roles.includes(role);

// Droits par profil (cahier SAF du 12/10/2026, point 9). La « comptabilité » du cahier est le profil Caisse.
// Les responsables technique et opérations (profils Maintenance) gardent leur accès.
export const ROLES_VOIENT_TOUT = ["DG", "RAF", "CAISSE", "TECH", "OPS"];
/** Types suivis par le valideur N1 */
export const TYPES_N1 = ["ration", "transport", "route", "prestation", "carburant"]; // frais de route ajoutés le 26/10/2026, prestations le 10/11/2026

/** Rôles d'une étape. Une étape « N1 » créée avant le rôle N1 (rôle OPS + nom) accepte aussi le rôle N1. */
export const rolesEtape = (e) => {
  const r = Array.isArray(e?.roles) ? e.roles : [];
  return e?.niveau === "N1" && !r.includes("N1") ? [...r, "N1"] : r;
};

/** Valideur n° 2 des rations et du transport des chauffeurs (Mme SORO, Direction, 30/11/2026), reconnue par son nom quel que soit son rôle Caisse */
export const NOM_VALIDEUR_RATIONS = "YTE FATIMAH KPILE";
export const TYPES_VALIDEUR_RATIONS = ["ration", "transport"]; // valideur n° 2 des rations et du transport des chauffeurs (30/11/2026)
export const estValideurRations = (u) => nomCle(u?.nom) === nomCle(NOM_VALIDEUR_RATIONS);

/** Voit toutes les demandes (listes, recherches, exports) */
export const voitToutesLesDemandes = (u) => ROLES_VOIENT_TOUT.some((r) => a(u, r));

/** Une demande précise est-elle visible ? Les siennes, celles de transport et ration pour le N1, tout pour les autres. */
export function peutVoirDemande(d, u) {
  return voitToutesLesDemandes(u) || estDemandeur(d, u) || (a(u, "N1") && TYPES_N1.includes(d?.type))
    || (estValideurRations(u) && TYPES_VALIDEUR_RATIONS.includes(d?.type));
}

/** Rôles qui peuvent être habilités à payer : la caisse, et la RAF qui la supplée (décision du 12/10/2026) */
export const ROLES_PAYEURS = ["CAISSE", "RAF"];
/** Opérations journalières (point 8) : RAF, Direction, caisse ; le N1 pour le transport et les rations */
export const peutVoirOperations = (u) => u?.support === true || ["RAF", "DG", "CAISSE", "N1"].some((r) => a(u, r));

/** Habilité(e) à payer : rôle Caisse ou RAF, et habilitation donnée par la Direction (code de caisse, point 11) */
export const estPayeur = (u) => ROLES_PAYEURS.some((r) => a(u, r)) && u?.payeur === true;

/** Étape en cours (seulement pour une demande en attente) */
export const etapeCourante = (d) => (d.statut === "attente" ? d.circuit?.[d.etape] || null : null);

/** La demande a-t-elle été formulée par cet utilisateur ? */
export const estDemandeur = (d, u) => !!(u?.uid && d.demandeur?.uid && d.demandeur.uid === u.uid);

/** Achats d'articles (pièces, pneus, fournitures) : photo des articles exigée avec le reçu, après paiement */
export const TYPES_ARTICLES = ["pieces", "pneu", "fourn"];
export const exigePhotoArticles = (d) => TYPES_ARTICLES.includes(d?.type);

/** Demande reprise automatiquement d'un achat du module Maintenance (shared/caisse/reprise-maintenance.js) */
export const ORIGINE_MAINTENANCE = "maintenance";
export const estRepriseMaintenance = (d) => d?.origine?.module === ORIGINE_MAINTENANCE;

/** Demande envoyée sans fournisseur (avant la règle) : à corriger avant toute validation */
export const fournisseurManquant = (d) => String(d?.fournisseur || "").trim().length < 2;

export const nomCle = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

/** Informations complémentaires demandées au demandeur, pas encore fournies (v108) : la demande est en suspens */
export const infosEnAttente = (d) => d?.statut === "attente" && d?.infos?.attente === true;

/**
 * Demande d'achat de la Maintenance (demande miroir PDR) : la RAF (contrôle administratif et financier) et la Direction
 * (accord final) valident aussi depuis la Caisse (demande du 21/10/2026). La décision est envoyée au module Maintenance
 * (commande deciderDemandePieces), qui reste la seule source du circuit : les deux modules restent identiques.
 */
export function peutValiderPdrEnCaisse(d, u) {
  if (d?.statut !== "attente" || !d?.origine?.pdr || infosEnAttente(d)) return false;
  const e = etapeCourante(d);
  if (!e?.maintenance) return false;
  if (d.demandeur?.uid && d.demandeur.uid === u?.uid) return false;
  // Anciennes demandes (avant la v117) : pas de niveauPdr dans la copie Caisse, niveau déduit de l'étape
  const niveau = Number(e.niveauPdr) || (e.finale || (e.roles || []).includes("DG") ? 4 : (e.roles || []).includes("RAF") ? 3 : 0);
  if (niveau === 3) return a(u, "RAF");
  if (niveau === 4) return a(u, "DG") && u?.support !== true;
  return false;
}
/** Accord final d'une demande d'achat Maintenance en attente : réservé à M. ou Mme SOULAMA (message au compte support) */
export const accordFinalPdrReserve = (d, u) => d?.statut === "attente" && !!d?.origine?.pdr && u?.support === true && !!etapeCourante(d)?.finale;

export function peutValider(d, u, config) {
  return !infosEnAttente(d) && peutValiderEtape(d, u, config);
}

/** Droit de valider l'étape en cours, sans tenir compte d'une demande d'informations en suspens */
export function peutValiderEtape(d, u, config) {
  const e = etapeCourante(d);
  if (!e) return false;
  // Accord du responsable maintenance d'une demande reprise : donné seulement dans le module Maintenance
  if (e.maintenance) return false;
  // Validation finale SOULAMA : la Direction seulement, jamais le compte support (demande du SAF du 14/10/2026)
  if (e.finale) return a(u, "DG") && u?.support !== true;
  const parRole = rolesEtape(e).some((r) => a(u, r));
  // Ancienne première étape des salaires (Caisse, KONE TILOKENI) : Mme Koné ne valide plus, la RAF la supplée
  if (e.nom && (e.roles || []).includes("CAISSE")) return a(u, "RAF");
  // Étape RH des rations : la personne nommée, quel que soit son rôle Caisse (pas le compte support)
  if (e.nom && e.niveau === "RH") return u?.support !== true && nomCle(u?.nom) === nomCle(e.nom);
  if (e.nom) return parRole && nomCle(u?.nom) === nomCle(e.nom); // étape réservée à une personne
  if (e.strict) return parRole; // ordre hiérarchique strict : pas de validation « partout »
  return parRole || (!!config.dgPartout && a(u, "DG"));
}

export function peutRefuser(d, u, config) {
  if (d.statut !== "attente") return false;
  return peutValiderEtape(d, u, config) || a(u, "DG") || a(u, "RAF");
}

// Demande d'informations complémentaires (demande de la Direction du 18/10/2026) : troisième choix à côté de
// Valider et Refuser. La demande reste en attente à la même étape, sans validation possible, jusqu'à la réponse.
/** Qui peut demander des informations : le valideur de l'étape en cours, ou la Direction à tout moment de l'attente */
export function peutDemanderInfos(d, u, config) {
  if (d.statut !== "attente" || infosEnAttente(d)) return false;
  return peutValiderEtape(d, u, config) || a(u, "DG");
}
/** Qui répond : le demandeur (ou la personne qui a saisi la demande pour lui) ; pour un achat repris, aussi le responsable technique */
export function peutRepondreInfos(d, u) {
  if (!infosEnAttente(d) || !u?.uid) return false;
  const saisiePar = d.histo?.[0]?.by?.uid;
  return estDemandeur(d, u) || saisiePar === u.uid || (estRepriseMaintenance(d) && a(u, "TECH"));
}

/** Payer : seulement la caisse habilitée, avec son code individuel (vérifié par le serveur) */
export function peutPayer(d, u) {
  if (d.statut !== "valide" || d.paiement || estDemandeEntrainement(d)) return false;
  return estPayeur(u);
}
/**
 * « Refuser le paiement » (formation du 19/10/2026, point 19 ; règle de David du 21/10/2026) : à côté de « Marquer
 * payé », pour la caisse habilitée à payer, la RAF et la Direction ; motif obligatoire ; la demande revient au
 * demandeur, qui la corrige et la renvoie (le circuit repart du début).
 */
export function peutRefuserPaiement(d, u) {
  if (d.statut !== "valide" || d.paiement || avecAcomptes(d)) return false; // un acompte déjà versé : plus de refus
  return estPayeur(u) || a(u, "RAF") || a(u, "DG");
}
export const paiementRefuse = (d) => d?.statut === "refuse" && d?.refus?.paiement === true;

// Après paiement, deux documents (cahier SAF, point 2) :
//  - le reçu de paiement ou la preuve de transfert (Wave, banque), joint par la caisse — au paiement
//    (`paiement.photo`) ou après (`recuPaiement`) ;
//  - la pièce justificative de la dépense (facture, ticket, bon), jointe par le demandeur (`justificatif`).
// Une demande payée avant ce découpage avec son ancien « reçu » (`recu`) compte comme complète.
export const aRecuPaiement = (d) => !!(d?.paiement?.photo || d?.recuPaiement || d?.recu || (d?.recusPaiement || []).length);
const avecAcomptes = (d) => Array.isArray(d?.acomptes) && d.acomptes.length > 0;
/** Justificatif accepté : pièce jointe, ou « sans reçu » validé par la Direction (formation du 19/10/2026, point 15) */
export const aJustificatif = (d) => !!((d?.justificatif && (!d.justificatif.sansRecu || d.justificatif.validation === "validee")) || d?.recu);
/** Le demandeur a fait sa part : pièce jointe, ou motif d'absence de reçu (même en attente de la Direction) */
export const justificatifFourni = (d) => !!(d?.justificatif || d?.recu);
export const sansRecuEnAttente = (d) => d?.justificatif?.sansRecu === true && d.justificatif.validation === "attente";

/** Reçu de paiement : la caisse, ou la personne habilitée qui a payé */
export function peutJoindreRecuPaiement(d, u) {
  // Demande du SAF du 23/10/2026 : la comptabilité (CAISSE, RAF, payeurs habilités) joint les reçus d'une demande payée
  // ou en paiement partiel ; plusieurs reçus possibles (un par acompte), même si un reçu est déjà joint
  if (d.statut !== "valide" || !(d.paiement || avecAcomptes(d))) return false;
  return a(u, "CAISSE") || a(u, "RAF") || estPayeur(u);
}

/** Pièce justificative : le demandeur (ou le coursier) pour ses propres demandes */
export function peutJoindreJustificatif(d, u) {
  if (d.statut !== "valide" || !d.paiement || justificatifFourni(d)) return false;
  // Achat repris de la Maintenance : aussi le responsable technique, la RAF ou la Direction (l'auteur n'a pas toujours la Caisse)
  return estDemandeur(d, u) || (estRepriseMaintenance(d) && ["TECH", "RAF", "DG"].some((r) => a(u, r)));
}

/** Avant la première validation (ou après un rejet, pour la renvoyer corrigée) : le demandeur seulement */
const avantPremiereValidation = (d) => (d.statut === "attente" && !d.etape) || d.statut === "refuse";

// Achat repris de la Maintenance : il se corrige ou se supprime dans le module Maintenance
export function peutModifier(d, u) {
  // Lot de rations : calculé par le Pointage, jamais retouché dans la Caisse ; rejeté, il repart du Pointage
  if (d?.origine?.module === "pointage") return false;
  // Informations demandées par un valideur : le demandeur peut aussi corriger sa demande (réponse de David du 19/10/2026)
  if (infosEnAttente(d) && !estRepriseMaintenance(d)) return peutRepondreInfos(d, u);
  return avantPremiereValidation(d) && estDemandeur(d, u) && !estRepriseMaintenance(d);
}

/** Le demandeur avant la première validation ; la RAF et la Direction, avec motif, jusqu'au paiement */
export const annulationParDemandeur = (d, u) => avantPremiereValidation(d) && estDemandeur(d, u) && !estRepriseMaintenance(d);
export function peutAnnuler(d, u) {
  if (d.statut === "annule" || d.paiement || avecAcomptes(d)) return false;
  if (annulationParDemandeur(d, u)) return true;
  return (a(u, "RAF") || a(u, "DG")) && (d.statut === "attente" || d.statut === "valide");
}

/** Paramètres de la caisse : réservés à la DG */
export const peutParametrer = (u) => a(u, "DG");

/** Exécutants possibles du paiement : comptes habilités à payer */
export const ROLES_EXECUTANTS = ["CAISSE", "RAF"];
/** Comptes (liste `utilisateurs`) proposés comme exécutant du paiement : habilités à payer */
export const executantsPossibles = (utilisateurs) =>
  (utilisateurs || []).filter((x) => x.actif !== false && ROLES_PAYEURS.includes(x.roleCaisse) && x.payeur === true);
