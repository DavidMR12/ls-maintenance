// =============================================================
// Lot P3 — tickets (spécification « Identification des pièces et rattachement aux tickets » du 19/10/2026, §8, §12) :
// sélecteur « Ticket lié » (résumé, recherche, deux derniers mois par défaut, anciens par recherche ou dates), fiche
// ticket (événement, suivi, immobilisation, interventions, pièces demandées / commandées / reçues / posées, coûts sans
// double comptage, demandes liées et leurs corrections de lien), liste des tickets (tuile de l'accueil Maintenance).
// Logique : functions/shared/maintenance/tickets.js.
// =============================================================
import React, { useState } from "react";
import { ChevronLeft, Search, Download, Ticket, Info, Inbox } from "lucide-react";
import {
  Hash, ClipboardList, Tag, MapPin, Truck, CalendarClock, User, Layers, MessageSquare, Activity, Clock, Banknote, Package, Sigma, Hourglass,
  ListChecks, ShoppingCart, Wrench, AlertTriangle, CircleDot, ShieldAlert, Flag,
} from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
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
import { STATUTS as STATUTS_PDR, totalDemande } from "../../functions/shared/maintenance/pieces.js";
import { Check, Users, ChevronRight } from "lucide-react";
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
// Habillage de la fiche ouverte (v287, demande de David du 10/11/2026) : icônes de couleur ; le PDF reste celui des sections
const D = (Icone, teinte) => ({ Icone, classe: TEINTE[teinte] });
const ICONES_TYPE_TICKET = { panne: [AlertTriangle, "#C00000"], incident_pneu: [CircleDot, "#ED7D31"], accident: [ShieldAlert, "#7F1D1D"], evenement: [Flag, "#2F75B5"] };
const DECO_SECTIONS = {
  "Événement": D(Info, "bleu"), "Suivi du ticket": D(ListChecks, "indigo"), "Coûts": D(Banknote, "vert"),
  "Demandes d'achat liées": D(ShoppingCart, "violet"), "Interventions rattachées": D(Wrench, "sarcelle"),
};
const decoSection = (t) => DECO_SECTIONS[t] || (t.startsWith("Pièces") ? D(Package, "orange") : {});
const DECO_LIGNES = {
  "N° de ticket": D(Hash, "bleu"), "N° d'OT": D(ClipboardList, "indigo"), "Type": D(Tag, "violet"), "Site": D(MapPin, "sarcelle"), "Matériel": D(Truck, "bleu"),
  "Date et heure": D(CalendarClock, "ciel"), "Déclaré par": D(User, "ardoise"), "Module d'origine": D(Layers, "indigo"), "Description": D(MessageSquare, "ardoise"),
  "État": D(Activity, "vert"), "Immobilisation": D(Clock, "rose"),
  "Achats payés": D(Banknote, "vert"), "Sorties du stock": D(Package, "orange"), "Total imputé au ticket": D(Sigma, "bleu"), "Engagé (demandes en cours)": D(Hourglass, "ambre"),
};
// Informations déjà dans l'en-tête de la fiche : pas répétées dans « Événement »
const DANS_EN_TETE = new Set(["N° de ticket", "N° d'OT", "Type", "Site", "Matériel", "Date et heure", "Déclaré par", "Module d'origine", "État", "Immobilisation"]);
// Habillage v299 (demande de David du 10/11/2026) : bandeau coloré selon le type, parcours du ticket, demandes et interventions en cartes
const DEGRADES_TYPE = { panne: "from-red-700 to-red-500", incident_pneu: "from-ls-orange-600 to-ls-orange-400", accident: "from-rose-900 to-rose-600", evenement: "from-ls-blue-700 to-ls-blue-500" };
const ETAPES_COURTES = [["declaration", "Déclaré"], ["affectation", "Affecté"], ["diagnostic", "Diagnostic"], ["attente_pieces", "Pièces"], ["intervention", "Intervention"], ["reparation", "Réparé"], ["controle", "Contrôlé"], ["cloture", "Clôturé"]];
function ParcoursTicket({ chrono, termine }) {
  const atteintes = new Set(chrono.map((x) => x.etape));
  if (termine) atteintes.add("cloture");
  // « Pièces » n'apparaît que si le ticket est passé par l'attente de pièces
  const etapes = ETAPES_COURTES.filter(([k]) => k !== "attente_pieces" || atteintes.has(k));
  const derniere = etapes.reduce((n, [k], i) => (atteintes.has(k) ? i : n), -1);
  return (
    <ol className={`grid grid-cols-4 gap-y-3 ${etapes.length === 8 ? "sm:grid-cols-8" : "sm:grid-cols-7"}`}>
      {etapes.map(([k, lib], i) => {
        const fait = i <= derniere;
        const encours = i === derniere + 1 && !termine;
        return (
          <li key={k} className="min-w-0 px-0.5 relative flex flex-col items-center text-center">
            {i > 0 && <span aria-hidden className={`absolute top-3 right-1/2 w-full h-0.5 ${i % 4 === 0 ? "hidden sm:block" : ""} ${fait ? "bg-emerald-300" : "bg-slate-200"}`} />}
            <span className={`relative z-10 w-6 h-6 rounded-full border-2 flex items-center justify-center text-[10.5px] font-black ${fait ? "bg-emerald-600 border-emerald-600 text-white" : encours ? "bg-amber-50 border-amber-400 text-amber-700" : "bg-white border-slate-300 text-slate-400"}`}>
              {fait ? <Check className="w-3.5 h-3.5" /> : i + 1}
            </span>
            <span className={`mt-1 text-[10px] font-bold leading-tight ${fait ? "text-slate-900" : encours ? "text-amber-800" : "text-slate-400"}`}>{lib}</span>
          </li>
        );
      })}
    </ol>
  );
}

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
      {(() => {
        const [IconeType] = ICONES_TYPE_TICKET[ticket.type] || ICONES_TYPE_TICKET.evenement;
        const puce = "inline-flex items-center gap-1 rounded-lg bg-slate-100 text-slate-700 px-2 py-1 text-[11px] font-semibold";
        return (
          <section className="rounded-3xl overflow-hidden bg-white border border-slate-200 border-t-[6px] shadow-lg" style={{ borderTopColor: r.statut?.couleur || "#999" }}>
            <div className={`bg-gradient-to-br ${DEGRADES_TYPE[ticket.type] || DEGRADES_TYPE.evenement} text-white px-4 py-4 flex items-center gap-3`}>
              <span aria-hidden className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 shadow-inner" ><IconeType className="w-6 h-6" /></span>
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-black text-white/80">{r.typeNom}</div>
                <div className="font-mono font-black text-base sm:text-lg leading-tight break-all">{r.numero}</div>
                {ticket.ot_numero && ticket.ot_numero !== r.numero && <div className="text-[11px] text-white/80 font-mono">OT {ticket.ot_numero}</div>}
              </div>
              {duree != null && (
                <div className="text-right shrink-0">
                  <div className="text-[10.5px] font-bold text-white/75">Immobilisation</div>
                  <div className="text-xl font-black leading-tight tabular-nums">{Math.floor(duree / 24)} j {duree % 24} h</div>
                  {ticket.statut !== "termine" && <div className="text-[10.5px] text-white/80">en cours</div>}
                </div>
              )}
            </div>
            <div className="p-4 space-y-3">
            <div className="flex items-center gap-2 flex-wrap"><PastilleTicket statut={r.statut} /></div>
            <div className="flex flex-wrap gap-1.5">
              {r.immat && <span className={`${puce} !bg-ls-blue-50 !text-ls-blue-800 font-mono`}><Truck className="w-3.5 h-3.5" />{r.immat}</span>}
              {r.site && <span className={`${puce} !bg-rose-50 !text-rose-800`}><MapPin className="w-3.5 h-3.5" />{r.site}</span>}
              {r.at && <span className={`${puce} !bg-sky-50 !text-sky-800`}><CalendarClock className="w-3.5 h-3.5" />{dh(r.at)}</span>}
              {(ticket.declarant?.nom || ticket.maintenancier) && <span className={puce}><User className="w-3.5 h-3.5" />{ticket.declarant?.nom || String(ticket.maintenancier || "").split(" (")[0]}</span>}
              {ticket.origine && <span className={`${puce} !bg-indigo-50 !text-indigo-800`}><Layers className="w-3.5 h-3.5" />Déclaré depuis : {ticket.origine}</span>}
              {ticket.chauffeur_nom && <span className={`${puce} !bg-teal-50 !text-teal-800`}><User className="w-3.5 h-3.5" />Chauffeur : {ticket.chauffeur_nom}</span>}
              {(ticket.ot_intervenants || []).length > 0 && <span className={`${puce} !bg-emerald-50 !text-emerald-800`}><Users className="w-3.5 h-3.5" />{ticket.ot_intervenants.map((x) => String(x?.nom || x).split(" (")[0]).join(", ")}</span>}
            </div>
            {ticket.description && (
              <div className="rounded-2xl bg-violet-50/60 border border-violet-100 border-l-4 border-l-violet-400 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-black text-violet-700"><MessageSquare className="w-3.5 h-3.5" />Description</div>
                <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap break-words">{ticket.description}</p>
              </div>
            )}
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-1.5 pt-3 pb-2"><ParcoursTicket chrono={chrono} termine={ticket.statut === "termine"} /></div>
            <div className="grid grid-cols-3 gap-2">
              {[["Achats payés", c.achats, "bg-emerald-50 border-emerald-100 text-emerald-900", Banknote], ["Sorties du stock", c.sorties, "bg-ls-orange-50 border-ls-orange-100 text-ls-orange-800", Package], ["Total", c.total, "bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white shadow-md", Sigma]].map(([l, v, cl, Ic]) => (
                <div key={l} className={`rounded-2xl border p-2.5 ${cl}`}>
                  <div className="flex items-start gap-1 text-[10px] font-bold leading-tight opacity-80"><Ic className="w-3.5 h-3.5 shrink-0" /><span className="min-w-0">{l}</span></div>
                  <div className="font-black text-base leading-tight">{formatF(v)}</div>
                </div>
              ))}
            </div>
            {c.engage > 0 && <div className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-2 py-1 text-[11px] font-bold"><Hourglass className="w-3.5 h-3.5" />Engagé (demandes en cours) : {formatF(c.engage)}</div>}
            </div>
          </section>
        );
      })()}
      {sections.map((s) => s.titre === "Suivi du ticket" ? (
        <CarteFiche key={s.titre} titre={s.titre} compteur={chrono.length || null} {...decoSection(s.titre)}>
          {chrono.length ? (
            <ol className="relative ml-1">
              {chrono.map((x, k) => (
                <li key={k} className="relative pl-6 pb-3 last:pb-0">
                  {k < chrono.length - 1 && <span aria-hidden className="absolute left-[7px] top-4 bottom-0 w-0.5 bg-indigo-100" />}
                  <span aria-hidden className={`absolute left-0 top-1 w-4 h-4 rounded-full border-2 ${k === chrono.length - 1 ? "bg-indigo-600 border-indigo-600" : "bg-white border-indigo-400"}`} />
                  <div className="text-sm font-bold text-slate-900">{ETAPES_CYCLE[x.etape] || x.etape}</div>
                  <div className="text-[11px] text-slate-500">{dh(x.at)}{x.par?.nom ? ` · ${x.par.nom}` : ""}</div>
                  {x.note && <div className="mt-0.5 text-xs text-slate-700 rounded-lg bg-slate-50 px-2 py-1">{x.note}</div>}
                </li>
              ))}
            </ol>
          ) : <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Rien pour l'instant.</p>}
        </CarteFiche>
      ) : s.titre === "Demandes d'achat liées" ? (
        <CarteFiche key={s.titre} titre={s.titre} compteur={liees.length || null} {...decoSection(s.titre)}>
          {liees.length ? <div className="space-y-1.5">{liees.map((d) => {
            const st = STATUTS_PDR[d.statut];
            const Contenu = onOuvrirDemande ? "button" : "div";
            return (
              <Contenu key={d.id} {...(onOuvrirDemande ? { onClick: () => onOuvrirDemande(d.id), type: "button" } : {})}
                className="w-full text-left flex items-start gap-2.5 rounded-xl border border-slate-200 border-l-4 bg-white px-2.5 py-2 hover:bg-slate-50" style={{ borderLeftColor: st?.couleur || "#999" }}>
                <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${TEINTE.violet}`}><ShoppingCart className="w-4 h-4" /></span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap"><b className="font-mono text-sm text-slate-900">{d.id}</b>
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-white" style={{ background: st?.couleur || "#999", color: d.statut === "a_valider" ? "#3D2E00" : "#fff" }}>{st?.nom || d.statut}</span></div>
                  <div className="text-xs text-slate-600 truncate">{(d.lignes || []).map((l) => l.designation).filter(Boolean).join(", ")}</div>
                  {(d.liaisons || []).length > 0 && <div className="text-[10.5px] text-slate-500">Lien corrigé {d.liaisons.length} fois</div>}
                </div>
                <div className="text-right shrink-0"><b className="text-sm text-slate-900 whitespace-nowrap">{formatF(totalDemande(d))}</b>{onOuvrirDemande && <ChevronRight className="w-4 h-4 text-slate-400 ml-auto" />}</div>
              </Contenu>
            );
          })}</div> : <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune demande d'achat liée.</p>}
        </CarteFiche>
      ) : s.titre === "Interventions rattachées" ? (
        <CarteFiche key={s.titre} titre={s.titre} compteur={inter.length || null} {...decoSection(s.titre)}>
          {inter.length ? <div className="space-y-1.5">{inter.map((e) => (
            <div key={e.id} className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 px-2.5 py-2">
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${e.type === "piece_changee" ? TEINTE.orange : TEINTE.sarcelle}`}>{e.type === "piece_changee" ? <Package className="w-4 h-4" /> : <Wrench className="w-4 h-4" />}</span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-slate-900">{LIBELLES_SAISIE[e.type] || e.type}</div>
                <div className="text-[11px] text-slate-500">{dh(msDe(e.ts))}{e.maintenancier ? ` · ${String(e.maintenancier).split(" (")[0]}` : ""}</div>
                {(e.piece || e.description) && <div className="mt-0.5 text-xs text-slate-700 break-words">{e.piece || e.description}</div>}
              </div>
            </div>
          ))}</div> : <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune intervention rattachée.</p>}
        </CarteFiche>
      ) : s.lignes ? (
        (() => {
          const l = s.lignes.filter(([k, v]) => v && !(s.titre === "Événement" && DANS_EN_TETE.has(k)) && !(s.titre === "Événement" && k === "Description"));
          return l.length ? <CarteFiche key={s.titre} titre={s.titre} {...decoSection(s.titre)}><GrilleInfos items={l.map(([k, v]) => [k, v, DECO_LIGNES[k]])} /></CarteFiche> : null;
        })()
      ) : (
        <CarteFiche key={s.titre} titre={s.titre} compteur={s.tableau.body.length || null} {...decoSection(s.titre)}>
          {s.tableau.body.length ? <TableauFiche head={s.tableau.head} body={s.tableau.body}
            cellule={(x, i, j) => (j === 0 && s.titre.startsWith("Demandes") && onOuvrirDemande ? <button onClick={() => onOuvrirDemande(x)} className="font-mono font-bold text-ls-blue-700 underline">{x}</button> : x === "" || x == null ? "—" : x)} />
            : <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Rien pour l'instant.</p>}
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
