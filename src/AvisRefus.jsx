// Refus expliqué clairement (demande de David du 08/11/2026) : à la place du bandeau rouge de 3 secondes, une fenêtre
// qui reste affichée : titre, pourquoi, détail par personne et que faire. Fermée par « J'ai compris ».
import React, { useEffect, useRef } from "react";
import { AlertTriangle, WifiOff, Lock, Info } from "lucide-react";
import { expliquerRefus } from "../functions/shared/refus.js";

const ICONES = { "Pas de connexion": WifiOff, "Code personnel demandé": Lock, "Action réservée": Lock };

export default function AvisRefus({ message, onClose }) {
  const bouton = useRef(null);
  useEffect(() => { bouton.current?.focus(); }, []);
  const r = expliquerRefus(message);
  const Icone = ICONES[r.titre] || AlertTriangle;
  return (
    <div className="fixed inset-0 z-[95] bg-slate-900/50 flex items-end sm:items-center justify-center p-3" onClick={onClose} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby="avis-refus-titre" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden">
        <div className="bg-red-50 border-b border-red-100 px-4 py-3 flex items-center gap-3">
          <span className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0"><Icone className="w-5 h-5" /></span>
          <div className="min-w-0">
            <p id="avis-refus-titre" className="font-black text-red-800 text-base">{r.titre}</p>
            <p className="text-[11px] font-bold uppercase tracking-wide text-red-500">Cela n'a pas été fait</p>
          </div>
        </div>
        <div className="px-4 py-3 space-y-3 max-h-[60vh] overflow-y-auto">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Pourquoi</p>
            <p className="text-sm font-bold text-slate-900">{r.raison}</p>
          </div>
          {r.details.length > 0 && (
            <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100">
              {r.details.map((d, i) => (
                <li key={i} className="px-3 py-2 text-sm">
                  <span className="font-bold text-slate-900">{d.quoi}</span>
                  <span className="block text-xs text-red-700">{d.pourquoi}</span>
                </li>
              ))}
            </ul>
          )}
          {r.conseil && (
            <div className="rounded-xl bg-ls-blue-50 border border-ls-blue-100 p-3 flex gap-2">
              <Info className="w-4 h-4 text-ls-blue-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-ls-blue-700">Que faire</p>
                <p className="text-sm text-ls-blue-900">{r.conseil}</p>
              </div>
            </div>
          )}
        </div>
        <div className="px-4 pb-4">
          <button ref={bouton} onClick={onClose} className="w-full py-3 rounded-xl bg-slate-900 text-white font-black">J'ai compris</button>
        </div>
      </div>
    </div>
  );
}
