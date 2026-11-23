// Ouverture d'un module sensible (RH, Équipe du jour du Pointage) avec le code personnel — le même que
// le code de caisse (functions/code-personnel.js). Sans code encore choisi, la personne le choisit ici.
import React, { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { Lock, Loader2 } from "lucide-react";
import { db } from "./firebase";
import { appeler, messageErreur } from "./session";
import { codeCaisseValide } from "../functions/shared/caisse/index.js";
import { ChampCode } from "./caisse/CodeCaisse";
import { Carte } from "./caisse/ui";
import { ChargementZone } from "./habillage";

export default function VerrouModule({ session, module, titre, onOuvert, onToast }) {
  const [aUnCode, setAUnCode] = useState(null);
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [enCours, setEnCours] = useState(false);
  useEffect(() => {
    getDoc(doc(db, "utilisateurs", session.uid))
      .then((s) => setAUnCode(s.exists() && s.data().codeCaisse === true))
      .catch(() => setAUnCode(true));
  }, [session.uid]);

  const pret = codeCaisseValide(code) && (aUnCode || code === confirmation);
  const ouvrir = async () => {
    if (!pret) return;
    setEnCours(true);
    try {
      if (!aUnCode) await appeler("definirCodePersonnel", { code });
      await appeler("deverrouillerModule", { module, code });
      onOuvert();
    } catch (e) {
      const m = messageErreur(e);
      if (/Choisissez d'abord/.test(m)) setAUnCode(false);
      onToast("❌ " + m, "err");
      setCode(""); setConfirmation("");
      setEnCours(false);
    }
  };

  if (aUnCode === null) return <ChargementZone />;
  return (
    <Carte titre={titre}>
      <div className="flex items-start gap-2 text-sm text-slate-700">
        <Lock className="w-5 h-5 text-ls-blue-700 shrink-0" />
        {aUnCode
          ? <p>Module protégé : saisissez votre <b>code personnel</b> (le même que le code de caisse).</p>
          : <p>Module protégé : choisissez votre <b>code personnel</b> de 4 à 6 chiffres. Il vous sera demandé à chaque ouverture. Ne le donnez à personne.</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ouvrir(); }} className="space-y-2">
        <ChampCode label={aUnCode ? "Code personnel" : "Nouveau code (4 à 6 chiffres)"} valeur={code} onChange={setCode} autoFocus />
        {!aUnCode && <ChampCode label="Confirmer le code" valeur={confirmation} onChange={setConfirmation} />}
        {!aUnCode && confirmation && code !== confirmation && <p className="text-xs text-red-700 font-bold">Les deux codes ne sont pas identiques.</p>}
        <button type="submit" disabled={!pret || enCours}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md flex items-center justify-center gap-2">
          {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />} Ouvrir
        </button>
        <p className="text-xs text-slate-500">Après 5 erreurs, le code est bloqué : la Direction le réinitialise dans Comptes.</p>
      </form>
    </Carte>
  );
}
