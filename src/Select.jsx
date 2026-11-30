// =============================================================
// Liste déroulante commune (demande du 18/10/2026, « fonction de recherche dans toutes les listes déroulantes contenant
// plus de cinq éléments, notamment le personnel et les immatriculations ») : remplace <select> partout, avec les mêmes
// props et les mêmes <option> / <optgroup>. Jusqu'à 5 éléments : liste native. Au-delà : champ de recherche (sans
// majuscules ni accents, plusieurs mots, plaques sans tirets) qui n'affiche que les éléments correspondants.
// onChange reçoit { target: { value } } comme un <select>.
//
// v368-v369 (David : listes « trop simples ») : habillage commun exporté (EnTeteMenu, ChampRechercheMenu, PastilleChoix,
// CaseCoche, TitreGroupe, classes CLASSE_PANNEAU / classeLigne) et repris par les listes faites à la main
// (ListeCoches, choix des sites, engins, bénéficiaires et listes à recherche de la Caisse, tiers du Financier).
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X, Check, Truck, MapPin, Layers, Wrench, HardHat, Building2, Calculator, ListFilter, Users } from "lucide-react";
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

export default function Select({ value, onChange, children, className = "", disabled, recherche, icone, titre, ...reste }) {
  const options = useMemo(() => lireOptions(children), [children]);
  const choix = options.filter((o) => o.valeur !== "");
  // Sécurité : aucune option lisible → liste native ; une liste réduite à « Tous… » garde le même menu (v347)
  if (!options.length) return <select value={value} onChange={onChange} className={className} disabled={disabled} {...reste}>{children}</select>;
  // 09/11/2026 (demande de David) : les petites listes ont le même menu, sans champ de recherche
  const avecRecherche = recherche === true || (recherche !== false && choix.length > SEUIL_RECHERCHE);
  return <ListeRecherche value={value} onChange={onChange} options={options} className={className} disabled={disabled} etiquette={titre || reste["aria-label"]} aria={reste["aria-label"]} id={reste.id} avecRecherche={avecRecherche} Icone={icone} />;
}

// ---------------------------------------------------------------- Habillage commun des menus (exporté)
export const CLASSE_PANNEAU = "rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl ring-1 ring-black/5 overflow-hidden";
/** Ligne d'un menu : choisie (dégradé clair, liseré bleu), survolée, ou simple */
export const classeLigne = (pris, actif = false) => `w-full text-left px-2.5 py-2 rounded-2xl flex items-center gap-2.5 disabled:opacity-40 transition-colors ${pris ? "bg-gradient-to-r from-ls-blue-50 to-white ring-1 ring-ls-blue-200" : actif ? "bg-slate-100" : "hover:bg-slate-50"}`;

/** En-tête en dégradé bleu nuit : icône, titre (objet de la liste), nombre de choix ou de cochés */
export function EnTeteMenu({ Icone = ListFilter, titre, sous }) {
  return (
    <div className="bg-gradient-to-r from-[#0B1E45] to-ls-blue-600 text-white px-3.5 py-2.5 flex items-center gap-2.5">
      <span aria-hidden className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
        <Icone className="w-4 h-4 text-ls-orange-300" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-black leading-tight mot-entier">{titre || "Choisir dans la liste"}</span>
        {sous != null && <span className="block text-[11px] text-white/75 font-chiffres">{sous}</span>}
      </span>
    </div>
  );
}

/** Champ de recherche d'un menu (fond gris clair), avec bouton d'effacement et ligne d'information */
export const ChampRechercheMenu = React.forwardRef(function ChampRechercheMenu({ value, onChange, placeholder = "Rechercher…", info, onKeyDown, enfants }, ref) {
  return (
    <div className="p-2.5 border-b border-slate-100 bg-slate-50/80">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} placeholder={placeholder}
          className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-ls-blue-200 focus:border-ls-blue-400" aria-label="Rechercher dans la liste" />
        {value && <button type="button" onClick={() => onChange("")} className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center" aria-label="Effacer"><X className="w-3.5 h-3.5" /></button>}
      </div>
      {info && <div className="mt-1.5 px-1 text-[11px] font-bold text-slate-500">{info}</div>}
      {enfants}
    </div>
  );
});

/** Titre de groupe, collé en haut pendant le défilement (trait orange) */
export function TitreGroupe({ children }) {
  return <div className="sticky -top-1.5 z-10 bg-white/95 backdrop-blur px-2.5 pt-2.5 pb-1 text-[10.5px] font-black text-ls-blue-700 flex items-center gap-1.5"><span aria-hidden className="w-1 h-3 rounded-full bg-ls-orange-500" />{children}</div>;
}

/** Case à cocher dessinée (dégradé bleu cochée), la vraie case restant pour le clavier et les lecteurs d'écran */
export function CaseCoche({ actif }) {
  return (
    <span aria-hidden className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${actif ? "bg-gradient-to-br from-ls-blue-600 to-ls-blue-800 shadow-sm" : "border-2 border-slate-300 bg-white"}`}>
      {actif && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
    </span>
  );
}

/** Coche ronde de l'élément choisi */
export function CocheRonde() {
  return <span aria-hidden className="w-5 h-5 rounded-full bg-gradient-to-br from-ls-blue-600 to-ls-blue-800 flex items-center justify-center shrink-0"><Check className="w-3 h-3 text-white" /></span>;
}

/** Pastille d'un élément selon le genre de la liste : initiales (personne), camion (engin), épingle (site), icône du service, initiale */
export function PastilleChoix({ genre, texte: t }) {
  const principal = decouper(t)[0];
  if (genre === "personne") return <span aria-hidden className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${teinte(principal)}`}>{initiales(principal)}</span>;
  if (genre === "engin") return <span aria-hidden className="w-8 h-8 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><Truck className="w-4 h-4" /></span>;
  if (!genre) return null;
  const I = genre === "site" ? MapPin : genre === "service" ? iconeServiceConnu(principal) || Layers : null;
  return <span aria-hidden className={`w-8 h-8 rounded-xl flex items-center justify-center text-[12px] font-black shrink-0 ${teinte(principal)}`}>{I ? <I className="w-4 h-4" /> : String(principal || "?").trim().charAt(0).toUpperCase()}</span>;
}

/** Texte d'un élément : libellé principal en gras, détail (poste, marque…) en sous-titre */
export function TexteChoix({ libelle, detail, pris, mono }) {
  const [principal, d2] = detail != null ? [libelle, detail] : decouper(libelle);
  return (
    <span className="min-w-0 flex-1">
      <span className={`block mot-entier ${pris ? "font-black text-ls-blue-800" : "font-semibold text-slate-900"} ${mono ? "font-mono" : ""}`}>{principal}</span>
      {d2 && <span className="block mot-entier text-xs text-slate-500">{adoucir(d2)}</span>}
    </span>
  );
}

export const ICONES_GENRE = { site: MapPin, service: Layers, engin: Truck, personne: Users };

// ---------------------------------------------------------------- Titre de la liste lu sur l'écran
const propre = (t) => String(t || "").replace(/\s*\*\s*$/, "").replace(/\s*:\s*$/, "").replace(/\s+/g, " ").trim();
/** Titre d'une liste sans aria-label : libellé du champ (<label> de Champ), libellé posé juste avant, ou « Tous les … » */
function titreDepuisEcran(boite, vide) {
  const el = boite;
  if (el) {
    const lab = el.closest("label");
    if (lab) {
      const s = lab.querySelector(":scope > span");
      const t = propre(s ? s.textContent : [...lab.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" "));
      if (t && t.length <= 60) return t;
    }
    // Libellé placé juste avant la liste (<span>, <p>, <div> court)
    for (let n = el, k = 0; n && k < 2; n = n.parentElement, k++) {
      const prec = n.previousElementSibling;
      if (prec && !prec.querySelector("button, input, select") && /^(SPAN|P|DIV|LABEL|H3|H4)$/.test(prec.tagName)) {
        const t = propre(prec.textContent);
        if (t && t.length <= 40) return t;
      }
    }
  }
  const v = propre(vide?.libelle).replace(/^[—–\-\s]+|[—–\-\s]+$/g, "");
  const m = v.match(/^(?:tous|toutes)\s+(?:les\s+)?(.+)$/i) || v.match(/^choisir\s+(?:un|une|le|la|les|l'|des)?\s*(.+?)\.*…?$/i);
  if (m && m[1]) return m[1].charAt(0).toUpperCase() + m[1].slice(1);
  return "";
}

function ListeRecherche({ value, onChange, options, className, disabled, etiquette, aria, id, avecRecherche = true, Icone }) {
  const [aDroite, setADroite] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const [actif, setActif] = useState(0);
  const [titreLu, setTitreLu] = useState("");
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
    if (!etiquette) setTitreLu(titreDepuisEcran(boite.current, vide));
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
  const titre = etiquette || titreLu;
  // Habillage du 09/11/2026 puis v368 : pastille selon le genre de la liste, détail en sous-titre, élément choisi coché
  const genre = useMemo(() => genreListe(options, titre), [options, titre]);
  const valeurChoisie = String(value ?? "");
  const nb = options.filter((o) => o.valeur !== "").length;
  return (
    <div ref={boite} className={`relative min-w-0 ${Icone ? "h-full" : ""}`}>
      <button type="button" id={id} disabled={disabled} aria-label={aria} aria-haspopup="listbox" aria-expanded={ouvert}
        onClick={() => setOuvert((o) => !o)}
        className={`${className} w-full flex items-center justify-between gap-1 text-left disabled:opacity-50 ${Icone ? "h-full" : ""}`}>
        {/* v368 : icône dans le bouton (centrée avec le texte, même si la case voisine est plus haute) */}
        {Icone && <Icone aria-hidden className="w-4 h-4 shrink-0 text-[#0B1E45] mr-1" />}
        <span className={`mot-entier flex-1 min-w-0 ${choisi && choisi.valeur !== "" ? "" : "opacity-60"}`}>{choisi?.libelle || vide?.libelle || "Choisir…"}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 opacity-70 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className={`absolute ${aDroite ? "right-0" : "left-0"} z-50 mt-1.5 w-full ${avecRecherche ? "min-w-[16rem]" : "min-w-[14.5rem]"} max-w-[calc(100vw-1.5rem)] ${CLASSE_PANNEAU}`}>
          <EnTeteMenu Icone={Icone || ICONES_GENRE[genre] || ListFilter} titre={titre} sous={`${nb} choix`} />
          {avecRecherche && <ChampRechercheMenu ref={champ} value={q} onChange={setQ} onKeyDown={clavier}
            placeholder={titre && titre.length <= 22 ? `Rechercher : ${minusculeDouce(titre)}` : "Rechercher…"}
            info={`${visibles.length} ${visibles.length > 1 ? "résultats" : "résultat"}${q.trim() ? ` pour « ${q.trim()} »` : ""}`} />}
          <ul ref={liste} tabIndex={-1} onKeyDown={avecRecherche ? undefined : clavier} role="listbox" className="max-h-72 overflow-y-auto p-1.5 text-sm font-normal focus:outline-none">
            {vide && (
              <li className="pb-1 mb-1 border-b border-dashed border-slate-200"><button type="button" onClick={() => prendre(vide)}
                className={`w-full text-left px-2.5 py-2 rounded-2xl flex items-center gap-2.5 transition-colors ${valeurChoisie === "" ? "bg-gradient-to-r from-ls-blue-50 to-white ring-1 ring-ls-blue-200 text-ls-blue-800 font-black" : "text-slate-600 font-semibold hover:bg-slate-50"}`}>
                <span aria-hidden className="w-8 h-8 rounded-full border-2 border-dashed border-slate-300 bg-white flex items-center justify-center shrink-0"><Layers className="w-3.5 h-3.5 text-slate-400" /></span>
                <span className="flex-1 mot-entier">{vide.libelle}</span>
                {valeurChoisie === "" && <CocheRonde />}
              </button></li>
            )}
            {visibles.map((o, i) => {
              const titreG = o.groupe && o.groupe !== groupe ? (groupe = o.groupe) : null;
              const pris = o.valeur === valeurChoisie;
              return (
                <React.Fragment key={`${o.groupe}|${o.valeur}`}>
                  {titreG && <li><TitreGroupe>{titreG}</TitreGroupe></li>}
                  <li role="option" aria-selected={pris}>
                    <button type="button" disabled={o.desactive} onMouseEnter={() => setActif(i)} onClick={() => prendre(o)} className={classeLigne(pris, i === actif)}>
                      <PastilleChoix genre={genre} texte={o.libelle} />
                      <TexteChoix libelle={o.libelle} pris={pris} mono={genre === "engin"} />
                      {pris && <CocheRonde />}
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
/** « Site » → « site », mais « RH » ou « N° Wave » restent tels quels */
export const minusculeDouce = (t) => (/^[A-ZÀ-Ý][a-zà-ÿ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const SEPARATEURS = [" — ", " – ", " · ", " (", " - "];
/** « NOM — POSTE » → ["NOM", "POSTE"] ; sans séparateur : [libellé, ""] */
export function decouper(libelle) {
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
const TITRES = [
  [/\bsites?\b|\blieu|magasin|d[ée]p[ôo]t|destination|provenance/i, "site"],
  [/\bservices?\b/i, "service"],
  [/immat|camion|engin|v[ée]hicule|mat[ée]riel|plaque/i, "engin"],
  [/chauffeur|conducteur|personne|nom\b|b[ée]n[ée]ficiaire|maintenancier|intervenant|valideur|superviseur|agent|salari|employ|demandeur|responsable|technicien|remis/i, "personne"],
];
/** Genre de la liste : personne, engin, site, service ; « simple » pour une liste courte (pastille à l'initiale) ; sinon rien */
export function genreListe(options, titre = "") {
  const l = options.filter((o) => o.valeur !== "").map((o) => decouper(o.libelle)[0]);
  if (!l.length) return "";
  const part = (f) => l.filter(f).length / l.length;
  const parTitre = (TITRES.find(([r]) => r.test(String(titre || ""))) || [])[1];
  // Le titre décide, si les éléments s'y prêtent (une liste « Nom du chauffeur » avec « Autre… » reste une liste de personnes)
  if (parTitre === "site" || parTitre === "service") return parTitre;
  if (parTitre === "engin" && part(estPlaque) >= 0.5) return "engin";
  if (parTitre === "personne" && part(estPersonne) >= 0.5) return "personne";
  if (l.length < 3) return "simple";
  if (part(estPlaque) >= 0.7) return "engin";
  if (part(estPersonne) >= 0.7 && l.some((t) => t === t.toUpperCase())) return "personne";
  if (part((t) => !!iconeServiceConnu(t)) >= 0.6) return "service";
  return l.length <= 12 ? "simple" : "";
}
const SERVICES = [[/op[ée]ration/i, Truck], [/maintenance/i, Wrench], [/hse|s[ée]curit/i, HardHat], [/administ|ressources humaines/i, Building2], [/compta|financ|caisse/i, Calculator]];
const iconeServiceConnu = (t) => (SERVICES.find(([r]) => r.test(t)) || [])[1] || null;
export const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const TEINTES = ["bg-sky-100 text-sky-700", "bg-emerald-100 text-emerald-700", "bg-orange-100 text-orange-600", "bg-indigo-100 text-indigo-700", "bg-rose-100 text-rose-700", "bg-teal-100 text-teal-700"];
export const teinte = (nom) => TEINTES[[...String(nom || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) % TEINTES.length];
