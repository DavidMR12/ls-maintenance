// =============================================================
// Sites d'entraînement (demande du 07/12/2026, prise de fonction du superviseur M. N'GUESSAN Koffi Jules) :
// deux sites fictifs pour s'exercer à faire les demandes de la Caisse, ouverts jusqu'au vendredi 11/12/2026 à 17 h
// (heure d'Abidjan = UTC). Leurs demandes (`entrainement: true`, numéro ENT-AAMM-NNN) :
// - ne sont visibles que par leur demandeur (jamais dans les listes, totaux, tableaux de dépenses, historiques, exports) ;
// - ne sont ni notifiées aux valideurs, ni payées (aucun mouvement de caisse), ni soumises au pointage ou au planning ;
// - sont supprimées automatiquement après la fermeture (planificateur `purgeEntrainement`), avec leurs fichiers.
// Logique pure (aucune dépendance Firebase).
// =============================================================
/** Sites d'une demande ou de valeurs saisies (`sites`, sinon `site` « A, B ») */
const listeSites = (d) => (Array.isArray(d?.sites) && d.sites.length ? d.sites : String(d?.site || "").split(","))
  .map((s) => String(s || "").trim()).filter(Boolean);

export const SITES_ENTRAINEMENT = ["CML FICTIF ENTRAINEMENT", "KASSERE FICTIF ENTRAINEMENT"];
/** Fermeture : vendredi 11/12/2026 à 17 h 00, heure d'Abidjan (GMT, sans heure d'été) */
export const FIN_ENTRAINEMENT = Date.UTC(2026, 11, 11, 17, 0, 0);
export const PREFIXE_ENTRAINEMENT = "ENT";

const cle = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const CLES = new Set(SITES_ENTRAINEMENT.map(cle));

export const entrainementOuvert = (now = Date.now()) => now < FIN_ENTRAINEMENT;
/** Sites d'entraînement à proposer (liste vide après la fermeture) */
export const sitesEntrainement = (now = Date.now()) => (entrainementOuvert(now) ? [...SITES_ENTRAINEMENT] : []);
export const estSiteEntrainement = (s) => CLES.has(cle(s));
export const estDemandeEntrainement = (d) => !!d && (d.entrainement === true || listeSites(d).some(estSiteEntrainement));
/** Une demande d'entraînement n'est visible que par son demandeur */
export const visibleEntrainement = (d, uid) => !estDemandeEntrainement(d) || (!!uid && d?.demandeur?.uid === uid);
/** Retire les demandes d'entraînement des autres (listes, totaux, rapports) */
export const sansEntrainement = (liste = [], uid = null) => liste.filter((d) => visibleEntrainement(d, uid));

export const MESSAGE_PAIEMENT_ENTRAINEMENT = "Demande d'entraînement : elle n'est jamais payée et ne compte pas dans les dépenses.";
export const MESSAGE_FERME = "Les sites d'entraînement sont fermés depuis le vendredi 11/12/2026 à 17 h.";

/**
 * Contrôle d'une demande (création ou modification) : "" si elle est acceptée, sinon le message de refus.
 * `avant` : la demande avant modification (une demande d'entraînement ne devient pas réelle, ni l'inverse).
 */
export function controlerEntrainement(v, now = Date.now(), avant = null) {
  const sites = listeSites(v);
  const n = sites.filter(estSiteEntrainement).length;
  if (n && n < sites.length) return "Un site d'entraînement ne se mélange pas avec un site réel : faites une demande séparée.";
  if (n && !entrainementOuvert(now)) return MESSAGE_FERME;
  if (avant && estDemandeEntrainement(avant) !== n > 0) {
    return estDemandeEntrainement(avant) ? "Une demande d'entraînement reste sur un site d'entraînement." : "Une demande réelle ne peut pas passer sur un site d'entraînement.";
  }
  return "";
}
