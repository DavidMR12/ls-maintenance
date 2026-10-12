// Permissions sur une demande. Utilisées par l'écran (boutons affichés)
// ET par les Cloud Functions (refus côté serveur) : une seule source de vérité.
//
// utilisateur = { uid, nom, roles: ["DG", "RAF", …] } (rôles Caisse de la personne connectée)

const a = (u, role) => Array.isArray(u?.roles) && u.roles.includes(role);

/** Étape en cours (seulement pour une demande en attente) */
export const etapeCourante = (d) => (d.statut === "attente" ? d.circuit?.[d.etape] || null : null);

/** La demande a-t-elle été formulée par cet utilisateur ? */
export const estDemandeur = (d, u) => !!(u?.uid && d.demandeur?.uid && d.demandeur.uid === u.uid);

/** Achats d'articles (pièces, pneus, fournitures) : photo des articles exigée avec le reçu, après paiement */
export const TYPES_ARTICLES = ["pieces", "pneu", "fourn"];
export const exigePhotoArticles = (d) => TYPES_ARTICLES.includes(d?.type);

/** Demande envoyée sans fournisseur (avant la règle) : à corriger avant toute validation */
export const fournisseurManquant = (d) => String(d?.fournisseur || "").trim().length < 2;

export const nomCle = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

export function peutValider(d, u, config) {
  const e = etapeCourante(d);
  if (!e) return false;
  const parRole = e.roles.some((r) => a(u, r));
  if (e.nom) return parRole && nomCle(u?.nom) === nomCle(e.nom); // étape réservée à une personne
  if (e.strict) return parRole; // ordre hiérarchique strict : pas de validation « partout »
  return parRole || (!!config.dgPartout && a(u, "DG"));
}

export function peutRefuser(d, u, config) {
  if (d.statut !== "attente") return false;
  return peutValider(d, u, config) || a(u, "DG") || a(u, "RAF");
}

export function peutPayer(d, u) {
  if (d.statut !== "valide" || d.paiement) return false;
  return a(u, "CAISSE") || a(u, "RAF") || a(u, "DG");
}

// Après paiement, deux documents (cahier SAF, point 2) :
//  - le reçu de paiement ou la preuve de transfert (Wave, banque), joint par la caisse — au paiement
//    (`paiement.photo`) ou après (`recuPaiement`) ;
//  - la pièce justificative de la dépense (facture, ticket, bon), jointe par le demandeur (`justificatif`).
// Une demande payée avant ce découpage avec son ancien « reçu » (`recu`) compte comme complète.
export const aRecuPaiement = (d) => !!(d?.paiement?.photo || d?.recuPaiement || d?.recu);
export const aJustificatif = (d) => !!(d?.justificatif || d?.recu);

export function peutJoindreRecuPaiement(d, u) {
  if (d.statut !== "valide" || !d.paiement || aRecuPaiement(d)) return false;
  return a(u, "CAISSE") || a(u, "RAF") || a(u, "DG");
}

export function peutJoindreJustificatif(d, u) {
  if (d.statut !== "valide" || !d.paiement || aJustificatif(d)) return false;
  return estDemandeur(d, u) || a(u, "DG");
}

export function peutModifier(d, u) {
  if (d.statut === "attente" && d.etape === 0 && (estDemandeur(d, u) || a(u, "DG"))) return true;
  if (d.statut === "refuse" && (estDemandeur(d, u) || a(u, "DG"))) return true;
  return false;
}

export function peutAnnuler(d, u) {
  if (d.statut === "annule") return false;
  if (d.statut === "attente" && (estDemandeur(d, u) || a(u, "DG") || a(u, "RAF"))) return true;
  if (d.statut === "valide" && !d.paiement && a(u, "DG")) return true;
  return false;
}

/** Paramètres de la caisse : réservés à la DG */
export const peutParametrer = (u) => a(u, "DG");

/** Exécutants possibles du paiement : membres Caisse ou RAF */
export const ROLES_EXECUTANTS = ["CAISSE", "RAF"];
