// =============================================================
// Grille du planning (dossier RH du 31/10/2026) : une ligne par personne inscrite, regroupée par catégorie, une colonne par
// jour, à la semaine ou au mois, avec les totaux du jour. Seules les gestionnaires saisissent ; les autres consultent. Le
// serveur refuse un 23e jour d'affilée. Onglets Général et Par site ; le décompte de présence est dans PresenceRepos.jsx.
// =============================================================
import React, { useMemo, useState } from "react";
import { CalendarDays, Copy, Download, Share2, Info, Users, Inbox } from "lucide-react";
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import { messageErreur } from "../session";
import { Champ, Fenetre, classeChamp, telechargerCsv } from "../caisse/ui";
import { CODES_GRILLE, EFFACER, MAX_JOURS_AFFILEE, estTravail, nettoyerSaisie, controlerSaisie } from "../../functions/shared/planning/grille.js";
import { JOURS_COURTS, SANS_SITE, abregeSite, dateLongue, enginsEnDouble, jourSemaine, libelleCategorie, lignesGrille, plusLongueSerie, reposDu, siteDeCase, bilanPersonne } from "../../functions/shared/planning/tableau.js";
import { commandePlanning } from "./planning-service";
import { sanctionLe } from "../../functions/shared/rh/sanctions.js";

const OR = "#C99A1A";
export const couleurCode = (c) => ({ background: CODES_GRILLE[c]?.fond, color: CODES_GRILLE[c]?.encre });

/** Case planifiée ou pointée (demande de David du 10/11/2026 : différence nette, aussi sur téléphone).
 *  Pointée et confirmée = couleur pleine ; écart avec le prévu de la RH = contour rouge ;
 *  planifiée par la RH (pas encore pointée) = couleur atténuée, bordure en pointillés. */
export const ROUGE_ECART = "#C8322B";
export const estEcart = (x) => x?.src === "pointage" && !!x.prevu && x.prevu.c !== x.c;
export function styleCase(x) {
  const c = CODES_GRILLE[x?.c];
  if (!c) return {};
  if (x.src === "pointage") return { ...couleurCode(x.c), ...(estEcart(x) ? { outline: `2.5px solid ${ROUGE_ECART}`, outlineOffset: "-2.5px", boxShadow: "inset 0 0 0 4px #fff" } : {}) };
  const fort = c.encre.toLowerCase() === "#fff" ? c.fond : c.encre;
  return { background: `${c.fond}38`, color: fort, outline: `1.5px dashed ${fort}`, outlineOffset: "-3px" };
}
const Exemple = ({ x, children }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5 text-xs font-bold">
    <i className="inline-grid h-6 min-w-[26px] place-items-center rounded-md text-[11px] font-black not-italic" style={styleCase(x)}>{x.c}{x.src === "pointage" ? <sup className="ml-px text-[8px]">{estEcart(x) ? "≠" : "✓"}</sup> : null}</i>{children}
  </span>
);
export const BadgeCode = ({ c, petit }) => <i className={`inline-grid place-items-center rounded-md font-black not-italic ${petit ? "h-5 min-w-[22px] text-[10px]" : "h-6 min-w-[26px] text-[11px]"}`} style={couleurCode(c)}>{c}</i>;

/** Filtre sur une personne : tout le personnel, pour que la recherche réponde même si elle n'est pas encore inscrite */
export function ChoixPersonne({ value, onChange, personnel }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={classeChamp} recherche aria-label="Personne">
      <option value="">Rechercher un nom, une fonction…</option>
      {[...personnel].sort((a, b) => a.nom.localeCompare(b.nom)).map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
    </Select>
  );
}

/** Recherche, catégorie et site */
export function Filtres({ v, maj, personnes, personnel, sites, avecSite = true }) {
  const categories = [...new Set(personnes.map((p) => p.categorie).filter(Boolean))];
  return (
    <div className="grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr] gap-2">
      <div className="col-span-2 md:col-span-1"><ChoixPersonne value={v.q} onChange={(q) => maj({ q })} personnel={personnel} /></div>
      <div className={avecSite ? "" : "col-span-2"}>
        <Select value={v.categorie} onChange={(e) => maj({ categorie: e.target.value })} className={classeChamp} aria-label="Catégorie"><option value="">Toutes catégories</option>{categories.map((c) => <option key={c} value={c}>{libelleCategorie(c)}</option>)}</Select>
      </div>
      {avecSite && <Select value={v.site} onChange={(e) => maj({ site: e.target.value })} className={classeChamp} aria-label="Site"><option value="">Tous les sites</option>{sites.map((s) => <option key={s}>{s}</option>)}<option>{SANS_SITE}</option></Select>}
    </div>
  );
}

function Legende() {
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <summary className="cursor-pointer flex items-center gap-1.5 text-xs font-black text-ls-blue-700"><Info className="w-4 h-4 text-ls-orange-500" />Légende des codes</summary>
      <div className="mt-2 flex flex-wrap gap-1.5">{Object.entries(CODES_GRILLE).map(([k, c]) => <span key={k} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5 text-xs font-bold"><BadgeCode c={k} />{c.libelle}</span>)}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Exemple x={{ c: "J" }}>Planifié par la RH (pas encore pointé)</Exemple>
        <Exemple x={{ c: "J", src: "pointage", prevu: { c: "J" } }}>Pointé et confirmé</Exemple>
        <Exemple x={{ c: "MA", src: "pointage", prevu: { c: "J" } }}>Pointé, différent du prévu</Exemple>
      </div>
      <p className="mt-2 text-xs text-slate-600"><b>Couleur atténuée et pointillés</b> : ce que la RH a planifié. <b>Couleur pleine</b> : ce que le superviseur a pointé et confirmé (✓). <b>Contour rouge</b> et ≠ : le pointage diffère de ce que la RH avait prévu.</p>
      <p className="mt-2 text-xs text-slate-500">Sous le code : le site quand la personne n'est pas sur son site d'affectation. Case cerclée de rouge sans ≠ : même engin attribué deux fois le même jour. ⛔ : plus de {MAX_JOURS_AFFILEE} jours de travail d'affilée.</p>
    </details>
  );
}

export default function GrilleMois({ affichees, plan, jours, semaineAffichee, site = "", gere, onCase, onFiche, onSaisie, onReprise, onPartage, toutes, nomFichier, q, sanctions = [] }) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const doubles = useMemo(() => enginsEnDouble(plan, toutes, jours), [plan, toutes, jours]);
  const groupes = useMemo(() => {
    const m = new Map();
    for (const e of affichees) m.set(e.categorie, [...(m.get(e.categorie) || []), e]);
    return [...m.entries()];
  }, [affichees]);
  const pied = { travail: jours.map(() => 0), conges: jours.map(() => 0), absents: jours.map(() => 0), vides: jours.map(() => 0) };
  let totalTravail = 0; let totalRepos = 0;

  const ligne = (e) => {
    const cases = plan.get(e.cle) || {};
    const b = bilanPersonne(cases, jours); const serie = plusLongueSerie(cases, jours);
    totalTravail += b.travail; totalRepos += b.repos;
    // RH3 : sanction validée par la Direction sur la période affichée (rappel sous le nom, jours en rouge)
    const sanctionsJour = jours.map((j) => sanctionLe(sanctions, e.nom, j));
    const rappel = sanctionsJour.find(Boolean);
    return (
      <tr key={e.cle}>
        <td className="sticky left-0 z-[1] w-[150px] min-w-[150px] max-w-[150px] border-b border-r border-slate-200 bg-white p-0">
          <button onClick={() => onFiche(e.cle)} className="block w-full min-h-[34px] px-2 py-1 text-left">
            <b className="block mot-entier text-xs">{e.nom}</b>
            <span className="block truncate text-[10.5px] text-slate-500">
              {rappel && <em className="font-black not-italic text-red-700">⛔ {rappel.type === "mise_a_pied" ? "Mise à pied" : "Licencié(e)"} · </em>}
              {serie > MAX_JOURS_AFFILEE ? <em className="font-black not-italic text-red-700">⛔ {serie} j d'affilée · </em> : reposDu(cases, jours) ? <em className="font-black not-italic text-orange-700">22 j : repos dû · </em> : null}
              {e.fonction}{e.site && !site ? ` · ${abregeSite(e.site)}` : ""}
            </span>
          </button>
        </td>
        {jours.map((j, i) => {
          const x = cases[j]; const code = CODES_GRILLE[x?.c];
          const s = x ? siteDeCase(e, x) : ""; const ailleurs = !!site && site !== SANS_SITE && !!x && s !== site;
          if (!code) pied.vides[i]++;
          else if (!ailleurs) { if (estTravail(x.c)) pied.travail[i]++; else if (x.c === "AB") pied.absents[i]++; else pied.conges[i]++; }
          const contour = doubles.has(`${e.cle}|${j}`) ? "inset 0 0 0 3px #C8322B" : j === aujourdhui ? `inset 0 0 0 2px ${OR}` : undefined;
          const sanction = sanctionsJour[i];
          const titre = (sanction ? `⛔ ${sanction.libelle} (validée par la Direction) — ` : "") + (code ? `${dateLongue(j)} — ${code.libelle}${s ? ` · ${s}` : ""}${x.e ? ` · ${x.e}` : ""}${x.n ? ` · ${x.n}` : ""}${x.src === "pointage" ? ` · prévu par la RH : ${x.prevu ? CODES_GRILLE[x.prevu.c]?.libelle || x.prevu.c : "rien"}` : ""}` : `${dateLongue(j)} — non planifié`);
          return (
            <td key={j} className="border-b border-slate-200 p-0">
              <button title={titre} onClick={() => onCase(e, j)} style={{ ...(code ? styleCase(x) : {}), ...(sanction ? { background: "#C00000", color: "#FFFFFF" } : {}), opacity: ailleurs ? 0.38 : 1, boxShadow: contour || (code ? styleCase(x).boxShadow : undefined) }}
                className={`flex h-[34px] w-full flex-col items-center justify-center border-l border-slate-200 text-xs font-black leading-none ${jours.length > 7 ? "min-w-[30px]" : "min-w-[36px]"} ${code || sanction ? "" : "text-slate-300"}`}>
                <span>{x?.c || (sanction ? (sanction.type === "mise_a_pied" ? "MP" : "LIC") : "·")}{x?.src === "pointage" && <sup className="ml-px text-[8px]">{x.prevu && x.prevu.c !== x.c ? "≠" : "✓"}</sup>}</span>{code && s && (s !== e.site || ailleurs) && <small className="text-[8.5px] font-bold">{abregeSite(s)}</small>}
              </button>
            </td>
          );
        })}
        <td className="border-b border-l-2 border-slate-200 px-1.5 text-center font-black tabular-nums">{b.travail}</td>
        <td className="border-b border-slate-200 px-1.5 text-center font-black tabular-nums">{b.repos}</td>
      </tr>
    );
  };
  const corps = groupes.flatMap(([categorie, liste]) => [
    <tr key={`g-${categorie}`}><td colSpan={jours.length + 3} className="bg-ls-blue-50"><div className="sticky left-0 inline-block px-2 py-1 text-[11px] font-black text-ls-blue-800">{libelleCategorie(categorie)} · {liste.length}</div></td></tr>,
    ...liste.map(ligne),
  ]);
  const totalJour = (libelle, valeurs, rouge, fin = ["", ""]) => (
    <tr>
      <td className="sticky left-0 border-t-2 border-slate-200 bg-white px-2 py-1 text-[11px] font-black">{libelle}</td>
      {valeurs.map((n, i) => <td key={i} className={`border-t-2 border-slate-200 bg-white py-1 text-center text-[11px] font-black tabular-nums ${rouge && n ? "text-red-700" : ""}`}>{n || "·"}</td>)}
      {fin.map((x, i) => <td key={i} className={`border-t-2 border-slate-200 bg-white px-1.5 py-1 text-center text-[11px] font-black tabular-nums ${i ? "" : "border-l-2"}`}>{x}</td>)}
    </tr>
  );

  return (
    <div className="space-y-3">
      {gere && (
        <div className="flex flex-wrap gap-2">
          <button onClick={onSaisie} disabled={!affichees.length} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center gap-1.5 shadow-md"><CalendarDays className="w-4 h-4" /> Saisie groupée</button>
          {semaineAffichee && <button onClick={onReprise} disabled={!affichees.length} className="px-4 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-slate-800 font-bold text-sm flex items-center gap-1.5"><Copy className="w-4 h-4" /> Reprendre sem. précédente</button>}
        </div>
      )}
      <Legende />
      {!affichees.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">{q ? `${q} n'est pas encore inscrit(e) au planning (onglet « Personnel »).` : "Personne avec ces filtres. Inscrivez d'abord les personnes au planning (onglet « Personnel »)."}</p> : (<>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-ls-blue-50 px-3 py-1 text-xs font-bold text-ls-blue-800"><Users className="w-3.5 h-3.5" />{affichees.length} personne(s) affichée(s){site ? ` · ${site}` : ""}</p>
        <div className="max-h-[72vh] overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-[3] border-b border-r border-slate-200 bg-white px-2 py-1 text-left">Personne</th>
                {jours.map((j) => {
                  const w = jourSemaine(j);
                  return <th key={j} className={`sticky top-0 z-[2] border-b border-slate-200 px-px py-1 text-[11px] font-black leading-tight text-slate-500 ${w === 0 || w === 6 ? "bg-slate-100" : "bg-white"}`}>{JOURS_COURTS[w]}<b className="block text-[13px]" style={{ color: j === aujourdhui ? OR : "#15213A" }}>{j.slice(8)}</b></th>;
                })}
                {["Trav.", "Repos"].map((x, i) => <th key={x} className={`sticky top-0 z-[2] border-b border-slate-200 bg-white px-1.5 py-1 text-[11px] font-black text-slate-500 ${i ? "" : "border-l-2"}`}>{x}</th>)}
              </tr>
            </thead>
            <tbody>{corps}</tbody>
            <tfoot className="sticky bottom-0">
              {totalJour("Au travail", pied.travail, false, [totalTravail, totalRepos])}
              {totalJour("Repos / congés", pied.conges)}
              {totalJour("Absents", pied.absents, true)}
              {totalJour("Non planifiés", pied.vides, true)}
            </tfoot>
          </table>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => telechargerCsv(nomFichier, lignesGrille(plan, affichees, jours))} className="px-4 py-2.5 rounded-xl border-2 border-slate-200 bg-white font-bold text-sm flex items-center gap-1.5 shadow-sm"><Download className="w-4 h-4" /> Exporter (CSV)</button>
          {onPartage && <button onClick={onPartage} className="px-4 py-2.5 rounded-xl border-2 border-slate-200 bg-white font-bold text-sm flex items-center gap-1.5 shadow-sm"><Share2 className="w-4 h-4" /> Partager le planning du site</button>}
        </div>
      </>)}
    </div>
  );
}

/** Choix du code par boutons de couleur */
function ChoixCode({ value, onChange }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(98px,1fr))] gap-1.5">
      {Object.entries(CODES_GRILLE).map(([k, c]) => (
        <button key={k} type="button" onClick={() => onChange(k)} style={{ ...couleurCode(k), outline: value === k ? "3px solid #0f172a" : "none", outlineOffset: "-3px" }}
          className="flex flex-col items-center gap-0.5 rounded-xl px-1.5 py-2 text-[12.5px] font-black leading-tight shadow-sm">{k}<span className="text-[10.5px] font-bold">{c.libelle}</span></button>
      ))}
    </div>
  );
}

function RefusVingtTrois({ refus, envoi, onPlacer, onFermer }) {
  return (
    <div className="rounded-xl border-2 border-red-300 bg-red-50 p-2.5 text-sm text-red-900">
      <b>Refusé : plus de {MAX_JOURS_AFFILEE} jours de travail d'affilée</b>
      <p className="text-xs mt-1">Aucun salarié ne doit travailler plus de {MAX_JOURS_AFFILEE} jours d'affilée. Cette saisie dépasserait la limite pour {refus.length} personne(s) :</p>
      <ul className="my-1 text-xs">{refus.slice(0, 10).map((x) => <li key={x.nom}><b>{x.nom}</b> : {JOURS_COURTS[jourSemaine(x.date)]} {x.date.slice(8)}/{x.date.slice(5, 7)} serait le 23e jour</li>)}</ul>
      {refus.length > 10 && <div className="text-xs">et {refus.length - 10} autre(s).</div>}
      <p className="text-xs">« Placer les repos obligatoires » met un jour de repos (R) à chacune de ces dates, puis enregistre le reste de la saisie.</p>
      <div className="grid grid-cols-2 gap-2 mt-2">
        <button disabled={envoi} onClick={onPlacer} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm">Placer les repos obligatoires et enregistrer</button>
        <button onClick={onFermer} className="py-2.5 rounded-xl border-2 border-slate-300 bg-white text-slate-800 font-bold text-sm">Fermer</button>
      </div>
    </div>
  );
}

export function FenetreSaisie({ depart, rangees, sites, flotte, onToast, onClose }) {
  const seul = !!depart.nom;
  const [v, setV] = useState({ code: "J", site: "", note: "", engin: "", ...depart, ecraser: true });
  const [rotation, setRotation] = useState(false);
  const [rot, setRot] = useState({ travail: 21, repos: 7 });
  const [refus, setRefus] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const donnees = { ...v, rotation: rotation ? rot : null };
  const erreur = controlerSaisie(nettoyerSaisie(donnees));
  const enginsProposes = v.engin && !flotte.some((x) => x.immat === v.engin) ? [{ immat: v.engin }, ...flotte] : flotte;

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
        <Champ label="Personnes (une, plusieurs ou toutes)" requis>
          <ListeCoches options={rangees.map((r) => ({ valeur: r.cle, libelle: `${r.nom}${r.site ? ` — ${r.site}` : ""}` }))} valeurs={v.cles} onChange={(cles) => setV({ ...v, cles })} vide="Rechercher et cocher…" className={classeChamp} />
        </Champ>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Du" requis><input type="date" value={v.du} onChange={(e) => setV({ ...v, du: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Au" requis><input type="date" value={v.au} min={v.du} onChange={(e) => setV({ ...v, au: e.target.value })} className={classeChamp} /></Champ>
      </div>
      <ChoixCode value={v.code} onChange={(code) => setV({ ...v, code })} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.code === EFFACER} onChange={(e) => setV({ ...v, code: e.target.checked ? EFFACER : "J" })} className="w-5 h-5" /> Effacer ces jours</label>
      {v.code !== EFFACER && (<>
        <Champ label="Site (vide = site d'affectation)">
          <Select value={v.site} onChange={(e) => setV({ ...v, site: e.target.value })} className={classeChamp}><option value="">Site d'affectation</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select>
        </Champ>
        {seul && estTravail(v.code) && (
          <Champ label="Camion / engin">
            <Select value={v.engin} onChange={(e) => setV({ ...v, engin: e.target.value })} className={classeChamp} recherche><option value="">Aucun</option>{enginsProposes.map((x) => <option key={x.immat} value={x.immat}>{x.immat}</option>)}</Select>
          </Champ>
        )}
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
      {refus ? <RefusVingtTrois refus={refus} envoi={envoi} onPlacer={() => go(true)} onFermer={() => setRefus(null)} />
        : <button disabled={envoi || !!erreur} onClick={() => go(false)} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Enregistrement…" : "Enregistrer"}</button>}
    </Fenetre>
  );
}

/** Reprise de la semaine précédente : seuls les jours vides sont remplis */
export function FenetreReprise({ cles, lundi, onToast, onClose }) {
  const [refus, setRefus] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const go = async (placerRepos) => {
    setEnvoi(true);
    try {
      const r = await commandePlanning("reprendreSemainePlanning", { cles, lundi, placerRepos });
      if (r.refus?.length) { setRefus(r.refus); setEnvoi(false); return; }
      onToast(r.reprises ? `✅ ${r.reprises} journée(s) reprise(s)` : "Rien à reprendre : jours déjà remplis ou semaine précédente vide");
      onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Reprendre la semaine précédente" onClose={onClose}>
      <p className="text-sm text-slate-600">Les jours vides de la semaine du {dateLongue(lundi)} seront remplis comme la semaine d'avant, pour {cles.length} personne(s). Les jours déjà planifiés ne changent pas.</p>
      {refus ? <RefusVingtTrois refus={refus} envoi={envoi} onPlacer={() => go(true)} onFermer={onClose} />
        : <button disabled={envoi} onClick={() => go(false)} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Enregistrement…" : "Reprendre"}</button>}
    </Fenetre>
  );
}

/** Détail d'une case en consultation */
export function FenetreCase({ e, jour, x, onClose, sanction }) {
  return (
    <Fenetre titre={`${e.nom} — ${dateLongue(jour)}`} Icone={CalendarDays} onClose={onClose}>
      {sanction && (
        <div className="mb-2 rounded-xl border-2 border-red-600 bg-red-50 p-2 text-sm text-red-800">
          <div className="font-black">⛔ {sanction.libelle}</div>
          <div className="text-xs">Sanction validée par la Direction. {sanction.type === "mise_a_pied" ? "La personne ne doit pas travailler ce jour-là." : "La personne ne fait plus partie du personnel."}</div>
        </div>
      )}
      {x ? (
        <div className="space-y-1 text-sm">
          <div className="flex items-center gap-1.5 font-bold rounded-xl bg-slate-50 border border-slate-200 p-2"><BadgeCode c={x.c} />{CODES_GRILLE[x.c]?.libelle}</div>
          <div>Site : <b>{siteDeCase(e, x) || "—"}</b></div>
          <div>Camion / engin : <b>{x.e || "—"}</b></div>
          <div>Note : {x.n || "—"}</div>
          {x.src === "pointage" && <div className="text-xs font-bold text-ls-blue-700">Pointage confirmé par le superviseur.</div>}
          {x.src === "pointage" && <div className="text-xs text-slate-600">Prévu par la RH : {x.prevu ? `${CODES_GRILLE[x.prevu.c]?.libelle || x.prevu.c}${x.prevu.s ? ` · ${x.prevu.s}` : ""}` : "rien"}</div>}
        </div>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Rien de planifié ce jour.</p>}
    </Fenetre>
  );
}
