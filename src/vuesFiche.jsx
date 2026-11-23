// =============================================================
// Vues des fiches ouvertes (demande de David du 09/11/2026 : « de belles vues » pour les tickets et les demandes,
// une fois ouverts) : en-tête de fiche, frise des étapes, grille d'informations, historique en ligne de temps, fenêtre
// de fiche. Uniquement l'apparence : aucune donnée ni règle ici.
// =============================================================
import { ValeurAjustee, nomAffiche } from "./habillage";
import React from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import { iconeDuTitre } from "./caisse/ui";

/**
 * En-tête d'une fiche : bandeau bleu (icône, numéro, montant), liseré de la couleur de l'état, titre, informations en
 * pastilles, puis le contenu propre à la fiche (alertes, état).
 */
export function EnTeteFiche({ Icone, numero, surTitre, montant, montantLibelle = "Montant", couleur = "#2E78D0", etiquette, titre, meta = [], children, mono = true }) {
  return (
    <section className="rounded-3xl overflow-hidden shadow-lg bg-white border border-slate-200 border-t-[6px]" style={{ borderTopColor: couleur }}>
      <div className="bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white px-4 py-3 flex items-center gap-3">
        {Icone && <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><Icone className="w-5 h-5" /></span>}
        <div className="min-w-0 flex-1">
          {surTitre && <div className="text-[11px] font-bold text-white/75 truncate">{surTitre}</div>}
          {numero && <div className={`${mono ? "font-mono" : ""} font-black text-base leading-tight truncate`}>{numero}</div>}
        </div>
        {montant != null && (
          <div className="text-right shrink-0">
            <div className="text-[10.5px] font-bold text-white/75">{montantLibelle}</div>
            <ValeurAjustee className="text-xl font-black leading-tight">{montant}</ValeurAjustee>
          </div>
        )}
      </div>
      <div className="p-4 space-y-2">
        {etiquette}
        {titre && <h2 className="text-lg font-black text-slate-900 leading-snug">{titre}</h2>}
        {meta.filter(Boolean).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {meta.filter(Boolean).map((m, i) => <span key={i} className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">{m}</span>)}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

/** Une étape de la frise : `etat` fait | encours | refuse | "" ; un trait relie les étapes */
export function EtapeFrise({ n, etat, titre, qui, detail }) {
  const pastille = etat === "fait" ? "bg-emerald-600 text-white ring-emerald-100" : etat === "encours" ? "bg-ls-orange-500 text-white ring-ls-orange-100 animate-pulse"
    : etat === "refuse" ? "bg-red-600 text-white ring-red-100" : "bg-white text-slate-500 border-2 border-slate-300 ring-transparent";
  return (
    <li className="group relative flex gap-3 pb-4 last:pb-0">
      <span aria-hidden className={`absolute left-[15px] top-8 bottom-0 w-0.5 group-last:hidden ${etat === "fait" ? "bg-emerald-300" : "bg-slate-200"}`} />
      <span className={`relative w-8 h-8 rounded-full text-xs font-black flex items-center justify-center shrink-0 ring-4 ${pastille}`}>
        {etat === "fait" ? <Check className="w-4 h-4" /> : etat === "refuse" ? <X className="w-4 h-4" /> : n}
      </span>
      <div className={`min-w-0 flex-1 rounded-xl px-3 py-2 ${etat === "encours" ? "bg-ls-orange-50 border border-ls-orange-200" : etat === "refuse" ? "bg-red-50 border border-red-200" : "bg-slate-50"}`}>
        <div className={`text-sm font-bold ${etat === "encours" ? "text-ls-orange-800" : etat === "refuse" ? "text-red-800" : "text-slate-900"}`}>{titre}</div>
        {qui && <div className="text-xs text-slate-500">{qui}</div>}
        {detail && <div className="text-xs text-slate-700 mt-0.5">{detail}</div>}
      </div>
    </li>
  );
}
export const Frise = ({ children }) => <ol className="pt-1">{children}</ol>;

/** Informations « libellé : valeur » en petites tuiles ; une valeur longue prend toute la largeur ;
 *  3e élément facultatif { Icone, classe } : icône de couleur devant l'information */
export function GrilleInfos({ items = [] }) {
  const l = items.filter(([, v]) => v != null && v !== "" && v !== false);
  if (!l.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-2">
      {l.map(([k, v, deco]) => {
        // v358 : un mot de plus de 10 lettres (nom, plaque) passe sur toute la largeur plutôt que d'être coupé en deux
        const motMax = typeof v === "string" ? Math.max(0, ...v.split(/\s+/).map((m) => m.length)) : 0;
        // un montant ou une quantité reste sur une ligne ; un texte de plus de 16 caractères (nom complet) prend toute la largeur
        const nombre = typeof v === "string" && /^[-+]?[\d\s.,]+\s*[\p{L}%/]{0,6}$/u.test(v.trim()) && /\d/.test(v);
        const long = deco?.large || v?.type === ListePastilles || (typeof v === "string" && !nombre ? v.length > 16 || motMax > 10 : false);
        return (
          <div key={k} className={`min-w-0 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 ${long ? "col-span-2" : ""} ${deco?.Icone ? "flex gap-2.5" : ""}`}>
            {deco?.Icone && <span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${deco.classe || ""}`}><deco.Icone className="w-4 h-4" /></span>}
            <div className="min-w-0">
              <dt className="text-[10.5px] font-bold text-slate-500">{k}</dt>
              <dd className={`text-sm font-semibold text-slate-900 ${nombre ? "font-chiffres tabular-nums whitespace-nowrap" : `whitespace-pre-wrap ${motMax > 28 ? "break-words" : "mot-entier"}`}`}>{v}</dd>
            </div>
          </div>
        );
      })}
    </dl>
  );
}

/** Texte en capitales ramené à une majuscule initiale (« CHAUFFEUR POIDS LOURD » → « Chauffeur poids lourd ») */
// v358 : les sigles restent en capitales (« RHSE », « HSE », « RH », « RAF »…) : mot de la liste, ou mot sans voyelle (« PL », « DG »)
const SIGLES = /^(r?q?hse|rh|raf|daf|saf|dg|dga|dt|ops|ot|cnps|btp|tp|it|si|sg|n1|lt|ls|cml|pfo)$/i;
export const enPhrase = (t) => {
  const x = String(t || "").trim().toLowerCase();
  if (!x) return "";
  const y = x.replace(/[\p{L}\d]+/gu, (m) => (SIGLES.test(m) || (m.length >= 2 && m.length <= 4 && /^\p{L}+$/u.test(m) && !/[aeiouyàâäéèêëîïôöùûü]/.test(m)) ? m.toUpperCase() : m));
  return y[0].toUpperCase() + y.slice(1);
};

/**
 * Liste lisible (demande de David du 13/11/2026 : les longues énumérations séparées par des virgules sont illisibles) :
 * une pastille par élément, le nom en gras et la précision (modèle, poste) en petit dessous.
 * `elements` = [{ titre, sous, Icone }]
 */
export function ListePastilles({ elements = [] }) {
  if (!elements.length) return <span>—</span>;
  return (
    <ul className="mt-1 flex flex-wrap gap-1.5 whitespace-normal">
      {elements.map((e, i) => (
        <li key={`${e.titre}-${i}`} className="shrink-0 max-w-full inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 shadow-sm">
          {e.Icone && <e.Icone className="w-3.5 h-3.5 shrink-0 text-slate-400" />}
          <span className="min-w-0 leading-tight">
            <span className="block text-[13px] font-bold text-slate-900 mot-entier">{e.titre}</span>
            {e.sous && <span className="block text-[11px] font-medium text-slate-500 mot-entier">{e.sous}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Personne en pastille : nom avec majuscules initiales, poste en phrase */
export const pastillePersonne = (nom, poste, Icone) => ({ titre: nomAffiche(nom), sous: enPhrase(poste), Icone });

/** Historique en ligne de temps (le plus récent en haut) : [{ quand, titre, par, note }] */
export function HistoriqueFiche({ lignes = [] }) {
  if (!lignes.length) return <p className="text-xs text-slate-500">Aucun historique.</p>;
  return (
    <ol className="relative border-l-2 border-slate-200 ml-1.5 space-y-3">
      {lignes.map((h, i) => (
        <li key={i} className="pl-4 relative">
          <span aria-hidden className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full border-2 border-white ${i === 0 ? "bg-ls-orange-500" : "bg-ls-blue-400"}`} />
          <div className="text-[11px] font-mono text-slate-500">{h.quand}</div>
          <div className="text-sm text-slate-900"><b>{h.titre}</b>{h.par ? <span className="text-slate-600"> — {h.par}</span> : null}</div>
          {h.note && <div className="text-xs text-slate-600 italic">« {h.note} »</div>}
        </li>
      ))}
    </ol>
  );
}

/** Titre de section d'une fiche (v349 : au modèle des fiches — pastille d'icône de couleur, donnée ou devinée du titre ; compteur) */
export const TitreSection = ({ children, compteur, Icone, classe = "", grand = false }) => {
  const [IcD, teinteD] = iconeDuTitre(typeof children === "string" ? children : "");
  const I = Icone || IcD;
  const teinte = Icone ? classe || teinteD : teinteD;
  return (
    <h4 className={`flex items-center gap-2.5 font-black text-[#0B1E45] leading-tight ${grand ? "text-[15px] mb-3" : "text-[13px] mb-2"}`}>
      <span aria-hidden className={`${grand ? "w-10 h-10" : "w-8 h-8"} rounded-xl flex items-center justify-center shrink-0 ${teinte}`}><I className={grand ? "w-5 h-5" : "w-4 h-4"} /></span>
      <span className="flex-1 min-w-0 break-words">{children}</span>
      {compteur != null && <span className="px-2 py-0.5 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[11px] font-black font-chiffres">{compteur}</span>}
    </h4>
  );
};

/** Fenêtre d'une fiche (grande sur ordinateur, plein bas d'écran sur téléphone) avec en-tête bleu fixe */
export function PanneauFiche({ titre, sousTitre, Icone, onClose, actions, children, z = "z-[45]" }) {
  return createPortal(
    <div className={`fixed inset-0 ${z} bg-slate-900/60 flex items-end sm:items-center justify-center`} onClick={onClose}>
      <div role="dialog" aria-modal="true" className="bg-slate-50 w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white px-4 py-3 flex items-center gap-2 shadow-md">
          {Icone && <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><Icone className="w-5 h-5" /></span>}
          <div className="flex-1 min-w-0">
            <h3 className="font-black text-base leading-tight truncate">{titre}</h3>
            {sousTitre && <p className="text-[11px] text-white/80 truncate">{sousTitre}</p>}
          </div>
          {actions}
          <button onClick={onClose} className="p-2 rounded-xl bg-white/10 hover:bg-white/20" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Bouton blanc de l'en-tête d'une fenêtre de fiche (PDF…) */
export const BoutonEnTete = ({ children, ...p }) => (
  <button {...p} className="px-3 py-2 rounded-xl bg-white text-ls-blue-800 disabled:opacity-60 text-xs font-black flex items-center gap-1.5 whitespace-nowrap shadow-sm">{children}</button>
);

/** Section d'une fiche (carte blanche, titre au trait orange) */
export const CarteFiche = ({ titre, compteur, children, Icone, classe }) => (
  <section className="bg-white rounded-3xl border border-slate-100 shadow-[0_4px_18px_rgba(15,40,90,0.08)] p-4">
    {titre && <TitreSection compteur={compteur} Icone={Icone} classe={classe} grand>{titre}</TitreSection>}
    {children}
  </section>
);

/** Tableau d'une fiche : en-tête bleu pâle, lignes alternées ; `cellule(valeur, ligne, colonne)` pour un rendu propre */
export function TableauFiche({ head = [], body = [], cellule, classe = "text-[12.5px]" }) {
  return (
    <div className="rounded-xl border border-slate-200 overflow-x-auto">
      <table className={`w-full tabular-nums ${classe}`}>
        <thead><tr className="bg-ls-blue-50 text-left">{head.map((h) => <th key={h} className="px-2.5 py-2 text-[10.5px] font-black text-ls-blue-800 whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody>{body.map((r, i) => <tr key={i} className={`${i % 2 ? "bg-slate-50" : "bg-white"} hover:bg-ls-blue-50/40`}>{r.map((c, j) => <td key={j} className="px-2.5 py-2 border-t border-slate-100 align-top">{cellule ? cellule(c, i, j) : c === "" || c == null ? "—" : c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
