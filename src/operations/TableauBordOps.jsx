// Tableau de bord et exports du module Opérations (lot O4, §13) : indicateurs d'une période et d'un site
// (indicateursOps, functions/shared/operations) et exports CSV / PDF (exports-ops.js), à partir d'une lecture ponctuelle.
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, Download, Route, Truck, Gauge, Hourglass, UserX, AlertTriangle, Wrench, FileText, ClipboardList, Filter, CalendarDays, ListChecks } from "lucide-react";
import { classeChamp, telechargerCsv, BoutonPdf } from "../caisse/ui";
import { Champ, ChoixBoutons, Tuile as TuileHse, Bloc } from "../hse/habillageHse";
import { CarteOps as Carte } from "./ui-ops";
import { nouveauDocument } from "../caisse/pdf";
import { indicateursOps, ETATS_CAMION } from "../../functions/shared/operations/index.js";
import { lirePeriodeOps } from "./operations-service";
import { aujourdhuiLocal } from "./ui-ops";
import { SUJETS_EXPORT, tableExport, lignesCsv, resumeExport } from "./exports-ops";
import { ChargementZone } from "../habillage";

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
      <Bloc Icone={Filter} titre="Période et site" teinte="ardoise">
        <ChoixBoutons options={Object.entries(PERIODES).map(([p, [l]]) => [p, l, CalendarDays])} value={periode} onChange={choisirPeriode} colonnes={2} />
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
          <button onClick={charger} disabled={charge} title="Actualiser" aria-label="Actualiser" className="mb-0.5 p-3 rounded-xl bg-white border border-slate-200 shadow-sm text-ls-blue-700 disabled:opacity-40"><RefreshCw className={`w-4 h-4 ${charge ? "animate-spin" : ""}`} /></button>
        </div>
      </Bloc>

      {!k ? <ChargementZone /> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <TuileHse valeur={k.convois.total} libelle="Convois" sous={`${k.convois.arrive} arrivé(s) · ${k.convois.en_route} en route`} Icone={Route} teinte="bleu" />
            <TuileHse valeur={k.camionsActifs} libelle="Camions actifs" sous={`${k.production.voyages} voyage(s)`} Icone={Truck} teinte="bleu" />
            <TuileHse valeur={k.production.distance.toLocaleString("fr-FR")} libelle="km parcourus" sous={`${String(k.production.tonnage).replace(".", ",")} t · ${k.production.bl} BL`} Icone={Gauge} teinte="vert" />
            <TuileHse valeur={k.sejours.orange + k.sejours.rouge} libelle="Séjours ≥ 21 j" sous={`dont ${k.sejours.rouge} ≥ 31 j`} Icone={Hourglass} teinte="ambre" alerte={k.sejours.rouge > 0} />
            <TuileHse valeur={k.affectationsRefusees} libelle="Affectations refusées" Icone={UserX} teinte="rose" alerte={k.affectationsRefusees > 0} />
            <TuileHse valeur={k.camions9j} libelle="Alertes camion 9 j" Icone={AlertTriangle} teinte="orange" alerte={k.camions9j > 0} />
            <TuileHse valeur={k.pannes48} libelle="Pannes > 48 h actives" Icone={Wrench} teinte="orange" alerte={k.pannes48 > 0} />
            <TuileHse valeur={k.lectures.a_lire + k.lectures.a_relire} libelle="Rapports à lire" sous={`${k.lectures.lu} lu(s) · ${k.lectures.nonSoumis} non soumis`} Icone={FileText} teinte="violet" alerte={k.lectures.a_lire + k.lectures.a_relire > 0} />
            <TuileHse valeur={k.convois.aCompleter} libelle="Convois à compléter" Icone={ClipboardList} teinte="indigo" alerte={k.convois.aCompleter > 0} />
          </div>
          <Carte titre="Détail" Icone={ListChecks} teinte="violet">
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
                className="px-3 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"><Download className="w-4 h-4" /> Télécharger en CSV (Excel)</button>
              <BoutonPdf onExporter={exporterPdf} onToast={onToast} />
            </div>
          </Carte>
        </>
      )}
    </div>
  );
}

const Ligne = ({ l, v }) => (
  <div className="flex justify-between gap-3 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-sm"><span className="text-slate-600">{l}</span><b className="text-slate-900 text-right">{v}</b></div>
);
