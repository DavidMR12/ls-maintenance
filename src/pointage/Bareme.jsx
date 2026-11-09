// =============================================================
// Barème des rations (cahier V1.1, REF-06) : consultation par tous ceux qui voient les rations ; seule la Direction ajoute un barème.
// Toujours à une date à venir : les journées passées et les lots déjà envoyés ne changent pas. Logique : functions/shared/rations/index.js.
// =============================================================
import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { messageErreur } from "../session";
import { Carte, Champ, classeChamp } from "../caisse/ui";
import { commandePointage } from "./pointage-service";
import Tableau from "../Tableau";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const VIDE = { depuis: "", plein: "", reduit: "", motif: "" };

export default function Bareme({ onToast }) {
  const [d, setD] = useState(null);
  const [v, setV] = useState(VIDE);
  const [enCours, setEnCours] = useState(false);
  const charger = useCallback(async () => {
    try { setD(await commandePointage("lireBaremesRations", {})); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  }, [onToast]);
  useEffect(() => { charger(); }, [charger]);
  const envoyer = async (donnees, message) => {
    setEnCours(true);
    try { await commandePointage("modifierBaremeRations", donnees); onToast(message); setV(VIDE); await charger(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    finally { setEnCours(false); }
  };
  if (!d) return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const enVigueur = [...d.baremes].reverse().find((b) => b.depuis <= d.aujourdhui);
  const annulable = (b) => d.peutModifier && b.at && b.depuis > d.aujourdhui;
  const colonnes = [
    { titre: "Depuis le", rendu: (b) => jourFr(b.depuis) }, { titre: "En fonction", rendu: (b) => f(b.plein) }, { titre: "Réduit", rendu: (b) => f(b.reduit) },
    { titre: "État", rendu: (b) => (b.depuis > d.aujourdhui ? "À venir" : b === enVigueur ? "En vigueur" : "Passé") }, { titre: "Décidé par", rendu: (b) => b.par?.nom || "—" }, { titre: "Motif", rendu: (b) => b.motif || "—" },
  ];
  return (
    <div className="space-y-4">
      <Carte titre="Barèmes">
        <Tableau colonnes={colonnes} lignes={[...d.baremes].reverse()} cle={(b) => b.depuis} />
        <p className="text-xs text-slate-600 mt-2">Réduit : repos, malade sur site, demi-journée, journée mixte, mission, exception sans camion validée.</p>
        {d.baremes.filter(annulable).map((b) => (
          <button key={b.depuis} disabled={enCours} onClick={() => envoyer({ annuler: b.depuis }, "✅ Barème annulé")} className="w-full mt-2 py-2.5 rounded-full bg-white border-2 border-red-300 text-red-700 font-bold text-sm">Annuler le barème du {jourFr(b.depuis)}</button>
        ))}
      </Carte>
      {d.peutModifier ? (
        <Carte titre="Nouveau barème">
          <Champ label="À partir du" requis><input type="date" min={d.aujourdhui} value={v.depuis} onChange={(e) => setV({ ...v, depuis: e.target.value })} className={classeChamp} /></Champ>
          <div className="grid grid-cols-2 gap-2">
            <Champ label="En fonction (F)" requis><input inputMode="numeric" value={v.plein} onChange={(e) => setV({ ...v, plein: e.target.value })} className={classeChamp} /></Champ>
            <Champ label="Réduit (F)" requis><input inputMode="numeric" value={v.reduit} onChange={(e) => setV({ ...v, reduit: e.target.value })} className={classeChamp} /></Champ>
          </div>
          <Champ label="Motif" requis><input value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })} className={classeChamp} /></Champ>
          <p className="text-xs text-slate-600">Le changement s'applique aux journées à partir de cette date. Les journées passées et les lots déjà envoyés ne changent pas.</p>
          <button disabled={enCours || !v.depuis || !v.plein || !v.reduit || v.motif.trim().length < 4} onClick={() => envoyer(v, "✅ Barème enregistré")} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Enregistrer le barème</button>
        </Carte>
      ) : <p className="rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2 text-sm text-slate-600">Seule la Direction peut changer le barème.</p>}
      {d.journal.length > 0 && (
        <Carte titre="Journal des changements">
          <Tableau colonnes={[{ titre: "Date", rendu: (x) => new Date(x.at).toLocaleDateString("fr-FR") }, { titre: "Action", rendu: (x) => (x.action === "ajout" ? "Ajout" : "Annulation") }, { titre: "Barème", rendu: (x) => `${jourFr(x.depuis)} : ${f(x.plein)} / ${f(x.reduit)}` }, { titre: "Par", rendu: (x) => x.par?.nom }]} lignes={[...d.journal].reverse()} cle={(x) => `${x.at}-${x.action}-${x.depuis}`} />
        </Carte>
      )}
    </div>
  );
}
