// Éléments d'interface communs du module Caisse.
import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Soup, Route, Fuel, Bus, Wrench, CircleDot, HardHat, BedDouble, Home, FileText, Brush, MoreHorizontal, X,
  Banknote, Clock, UtensilsCrossed, HandCoins, HeartPulse, FileDown, Loader2, Handshake,
} from "lucide-react";
import { ROLE_COURT, pad, ETATS, etatDe, libelleEtat } from "../../functions/shared/caisse/index.js";

const ICONES = {
  bowl: Soup, road: Route, fuel: Fuel, bus: Bus, wrench: Wrench, tire: CircleDot, worker: HardHat,
  bed: BedDouble, home: Home, doc: FileText, broom: Brush, dots: MoreHorizontal,
  salaire: Banknote, heures: Clock, repas: UtensilsCrossed, avance: HandCoins, sante: HeartPulse, prestation: Handshake,
};
export const IconeType = ({ nom, className = "w-5 h-5" }) => {
  const I = ICONES[nom] || MoreHorizontal;
  return <I className={className} />;
};

export const STATUT_COURT = { attente: "Attente", valide: "Validée", refuse: "Refusée", annule: "Annulée" };
export const COULEURS_STATUT = {
  attente: { badge: "bg-orange-100 text-orange-800", bord: "border-l-orange-500", bandeau: "bg-orange-50 border-orange-300 text-orange-900", point: "bg-orange-500" },
  valide: { badge: "bg-emerald-100 text-emerald-800", bord: "border-l-emerald-500", bandeau: "bg-emerald-50 border-emerald-300 text-emerald-900", point: "bg-emerald-500" },
  refuse: { badge: "bg-red-100 text-red-800", bord: "border-l-red-500", bandeau: "bg-red-50 border-red-300 text-red-900", point: "bg-red-500" },
  annule: { badge: "bg-slate-200 text-slate-700", bord: "border-l-slate-400", bandeau: "bg-slate-100 border-slate-300 text-slate-700", point: "bg-slate-400" },
};

export const PointStatut = ({ statut }) => (
  <span className={`inline-block w-2 h-2 rounded-full ${COULEURS_STATUT[statut]?.point || "bg-slate-400"}`} />
);

export const BadgeStatut = ({ statut }) => (
  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${COULEURS_STATUT[statut]?.badge || ""}`}>
    <PointStatut statut={statut} /> {STATUT_COURT[statut] || statut}
  </span>
);

/** Couleur de l'état d'une demande (cahier SAF, point 1) */
export const couleurEtat = (d) => ETATS[etatDe(d)].couleur;

/** Étiquette de couleur de l'état : libellé complet (avec le niveau attendu) ou court */
export function EtiquetteEtat({ d, complet = true, className = "" }) {
  const k = etatDe(d);
  return (
    <span style={{ backgroundColor: ETATS[k].couleur, color: k === "attente" ? "#3D2E00" : "#FFFFFF" }}
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold leading-snug ${className}`}>
      {complet ? libelleEtat(d) : ETATS[k].court}
    </span>
  );
}

/** Bouton « Télécharger en PDF » : fabrique le PDF (export asynchrone) et signale une erreur éventuelle */
export function BoutonPdf({ label = "Télécharger en PDF", onExporter, onToast, disabled = false }) {
  const [enCours, setEnCours] = React.useState(false);
  const lancer = async () => {
    setEnCours(true);
    try { await onExporter(); } catch (e) { console.error("PDF :", e); onToast?.("❌ PDF impossible : " + (e?.message || "erreur"), "err"); }
    finally { setEnCours(false); }
  };
  return (
    <button onClick={lancer} disabled={disabled || enCours}
      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border-2 border-slate-300 bg-white text-slate-700 font-bold text-sm disabled:opacity-50">
      {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} {enCours ? "Préparation du PDF…" : label}
    </button>
  );
}

/** JJ/MM HH:MM à partir d'un horodatage en millisecondes */
export const formatDateHeure = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Qui valide une étape : la personne désignée, sinon les personnes qui ont l'un des rôles
 *  (à défaut, le nom des rôles). Accepte une étape { roles, nom } ou une liste de rôles. */
export function nomsDesRoles(etapeOuRoles, utilisateurs) {
  if (etapeOuRoles?.nom) return etapeOuRoles.nom;
  const roles = Array.isArray(etapeOuRoles) ? etapeOuRoles : etapeOuRoles?.roles || [];
  const noms = (utilisateurs || []).filter((u) => u.actif !== false && roles.includes(u.roleCaisse)).map((u) => u.nom);
  return noms.length ? noms.join(" / ") : roles.map((r) => ROLE_COURT[r] || r).join(" / ");
}

/** Champ de saisie sans largeur imposée (lignes de montants) */
export const classeSaisie = "px-3 py-2.5 rounded-lg border-2 border-slate-200 bg-white text-sm focus:border-ls-blue-500 focus:outline-none";
export const classeChamp = `w-full ${classeSaisie}`;

export function Champ({ label, requis, children, className = "" }) {
  return (
    <label className={`block text-xs font-bold text-slate-600 space-y-1 ${className}`}>
      <span>{label}{requis && <span className="text-red-600"> *</span>}</span>
      {children}
    </label>
  );
}

/** Carte de section ; `Icone` + `classe` (facultatifs, v284) : icône de couleur devant le titre */
export function Carte({ titre, children, className = "", Icone, classe = "" }) {
  return (
    <section className={`bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 ${className}`}>
      {titre && <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ls-blue-700">
        {Icone ? <span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${classe}`}><Icone className="w-4 h-4" /></span>
          : <span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />}{titre}</h3>}
      {children}
    </section>
  );
}

/** Fenêtre d'action (bas d'écran sur téléphone) */
export function Fenetre({ titre, onClose, children }) {
  useEffect(() => {
    const echap = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3 max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <h3 className="font-black text-lg text-slate-900 leading-tight">{titre}</h3>
          <button onClick={onClose} aria-label="Fermer" className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Photo en plein écran */
export function Visionneuse({ url, onClose }) {
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-2" onClick={onClose}>
      <img src={url} alt="" className="max-w-full max-h-full object-contain" />
      <button onClick={onClose} aria-label="Fermer" className="absolute top-3 right-3 p-2 rounded-full bg-white/20 text-white">
        <X className="w-6 h-6" />
      </button>
    </div>,
    document.body
  );
}

/** Fichier CSV au format attendu par Excel : « ; », BOM UTF-8, fins de ligne CRLF */
export function telechargerCsv(nom, lignes) {
  const csv = "﻿" + lignes.map((r) => r.map((v) => {
    const s = String(v ?? "");
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
