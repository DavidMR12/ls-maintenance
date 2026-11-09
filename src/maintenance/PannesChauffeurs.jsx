// =============================================================
// Pannes par chauffeur (demande du SAF du 29/10/2026) : classement des chauffeurs du plus au moins concerné par des
// pannes sur la période (jour, semaine, mois) ; chaque total s'ouvre sur les pannes concernées (fiche de l'activité).
// Responsable Maintenance, comptabilité et Direction (voitPannesChauffeurs).
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronDown, ChevronRight, UserCog, Inbox, Info, Wrench, ShoppingCart } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau } from "../habillage";
import Select from "../Select";
import Tableau from "../Tableau";
import { Carte, classeChamp } from "../caisse/ui";
import { PERIODES_PANNES, bornesPeriodePannes, pannesParChauffeur, achatsParChauffeur, SANS_CHAUFFEUR } from "../../functions/shared/maintenance/pannes-chauffeurs.js";
import { msDe, numeroTicket } from "../../functions/shared/maintenance/tickets.js";
import { totalDemande, STATUTS } from "../../functions/shared/maintenance/pieces.js";
import { useDemandesPieces } from "./DemandesPieces";

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const rang = (i) => (i === 0 ? "bg-gradient-to-br from-amber-400 to-amber-500 text-white" : i === 1 ? "bg-gradient-to-br from-slate-300 to-slate-400 text-white" : i === 2 ? "bg-gradient-to-br from-orange-300 to-orange-500 text-white" : "bg-slate-100 text-slate-500");
const formatF = (n) => `${Math.round(n || 0).toLocaleString("fr-FR").replace(/\u202f/g, " ")} F`;

const jourHeure = (t) => { const m = msDe(t); return m ? new Date(m).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) : ""; };

export function PannesChauffeurs({ entries, sites, onBack, onDetail, onOuvrirDemande }) {
  const demandes = useDemandesPieces();
  const [vue, setVue] = useVuePersistante("mnt-pannes-chauffeurs", "pannes");
  const [periode, setPeriode] = useState("mois");
  const [site, setSite] = useState("");
  const [ouvert, setOuvert] = useState(null);
  const groupes = useMemo(() => pannesParChauffeur(entries, bornesPeriodePannes(periode), { site }), [entries, periode, site]);
  const total = groupes.reduce((s, g) => s + g.nombre, 0);
  const max = Math.max(1, ...groupes.filter((g) => g.chauffeur !== SANS_CHAUFFEUR).map((g) => g.nombre));
  // Demandes d'achat par chauffeur (demande du SAF du 04/11/2026)
  const achats = useMemo(() => achatsParChauffeur(demandes || [], bornesPeriodePannes(periode), { site }), [demandes, periode, site]);
  const pannesDe = useMemo(() => new Map(groupes.map((g) => [g.chauffeur, g.nombre])), [groupes]);
  const nbAchats = achats.reduce((s, g) => s + g.nombre, 0);
  return (
    <div className="p-4 space-y-3">
      <button onClick={onBack} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Accueil</button>
      <EnTetePage Icone={UserCog} titre="Pannes et achats par chauffeur" sousTitre="Du plus au moins concerné sur la période" />
      <Bandeau className="!p-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ChiffreBandeau libelle="Pannes" valeur={total} onClick={() => { setVue("pannes"); setOuvert(null); }} />
          <ChiffreBandeau libelle="Chauffeurs" valeur={groupes.filter((g) => g.chauffeur !== SANS_CHAUFFEUR).length} />
          <ChiffreBandeau libelle="Demandes d'achat" valeur={nbAchats} onClick={() => { setVue("achats"); setOuvert(null); }} />
          <ChiffreBandeau libelle="Montant des demandes" valeur={formatF(achats.reduce((s, g) => s + g.montant, 0))} accent />
        </div>
      </Bandeau>
      <Carte titre="Période">
        <div className="flex gap-1.5 flex-wrap">
          {Object.entries(PERIODES_PANNES).map(([k, l]) => (
            <button key={k} onClick={() => setPeriode(k)} className={`px-4 py-1.5 rounded-full text-xs font-bold border-2 ${periode === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white shadow-sm" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
          ))}
        </div>
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site">
          <option value="">Tous les sites</option>
          {sites.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Carte>
      <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["pannes", `Pannes (${total})`, Wrench], ["achats", `Demandes d'achat (${nbAchats})`, ShoppingCart]].map(([k, l, I]) => (
          <button key={k} onClick={() => { setVue(k); setOuvert(null); }} className={`py-2 rounded-full text-sm font-bold inline-flex items-center justify-center gap-1.5 ${vue === k ? "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white shadow-md" : "text-slate-600"}`}><I className="w-4 h-4" />{l}</button>
        ))}
      </div>
      {vue === "achats" && (
        <Carte titre={`${nbAchats} demande(s) d'achat · ${formatF(achats.reduce((s, g) => s + g.montant, 0))}`}>
          {demandes === null ? <p className="text-sm text-slate-500">Chargement…</p> : !achats.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune demande d'achat sur cette période.</p> : (
            <ul className="space-y-1.5">
              {achats.map((g, i) => (
                <li key={g.chauffeur}>
                  <button onClick={() => setOuvert(ouvert === g.chauffeur ? null : g.chauffeur)} className={`w-full flex items-center gap-2 p-2 rounded-xl border text-left ${ouvert === g.chauffeur ? "border-ls-blue-200 bg-ls-blue-50/60" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                    {ouvert === g.chauffeur ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                    {g.chauffeur === SANS_CHAUFFEUR ? <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center text-xs shrink-0">?</span> : <span className={`w-7 h-7 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 ${rang(i)}`}>{i + 1}</span>}
                    {g.chauffeur !== SANS_CHAUFFEUR && <span className="hidden sm:flex w-8 h-8 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[10px] font-black items-center justify-center shrink-0">{initiales(g.chauffeur)}</span>}
                    <span className="flex-1 min-w-0">
                      <span className={`block text-sm font-bold truncate ${g.chauffeur === SANS_CHAUFFEUR ? "text-slate-500 italic" : ""}`}>{g.chauffeur}</span>
                      <span className="block text-[11px] text-slate-500">{formatF(g.montant)}{g.chauffeur !== SANS_CHAUFFEUR ? ` · ${pannesDe.get(g.chauffeur) || 0} panne(s)` : ""}</span>
                    </span>
                    <span className="min-w-[2rem] text-center px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-xs font-black shadow-sm">{g.nombre}</span>
                  </button>
                  {ouvert === g.chauffeur && (
                    <div className="pt-1.5 pb-2">
                      <Tableau lignes={g.demandes} cle={(d) => d.id} onLigne={onOuvrirDemande ? (d) => onOuvrirDemande(d.id) : undefined} largeurMin={560}
                        colonnes={[
                          { titre: "Date", rendu: (d) => jourHeure(d.creeLe) },
                          { titre: "N°", rendu: (d) => <span className="font-mono text-xs">{d.id}</span> },
                          { titre: "Matériel", rendu: (d) => <span className="font-mono text-xs">{d.immat}</span> },
                          { titre: "Site", rendu: (d) => d.site },
                          { titre: "Montant", rendu: (d) => <b>{formatF(totalDemande(d))}</b> },
                          { titre: "État", rendu: (d) => STATUTS[d.statut]?.nom || d.statut },
                        ]} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-slate-500 rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2 flex items-start gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 text-ls-blue-500 mt-px" />Demandes envoyées sur la période (ni brouillon, ni refusée, ni annulée), à leur date de création. Touchez un chauffeur pour voir ses demandes, puis une demande pour ouvrir sa fiche. Les demandes faites avant le 04/11/2026 n'ont pas toujours le chauffeur.</p>
        </Carte>
      )}
      {vue === "pannes" && <Carte titre={`${total} panne(s) · ${groupes.filter((g) => g.chauffeur !== SANS_CHAUFFEUR).length} chauffeur(s)`}>
        {!groupes.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune panne sur cette période.</p> : (
          <ul className="space-y-1.5">
            {groupes.map((g, i) => (
              <li key={g.chauffeur}>
                <button onClick={() => setOuvert(ouvert === g.chauffeur ? null : g.chauffeur)} className={`w-full flex items-center gap-2 p-2 rounded-xl border text-left ${ouvert === g.chauffeur ? "border-ls-blue-200 bg-ls-blue-50/60" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                  {ouvert === g.chauffeur ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                  {g.chauffeur === SANS_CHAUFFEUR ? <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center text-xs shrink-0">?</span> : <span className={`w-7 h-7 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 ${rang(i)}`}>{i + 1}</span>}
                    {g.chauffeur !== SANS_CHAUFFEUR && <span className="hidden sm:flex w-8 h-8 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[10px] font-black items-center justify-center shrink-0">{initiales(g.chauffeur)}</span>}
                  <span className={`flex-1 min-w-0 text-sm font-bold truncate ${g.chauffeur === SANS_CHAUFFEUR ? "text-slate-500 italic" : ""}`}>{g.chauffeur}</span>
                  {g.chauffeur !== SANS_CHAUFFEUR && <span className="w-16 sm:w-28 h-2 rounded-full bg-slate-100 overflow-hidden shrink-0"><span className="block h-full rounded-full bg-gradient-to-r from-red-400 to-red-600" style={{ width: `${(g.nombre / max) * 100}%` }} /></span>}
                  <span className="min-w-[2rem] text-center px-2.5 py-1 rounded-full bg-gradient-to-r from-red-600 to-red-500 text-white text-xs font-black shadow-sm">{g.nombre}</span>
                </button>
                {ouvert === g.chauffeur && (
                  <div className="pt-1.5 pb-2">
                    <Tableau lignes={g.pannes} cle={(e) => e.id} onLigne={(e) => onDetail?.(e)} largeurMin={520}
                      colonnes={[
                        { titre: "Date", rendu: (e) => jourHeure(e.ts) },
                        { titre: "Ticket", rendu: (e) => <span className="font-mono text-xs">{numeroTicket(e) || "—"}</span> },
                        { titre: "Matériel", rendu: (e) => <span className="font-mono text-xs">{e.camion}</span> },
                        { titre: "Site", rendu: (e) => e.site },
                        { titre: "Panne", rendu: (e) => <span className="line-clamp-2">{e.description}</span> },
                      ]} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-slate-500 rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2 flex items-start gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 text-ls-blue-500 mt-px" />Touchez un chauffeur pour voir ses pannes, puis une panne pour ouvrir sa fiche. Les pannes déclarées avant le 29/10/2026 n'ont pas toujours le chauffeur (« Chauffeur non renseigné »).</p>
      </Carte>}
    </div>
  );
}
