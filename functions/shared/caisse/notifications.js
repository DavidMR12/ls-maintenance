// Notification au valideur suivant (cahier SAF du 12/10/2026, point 7) : pour les rations et le
// transport du personnel, chaque fois qu'une demande arrive à une étape (création, validation de
// l'étape précédente, renvoi après correction), les personnes de cette étape reçoivent une notification.
import { formatF } from "./outils.js";
import { niveauAttendu } from "./etat.js";
import { rolesEtape } from "./permissions.js";

export const TYPES_NOTIFIES = ["ration", "transport"];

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
  return {
    roles: rolesEtape(e), nom: e.nom || null,
    titre: `🧾 À valider (${niveauAttendu(apres)}) : ${apres.typeNom || apres.type} ${formatF(apres.total)}`,
    corps: [apres.num, apres.site, apres.demandeur?.nom && `Demandée par ${apres.demandeur.nom}`].filter(Boolean).join(" · "),
    tag: `caisse-${id || apres.num}`,
  };
}
