// =============================================================
// Grille du planning (dossier RH du 31/10/2026) : une ligne par personne inscrite, une colonne par jour, et décompte des
// jours de présence pour la paie. Seule la RH saisit ; les autres consultent. Le serveur refuse un 23e jour d'affilée.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, CalendarDays } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { POSTES_PLANNING, clePlanning } from "../../functions/shared/planning/index.js";
import {
  CODES_GRILLE, EFFACER, MAX_JOURS_AFFILEE, estTravail, joursDuMois, joursDesLignes, syntheseMois, serieA, csvPresence, nettoyerSaisie, controlerSaisie,
} from "../../functions/shared/planning/grille.js";
import { suivreLignes, commandePlanning } from "./planning-service";

const moisVoisin = (mois, n) => {
  const [a, m] = mois.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const libelleMois = (mois) => new Date(`${mois}-01T00:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const abrege = (site) => String(site || "").replace(/[^A-Za-zÀ-ÿ]/g, "").slice(0, 3).toUpperCase();

/** Filtre sur une personne : tout le personnel, pour que la recherche réponde même si elle n'est pas encore inscrite */
export function ChoixPersonne({ value, onChange, personnel }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={classeChamp} recherche aria-label="Personne">
      <option value="">Toutes les personnes</option>
      {[...personnel].sort((a, b) => a.nom.localeCompare(b.nom)).map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
    </Select>
  );
}

export default function GrilleMois({ personnes, personnel = [], sites, gere, onToast }) {
  const [mois, setMois] = useState(() => new Date().toISOString().slice(0, 7));
  const [vue, setVue] = useState("grille");
  const [lignes, setLignes] = useState(null);
  const [site, setSite] = useState("");
  const [q, setQ] = useState("");
  const [saisie, setSaisie] = useState(null);
  useEffect(() => { setLignes(null); return suivreLignes([moisVoisin(mois, -1), mois, moisVoisin(mois, 1)], setLignes); }, [mois]);

  const jours = useMemo(() => joursDuMois(mois), [mois]);
  const parCle = useMemo(() => {
    const m = new Map();
    for (const l of lignes || []) m.set(l.cle, [...(m.get(l.cle) || []), l]);
    return m;
  }, [lignes]);
  const rangees = useMemo(() => personnes
    .filter((p) => !site || p.site === site)
    .filter((p) => !q || p.nom === q)
    .sort((a, b) => (a.site || "").localeCompare(b.site || "") || a.nom.localeCompare(b.nom))
    .map((p) => {
      const j = joursDesLignes(parCle.get(clePlanning(p.nom)));
      return { ...p, cle: clePlanning(p.nom), j, s: syntheseMois(j, mois, p.site), poste: POSTES_PLANNING[p.poste], reposDu: jours.some((d) => serieA(j, d) >= MAX_JOURS_AFFILEE) };
    }), [personnes, site, q, parCle, mois, jours]);

  const exporter = () => {
    const url = URL.createObjectURL(new Blob([`﻿${csvPresence(rangees)}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `presence-${mois}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => setMois(moisVoisin(mois, -1))} aria-label="Mois précédent" className="p-2 rounded-lg bg-white border-2 border-slate-200"><ChevronLeft className="w-4 h-4" /></button>
        <div className="font-black text-ls-blue-800 capitalize">{libelleMois(mois)}</div>
        <button onClick={() => setMois(moisVoisin(mois, 1))} aria-label="Mois suivant" className="p-2 rounded-lg bg-white border-2 border-slate-200"><ChevronRight className="w-4 h-4" /></button>
      </div>
      <div className="flex gap-1.5">
        {[["grille", "Planning du mois"], ["presence", "Jours de présence"]].map(([k, l]) => (
          <button key={k} onClick={() => setVue(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 ${vue === k ? "bg-ls-blue-700 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site"><option value="">Tous les sites</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select>
        <ChoixPersonne value={q} onChange={setQ} personnel={personnel} />
      </div>
      {gere && vue === "grille" && (
        <button onClick={() => setSaisie({ cles: rangees.map((r) => r.cle), du: `${mois}-01`, au: jours[jours.length - 1] })} disabled={!rangees.length}
          className="w-full py-3 rounded-xl bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5"><CalendarDays className="w-4 h-4" /> Saisie groupée ({rangees.length} affichée(s))</button>
      )}
      {lignes === null ? <p className="text-sm text-slate-500">Chargement…</p> : vue === "grille" ? (
        <Carte titre={`${rangees.length} personne(s)`}>
          <div className="overflow-x-auto">
            <table className="text-xs border-collapse">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-100 text-left px-2 py-1 min-w-[150px]">Nom</th>
                  {jours.map((d) => <th key={d} className="bg-slate-100 px-0.5 py-1 min-w-[30px] font-bold">{Number(d.slice(8))}</th>)}
                  <th className="bg-slate-100 px-2 py-1" title="Jours de présence">Prés.</th>
                </tr>
              </thead>
              <tbody>
                {rangees.map((r) => (
                  <tr key={r.cle} className="border-t border-slate-100">
                    <td className="sticky left-0 z-10 bg-white px-2 py-1 max-w-[170px]">
                      <div className="font-bold truncate">{r.nom}</div>
                      <div className="text-[10px] text-slate-500 truncate">{r.site || "—"}{r.reposDu ? <b className="text-orange-700"> · 22 j : repos dû</b> : ""}</div>
                    </td>
                    {jours.map((d) => {
                      const x = r.j[d]; const code = CODES_GRILLE[x?.c];
                      const autre = x?.s && x.s !== r.site;
                      const contenu = <>{x?.c || "·"}{autre && <span className="block text-[8px] font-normal leading-none">{abrege(x.s)}</span>}</>;
                      const classe = `w-full h-8 rounded text-[11px] font-bold ${code ? code.classe : "text-slate-300"}`;
                      const titre = code ? `${code.libelle}${x.s ? ` · ${x.s}` : ""}${x.n ? ` · ${x.n}` : ""}` : "Non planifié";
                      return (
                        <td key={d} className="p-0.5">
                          {gere
                            ? <button title={titre} onClick={() => setSaisie({ cles: [r.cle], du: d, au: d, code: x?.c || "J", site: x?.s || "", note: x?.n || "", nom: r.nom })} className={classe}>{contenu}</button>
                            : <div title={titre} className={`${classe} flex flex-col items-center justify-center`}>{contenu}</div>}
                        </td>
                      );
                    })}
                    <td className="px-2 text-center font-black">{r.s.presence}</td>
                  </tr>
                ))}
                {!rangees.length && <tr><td colSpan={jours.length + 2} className="p-3 text-slate-500">{q ? `${q} n'est pas encore inscrit(e) au planning (onglet « Personnes inscrites »).` : "Personne dans cette liste. Inscrivez d'abord les personnes au planning."}</td></tr>}
              </tbody>
              {rangees.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-300">
                    <td className="sticky left-0 z-10 bg-slate-100 px-2 py-1 font-bold">Au travail</td>
                    {jours.map((d) => <td key={d} className="bg-slate-100 text-center font-bold">{rangees.filter((r) => estTravail(r.j[d]?.c)).length}</td>)}
                    <td className="bg-slate-100 text-center font-black">{rangees.reduce((t, r) => t + r.s.presence, 0)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <div className="flex flex-wrap gap-1 mt-2">
            {Object.entries(CODES_GRILLE).map(([k, c]) => <span key={k} className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${c.classe}`}>{k} {c.libelle}</span>)}
          </div>
        </Carte>
      ) : (
        <Carte titre="Jours de présence (base de la paie)">
          <button onClick={exporter} disabled={!rangees.length} className="mb-2 px-3 py-2 rounded-lg bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-sm flex items-center gap-1.5"><Download className="w-4 h-4" /> Télécharger pour la paie (.csv)</button>
          <Tableau lignes={rangees} cle={(r) => r.cle} vide={q ? `${q} n'est pas encore inscrit(e) au planning.` : "Personne dans cette liste."} largeurMin={720}
            colonnes={[
              { titre: "Nom", rendu: (r) => <b>{r.nom}</b> },
              { titre: "Site", rendu: (r) => r.site || "—" },
              { titre: "Présence", rendu: (r) => <b>{r.s.presence}</b> },
              { titre: "Repos", rendu: (r) => r.s.repos },
              { titre: "Congés", rendu: (r) => r.s.conge },
              { titre: "Permissions", rendu: (r) => r.s.permission },
              { titre: "Maladie", rendu: (r) => r.s.maladie },
              { titre: "Absences", rendu: (r) => r.s.absence },
              { titre: "Non planifiés", rendu: (r) => r.s.nonPlanifies },
              { titre: "Série max.", rendu: (r) => <span className={r.s.plusLongueSerie > MAX_JOURS_AFFILEE ? "text-red-700 font-black" : ""}>{r.s.plusLongueSerie} j</span> },
            ]} />
        </Carte>
      )}
      {saisie && <FenetreSaisie depart={saisie} rangees={rangees} sites={sites} onToast={onToast} onClose={() => setSaisie(null)} />}
    </div>
  );
}

function FenetreSaisie({ depart, rangees, sites, onToast, onClose }) {
  const seul = !!depart.nom;
  const [v, setV] = useState({ code: "J", site: "", note: "", ...depart, ecraser: true });
  const [rotation, setRotation] = useState(false);
  const [rot, setRot] = useState({ travail: 21, repos: 7 });
  const [refus, setRefus] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const donnees = { ...v, rotation: rotation ? rot : null };
  const erreur = controlerSaisie(nettoyerSaisie(donnees));
  const basculer = (cle) => setV((x) => ({ ...x, cles: x.cles.includes(cle) ? x.cles.filter((c) => c !== cle) : [...x.cles, cle] }));

  const go = async (placerRepos) => {
    setEnvoi(true);
    try {
      const r = await commandePlanning("saisirPlanning", { ...donnees, placerRepos });
      if (r.refus?.length) { setRefus(r.refus); setEnvoi(false); return; }
      onToast(r.poses ? `✅ Planning enregistré, ${r.poses} repos obligatoire(s) posé(s)` : "✅ Planning enregistré");
      onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };

  return (
    <Fenetre titre={seul ? v.nom : "Saisie groupée"} onClose={onClose}>
      {!seul && (
        <div className="mb-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-1">
            <span>{v.cles.length} personne(s)</span>
            <span className="flex gap-2">
              <button type="button" className="underline" onClick={() => setV({ ...v, cles: rangees.map((r) => r.cle) })}>Tous</button>
              <button type="button" className="underline" onClick={() => setV({ ...v, cles: [] })}>Aucun</button>
            </span>
          </div>
          <div className="max-h-40 overflow-y-auto rounded-lg border-2 border-slate-200 divide-y divide-slate-100">
            {rangees.map((r) => (
              <label key={r.cle} className="flex items-center gap-2 px-2 py-1.5 text-sm">
                <input type="checkbox" checked={v.cles.includes(r.cle)} onChange={() => basculer(r.cle)} className="w-4 h-4" />
                <span className="truncate">{r.nom}</span><span className="text-xs text-slate-500 ml-auto shrink-0">{r.site}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      <Champ label="Code" requis>
        <Select value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} className={classeChamp}>
          {Object.entries(CODES_GRILLE).map(([k, c]) => <option key={k} value={k}>{k} — {c.libelle}</option>)}
          <option value={EFFACER}>Effacer ces jours</option>
        </Select>
      </Champ>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Du" requis><input type="date" value={v.du} onChange={(e) => setV({ ...v, du: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Au" requis><input type="date" value={v.au} min={v.du} onChange={(e) => setV({ ...v, au: e.target.value })} className={classeChamp} /></Champ>
      </div>
      {v.code !== EFFACER && (<>
        <Champ label="Site (vide = site d'affectation)">
          <Select value={v.site} onChange={(e) => setV({ ...v, site: e.target.value })} className={classeChamp}><option value="">Site d'affectation</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select>
        </Champ>
        <Champ label="Note"><input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} className={classeChamp} /></Champ>
      </>)}
      {estTravail(v.code) && (
        <label className="flex items-center gap-2 text-sm mb-2"><input type="checkbox" checked={rotation} onChange={(e) => setRotation(e.target.checked)} className="w-5 h-5" /> Rotation travail / repos</label>
      )}
      {rotation && estTravail(v.code) && (
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Jours de travail"><input type="number" min="1" max={MAX_JOURS_AFFILEE} value={rot.travail} onChange={(e) => setRot({ ...rot, travail: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Jours de repos"><input type="number" min="1" value={rot.repos} onChange={(e) => setRot({ ...rot, repos: e.target.value })} className={classeChamp} /></Champ>
        </div>
      )}
      {!seul && <label className="flex items-center gap-2 text-sm mb-2"><input type="checkbox" checked={!v.ecraser} onChange={(e) => setV({ ...v, ecraser: !e.target.checked })} className="w-5 h-5" /> Ne pas écraser les jours déjà planifiés</label>}
      {erreur && <p className="text-xs text-red-700 mb-2">{erreur}</p>}
      {refus ? (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-2.5 text-sm text-red-900">
          <b>Saisie refusée : plus de {MAX_JOURS_AFFILEE} jours de travail d'affilée.</b>
          <ul className="my-1 text-xs">{refus.slice(0, 10).map((x) => <li key={x.nom}>{x.nom} : 23e jour le {x.date.split("-").reverse().join("/")}</li>)}</ul>
          {refus.length > 10 && <div className="text-xs">et {refus.length - 10} autre(s).</div>}
          <button disabled={envoi} onClick={() => go(true)} className="w-full mt-1 py-2.5 rounded-lg bg-red-700 disabled:bg-slate-300 text-white font-bold text-sm">Placer les repos obligatoires et enregistrer</button>
        </div>
      ) : (
        <button disabled={envoi || !!erreur} onClick={() => go(false)} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Enregistrement…" : "Enregistrer"}</button>
      )}
    </Fenetre>
  );
}
