// Code individuel de caisse (cahier SAF, point 11) : la personne habilitée à payer le choisit,
// puis le change en donnant l'ancien. Exigé pour enregistrer un paiement ou un approvisionnement.
import React, { useState } from "react";
import { KeyRound, Loader2, Check, ShieldCheck, Info } from "lucide-react";
import { codeCaisseValide } from "../../functions/shared/caisse/index.js";
import { messageErreur } from "../session";
import { commandeCaisse } from "./caisse-service";
import { Carte, Champ, classeChamp } from "./ui";

/** Champ de saisie d'un code (chiffres masqués) */
export function ChampCode({ label, valeur, onChange, autoFocus = false }) {
  return (
    <Champ label={label} requis>
      <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} autoFocus={autoFocus}
        value={valeur} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        className={`${classeChamp} text-lg text-center tracking-[0.4em] font-black`} placeholder="••••" />
    </Champ>
  );
}

export default function MonCodeCaisse({ utilisateur, onToast }) {
  const [ouvert, setOuvert] = useState(!utilisateur.codeCaisse);
  const [ancien, setAncien] = useState("");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [enCours, setEnCours] = useState(false);
  const pret = codeCaisseValide(code) && code === confirmation && (!utilisateur.codeCaisse || codeCaisseValide(ancien));

  const enregistrer = async () => {
    if (!pret) return;
    setEnCours(true);
    try {
      await commandeCaisse("definirCodeCaisse", utilisateur.codeCaisse ? { code, ancien } : { code });
      onToast("✅ Code personnel enregistré. Ne le donnez à personne.");
      setAncien(""); setCode(""); setConfirmation(""); setOuvert(false);
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally { setEnCours(false); }
  };

  return (
    <Carte titre="Mon code personnel (code de caisse)">
      <div className={`rounded-2xl border px-3 py-2.5 flex items-center gap-3 ${utilisateur.codeCaisse ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200 border-l-[5px] border-l-red-500"}`}>
        <span className={`w-10 h-10 rounded-2xl bg-gradient-to-br text-white shadow-md flex items-center justify-center shrink-0 ${utilisateur.codeCaisse ? "from-emerald-600 to-emerald-400" : "from-red-600 to-red-400"}`}><ShieldCheck className="w-5 h-5" /></span>
        <div className="min-w-0">
          <div className={`text-sm font-black ${utilisateur.codeCaisse ? "text-emerald-800" : "text-red-700"}`}>{utilisateur.codeCaisse ? "Votre code est enregistré" : "Code à choisir"}</div>
          <div className="text-xs text-slate-600">{utilisateur.codeCaisse ? "Il est demandé pour chaque paiement et chaque approvisionnement." : "Choisissez votre code : il est demandé pour chaque paiement et chaque approvisionnement."}</div>
        </div>
      </div>
      <p className="rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2 flex items-start gap-1.5 text-xs text-slate-600"><Info className="w-3.5 h-3.5 mt-0.5 text-ls-blue-600 shrink-0" /> Le même code ouvre aussi le module RH et l’Équipe du jour du Pointage, pour ceux qui y ont accès.</p>
      {utilisateur.codeCaisse && !ouvert ? (
        <button onClick={() => setOuvert(true)} className="w-full py-2.5 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5">
          <KeyRound className="w-4 h-4" /> Changer mon code personnel
        </button>
      ) : (
        <div className="space-y-2">
          {utilisateur.codeCaisse && <ChampCode label="Code actuel" valeur={ancien} onChange={setAncien} />}
          <ChampCode label="Nouveau code (4 à 6 chiffres)" valeur={code} onChange={setCode} />
          <ChampCode label="Confirmer le nouveau code" valeur={confirmation} onChange={setConfirmation} />
          {confirmation && code !== confirmation && <p className="text-xs text-red-700 font-bold">Les deux codes ne sont pas identiques.</p>}
          <p className="text-xs text-slate-500">Code personnel et confidentiel. Après 5 erreurs, il est bloqué : la Direction le réinitialise.</p>
          <button onClick={enregistrer} disabled={!pret || enCours}
            className="w-full py-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm flex items-center justify-center gap-1.5">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer mon code
          </button>
        </div>
      )}
    </Carte>
  );
}
