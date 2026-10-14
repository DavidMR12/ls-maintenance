// Code individuel de caisse (cahier SAF, point 11) : la personne habilitée à payer le choisit,
// puis le change en donnant l'ancien. Exigé pour enregistrer un paiement ou un approvisionnement.
import React, { useState } from "react";
import { KeyRound, Loader2, Check } from "lucide-react";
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
        className={`${classeChamp} text-lg tracking-[0.4em] font-black`} placeholder="••••" />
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
      {!utilisateur.codeCaisse && (
        <p className="text-sm text-red-700 font-bold">Choisissez votre code : il est demandé pour chaque paiement et chaque approvisionnement.</p>
      )}
      <p className="text-xs text-slate-500">Le même code ouvre aussi le module RH et l’Équipe du jour du Pointage, pour ceux qui y ont accès.</p>
      {utilisateur.codeCaisse && !ouvert ? (
        <button onClick={() => setOuvert(true)} className="w-full py-2 rounded-lg bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5">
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
            className="w-full py-2.5 rounded-lg bg-emerald-600 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer mon code
          </button>
        </div>
      )}
    </Carte>
  );
}
