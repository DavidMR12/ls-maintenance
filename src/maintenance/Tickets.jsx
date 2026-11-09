// =============================================================
// Lot P3 — tickets (spécification « Identification des pièces et rattachement aux tickets » du 19/10/2026, §8, §12) :
// sélecteur « Ticket lié » (résumé, recherche, deux derniers mois par défaut, anciens par recherche ou dates), fiche
// ticket (événement, suivi, immobilisation, interventions, pièces demandées / commandées / reçues / posées, coûts sans
// double comptage, demandes liées et leurs corrections de lien), liste des tickets (tuile de l'accueil Maintenance).
// Logique : functions/shared/maintenance/tickets.js.
// =============================================================
import React, { useState } from "react";
import { ChevronLeft, Search, Download, Ticket, Info, Inbox } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau } from "../habillage";
import { PanneauFiche, BoutonEnTete, CarteFiche, GrilleInfos, TableauFiche } from "../vuesFiche";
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
  <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap text-white shadow-sm" style={{ background: statut?.couleur || "#999" }}>{statut?.nom}</span>
);
// Habillage du 09/11/2026 : fenêtre commune des fiches (en-tête bleu)
const Panneau = ({ titre, sousTitre, onClose, actions, children }) => <PanneauFiche titre={titre} sousTitre={sousTitre} Icone={Ticket} onClose={onClose} actions={actions} z="z-[56]">{children}</PanneauFiche>;

/** Filtres communs : recherche, type, site, période (deux derniers mois par défaut, ou dates) */
function FiltresTickets({ f, setF, sites }) {
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input autoFocus value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="N° (complet ou partiel), immatriculation, description…" className="w-full pl-10 pr-3 py-2.5 rounded-full border border-slate-200 bg-white shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-200" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className={classeChamp} recherche={false}><option value="">Tous les types</option>{Object.entries(TYPES_TICKET).map(([k, x]) => <option key={k} value={k}>{x.nom}</option>)}</Select>
        <Select value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} className={classeChamp}><option value="">Tous les sites</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <input type="date" value={f.du} onChange={(e) => setF({ ...f, du: e.target.value })} className={classeChamp} title="Du" />
        <input type="date" value={f.au} onChange={(e) => setF({ ...f, au: e.target.value })} className={classeChamp} title="Au" />
      </div>
      {!f.q && !f.du && !f.au && <p className="text-[11px] text-slate-500 rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2 flex items-start gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 text-ls-blue-500 mt-px" /><span>Tickets des {Math.round(FENETRE_TICKETS_JOURS / 30)} derniers mois. Un ticket plus ancien se retrouve par son numéro, une recherche ou les dates.</span></p>}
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
      {immat && <label className="inline-flex items-center gap-2 text-xs font-bold rounded-full bg-white border border-slate-200 px-3 py-1.5"><input type="checkbox" checked={!tous} onChange={(e) => setTous(!e.target.checked)} /> Seulement le matériel {immat}</label>}
      <div className="space-y-1.5">
        {res.map((e) => { const r = resumeTicket(e); return (
          <button key={e.id} onClick={() => onChoisir(e)} className="w-full text-left p-2.5 rounded-xl border border-slate-200 border-l-4 bg-white shadow-sm hover:bg-ls-blue-50 flex items-start gap-2" style={{ borderLeftColor: r.statut?.couleur || "#999" }}>
            <div className="flex-1 min-w-0 text-sm"><b className="font-mono">{r.numero}</b> — {r.site} | {r.typeNom}{r.description ? ` : ${r.description}` : ""} | <b>{r.immat}</b> | {dh(r.at)}</div>
            <PastilleTicket statut={r.statut} />
          </button>
        ); })}
        {!res.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucun ticket ne correspond.</p>}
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
    <Panneau titre={`${r.numero} — ${r.immat}`} sousTitre={r.typeNom} onClose={onClose}
      actions={<BoutonEnTete onClick={() => exporterFiche({ titre: `Ticket ${r.numero}`, sousTitre: r.texte, rubrique: "TICKET", sections, nomFichier: r.numero, auteur: session?.nom })}><Download className="w-4 h-4" /> PDF</BoutonEnTete>}>
      <section className="rounded-3xl bg-white border border-slate-200 border-t-[6px] shadow-sm p-4 space-y-3" style={{ borderTopColor: r.statut?.couleur || "#999" }}>
        <div className="flex items-center gap-2 flex-wrap"><PastilleTicket statut={r.statut} />{duree != null && <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">Immobilisation {Math.floor(duree / 24)} j {duree % 24} h</span>}</div>
        <p className="text-sm text-slate-700">{r.texte}</p>
        <div className="grid grid-cols-3 gap-2">
          {[["Achats payés", c.achats, "bg-slate-50 border-slate-200 text-slate-900"], ["Sorties du stock", c.sorties, "bg-slate-50 border-slate-200 text-slate-900"], ["Total", c.total, "bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white shadow-md"]].map(([l, v, cl]) => <div key={l} className={`rounded-2xl border p-2.5 ${cl}`}><div className="text-[10.5px] font-bold uppercase tracking-wide opacity-75">{l}</div><div className="font-black text-base leading-tight">{formatF(v)}</div></div>)}
        </div>
      </section>
      {sections.map((s) => s.lignes ? (
        <CarteFiche key={s.titre} titre={s.titre}><GrilleInfos items={s.lignes.filter(([, v]) => v)} /></CarteFiche>
      ) : (
        <CarteFiche key={s.titre} titre={s.titre} compteur={s.tableau.body.length || null}>
          {s.tableau.body.length ? <TableauFiche head={s.tableau.head} body={s.tableau.body}
            cellule={(x, i, j) => (j === 0 && s.titre.startsWith("Demandes") && onOuvrirDemande ? <button onClick={() => onOuvrirDemande(x)} className="font-mono font-bold text-ls-blue-700 underline">{x}</button> : x === "" || x == null ? "—" : x)} />
            : <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">Rien pour l'instant.</p>}
        </CarteFiche>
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
      <button onClick={onBack} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Accueil</button>
      <EnTetePage Icone={Ticket} titre="Tickets" sousTitre="Pannes, incidents pneu et accidents" />
      <Bandeau className="!p-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ChiffreBandeau libelle="Tickets affichés" valeur={res.length} />
          <ChiffreBandeau libelle="Ouverts" valeur={res.filter((e) => e.statut !== "termine").length} accent={res.some((e) => e.statut !== "termine")} />
          <ChiffreBandeau libelle="Pannes" valeur={res.filter((e) => e.type === "panne").length} />
          <ChiffreBandeau libelle="Incidents · accidents" valeur={`${res.filter((e) => e.type === "incident_pneu").length} · ${res.filter((e) => e.type === "accident").length}`} />
        </div>
      </Bandeau>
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
