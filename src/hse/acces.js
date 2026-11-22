// Accès au module HSE, séparé de l'écran (v334)
import { VALIDEUR_HSE } from "../../functions/shared/caisse/circuit.js";

export const estRhHabilite = (s, configRH) => !!s?.uid && !!s?.roleCaisse && (configRH?.habiliteUids || []).includes(s.uid);
// Premier valideur des demandes HSE (06/11/2026) : ouvre le module et voit toutes les demandes du service
export const estValideurHse = (s) => !!s?.roleCaisse && s.roleCaisse !== "DG" && String(s?.nom || "").trim().toUpperCase() === VALIDEUR_HSE;
export const accesHse = (s, configRH) => !!(s?.support || ["HSE", "RAF", "CAISSE", "DG"].includes(s?.roleCaisse) || estRhHabilite(s, configRH) || estValideurHse(s));
