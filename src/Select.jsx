// =============================================================
// Liste déroulante commune (demande du 18/10/2026, « fonction de recherche dans toutes les listes déroulantes contenant
// plus de cinq éléments, notamment le personnel et les immatriculations ») : remplace <select> partout, avec les mêmes
// props et les mêmes <option> / <optgroup>. Jusqu'à 5 éléments : liste native. Au-delà : champ de recherche (sans
// majuscules ni accents, plusieurs mots, plaques sans tirets) qui n'affiche que les éléments correspondants.
// onChange reçoit { target: { value } } comme un <select>.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X, Check, Truck, MapPin, Layers, Wrench, HardHat, Building2, Calculator, ListFilter } from "lucide-react";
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

export default function Select({ value, onChange, children, className = "", disabled, recherche, icone, ...reste }) {
  const options = useMemo(() => lireOptions(children), [children]);
  const choix = options.filter((o) => o.valeur !== "");
  // Sécurité : aucune option lisible → liste native ; une liste réduite à « Tous… » garde le même menu (v347)
  if (!options.length) return <select value={value} onChange={onChange} className={className} disabled={disabled} {...reste}>{children}</select>;
  // 09/11/2026 (demande de David) : les petites listes ont le même menu, sans champ de recherche
  const avecRecherche = recherche === true || (recherche !== false && choix.length > SEUIL_RECHERCHE);
  return <ListeRecherche value={value} onChange={onChange} options={options} className={className} disabled={disabled} etiquette={reste["aria-label"]} id={reste.id} avecRecherche={avecRecherche} Icone={icone} />;
}

function ListeRecherche({ value, onChange, options, className, disabled, etiquette, id, avecRecherche = true, Icone }) {
  const [aDroite, setADroite] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const [actif, setActif] = useState(0);
  const boite = useRef(null);
  const champ = useRef(null);
  const liste = useRef(null);
  const vide = options.find((o) => o.valeur === "");
  const choisi = options.find((o) => o.valeur === String(value ?? ""));
  const visibles = useMemo(() => options.filter((o) => o.valeur !== "" && (!q.trim() || correspondRecherche({ libelle: o.libelle, detail: o.groupe }, q))), [options, q]);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (boite.current && !boite.current.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    document.addEventListener("touchstart", fermer);
    // Menu aligné à droite s'il dépasserait de l'écran (liste dans la colonne de droite sur téléphone)
    const r = boite.current?.getBoundingClientRect();
    setADroite(!!r && r.left + Math.max(r.width, avecRecherche ? 256 : 232) > window.innerWidth - 8);
    setTimeout(() => (avecRecherche ? champ.current : liste.current)?.focus(), 0);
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
  // Habillage du 09/11/2026 (demande de David : listes « trop simples ») : personnes avec initiales, engins avec icône,
  // détail (poste, marque…) en sous-titre, élément choisi coché. La recherche et les valeurs ne changent pas.
  const genre = useMemo(() => genreListe(options, etiquette), [options, etiquette]);
  const valeurChoisie = String(value ?? "");
  return (
    <div ref={boite} className={`relative min-w-0 ${Icone ? "h-full" : ""}`}>
      <button type="button" id={id} disabled={disabled} aria-label={etiquette} aria-haspopup="listbox" aria-expanded={ouvert}
        onClick={() => setOuvert((o) => !o)}
        className={`${className} w-full flex items-center justify-between gap-1 text-left disabled:opacity-50 ${Icone ? "h-full" : ""}`}>
        {/* v368 : icône dans le bouton (centrée avec le texte, même si la case voisine est plus haute) */}
        {Icone && <Icone aria-hidden className="w-4 h-4 shrink-0 text-[#0B1E45] mr-1" />}
        <span className={`mot-entier flex-1 min-w-0 ${choisi && choisi.valeur !== "" ? "" : "opacity-60"}`}>{choisi?.libelle || vide?.libelle || "Choisir…"}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 opacity-70 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className={`absolute ${aDroite ? "right-0" : "left-0"} z-50 mt-1.5 w-full ${avecRecherche ? "min-w-[16rem]" : "min-w-[14.5rem]"} max-w-[calc(100vw-1.5rem)] rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl ring-1 ring-black/5 overflow-hidden`}>
          {/* v368 (David : liste « trop simple ») : en-tête en dégradé avec l'objet de la liste et le nombre de choix */}
          <div className="bg-gradient-to-r from-[#0B1E45] to-ls-blue-600 text-white px-3.5 py-2.5 flex items-center gap-2.5">
            <span aria-hidden className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              {React.createElement(Icone || ICONES_GENRE[genre] || ListFilter, { className: "w-4 h-4 text-ls-orange-300" })}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-black leading-tight mot-entier">{etiquette ? `Choisir : ${etiquette.toLowerCase()}` : "Choisir dans la liste"}</span>
              <span className="block text-[11px] text-white/75 font-chiffres">{options.filter((o) => o.valeur !== "").length} choix</span>
            </span>
          </div>
          {avecRecherche && <div className="p-2.5 border-b border-slate-100 bg-slate-50/80">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input ref={champ} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={clavier} placeholder={etiquette ? `Rechercher : ${etiquette.toLowerCase()}` : "Rechercher (nom, immatriculation…)"}
                className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-ls-blue-200 focus:border-ls-blue-400" aria-label="Rechercher dans la liste" />
              {q && <button type="button" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center" aria-label="Effacer"><X className="w-3.5 h-3.5" /></button>}
            </div>
            <div className="mt-1.5 px-1 text-[11px] font-bold text-slate-500">{visibles.length} {visibles.length > 1 ? "résultats" : "résultat"}{q.trim() ? ` pour « ${q.trim()} »` : ""}</div>
          </div>}
          <ul ref={liste} tabIndex={-1} onKeyDown={avecRecherche ? undefined : clavier} role="listbox" className="max-h-72 overflow-y-auto p-1.5 text-sm font-normal focus:outline-none">
            {vide && (
              <li className="pb-1 mb-1 border-b border-dashed border-slate-200"><button type="button" onClick={() => prendre(vide)}
                className={`w-full text-left px-2.5 py-2 rounded-2xl flex items-center gap-2.5 transition-colors ${valeurChoisie === "" ? "bg-gradient-to-r from-ls-blue-50 to-white ring-1 ring-ls-blue-200 text-ls-blue-800 font-black" : "text-slate-600 font-semibold hover:bg-slate-50"}`}>
                <span aria-hidden className="w-8 h-8 rounded-full border-2 border-dashed border-slate-300 bg-white flex items-center justify-center shrink-0"><Layers className="w-3.5 h-3.5 text-slate-400" /></span>
                <span className="flex-1 mot-entier">{vide.libelle}</span>
                {valeurChoisie === "" && <span aria-hidden className="w-5 h-5 rounded-full bg-gradient-to-br from-ls-blue-600 to-ls-blue-800 flex items-center justify-center shrink-0"><Check className="w-3 h-3 text-white" /></span>}
              </button></li>
            )}
            {visibles.map((o, i) => {
              const titre = o.groupe && o.groupe !== groupe ? (groupe = o.groupe) : null;
              const pris = o.valeur === valeurChoisie;
              const [principal, detail] = decouper(o.libelle);
              return (
                <React.Fragment key={`${o.groupe}|${o.valeur}`}>
                  {titre && <li className="sticky -top-1.5 z-10 bg-white/95 backdrop-blur px-2.5 pt-2.5 pb-1 text-[10.5px] font-black text-ls-blue-700 flex items-center gap-1.5"><span aria-hidden className="w-1 h-3 rounded-full bg-ls-orange-500" />{titre}</li>}
                  <li role="option" aria-selected={pris}>
                    <button type="button" disabled={o.desactive} onMouseEnter={() => setActif(i)} onClick={() => prendre(o)}
                      className={`w-full text-left px-2.5 py-2 rounded-2xl flex items-center gap-2.5 disabled:opacity-40 transition-colors ${pris ? "bg-gradient-to-r from-ls-blue-50 to-white ring-1 ring-ls-blue-200" : i === actif ? "bg-slate-100" : ""}`}>
                      {genre === "personne" && <span aria-hidden className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${teinte(principal)}`}>{initiales(principal)}</span>}
                      {genre === "engin" && <span aria-hidden className="w-8 h-8 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><Truck className="w-4 h-4" /></span>}
                      {/* v368 : sites, services et autres listes courtes ont aussi leur pastille de couleur */}
                      {(genre === "site" || genre === "service" || genre === "simple") && <PastilleOption genre={genre} texte={principal} />}
                      <span className="min-w-0 flex-1">
                        <span className={`block mot-entier ${pris ? "font-black text-ls-blue-800" : "font-semibold text-slate-900"} ${genre === "engin" ? "font-mono" : ""}`}>{principal}</span>
                        {detail && <span className="block mot-entier text-xs text-slate-500">{adoucir(detail)}</span>}
                      </span>
                      {pris && <span aria-hidden className="w-5 h-5 rounded-full bg-gradient-to-br from-ls-blue-600 to-ls-blue-800 flex items-center justify-center shrink-0"><Check className="w-3 h-3 text-white" /></span>}
                    </button>
                  </li>
                </React.Fragment>
              );
            })}
            {!visibles.length && (
              <li className="px-3 py-6 text-center text-slate-500">
                <Search className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />Aucun résultat pour « {q} ».
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Habillage des éléments (apparence seulement)
const SEPARATEURS = [" — ", " – ", " · ", " (", " - "];
/** « NOM — POSTE » → ["NOM", "POSTE"] ; sans séparateur : [libellé, ""] */
function decouper(libelle) {
  const l = String(libelle || "");
  for (const s of SEPARATEURS) {
    const k = l.indexOf(s);
    if (k > 0) {
      const reste = l.slice(k + s.length);
      return [l.slice(0, k), s === " (" ? reste.replace(/\)\s*$/, "") : reste];
    }
  }
  return [l, ""];
}
/** Détail écrit en capitales → « Chauffeur poids lourd » (plus lisible) ; sinon inchangé */
const SIGLES = new Set(["HSE", "QHSE", "RHSE", "RH", "RAF", "DAF", "DG", "DGA", "SAF", "CNPS", "IT", "PL", "TP", "OPS", "N1", "N2", "LS", "BTP", "SG"]);
function adoucir(t) {
  if (!(/[A-ZÀ-Ý]{3}/.test(t) && t === t.toUpperCase() && !/\d/.test(t))) return t;
  if (!/\s/.test(t.trim()) && t.trim().length <= 5) return t; // un seul mot court : sans doute un sigle
  return t.split(/(\s+)/).map((m, i) => (SIGLES.has(m) ? m : i === 0 ? m.charAt(0) + m.slice(1).toLowerCase() : m.toLowerCase())).join("");
}
const estPlaque = (t) => /\d/.test(t) && /^[A-Z0-9][A-Z0-9 -]{3,14}$/i.test(t.trim()) && !/\s{2}/.test(t);
const estPersonne = (t) => /^[A-Za-zÀ-ÿ'’.-]+(\s+[A-Za-zÀ-ÿ'’.-]+)+$/.test(t.trim()) && t.trim().length <= 48;
/** Genre de la liste : personne, engin, site, service ; « simple » pour une liste courte (pastille à l'initiale) ; sinon rien */
function genreListe(options, etiquette = "") {
  const l = options.filter((o) => o.valeur !== "").map((o) => decouper(o.libelle)[0]);
  if (/^sites?$/i.test(String(etiquette || "").trim())) return "site";
  if (/^services?$/i.test(String(etiquette || "").trim())) return "service";
  if (l.length < 3) return l.length ? "simple" : "";
  const part = (f) => l.filter(f).length / l.length;
  if (part(estPlaque) >= 0.7) return "engin";
  if (part(estPersonne) >= 0.7 && l.some((t) => t === t.toUpperCase())) return "personne";
  if (part((t) => !!iconeServiceConnu(t)) >= 0.6) return "service";
  return l.length <= 12 ? "simple" : "";
}
const SERVICES = [[/op[ée]ration/i, Truck], [/maintenance/i, Wrench], [/hse|s[ée]curit/i, HardHat], [/administ|ressources humaines/i, Building2], [/compta|financ|caisse/i, Calculator]];
const iconeServiceConnu = (t) => (SERVICES.find(([r]) => r.test(t)) || [])[1] || null;
const ICONES_GENRE = { site: MapPin, service: Layers, engin: Truck };
/** Pastille d'un élément : icône du site ou du service, sinon initiale, sur une teinte propre à l'élément */
function PastilleOption({ genre, texte }) {
  const I = genre === "site" ? MapPin : genre === "service" ? iconeServiceConnu(texte) || Layers : null;
  return <span aria-hidden className={`w-8 h-8 rounded-xl flex items-center justify-center text-[12px] font-black shrink-0 ${teinte(texte)}`}>{I ? <I className="w-4 h-4" /> : String(texte || "?").trim().charAt(0).toUpperCase()}</span>;
}
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const TEINTES = ["bg-sky-100 text-sky-700", "bg-emerald-100 text-emerald-700", "bg-orange-100 text-orange-600", "bg-indigo-100 text-indigo-700", "bg-rose-100 text-rose-700", "bg-teal-100 text-teal-700"];
const teinte = (nom) => TEINTES[[...String(nom || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) % TEINTES.length];
