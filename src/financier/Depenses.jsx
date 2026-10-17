// =============================================================
// Tableau de bord des dépenses (demande du SAF du 16/10/2026) : général dans le module Financier (tous les services,
// comptabilité et Direction) et propre à la Maintenance (responsable maintenance, comptabilité, Direction).
// Dépenses = demandes de la Caisse (en attente, validées, payées). Logique : functions/shared/financier/depenses.js.
// =============================================================
import React, { useEffect, useState } from "react";
import { Loader2, AlertTriangle, ChevronLeft, Eye } from "lucide-react";
import { Carte, Fenetre, classeChamp, BoutonPdf, EtiquetteEtat, Visionneuse } from "../caisse/ui";
import { nouveauDocument } from "../caisse/pdf";
import { suivreDemandesParPlage } from "../caisse/caisse-service";
import { formatF } from "../../functions/shared/caisse/outils.js";
import {
  PERIODES_DEPENSES, bornesDepenses, msPeriode, tableauDepenses, detailMaintenance, libelleDepense, dateDepense, fusionnerSeuils,
} from "../../functions/shared/financier/depenses.js";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";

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
          <button key={k} onClick={() => p.setType(k)} className={`py-1.5 rounded-lg text-xs font-bold ${p.type === k ? "bg-ls-blue-700 text-white" : "bg-slate-100 text-slate-700"}`}>{x.nom}</button>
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
        <button key={d.id} onClick={() => setFiche(d)} className="w-full text-left py-2 border-b border-slate-100 last:border-0 text-sm">
          <div className="font-bold text-slate-900">{libelleDepense(d)}</div>
          <div className="text-xs text-slate-500 flex items-center gap-2">{d.num} · {jourFr(dateDepense(d))} · {d.objet || d.benef || ""} <EtiquetteEtat d={d} complet={false} /></div>
        </button>
      ))}
      {!demandes.length && <p className="text-sm text-slate-500">Aucune dépense.</p>}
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
      <div className="text-sm divide-y divide-slate-100 mb-3">
        {[["Libellé", libelleDepense(d)], ["Date", jourFr(dateDepense(d))], ["Objet", d.objet], ["Site", d.site], ["Bénéficiaire", d.benef], ["Fournisseur", d.fournisseur],
          ["Demandeur", d.demandeur?.nom], ["Mode", d.paiement?.mode || d.mode]].filter(([, x]) => x).map(([l, x]) => (
          <div key={l} className="flex justify-between gap-3 py-1"><span className="text-slate-500">{l}</span><b className="text-right">{x}</b></div>
        ))}
      </div>
      {d.lignes?.length > 0 && (
        <div className="mb-3"><div className="text-xs font-bold text-slate-500 uppercase mb-1">Lignes</div>
          {d.lignes.map((l, i) => <div key={i} className="text-xs flex justify-between gap-2 py-0.5"><span>{l.lib}{l.engin ? ` · ${l.engin}` : ""}</span><b>{formatF(l.mt)}</b></div>)}</div>
      )}
      <div className="text-xs font-bold text-slate-500 uppercase mb-1">Proformas et justificatifs</div>
      {pieces.map((p, i) => (
        <button key={i} onClick={() => (p.pdf ? window.open(p.url, "_blank", "noopener") : setZoom(p.url))} className="text-sm text-ls-blue-700 font-bold flex items-center gap-1"><Eye className="w-4 h-4" /> {p.label}</button>
      ))}
      {!pieces.length && <p className="text-xs text-slate-500">Aucun justificatif joint pour l'instant.</p>}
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
      <h2 className="text-lg font-black text-ls-blue-700">Dépenses par service</h2>
      <ChoixPeriode p={p} />
      <button onClick={() => setListe({ titre: "Toutes les dépenses de LS", demandes: t.services.flatMap((s) => s.demandes) })} className="w-full rounded-xl p-3 bg-ls-blue-700 text-white text-left">
        <div className="text-[11px] font-bold uppercase opacity-80">Total général LS — {t.nb} dépense(s)</div>
        <div className="text-2xl font-black">{formatF(t.total)}</div>
      </button>
      <div className="grid grid-cols-2 gap-2">
        {t.services.map((s) => (
          <button key={s.service} onClick={() => setListe({ titre: `${s.service} — ${formatF(s.total)}`, demandes: s.demandes })}
            className={`rounded-xl p-3 text-left ${s.alerte ? "bg-red-600 text-white" : "bg-white border-2 border-slate-200 text-slate-900"}`}>
            <div className="text-[11px] font-bold uppercase opacity-90">{s.service}</div>
            <div className="text-lg font-black whitespace-nowrap">{formatF(s.total)}</div>
            <div className="text-[11px] opacity-80">{String(s.part).replace(".", ",")} % · {s.nb} dépense(s)</div>
            {s.alerte && <div className="text-[11px] font-black mt-0.5 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> {PERIODES_DEPENSES[p.type].alerte}</div>}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500">Seuil par service : {formatF(seuil)} ({PERIODES_DEPENSES[p.type].nom.toLowerCase()}). Dépenses en attente, validées ou payées ; les demandes refusées ou annulées ne comptent pas.</p>
      <div className="flex justify-end"><BoutonPdf onExporter={exporter} onToast={onToast} /></div>
      {liste && <ListeDepenses {...liste} onClose={() => setListe(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Tableau de la Maintenance (module Maintenance)
/** Responsable maintenance (rôle TECH), comptabilité (CAISSE, RAF), Direction, support */
export const voitDepensesMaintenance = (s) => !!s && (s.support === true || ["DG", "RAF", "CAISSE", "TECH"].includes(s.roleCaisse));

export function DepensesMaintenance({ onBack }) {
  const p = usePeriode();
  const seuils = useSeuils();
  const [liste, setListe] = useState(null);
  const seuil = seuils[p.type];
  if (p.demandes === null) return <div className="p-4 space-y-3"><ChoixPeriode p={p} /><div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-ls-blue-700 animate-spin" /></div></div>;
  const s = tableauDepenses(p.demandes, { du: p.du, au: p.au, seuil }).services.find((x) => x.service === "Maintenance");
  const { parEngin, parNature } = detailMaintenance(s.demandes);
  const Ligne = ({ x }) => (
    <button onClick={() => setListe({ titre: `${x.cle} — ${formatF(x.total)}`, demandes: x.demandes })} className="w-full text-left py-1.5 border-b border-slate-100 last:border-0 flex justify-between gap-2 text-sm">
      <span className="truncate">{x.cle} <span className="text-xs text-slate-500">({x.demandes.length})</span></span><b className="whitespace-nowrap">{formatF(x.total)}</b>
    </button>
  );
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <button onClick={onBack} className="text-sm font-bold text-ls-blue-700 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Synthèse</button>
      <h2 className="text-xl font-black text-ls-blue-700">Dépenses de maintenance</h2>
      <ChoixPeriode p={p} />
      <button onClick={() => setListe({ titre: `Maintenance — ${formatF(s.total)}`, demandes: s.demandes })} className={`w-full rounded-xl p-3 text-left ${s.alerte ? "bg-red-600 text-white" : "bg-ls-blue-700 text-white"}`}>
        <div className="text-[11px] font-bold uppercase opacity-80">Total maintenance — {s.nb} dépense(s)</div>
        <div className="text-2xl font-black">{formatF(s.total)}</div>
        <div className="text-[11px] opacity-90">Seuil {formatF(seuil)}{s.alerte ? ` · ${PERIODES_DEPENSES[p.type].alerte}` : ""}</div>
      </button>
      <Carte titre="Par camion / engin">{parEngin.length ? parEngin.map((x) => <Ligne key={x.cle} x={x} />) : <p className="text-sm text-slate-500">Aucune dépense.</p>}</Carte>
      <Carte titre="Par nature de dépense">{parNature.length ? parNature.map((x) => <Ligne key={x.cle} x={x} />) : <p className="text-sm text-slate-500">Aucune dépense.</p>}</Carte>
      {liste && <ListeDepenses {...liste} onClose={() => setListe(null)} />}
    </div>
  );
}
