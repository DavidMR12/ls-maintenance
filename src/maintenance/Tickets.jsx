// =============================================================
// Lot P3 — tickets (spécification « Identification des pièces et rattachement aux tickets » du 19/10/2026, §8, §12) :
// sélecteur « Ticket lié » (résumé, recherche, deux derniers mois par défaut, anciens par recherche ou dates), fiche
// ticket (événement, suivi, immobilisation, interventions, pièces demandées / commandées / reçues / posées, coûts sans
// double comptage, demandes liées et leurs corrections de lien), liste des tickets (tuile de l'accueil Maintenance).
// Logique : functions/shared/maintenance/tickets.js.
// =============================================================
import React, { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Search, X, Download } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { classeChamp } from "../caisse/ui";
import { formatF } from "../../functions/shared/caisse/outils.js";
import {
  TYPES_TICKET, rechercherTickets, resumeTicket, piecesEtCoutsTicket, dureeTicketHeures, interventionsTicket, demandesDuTicket, numeroTicket, msDe,
  FENETRE_TICKETS_JOURS,
} from "../../functions/shared/maintenance/tickets.js";
import { chronologie, ETAPES_CYCLE } from "../../functions/shared/maintenance/cycle.js";
import { STATUTS as STATUTS_PDR } from "../../functions/shared/maintenance/pieces.js";
import { exporterFiche } from "../FicheActivite";
import { useDemandesPieces } from "./DemandesPieces";

const LIBELLES_SAISIE = { piece_changee: "Pièce changée", reparation: "Réparation", attente_piece: "Attente de pièces", vidange: "Vidange", rebut: "Mise au rebut", piece_recue: "Pièce reçue", panne: "Panne", accident: "Accident", incident_pneu: "Incident pneu" };
const dh = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
export const PastilleTicket = ({ statut }) => (
  <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap text-white" style={{ background: statut?.couleur || "#999" }}>{statut?.nom}</span>
);
function Panneau({ titre, onClose, actions, children }) {
  return createPortal(
    <div className="fixed inset-0 z-[56] bg-slate-900/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3 flex items-start gap-2">
          <h3 className="flex-1 font-black text-ls-blue-700 text-lg leading-tight">{titre}</h3>{actions}
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Filtres communs : recherche, type, site, période (deux derniers mois par défaut, ou dates) */
function FiltresTickets({ f, setF, sites }) {
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
        <input autoFocus value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="N° (complet ou partiel), immatriculation, description…" className={`${classeChamp} pl-9`} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className={classeChamp} recherche={false}><option value="">Tous les types</option>{Object.entries(TYPES_TICKET).map(([k, x]) => <option key={k} value={k}>{x.nom}</option>)}</Select>
        <Select value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} className={classeChamp}><option value="">Tous les sites</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <input type="date" value={f.du} onChange={(e) => setF({ ...f, du: e.target.value })} className={classeChamp} title="Du" />
        <input type="date" value={f.au} onChange={(e) => setF({ ...f, au: e.target.value })} className={classeChamp} title="Au" />
      </div>
      {!f.q && !f.du && !f.au && <p className="text-[11px] text-slate-500">Tickets des {Math.round(FENETRE_TICKETS_JOURS / 30)} derniers mois. Un ticket plus ancien se retrouve par son numéro, une recherche ou les dates.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- Sélecteur « Ticket lié »
export function SelecteurTicket({ entries = [], sites = [], immat = "", onChoisir, onClose }) {
  const [f, setF] = useState({ q: "", type: "", site: "", du: "", au: "" });
  const [tous, setTous] = useState(!immat);
  const res = rechercherTickets(entries, { ...f, immat: tous ? "" : immat }).slice(0, 80);
  return (
    <Panneau titre="Ticket lié" onClose={onClose}>
      <FiltresTickets f={f} setF={setF} sites={sites} />
      {immat && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!tous} onChange={(e) => setTous(!e.target.checked)} /> Seulement le matériel {immat}</label>}
      <div className="divide-y divide-slate-100">
        {res.map((e) => { const r = resumeTicket(e); return (
          <button key={e.id} onClick={() => onChoisir(e)} className="w-full text-left py-2 hover:bg-ls-blue-50 flex items-start gap-2">
            <div className="flex-1 min-w-0 text-sm"><b className="font-mono">{r.numero}</b> — {r.site} | {r.typeNom}{r.description ? ` : ${r.description}` : ""} | <b>{r.immat}</b> | {dh(r.at)}</div>
            <PastilleTicket statut={r.statut} />
          </button>
        ); })}
        {!res.length && <p className="text-sm text-slate-500 py-3">Aucun ticket ne correspond.</p>}
      </div>
    </Panneau>
  );
}

// ---------------------------------------------------------------- Fiche ticket (§12)
export function FicheTicket({ ticket, entries = [], demandes = [], session, onClose, onOuvrirDemande }) {
  const r = resumeTicket(ticket);
  const c = piecesEtCoutsTicket(ticket, demandes, entries);
  const liees = demandesDuTicket(ticket, demandes);
  const inter = interventionsTicket(ticket, entries);
  const chrono = chronologie(ticket);
  const duree = dureeTicketHeures(ticket);
  const sections = [
    { titre: "Événement", lignes: [["N° de ticket", r.numero], ["N° d'OT", ticket.ot_numero], ["Type", r.typeNom], ["Site", r.site], ["Matériel", r.immat], ["Date et heure", dh(r.at)],
      ["Déclaré par", ticket.declarant?.nom || String(ticket.maintenancier || "").split(" (")[0]], ["Module d'origine", ticket.origine || "Maintenance"], ["Description", ticket.description],
      ["État", r.statut.nom], ["Immobilisation", duree != null ? `${Math.floor(duree / 24)} j ${duree % 24} h${ticket.statut === "termine" ? "" : " (en cours)"}` : ""]] },
    { titre: "Suivi du ticket", tableau: { head: ["Date", "Étape", "Par", "Note"], body: chrono.map((x) => [dh(x.at), ETAPES_CYCLE[x.etape] || x.etape, x.par?.nom, x.note]) } },
    { titre: "Pièces (demandées, commandées, reçues, posées) et coûts", tableau: { head: ["Source", "Pièce", "Demandée", "Commandée", "Reçue", "Posée", "Prix unitaire", "Coût"],
      body: c.lignes.map((l) => [l.source === "stock" ? "Stock" : l.demande, `${l.designation}${l.code ? ` (${l.code})` : ""}`, l.source === "stock" ? "" : l.qte, l.commandee || "", l.recue || "", l.montee || "", formatF(l.pu), formatF(l.cout)]) } },
    { titre: "Coûts", lignes: [["Achats payés", formatF(c.achats)], ["Sorties du stock", formatF(c.sorties)], ["Total imputé au ticket", formatF(c.total)], ["Engagé (demandes en cours)", formatF(c.engage)]] },
    { titre: "Demandes d'achat liées", tableau: { head: ["Demande", "État", "Corrections du lien"], body: liees.map((d) => [d.id, STATUTS_PDR[d.statut]?.nom || d.statut, (d.liaisons || []).map((x) => `${dh(x.at)} ${x.par?.nom} : ${x.avant} → ${x.apres}${x.motif ? ` (${x.motif})` : ""}`).join(" ; ")]) } },
    { titre: "Interventions rattachées", tableau: { head: ["Date", "Saisie", "Par", "Détail"], body: inter.map((e) => [dh(msDe(e.ts)), LIBELLES_SAISIE[e.type] || e.type, String(e.maintenancier || "").split(" (")[0], e.piece || e.description || ""]) } },
  ];
  return (
    <Panneau titre={`${r.numero} — ${r.immat}`} onClose={onClose}
      actions={<button onClick={() => exporterFiche({ titre: `Ticket ${r.numero}`, sousTitre: r.texte, rubrique: "TICKET", sections, nomFichier: r.numero, auteur: session?.nom })} className="px-3 py-2 rounded-lg bg-ls-blue-700 text-white text-xs font-bold flex items-center gap-1"><Download className="w-4 h-4" /> PDF</button>}>
      <div className="flex items-center gap-2 flex-wrap"><PastilleTicket statut={r.statut} /><span className="text-xs text-slate-600">{r.texte}</span></div>
      <div className="grid grid-cols-3 gap-2">
        {[["Achats payés", c.achats], ["Sorties du stock", c.sorties], ["Total", c.total]].map(([l, v]) => <div key={l} className="rounded-xl bg-slate-50 border border-slate-200 p-2"><div className="text-[11px] text-slate-500">{l}</div><div className="font-black">{formatF(v)}</div></div>)}
      </div>
      {sections.map((s) => s.lignes ? (
        <section key={s.titre}><h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{s.titre}</h4>
          <dl className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">{s.lignes.filter(([, v]) => v).map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-2 px-3 py-1.5"><dt className="text-slate-500">{k}</dt><dd className="font-medium break-words">{v}</dd></div>)}</dl>
        </section>
      ) : (
        <section key={s.titre}><h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{s.titre}</h4>
          {s.tableau.body.length ? <div className="rounded-xl border border-slate-200 overflow-x-auto"><table className="w-full text-[12px]"><thead><tr className="bg-slate-100 text-left">{s.tableau.head.map((h) => <th key={h} className="px-2 py-1.5 text-[10px] uppercase text-slate-600 whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>{s.tableau.body.map((row, i) => <tr key={i} className={i % 2 ? "bg-slate-50/70" : ""}>{row.map((x, j) => <td key={j} className="px-2 py-1.5 border-t border-slate-100 align-top">{j === 0 && s.titre.startsWith("Demandes") && onOuvrirDemande ? <button onClick={() => onOuvrirDemande(x)} className="font-mono text-ls-blue-700 underline">{x}</button> : x === "" || x == null ? "—" : x}</td>)}</tr>)}</tbody></table></div>
            : <p className="text-xs text-slate-500">—</p>}
        </section>
      ))}
    </Panneau>
  );
}

// ---------------------------------------------------------------- Liste des tickets (tuile de l'accueil)
export function ListeTickets({ session, entries = [], sites = [], onBack }) {
  const demandes = useDemandesPieces() || [];
  const [f, setF] = useState({ q: "", type: "", site: "", du: "", au: "" });
  const [ouvert, setOuvert] = useState(null);
  const res = rechercherTickets(entries, f);
  const ticket = ouvert && entries.find((e) => e.id === ouvert);
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <button onClick={onBack} className="text-sm font-bold text-ls-blue-700 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Accueil</button>
      <h2 className="text-xl font-black text-ls-blue-700">Tickets</h2>
      <p className="text-xs text-slate-500">Une panne, un incident pneu ou un accident = un ticket unique (PAN, INC, ACC-AAAA-MM-NNNN), quel que soit le module où il a été déclaré. Les anciens tickets gardent leur n° d'OT.</p>
      <FiltresTickets f={f} setF={setF} sites={sites} />
      <Tableau lignes={res.slice(0, 300)} cle={(e) => e.id} largeurMin={680} onLigne={(e) => setOuvert(e.id)} vide="Aucun ticket."
        colonnes={[
          { titre: "N°", rendu: (e) => <b className="font-mono text-xs whitespace-nowrap">{numeroTicket(e)}</b> },
          { titre: "Date", rendu: (e) => <span className="text-xs whitespace-nowrap">{dh(resumeTicket(e).at)}</span> },
          { titre: "Site", rendu: (e) => e.site || "—" },
          { titre: "Type", rendu: (e) => TYPES_TICKET[e.type]?.nom },
          { titre: "Matériel", rendu: (e) => <span className="font-mono text-xs">{e.camion}</span> },
          { titre: "Description", rendu: (e) => <span className="text-xs">{String(e.description || "").slice(0, 60)}</span> },
          { titre: "État", rendu: (e) => <PastilleTicket statut={resumeTicket(e).statut} /> },
          { titre: "Coût", classe: "text-right", rendu: (e) => formatF(piecesEtCoutsTicket(e, demandes, entries).total) },
        ]} />
      {ticket && <FicheTicket ticket={ticket} entries={entries} demandes={demandes} session={session} onClose={() => setOuvert(null)} />}
    </div>
  );
}
