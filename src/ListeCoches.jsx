// =============================================================
// Liste déroulante à cocher, avec recherche : une, plusieurs ou toutes les personnes (demande de David du 31/10/2026).
// options = [{ valeur, libelle }] ; « Tout cocher » prend les personnes affichées par la recherche.
// v369 : même habillage que les listes Select (en-tête, pastilles, cases dessinées), demande de David du 30/11/2026.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ListChecks } from "lucide-react";
import { correspondRecherche } from "../functions/shared/caisse/outils.js";
import { EnTeteMenu, ChampRechercheMenu, PastilleChoix, TexteChoix, CaseCoche, CLASSE_PANNEAU, classeLigne, genreListe, ICONES_GENRE } from "./Select";

export default function ListeCoches({ options, valeurs, onChange, vide = "Choisir…", className = "", unite = "personne(s) cochée(s)", rechercheTexte = "Rechercher (nom, poste…)", titre }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const boite = useRef(null);
  const visibles = useMemo(() => options.filter((o) => !q.trim() || correspondRecherche({ libelle: o.libelle }, q)), [options, q]);
  const coches = new Set(valeurs);
  const genre = useMemo(() => genreListe(options, titre || unite), [options, titre, unite]);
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
        <span className={`mot-entier flex-1 min-w-0 ${valeurs.length ? "font-bold" : "opacity-60"}`}>{valeurs.length ? <><span className="font-chiffres">{valeurs.length}</span> {unite}</> : vide}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 opacity-70 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className={`absolute left-0 right-0 z-50 mt-1.5 min-w-[16rem] max-w-[calc(100vw-1.5rem)] ${CLASSE_PANNEAU}`}>
          <EnTeteMenu Icone={ICONES_GENRE[genre] || ListChecks} titre={titre || "Cocher dans la liste"} sous={`${valeurs.length} coché${valeurs.length > 1 ? "s" : ""} sur ${options.length}`} />
          <ChampRechercheMenu value={q} onChange={setQ} placeholder={rechercheTexte}
            enfants={<div className="flex flex-wrap gap-2 mt-2">
              <button type="button" onClick={toutCocher} className="px-3 py-1.5 rounded-full text-xs font-black text-white bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 shadow-sm">Tout cocher (<span className="font-chiffres">{visibles.length}</span>)</button>
              <button type="button" onClick={toutDecocher} className="px-3 py-1.5 rounded-full text-xs font-black text-slate-700 bg-white border border-slate-200">Tout décocher</button>
            </div>} />
          <ul role="listbox" aria-multiselectable="true" className="max-h-64 overflow-y-auto p-1.5 text-sm font-normal">
            {visibles.map((o) => {
              const pris = coches.has(o.valeur);
              return (
                <li key={o.valeur} role="option" aria-selected={pris}>
                  <label className={`${classeLigne(pris)} cursor-pointer`}>
                    <input type="checkbox" checked={pris} onChange={() => basculer(o.valeur)} className="sr-only" />
                    <CaseCoche actif={pris} />
                    <PastilleChoix genre={genre} texte={o.libelle} />
                    <TexteChoix libelle={o.libelle} pris={pris} mono={genre === "engin"} />
                  </label>
                </li>
              );
            })}
            {!visibles.length && <li className="px-3 py-5 text-center text-slate-500">{q ? `Aucun résultat pour « ${q} ».` : "Liste vide."}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
