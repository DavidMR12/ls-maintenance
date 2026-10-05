// Numérotation : LS-AAMM-NNN (demandes) et PN-AAMM-NNN (lots de pneus).
// Le mois est celui de la date de la dépense / de la réception. Le compteur
// (un par mois et par préfixe) est incrémenté côté serveur, dans une transaction.
import { pad } from "./outils.js";

/** Identifiant du compteur Firestore : « LS-2610 », « PN-2610 » */
export const cleCompteur = (prefixe, ym) => `${prefixe}-${ym.slice(2, 4)}${ym.slice(5, 7)}`;

/** Numéro formaté à partir du compteur : LS-2610-014 */
export const formaterNumero = (prefixe, ym, n) => `${cleCompteur(prefixe, ym)}-${pad(n, 3)}`;
