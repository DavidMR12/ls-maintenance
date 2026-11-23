// =============================================================
// Encadrés de validation (demande de David du 22/10/2026 : « les validations doivent être évidentes, avec de vrais
// encadrés, très explicites ») : « À VOUS DE VALIDER » en vert, avec l'étape, ce qu'il faut vérifier et de grands
// boutons ; « EN ATTENTE DE … » en orange quand c'est à quelqu'un d'autre.
// =============================================================
import { ValeurAjustee } from "./habillage";
import React from "react";

export function EncadreAValider({ etape, montant, consignes, children }) {
  return (
    <div className="rounded-2xl border-4 border-emerald-500 bg-emerald-50 p-3 space-y-2 shadow-md" role="region" aria-label="À vous de valider">
      <div className="flex items-center gap-2">
        <span className="text-2xl">✅</span>
        <div className="flex-1">
          <div className="text-base font-black text-emerald-800">À vous de valider</div>
          {etape && <div className="text-sm font-bold text-emerald-900">Étape : {etape}</div>}
        </div>
        {montant && <ValeurAjustee className="text-lg font-black text-emerald-900">{montant}</ValeurAjustee>}
      </div>
      <p className="text-sm text-slate-700">{consignes || "Vérifiez la demande ci-dessous, puis choisissez : Valider (elle passe à l'étape suivante), Renvoyer pour correction ou Refuser (motif obligatoire)."}</p>
      <div className="grid gap-2">{children}</div>
    </div>
  );
}

export function EncadreEnAttente({ qui, etape }) {
  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 flex items-center gap-2">
      <span className="text-xl">⏳</span>
      <div className="text-sm text-amber-900"><b>En attente de validation</b>{etape ? ` — ${etape}` : ""}{qui ? ` : ${qui}` : ""}. Ce n'est pas à vous de valider cette étape.</div>
    </div>
  );
}

/** Grand bouton de décision */
export const BoutonDecision = ({ couleur = "vert", onClick, disabled, children }) => (
  <button onClick={onClick} disabled={disabled}
    className={`w-full py-3.5 rounded-xl text-white text-base font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none ${
      { vert: "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700", orange: "bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-600", rouge: "bg-gradient-to-r from-red-600 to-red-500 hover:from-red-700", violet: "bg-gradient-to-r from-purple-700 to-purple-500 hover:from-purple-800" }[couleur]}`}>
    {children}
  </button>
);
