// =============================================================
// Fenêtres de confirmation communes (v353, demande de David du 23/11/2026 : « vérifie les fenêtres de confirmation ») :
// remplacent les boîtes grises du navigateur (confirm, prompt, alert), différentes d'un téléphone à l'autre et hors charte.
//   await confirmer(message, { titre, ok, danger })  → true / false
//   await demanderTexte(message, { titre, ok, min }) → texte saisi ou null
//   avertir(message, { titre })                     → simple information (bouton « J'ai compris »)
// L'hôte <HoteDialogues /> est monté une seule fois dans main.jsx.
// =============================================================
import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Info, MessageSquareText, Trash2, X, XCircle } from "lucide-react";
import { Fenetre } from "./caisse/ui";

let afficher = null;
const enAttente = [];

function ouvrir(d) {
  return new Promise((resolve) => {
    const req = { ...d, resolve };
    if (afficher) afficher(req); else enAttente.push(req);
  });
}

export const confirmer = (message, o = {}) => ouvrir({ sorte: "confirmer", message, ...o });
export const demanderTexte = (message, o = {}) => ouvrir({ sorte: "texte", message, ...o });
export const avertir = (message, o = {}) => ouvrir({ sorte: "info", message, ...o });

const BOUTON_SECONDAIRE = "flex-1 py-3 rounded-xl bg-white border border-slate-200 shadow-sm text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5 hover:bg-slate-50";
const BOUTON_PRINCIPAL = "flex-[2] py-3 rounded-xl text-white font-black text-sm flex items-center justify-center gap-1.5 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";

export function HoteDialogues() {
  const [file, setFile] = useState([]);
  const [texte, setTexte] = useState("");
  const champ = useRef(null);
  useEffect(() => {
    afficher = (req) => setFile((f) => [...f, req]);
    if (enAttente.length) setFile((f) => [...f, ...enAttente.splice(0)]);
    return () => { afficher = null; };
  }, []);
  const d = file[0];
  useEffect(() => { setTexte(""); if (d?.sorte === "texte") setTimeout(() => champ.current?.focus(), 50); }, [d]);
  if (!d) return null;
  const fermer = (valeur) => { d.resolve(valeur); setFile((f) => f.slice(1)); };
  const annuler = () => fermer(d.sorte === "confirmer" ? false : d.sorte === "texte" ? null : undefined);
  const min = d.min ?? 1;
  const danger = d.danger ?? (d.sorte === "confirmer" && /supprim|retir|refus|effacer|rejet|annul/i.test(`${d.titre || ""} ${d.message}`));
  const titre = d.titre || (d.sorte === "texte" ? "Motif" : d.sorte === "info" ? "Information" : "Confirmation");
  const suppression = /supprim|retir|effac/i.test(`${d.titre || ""} ${d.message}`);
  const Icone = d.sorte === "texte" ? MessageSquareText : d.sorte === "info" ? Info : danger ? (suppression ? Trash2 : XCircle) : AlertTriangle;
  const couleur = danger ? "from-red-600 to-red-500" : "from-ls-blue-700 to-ls-blue-500";
  return (
    <Fenetre titre={titre} Icone={Icone} onClose={annuler} z="z-[95]">
      <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{d.message}</p>
      {d.sorte === "texte" && (
        <textarea ref={champ} rows={3} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder={d.placeholder || "Écrire ici…"}
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-200" />
      )}
      <div className="flex gap-2 pt-1">
        {d.sorte !== "info" && <button type="button" onClick={annuler} className={BOUTON_SECONDAIRE}><X className="w-4 h-4" /> {d.annuler || "Annuler"}</button>}
        <button type="button" autoFocus={d.sorte !== "texte"} disabled={d.sorte === "texte" && texte.trim().length < min}
          onClick={() => fermer(d.sorte === "confirmer" ? true : d.sorte === "texte" ? texte.trim() : undefined)}
          className={`${BOUTON_PRINCIPAL} bg-gradient-to-r ${couleur} ${d.sorte === "info" ? "flex-1" : ""}`}>
          {danger ? (suppression ? <Trash2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />) : <Check className="w-4 h-4" />}
          {d.ok || (d.sorte === "info" ? "J'ai compris" : d.sorte === "texte" ? "Valider" : danger ? "Confirmer" : "Confirmer")}
        </button>
      </div>
    </Fenetre>
  );
}
