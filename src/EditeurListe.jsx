// Éditeur d'une liste de valeurs (Paramètres de la Caisse) : pastilles numérotées, ajout, modification sur place,
// suppression, recherche pour les longues listes. Même donnée qu'avant : un tableau de textes, dans l'ordre.
// Habillage du 09/11/2026 (remplace les zones « une valeur par ligne »).
import React, { useState } from "react";
import { Plus, X, Search, Check, ClipboardPaste } from "lucide-react";
import { correspondRecherche } from "../functions/shared/caisse/index.js";

const SEUIL_RECHERCHE = 12;
const propre = (l) => (l || []).map((x) => String(x || "").trim()).filter(Boolean);

export default function EditeurListe({ titre, aide, Icone, valeurs, onChange, lectureSeule, placeholder = "Ajouter…", suggestions = [], idListe }) {
  const liste = propre(valeurs);
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [edition, setEdition] = useState(null); // { i, texte }
  const [coller, setColler] = useState(false);
  const existe = (t, sauf = -1) => liste.some((x, i) => i !== sauf && x.toLowerCase() === t.trim().toLowerCase());

  const ajouter = (texte = saisie) => {
    // Un collage de plusieurs lignes ajoute chaque ligne (comme l'ancienne zone de texte)
    const nouveaux = String(texte).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const ajout = [];
    for (const n of nouveaux) if (!existe(n) && !ajout.some((a) => a.toLowerCase() === n.toLowerCase())) ajout.push(n);
    if (ajout.length) onChange([...liste, ...ajout]);
    setSaisie("");
  };
  const retirer = (i) => onChange(liste.filter((_, k) => k !== i));
  const valider = () => {
    if (!edition) return;
    const t = edition.texte.trim();
    if (!t) retirer(edition.i);
    else if (!existe(t, edition.i)) onChange(liste.map((x, k) => (k === edition.i ? t : x)));
    setEdition(null);
  };
  const vues = liste.map((v, i) => ({ v, i })).filter(({ v }) => !q.trim() || correspondRecherche({ libelle: v }, q));
  const idSugg = idListe && suggestions.length ? `sugg-${idListe}` : undefined;

  return (
    <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-white to-slate-50/70 shadow-sm overflow-hidden flex flex-col">
      <div className="flex items-start gap-2.5 px-3 pt-3 pb-2">
        {Icone && <span className="w-8 h-8 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><Icone className="w-4 h-4" /></span>}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-black text-slate-900 leading-tight">{titre}</div>
          {aide && <div className="text-[11px] text-slate-500 leading-snug mt-0.5">{aide}</div>}
        </div>
        <span className="shrink-0 text-[11px] font-black rounded-full bg-ls-orange-50 text-ls-orange-700 border border-ls-orange-200 px-2 py-0.5">{liste.length}</span>
      </div>

      {liste.length > SEUIL_RECHERCHE && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher dans la liste…"
              className="w-full pl-8 pr-2 py-1.5 rounded-full border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-ls-blue-200" />
          </div>
        </div>
      )}

      <div className="px-3 pb-3 flex flex-wrap gap-1.5 max-h-56 overflow-y-auto">
        {vues.map(({ v, i }) => (edition?.i === i ? (
          <span key={i} className="inline-flex items-center gap-1 rounded-full border-2 border-ls-blue-400 bg-white pl-2 pr-1 py-0.5">
            <input autoFocus value={edition.texte} onChange={(e) => setEdition({ i, texte: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } if (e.key === "Escape") setEdition(null); }}
              onBlur={valider} className="text-xs font-semibold w-36 focus:outline-none" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={valider} className="w-5 h-5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center" aria-label="Valider"><Check className="w-3 h-3" /></button>
          </span>
        ) : (
          <span key={i} className="group inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white shadow-sm pl-1 pr-1 py-0.5 text-xs font-semibold text-slate-800">
            <span className="w-5 h-5 rounded-full bg-ls-blue-50 text-ls-blue-700 text-[10px] font-black flex items-center justify-center shrink-0">{i + 1}</span>
            <button type="button" disabled={lectureSeule} onClick={() => setEdition({ i, texte: v })} title={lectureSeule ? v : "Toucher pour modifier"}
              className="text-left max-w-[14rem] truncate disabled:cursor-default">{v}</button>
            {!lectureSeule && (
              <button type="button" onClick={() => retirer(i)} aria-label={`Retirer ${v}`}
                className="w-5 h-5 rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center"><X className="w-3 h-3" /></button>
            )}
          </span>
        )))}
        {!liste.length && <span className="w-full rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">Liste vide</span>}
        {liste.length > 0 && !vues.length && <span className="text-xs text-slate-400">Aucun résultat</span>}
      </div>

      {!lectureSeule && (
        <div className="mt-auto border-t border-slate-100 bg-white px-3 py-2 space-y-2">
          <div className="flex items-center gap-1.5">
            <input value={saisie} onChange={(e) => setSaisie(e.target.value)} list={idSugg}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouter(); } }}
              onPaste={(e) => { const t = e.clipboardData?.getData("text") || ""; if (/\n/.test(t)) { e.preventDefault(); ajouter(t); } }}
              placeholder={placeholder}
              className="flex-1 min-w-0 px-3 py-2 rounded-full border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-200 focus:bg-white" />
            {idSugg && <datalist id={idSugg}>{suggestions.filter((s) => !existe(s)).map((s) => <option key={s} value={s} />)}</datalist>}
            <button type="button" onClick={() => ajouter()} disabled={!saisie.trim() || existe(saisie)}
              className="shrink-0 w-9 h-9 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white shadow-md flex items-center justify-center disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none" aria-label="Ajouter"><Plus className="w-4 h-4" /></button>
            <button type="button" onClick={() => setColler((x) => !x)} title="Coller plusieurs valeurs"
              className={`shrink-0 w-9 h-9 rounded-full border flex items-center justify-center ${coller ? "bg-ls-blue-50 border-ls-blue-300 text-ls-blue-700" : "bg-white border-slate-200 text-slate-500"}`} aria-label="Coller plusieurs valeurs"><ClipboardPaste className="w-4 h-4" /></button>
          </div>
          {saisie.trim() && existe(saisie) && <div className="text-[11px] font-bold text-amber-700">Déjà dans la liste.</div>}
          {coller && <CollerPlusieurs onAjouter={(t) => { ajouter(t); setColler(false); }} />}
        </div>
      )}
    </div>
  );
}

function CollerPlusieurs({ onAjouter }) {
  const [t, setT] = useState("");
  return (
    <div className="rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 p-2 space-y-1.5">
      <textarea value={t} onChange={(e) => setT(e.target.value)} rows={4} placeholder="Une valeur par ligne"
        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs" />
      <button type="button" onClick={() => onAjouter(t)} disabled={!t.trim()}
        className="w-full py-2 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">Ajouter ces valeurs</button>
    </div>
  );
}
