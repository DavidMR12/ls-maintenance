// =============================================================
// Habillage commun des écrans HSE (v303, demande de David du 12/11/2026 : « trop simplistes ») — présentation seule,
// à la charte de l'application (bleu / orange LS, cartes arrondies, icônes de couleur) : bannière de saisie, blocs,
// champs à icône, choix en boutons, case de confirmation, carte de personne, onglets en grille, tuiles de chiffres.
// =============================================================
import React from "react";
import {
  MapPin, CalendarDays, Hash, Banknote, Truck, Receipt, MessageSquareText, Package, Ruler, User, Tag, ShieldCheck, Clock,
  GraduationCap, Users, FileText, Search, Check,
} from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { ValeurAjustee } from "../habillage";
import { iconeDuChamp } from "../caisse/ui";

const DEGRADES = {
  bleu: "from-ls-blue-700 via-ls-blue-700 to-ls-blue-500", orange: "from-ls-orange-600 to-ls-orange-400", vert: "from-emerald-700 to-emerald-500",
  violet: "from-violet-700 to-violet-500", ciel: "from-sky-700 to-sky-500", sarcelle: "from-teal-700 to-teal-500", rose: "from-rose-700 to-rose-500",
};

// Icône et teinte devinées d'après le libellé du champ (évite de les répéter partout)
const DEVINE = [
  [/^(site|lieu)|site d|site de/i, MapPin, "bleu"],
  [/^date|^du$|^au$/i, CalendarDays, "violet"],
  [/quantit|^qt/i, Hash, "sarcelle"],
  [/prix|montant|valeur/i, Banknote, "vert"],
  [/fournisseur/i, Truck, "ambre"],
  [/facture|bon d|demande caisse/i, Receipt, "indigo"],
  [/observation|commentaire/i, MessageSquareText, "ardoise"],
  [/article|désignation|matériel/i, Package, "orange"],
  [/taille|pointure|dimension/i, Ruler, "ciel"],
  [/bénéficiaire|salarié|formateur|personne/i, User, "rose"],
  [/participant/i, Users, "rose"],
  [/motif/i, Tag, "ambre"],
  [/état/i, ShieldCheck, "vert"],
  [/durée/i, Clock, "ciel"],
  [/thème/i, GraduationCap, "indigo"],
];
// v348 : sinon, icône du modèle d'après le libellé (véhicule, chauffeur, kilométrage, n° de BL…), teinte bleue
const deviner = (label) => DEVINE.find(([r]) => r.test(String(label || "").trim())) || [null, iconeDuChamp(label), "bleu"];

/** Champ avec petite icône de couleur devant le libellé (icône et teinte devinées si absentes) */
export function Champ({ label, requis, children, className = "", Icone, teinte }) {
  const [, I0, t0] = deviner(label);
  const I = Icone || I0;
  return (
    <label className={`block text-xs text-slate-700 space-y-1.5 ${className}`}>
      <span className="flex items-center gap-1.5 font-black text-[#0B1E45] leading-tight">
        <span aria-hidden className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${TEINTE[teinte || t0]}`}><I className="w-3 h-3" /></span>
        <span className="min-w-0">{label}{requis && <span className="text-red-600"> *</span>}</span>
      </span>
      {children}
    </label>
  );
}

/** Bannière d'un formulaire ou d'une vue : dégradé, grande icône, titre, sous-titre, pastilles de résumé */
export function Banniere({ Icone, titre, sousTitre, couleur = "bleu", pastilles = [], children }) {
  return (
    <section className={`rounded-3xl bg-gradient-to-br ${DEGRADES[couleur] || DEGRADES.bleu} text-white p-4 shadow-lg space-y-3`}>
      <div className="flex items-center gap-3">
        {Icone && <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><Icone className="w-6 h-6" /></span>}
        <div className="min-w-0">
          <div className="font-black text-lg leading-tight">{titre}</div>
          {sousTitre && <div className="text-xs text-white/80 leading-snug">{sousTitre}</div>}
        </div>
      </div>
      {pastilles.filter(Boolean).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pastilles.filter(Boolean).map((p, i) => <span key={i} className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-bold max-w-full break-words">{p}</span>)}
        </div>
      )}
      {children}
    </section>
  );
}

/** Bloc de saisie : carte blanche avec liseré et icône de couleur */
export function Bloc({ Icone, titre, teinte = "bleu", children, className = "" }) {
  const liseres = { bleu: "border-l-ls-blue-500", orange: "border-l-ls-orange-500", vert: "border-l-emerald-500", violet: "border-l-violet-500", ambre: "border-l-amber-400",
    rose: "border-l-rose-500", ciel: "border-l-sky-500", indigo: "border-l-indigo-500", sarcelle: "border-l-teal-500", ardoise: "border-l-slate-400" };
  return (
    <section className={`bg-white rounded-2xl border border-slate-200 border-l-[5px] ${liseres[teinte] || liseres.bleu} shadow-sm p-4 space-y-3 ${className}`}>
      {titre && (
        <h3 className="flex items-center gap-2 text-xs font-black text-slate-700">
          {Icone && <span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${TEINTE[teinte]}`}><Icone className="w-4 h-4" /></span>}{titre}
        </h3>
      )}
      {children}
    </section>
  );
}

/** Choix en boutons (à la place d'une petite liste) : options = [[valeur, libellé, Icone?]] */
export function ChoixBoutons({ options, value, onChange, couleur = "bleu", colonnes }) {
  const actifs = { bleu: "bg-ls-blue-600 border-ls-blue-600 text-white", vert: "bg-emerald-600 border-emerald-600 text-white", orange: "bg-ls-orange-500 border-ls-orange-500 text-white" };
  const n = colonnes || Math.min(options.length, 4);
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      {options.map(([v, l, I]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={`min-h-[42px] px-2 py-2 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 text-center leading-tight transition ${value === v ? `${actifs[couleur]} shadow-sm` : "bg-white border-slate-200 text-slate-700 hover:border-ls-blue-200"}`}>
          {I && <I className="w-4 h-4 shrink-0" />}<span className="break-words">{l}</span>
        </button>
      ))}
    </div>
  );
}

/** Case à cocher présentée en carte (confirmation) */
export function CaseConfirmation({ checked, onChange, titre, detail, couleur = "vert" }) {
  const on = couleur === "bleu" ? "border-ls-blue-400 bg-ls-blue-50" : "border-emerald-400 bg-emerald-50";
  const coche = couleur === "bleu" ? "bg-ls-blue-600 border-ls-blue-600" : "bg-emerald-600 border-emerald-600";
  return (
    <button type="button" onClick={() => onChange(!checked)} aria-pressed={checked}
      className={`w-full text-left rounded-2xl border-2 px-3 py-2.5 flex items-center gap-3 transition ${checked ? on : "border-slate-200 bg-white"}`}>
      <span className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 ${checked ? `${coche} text-white` : "border-slate-300 bg-white"}`}>{checked && <Check className="w-4 h-4" />}</span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-slate-800 leading-tight">{titre}</span>
        {detail && <span className="block text-[11px] text-slate-500 leading-snug">{detail}</span>}
      </span>
    </button>
  );
}

export const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();

/** Carte d'une personne : initiales, nom, fonction, informations */
export function CartePersonne({ nom, fonction, infos, couleur = "rose" }) {
  const fonds = { rose: "bg-rose-100 text-rose-700", bleu: "bg-ls-blue-100 text-ls-blue-700", vert: "bg-emerald-100 text-emerald-700" };
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 flex items-center gap-3">
      <span className={`w-11 h-11 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${fonds[couleur] || fonds.rose}`}>{initiales(nom)}</span>
      <div className="min-w-0">
        <div className="font-black text-sm text-slate-800 leading-tight break-words">{nom}</div>
        <div className="text-xs text-slate-600 break-words">{fonction || "Fonction non renseignée"}</div>
        {infos && <div className="text-[11px] text-slate-500 break-words">{infos}</div>}
      </div>
    </div>
  );
}

/** Ligne « libellé → valeur » mise en avant (montant calculé, valeur estimée…) */
export function LigneTotal({ libelle, valeur, detail, couleur = "bleu" }) {
  const c = couleur === "vert" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : couleur === "orange" ? "bg-ls-orange-50 border-ls-orange-200 text-ls-orange-800" : "bg-ls-blue-50 border-ls-blue-100 text-ls-blue-800";
  return (
    <div className={`rounded-2xl border px-3 py-2.5 ${c}`}>
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold opacity-80">{libelle}</span><b className="text-lg whitespace-nowrap">{valeur}</b></div>
      {detail && <div className="text-[11px] opacity-80 leading-snug">{detail}</div>}
    </div>
  );
}

/** Onglets en grille d'icônes (même taille, contenu centré) : onglets = [{ id, libelle, Icone, teinte, badge }] */
export function GrilleOnglets({ onglets, actif, onChange, colonnes = 4 }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${colonnes}, minmax(0, 1fr))` }}>
      {onglets.map(({ id, libelle, Icone, teinte = "bleu", badge }) => {
        const on = actif === id;
        return (
          <button key={id} onClick={() => onChange(id)}
            className={`relative min-h-[78px] rounded-2xl border-2 p-2 flex flex-col items-center justify-center gap-1.5 text-center shadow-sm transition ${on ? "border-ls-orange-500 bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-ls-blue-200"}`}>
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${on ? "bg-white/20" : TEINTE[teinte]}`}><Icone className="w-5 h-5" /></span>
            <span className="text-[11px] font-black leading-tight break-words">{libelle}</span>
            {badge > 0 && <span className="absolute top-1.5 right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{badge}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Tuile de chiffre sur fond blanc (même taille que ses voisines, contenu centré) */
export function Tuile({ libelle, valeur, sous, Icone, teinte = "bleu", onClick, actif = false, alerte = false }) {
  const Balise = onClick ? "button" : "div";
  return (
    <Balise onClick={onClick} className={`rounded-2xl border-2 p-3 text-center min-w-0 flex flex-col items-center justify-center gap-1 shadow-sm transition ${alerte ? "border-red-200 bg-red-50" : actif ? "border-ls-orange-500 bg-ls-orange-50" : "border-slate-200 bg-white"} ${onClick ? "hover:border-ls-blue-200" : ""}`}>
      {Icone && <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${alerte ? "bg-red-100 text-red-700" : TEINTE[teinte]}`}><Icone className="w-4 h-4" /></span>}
      <span className="text-[10.5px] font-bold text-slate-500 leading-tight">{libelle}</span>
      <ValeurAjustee className={`text-lg font-black leading-tight ${alerte ? "text-red-700" : "text-slate-900"}`}>{valeur}</ValeurAjustee>
      {sous && <span className="text-[11px] text-slate-500 leading-tight">{sous}</span>}
    </Balise>
  );
}

/** Champ de recherche avec loupe */
export function Recherche({ value, onChange, placeholder = "Rechercher…", className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
    </div>
  );
}
