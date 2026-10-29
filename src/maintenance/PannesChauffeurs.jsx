// =============================================================
// Pannes par chauffeur (demande du SAF du 29/10/2026) : classement des chauffeurs du plus au moins concerné par des
// pannes sur la période (jour, semaine, mois) ; chaque total s'ouvre sur les pannes concernées (fiche de l'activité).
// Responsable Maintenance, comptabilité et Direction (voitPannesChauffeurs).
// =============================================================
import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronDown, ChevronRight } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { Carte, classeChamp } from "../caisse/ui";
import { PERIODES_PANNES, bornesPeriodePannes, pannesParChauffeur, SANS_CHAUFFEUR } from "../../functions/shared/maintenance/pannes-chauffeurs.js";
import { msDe, numeroTicket } from "../../functions/shared/maintenance/tickets.js";

const jourHeure = (t) => { const m = msDe(t); return m ? new Date(m).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) : ""; };

export function PannesChauffeurs({ entries, sites, onBack, onDetail }) {
  const [periode, setPeriode] = useState("mois");
  const [site, setSite] = useState("");
  const [ouvert, setOuvert] = useState(null);
  const groupes = useMemo(() => pannesParChauffeur(entries, bornesPeriodePannes(periode), { site }), [entries, periode, site]);
  const total = groupes.reduce((s, g) => s + g.nombre, 0);
  const max = Math.max(1, ...groupes.filter((g) => g.chauffeur !== SANS_CHAUFFEUR).map((g) => g.nombre));
  return (
    <div className="p-4 space-y-3">
      <button onClick={onBack} className="text-sm font-bold text-ls-blue-700 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Accueil</button>
      <h2 className="text-xl font-black text-ls-blue-700">Pannes par chauffeur</h2>
      <Carte titre="Période">
        <div className="flex gap-1.5 flex-wrap">
          {Object.entries(PERIODES_PANNES).map(([k, l]) => (
            <button key={k} onClick={() => setPeriode(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 ${periode === k ? "bg-ls-blue-700 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
          ))}
        </div>
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site">
          <option value="">Tous les sites</option>
          {sites.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Carte>
      <Carte titre={`${total} panne(s) · ${groupes.filter((g) => g.chauffeur !== SANS_CHAUFFEUR).length} chauffeur(s)`}>
        {!groupes.length ? <p className="text-sm text-slate-500">Aucune panne sur cette période.</p> : (
          <ul className="divide-y divide-slate-100">
            {groupes.map((g, i) => (
              <li key={g.chauffeur}>
                <button onClick={() => setOuvert(ouvert === g.chauffeur ? null : g.chauffeur)} className="w-full flex items-center gap-2 py-2 text-left">
                  {ouvert === g.chauffeur ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                  <span className="w-6 text-xs font-bold text-slate-400">{g.chauffeur === SANS_CHAUFFEUR ? "" : i + 1}</span>
                  <span className={`flex-1 min-w-0 text-sm font-bold truncate ${g.chauffeur === SANS_CHAUFFEUR ? "text-slate-500 italic" : ""}`}>{g.chauffeur}</span>
                  {g.chauffeur !== SANS_CHAUFFEUR && <span className="hidden sm:block w-28 h-2 rounded-full bg-slate-100 overflow-hidden"><span className="block h-full bg-red-500" style={{ width: `${(g.nombre / max) * 100}%` }} /></span>}
                  <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-xs font-black">{g.nombre}</span>
                </button>
                {ouvert === g.chauffeur && (
                  <div className="pb-3">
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
        <p className="text-[11px] text-slate-500 pt-2">Touchez un chauffeur pour voir ses pannes, puis une panne pour ouvrir sa fiche. Les pannes déclarées avant le 29/10/2026 n'ont pas toujours le chauffeur (« Chauffeur non renseigné »).</p>
      </Carte>
    </div>
  );
}
