// =============================================================
// Avenant V94 (§6, lot V94c) : « Ma journée » (accueil de la Maintenance : ajouter une information ou confirmer RAS)
// et « Contrôle des sites » (tableau de la Direction, tous sites, lecture seule : aucune donnée / RAS / activité,
// dernière saisie, pannes, OT, pièces en attente, pneus sans série). Logique : shared/maintenance/relances.js ;
// écritures : functions/maintenance-relances.js.
// =============================================================
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, CircleCheck, Plus, Settings, MapPinned, CalendarCheck, Clock, Wrench, SlidersHorizontal, Inbox } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau } from "../habillage";
import Tableau from "../Tableau";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { statutSite, tableauSites, fusionnerConfigRelances, jourDe, LIBELLES_STATUT, estServiceMaintenance } from "../../functions/shared/maintenance/relances.js";
import { GRAVITES } from "../../functions/shared/maintenance/etats.js";
import { lireAffectationOps } from "../pointage/pointage-service";
import { commandeMnt } from "./maintenance-service";

const COULEURS = { activite: "bg-blue-600 text-white", ras: "bg-emerald-100 text-emerald-800 border border-emerald-300", aucune: "bg-red-600 text-white" };
const BORD = { activite: "border-l-blue-600", ras: "border-l-emerald-500", aucune: "border-l-red-600" };
const heure = (t) => (t ? new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" }) : "—");
const quand = (t) => (t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" }) : "jamais");
const NATURES = { creation: "Saisie", mise_a_jour: "Mise à jour", ras: "RAS confirmé", sans_evolution: "Panne sans évolution" };
async function lancer(onToast, type, data, message) {
  try { const r = await commandeMnt(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}
/** Activité de saisie depuis une date (requête sur un seul champ) */
function useActivite(depuis) {
  const [l, setL] = useState(null);
  useEffect(() => onSnapshot(query(collection(db, "mnt_activite"), where("at", ">=", depuis)), (s) => setL(s.docs.map((d) => d.data())), () => setL([])), [depuis]);
  return l;
}
const useConfigRelances = () => {
  const [c, setC] = useState(fusionnerConfigRelances(null));
  useEffect(() => onSnapshot(doc(db, "mnt_config", "relances"), (s) => setC(fusionnerConfigRelances(s.data())), () => {}), []);
  return c;
};

/** Accueil de la Maintenance : la journée du site de la personne (affectation des Opérations) */
export function CarteJournee({ session, sites, onAjouter, onToast }) {
  const date = jourDe(Date.now());
  const debut = useMemo(() => Date.parse(`${date}T00:00:00Z`), [date]);
  const activite = useActivite(debut);
  const cfg = useConfigRelances();
  const [aff, setAff] = useState(undefined);
  const [choisi, setChoisi] = useState("");
  const [ras, setRas] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => { lireAffectationOps(session.nom).then((a) => setAff(a && a.statut === "actif" && !a.transit ? a.contexte : null)); }, [session.nom]);
  if (!estServiceMaintenance(session) && !session.support) return null;
  const site = aff || choisi;
  const st = site && activite ? statutSite(site, date, activite) : null;
  const moi = st?.ras.find((r) => r.nom === session.nom);
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 px-3 py-2.5 text-white">
        <span className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><CalendarCheck className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="font-black text-sm leading-tight">Ma journée · {new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}</div>
          {site && <div className="text-[11px] text-white/80 truncate">{site}</div>}
        </div>
        {st && <span className={`text-[11px] font-black px-2.5 py-1 rounded-full whitespace-nowrap shadow-sm ${st.statut === "ras" ? "bg-emerald-500 text-white" : COULEURS[st.statut]}`}>{LIBELLES_STATUT[st.statut]}{st.statut === "activite" ? ` (${st.actions})` : ""}</span>}
      </div>
      <div className="p-3 space-y-2">
      {aff === null && (
        <Select value={choisi} onChange={(e) => setChoisi(e.target.value)} className={classeChamp} aria-label="Site">
          <option value="">Pas d'affectation : choisir le site</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      )}
      {st?.ras.length > 0 && <p className="text-xs text-emerald-800 rounded-xl bg-emerald-50 px-3 py-2">RAS confirmé par {st.ras.map((r) => `${r.nom.split(" (")[0]} à ${heure(r.at)}`).join(", ")}</p>}
      <p className="text-[11px] text-slate-500 flex items-start gap-1"><Clock className="w-3.5 h-3.5 shrink-0 mt-px" />Rappels à {cfg.heures.join(" et ")} ; sans information ni RAS à {cfg.limite}, le site est signalé à la Direction.</p>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onAjouter} className="py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm flex items-center justify-center gap-1 shadow-md"><Plus className="w-4 h-4" /> Ajouter une information</button>
        <button disabled={!site || !!moi} onClick={() => setRas(true)} className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-500 text-white font-black text-sm flex items-center justify-center gap-1 shadow-md disabled:shadow-none"><CircleCheck className="w-4 h-4" /> {moi ? "RAS envoyé" : "Confirmer RAS"}</button>
      </div>
      {ras && (
        <Fenetre titre={`Confirmer RAS — ${site}`} onClose={() => setRas(false)}>
          <p className="text-sm text-slate-700 mb-2">Je déclare qu'aucun fait nouveau n'est à signaler aujourd'hui à {site}. La déclaration est datée et signée avec mon compte ({session.nom.split(" (")[0]}).</p>
          <p className="text-xs text-slate-500 mb-2">Une panne en cours sans évolution se signale sur sa fiche (« Aucune évolution aujourd'hui »), sans la fermer.</p>
          <Champ label="Remarque (facultatif)"><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
          <button onClick={async () => { if (await lancer(onToast, "confirmerRAS", { site, note }, `RAS confirmé pour ${site}`)) setRas(false); }} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm shadow-md flex items-center justify-center gap-1.5"><CircleCheck className="w-5 h-5" /> Confirmer RAS</button>
        </Fenetre>
      )}
      </div>
    </div>
  );
}

/** Tableau « tous sites » de la Direction (§6.3) */
export function ControleSites({ session, sites, entries, onBack, onToast }) {
  const [date, setDate] = useState(jourDe(Date.now()));
  const [filtre, setFiltre] = useState({ site: "", intervenant: "", criticite: "", categorie: "" });
  const [reglages, setReglages] = useState(false);
  const depuis = useMemo(() => Date.parse(`${date}T00:00:00Z`) - 45 * 86400000, [date]);
  const activite = useActivite(depuis);
  const cfg = useConfigRelances();
  const [figes, setFiges] = useState([]);
  const [demandes, setDemandes] = useState([]);
  const [lots, setLots] = useState([]);
  const [parc, setParc] = useState([]);
  useEffect(() => onSnapshot(query(collection(db, "mnt_sites_jour"), where("date", "==", date)), (s) => setFiges(s.docs.map((d) => d.data())), () => setFiges([])), [date]);
  useEffect(() => onSnapshot(collection(db, "mnt_demandes"), (s) => setDemandes(s.docs.map((d) => d.data())), () => setDemandes([])), []);
  useEffect(() => onSnapshot(collection(db, "lots_pneus"), (s) => setLots(s.docs.map((d) => d.data())), () => setLots([])), []);
  useEffect(() => onSnapshot(collection(db, "mnt_parc"), (s) => setParc(s.docs.map((d) => d.data()).filter((m) => !m.retire)), () => setParc([])), []);
  if (activite === null) return <p className="p-6 text-sm text-slate-500">Chargement…</p>;
  const tousSites = [...new Set([...figes.map((f) => f.site), ...parc.map((m) => m.site), ...activite.filter((a) => jourDe(a.at) === date).map((a) => a.site)].filter((s) => s && s !== "Non affecté"))].sort();
  const lignes = tableauSites({ date, sites: tousSites.filter((s) => !filtre.site || s === filtre.site), activites: activite, entries, demandes, lots })
    .map((l) => ({ ...l, attendus: figes.find((f) => f.site === l.site)?.attendus || [], alerte: figes.find((f) => f.site === l.site)?.alerte }));
  const compte = (st) => lignes.filter((l) => l.statut === st).length;
  const categorieDe = new Map(parc.map((m) => [m.cle, m.categorie]));
  const cleImmat = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const duJour = activite.filter((a) => jourDe(a.at) === date && (!filtre.site || a.site === filtre.site) && (!filtre.intervenant || (a.par?.nom || "").includes(filtre.intervenant))).sort((a, b) => b.at - a.at);
  const pannes = entries.filter((e) => e.type === "panne" && e.statut !== "termine" && !e.doublon_de && (!filtre.site || e.site === filtre.site)
    && (!filtre.criticite || (e.gravite || e.diag_gravite) === filtre.criticite) && (!filtre.categorie || categorieDe.get(cleImmat(e.camion)) === filtre.categorie));
  const intervenants = [...new Set(activite.filter((a) => jourDe(a.at) === date).map((a) => a.par?.nom).filter(Boolean))].sort();
  const direction = session.support || session.roleCaisse === "DG";
  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <button onClick={onBack} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Accueil</button>
      <EnTetePage Icone={MapPinned} titre="Contrôle des sites" sousTitre={`Rappels à ${cfg.heures.join(" et ")}, contrôle à ${cfg.limite} · lecture seule`}
        action={direction ? <button onClick={() => setReglages(true)} className="px-3 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 text-xs font-bold flex items-center gap-1 shrink-0"><Settings className="w-4 h-4" /> Heures</button> : null} />
      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Sites silencieux" valeur={compte("aucune")} alerte={compte("aucune") > 0} />
          <ChiffreBandeau libelle="RAS confirmé" valeur={compte("ras")} />
          <ChiffreBandeau libelle="Activité renseignée" valeur={compte("activite")} />
        </div>
        <p className="text-[11px] text-white/80">« Aucune donnée » ≠ absence de travail : le RAS est la preuve minimale.</p>
      </Bandeau>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><SlidersHorizontal className="w-4 h-4 text-ls-orange-500" /> Filtres</div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={classeChamp} aria-label="Journée" />
        <Select value={filtre.site} onChange={(e) => setFiltre({ ...filtre, site: e.target.value })} className={classeChamp} aria-label="Site"><option value="">Tous les sites</option>{[...new Set([...tousSites, ...sites])].sort().map((s) => <option key={s}>{s}</option>)}</Select>
        <Select value={filtre.intervenant} onChange={(e) => setFiltre({ ...filtre, intervenant: e.target.value })} className={classeChamp} aria-label="Intervenant"><option value="">Tous les intervenants</option>{intervenants.map((s) => <option key={s}>{s}</option>)}</Select>
        <Select value={filtre.categorie} onChange={(e) => setFiltre({ ...filtre, categorie: e.target.value })} className={classeChamp} aria-label="Catégorie"><option value="">Tous les matériels</option><option value="camion">Camions</option><option value="engin">Engins</option><option value="liaison">Véhicules de liaison</option></Select>
        <Select value={filtre.criticite} onChange={(e) => setFiltre({ ...filtre, criticite: e.target.value })} className={classeChamp} aria-label="Criticité"><option value="">Toutes criticités</option>{Object.entries(GRAVITES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      </div>
      </div>
      <Tableau lignes={[...lignes].sort((a, b) => ["aucune", "ras", "activite"].indexOf(a.statut) - ["aucune", "ras", "activite"].indexOf(b.statut) || a.site.localeCompare(b.site))}
        cle={(l) => l.site} largeurMin={720} vide="Aucun site contrôlé (parc à initialiser, personnel à affecter dans les Opérations)."
        colonnes={[
          { titre: "Site", rendu: (l) => <span className={`block font-bold border-l-[5px] pl-2 -ml-2.5 ${BORD[l.statut]}`}>{l.site}</span> },
          { titre: "Statut", rendu: (l) => <><span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap ${COULEURS[l.statut]}`}>{LIBELLES_STATUT[l.statut]}{l.statut === "activite" ? ` · ${l.actions}` : ""}</span>{l.alerte ? <span className="ml-1 text-[10px] text-red-700 font-bold">alerte envoyée</span> : null}</> },
          { titre: "Dernière saisie", rendu: (l) => <span className="whitespace-nowrap">{quand(l.derniereSaisie)}</span> },
          { titre: "Pannes", classe: "text-right", rendu: (l) => <span className={l.pannes ? "text-red-700 font-bold" : ""}>{l.pannes}</span> },
          { titre: "OT ouverts", classe: "text-right", rendu: (l) => l.ot },
          { titre: "Pièces en attente", classe: "text-right", rendu: (l) => l.pieces },
          { titre: "Pneus sans n°", classe: "text-right", rendu: (l) => <span className={l.sansSerie ? "text-red-700 font-bold" : ""}>{l.sansSerie}</span> },
          { titre: "RAS / attendus", rendu: (l) => <span className="text-xs text-slate-600">{l.ras.length ? l.ras.map((r) => `${r.nom.split(" (")[0]} ${heure(r.at)}`).join(", ") : "—"}{l.attendus.length ? ` · attendus : ${l.attendus.join(", ")}` : ""}</span> },
        ]} />
      <div className="grid md:grid-cols-2 gap-3">
        <Carte titre={`Journal du ${date.split("-").reverse().join("/")} (${duJour.length})`}>
          {duJour.slice(0, 80).map((a, i) => <div key={i} className="text-xs py-1.5 border-b border-slate-100 last:border-0"><span className="inline-block px-1.5 py-0.5 rounded-md bg-ls-blue-50 text-ls-blue-800 font-bold tabular-nums mr-1">{heure(a.at)}</span><b>{a.site}</b> · {NATURES[a.nature] || a.nature}{a.materiel ? ` · ${a.materiel}` : ""}{a.par?.nom ? ` · ${a.par.nom.split(" (")[0]}` : ""}{a.note ? ` · ${a.note}` : ""}</div>)}
          {!duJour.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune saisie ni RAS.</p>}
        </Carte>
        <Carte titre={`Pannes ouvertes (${pannes.length})`}>
          {pannes.length > 0 && <div className="space-y-2">{pannes.slice(0, 60).map((p) => (
            <div key={p.id} className="flex items-start gap-2.5 rounded-2xl border border-slate-100 bg-white p-2.5 shadow-sm">
              <span aria-hidden className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0"><Wrench className="w-4 h-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap"><b className="text-[13px] text-[#0B1E45] whitespace-nowrap">{p.camion}</b><span className="text-[11px] text-slate-500">{[p.site, p.ticket_numero || p.ot_numero, GRAVITES[p.gravite || p.diag_gravite]].filter(Boolean).join(" · ")}</span></div>
                {p.description && <p className="text-xs text-slate-600 break-words">{String(p.description).slice(0, 90)}</p>}
              </div>
            </div>))}</div>}
          {!pannes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune.</p>}
        </Carte>
      </div>
      {reglages && <ReglagesRelances cfg={cfg} onToast={onToast} onClose={() => setReglages(false)} />}
    </div>
  );
}

function ReglagesRelances({ cfg, onToast, onClose }) {
  const [c, setC] = useState({ ...cfg, heures: [...cfg.heures] });
  return (
    <Fenetre titre="Heures des relances Maintenance" onClose={onClose}>
      {c.heures.map((h, i) => (
        <div key={i} className="flex items-center gap-2 mb-2">
          <Champ label={`Rappel ${i + 1}`}><input type="time" value={h} onChange={(e) => setC({ ...c, heures: c.heures.map((x, j) => (j === i ? e.target.value : x)) })} className={classeChamp} /></Champ>
          {c.heures.length > 1 && <button onClick={() => setC({ ...c, heures: c.heures.filter((_, j) => j !== i) })} className="text-xs text-red-600 font-bold mt-4">Retirer</button>}
        </div>
      ))}
      {c.heures.length < 6 && <button onClick={() => setC({ ...c, heures: [...c.heures, "17:00"] })} className="text-xs font-bold text-ls-blue-700 mb-2">+ Ajouter un rappel</button>}
      <Champ label="Heure limite (site silencieux signalé)"><input type="time" value={c.limite} onChange={(e) => setC({ ...c, limite: e.target.value })} className={classeChamp} /></Champ>
      <label className="flex items-center gap-2 text-sm mb-3"><input type="checkbox" checked={c.actif} onChange={(e) => setC({ ...c, actif: e.target.checked })} /> Relances actives</label>
      <button onClick={async () => { if (await lancer(onToast, "enregistrerConfigRelances", c, "Heures enregistrées")) onClose(); }} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Enregistrer</button>
    </Fenetre>
  );
}
