// Formulaire en étapes (10/11/2026, demande de David : « les couleurs et les icônes qui vont avec chaque champ ») :
// barre d'étapes, points à compléter (jamais bloquants), récapitulatif. Utilisé par la saisie de la Maintenance.
import React from "react";
import { Check, X, AlertTriangle, Pencil } from "lucide-react";

export const TEINTES_ETAPES = {
  bleu: "bg-ls-blue-100 text-ls-blue-700", orange: "bg-ls-orange-100 text-ls-orange-700", vert: "bg-emerald-100 text-emerald-700",
  violet: "bg-violet-100 text-violet-700", ambre: "bg-amber-100 text-amber-700", rose: "bg-rose-100 text-rose-700",
  ciel: "bg-sky-100 text-sky-700", indigo: "bg-indigo-100 text-indigo-700", sarcelle: "bg-teal-100 text-teal-700", ardoise: "bg-slate-200 text-slate-700",
};
export const DEGRADES_ETAPES = {
  bleu: "from-ls-blue-700 to-ls-blue-500", orange: "from-ls-orange-600 to-ls-orange-400", vert: "from-emerald-600 to-emerald-400",
  violet: "from-violet-600 to-violet-400",
};
const ANNEAUX = { bleu: "ring-ls-blue-100", orange: "ring-ls-orange-100", vert: "ring-emerald-100", violet: "ring-violet-100" };
const TEXTES = { bleu: "text-ls-blue-700", orange: "text-ls-orange-700", vert: "text-emerald-700", violet: "text-violet-700" };

/** Barre d'étapes : étape en cours en couleur, étape quittée en vert (complète) ou avec le nombre de points en rouge ; la dernière compte toute la saisie */
export function BarreEtapes({ etapes, etape, ko, vus, onAller }) {
  const pct = ((etape - 1) / (etapes.length - 1)) * (100 - 100 / etapes.length);
  const bord = `${50 / etapes.length}%`;
  return (
    <nav aria-label="Étapes de la saisie" className="bg-white rounded-2xl border border-slate-200 shadow-sm px-2 pt-3 pb-2">
      <div className="relative">
        <div aria-hidden className="absolute top-5 h-1 rounded-full bg-slate-100" style={{ left: bord, right: bord }} />
        <div aria-hidden className="absolute top-5 h-1 rounded-full bg-gradient-to-r from-ls-blue-600 via-ls-orange-500 to-emerald-500 transition-all duration-300" style={{ left: bord, width: `${pct}%` }} />
        <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${etapes.length}, minmax(0, 1fr))` }}>
          {etapes.map((e) => {
            const actif = e.n === etape;
            const nb = e.n === etapes.length ? Object.values(ko).flat().length : (ko[e.n] || []).length;
            const fait = vus.has(e.n) || e.n < etape;
            const etat = actif ? "actif" : fait && nb ? "erreur" : fait ? "ok" : "attente";
            return (
              <li key={e.n} className="flex justify-center min-w-0">
                <button type="button" onClick={() => onAller(e.n)} aria-current={actif ? "step" : undefined} className="flex flex-col items-center gap-1 w-full min-w-0">
                  <span className={`relative w-10 h-10 rounded-2xl flex items-center justify-center shadow-sm transition-all ${actif ? `bg-gradient-to-br ${DEGRADES_ETAPES[e.teinte]} text-white ring-4 ${ANNEAUX[e.teinte]} scale-110`
                    : etat === "erreur" ? "bg-red-50 text-red-600 border-2 border-red-300" : etat === "ok" ? "bg-emerald-50 text-emerald-600 border-2 border-emerald-300" : "bg-white text-slate-400 border-2 border-slate-200"}`}>
                    <e.Icone className="w-[18px] h-[18px]" />
                    {!actif && etat === "ok" && <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-white"><Check className="w-2.5 h-2.5" /></span>}
                    {!actif && etat === "erreur" && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-white">{nb}</span>}
                  </span>
                  <span className={`text-[11px] font-black leading-tight ${actif ? TEXTES[e.teinte] : etat === "erreur" ? "text-red-600" : "text-slate-500"}`}>{e.n}. {e.titre}</span>
                  <span className="hidden sm:block text-[10px] text-slate-400 leading-tight">{e.sous}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

/** Points à compléter de l'étape, affichés une fois l'étape quittée (la saisie n'est jamais bloquée pour passer à la suite) */
export function PointsEtape({ points = [], visible }) {
  if (!visible || !points.length) return null;
  return (
    <div className="rounded-2xl border-2 border-red-200 border-l-[6px] border-l-red-500 bg-red-50 p-3 text-xs text-red-800">
      <b className="flex items-center gap-1.5 text-sm"><AlertTriangle className="w-4 h-4 shrink-0" /> {points.length} point{points.length > 1 ? "s" : ""} à compléter dans cette étape</b>
      <ul className="mt-1.5 space-y-1">{points.map((m, i) => <li key={i} className="flex gap-1.5"><X className="w-3.5 h-3.5 mt-px shrink-0" />{m}</li>)}</ul>
      <p className="mt-1.5 text-red-700/80">Vous pouvez continuer et revenir plus tard : l’enregistrement reste bloqué tant qu’un point est en rouge.</p>
    </div>
  );
}

/** Récapitulatif : chaque ligne renvoie à l'étape où elle se modifie */
export function Recapitulatif({ lignes, onAller }) {
  return (
    <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
      {lignes.map((x, i) => (
        <li key={i}>
          <button type="button" onClick={() => onAller(x.e)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
            <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${TEINTES_ETAPES[x.teinte] || TEINTES_ETAPES.bleu}`}><x.Icone className="w-4 h-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{x.lib}</span>
              <span className={`block text-sm font-bold break-words ${x.manque ? "text-red-600" : "text-slate-900"}`}>{x.val || <span className={x.manque ? "" : "text-slate-400 font-medium"}>{x.manque ? "À compléter" : "—"}</span>}</span>
            </span>
            <Pencil className="w-4 h-4 text-slate-300 shrink-0" />
          </button>
        </li>
      ))}
    </ul>
  );
}
