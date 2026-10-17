// Notification au valideur suivant (cahier SAF du 12/10/2026, point 7) : pour les rations et le
// transport du personnel, chaque fois qu'une demande arrive à une étape (création, validation de
// l'étape précédente, renvoi après correction), les personnes de cette étape reçoivent une notification.
import { formatF } from "./outils.js";
import { niveauAttendu } from "./etat.js";
import { rolesEtape } from "./permissions.js";

export const TYPES_NOTIFIES = ["ration", "transport"];

/** Achat répété (90 jours) : notification à la Direction technique et au HSE, une seule fois par demande */
export function notificationRepetition(avant, apres, id = "") {
  if (!apres?.repetition?.achats?.length || avant?.repetition?.achats?.length) return null;
  if (apres.statut === "annule" || apres.statut === "refuse") return null;
  const r = apres.repetition.achats[0];
  const autres = apres.repetition.achats.length - 1;
  return {
    titre: `⚠️ Achat répété : ${r.piece} pour ${r.engin}${autres > 0 ? ` (+${autres})` : ""}`,
    corps: [apres.num, `déjà acheté dans les ${apres.repetition.jours} jours (${r.achats.map((a) => a.num).join(", ")})`,
      apres.repetition.motif && `Motif : ${apres.repetition.motif}`, apres.demandeur?.nom && `Demandé par ${apres.demandeur.nom}`].filter(Boolean).join(" · "),
    tag: `caisse-repetition-${id || apres.num}`,
  };
}

/**
 * Notification à envoyer après l'écriture d'une demande, ou null.
 * @returns {{ roles: string[], nom: string|null, titre: string, corps: string, tag: string }|null}
 */
export function notificationValidation(avant, apres, id = "") {
  if (!apres || apres.statut !== "attente") return null;
  if (avant && avant.statut === "attente" && avant.etape === apres.etape) return null;
  const e = (apres.circuit || [])[apres.etape];
  // Validation finale SOULAMA : M. et Mme SOULAMA sont prévenus pour toutes les demandes
  if (!e || (!TYPES_NOTIFIES.includes(apres.type) && !e.finale)) return null;
  // Étape décidée dans le module Maintenance (demande de pièces) : la Maintenance prévient elle-même le valideur
  if (e.maintenance) return null;
  return {
    roles: rolesEtape(e), nom: e.nom || null,
    titre: `🧾 À valider (${niveauAttendu(apres)}) : ${apres.typeNom || apres.type} ${formatF(apres.total)}`,
    corps: [apres.num, apres.site, apres.demandeur?.nom && `Demandée par ${apres.demandeur.nom}`].filter(Boolean).join(" · "),
    tag: `caisse-${id || apres.num}`,
  };
}
