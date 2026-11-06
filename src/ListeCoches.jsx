// =============================================================
// Liste déroulante à cocher, avec recherche : une, plusieurs ou toutes les personnes (demande de David du 31/10/2026).
// options = [{ valeur, libelle }] ; « Tout cocher » prend les personnes affichées par la recherche.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { correspondRecherche } from "../functions/shared/caisse/outils.js";

export default function ListeCoches({ options, valeurs, onChange, vide = "Choisir…", className = "", unite = "personne(s) cochée(s)", rechercheTexte = "Rechercher (nom, poste…)" }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const boite = useRef(null);
  const visibles = useMemo(() => options.filter((o) => !q.trim() || correspondRecherche({ libelle: o.libelle }, q)), [options, q]);
  const coches = new Set(valeurs);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (boite.current && !boite.current.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    document.addEventListener("touchstart", fermer);
    return () => { document.removeEventListener("mousedown", fermer); document.removeEventListener("touchstart", fermer); };
  }, [ouvert]);
  const basculer = (v) => onChange(coches.has(v) ? valeurs.filter((x) => x !== v) : [...valeurs, v]);
  const toutCocher = () => onChange([...new Set([...valeurs, ...visibles.map((o) => o.valeur)])]);
  const toutDecocher = () => { const vus = new Set(visibles.map((o) => o.valeur)); onChange(valeurs.filter((x) => !vus.has(x))); };
  return (
    <div ref={boite} className="relative min-w-0">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-haspopup="listbox" aria-expanded={ouvert} className={`${className} w-full flex items-center justify-between gap-1 text-left`}>
        <span className={`truncate ${valeurs.length ? "font-bold" : "opacity-60"}`}>{valeurs.length ? `${valeurs.length} ${unite}` : vide}</span>
        <ChevronDown className="w-4 h-4 shrink-0 opacity-70" />
      </button>
      {ouvert && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl">
          <div className="p-2 border-b border-slate-100 relative">
            <Search className="w-4 h-4 absolute left-4 top-[1.4rem] text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={rechercheTexte} aria-label="Rechercher dans la liste"
              className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-200 text-sm font-normal" />
            {q && <button type="button" onClick={() => setQ("")} className="absolute right-4 top-[1.4rem] text-slate-400" aria-label="Effacer"><X className="w-4 h-4" /></button>}
            <div className="flex justify-between gap-2 mt-2 text-xs font-bold text-ls-blue-700">
              <button type="button" onClick={toutCocher} className="underline">Tout cocher ({visibles.length})</button>
              <button type="button" onClick={toutDecocher} className="underline">Tout décocher</button>
            </div>
          </div>
          <ul role="listbox" aria-multiselectable="true" className="max-h-64 overflow-y-auto py-1 text-sm font-normal">
            {visibles.map((o) => (
              <li key={o.valeur} role="option" aria-selected={coches.has(o.valeur)}>
                <label className={`flex items-center gap-2 px-3 py-2 ${coches.has(o.valeur) ? "bg-ls-blue-50 font-bold" : ""}`}>
                  <input type="checkbox" checked={coches.has(o.valeur)} onChange={() => basculer(o.valeur)} className="w-4 h-4 shrink-0" />
                  <span className="min-w-0">{o.libelle}</span>
                </label>
              </li>
            ))}
            {!visibles.length && <li className="px-3 py-3 text-slate-500">{q ? `Aucun résultat pour « ${q} ».` : "Liste vide."}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
