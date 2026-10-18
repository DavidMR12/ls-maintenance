// =============================================================
// Liste déroulante commune (demande du 18/10/2026, « fonction de recherche dans toutes les listes déroulantes contenant
// plus de cinq éléments, notamment le personnel et les immatriculations ») : remplace <select> partout, avec les mêmes
// props et les mêmes <option> / <optgroup>. Jusqu'à 5 éléments : liste native. Au-delà : champ de recherche (sans
// majuscules ni accents, plusieurs mots, plaques sans tirets) qui n'affiche que les éléments correspondants.
// onChange reçoit { target: { value } } comme un <select>.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { correspondRecherche } from "../functions/shared/caisse/outils.js";

export const SEUIL_RECHERCHE = 5;
const texte = (n) => (n == null || typeof n === "boolean" ? "" : Array.isArray(n) ? n.map(texte).join("") : typeof n === "object" ? texte(n.props?.children) : String(n));

/** Options lues dans les enfants (<option>, <optgroup>, tableaux, fragments, conditions) */
export function lireOptions(children) {
  const res = [];
  const parcourir = (noeuds, groupe) => React.Children.forEach(noeuds, (n) => {
    if (!React.isValidElement(n)) return;
    if (n.type === "option") {
      const libelle = texte(n.props.children);
      res.push({ valeur: String(n.props.value ?? libelle), libelle, groupe: groupe || "", desactive: !!n.props.disabled });
    } else if (n.type === "optgroup") parcourir(n.props.children, n.props.label);
    else if (n.type === React.Fragment) parcourir(n.props.children, groupe);
  });
  parcourir(children);
  return res;
}

export default function Select({ value, onChange, children, className = "", disabled, recherche, ...reste }) {
  const options = useMemo(() => lireOptions(children), [children]);
  const choix = options.filter((o) => o.valeur !== "");
  if ((recherche === false || choix.length <= SEUIL_RECHERCHE) && recherche !== true) {
    return <select value={value} onChange={onChange} className={className} disabled={disabled} {...reste}>{children}</select>;
  }
  return <ListeRecherche value={value} onChange={onChange} options={options} className={className} disabled={disabled} etiquette={reste["aria-label"]} id={reste.id} />;
}

function ListeRecherche({ value, onChange, options, className, disabled, etiquette, id }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const [actif, setActif] = useState(0);
  const boite = useRef(null);
  const champ = useRef(null);
  const vide = options.find((o) => o.valeur === "");
  const choisi = options.find((o) => o.valeur === String(value ?? ""));
  const visibles = useMemo(() => options.filter((o) => o.valeur !== "" && (!q.trim() || correspondRecherche({ libelle: o.libelle, detail: o.groupe }, q))), [options, q]);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (boite.current && !boite.current.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    document.addEventListener("touchstart", fermer);
    setTimeout(() => champ.current?.focus(), 0);
    return () => { document.removeEventListener("mousedown", fermer); document.removeEventListener("touchstart", fermer); };
  }, [ouvert]);
  useEffect(() => { setActif(0); }, [q]);
  const prendre = (o) => {
    if (o.desactive) return;
    onChange?.({ target: { value: o.valeur }, currentTarget: { value: o.valeur } });
    setOuvert(false); setQ("");
  };
  const clavier = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActif((a) => Math.min(a + 1, visibles.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActif((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (visibles[actif]) prendre(visibles[actif]); }
    else if (e.key === "Escape") { setOuvert(false); setQ(""); }
  };
  let groupe = null;
  return (
    <div ref={boite} className="relative min-w-0">
      <button type="button" id={id} disabled={disabled} aria-label={etiquette} aria-haspopup="listbox" aria-expanded={ouvert}
        onClick={() => setOuvert((o) => !o)}
        className={`${className} w-full flex items-center justify-between gap-1 text-left disabled:opacity-50`}>
        <span className={`truncate ${choisi && choisi.valeur !== "" ? "" : "opacity-60"}`}>{choisi?.libelle || vide?.libelle || "Choisir…"}</span>
        <ChevronDown className="w-4 h-4 shrink-0 opacity-70" />
      </button>
      {ouvert && (
        <div className="absolute left-0 right-0 z-50 mt-1 min-w-[14rem] rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl">
          <div className="p-2 border-b border-slate-100 relative">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input ref={champ} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={clavier} placeholder="Rechercher (nom, immatriculation…)"
              className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-200 text-sm font-normal" aria-label="Rechercher dans la liste" />
            {q && <button type="button" onClick={() => setQ("")} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400" aria-label="Effacer"><X className="w-4 h-4" /></button>}
          </div>
          <ul role="listbox" className="max-h-64 overflow-y-auto py-1 text-sm font-normal">
            {vide && <li><button type="button" onClick={() => prendre(vide)} className="w-full text-left px-3 py-2 text-slate-500 hover:bg-slate-50">{vide.libelle}</button></li>}
            {visibles.map((o, i) => {
              const titre = o.groupe && o.groupe !== groupe ? (groupe = o.groupe) : null;
              return (
                <React.Fragment key={`${o.groupe}|${o.valeur}`}>
                  {titre && <li className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{titre}</li>}
                  <li role="option" aria-selected={o.valeur === String(value ?? "")}>
                    <button type="button" disabled={o.desactive} onMouseEnter={() => setActif(i)} onClick={() => prendre(o)}
                      className={`w-full text-left px-3 py-2 disabled:text-slate-300 ${i === actif ? "bg-ls-blue-50" : ""} ${o.valeur === String(value ?? "") ? "font-bold text-ls-blue-800" : ""}`}>{o.libelle}</button>
                  </li>
                </React.Fragment>
              );
            })}
            {!visibles.length && <li className="px-3 py-3 text-slate-500">Aucun résultat pour « {q} ».</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
