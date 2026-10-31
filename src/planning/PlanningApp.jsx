// =============================================================
// Module Planning (demande du SAF du 29/10/2026, point 1) : rotation du personnel sur les sites.
// Rubrique a : chauffeurs, maintenanciers, superviseurs site (onglets « En activité » / « En repos ») ;
// rubrique b : personnel administratif sur site. Seule la chargée RH (Mme YTE FATIMAH KPILE, dite Mme SORO) inscrit,
// change le site ou la situation, retire ; les autres consultent. Réglages (Direction) : gestionnaire, interrupteur du
// blocage (pointage et nourriture réservés aux personnes inscrites).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { User, Plus, Settings, Lock, Unlock } from "lucide-react";
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import Tableau from "../Tableau";
import Logo from "../Logo";
import { suivreUtilisateurs, messageErreur } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure } from "../caisse/ui";
import { personnesOps, estChauffeur } from "../../functions/shared/operations/index.js";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  POSTES_PLANNING, RUBRIQUES_PLANNING, SITUATIONS_PLANNING, estGestionnairePlanning, peutReglerPlanning, nettoyerInscription,
  controlerInscription, clePlanning, GESTIONNAIRE_PLANNING_DEFAUT,
} from "../../functions/shared/planning/index.js";
import { usePlanning, commandePlanning } from "./planning-service";
import GrilleMois, { ChoixPersonne } from "./GrilleMois";

const jour = (j) => (j ? j.split("-").reverse().join("/") : "—");
const aujourdhui = () => new Date().toISOString().slice(0, 10);
/** Poste proposé d'après la liste du personnel */
function posteDevine(p) {
  const t = `${p?.categorie || ""} ${p?.poste || ""}`.toUpperCase();
  if (/SUPERVISEUR/.test(t)) return "superviseur";
  if (estChauffeur(p)) return "chauffeur";
  if (/MAINTEN|MECANI|PNEUMA|GRAISS|ELECTR|SOUD/.test(t)) return "maintenancier";
  if (/ADMINISTRATION/.test(t)) return "administratif";
  return "";
}

export default function PlanningApp({ session, onMenu, onToast }) {
  const { docs, cfg, pret } = usePlanning();
  const [personnel, setPersonnel] = useState(null);
  const [comptes, setComptes] = useState([]);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => suivreUtilisateurs(setComptes), []);
  const personnes = useMemo(() => personnesOps(personnel?.personnel || [], comptes || []), [personnel, comptes]);
  const u = { uid: session.uid, nom: session.nom, c: session.roleCaisse, support: session.support };
  const gere = estGestionnairePlanning(u, cfg);
  const regle = peutReglerPlanning(u);
  const sites = tousLesSites();
  const [onglet, setOnglet] = useState("grille");
  const [rubrique, setRubrique] = useState("terrain");
  const [situation, setSituation] = useState("activite");
  const [site, setSite] = useState("");
  const [q, setQ] = useState("");
  const [fiche, setFiche] = useState(null);
  const [inscrire, setInscrire] = useState(false);
  const [reglages, setReglages] = useState(false);
  const actifs = docs.filter((d) => !d.retire);
  const lignes = actifs
    .filter((d) => (d.rubrique || (d.poste === "administratif" ? "administratif" : "terrain")) === rubrique)
    .filter((d) => rubrique !== "terrain" || d.situation === situation)
    .filter((d) => !site || d.site === site)
    .filter((d) => !q || d.nom === q)
    .sort((a, b) => (a.site || "").localeCompare(b.site || "") || a.nom.localeCompare(b.nom));
  const compte = (r, s) => actifs.filter((d) => (d.rubrique || "terrain") === r && (!s || d.situation === s)).length;
  const gestionnaire = cfg.gestionnaires[0]?.nom || GESTIONNAIRE_PLANNING_DEFAUT;
  const ouverte = fiche ? docs.find((d) => d.id === fiche) : null;

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white flex items-center justify-center shadow-md shrink-0 p-1"><Logo size={32} /></div>
            <div className="min-w-0">
              <div className="font-black text-base tracking-tight leading-tight">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
              <div className="text-ls-orange-300 text-[10px] font-mono tracking-widest leading-tight">PLANNING DES SITES</div>
            </div>
          </div>
          <button onClick={onMenu} title="Mon compte" className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ls-blue-800 hover:bg-ls-blue-900 text-sm border border-ls-blue-500 max-w-[55vw]">
            <User className="w-4 h-4 text-ls-orange-400 shrink-0" /><span className="truncate">{session.nom}</span>
          </button>
        </div>
      </header>
      <main className={`${onglet === "grille" ? "max-w-6xl" : "max-w-3xl"} mx-auto px-4 py-4 space-y-3`}>
        <div className={`rounded-xl border-2 p-3 text-sm flex items-start gap-2 ${cfg.blocage ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
          {cfg.blocage ? <Lock className="w-5 h-5 shrink-0" /> : <Unlock className="w-5 h-5 shrink-0" />}
          <div className="flex-1">
            {cfg.blocage
              ? <><b>Blocage actif</b> : le calendrier commande. Un jour de repos, de congé ou d'absence, la personne n'est pas pointée au travail et n'a pas droit aux rations ni aux plats. Un jour vide, c'est la fiche qui compte.</>
              : <><b>Blocage pas encore activé</b> : les listes de pointage et de rations montrent encore tout le monde. La Direction l'activera quand le planning sera rempli.</>}
            <div className="text-xs mt-1">Planning tenu par <b>{gestionnaire}</b>{gere ? " (vous)" : " ; consultation seulement"}.</div>
          </div>
          {regle && <button onClick={() => setReglages(true)} className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold flex items-center gap-1 shrink-0"><Settings className="w-3.5 h-3.5" /> Réglages</button>}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[["grille", "Planning du mois"], ["inscriptions", "Personnes inscrites"]].map(([k, l]) => (
            <button key={k} onClick={() => setOnglet(k)} className={`py-2.5 rounded-xl text-sm font-bold border-2 ${onglet === k ? "bg-ls-blue-700 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
          ))}
        </div>
        {onglet === "grille" && <GrilleMois personnes={actifs} personnel={personnes} sites={sites} gere={gere} onToast={onToast} />}
        {onglet === "inscriptions" && <>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(RUBRIQUES_PLANNING).map(([k, r]) => (
            <button key={k} onClick={() => setRubrique(k)} className={`rounded-xl border-2 p-2.5 text-left ${rubrique === k ? "border-ls-blue-700 bg-ls-blue-50" : "border-slate-200 bg-white"}`}>
              <div className="text-xs font-bold text-slate-600">{r.libelle}</div>
              <div className="text-2xl font-black text-ls-blue-800">{compte(k)}</div>
            </button>
          ))}
        </div>
        {rubrique === "terrain" && (
          <div className="flex gap-1.5">
            {Object.entries(SITUATIONS_PLANNING).map(([k, l]) => (
              <button key={k} onClick={() => setSituation(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 ${situation === k ? (k === "activite" ? "bg-emerald-700 border-emerald-700 text-white" : "bg-slate-600 border-slate-600 text-white") : "bg-white border-slate-200 text-slate-700"}`}>{l} ({compte("terrain", k)})</button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site"><option value="">Tous les sites</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select>
          <ChoixPersonne value={q} onChange={setQ} personnel={personnes} />
        </div>
        {gere && <button onClick={() => setInscrire(true)} className="w-full py-3 rounded-xl bg-ls-blue-700 text-white font-bold text-sm flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Inscrire au planning (une, plusieurs ou toutes)</button>}
        <Carte titre={`${lignes.length} personne(s)`}>
          {!pret ? <p className="text-sm text-slate-500">Chargement…</p> : (
            <Tableau lignes={lignes} cle={(d) => d.id} onLigne={(d) => setFiche(d.id)} vide={q ? `${q} n'est pas encore inscrit(e) au planning, ou pas dans cette liste.` : "Personne dans cette liste."} largeurMin={560}
              colonnes={[
                { titre: "Nom", rendu: (d) => <b>{d.nom}</b> },
                { titre: "Poste", rendu: (d) => POSTES_PLANNING[d.poste] },
                { titre: "Site", rendu: (d) => d.site || "—" },
                { titre: "Période", rendu: (d) => `${jour(d.debut)} → ${jour(d.finPrevue)}` },
                { titre: "Situation", rendu: (d) => <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${d.situation === "repos" ? "bg-slate-200 text-slate-700" : "bg-emerald-100 text-emerald-800"}`}>{SITUATIONS_PLANNING[d.situation]}</span> },
              ]} />
          )}
        </Carte>
        </>}
      </main>
      {inscrire && <FenetreInscription personnes={personnes} docs={docs} sites={sites} onToast={onToast} onClose={() => setInscrire(false)} />}
      {ouverte && <FichePlanning d={ouverte} gere={gere} sites={sites} onToast={onToast} onClose={() => setFiche(null)} />}
      {reglages && <FenetreReglages cfg={cfg} comptes={comptes} onToast={onToast} onClose={() => setReglages(false)} />}
    </div>
  );
}

function ChampsInscription({ v, setV, sites, posteFacultatif = false }) {
  return (<>
    <div className="grid grid-cols-2 gap-2">
      <Champ label="Poste" requis={!posteFacultatif}><Select value={v.poste} onChange={(e) => setV({ ...v, poste: e.target.value })} className={classeChamp}><option value="">{posteFacultatif ? "Selon la liste du personnel" : "Choisir…"}</option>{Object.entries(POSTES_PLANNING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
      <Champ label="Situation" requis><Select value={v.situation} onChange={(e) => setV({ ...v, situation: e.target.value })} className={classeChamp} recherche={false}>{Object.entries(SITUATIONS_PLANNING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
    </div>
    <Champ label={v.situation === "repos" && v.poste !== "administratif" ? "Site d'affectation (facultatif en repos)" : "Site d'affectation"} requis={v.situation === "activite" || v.poste === "administratif"}>
      <Select value={v.site} onChange={(e) => setV({ ...v, site: e.target.value })} className={classeChamp}><option value="">Choisir…</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select>
    </Champ>
    <div className="grid grid-cols-2 gap-2">
      <Champ label="Début de la période" requis><input type="date" value={v.debut} onChange={(e) => setV({ ...v, debut: e.target.value })} className={classeChamp} /></Champ>
      <Champ label="Fin prévue"><input type="date" value={v.finPrevue} min={v.debut} onChange={(e) => setV({ ...v, finPrevue: e.target.value })} className={classeChamp} /></Champ>
    </div>
  </>);
}

function FenetreInscription({ personnes, docs, sites, onToast, onClose }) {
  const [noms, setNoms] = useState([]);
  const [v, setV] = useState({ poste: "", site: "", debut: aujourdhui(), finPrevue: "", situation: "activite", note: "" });
  const [envoi, setEnvoi] = useState(false);
  const actifs = new Set(docs.filter((d) => !d.retire).map((d) => clePlanning(d.nom)));
  const libres = personnes.filter((p) => !actifs.has(clePlanning(p.nom))).sort((a, b) => a.nom.localeCompare(b.nom));
  // Poste choisi pour tout le groupe, sinon celui de la liste du personnel
  const cochees = noms.map((nom) => { const p = libres.find((x) => x.nom === nom); return { nom, poste: v.poste || posteDevine(p) }; });
  const sansPoste = cochees.filter((p) => !p.poste);
  const erreur = !cochees.length ? "Cocher au moins une personne." : sansPoste.length
    ? `Poste à choisir pour : ${sansPoste.slice(0, 5).map((p) => p.nom).join(", ")}${sansPoste.length > 5 ? ` et ${sansPoste.length - 5} autre(s)` : ""}.`
    : controlerInscription(nettoyerInscription({ ...v, nom: cochees[0].nom, poste: cochees[0].poste }));
  const go = async () => {
    setEnvoi(true);
    try {
      const r = await commandePlanning("inscrirePlanningGroupe", { personnes: cochees, commun: v });
      onToast(`✅ ${r.inscrits} personne(s) inscrite(s) au planning${r.deja.length ? ` ; ${r.deja.length} déjà inscrite(s)` : ""}`);
      onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Inscrire au planning" onClose={onClose}>
      <Champ label="Personnes (une, plusieurs ou toutes)" requis>
        <ListeCoches options={libres.map((p) => ({ valeur: p.nom, libelle: `${p.nom}${p.poste ? ` — ${p.poste}` : ""}` }))} valeurs={noms} onChange={setNoms} vide="Rechercher et cocher…" className={classeChamp} />
      </Champ>
      <p className="text-xs text-slate-500 mb-2">Le site et les dates s'appliquent à toutes les personnes cochées. Laissez le poste vide pour reprendre celui de la liste du personnel.</p>
      <ChampsInscription v={v} setV={setV} sites={sites} posteFacultatif />
      <Champ label="Note"><input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} className={classeChamp} /></Champ>
      {erreur && noms.length > 0 && <p className="text-xs text-red-700 mb-2">{erreur}</p>}
      <button disabled={envoi || !!erreur} onClick={go} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Enregistrement…" : `Inscrire ${noms.length || ""} personne(s)`}</button>
    </Fenetre>
  );
}

function FichePlanning({ d, gere, sites, onToast, onClose }) {
  const [v, setV] = useState({ poste: d.poste, site: d.site || "", debut: d.debut || "", finPrevue: d.finPrevue || "", situation: d.situation, note: d.note || "" });
  const [motif, setMotif] = useState("");
  const [retrait, setRetrait] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const erreur = controlerInscription(nettoyerInscription({ ...v, nom: d.nom }));
  const change = ["poste", "site", "debut", "finPrevue", "situation", "note"].some((k) => (v[k] || "") !== (d[k] || ""));
  const lancer = async (type, data, msg) => {
    setEnvoi(true);
    try { await commandePlanning(type, { id: d.id, ...data }); onToast(`✅ ${msg}`); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  const basculer = d.situation === "activite" ? { situation: "repos" } : { situation: "activite" };
  return (
    <Fenetre titre={d.nom} onClose={onClose}>
      <div className="text-sm space-y-0.5 mb-3">
        <div><b>{POSTES_PLANNING[d.poste]}</b> · {SITUATIONS_PLANNING[d.situation]}{d.site ? ` · ${d.site}` : ""}</div>
        <div className="text-slate-600">Du {jour(d.debut)} au {jour(d.finPrevue)}</div>
        {d.note && <div className="text-slate-600">{d.note}</div>}
      </div>
      {gere && (<>
        {d.situation === "activite"
          ? <button disabled={envoi} onClick={() => lancer("modifierPlanning", { ...v, ...basculer }, `${d.nom} passé(e) en repos`)} className="w-full mb-2 py-2.5 rounded-lg bg-slate-600 text-white font-bold text-sm">Passer « en repos »</button>
          : <p className="text-xs text-slate-600 mb-2">Pour repasser en activité, choisissez la situation « En activité » et le site ci-dessous.</p>}
        <div className="rounded-xl border-2 border-slate-200 p-2.5 mb-2">
          <div className="text-xs font-bold text-slate-600 mb-1">Modifier (site, situation, poste, dates)</div>
          <ChampsInscription v={v} setV={setV} sites={sites} />
          <Champ label="Motif / note du changement"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          {erreur && <p className="text-xs text-red-700 mb-2">{erreur}</p>}
          <button disabled={envoi || !change || !!erreur} onClick={() => lancer("modifierPlanning", { ...v, motif }, "Planning mis à jour")} className="w-full py-2.5 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Enregistrer</button>
        </div>
        {!retrait ? <button onClick={() => setRetrait(true)} className="text-xs text-red-700 underline mb-2">Retirer du planning</button> : (
          <div className="rounded-xl border-2 border-red-200 bg-red-50 p-2.5 mb-2">
            <Champ label="Motif du retrait" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
            <button disabled={envoi || motif.trim().length < 4} onClick={() => lancer("retirerPlanning", { motif }, `${d.nom} retiré(e) du planning`)} className="w-full py-2.5 rounded-lg bg-red-600 disabled:bg-slate-300 text-white font-bold text-sm">Retirer</button>
          </div>
        )}
      </>)}
      <div className="text-xs font-bold text-slate-500 uppercase mt-2 mb-1">Historique</div>
      {(d.histo || []).slice().reverse().map((h, k) => <div key={k} className="text-[11px] py-0.5"><span className="text-slate-500">{formatDateHeure(h.at)}</span> · <b>{h.action}</b> · {h.par?.nom}{h.note ? ` · ${h.note}` : ""}</div>)}
    </Fenetre>
  );
}

function FenetreReglages({ cfg, comptes, onToast, onClose }) {
  const [blocage, setBlocage] = useState(cfg.blocage);
  const [g, setG] = useState(cfg.gestionnaires[0]?.uid || "");
  const [envoi, setEnvoi] = useState(false);
  const go = async () => {
    setEnvoi(true);
    const c = comptes.find((x) => x.uid === g);
    try { await commandePlanning("enregistrerConfigPlanning", { blocage, gestionnaire: g ? { uid: g, nom: c?.nom || "" } : null }); onToast("✅ Réglages du planning enregistrés"); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Réglages du planning (Direction)" onClose={onClose}>
      <label className={`flex items-start gap-2 text-sm rounded-xl border-2 p-3 mb-3 ${blocage ? "border-red-300 bg-red-50" : "border-slate-200"}`}>
        <input type="checkbox" checked={blocage} onChange={(e) => setBlocage(e.target.checked)} className="mt-1 w-5 h-5" />
        <span><b>Activer le blocage</b> : une personne non inscrite n'est plus proposée au pointage ni dans les rations et les plats. Un jour marqué repos, congé, permission, maladie ou absent au calendrier, elle n'est pas pointée au travail et n'a pas droit à la nourriture. Un jour vide, c'est la fiche qui compte.</span>
      </label>
      <Champ label="Gestionnaire du planning (une seule personne)">
        <Select value={g} onChange={(e) => setG(e.target.value)} className={classeChamp} recherche>
          <option value="">{GESTIONNAIRE_PLANNING_DEFAUT} (chargée RH, par défaut)</option>
          {comptes.filter((x) => x.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom)).map((x) => <option key={x.uid} value={x.uid}>{x.nom}</option>)}
        </Select>
      </Champ>
      <button disabled={envoi} onClick={go} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Enregistrer</button>
    </Fenetre>
  );
}
