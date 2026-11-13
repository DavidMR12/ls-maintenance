// État affiché d'une demande et classement par priorité (cahier SAF du 12/10/2026, points 1, 2, 13, 15).
// L'état combine le statut, le paiement et les justificatifs ; le serveur le recopie dans la demande
// (`etat`) à chaque action, pour lister les demandes à payer ou à justifier de tous les mois.
import { peutValiderPdrEnCaisse, peutJoindreJustificatif, estDemandeur, paiementRefuse, etapeCourante, aRecuPaiement, aJustificatif, nomCle, rolesEtape, estPayeur, infosEnAttente, sansRecuEnAttente, justificatifFourni, estRepriseMaintenance, fournisseurManquant } from "./permissions.js";

export const ETATS = {
  attente: { libelle: "En attente de validation", court: "En attente", couleur: "#FFC000" },
  a_payer: { libelle: "Validée – à payer", court: "À payer", couleur: "#2F75B5" },
  // Paiement par acomptes (SAF, 23/10/2026) : violet clair, distinct du violet foncé des demandes annulées
  paiement_partiel: { libelle: "Paiement partiel", court: "Paiement partiel", couleur: "#B05CE0" },
  paye_attente: { libelle: "Payée – justificatif en attente", court: "Justif. en attente", couleur: "#ED7D31" },
  justifiee: { libelle: "Payée – justifiée", court: "Justifiée", couleur: "#00B050" },
  refuse: { libelle: "Rejetée", court: "Rejetée", couleur: "#808080" },
  // Annulée : couleur propre, distincte des autres statuts (Service Administratif et Financier, 12/10/2026)
  annule: { libelle: "Annulée", court: "Annulée", couleur: "#7030A0" },
};

/** Clé de l'état : attente | a_payer | paye_attente | justifiee | refuse | annule */
export function etatDe(d) {
  if (d.statut !== "valide") return ETATS[d.statut] ? d.statut : "annule";
  if (!d.paiement) return Array.isArray(d.acomptes) && d.acomptes.length ? "paiement_partiel" : "a_payer";
  return aRecuPaiement(d) && aJustificatif(d) ? "justifiee" : "paye_attente";
}

const NIVEAUX = { N1: "N1", DG: "Direction", RAF: "RAF", TECH: "Resp. technique", OPS: "Resp. opérations", CAISSE: "Caisse", SUP: "Superviseur" };

/** Niveau attendu d'une demande en attente : « RAF », « Direction », « RAF / Direction »… */
export function niveauAttendu(d) {
  const e = etapeCourante(d);
  if (!e) return "";
  if (e.niveau) return e.niveau;
  return [...new Set((e.roles || []).map((r) => NIVEAUX[r] || r))].join(" / ");
}

/** Libellé complet de l'état, avec le niveau attendu pour une demande en attente */
export function libelleEtat(d) {
  if (infosEnAttente(d)) return "En attente d’informations du demandeur";
  if (paiementRefuse(d)) return "Paiement refusé – à corriger par le demandeur";
  const k = etatDe(d);
  const n = k === "attente" ? niveauAttendu(d) : "";
  return n ? `${ETATS.attente.libelle} – ${n}` : ETATS[k].libelle;
}

/**
 * Fournisseur à compléter par le demandeur : demande saisie dans la Caisse (champ présent et vide). Les demandes d'achat
 * de la Maintenance (miroir PDR) et les achats repris se corrigent dans la Maintenance.
 */
export const fournisseurACompleter = (d) => d?.statut === "attente" && d.fournisseur !== undefined && !d.origine?.pdr
  && !estRepriseMaintenance(d) && !infosEnAttente(d) && fournisseurManquant(d);

/**
 * Demande qui attend le demandeur, pas un valideur (demande de David du 13/11/2026 : « En attente » séparé en
 * « À valider » et « À compléter ») : informations demandées sans réponse, fournisseur manquant, paiement refusé à corriger.
 */
export function aCompleterParDemandeur(d) {
  if (paiementRefuse(d)) return true;
  return infosEnAttente(d) || fournisseurACompleter(d);
}

/** Ce qui manque à une demande payée : « reçu de paiement », « pièce justificative » */
export function justificatifsManquants(d) {
  if (etatDe(d) !== "paye_attente") return [];
  return [!aRecuPaiement(d) && "reçu de paiement", !aJustificatif(d) && (sansRecuEnAttente(d) ? "validation de la Direction (sans reçu)" : "pièce justificative")].filter(Boolean);
}

const roles = (u) => (Array.isArray(u?.roles) ? u.roles : []);
/** L'étape revient-elle à cette personne (par son rôle, et par son nom pour une étape nominative) ? */
const etapeDe = (e, u) => {
  if (!e || e.maintenance) return false; // accord donné dans le module Maintenance
  if (e.nom && (e.roles || []).includes("CAISSE")) return roles(u).includes("RAF"); // ancienne étape Koné : la RAF
  return rolesEtape(e).some((r) => roles(u).includes(r)) && (!e.nom || nomCle(u?.nom) === nomCle(e.nom));
};

/**
 * Groupe de priorité d'une demande pour la personne connectée (point 15) :
 * 1 = à valider par elle (pour la caisse habilitée à payer : validées à payer) ;
 * 2 = arrivera chez elle après un niveau précédent (pour la caisse : payées, justificatif en attente) ;
 * 3 = autres demandes.
 * Seul le rôle compte : la validation « partout » de la Direction ne met pas une demande dans son groupe 1.
 */
export function groupePriorite(d, u) {
  if (d.statut === "attente") {
    const c = d.circuit || [];
    const e = c[d.etape];
    // Mêmes règles que peutValider (signalement du 18/10/2026) : la validation finale n'est jamais « à valider » par le
    // compte support, et l'accord Maintenance d'une demande se donne dans le module Maintenance
    // Informations demandées au demandeur : plus « à valider » tant qu'il n'a pas répondu
    if (infosEnAttente(d)) return 3;
    // Demande de David du 13/11/2026 : une demande à compléter par le demandeur (fournisseur manquant) n'est plus en tête
    // chez les valideurs ; elle est en tête chez le demandeur (actionDemandeur)
    if (fournisseurACompleter(d)) return 3;
    if (etapeDe(e, u) && !e?.maintenance && !(e?.finale && u?.support === true)) return 1;
    if (peutValiderPdrEnCaisse(d, u)) return 1; // demande d'achat Maintenance : RAF et Direction valident aussi ici
    if (c.slice((d.etape || 0) + 1).some((e) => etapeDe(e, u))) return 2;
    return 3;
  }
  if (estPayeur(u)) {
    const k = etatDe(d);
    if (k === "a_payer" || k === "paiement_partiel") return 1;
    if (k === "paye_attente") return 2;
  }
  return 3;
}

/** Ce que le demandeur doit faire lui-même sur sa demande (pour un achat repris, le rappel reste à son auteur) */
const actionDemandeur = (d, u) => {
  if (!estDemandeur(d, u)) return "";
  if (paiementRefuse(d)) return "Paiement refusé : à corriger et renvoyer";
  if (fournisseurACompleter(d)) return "Fournisseur manquant : à compléter";
  return peutJoindreJustificatif(d, u) ? "Pièce justificative à joindre" : "";
};

/**
 * Groupe d'affichage selon la personne connectée (demande de David du 02/11/2026) :
 * 1 = à faire par elle ; 2 = ses demandes en cours ; 3 = arrivera chez elle ; 4 = autres demandes en attente ; 5 = le reste.
 */
export function groupeAffichage(d, u) {
  const p = groupePriorite(d, u);
  if (p === 1 || actionDemandeur(d, u)) return 1;
  const k = etatDe(d);
  if (estDemandeur(d, u) && ["attente", "a_payer", "paiement_partiel"].includes(k)) return 2;
  if (p === 2) return 3;
  return k === "attente" ? 4 : 5;
}

/** Action attendue, affichée sur une demande du groupe 1 */
export function actionAttendue(d, u) {
  if (groupePriorite(d, u) === 1) return d.statut === "attente" ? "À valider" : "À payer";
  return actionDemandeur(d, u);
}

/** Titres des groupes : le groupe 3 dépend du rôle de traitement de la personne */
export function titresGroupes(u) {
  const payeur = estPayeur(u);
  const t3 = !payeur ? "Arriveront chez moi après une validation préalable"
    : roles(u).includes("RAF") ? "En attente d’un niveau précédent ou d’un justificatif" : "Payées – justificatif en attente";
  return { 1: "À faire par moi", 2: "Mes demandes en cours", 3: t3, 4: "Autres demandes en attente", 5: "Autres demandes" };
}

/** Classement : groupes d'affichage dans l'ordre */
export function classerParPriorite(liste, u) {
  return liste
    .map((d) => ({ d, g: groupeAffichage(d, u) }))
    // Demande du SAF du 23/10/2026 : dans chaque groupe, la plus récente d'abord (date de création)
    .sort((x, y) => x.g - y.g || (y.d.createdAt || 0) - (x.d.createdAt || 0));
}

/**
 * Formation du 19/10/2026 (point 15, délai fixé par David le 21/10/2026) : une personne qui n'a pas joint la pièce
 * justificative d'une demande payée depuis plus de 48 h ne peut plus faire de nouvelle demande. Un motif d'absence de
 * reçu (en attente de la Direction) compte comme fourni. Les achats repris de la Maintenance ne comptent pas.
 */
export const DELAI_JUSTIFICATIF_HEURES = 48;
export function justificatifsEnRetard(demandes = [], uid, now = Date.now(), heures = DELAI_JUSTIFICATIF_HEURES) {
  if (!uid) return [];
  return demandes.filter((d) => d.demandeur?.uid === uid && d.statut === "valide" && d.paiement?.at && now - d.paiement.at > heures * 3600000
    && !justificatifFourni(d) && !estRepriseMaintenance(d)).sort((a, b) => a.paiement.at - b.paiement.at);
}
export const texteRetardJustificatif = (l) => `Pièce justificative en retard (plus de ${DELAI_JUSTIFICATIF_HEURES} h après le paiement) : ${l.map((d) => d.num).join(", ")}. Joignez-la (ou indiquez le motif d'absence de reçu) avant toute nouvelle demande.`;
