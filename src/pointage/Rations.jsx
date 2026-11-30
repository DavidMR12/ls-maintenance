// =============================================================
// Rations du Pointage (cahier V1.1, §15 à §17) : calcul d'un site sur une période, exceptions « sans camion », envoi du lot en Caisse.
// Logique : functions/shared/rations/index.js ; commandes : functions/rations.js. L'argent reste à la Caisse.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { Calculator, Loader2, Send } from "lucide-react";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { commandePointage } from "./pointage-service";
import Tableau from "../Tableau";
import RemiseRations from "./RemiseRations";
import Bareme from "./Bareme";
import { suivreAttente } from "./attente-service";
import { ETATS_EXCEPTION, baremeDu } from "../../functions/shared/rations/index.js";
import { estMobileMoney } from "../../functions/shared/caisse/index.js";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const LIBELLES = { justifier: "Justifier", transmettre: "Transmettre à la Direction", valider: "Valider", refuser: "Refuser" };

function Lignes({ titre, lignes, montant, baremes, onAction }) {
  if (!lignes.length) return null;
  const colonnes = [
    { titre: "Date", rendu: (l) => jourFr(l.date) }, { titre: "Nom", rendu: (l) => l.nom }, { titre: "Camion", rendu: (l) => l.engin },
    { titre: montant ? "Montant" : "Raison", rendu: (l) => (montant ? f(l.montant) : l.raison) },
  ];
  return (
    <Carte titre={`${titre} (${lignes.length})`}>
      <Tableau colonnes={colonnes} lignes={lignes} cle={(l) => l.id} />
      {lignes.filter((l) => l.exception || l.actions?.length).map((l) => (
        <div key={l.id} className="py-2 border-t border-slate-100">
          <div className="text-sm font-bold">{l.nom} · {jourFr(l.date)}</div>
          {l.exception && <div className="text-xs text-slate-600">{ETATS_EXCEPTION[l.exception.etat]} : {l.exception.motif}</div>}
          <div className="flex flex-wrap gap-2 mt-1">
            {(l.actions || []).map((a) => <button key={a} onClick={() => onAction(l, a)} className="px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold shadow-sm">{a === "valider" ? `Valider (${f(baremeDu(l.date, baremes)?.reduit)})` : LIBELLES[a]}</button>)}
          </div>
        </div>
      ))}
    </Carte>
  );
}

export default function Rations({ session, sites, sitesPilotes, onToast }) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [site, setSite] = useState(sitesPilotes?.[0] || "");
  const [du, setDu] = useState(aujourdhui);
  const [au, setAu] = useState(aujourdhui);
  const [r, setR] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [mode, setMode] = useState("");
  const [wave, setWave] = useState("");
  const [fenetre, setFenetre] = useState(null);
  const [motif, setMotif] = useState("");
  const [onglet, setOnglet] = useVuePersistante("pointage-rations", "calcul");
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreAttente(session.uid, setAttente), [session.uid]);
  const enAttente = attente.filter((e) => e.remise).length;

  const calculer = async () => {
    setEnCours(true);
    try { setR(await commandePointage("apercuRations", { site, du, au })); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  const agir = async (l, action, m = "") => {
    try { await commandePointage("exceptionRation", { id: l.id, action, motif: m }); setFenetre(null); setMotif(""); onToast("Exception enregistrée"); await calculer(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const envoyer = async () => {
    setEnCours(true);
    try {
      const x = await commandePointage("soumettreLotRations", { site, du, au, mode, wave });
      onToast(`✅ Lot envoyé en Caisse : ${x.num}, ${f(x.total)}`);
      setR(await commandePointage("apercuRations", { site, du, au }));
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  const avecMotif = (l, a) => (["justifier", "refuser"].includes(a) ? setFenetre({ l, a }) : agir(l, a));

  const onglets = (
    <div className="grid grid-cols-3 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
      {[["calcul", "Calcul"], ["remise", `Remise sur site${enAttente ? ` (${enAttente} à envoyer)` : ""}`], ["bareme", "Barème"]].map(([k, l]) => (
        <button key={k} onClick={() => setOnglet(k)} className={`py-2 rounded-full text-sm font-bold transition ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-600"}`}>{l}</button>
      ))}
    </div>
  );
  if (onglet === "bareme") return <div className="space-y-4">{onglets}<Bareme onToast={onToast} /></div>;
  if (onglet === "remise") return <div className="space-y-4">{onglets}<RemiseRations session={session} enLigne sites={sites} sitesPilotes={sitesPilotes} onToast={onToast} /></div>;

  return (
    <div className="space-y-4">
      {onglets}
      <Carte titre="Calcul des rations">
        <Champ label="Site" requis>
          <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>
            <option value="">Choisir…</option>
            {sites.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Du"><input type="date" value={du} onChange={(e) => setDu(e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Au"><input type="date" value={au} onChange={(e) => setAu(e.target.value)} className={classeChamp} /></Champ>
        </div>
        <button onClick={calculer} disabled={!site || enCours} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Calculator className="w-5 h-5" />} Calculer
        </button>
      </Carte>
      {r && (
        <>
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 text-white shadow-md px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-sm text-white/90"><b className="text-white">{r.droits.length}</b> journée{r.droits.length > 1 ? "s" : ""} avec droit</span>
            <b className="text-xl font-black whitespace-nowrap font-chiffres tabular-nums">{f(r.total)}</b>
          </div>
          <Lignes titre="À payer" lignes={r.droits} montant baremes={r.baremes} onAction={avecMotif} />
          <Lignes titre="À confirmer (non compté)" lignes={r.aConfirmer} baremes={r.baremes} onAction={avecMotif} />
          <Lignes titre="Sans droit" lignes={r.sansDroit} baremes={r.baremes} onAction={avecMotif} />
          <Lignes titre="Déjà dans un lot" lignes={r.dejaEngages} montant baremes={r.baremes} onAction={avecMotif} />
          {r.peutEnvoyer && r.droits.length > 0 && (
            <Carte titre="Envoyer en Caisse">
              <Champ label="Mode de paiement" requis>
                {/* Rations : Wave seulement (décision de David du 10/11/2026) */}
                <Select value={mode || r.modes[0] || ""} onChange={(e) => setMode(e.target.value)} className={classeChamp}>
                  {r.modes.map((m) => <option key={m}>{m}</option>)}
                </Select>
              </Champ>
              {estMobileMoney(mode) && <Champ label="Numéro Wave du superviseur" requis><input value={wave} inputMode="numeric" onChange={(e) => setWave(e.target.value)} className={classeChamp} /></Champ>}
              <p className="text-xs text-slate-600">La demande de ration part à votre nom : validation N1 (M. TRAORE), RH (Mme SORO), RAF, puis Direction. Vous recevez les fonds et les remettez sur site.</p>
              <button onClick={envoyer} disabled={!mode || enCours} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
                <Send className="w-5 h-5" /> Envoyer {f(r.total)}
              </button>
            </Carte>
          )}
        </>
      )}
      {fenetre && (
        <Fenetre titre={`${LIBELLES[fenetre.a]} — ${fenetre.l.nom}`} onClose={() => setFenetre(null)}>
          <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={motif.trim().length < 4} onClick={() => agir(fenetre.l, fenetre.a, motif)} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{LIBELLES[fenetre.a]}</button>
        </Fenetre>
      )}
    </div>
  );
}
