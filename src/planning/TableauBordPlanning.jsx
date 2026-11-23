// =============================================================
// Tableau de bord du planning (dossier RH du 31/10/2026) : le jour site par site, effectif minimum par site et de toute la
// flotte, chauffeurs et camions sur site / hors site, profil d'un chauffeur et fiche d'un camion.
// =============================================================
import React, { useMemo, useState } from "react";
import { ChevronRight, Truck, MapPin, AlertTriangle, Users, CalendarDays, X, Inbox } from "lucide-react";
import { Fenetre } from "../caisse/ui";
import { CODES_GRILLE, MAX_JOURS_AFFILEE, ajouterJours, estTravail, joursDuMois, serieA } from "../../functions/shared/planning/grille.js";
import {
  SEUIL_HSE, besoinsSites, bilanPersonne, estChauffeurPlanning, camionsDuChauffeur, dateCourte, dateLongue, historiqueCamion, plusLongueSerie, siteDeCase, tableauDuJour, totalFlotte,
} from "../../functions/shared/planning/tableau.js";
import { BadgeCode, couleurCode } from "./GrilleMois";

const VERT = "#1E8E4E"; const ORANGE = "#C26A00"; const ROUGE = "#C8322B"; const MARINE = "#1F3864";
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
/** Initiales d'une personne (habillage du 09/11/2026) */
const Avatar = ({ nom, className = "" }) => <span className={`w-7 h-7 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[10px] font-black flex items-center justify-center shrink-0 ${className}`}>{initiales(nom)}</span>;
const COLONNES = [["chauffeurs", "Chauffeurs"], ["operateurs", "Opérateurs"], ["mecaniciens", "Mécanicien"], ["superviseurs", "Superviseur"], ["hse", "HSE"]];
export const Tuile = ({ libelle, valeur, couleur = MARINE, rouge, onClick }) => {
  const contenu = (<>
    <span className="flex items-center gap-1.5 text-[11px] font-black text-slate-600"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: couleur }} />{libelle}</span>
    <span className={`font-chiffres text-3xl font-extrabold tabular-nums leading-tight ${rouge ? "text-red-700" : "text-slate-900"}`}>{valeur}</span>
    {onClick && <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-slate-500">Voir la liste <ChevronRight className="w-3 h-3" /></span>}
  </>);
  const classe = "relative overflow-hidden flex flex-col gap-0.5 rounded-2xl border border-slate-200 border-l-[5px] bg-white p-3 shadow-sm text-left";
  return onClick
    ? <button onClick={onClick} className={`${classe} hover:shadow-md transition-shadow active:bg-slate-50`} style={{ borderColor: couleur }}>{contenu}</button>
    : <div className={classe} style={{ borderColor: couleur }}>{contenu}</div>;
};

const TITRES_DETAIL = {
  travail: "Au travail", repos: "Repos / congés", absents: "Absents", nonPlanifies: "Non planifiés", camionsSurSite: "Camions sur site", camionsHorsSite: "Camions hors site",
};
/** Liste derrière une tuile : personnes (nom, fonction, site, code du jour) ou camions (immatriculation, chauffeur, site) */
function DetailTuile({ cle, lignes, jour, onClose, onPersonne, onChauffeur, onCamion }) {
  const camions = cle.startsWith("camions");
  const parSite = new Map();
  lignes.forEach((l) => { const s = l.site || SANS_SITE_AFFICHE; if (!parSite.has(s)) parSite.set(s, []); parSite.get(s).push(l); });
  return (
    <Fenetre titre={`${TITRES_DETAIL[cle]} — ${dateLongue(jour)} (${lignes.length})`} Icone={Users} onClose={onClose}>
      {!lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Personne ce jour.</p>}
      {cle === "nonPlanifies" && lignes.length > 0 && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Personnes inscrites au planning sans case remplie ce jour (onglet « Planning du mois »).</p>}
      {[...parSite.entries()].map(([s, l]) => (
        <div key={s} className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-black text-ls-blue-700"><MapPin className="w-3.5 h-3.5 text-ls-orange-500" />{s} <span className="px-1.5 rounded-full bg-ls-blue-50">{l.length}</span></div>
          {l.sort((a, b) => a.e.nom.localeCompare(b.e.nom, "fr")).map((x) => camions ? (
            <button key={x.immat} onClick={() => onCamion(x.immat)} className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left text-[13px] shadow-sm">
              <b className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] text-white flex items-center gap-1" style={{ background: x.horsSite ? ORANGE : VERT }}><Truck className="w-3 h-3" />{x.immat}</b>
              <span className="min-w-0 flex-1 truncate"><b>{x.e.nom}</b>{x.horsSite ? ` · ${x.code === "V" ? "en voyage" : x.code === "M" ? "maintenance / garage" : "hors de son site"}` : ""}</span>
              {x.habituel && <span className="text-[11px] text-slate-500">habituel : {x.habituel}</span>}
            </button>
          ) : (
            <button key={x.e.cle} onClick={() => (estChauffeurPlanning(x.e) ? onChauffeur(x.e.cle) : onPersonne(x.e.cle))}
              className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left text-[13px] shadow-sm">
              <Avatar nom={x.e.nom} />
              {x.c ? <BadgeCode c={x.c.c} petit /> : <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-black text-amber-900">?</span>}
              <span className="min-w-0 flex-1 truncate"><b>{x.e.nom}</b>{x.e.fonction ? <span className="text-slate-500"> · {x.e.fonction}</span> : null}</span>
              {x.c?.e && <span className="whitespace-nowrap font-mono text-[11px] text-slate-600">{x.c.e}</span>}
            </button>
          ))}
        </div>
      ))}
    </Fenetre>
  );
}
const SANS_SITE_AFFICHE = "Sans site fixe";

/** Liste simple derrière une tuile (onglets Personnel et Présence & repos) : `lignes` = [{ cle, nom, sous, valeur }], rangées par site */
export function FenetreListeTuile({ titre, lignes, unite = "", onLigne, onClose }) {
  const parSite = new Map();
  lignes.forEach((l) => { const s = l.site || SANS_SITE_AFFICHE; if (!parSite.has(s)) parSite.set(s, []); parSite.get(s).push(l); });
  return (
    <Fenetre titre={`${titre} (${lignes.length})`} Icone={Users} onClose={onClose}>
      {!lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Personne.</p>}
      {[...parSite.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([s, l]) => (
        <div key={s} className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-black text-ls-blue-700"><MapPin className="w-3.5 h-3.5 text-ls-orange-500" />{s} <span className="px-1.5 rounded-full bg-ls-blue-50">{l.length}</span></div>
          {l.map((x) => (
            <button key={x.cle} onClick={() => onLigne?.(x.cle)} className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left text-[13px] shadow-sm">
              <Avatar nom={x.nom} />
              <span className="min-w-0 flex-1 truncate"><b>{x.nom}</b>{x.sous ? <span className="text-slate-500"> · {x.sous}</span> : null}</span>
              {x.valeur !== undefined && <b className="whitespace-nowrap tabular-nums">{x.valeur}{unite}</b>}
            </button>
          ))}
        </div>
      ))}
    </Fenetre>
  );
}

function EffectifMinimum({ lignes, jour, onSite }) {
  const t = totalFlotte(lignes);
  const cellule = (r, k, total) => {
    const manque = r.manque[k];
    return <td key={k} className={`border-b border-slate-200 px-2 py-1.5 text-center font-black tabular-nums ${total ? "border-t-2" : ""} ${manque ? "bg-red-50 text-red-700" : "text-green-800"}`}>{r.planifie[k]} / {r.besoin[k]}{manque > 0 && <small className="block text-[10px] font-bold">manque {manque}</small>}</td>;
  };
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="flex items-center gap-2 text-[15px] font-black" style={{ color: MARINE }}><span className="w-8 h-8 rounded-xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shrink-0"><Users className="w-4 h-4" /></span>Effectif minimum par site et de toute la flotte</h3>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-black text-white shadow-sm ${t.sitesSousEffectif ? "bg-red-600" : "bg-green-700"}`}>{t.sitesSousEffectif ? `${t.sitesSousEffectif} site(s) en sous-effectif` : "Tous les sites sont couverts"}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[["Parc actif la veille", `${t.camions} camions · ${t.engins} engins`], ["Effectif minimum de la flotte", `${t.minimum} personnes`], ["Planifiés sur ces postes", `${t.planifies} personnes`], ["Postes minimum non couverts", t.totalManque]].map(([l, x], i) => (
          <div key={l} className="rounded-xl border border-slate-200 border-l-[5px] bg-slate-50 px-2.5 py-2" style={{ borderLeftColor: i === 3 && t.totalManque ? ROUGE : MARINE }}>
            <div className="text-[10.5px] font-black text-slate-500">{l}</div>
            <div className={`text-[17px] font-black tabular-nums ${i === 3 && t.totalManque ? "text-red-700" : ""}`}>{x}</div>
          </div>
        ))}
      </div>
      <p className="text-[12.5px] text-slate-500">Calcul sur les camions et engins en activité la veille ({dateLongue(ajouterJours(jour, -1))}) : au moins 1 chauffeur par camion, 1 opérateur par engin, 1 mécanicien et 1 superviseur par site actif (au moins un camion ou un engin la veille), 1 HSE par site à partir de {SEUIL_HSE} camions ou engins. Chiffres : planifiés le {dateLongue(jour)} / minimum.</p>
      {lignes.length ? (
        <div className="overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[700px] border-separate border-spacing-0 text-[12.5px]">
            <thead><tr className="bg-slate-50">{["Site", "Camions veille", "Engins veille", ...COLONNES.map((c) => c[1])].map((x, i) => <th key={x} className={`border-b border-slate-200 px-2 py-1.5 text-[11px] font-black text-slate-500 ${i ? "text-center" : "text-left"}`}>{x}</th>)}</tr></thead>
            <tbody>
              {lignes.map((r) => (
                <tr key={r.site}>
                  <td className="border-b border-slate-200 px-2 py-1.5"><button className="font-black" style={{ color: MARINE }} onClick={() => onSite(r.site)}>{r.site}</button></td>
                  <td className="border-b border-slate-200 px-2 text-center tabular-nums">{r.camions}</td>
                  <td className="border-b border-slate-200 px-2 text-center tabular-nums">{r.engins}</td>
                  {COLONNES.map(([k]) => cellule(r, k))}
                </tr>
              ))}
              <tr className="bg-slate-50">
                <td className="border-b border-t-2 border-slate-200 px-2 py-1.5 font-black">Toute la flotte</td>
                <td className="border-b border-t-2 border-slate-200 px-2 text-center font-black tabular-nums">{t.camions}</td>
                <td className="border-b border-t-2 border-slate-200 px-2 text-center font-black tabular-nums">{t.engins}</td>
                {COLONNES.map(([k]) => cellule(t, k, true))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun camion ni engin enregistré la veille.</p>}
      <p className="text-[11.5px] text-slate-500">Ligne « Toute la flotte » : somme des sites ; un surplus sur un site ne compense pas un manque sur un autre. Les camions au garage (code M) la veille ne sont pas comptés. Un véhicule utilisé par un opérateur compte comme engin, par un chauffeur comme camion, sauf si le parc précise le type.</p>
    </section>
  );
}

export default function TableauBordPlanning({ plan, personnes, jour, sites, flotte, onChauffeur, onCamion, onPersonne, onSite }) {
  const d = useMemo(() => tableauDuJour(plan, personnes, jour, sites, flotte), [plan, personnes, jour, sites, flotte]);
  const besoins = useMemo(() => besoinsSites(plan, personnes, jour, sites, flotte), [plan, personnes, jour, sites, flotte]);
  const k = d.kpi;
  const [ouvert, setOuvert] = useState(null);
  const tuile = (cle, couleur) => <Tuile libelle={TITRES_DETAIL[cle]} valeur={k[cle]} couleur={couleur} onClick={() => setOuvert(cle)} />;
  const reposDus = personnes.filter((e) => serieA(plan.get(e.cle) || {}, jour) >= MAX_JOURS_AFFILEE);
  const lignesChauffeurs = ({ e, c, camion }) => (
    <div key={e.cle} className="flex items-center gap-2 text-[13px]">
      <Avatar nom={e.nom} />
      <BadgeCode c={c.c} petit />
      <button className="min-w-0 flex-1 mot-entier text-left font-bold" onClick={() => onChauffeur(e.cle)}>{e.nom}</button>
      {camion ? <button onClick={() => onCamion(camion.immat)} className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-black text-white shadow-sm" style={{ background: camion.horsSite ? ORANGE : VERT }}>{camion.immat}{camion.horsSite ? " · hors site" : ""}</button>
        : estTravail(c.c) ? <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">sans camion</span> : null}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {tuile("travail", VERT)}
        {tuile("repos", "#9AA6BC")}
        {tuile("absents", ROUGE)}
        {tuile("nonPlanifies", ORANGE)}
        {tuile("camionsSurSite", VERT)}
        {tuile("camionsHorsSite", ORANGE)}
      </div>
      {ouvert && <DetailTuile cle={ouvert} lignes={d.detail[ouvert]} jour={jour} onClose={() => setOuvert(null)}
        onPersonne={(c) => { setOuvert(null); onPersonne(c); }} onChauffeur={(c) => { setOuvert(null); onChauffeur(c); }} onCamion={(i) => { setOuvert(null); onCamion(i); }} />}
      <EffectifMinimum lignes={besoins} jour={jour} onSite={onSite} />
      {reposDus.length > 0 && <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-start gap-2 shadow-sm"><AlertTriangle className="w-5 h-5 shrink-0 text-amber-500" /><div><b>{reposDus.length} personne(s) à {MAX_JOURS_AFFILEE} jours d'affilée</b> : repos obligatoire le lendemain — {reposDus.slice(0, 8).map((e) => e.nom).join(", ")}{reposDus.length > 8 ? "…" : ""}</div></div>}
      <p className="text-sm text-slate-500">Touchez un chauffeur pour voir son camion, ou un camion pour voir qui le conduit et où il se trouve. La partie camions ne concerne que les chauffeurs.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {d.sites.map((r) => (
          <section key={r.site} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <button onClick={() => onSite(r.site)} className="flex w-full items-center gap-2 bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 px-3 py-2.5 text-left text-white">
              <span className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><MapPin className="w-4 h-4" /></span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-black">{r.site}</span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-black whitespace-nowrap">{r.affectes} affecté(s)</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
            <div className="space-y-2 p-3">
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              {[["J", r.J, CODES_GRILLE.J.libelle], ["N", r.N, CODES_GRILLE.N.libelle], ["V", r.A, "autre activité"], ["R", r.R, "repos / congés"], ["AB", r.AB, "absents"]].filter((x) => x[1]).map(([c, n, l]) => <span key={c} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5"><BadgeCode c={c} petit />{l} : {n}</span>)}
              {r.np > 0 && <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-amber-900">non planifiés : {r.np}</span>}
            </div>
            {r.chauffeurs.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-black text-slate-500">Chauffeurs ({r.chauffeurs.length})</div>
                {r.chauffeurs.slice(0, 12).map(lignesChauffeurs)}
                {r.chauffeurs.length > 12 && <details><summary className="cursor-pointer text-[12px] font-bold" style={{ color: MARINE }}>+ {r.chauffeurs.length - 12} autre(s) chauffeur(s)</summary><div className="mt-1 space-y-1">{r.chauffeurs.slice(12).map(lignesChauffeurs)}</div></details>}
              </div>
            )}
            {r.agents.length > 0 && (
              <details className="text-[13px]">
                <summary className="cursor-pointer text-[11px] font-black text-slate-500">Autres agents ({r.agents.length})</summary>
                <div className="mt-1 space-y-1">{r.agents.map(({ e, c }) => <button key={e.cle} onClick={() => onPersonne(e.cle)} className="flex w-full items-center gap-2 text-left"><Avatar nom={e.nom} /><BadgeCode c={c.c} petit /><span className="truncate"><b>{e.nom}</b> · {e.fonction}</span></button>)}</div>
              </details>
            )}
            </div>
          </section>
        ))}
      </div>
      <h3 className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Camions hors site ({d.horsSite.length})</h3>
      {d.horsSite.length ? (
        <div className="space-y-1.5">
          {d.horsSite.map((t) => (
            <button key={t.immat} onClick={() => onCamion(t.immat)} className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 rounded-2xl border border-slate-200 border-l-[5px] bg-white px-3 py-2.5 text-left text-[13px] shadow-sm" style={{ borderLeftColor: ORANGE }}>
              <b className="whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] text-white flex items-center gap-1" style={{ background: ORANGE }}><Truck className="w-3.5 h-3.5" />{t.immat}</b>
              <span className="min-w-0 truncate"><b>{t.e.nom}</b> · {t.code === "V" ? "en voyage" : t.code === "M" ? "maintenance / garage" : "hors de son site"} · {t.site}</span>
              <span className="text-xs text-slate-500">{t.habituel ? `habituel : ${t.habituel}` : ""} ›</span>
            </button>
          ))}
        </div>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun camion hors site ce jour.</p>}
    </div>
  );
}

const camionDuJour = (plan, personnes, e, c, jour, flotte) => {
  if (!c?.e || !estTravail(c.c)) return null;
  const t = tableauDuJour(plan, personnes, jour, [], flotte);
  return t.sites.flatMap((s) => s.chauffeurs).find((x) => x.e.cle === e.cle)?.camion || null;
};

/** Profil d'un chauffeur : activité et camion du jour, bilan du mois */
export function FicheChauffeur({ e, plan, personnes, jour, flotte, libelleMois, onCamion, onPlanning, onClose }) {
  const cases = plan.get(e.cle) || {}; const c = cases[jour]; const mois = joursDuMois(jour.slice(0, 7));
  const b = bilanPersonne(cases, mois); const camion = camionDuJour(plan, personnes, e, c, jour, flotte);
  return (
    <Fenetre titre={e.nom} onClose={onClose}>
      <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 p-3 text-white shadow-sm">
        <span className="w-11 h-11 rounded-full bg-white/15 border border-white/20 text-sm font-black flex items-center justify-center shrink-0">{initiales(e.nom)}</span>
        <div className="min-w-0"><div className="font-black leading-tight mot-entier">{e.fonction || "—"}</div><div className="flex items-center gap-1 text-xs text-white/80"><MapPin className="w-3 h-3" />{e.site || "aucun site"}</div></div>
      </div>
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-center gap-1 text-[11px] font-black text-slate-500"><CalendarDays className="w-3.5 h-3.5" />Le {dateLongue(jour)}</div>
        {c ? <div className="flex items-center gap-2"><BadgeCode c={c.c} /><b>{CODES_GRILLE[c.c]?.libelle}</b><span>· {siteDeCase(e, c) || "—"}</span></div> : <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Rien de planifié ce jour.</p>}
        {camion && (
          <button onClick={() => onCamion(camion.immat)} className="flex w-full items-center justify-between rounded-xl p-3 text-left text-white shadow-sm" style={{ background: camion.horsSite ? ORANGE : VERT }}>
            <span><b className="flex items-center gap-1.5"><Truck className="w-4 h-4" />{camion.immat}</b><span className="block text-xs">{camion.horsSite ? "Hors site" : "Sur site"}{camion.habituel ? ` (site habituel : ${camion.habituel})` : ""}</span></span><ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm">
        {[["Jours travaillés", b.travail], ["Jours de repos", b.repos], ["Max d'affilée", `${plusLongueSerie(cases, mois)} / ${MAX_JOURS_AFFILEE}`]].map(([l, x]) => <div key={l} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2"><div className="text-[10px] font-black leading-tight text-slate-500">{l}</div><b className="text-lg tabular-nums">{x}</b></div>)}
      </div>
      <div className="text-[11px] font-black text-slate-500">Camions conduits en {libelleMois}</div>
      {camionsDuChauffeur(plan, e, mois).map((x) => (
        <button key={x.immat} onClick={() => onCamion(x.immat)} className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-sm shadow-sm">
          <span className="flex items-center gap-1.5"><Truck className="w-4 h-4 text-ls-blue-600" /><b>{x.immat}</b> · {x.jours} jour(s)</span><span className="text-xs text-slate-500">dernier jour : {dateCourte(x.dernier)} ›</span>
        </button>
      ))}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onPlanning} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><CalendarDays className="w-4 h-4" /> Voir son planning du mois</button>
        <button onClick={onClose} className="py-2.5 rounded-xl border-2 border-slate-200 bg-white font-bold text-sm flex items-center justify-center gap-1.5"><X className="w-4 h-4" /> Fermer</button>
      </div>
    </Fenetre>
  );
}

/** Fiche d'un camion : qui le conduit ce jour, où, et l'historique du mois */
export function FicheCamion({ immat, plan, personnes, jour, flotte, libelleMois, onChauffeur, onClose }) {
  const ceJour = historiqueCamion(plan, personnes, immat, [jour]);
  const histo = historiqueCamion(plan, personnes, immat, joursDuMois(jour.slice(0, 7)));
  const t = useMemo(() => tableauDuJour(plan, personnes, jour, [], flotte), [plan, personnes, jour, flotte]);
  const camions = t.sites.flatMap((s) => s.chauffeurs);
  const habituel = camions.find((x) => x.camion?.immat === immat)?.camion?.habituel || "";
  return (
    <Fenetre titre={`Camion ${immat}`} onClose={onClose}>
      <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 p-3 text-white shadow-sm">
        <span className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
        <div className="min-w-0"><div className="font-black text-lg leading-tight font-mono">{immat}</div><div className="flex items-center gap-1 text-xs text-white/80"><MapPin className="w-3 h-3" />Site habituel : {habituel || "—"}</div></div>
      </div>
      <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-center gap-1 text-[11px] font-black text-slate-500"><CalendarDays className="w-3.5 h-3.5" />Le {dateLongue(jour)}</div>
        {ceJour.length ? ceJour.map(({ e, c, site }) => {
          const hors = camions.find((x) => x.e.cle === e.cle)?.camion?.horsSite;
          return (
            <button key={e.cle} onClick={() => onChauffeur(e.cle)} className="flex w-full items-center gap-2 text-left text-sm">
              <Avatar nom={e.nom} />
              <span className="min-w-0 flex-1"><b>{e.nom}</b> · {CODES_GRILLE[c.c]?.libelle} · {site} <span className="ml-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-black text-white" style={{ background: hors ? ORANGE : VERT }}>{hors ? "hors site" : "sur site"}</span></span><ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          );
        }) : <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun chauffeur planifié ce jour.</p>}
        {ceJour.length > 1 && <p className="text-sm font-bold text-red-700 rounded-xl bg-red-50 px-3 py-2 flex items-start gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />Attention : {ceJour.length} chauffeurs sur ce camion le même jour.</p>}
      </div>
      <div className="text-[11px] font-black text-slate-500">Historique de {libelleMois}</div>
      <div className="space-y-1">
        {histo.map(({ jour: j, e, c, site }) => (
          <div key={`${j}-${e.cle}`} className="flex items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 py-0.5 pl-0.5 pr-2 text-xs font-bold"><i className="inline-grid h-5 min-w-[22px] place-items-center rounded-md text-[10px] font-black not-italic" style={couleurCode(c.c)}>{c.c}</i>{dateCourte(j)}</span>
            <span className="min-w-0 truncate"><b>{e.nom}</b> · {site}</span>
          </div>
        ))}
        {!histo.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Rien ce mois-ci.</p>}
      </div>
    </Fenetre>
  );
}
