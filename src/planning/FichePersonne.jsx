// =============================================================
// Planning individuel (dossier RH du 31/10/2026) : calendrier du mois, repos, plus longue série, détail et partage WhatsApp ;
// décompte de présence du mois pour la paie ; effectif du jour par site ; choix de son nom pour « Mon planning ».
// =============================================================
import React, { useEffect, useState } from "react";
import { Copy, Download, MessageCircle, ChevronLeft, MapPin, Phone, UserRound, Info, Inbox } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { Champ, Fenetre, classeChamp } from "../caisse/ui";
import { CODES_GRILLE, MAX_JOURS_AFFILEE, csvPresence, estTravail, syntheseMois, joursDuMois } from "../../functions/shared/planning/grille.js";
import { abregeSite, bilanPersonne, dateCourte, dateLongue, effectifsParSite, jourSemaine, lienWhatsApp, periodes, plusLongueSerie, siteDeCase } from "../../functions/shared/planning/tableau.js";
import { BadgeCode, styleCase, estEcart } from "./GrilleMois";
import { Tuile, FenetreListeTuile } from "./TableauBordPlanning";
import { commandePlanning, suivreSynthesePaie } from "./planning-service";
import { messageErreur } from "../session";
import { peutArreter, periodePaie, csvSynthesePaie } from "../../functions/shared/planning/paie.js";

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const OR = "#C99A1A"; const ROUGE = "#C8322B";

export function FichePersonne({ e, plan, mois, gere, onRetour, onPasMoi, onCase, onPartage }) {
  const jours = joursDuMois(mois); const cases = plan.get(e.cle) || {}; const aujourdhui = new Date().toISOString().slice(0, 10);
  const b = bilanPersonne(cases, jours); const serie = plusLongueSerie(cases, jours); const liste = periodes(plan, e, jours);
  const planifies = jours.length - b.nonPlanifies;
  return (
    <div className="space-y-3 max-w-xl mx-auto">
      {onRetour && <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Retour</button>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-3 bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 p-3 text-white">
          <span className="w-12 h-12 rounded-full bg-white/15 border border-white/20 text-base font-black flex items-center justify-center shrink-0">{initiales(e.nom)}</span>
          <div className="min-w-0 flex-1"><div className="text-[17px] font-black leading-tight break-words">{e.nom}</div><div className="text-xs text-white/80">{e.fonction}</div></div>
          {onPasMoi && <button onClick={onPasMoi} className="px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-xs font-bold shrink-0">Ce n'est pas moi</button>}
        </div>
        <div className="space-y-2 p-3">
        <div className="flex flex-wrap gap-1.5 text-xs font-bold">
          <span className="inline-flex items-center gap-1 rounded-full bg-ls-blue-50 px-2.5 py-1 text-ls-blue-800"><MapPin className="w-3.5 h-3.5" />{e.site || "Sans site fixe"}</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-700"><Phone className="w-3.5 h-3.5" />{e.tel || "—"}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          {[["Jours au travail", b.travail], ["Jours de repos", `${b.repos}${b.conge ? ` · ${b.conge} congé(s)` : ""}`], ["Jours d'affilée (max)", `${serie} / ${MAX_JOURS_AFFILEE}`], ["Jours planifiés", `${planifies} / ${jours.length}`]].map(([l, x]) => (
            <div key={l} className={`rounded-xl border px-2.5 py-2 ${l.startsWith("Jours d'affilée") && serie > MAX_JOURS_AFFILEE ? "border-red-200 bg-red-50" : "border-slate-200 bg-slate-50"}`}><div className="text-[10px] font-black leading-tight text-slate-500">{l}</div><div className={`text-base font-black tabular-nums ${l.startsWith("Jours d'affilée") && serie > MAX_JOURS_AFFILEE ? "text-red-700" : "text-slate-900"}`}>{x}</div></div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">{Object.keys(CODES_GRILLE).filter((k) => b.parCode[k]).map((k) => <span key={k} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5 text-xs font-bold"><BadgeCode c={k} />{CODES_GRILLE[k].libelle} : {b.parCode[k]}</span>)}</div>
        </div>
      </section>
      <div className="grid grid-cols-7 gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((x) => <div key={x} className="text-center text-[11px] font-black text-slate-500">{x}</div>)}
        {Array.from({ length: (jourSemaine(jours[0]) + 6) % 7 }, (_, i) => <div key={i} />)}
        {jours.map((j) => {
          const x = cases[j]; const s = x ? siteDeCase(e, x) : "";
          return (
            <button key={j} onClick={() => onCase(e, j)} style={{ ...(x ? styleCase(x) : { background: "#fff", color: "#15213A" }), ...(j === aujourdhui ? { boxShadow: [`0 0 0 2px ${OR}`, x && styleCase(x).boxShadow].filter(Boolean).join(", ") } : {}) }}
              className="flex min-h-[56px] flex-col items-center justify-center gap-px rounded-xl border border-slate-200 p-0.5 text-[11px] shadow-sm">
              <span className="font-bold opacity-80">{Number(j.slice(8))}</span>
              <span className="text-[15px] font-black">{x?.c || ""}{x?.src === "pointage" && <sup className="ml-px text-[9px]">{estEcart(x) ? "≠" : "✓"}</sup>}</span>
              {x && s && estTravail(x.c) && <span className="max-w-full truncate text-[9px] font-bold">{abregeSite(s)}</span>}
            </button>
          );
        })}
      </div>
      <h3 className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Détail du mois</h3>
      {liste.length ? (
        <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          {liste.map((p) => (
            <div key={p.du} className="grid grid-cols-[auto_1fr] items-center gap-2.5 text-[13.5px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2 text-xs font-bold"><BadgeCode c={p.c.c} />{p.du === p.au ? dateCourte(p.du) : `${dateCourte(p.du)} → ${dateCourte(p.au)}`}</span>
              <span>{CODES_GRILLE[p.c.c]?.libelle}{p.site && <> · <b>{p.site}</b></>}{p.c.e && ` · ${p.c.e}`}{p.c.n && <span className="text-slate-500"> · {p.c.n}</span>}</span>
            </div>
          ))}
        </div>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Rien n'est encore planifié ce mois-ci.</p>}
      <button onClick={() => onPartage(e)} className="w-full py-3 rounded-xl bg-gradient-to-r from-green-700 to-green-600 text-white font-black text-sm flex items-center justify-center gap-1.5 shadow-md"><MessageCircle className="w-4 h-4" /> Envoyer ce planning (WhatsApp)</button>
      {gere && <p className="text-sm text-slate-500">Touchez un jour du calendrier pour le modifier.</p>}
    </div>
  );
}

/** Premier affichage de « Mon planning » quand le compte ne correspond à personne d'inscrit */
export function ChoixMonNom({ personnes, onChoix }) {
  const [v, setV] = useState("");
  return (
    <div className="space-y-2 max-w-xl mx-auto">
      <div className="rounded-2xl border border-ls-blue-100 bg-ls-blue-50 p-3 text-sm text-ls-blue-900 flex items-start gap-2"><UserRound className="w-5 h-5 shrink-0 text-ls-blue-600" /><span>Choisissez votre nom pour voir votre planning. Ce choix est gardé sur ce téléphone.</span></div>
      <Champ label="Votre nom">
        <Select value={v} onChange={(e) => { setV(e.target.value); if (e.target.value) onChoix(e.target.value); }} className={classeChamp} recherche>
          <option value="">Choisir…</option>
          {[...personnes].sort((a, b) => a.nom.localeCompare(b.nom)).map((p) => <option key={p.cle} value={p.cle}>{p.nom}{p.fonction ? ` — ${p.fonction}` : ""}</option>)}
        </Select>
      </Champ>
      {!personnes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Personne n'est encore inscrit au planning.</p>}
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
        <a href={lienWhatsApp(tel, texte)} target="_blank" rel="noreferrer" className="py-3 rounded-xl bg-gradient-to-r from-green-700 to-green-600 text-white font-black text-sm flex items-center justify-center gap-1.5 shadow-md"><MessageCircle className="w-4 h-4" /> WhatsApp</a>
        <button onClick={copier} className="py-3 rounded-xl border-2 border-slate-200 bg-white font-bold text-sm flex items-center justify-center gap-1.5"><Copy className="w-4 h-4" /> Copier</button>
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
      <h3 className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Effectif du {dateLongue(jour)} par site</h3>
      <div className={`${gabarit} px-2.5 text-[11px] font-black text-slate-500`}><span>Site</span>{["Jour", "Nuit", "Autre", "Repos"].map((x) => <b key={x} className="text-center">{x}</b>)}</div>
      {lignes.map((r) => (
        <button key={r.site} onClick={() => onSite(r.site)} className={`${gabarit} w-full items-center rounded-2xl border-2 px-2.5 py-2 text-left text-[13px] shadow-sm ${site === r.site ? "border-ls-orange-500 bg-ls-orange-50/40" : "border-slate-200 bg-white"}`}>
          <span className="min-w-0"><span className="flex items-center gap-1 truncate font-black"><MapPin className={`w-3.5 h-3.5 shrink-0 ${site === r.site ? "text-ls-orange-500" : "text-ls-blue-600"}`} />{r.site}</span><span className="block text-[11px] text-slate-500">{r.affectes} affecté(s)</span></span>
          {[r.J, r.N, r.A, r.R].map((n, i) => <b key={i} className="text-center tabular-nums">{n || "·"}</b>)}
        </button>
      ))}
      {!lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Personne n'est inscrit au planning.</p>}
    </div>
  );
}

/** Jours de présence et de repos du mois (base de la paie) */
/** Synthèse de paie arrêtée la veille de la paie (option B, 10/11/2026) : bandeau, arrêt, export du fichier arrêté */
function SynthesePaie({ mois, gere, onExporter, onToast }) {
  const [syn, setSyn] = useState(null);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { setSyn(null); return suivreSynthesePaie(mois, setSyn); }, [mois]);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const refus = peutArreter(mois, aujourdhui);
  const jj = (d) => d.split("-").reverse().join("/");
  const per = periodePaie(mois);
  const lendemain = new Date(Date.parse(`${per.arret}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const apres = per.fin > per.arret ? ` Les jours du ${jj(lendemain)} au ${jj(per.fin)} y sont comptés d'après le planning prévu ; l'écart est repris sur la paie du mois suivant.` : "";
  const arreter = async () => {
    setEnvoi(true);
    try { const r = await commandePlanning("arreterSynthesePaie", { mois, motif }); onToast?.(`✅ Synthèse arrêtée (${r.personnes} personnes)`); setMotif(""); }
    catch (e) { onToast?.("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  if (syn === null) return null;
  const ecarts = syn ? syn.lignes.filter((l) => l.ecartPrecedent) : [];
  return (
    <div className={`rounded-2xl border p-3 text-sm space-y-2 ${syn ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
      <div className="font-black text-slate-800">Synthèse de paie — {mois.split("-").reverse().join("/")}</div>
      {syn ? (
        <p>Période du <b>{jj(per.debut)}</b> au <b>{jj(per.fin)}</b>, arrêtée le <b>{jj(syn.arreteLe)}</b> par <b>{syn.par?.nom}</b> ({syn.lignes.length} personnes).{apres}
          {syn.precedenteArretee ? ` Écarts du mois précédent repris : ${ecarts.length} personne(s).` : " Pas de synthèse arrêtée le mois précédent : aucun écart repris."}</p>
      ) : (
        <p>Période de paie du <b>{jj(per.debut)}</b> au <b>{jj(per.fin)}</b>, paie le {jj(per.paie)} : la RAF ou la RH arrête la synthèse la veille, <b>le {jj(per.arret)}</b>.{apres}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {syn && <button onClick={() => onExporter(csvSynthesePaie(syn.lignes), `synthese-paie-${mois}.csv`)} className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 text-white font-black text-xs flex items-center gap-1.5 shadow"><Download className="w-4 h-4" /> Exporter la synthèse arrêtée (CSV)</button>}
        {gere && !refus && (
          <>
            {syn && <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Motif du nouvel arrêt" className="flex-1 min-w-[10rem] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />}
            <button disabled={envoi || (syn && motif.trim().length < 4)} onClick={arreter} className="px-3 py-2 rounded-xl bg-ls-blue-700 disabled:bg-slate-300 text-white font-black text-xs">{envoi ? "Arrêt…" : syn ? "Arrêter de nouveau" : "Arrêter la synthèse maintenant"}</button>
          </>
        )}
      </div>
    </div>
  );
}

export function PresenceRepos({ rangees, plan, mois, onFiche, onExporter, q, gere, onToast }) {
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
      <SynthesePaie mois={mois} gere={gere} onExporter={onExporter} onToast={onToast} />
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
      <button onClick={() => onExporter(csvPresence(lignes.map((l) => ({ ...l, poste: l.fonction }))))} disabled={!lignes.length} className="px-4 py-3 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center gap-1.5 shadow-md"><Download className="w-4 h-4" /> Exporter pour la paie (CSV)</button>
    </div>
  );
}
