// Tableau de bord et exports du module Opérations (lot O4, §13) : indicateurs d'une période et d'un site
// (indicateursOps, functions/shared/operations) et exports CSV / PDF (exports-ops.js), à partir d'une lecture ponctuelle.
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, Download } from "lucide-react";
import { classeChamp, telechargerCsv, BoutonPdf } from "../caisse/ui";
import { Champ } from "../hse/habillageHse";
import { CarteOps as Carte } from "./ui-ops";
import { nouveauDocument } from "../caisse/pdf";
import { indicateursOps, ETATS_CAMION } from "../../functions/shared/operations/index.js";
import { lirePeriodeOps } from "./operations-service";
import { aujourdhuiLocal } from "./ui-ops";
import { SUJETS_EXPORT, tableExport, lignesCsv, resumeExport } from "./exports-ops";

const decaler = (iso, jours) => new Date(Date.parse(`${iso}T00:00:00Z`) + jours * 86400000).toISOString().slice(0, 10);
const PERIODES = {
  jour: ["Aujourd'hui", (a) => [a, a]],
  semaine: ["7 derniers jours", (a) => [decaler(a, -6), a]],
  mois: ["Mois en cours", (a) => [`${a.slice(0, 8)}01`, a]],
  libre: ["Dates libres", null],
};

export function TableauBord({ u, contextes, actives, onToast }) {
  const auj = aujourdhuiLocal();
  const [periode, setPeriode] = useState("semaine");
  const [du, setDu] = useState(decaler(auj, -6));
  const [au, setAu] = useState(auj);
  const [contexte, setContexte] = useState("");
  const [donnees, setDonnees] = useState(null);
  const [charge, setCharge] = useState(false);
  const [sujet, setSujet] = useState("convois");

  const choisirPeriode = (p) => {
    setPeriode(p);
    if (PERIODES[p][1]) { const [a, b] = PERIODES[p][1](auj); setDu(a); setAu(b); }
  };
  const charger = async () => {
    if (!du || !au || du > au) { onToast("❌ Période invalide : la date de début doit précéder la date de fin.", "err"); return; }
    setCharge(true);
    try { setDonnees(await lirePeriodeOps({ du, au })); } finally { setCharge(false); }
  };
  useEffect(() => { charger(); }, [du, au]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtre = { du, au, contexte };
  const D = donnees ? { ...donnees, affectations: actives } : null;
  const k = D ? indicateursOps({ ...D, du, au, contexte }) : null;
  const table = D ? tableExport(sujet, D, filtre) : null;
  const nomFichier = (ext) => `operations-${sujet}-${du}_${au}${contexte ? `-${contexte}` : ""}.${ext}`;
  const exporterPdf = async () => {
    const { tableau, enregistrer } = await nouveauDocument(`Opérations — ${table.titre}`, resumeExport(filtre, table.lignes.length), u.nom, true, "OPÉRATIONS");
    tableau({ head: [table.entete], body: table.lignes.length ? table.lignes : [[{ content: "Aucune ligne sur cette période.", colSpan: table.entete.length }]], styles: { fontSize: 7, cellPadding: 1.2 } });
    enregistrer(nomFichier("pdf"));
  };

  return (
    <div className="space-y-4">
      <Carte titre="Période et site">
        <div className="flex flex-wrap gap-1.5 mb-2">
          {Object.entries(PERIODES).map(([p, [l]]) => (
            <button key={p} onClick={() => choisirPeriode(p)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${periode === p ? "bg-ls-blue-700 text-white" : "bg-slate-100 text-slate-700"}`}>{l}</button>
          ))}
        </div>
        {periode === "libre" && (
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Du"><input type="date" value={du} max={au} onChange={(e) => setDu(e.target.value)} className={classeChamp} /></Champ>
            <Champ label="Au"><input type="date" value={au} min={du} onChange={(e) => setAu(e.target.value)} className={classeChamp} /></Champ>
          </div>
        )}
        <div className="flex gap-2 items-end">
          <Champ label="Site" className="flex-1">
            <Select value={contexte} onChange={(e) => setContexte(e.target.value)} className={classeChamp}>
              <option value="">Tous les sites</option>
              {contextes.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Champ>
          <button onClick={charger} disabled={charge} title="Actualiser" className="mb-1 p-2.5 rounded-lg bg-slate-100 text-slate-700 disabled:opacity-40"><RefreshCw className={`w-4 h-4 ${charge ? "animate-spin" : ""}`} /></button>
        </div>
      </Carte>

      {!k ? <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-ls-blue-700 animate-spin" /></div> : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Tuile n={k.convois.total} l="Convois" d={`${k.convois.arrive} arrivé(s) · ${k.convois.en_route} en route`} />
            <Tuile n={k.camionsActifs} l="Camions actifs" d={`${k.production.voyages} voyage(s)`} />
            <Tuile n={k.production.distance.toLocaleString("fr-FR")} l="km parcourus" d={`${String(k.production.tonnage).replace(".", ",")} t · ${k.production.bl} BL`} />
            <Tuile n={k.sejours.orange + k.sejours.rouge} l="Séjours ≥ 21 j" d={`dont ${k.sejours.rouge} ≥ 31 j`} rouge={k.sejours.rouge > 0} orange={k.sejours.orange > 0} />
            <Tuile n={k.affectationsRefusees} l="Affectations refusées" rouge={k.affectationsRefusees > 0} />
            <Tuile n={k.camions9j} l="Alertes camion 9 j" orange={k.camions9j > 0} />
            <Tuile n={k.pannes48} l="Pannes > 48 h actives" rouge={k.pannes48 > 0} />
            <Tuile n={k.lectures.a_lire + k.lectures.a_relire} l="Rapports à lire" d={`${k.lectures.lu} lu(s) · ${k.lectures.nonSoumis} non soumis`} orange={k.lectures.a_lire + k.lectures.a_relire > 0} />
            <Tuile n={k.convois.aCompleter} l="Convois à compléter" orange={k.convois.aCompleter > 0} />
          </div>
          <Carte titre="Détail">
            <Ligne l="Convois prévus / annulés" v={`${k.convois.prevu} / ${k.convois.annule}`} />
            <Ligne l="Pré-enregistrements" v={`${k.preenregistrements.prevu} prévu(s) · ${k.preenregistrements.parti} parti(s) · ${k.preenregistrements.arrive} arrivé(s) · ${k.preenregistrements.annule} annulé(s)`} />
            <Ligne l="Hors site (actuellement)" v={`${k.horsSite.personnes} en mission · ${k.horsSite.transit} en transit · ${k.horsSite.vehicules} véhicule(s)`} />
            <Ligne l="Convois Hors site" v={k.horsSite.convois} />
            <Ligne l="Équipes déclarées" v={`Maintenance ${k.couverture.maintenance} · HSE ${k.couverture.hse}`} />
            <Ligne l="Heures par état des camions" v={Object.keys(k.heuresEtats).length ? Object.entries(k.heuresEtats).map(([e, h]) => `${ETATS_CAMION[e] || e} ${String(h).replace(".", ",")} h`).join(" · ") : "—"} />
          </Carte>
          <Carte titre="Exports">
            <Champ label="Données à exporter">
              <Select value={sujet} onChange={(e) => setSujet(e.target.value)} className={classeChamp}>
                {Object.entries(SUJETS_EXPORT).map(([s, l]) => <option key={s} value={s}>{l}</option>)}
              </Select>
            </Champ>
            <p className="text-xs text-slate-600 mb-2">{resumeExport(filtre, table.lignes.length)}</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => telechargerCsv(nomFichier("csv"), lignesCsv(table, filtre))}
                className="px-3 py-2 rounded-lg bg-ls-blue-700 text-white text-xs font-bold flex items-center gap-1.5"><Download className="w-4 h-4" /> Télécharger en CSV (Excel)</button>
              <BoutonPdf onExporter={exporterPdf} onToast={onToast} />
            </div>
          </Carte>
        </>
      )}
    </div>
  );
}

const Tuile = ({ n, l, d, rouge, orange }) => (
  <div className={`rounded-xl p-3 ${rouge ? "bg-red-600 text-white" : orange ? "bg-ls-orange-500 text-white" : "bg-white border-2 border-slate-200 text-slate-900"}`}>
    <div className="text-2xl font-black leading-tight">{n}</div>
    <div className="text-[11px] font-bold leading-tight">{l}</div>
    {d && <div className={`text-[10px] leading-tight mt-0.5 ${rouge || orange ? "opacity-90" : "text-slate-500"}`}>{d}</div>}
  </div>
);
const Ligne = ({ l, v }) => (
  <div className="flex justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 text-sm"><span className="text-slate-600">{l}</span><b className="text-slate-900 text-right">{v}</b></div>
);
