// =============================================================
// Tableau de bord des dépenses (demande du SAF du 16/10/2026) : général dans le module Financier (tous les services,
// comptabilité et Direction) et propre à la Maintenance (responsable maintenance, comptabilité, Direction).
// Dépenses = demandes de la Caisse (en attente, validées, payées). Logique : functions/shared/financier/depenses.js.
// =============================================================
import React, { useEffect, useState } from "react";
import { Loader2, AlertTriangle, ChevronLeft, Eye, PieChart, Wrench, Truck, Tags, FileText, Inbox } from "lucide-react";
import { EnTetePage, Bandeau, ValeurAjustee } from "../habillage";
import { Carte, Fenetre, classeChamp, BoutonPdf, EtiquetteEtat, Visionneuse } from "../caisse/ui";
import { nouveauDocument } from "../caisse/pdf";
import { suivreDemandesParPlage } from "../caisse/caisse-service";
import { formatF } from "../../functions/shared/caisse/outils.js";
import {
  PERIODES_DEPENSES, bornesDepenses, msPeriode, tableauDepenses, detailMaintenance, libelleDepense, dateDepense, fusionnerSeuils,
} from "../../functions/shared/financier/depenses.js";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";

// Couleurs des services dans la barre de répartition (habillage du 09/11/2026)
const COULEURS_SERVICES = ["bg-ls-orange-400", "bg-emerald-400", "bg-sky-300", "bg-amber-300", "bg-rose-300", "bg-indigo-300"];
const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const jourFr = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

/** Seuils (lisibles par tout compte : fin_config/seuils) */
export function useSeuils() {
  const [s, setS] = useState(fusionnerSeuils(null));
  useEffect(() => onSnapshot(doc(db, "fin_config", "seuils"), (x) => setS(fusionnerSeuils(x.exists() ? x.data() : null)), () => {}), []);
  return s;
}
/** Période choisie (jour, semaine, mois) et demandes de cette période */
function usePeriode() {
  const [type, setType] = useState("jour");
  const [ref, setRef] = useState(aujourdhui());
  const { du, au } = bornesDepenses(type, ref);
  const [demandes, setDemandes] = useState(null);
  useEffect(() => { setDemandes(null); const { de, a } = msPeriode({ du, au }); return suivreDemandesParPlage({ de, a }, "createdAt", null, setDemandes); }, [du, au]);
  return { type, setType, ref, setRef, du, au, demandes };
}
function ChoixPeriode({ p }) {
  return (
    <Carte titre="Période">
      <div className="grid grid-cols-3 gap-1.5 mb-2">
        {Object.entries(PERIODES_DEPENSES).map(([k, x]) => (
          <button key={k} onClick={() => p.setType(k)} className={`py-2 rounded-full text-xs font-bold border-2 ${p.type === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white shadow-sm" : "bg-white border-slate-200 text-slate-700"}`}>{x.nom}</button>
        ))}
      </div>
      {p.type === "mois"
        ? <input type="month" value={p.ref.slice(0, 7)} onChange={(e) => e.target.value && p.setRef(`${e.target.value}-01`)} className={classeChamp} aria-label="Mois" />
        : <input type="date" value={p.ref} onChange={(e) => e.target.value && p.setRef(e.target.value)} className={classeChamp} aria-label="Date" />}
      <p className="text-xs text-slate-500 mt-1">{p.du === p.au ? `Le ${jourFr(p.du)}` : `Du ${jourFr(p.du)} au ${jourFr(p.au)}`}{p.type === "semaine" ? " (lundi → dimanche)" : ""}</p>
    </Carte>
  );
}

/** Liste des dépenses (libellé « Service – Nature – Montant ») puis fiche de la demande avec ses justificatifs */
function ListeDepenses({ titre, demandes, onClose }) {
  const [fiche, setFiche] = useState(null);
  return (
    <Fenetre titre={titre} onClose={onClose}>
      {demandes.map((d) => (
        <button key={d.id} onClick={() => setFiche(d)} className="w-full text-left py-2 px-2.5 my-1 rounded-xl border border-slate-200 border-l-4 border-l-ls-blue-500 bg-white text-sm hover:bg-slate-50">
          <div className="font-bold text-slate-900">{libelleDepense(d)}</div>
          <div className="text-xs text-slate-500 flex items-center gap-2">{d.num} · {jourFr(dateDepense(d))} · {d.objet || d.benef || ""} <EtiquetteEtat d={d} complet={false} /></div>
        </button>
      ))}
      {!demandes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune dépense.</p>}
      {fiche && <FicheDepense d={fiche} onClose={() => setFiche(null)} />}
    </Fenetre>
  );
}
function FicheDepense({ d, onClose }) {
  const [zoom, setZoom] = useState(null);
  const pieces = [
    ...(d.proformas || []).map((p) => ({ ...p, label: `Proforma${p.retenue ? " retenue" : ""} — ${p.fournisseur || p.nom || ""}` })),
    ...(d.photos || []).map((p) => ({ ...p, label: "Photo" })),
    ...(d.paiement?.photo ? [{ ...d.paiement.photo, label: "Reçu de paiement" }] : []),
    ...(d.recuPaiement?.photo ? [{ ...d.recuPaiement.photo, label: "Reçu de paiement" }] : []),
    ...(d.justificatif?.photo ? [{ ...d.justificatif.photo, label: "Pièce justificative" }] : []),
    ...(d.justificatif?.photoArticles ? [{ ...d.justificatif.photoArticles, label: "Articles achetés" }] : []),
    ...(d.recu?.photo ? [{ ...d.recu.photo, label: "Reçu" }] : []),
    ...(d.origine?.photo ? [{ url: d.origine.photo, label: "Photo de la saisie Maintenance" }] : []),
  ].filter((p) => p.url);
  return (
    <Fenetre titre={`Demande ${d.num || ""}`} onClose={onClose}>
      <div className="mb-2"><EtiquetteEtat d={d} /></div>
      <div className="text-sm divide-y divide-slate-100 mb-3 rounded-2xl border border-slate-200 px-3 bg-white">
        {[["Libellé", libelleDepense(d)], ["Date", jourFr(dateDepense(d))], ["Objet", d.objet], ["Site", d.site], ["Bénéficiaire", d.benef], ["Fournisseur", d.fournisseur],
          ["Demandeur", d.demandeur?.nom], ["Mode", d.paiement?.mode || d.mode]].filter(([, x]) => x).map(([l, x]) => (
          <div key={l} className="flex justify-between gap-3 py-1"><span className="text-slate-500">{l}</span><b className="text-right">{x}</b></div>
        ))}
      </div>
      {d.lignes?.length > 0 && (
        <div className="mb-3 rounded-2xl bg-slate-50 border border-slate-200 p-2.5"><div className="text-xs font-black text-ls-blue-700 mb-1">Lignes</div>
          {d.lignes.map((l, i) => <div key={i} className="text-xs flex justify-between gap-2 py-0.5"><span>{l.lib}{l.engin ? ` · ${l.engin}` : ""}</span><b>{formatF(l.mt)}</b></div>)}</div>
      )}
      <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700 mb-1.5"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Proformas et justificatifs</div>
      {pieces.map((p, i) => (
        <button key={i} onClick={() => (p.pdf ? window.open(p.url, "_blank", "noopener") : setZoom(p.url))} className="mb-1.5 mr-1.5 inline-flex px-3 py-1.5 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-xs text-ls-blue-700 font-bold items-center gap-1"><Eye className="w-4 h-4" /> {p.label}</button>
      ))}
      {!pieces.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun justificatif joint pour l'instant.</p>}
      {zoom && <Visionneuse url={zoom} onClose={() => setZoom(null)} />}
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Tableau général (module Financier)
export function TableauDepenses({ u, cfg, onToast }) {
  const p = usePeriode();
  const seuil = cfg.seuilsDepenses[p.type];
  const [liste, setListe] = useState(null);
  if (p.demandes === null) return <div className="space-y-3"><ChoixPeriode p={p} /><div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-ls-blue-700 animate-spin" /></div></div>;
  const t = tableauDepenses(p.demandes, { du: p.du, au: p.au, seuil });
  const exporter = async () => {
    const { tableau, enregistrer } = await nouveauDocument("Dépenses par service", `${PERIODES_DEPENSES[p.type].nom} · du ${jourFr(p.du)} au ${jourFr(p.au)} · seuil ${formatF(seuil)} par service`, u.nom, false, "FINANCIER");
    tableau({ head: [["Service", "Dépenses", "Part", "Montant", "Alerte"]], body: [
      ...t.services.map((s) => [s.service, String(s.nb), `${String(s.part).replace(".", ",")} %`, formatF(s.total), s.alerte ? PERIODES_DEPENSES[p.type].alerte : ""]),
      [{ content: "Total LS", styles: { fontStyle: "bold" } }, String(t.nb), "100 %", { content: formatF(t.total), styles: { fontStyle: "bold" } }, ""]] });
    tableau({ head: [["Date", "N°", "Libellé", "Objet"]], body: t.services.flatMap((s) => s.demandes).map((d) => [jourFr(dateDepense(d)), d.num || "", libelleDepense(d), d.objet || ""]) });
    enregistrer(`depenses-${p.type}-${p.du}.pdf`);
  };
  return (
    <div className="space-y-3">
      <EnTetePage Icone={PieChart} titre="Dépenses par service" sousTitre="Demandes de la Caisse en attente, validées ou payées" />
      <ChoixPeriode p={p} />
      <button onClick={() => setListe({ titre: "Toutes les dépenses de LS", demandes: t.services.flatMap((s) => s.demandes) })}
        className="w-full rounded-3xl p-4 bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white text-left shadow-lg space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white/75">Total général LS — {t.nb} dépense(s)</div>
            <ValeurAjustee className="text-3xl font-black leading-tight">{formatF(t.total)}</ValeurAjustee>
            <div className="text-xs text-white/80">{p.du === p.au ? `Le ${jourFr(p.du)}` : `Du ${jourFr(p.du)} au ${jourFr(p.au)}`} · seuil {formatF(seuil)} par service</div>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><PieChart className="w-5 h-5" /></span>
        </div>
        {t.total > 0 && (
          <div className="flex h-2.5 rounded-full overflow-hidden bg-white/15">
            {t.services.filter((s) => s.total > 0).map((s, i) => <span key={s.service} title={s.service} className={COULEURS_SERVICES[i % COULEURS_SERVICES.length]} style={{ width: `${(s.total / t.total) * 100}%` }} />)}
          </div>
        )}
      </button>
      <div className="grid grid-cols-2 gap-2">
        {t.services.map((s) => (
          <button key={s.service} onClick={() => setListe({ titre: `${s.service} — ${formatF(s.total)}`, demandes: s.demandes })}
            className={`rounded-2xl p-3 text-left shadow-sm min-w-0 ${s.alerte ? "bg-gradient-to-br from-red-600 to-red-500 text-white" : "bg-white border border-slate-200 text-slate-900 hover:border-ls-blue-300"}`}>
            <div className="text-[11px] font-bold opacity-90 flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full shrink-0 ${COULEURS_SERVICES[t.services.filter((x) => x.total > 0).indexOf(s) % COULEURS_SERVICES.length] || "bg-slate-300"}`} />{s.service}</div>
            <ValeurAjustee className="text-lg font-black">{formatF(s.total)}</ValeurAjustee>
            <div className="text-[11px] opacity-80">{String(s.part).replace(".", ",")} % · {s.nb} dépense(s)</div>
            <div className={`mt-1.5 h-1.5 rounded-full overflow-hidden ${s.alerte ? "bg-white/25" : "bg-slate-100"}`}><div className={`h-full rounded-full ${s.alerte ? "bg-white" : "bg-ls-blue-500"}`} style={{ width: `${Math.min(100, seuil ? (s.total / seuil) * 100 : 0)}%` }} /></div>
            {s.alerte && <div className="text-[11px] font-black mt-0.5 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> {PERIODES_DEPENSES[p.type].alerte}</div>}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500 rounded-2xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2">Seuil par service : {formatF(seuil)} ({PERIODES_DEPENSES[p.type].nom.toLowerCase()}). Dépenses en attente, validées ou payées ; les demandes refusées ou annulées ne comptent pas.</p>
      <div className="flex justify-end"><BoutonPdf onExporter={exporter} onToast={onToast} /></div>
      {liste && <ListeDepenses {...liste} onClose={() => setListe(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Tableau de la Maintenance (module Maintenance)
/** Responsable maintenance (rôle TECH), comptabilité (CAISSE, RAF), Direction, support */
export { voitDepensesMaintenance } from "./accesDepenses.js";

export function DepensesMaintenance({ onBack }) {
  const p = usePeriode();
  const seuils = useSeuils();
  const [liste, setListe] = useState(null);
  const seuil = seuils[p.type];
  if (p.demandes === null) return <div className="p-4 space-y-3"><ChoixPeriode p={p} /><div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-ls-blue-700 animate-spin" /></div></div>;
  const s = tableauDepenses(p.demandes, { du: p.du, au: p.au, seuil }).services.find((x) => x.service === "Maintenance");
  const { parEngin, parNature } = detailMaintenance(s.demandes);
  const Ligne = ({ x }) => (
    <button onClick={() => setListe({ titre: `${x.cle} — ${formatF(x.total)}`, demandes: x.demandes })} className="w-full text-left py-2 border-b border-slate-100 last:border-0 text-sm hover:bg-slate-50 rounded-lg px-1">
      <span className="flex justify-between gap-2"><span className="truncate">{x.cle} <span className="text-[11px] font-bold rounded-full bg-slate-100 text-slate-600 px-1.5">{x.demandes.length}</span></span><b className="whitespace-nowrap">{formatF(x.total)}</b></span>
      <span className="block h-1.5 rounded-full bg-slate-100 overflow-hidden mt-1"><span className="block h-full rounded-full bg-ls-orange-500" style={{ width: `${s.total ? Math.max(3, Math.round((x.total / s.total) * 100)) : 0}%` }} /></span>
    </button>
  );
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <button onClick={onBack} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Synthèse</button>
      <EnTetePage Icone={Wrench} titre="Dépenses de maintenance" sousTitre="Demandes de la Caisse du service Maintenance" />
      <ChoixPeriode p={p} />
      <button onClick={() => setListe({ titre: `Maintenance — ${formatF(s.total)}`, demandes: s.demandes })} className={`w-full rounded-3xl p-4 text-left text-white shadow-lg space-y-2 ${s.alerte ? "bg-gradient-to-br from-red-600 to-red-500" : "bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500"}`}>
        <div className="text-[11px] font-bold text-white/75">Total maintenance — {s.nb} dépense(s)</div>
        <ValeurAjustee className="text-3xl font-black leading-tight">{formatF(s.total)}</ValeurAjustee>
        <div className="h-2 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, seuil ? (s.total / seuil) * 100 : 0)}%` }} /></div>
        <div className="text-[11px] text-white/85 flex items-center gap-1">{s.alerte && <AlertTriangle className="w-3.5 h-3.5" />}Seuil {formatF(seuil)}{s.alerte ? ` · ${PERIODES_DEPENSES[p.type].alerte}` : ""}</div>
      </button>
      <Carte titre="Par camion / engin">{parEngin.length ? parEngin.map((x) => <Ligne key={x.cle} x={x} />) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Truck className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune dépense.</p>}</Carte>
      <Carte titre="Par nature de dépense">{parNature.length ? parNature.map((x) => <Ligne key={x.cle} x={x} />) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Tags className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune dépense.</p>}</Carte>
      {liste && <ListeDepenses {...liste} onClose={() => setListe(null)} />}
    </div>
  );
}
