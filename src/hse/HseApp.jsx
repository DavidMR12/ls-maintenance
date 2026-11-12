// =============================================================
// Module HSE (demande du SAF du 04/11/2026, « Demande_David_Chauffeur_RH_Module_HSE ») — sur le modèle de la
// Maintenance : les comptes HSE (ASSERO MARTIN…) créent ici leurs demandes de paiement, et nulle part ailleurs (le
// serveur refuse au profil HSE toute demande hors service HSE). Chaque demande est directement une demande de la Caisse,
// service « HSE », avec un poste de dépense HSE (liste complétable dans Caisse > Paramètres > Listes) : même circuit,
// même numéro, pièce justificative (facture, reçu d'achat, reçu de prestation) après le paiement.
// Droits : chaque HSE voit ses demandes ; la comptabilité (RAF, CAISSE : Mme TANO, Mme KONE…), la Direction et le support
// voient tout le module (synthèse par poste, seuil du tableau des dépenses) et y créent aussi des demandes (décision de David
// du 04/11/2026). Chauffeur concerné exigé sur toute demande HSE.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import React, { useEffect, useMemo, useState } from "react";
import { User, ShieldCheck, Wallet, Package, GraduationCap, PieChart, CalendarDays } from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { EnTetePage, BarreBas } from "../habillage";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import Logo from "../Logo";
import { Carte } from "../caisse/ui";
import PaiementsRH from "../rh/PaiementsRH";
import StocksHse from "./StocksHse";
import FormationsHse from "./FormationsHse";
import { gereStocksHse, voitStocksHse } from "../../functions/shared/hse/stocks.js";
import { bornesDepenses, depensesHseParPoste, fusionnerSeuils } from "../../functions/shared/financier/depenses.js";
import { VALIDEUR_HSE } from "../../functions/shared/caisse/circuit.js";

/**
 * Qui ouvre le module : profil HSE (demandeur), comptabilité, Direction, support, et le service RH (habilitées RH du
 * module RH, demande de David du 05/11/2026) qui crée des demandes HSE et voit toutes celles du service.
 */
const estRhHabilite = (s, configRH) => !!s?.uid && !!s?.roleCaisse && (configRH?.habiliteUids || []).includes(s.uid);
// Premier valideur des demandes HSE (06/11/2026) : ouvre le module et voit toutes les demandes du service
const estValideurHse = (s) => !!s?.roleCaisse && s.roleCaisse !== "DG" && String(s?.nom || "").trim().toUpperCase() === VALIDEUR_HSE;
export const accesHse = (s, configRH) => !!(s?.support || ["HSE", "RAF", "CAISSE", "DG"].includes(s?.roleCaisse) || estRhHabilite(s, configRH) || estValideurHse(s));
const voitTout = (s, configRH) => !!(s?.support || ["RAF", "CAISSE", "DG"].includes(s?.roleCaisse) || estRhHabilite(s, configRH) || estValideurHse(s));

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;

function useSeuils() {
  const [s, setS] = useState(fusionnerSeuils(null));
  useEffect(() => onSnapshot(doc(db, "fin_config", "seuils"), (x) => setS(fusionnerSeuils(x.exists() ? x.data() : null)), () => {}), []);
  return s;
}

/** Synthèse du mois par poste HSE, avec le seuil mensuel du tableau de bord des dépenses */
function SyntheseMois({ demandes }) {
  const seuils = useSeuils();
  const [mois, setMois] = useState(aujourdhui().slice(0, 7));
  const bornes = bornesDepenses("mois", `${mois}-01`);
  const s = useMemo(() => depensesHseParPoste(demandes, bornes), [demandes, bornes.du, bornes.au]);
  const atteint = s.total >= seuils.mois;
  return (
    <Carte titre="Dépenses HSE du mois par poste" Icone={PieChart} classe={TEINTE.sarcelle}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 px-2 py-1 rounded-xl border-2 border-slate-200 bg-white">
          <CalendarDays className="w-4 h-4 text-violet-600" />
          <input type="month" value={mois} onChange={(e) => e.target.value && setMois(e.target.value)} className="text-sm font-bold focus:outline-none bg-transparent" />
        </label>
        <span className="text-xs text-slate-500">{s.nombre} demande(s) en attente, validées ou payées</span>
      </div>
      <div className={`rounded-3xl p-4 text-white shadow-lg bg-gradient-to-br ${atteint ? "from-red-700 to-red-500" : "from-ls-blue-700 via-ls-blue-700 to-ls-blue-500"}`}>
        <div className="text-[11px] font-bold uppercase tracking-wide text-white/75">Total HSE du mois</div>
        <div className="text-3xl font-black leading-tight">{fcfa(s.total)}</div>
        <div className="text-xs font-bold text-white/85">{atteint ? "⚠ Seuil mensuel atteint" : "Seuil mensuel"} : {fcfa(seuils.mois)}</div>
        <div className="mt-2 h-2 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, seuils.mois ? (s.total / seuils.mois) * 100 : 0)}%` }} /></div>
      </div>
      {s.postes.length > 0 && (
        <ul className="space-y-2">
          {s.postes.map((p, i) => {
            const part = s.total ? Math.round((p.total / s.total) * 100) : 0;
            const couleurs = ["bg-ls-blue-500", "bg-ls-orange-500", "bg-emerald-500", "bg-violet-500", "bg-sky-500", "bg-rose-500", "bg-amber-400", "bg-teal-500"];
            return (
              <li key={p.poste} className="rounded-2xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${couleurs[i % couleurs.length]}`} />
                  <span className="flex-1 min-w-0 break-words font-bold text-slate-800">{p.poste}</span>
                  <b className="text-right whitespace-nowrap">{fcfa(p.total)}</b>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden"><div className={`h-full rounded-full ${couleurs[i % couleurs.length]}`} style={{ width: `${part}%` }} /></div>
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">{part} % · {p.nombre} dem.</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11px] text-slate-500">Mêmes chiffres que le service HSE du tableau de bord des dépenses (Financier &gt; Dépenses), à la date de création des demandes.</p>
    </Carte>
  );
}

export default function HseApp({ session, configRH, onMenu, onToast }) {
  const tout = voitTout(session, configRH);
  // Stocks et dotations du personnel (SAF, 05/11/2026) : HSE et RH gèrent, finances et Direction consultent
  const [vue, setVue] = useVuePersistante("hse", "demandes");
  const stocks = voitStocksHse(session, configRH);
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white flex items-center justify-center shadow-md shrink-0 p-1"><Logo size={32} /></div>
            <div className="min-w-0">
              <div className="font-black text-base tracking-tight leading-tight">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
              <div className="text-ls-orange-300 text-[10px] font-mono tracking-widest leading-tight">HSE</div>
            </div>
          </div>
          <button onClick={onMenu} title="Mon compte" className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ls-blue-800 hover:bg-ls-blue-900 text-sm border border-ls-blue-500 max-w-[55vw]">
            <User className="w-4 h-4 text-ls-orange-400 shrink-0" /><span className="truncate">{session.nom}</span>
          </button>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {vue === "stocks" && stocks
          ? <EnTetePage Icone={Package} titre="Stocks et dotations HSE" sousTitre="Équipements en stock et remis au personnel" />
          : vue === "formations" && stocks
          ? <EnTetePage Icone={GraduationCap} titre="Formations HSE" sousTitre="Thème, date, site, formateur, participants et résultats" />
          : <EnTetePage Icone={ShieldCheck} titre="Dépenses HSE" sousTitre="Demandes de paiement du service HSE, envoyées à la Caisse" />}
        {accesHse(session, configRH) && stocks && vue === "stocks" ? (
          <StocksHse session={session} gere={gereStocksHse(session, configRH)} onToast={onToast} />
        ) : accesHse(session, configRH) && stocks && vue === "formations" ? (
          <FormationsHse session={session} gere={gereStocksHse(session, configRH)} onToast={onToast} />
        ) : !accesHse(session, configRH) ? (
          <Carte titre="Accès"><p className="text-sm text-slate-700">Module réservé au profil HSE, au service RH, à la comptabilité et à la Direction.</p></Carte>
        ) : (
          <PaiementsRH session={session} onToast={onToast} serviceImpose="HSE" libelleService="HSE" tout={tout} peutCreer
            avant={tout ? (mes) => <SyntheseMois demandes={mes} /> : null} />
        )}
      </main>
      {accesHse(session, configRH) && stocks && (
        <BarreBas items={[
          { id: "demandes", Icone: Wallet, libelle: "Demandes de paiement", actif: vue !== "stocks" && vue !== "formations", onClick: () => setVue("demandes") },
          { id: "stocks", Icone: Package, libelle: "Stocks et dotations", actif: vue === "stocks", onClick: () => setVue("stocks") },
          { id: "formations", Icone: GraduationCap, libelle: "Formations", actif: vue === "formations", onClick: () => setVue("formations") },
        ]} />
      )}
    </div>
  );
}
