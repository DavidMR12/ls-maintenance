// =============================================================
// Planning individuel (dossier RH du 31/10/2026) : calendrier du mois, repos, plus longue série, détail et partage WhatsApp ;
// décompte de présence du mois pour la paie ; effectif du jour par site ; choix de son nom pour « Mon planning ».
// =============================================================
import React, { useState } from "react";
import { Copy, Download, MessageCircle } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { Champ, Fenetre, classeChamp } from "../caisse/ui";
import { CODES_GRILLE, MAX_JOURS_AFFILEE, csvPresence, estTravail, syntheseMois, joursDuMois } from "../../functions/shared/planning/grille.js";
import { abregeSite, bilanPersonne, dateCourte, dateLongue, effectifsParSite, jourSemaine, lienWhatsApp, periodes, plusLongueSerie, siteDeCase } from "../../functions/shared/planning/tableau.js";
import { BadgeCode, couleurCode } from "./GrilleMois";
import { Tuile, FenetreListeTuile } from "./TableauBordPlanning";

const OR = "#C99A1A"; const ROUGE = "#C8322B";

export function FichePersonne({ e, plan, mois, gere, onRetour, onPasMoi, onCase, onPartage }) {
  const jours = joursDuMois(mois); const cases = plan.get(e.cle) || {}; const aujourdhui = new Date().toISOString().slice(0, 10);
  const b = bilanPersonne(cases, jours); const serie = plusLongueSerie(cases, jours); const liste = periodes(plan, e, jours);
  const planifies = jours.length - b.nonPlanifies;
  return (
    <div className="space-y-3 max-w-xl mx-auto">
      {onRetour && <button onClick={onRetour} className="font-black text-ls-blue-800">‹ Retour</button>}
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-start gap-2">
          <div className="flex-1"><div className="text-[17px] font-black">{e.nom}</div><div className="text-slate-500">{e.fonction}</div></div>
          {onPasMoi && <button onClick={onPasMoi} className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold">Ce n'est pas moi</button>}
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {[["Site d'affectation", e.site || "Sans site fixe"], ["Téléphone", e.tel || "—"], ["Jours au travail", b.travail], ["Jours de repos", `${b.repos}${b.conge ? ` · ${b.conge} congé(s)` : ""}`], ["Jours d'affilée (max)", `${serie} / ${MAX_JOURS_AFFILEE}`], ["Jours planifiés", `${planifies} / ${jours.length}`]].map(([l, x]) => (
            <div key={l}><div className="text-[11px] font-black uppercase text-slate-500">{l}</div><div className={`font-semibold tabular-nums ${l.startsWith("Jours d'affilée") && serie > MAX_JOURS_AFFILEE ? "text-red-700" : ""}`}>{x}</div></div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">{Object.keys(CODES_GRILLE).filter((k) => b.parCode[k]).map((k) => <span key={k} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 py-0.5 pl-0.5 pr-2 text-xs font-bold"><BadgeCode c={k} />{CODES_GRILLE[k].libelle} : {b.parCode[k]}</span>)}</div>
      </section>
      <div className="grid grid-cols-7 gap-1">
        {["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((x) => <div key={x} className="text-center text-[11px] font-black uppercase text-slate-500">{x}</div>)}
        {Array.from({ length: (jourSemaine(jours[0]) + 6) % 7 }, (_, i) => <div key={i} />)}
        {jours.map((j) => {
          const x = cases[j]; const s = x ? siteDeCase(e, x) : "";
          return (
            <button key={j} onClick={() => onCase(e, j)} style={{ ...(x ? couleurCode(x.c) : { background: "#fff", color: "#15213A" }), outline: j === aujourdhui ? `2px solid ${OR}` : "none", outlineOffset: 1 }}
              className="flex min-h-[56px] flex-col items-center justify-center gap-px rounded-lg border border-slate-200 p-0.5 text-[11px]">
              <span className="font-bold opacity-80">{Number(j.slice(8))}</span>
              <span className="text-[15px] font-black">{x?.c || ""}</span>
              {x && s && estTravail(x.c) && <span className="max-w-full truncate text-[9px] font-bold">{abregeSite(s)}</span>}
            </button>
          );
        })}
      </div>
      <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">Détail du mois</h3>
      {liste.length ? (
        <div className="space-y-1.5">
          {liste.map((p) => (
            <div key={p.du} className="grid grid-cols-[auto_1fr] items-center gap-2.5 text-[13.5px]">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 py-0.5 pl-0.5 pr-2 text-xs font-bold"><BadgeCode c={p.c.c} />{p.du === p.au ? dateCourte(p.du) : `${dateCourte(p.du)} → ${dateCourte(p.au)}`}</span>
              <span>{CODES_GRILLE[p.c.c]?.libelle}{p.site && <> · <b>{p.site}</b></>}{p.c.e && ` · ${p.c.e}`}{p.c.n && <span className="text-slate-500"> · {p.c.n}</span>}</span>
            </div>
          ))}
        </div>
      ) : <p className="text-sm text-slate-500">Rien n'est encore planifié ce mois-ci.</p>}
      <button onClick={() => onPartage(e)} className="w-full py-2.5 rounded-xl bg-green-700 text-white font-bold text-sm flex items-center justify-center gap-1.5"><MessageCircle className="w-4 h-4" /> Envoyer ce planning (WhatsApp)</button>
      {gere && <p className="text-sm text-slate-500">Touchez un jour du calendrier pour le modifier.</p>}
    </div>
  );
}

/** Premier affichage de « Mon planning » quand le compte ne correspond à personne d'inscrit */
export function ChoixMonNom({ personnes, onChoix }) {
  const [v, setV] = useState("");
  return (
    <div className="space-y-2 max-w-xl mx-auto">
      <div className="rounded-xl bg-blue-50 p-3 text-sm">Choisissez votre nom pour voir votre planning. Ce choix est gardé sur ce téléphone.</div>
      <Champ label="Votre nom">
        <Select value={v} onChange={(e) => { setV(e.target.value); if (e.target.value) onChoix(e.target.value); }} className={classeChamp} recherche>
          <option value="">Choisir…</option>
          {[...personnes].sort((a, b) => a.nom.localeCompare(b.nom)).map((p) => <option key={p.cle} value={p.cle}>{p.nom}{p.fonction ? ` — ${p.fonction}` : ""}</option>)}
        </Select>
      </Champ>
      {!personnes.length && <p className="text-sm text-slate-500">Personne n'est encore inscrit au planning.</p>}
    </div>
  );
}

/** Texte prêt à envoyer sur WhatsApp, ou à copier */
export function FenetrePartage({ texte, tel, onToast, onClose }) {
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); onToast("✅ Texte copié"); } catch { onToast("❌ Copie impossible sur cet appareil", "err"); }
  };
  return (
    <Fenetre titre="Partager le planning" onClose={onClose}>
      <textarea readOnly value={texte} rows={10} className={classeChamp} />
      <div className="grid grid-cols-2 gap-2">
        <a href={lienWhatsApp(tel, texte)} target="_blank" rel="noreferrer" className="py-2.5 rounded-lg bg-green-700 text-white font-bold text-sm flex items-center justify-center gap-1.5"><MessageCircle className="w-4 h-4" /> WhatsApp</a>
        <button onClick={copier} className="py-2.5 rounded-lg border-2 border-slate-300 font-bold text-sm flex items-center justify-center gap-1.5"><Copy className="w-4 h-4" /> Copier</button>
      </div>
    </Fenetre>
  );
}

/** Effectif du jour par site ; toucher un site affiche son planning */
export function EffectifSites({ plan, personnes, jour, sites, site, onSite }) {
  const lignes = effectifsParSite(plan, personnes, jour, sites).filter((r) => r.affectes || r.J + r.N + r.A + r.R);
  const gabarit = "grid grid-cols-[1fr_repeat(4,44px)] gap-1.5";
  return (
    <div className="space-y-1.5">
      <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">Effectif du {dateLongue(jour)} par site</h3>
      <div className={`${gabarit} px-2.5 text-[11px] font-black uppercase text-slate-500`}><span>Site</span>{["Jour", "Nuit", "Autre", "Repos"].map((x) => <b key={x} className="text-center">{x}</b>)}</div>
      {lignes.map((r) => (
        <button key={r.site} onClick={() => onSite(r.site)} className={`${gabarit} w-full items-center rounded-xl border px-2.5 py-2 text-left text-[13px] ${site === r.site ? "border-ls-blue-700 bg-blue-50" : "border-slate-200 bg-white"}`}>
          <span className="min-w-0"><span className="block truncate font-black">{r.site}</span><span className="block text-[11px] text-slate-500">{r.affectes} affecté(s)</span></span>
          {[r.J, r.N, r.A, r.R].map((n, i) => <b key={i} className="text-center tabular-nums">{n || "·"}</b>)}
        </button>
      ))}
      {!lignes.length && <p className="text-sm text-slate-500">Personne n'est inscrit au planning.</p>}
    </div>
  );
}

/** Jours de présence et de repos du mois (base de la paie) */
export function PresenceRepos({ rangees, plan, mois, onFiche, onExporter, q }) {
  const lignes = rangees.map((e) => {
    const cases = plan.get(e.cle) || {};
    return { ...e, s: syntheseMois(cases, mois, e.site), serie: plusLongueSerie(cases, joursDuMois(mois)) };
  });
  const somme = (k) => lignes.reduce((t, l) => t + l.s[k], 0);
  const tropLongues = lignes.filter((l) => l.serie > MAX_JOURS_AFFILEE).length;
  // Tuiles cliquables (Direction, 04/11/2026) : personnes concernées avec leur nombre de jours du mois
  const [ouvert, setOuvert] = useState(null);
  const absences = (s) => s.conge + s.permission + s.maladie + s.absence;
  const TUILES = {
    presence: { titre: "Jours de présence", valeur: (l) => l.s.presence },
    repos: { titre: "Jours de repos", valeur: (l) => l.s.repos },
    absences: { titre: "Congés, maladie, absences", valeur: (l) => absences(l.s),
      sous: (l) => [["conge", "congé"], ["permission", "permission"], ["maladie", "maladie"], ["absence", "absence"]].filter(([k]) => l.s[k]).map(([k, n]) => `${l.s[k]} ${n}`).join(", ") },
    serie: { titre: `Plus de ${MAX_JOURS_AFFILEE} j d'affilée`, valeur: (l) => (l.serie > MAX_JOURS_AFFILEE ? l.serie : 0) },
  };
  const detail = ouvert ? lignes.filter((l) => TUILES[ouvert].valeur(l) > 0).sort((a, b) => TUILES[ouvert].valeur(b) - TUILES[ouvert].valeur(a) || a.nom.localeCompare(b.nom, "fr"))
    .map((l) => ({ cle: l.cle, nom: l.nom, site: l.site, sous: TUILES[ouvert].sous?.(l) || l.fonction, valeur: TUILES[ouvert].valeur(l) })) : [];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tuile libelle="Jours de présence" valeur={somme("presence")} onClick={() => setOuvert("presence")} />
        <Tuile libelle="Jours de repos" valeur={somme("repos")} onClick={() => setOuvert("repos")} />
        <Tuile libelle="Congés, maladie, absences" valeur={somme("conge") + somme("permission") + somme("maladie") + somme("absence")} onClick={() => setOuvert("absences")} />
        <Tuile libelle={`Plus de ${MAX_JOURS_AFFILEE} j d'affilée`} valeur={tropLongues} couleur={tropLongues ? ROUGE : undefined} rouge={tropLongues > 0} onClick={() => setOuvert("serie")} />
      </div>
      {ouvert && <FenetreListeTuile titre={`${TUILES[ouvert].titre} — ${mois.split("-").reverse().join("/")}`} lignes={detail} unite=" j"
        onClose={() => setOuvert(null)} onLigne={(c) => { setOuvert(null); onFiche(c); }} />}
      <Tableau lignes={lignes} cle={(r) => r.cle} onLigne={(r) => onFiche(r.cle)} vide={q ? `${q} n'est pas encore inscrit(e) au planning.` : "Personne dans cette liste."} largeurMin={760}
        colonnes={[
          { titre: "Personne", rendu: (r) => <div><b className="block">{r.nom}</b><span className="text-[11px] text-slate-500">{r.fonction}{r.site ? ` · ${r.site}` : ""}</span></div> },
          { titre: "Trav.", rendu: (r) => r.s.presence || "·" }, { titre: "Repos", rendu: (r) => r.s.repos || "·" }, { titre: "Congés", rendu: (r) => r.s.conge || "·" },
          { titre: "Perm.", rendu: (r) => r.s.permission || "·" }, { titre: "Mal.", rendu: (r) => r.s.maladie || "·" },
          { titre: "Abs.", rendu: (r) => (r.s.absence ? <b className="text-red-700">{r.s.absence}</b> : "·") },
          { titre: "Non planifiés", rendu: (r) => r.s.nonPlanifies || "·" },
          { titre: "Max d'affilée", rendu: (r) => <b className={r.serie > MAX_JOURS_AFFILEE ? "text-red-700" : r.serie === MAX_JOURS_AFFILEE ? "text-orange-700" : ""}>{r.serie || "·"}</b> },
        ]} />
      <button onClick={() => onExporter(csvPresence(lignes.map((l) => ({ ...l, poste: l.fonction }))))} disabled={!lignes.length} className="px-4 py-2.5 rounded-xl bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-sm flex items-center gap-1.5"><Download className="w-4 h-4" /> Exporter pour la paie (CSV)</button>
    </div>
  );
}
