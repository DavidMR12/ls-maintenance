// Solde de la caisse : visibilité, seuil d'alerte, montants des mouvements.
//
// Le solde est tenu par le serveur (functions/caisse.js) dans caisse_solde/actuel :
//   - « solde » (départ ou recomptage) : le solde devient le montant compté ;
//   - « appro » (approvisionnement) : le solde augmente ;
//   - « paiement » : chaque demande marquée payée (tous modes) le diminue de son total.
// Chaque mouvement est tracé dans caisse_mouvements (lecture seule côté application).

export const SEUIL_SOLDE_DEFAUT = 1500000;

/** Qui voit le solde : RAF et DG (Axelle TANO et Léonie Soulama), plus le support technique */
export const peutVoirSolde = (u) =>
  !!u && (u.support === true || (Array.isArray(u.roles) && (u.roles.includes("RAF") || u.roles.includes("DG"))));

/** Le solde est-il sous le seuil d'alerte ? (seuil absent : valeur par défaut) */
export function soldeBas(solde, seuil) {
  if (typeof solde !== "number" || !Number.isFinite(solde)) return false;
  const s = Number.isFinite(Number(seuil)) && Number(seuil) >= 0 ? Number(seuil) : SEUIL_SOLDE_DEFAUT;
  return solde < s;
}

/** Montant d'un mouvement saisi : entier positif (FCFA), sinon null */
export function montantMouvement(m) {
  const n = Math.round(Number(String(m ?? "").replace(/[\s ]/g, "")));
  return Number.isFinite(n) && n > 0 && n <= 1e11 ? n : null;
}
