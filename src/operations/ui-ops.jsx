// Éléments communs des écrans du module Opérations (dates, boutons, fenêtres, envoi des commandes).
import Select from "../Select";
import React, { useState } from "react";
import { messageErreur } from "../session";
import { Carte, Fenetre, classeChamp } from "../caisse/ui";
import { commandeOps } from "./operations-service";
import { Champ } from "../hse/habillageHse";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import {
  Route, Bell, BarChart3, FileText, Wrench, ShieldCheck, Boxes, Wallet, Truck, Users, Settings, MapPin, ClipboardList, LineChart, Check, Loader2,
} from "lucide-react";

const pad = (n) => String(n).padStart(2, "0");
/** Valeur d'un champ date-heure local (maintenant par défaut) */
export const maintenantLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const aujourdhuiLocal = () => maintenantLocal().slice(0, 10);
export const versIso = (local) => (local ? new Date(local).toISOString() : "");
export const fmt = (t) => (t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Exécute une commande serveur et affiche le résultat ; un refus s'affiche en rouge */
export async function lancer(onToast, type, data, message) {
  try { await commandeOps(type, data); onToast("✅ " + message); return true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}

export const Bouton = ({ children, onClick, gris, rouge, disabled }) => (
  <button onClick={onClick} disabled={disabled}
    className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none shadow-sm transition ${rouge ? "bg-gradient-to-r from-red-600 to-red-500 text-white hover:from-red-700" : gris ? "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50" : "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white hover:from-ls-blue-800"}`}>{children}</button>
);

// Icône et teinte des cartes du module, devinées d'après le titre (v306, présentation seule)
const ICONES_CARTE = [
  [/alerte/i, Bell, "rose"],
  [/rapport/i, BarChart3, "violet"],
  [/convoi|journée|journalier/i, Route, "bleu"],
  [/production|rentabilit|chiffre/i, LineChart, "vert"],
  [/\bbl\b|document|bon de livraison/i, FileText, "indigo"],
  [/panne|maintenance|entretien|anomalie|ticket|immobilis/i, Wrench, "orange"],
  [/hse|incident|sécurité|accident/i, ShieldCheck, "sarcelle"],
  [/stock|consommable|pièce/i, Boxes, "ambre"],
  [/dépense|carburant|caisse|tarif/i, Wallet, "vert"],
  [/chauffeur|personnel|équipe|attendu|présent|conducteur|personne|séjour/i, Users, "rose"],
  [/véhicule|camion|engin|parc|état/i, Truck, "bleu"],
  [/paramètre|réglage|rôle|superviseur|dispatch|responsable|unité|droit/i, Settings, "ardoise"],
  [/site|arrivée|départ|transit|enregistrement/i, MapPin, "ciel"],
];
/** Carte du module Opérations : même carte que partout, avec une icône de couleur devinée d'après le titre */
export function CarteOps({ titre, Icone, teinte, classe, ...autres }) {
  const [, I0, t0] = ICONES_CARTE.find(([r]) => r.test(String(titre || ""))) || [null, ClipboardList, "ardoise"];
  return <Carte titre={titre} Icone={Icone || I0} classe={classe || TEINTE[teinte || t0]} {...autres} />;
}

/** Gros bouton de validation (bas de formulaire ou de fenêtre) */
export const BoutonValider = ({ children, onClick, disabled, envoi, couleur = "bleu", className = "" }) => (
  <button onClick={onClick} disabled={disabled}
    className={`w-full py-3 rounded-xl disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm ${couleur === "rouge" ? "bg-gradient-to-r from-red-600 to-red-500" : couleur === "vert" ? "bg-gradient-to-r from-emerald-600 to-emerald-500" : "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500"} ${className}`}>
    {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{children}
  </button>
);

export function FenetreMotif({ titre, onClose, onValider, libelle = "Motif" }) {
  const [m, setM] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={titre} onClose={onClose}>
      <Champ label={libelle} requis className="mb-3"><input value={m} onChange={(e) => setM(e.target.value)} className={classeChamp} /></Champ>
      <BoutonValider disabled={m.trim().length < 4 || envoi} envoi={envoi} onClick={async () => { setEnvoi(true); if (await onValider(m)) onClose(); else setEnvoi(false); }}>{envoi ? "Envoi…" : "Confirmer"}</BoutonValider>
    </Fenetre>
  );
}

/** Sélecteur de site (ou Hors site) ; ✎ marque les sites où la personne peut saisir */
export function ChoixContexte({ value, onChange, contextes, ecriture }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={classeChamp} aria-label="Site">
      {contextes.map((c) => <option key={c} value={c}>{c}{ecriture.includes(c) ? " ✎" : ""}</option>)}
    </Select>
  );
}
