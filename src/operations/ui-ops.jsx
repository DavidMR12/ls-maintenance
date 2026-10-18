// Éléments communs des écrans du module Opérations (dates, boutons, fenêtres, envoi des commandes).
import Select from "../Select";
import React, { useState } from "react";
import { messageErreur } from "../session";
import { Champ, Fenetre, classeChamp } from "../caisse/ui";
import { commandeOps } from "./operations-service";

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
    className={`px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-40 ${rouge ? "bg-red-600 text-white" : gris ? "bg-slate-100 text-slate-700" : "bg-ls-blue-700 text-white"}`}>{children}</button>
);

export function FenetreMotif({ titre, onClose, onValider, libelle = "Motif" }) {
  const [m, setM] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={titre} onClose={onClose}>
      <Champ label={libelle} requis><input value={m} onChange={(e) => setM(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={m.trim().length < 4 || envoi} onClick={async () => { setEnvoi(true); if (await onValider(m)) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Confirmer"}</button>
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
