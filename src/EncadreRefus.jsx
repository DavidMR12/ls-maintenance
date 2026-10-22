// =============================================================
// Encadré de refus (demande de David du 22/10/2026) : quand le serveur refuse une action, la fenêtre affiche le motif du
// refus et ce qu'il faut faire, au lieu d'un simple message passager.
// =============================================================
import React from "react";

/** Ce qu'il faut faire, d'après le message de refus (les messages du serveur donnent souvent déjà la marche à suivre) */
export function solutionRefus(message = "") {
  const m = String(message);
  if (/compatibilit/i.test(m)) return "Ouvrez la fiche de la pièce (code bleu sur la ligne), appuyez sur « Confirmer pour … » (modèle du camion), puis validez de nouveau.";
  if (/ticket/i.test(m)) return "Dans Maintenance > Demandes d'achat, ouvrez la demande et appuyez sur le bouton rouge « Choisir le ticket de la panne », puis validez de nouveau.";
  if (/devis|proforma/i.test(m)) return "Joignez le devis ou la proforma (bouton « + Devis » de la demande), puis validez de nouveau.";
  if (/régulariser|incomplète/i.test(m)) return "Appuyez sur « Régulariser » dans la demande et ajoutez la référence ou la photo manquante.";
  if (/fiche à remplacer|remplacée|obsolète|suspendue/i.test(m)) return "Renvoyez la demande pour correction : le demandeur choisira une fiche de pièce active.";
  if (/a changé depuis|rouvrez/i.test(m)) return "Fermez la fenêtre, rouvrez la demande (quelqu'un l'a modifiée entre-temps), puis recommencez.";
  if (/ne répond pas|connexion|internet/i.test(m)) return "Vérifiez la connexion Internet, puis réessayez dans un instant.";
  if (/pas à vous|habilit|réservé|ne pouvez pas|pas le demandeur|propre demande/i.test(m)) return "Cette action revient à une autre personne : regardez le circuit de validation de la demande pour savoir qui doit agir.";
  if (/motif|indiquer|indiquez|choisir|joindre|joignez/i.test(m)) return "Complétez l'information demandée dans la fenêtre, puis recommencez.";
  return "Suivez l'indication du message. Si elle n'est pas claire, envoyez une capture de cet encadré au support technique.";
}

export default function EncadreRefus({ message }) {
  if (!message) return null;
  return (
    <div className="rounded-xl bg-red-50 border-2 border-red-300 p-3 space-y-1.5" role="alert">
      <div className="text-sm font-black text-red-800">⛔ Action refusée</div>
      <div className="text-sm text-red-900">{message}</div>
      <div className="text-sm text-slate-800"><b>Que faire :</b> {solutionRefus(message)}</div>
    </div>
  );
}
