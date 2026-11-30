// Notification au valideur suivant (cahier SAF du 12/10/2026, point 7) : pour les rations et le
// transport du personnel, chaque fois qu'une demande arrive à une étape (création, validation de
// l'étape précédente, renvoi après correction), les personnes de cette étape reçoivent une notification.
import { formatF } from "./outils.js";
import { niveauAttendu } from "./etat.js";
import { rolesEtape } from "./permissions.js";

/**
 * Demande d'informations (v108) : une question prévient le demandeur, une réponse prévient l'auteur de la question.
 * { uids, titre, corps, tag } ou null.
 */
export function notificationInfos(avant, apres, id = "") {
  const n = (x) => x?.infos?.echanges?.length || 0;
  if (!apres || n(apres) <= n(avant)) return null;
  const ech = apres.infos.echanges;
  const dernier = ech[ech.length - 1];
  const tag = `caisse-infos-${id || apres.num}`;
  if (dernier.sorte === "question") {
    const uids = [...new Set([apres.demandeur?.uid, apres.histo?.[0]?.by?.uid].filter(Boolean))];
    return { uids, titre: `❓ Informations demandées : ${apres.num}`, corps: `${dernier.by?.nom || "La Direction"} : ${dernier.texte}`.slice(0, 200), tag };
  }
  const q = [...ech].reverse().find((x) => x.sorte === "question");
  return { uids: q?.by?.uid ? [q.by.uid] : [], titre: `✅ Réponse reçue : ${apres.num}`, corps: `${dernier.by?.nom || "Le demandeur"} : ${dernier.texte || "photo jointe"}`.slice(0, 200), tag };
}

/** Paiement refusé (point 19) : le demandeur (et la personne qui a saisi la demande) est prévenu */
export function notificationRefusPaiement(avant, apres, id = "") {
  if (!apres?.refus?.paiement || apres.statut !== "refuse" || avant?.statut === "refuse") return null;
  const uids = [...new Set([apres.demandeur?.uid, apres.histo?.[0]?.by?.uid].filter(Boolean))];
  return { uids, titre: `⛔ Paiement refusé : ${apres.num}`, corps: `${apres.refus.by?.nom || "La caisse"} : ${apres.refus.motif} — corrigez puis renvoyez la demande.`.slice(0, 200), tag: `caisse-refus-paiement-${id || apres.num}` };
}

export const TYPES_NOTIFIES = ["ration", "transport", "route", "prestation"];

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
  const e = (apres.circuit || [])[apres.etape];
  // Même étape : rien, sauf si l'étape a changé (circuit ajusté par la Direction le 30/11/2026)
  const cle = (x) => `${x?.label || ""}|${x?.nom || ""}`;
  if (avant && avant.statut === "attente" && avant.etape === apres.etape
    && cle(avant.circuit?.[avant.etape]) === cle(e)) return null;
  // Validation finale SOULAMA : M. et Mme SOULAMA sont prévenus pour toutes les demandes
  if (!e || (!TYPES_NOTIFIES.includes(apres.type) && !e.finale && !e.hse && e.niveau !== "N1")) return null;
  // Étape décidée dans le module Maintenance (demande de pièces) : la Maintenance prévient elle-même le valideur
  if (e.maintenance) return null;
  return {
    roles: rolesEtape(e), nom: e.nom || null,
    titre: `🧾 À valider (${niveauAttendu(apres)}) : ${apres.typeNom || apres.type} ${formatF(apres.total)}`,
    corps: [apres.num, apres.site, apres.demandeur?.nom && `Demandée par ${apres.demandeur.nom}`].filter(Boolean).join(" · "),
    tag: `caisse-${id || apres.num}`,
    // Responsable HSE : il voit les demandes du service dans le module HSE (06/11/2026)
    ...(e.hse ? { url: "/?module=hse" } : {}),
  };
}
