// =============================================================
// Module Planning (demande du SAF du 29/10/2026, point 1) : rotation du personnel sur les sites.
// Six onglets du dossier RH du 31/10/2026 : Tableau de bord, Général, Par site, Présence & repos, Mon planning, Personnel.
// Rubrique a : chauffeurs, maintenanciers, superviseurs site (onglets « En activité » / « En repos ») ;
// rubrique b : personnel administratif sur site. Seule la chargée RH (Mme YTE FATIMAH KPILE, dite Mme SORO) inscrit,
// change le site ou la situation, retire ; les autres consultent. Réglages (Direction) : gestionnaire, interrupteur du
// blocage (pointage et nourriture réservés aux personnes inscrites).
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import React, { useEffect, useMemo, useState } from "react";
import { User, Plus, Settings, Lock, ChevronLeft, ChevronRight, LayoutDashboard, CalendarRange, MapPin, CalendarCheck, UserCircle, Users, HardHat, Briefcase, Check, Coffee, CalendarDays, Trash2 } from "lucide-react";
import { EnTetePage, BarreBas } from "../habillage";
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
  controlerInscription, clePlanning, GESTIONNAIRES_PLANNING_DEFAUT,
} from "../../functions/shared/planning/index.js";
import { ajouterJours, casesParPersonne, joursDuMois } from "../../functions/shared/planning/grille.js";
import { SANS_SITE, abregeSite, dateCourte, dateLongue, lundiDe, personnesDuPlanning, semaine, textePlanningPersonne, textePlanningSite } from "../../functions/shared/planning/tableau.js";
import { usePlanning, commandePlanning, suivreLignes, suivreSanctionsPlanning, FLOTTE_PLANNING } from "./planning-service";
import { sanctionLe } from "../../functions/shared/rh/sanctions.js";
import GrilleMois, { ChoixPersonne, FenetreCase, FenetreReprise, FenetreSaisie, Filtres } from "./GrilleMois";
import TableauBordPlanning, { FicheCamion, FicheChauffeur, Tuile, FenetreListeTuile } from "./TableauBordPlanning";
import { ChoixMonNom, EffectifSites, FenetrePartage, FichePersonne, PresenceRepos } from "./FichePersonne";

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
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

// Habillage du 09/11/2026 : icône, libellé court (barre du bas), titre et explication de chaque onglet
const PAGES_PLANNING = {
  bord: [LayoutDashboard, "Tableau", "Tableau de bord", "Qui travaille, qui est au repos, camions et effectif minimum du jour"],
  general: [CalendarRange, "Général", "Planning général", "Tout le personnel, à la semaine ou au mois"],
  site: [MapPin, "Par site", "Planning par site", "Effectif et planning d'un site"],
  presence: [CalendarCheck, "Présence", "Présence & repos", "Jours de présence du mois, pour la paie"],
  moi: [UserCircle, "Mon planning", "Mon planning", "Vos jours de travail et de repos"],
  personnel: [Users, "Personnel", "Personnel du planning", "Inscriptions, postes, sites et réglages"],
  fiche: [UserCircle, "Fiche", "Fiche de la personne", "Calendrier du mois et partage"],
};
const ONGLETS = [["bord", "Tableau de bord"], ["general", "Général"], ["site", "Par site"], ["presence", "Présence & repos"], ["moi", "Mon planning"], ["personnel", "Personnel"]];
const moisVoisin = (mois, n) => {
  const [a, m] = mois.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const libelleMois = (mois) => new Date(`${mois}-01T00:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const libelleJour = (j) => new Date(`${j}T00:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const CLE_MON_NOM = "planning-mon-nom";
const lireMonNom = () => { try { return localStorage.getItem(CLE_MON_NOM) || ""; } catch { return ""; } };
const garderMonNom = (v) => { try { if (v) localStorage.setItem(CLE_MON_NOM, v); else localStorage.removeItem(CLE_MON_NOM); } catch { /* stockage indisponible */ } };

export default function PlanningApp({ session, onMenu, onToast }) {
  const { docs, cfg, pret } = usePlanning();
  const [personnel, setPersonnel] = useState(null);
  const [comptes, setComptes] = useState([]);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  // RH3 : mises à pied et licenciements validés (vide pour les comptes sans accès RH)
  const [sanctions, setSanctions] = useState([]);
  useEffect(() => suivreSanctionsPlanning(setSanctions), []);
  useEffect(() => suivreUtilisateurs(setComptes), []);
  const listePersonnel = useMemo(() => personnesOps(personnel?.personnel || [], comptes || []), [personnel, comptes]);
  const u = { uid: session.uid, nom: session.nom, c: session.roleCaisse, support: session.support };
  const gere = estGestionnairePlanning(u, cfg);
  const regle = peutReglerPlanning(u);
  const sites = tousLesSites();
  const auj = aujourdhui();
  const [v, setV] = useVuePersistante("planning", { onglet: "bord", jour: auj, mode: "mois", lundi: lundiDe(auj), mois: auj.slice(0, 7), q: "", categorie: "", site: "", siteChoisi: "", retour: "bord" });
  const maj = (p) => setV((o) => ({ ...o, ...p }));
  const [cleFiche, setCleFiche] = useState("");
  const [monNom, setMonNom] = useState(lireMonNom);
  const [lignes, setLignes] = useState(null);
  const [saisie, setSaisie] = useState(null);
  const [reprise, setReprise] = useState(null);
  const [detail, setDetail] = useState(null);
  const [partage, setPartage] = useState(null);
  const [chauffeur, setChauffeur] = useState("");
  const [camion, setCamion] = useState("");
  useEffect(() => { setLignes(null); return suivreLignes([moisVoisin(v.mois, -1), v.mois, moisVoisin(v.mois, 1)], setLignes); }, [v.mois]);
  const plan = useMemo(() => casesParPersonne(lignes || []), [lignes]);
  const actifs = useMemo(() => docs.filter((d) => !d.retire), [docs]);
  const personnes = useMemo(() => personnesDuPlanning(actifs, listePersonnel), [actifs, listePersonnel]);
  const parCle = useMemo(() => new Map(personnes.map((e) => [e.cle, e])), [personnes]);
  const auMois = v.mode === "mois" || !["general", "site"].includes(v.onglet);
  const jours = useMemo(() => (auMois ? joursDuMois(v.mois) : semaine(v.lundi)), [auMois, v.mois, v.lundi]);
  const siteOuvert = v.onglet === "site" ? v.siteChoisi || [...personnes].sort((a, b) => personnes.filter((x) => x.site === b.site).length - personnes.filter((x) => x.site === a.site).length)[0]?.site || sites[0] : "";
  const jourSite = jours.includes(auj) ? auj : jours[0];
  const affichees = useMemo(() => personnes
    .filter((e) => !v.q || e.nom === v.q)
    .filter((e) => !v.categorie || e.categorie === v.categorie)
    .filter((e) => {
      if (v.onglet === "site") return siteOuvert === SANS_SITE ? !e.site : e.site === siteOuvert || jours.some((j) => plan.get(e.cle)?.[j]?.s === siteOuvert);
      return !v.site || (v.site === SANS_SITE ? !e.site : e.site === v.site);
    }), [personnes, v.q, v.categorie, v.site, v.onglet, siteOuvert, jours, plan]);
  const moi = parCle.get(clePlanning(session.nom)) || parCle.get(monNom) || null;
  const titreMois = libelleMois(v.mois);
  const periode = v.mode === "mois" ? titreMois : `semaine du ${dateCourte(jours[0])} au ${dateLongue(jours[6])}`;

  const ouvrirCase = (e, j) => {
    const x = plan.get(e.cle)?.[j];
    if (!gere) return setDetail({ e, jour: j, x });
    setSaisie({ cles: [e.cle], du: j, au: j, code: x?.c || "J", site: x?.s || "", note: x?.n || "", engin: x?.e || "", nom: e.nom });
  };
  const ouvrirFiche = (cle) => { setCleFiche(cle); setChauffeur(""); setCamion(""); setV((o) => ({ ...o, retour: o.onglet, onglet: "fiche" })); };
  const ouvrirSite = (site) => maj({ onglet: "site", siteChoisi: site, mode: "semaine", lundi: lundiDe(v.jour), mois: lundiDe(v.jour).slice(0, 7), categorie: "", q: "" });
  const allerMois = (n) => { const m = moisVoisin(v.mois, n); maj({ mois: m, lundi: lundiDe(`${m}-01`) }); };
  const allerSemaine = (n) => { const l = ajouterJours(v.lundi, 7 * n); maj({ lundi: l, mois: ajouterJours(l, 3).slice(0, 7) }); };
  const allerJour = (j) => maj({ jour: j, mois: j.slice(0, 7) });
  const partagerPersonne = (e) => setPartage({ texte: textePlanningPersonne(plan, e, v.mois, titreMois), tel: e.tel });
  const fiche = v.onglet === "fiche" ? parCle.get(cleFiche) : null;
  const bouton = "grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 hover:bg-white/25 text-white";

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white flex items-center justify-center shadow-md shrink-0 p-1"><Logo size={32} /></div>
            <div className="min-w-0">
              <div className="font-black text-base tracking-tight leading-tight">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
              <div className="text-ls-orange-300 text-[10px] font-mono tracking-widest leading-tight">PLANNING DU PERSONNEL</div>
            </div>
          </div>
          <button onClick={onMenu} title="Mon compte" className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ls-blue-800 hover:bg-ls-blue-900 text-sm border border-ls-blue-500 max-w-[36vw] sm:max-w-[55vw]">
            <User className="w-4 h-4 text-ls-orange-400 shrink-0" /><span className="truncate">{session.nom}</span>
          </button>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 py-4 space-y-3">
        {(() => { const [I, , titre, sous] = PAGES_PLANNING[v.onglet] || PAGES_PLANNING.bord; return <EnTetePage Icone={I} titre={titre} sousTitre={sous} />; })()}
        {v.onglet === "bord" && (
          <div className="flex items-center gap-2 rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white p-2.5 shadow-lg">
            <button aria-label="Jour précédent" onClick={() => allerJour(ajouterJours(v.jour, -1))} className={bouton}><ChevronLeft className="w-4 h-4" /></button>
            <div className="flex flex-1 flex-col items-center text-center font-black">
              <div className="first-letter:uppercase">{libelleJour(v.jour)}</div>
              <div className="mt-1 flex items-center gap-1 text-xs">
                <input type="date" aria-label="Jour" value={v.jour} onChange={(e) => e.target.value && allerJour(e.target.value)} className="rounded-lg border-0 bg-white px-1.5 py-0.5 text-slate-900" />
                <button onClick={() => allerJour(auj)} className="rounded-lg bg-white/20 hover:bg-white/30 px-2.5 py-0.5 font-black text-white">Aujourd'hui</button>
              </div>
            </div>
            <button aria-label="Jour suivant" onClick={() => allerJour(ajouterJours(v.jour, 1))} className={bouton}><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}
        {["general", "site", "presence", "moi", "fiche"].includes(v.onglet) && (
          <div className="flex items-center gap-2 rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white p-2.5 shadow-lg">
            <button aria-label="Précédent" onClick={() => (auMois ? allerMois(-1) : allerSemaine(-1))} className={bouton}><ChevronLeft className="w-4 h-4" /></button>
            <div className="flex flex-1 flex-col items-center text-center font-black">
              <div className="first-letter:uppercase">{auMois ? titreMois : `Du ${dateCourte(jours[0])} au ${dateLongue(jours[6])}`}</div>
              {["general", "site"].includes(v.onglet) && (
                <div className="mt-1 inline-flex gap-0.5 rounded-lg bg-white/15 p-0.5 text-xs">
                  <button onClick={() => { const l = lundiDe(v.mois === auj.slice(0, 7) ? auj : `${v.mois}-01`); maj({ mode: "semaine", lundi: l, mois: ajouterJours(l, 3).slice(0, 7) }); }} className={`rounded-md px-2.5 py-0.5 font-black ${v.mode === "semaine" ? "bg-white text-ls-blue-800 shadow" : "text-white/80"}`}>Semaine</button>
                  <button onClick={() => maj({ mode: "mois" })} className={`rounded-md px-2.5 py-0.5 font-black ${v.mode === "mois" ? "bg-white text-ls-blue-800 shadow" : "text-white/80"}`}>Mois</button>
                  <button onClick={() => maj({ lundi: lundiDe(auj), mois: auj.slice(0, 7), jour: auj })} className="rounded-md px-2.5 py-0.5 font-black text-white/80">Aujourd'hui</button>
                </div>
              )}
            </div>
            <button aria-label="Suivant" onClick={() => (auMois ? allerMois(1) : allerSemaine(1))} className={bouton}><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}

        {(!pret || lignes === null) ? <p className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Chargement…</p> : <>
          {v.onglet === "bord" && <TableauBordPlanning plan={plan} personnes={personnes} jour={v.jour} sites={sites} flotte={FLOTTE_PLANNING} onChauffeur={setChauffeur} onCamion={setCamion} onPersonne={ouvrirFiche} onSite={ouvrirSite} />}
          {v.onglet === "general" && <>
            <Filtres v={v} maj={maj} personnes={personnes} personnel={listePersonnel} sites={sites} />
            <GrilleMois affichees={affichees} toutes={personnes} plan={plan} jours={jours} semaineAffichee={!auMois} gere={gere} q={v.q} sanctions={sanctions} nomFichier={`planning_${auMois ? v.mois : jours[0]}.csv`}
              onCase={ouvrirCase} onFiche={ouvrirFiche} onSaisie={() => setSaisie({ cles: affichees.map((e) => e.cle), du: jours[0], au: jours[jours.length - 1] })} onReprise={() => setReprise({ cles: affichees.map((e) => e.cle), lundi: jours[0] })} />
          </>}
          {v.onglet === "site" && <>
            <EffectifSites plan={plan} personnes={personnes} jour={jourSite} sites={sites} site={siteOuvert} onSite={(s) => maj({ siteChoisi: s })} />
            <Filtres v={v} maj={maj} personnes={personnes} personnel={listePersonnel} sites={sites} avecSite={false} />
            <GrilleMois affichees={affichees} toutes={personnes} plan={plan} jours={jours} semaineAffichee={!auMois} site={siteOuvert} gere={gere} q={v.q} sanctions={sanctions} nomFichier={`planning_${abregeSite(siteOuvert)}_${auMois ? v.mois : jours[0]}.csv`}
              onCase={ouvrirCase} onFiche={ouvrirFiche} onSaisie={() => setSaisie({ cles: affichees.map((e) => e.cle), du: jours[0], au: jours[jours.length - 1], site: siteOuvert === SANS_SITE ? "" : siteOuvert })} onReprise={() => setReprise({ cles: affichees.map((e) => e.cle), lundi: jours[0] })}
              onPartage={() => setPartage({ texte: textePlanningSite(plan, affichees, siteOuvert, jours, periode), tel: "" })} />
          </>}
          {v.onglet === "presence" && <>
            <Filtres v={v} maj={maj} personnes={personnes} personnel={listePersonnel} sites={sites} />
            <PresenceRepos rangees={affichees} plan={plan} mois={v.mois} q={v.q} gere={gere} onToast={onToast} onFiche={ouvrirFiche} onExporter={(csv, nom) => {
              const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
              const a = document.createElement("a");
              a.href = url; a.download = nom || `presence-${v.mois}.csv`; a.click();
              URL.revokeObjectURL(url);
            }} />
          </>}
          {v.onglet === "moi" && (moi
            ? <FichePersonne e={moi} plan={plan} mois={v.mois} gere={gere} onCase={ouvrirCase} onPartage={partagerPersonne} onPasMoi={moi.cle === clePlanning(session.nom) ? null : () => { garderMonNom(""); setMonNom(""); }} />
            : <ChoixMonNom personnes={personnes} onChoix={(c) => { garderMonNom(c); setMonNom(c); }} />)}
          {v.onglet === "fiche" && (fiche
            ? <FichePersonne e={fiche} plan={plan} mois={v.mois} gere={gere} onRetour={() => maj({ onglet: v.retour })} onCase={ouvrirCase} onPartage={partagerPersonne} />
            : <button onClick={() => maj({ onglet: v.retour })} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Retour</button>)}
          {v.onglet === "personnel" && <OngletPersonnel docs={docs} cfg={cfg} personnes={personnes} listePersonnel={listePersonnel} comptes={comptes} sites={sites} gere={gere} regle={regle} onToast={onToast} />}
        </>}
      </main>
      <BarreBas items={ONGLETS.map(([k]) => ({ id: k, Icone: PAGES_PLANNING[k][0], libelle: PAGES_PLANNING[k][1], actif: v.onglet === k || (v.onglet === "fiche" && v.retour === k), onClick: () => maj({ onglet: k }) }))} />
      {saisie && <FenetreSaisie depart={saisie} rangees={affichees} sites={sites} flotte={FLOTTE_PLANNING} onToast={onToast} onClose={() => setSaisie(null)} />}
      {reprise && <FenetreReprise cles={reprise.cles} lundi={reprise.lundi} onToast={onToast} onClose={() => setReprise(null)} />}
      {detail && <FenetreCase e={detail.e} jour={detail.jour} x={detail.x} sanction={sanctionLe(sanctions, detail.e.nom, detail.jour)} onClose={() => setDetail(null)} />}
      {partage && <FenetrePartage texte={partage.texte} tel={partage.tel} onToast={onToast} onClose={() => setPartage(null)} />}
      {parCle.get(chauffeur) && <FicheChauffeur e={parCle.get(chauffeur)} plan={plan} personnes={personnes} jour={v.jour} flotte={FLOTTE_PLANNING} libelleMois={titreMois} onCamion={(c) => { setChauffeur(""); setCamion(c); }} onPlanning={() => ouvrirFiche(chauffeur)} onClose={() => setChauffeur("")} />}
      {camion && <FicheCamion immat={camion} plan={plan} personnes={personnes} jour={v.jour} flotte={FLOTTE_PLANNING} libelleMois={titreMois} onChauffeur={(c) => { setCamion(""); setChauffeur(c); }} onClose={() => setCamion("")} />}
    </div>
  );
}

/** Onglet Personnel : blocage, personnes inscrites, inscription et réglages */
function OngletPersonnel({ docs, cfg, personnes, listePersonnel, comptes, sites, gere, regle, onToast }) {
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
  const gestionnaire = [...GESTIONNAIRES_PLANNING_DEFAUT, ...cfg.gestionnaires.map((g) => g.nom)].join(", ");
  const ouverte = fiche ? docs.find((d) => d.id === fiche) : null;
  const [listeTuile, setListeTuile] = useState(null);
  return (
    <div className="max-w-3xl mx-auto space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Tuile libelle="Effectif actif" valeur={personnes.length} onClick={() => setListeTuile("tous")} />
        <Tuile libelle="Avec site" valeur={personnes.filter((e) => e.site).length} onClick={() => setListeTuile("site")} />
        <Tuile libelle="Sans site fixe" valeur={personnes.filter((e) => !e.site).length} onClick={() => setListeTuile("sans")} />
      </div>
      {listeTuile && <FenetreListeTuile titre={{ tous: "Effectif actif", site: "Avec site", sans: "Sans site fixe" }[listeTuile]}
        lignes={personnes.filter((e) => (listeTuile === "tous" ? true : listeTuile === "site" ? !!e.site : !e.site))
          .map((e) => ({ cle: e.id || e.cle, nom: e.nom, site: e.site, sous: [e.fonction, SITUATIONS_PLANNING[e.situation]].filter(Boolean).join(" · ") }))}
        onClose={() => setListeTuile(null)} onLigne={(id) => { setListeTuile(null); setFiche(id); }} />}
      <div className="rounded-2xl border-2 p-3 text-sm flex items-start gap-3 border-red-200 bg-red-50 text-red-900 shadow-sm">
        <span className="w-9 h-9 rounded-xl bg-red-500 text-white flex items-center justify-center shrink-0"><Lock className="w-5 h-5" /></span>
        <div className="flex-1">
          <b>Le planning commande</b> : seule une personne planifiée ici est attendue au pointage ; seule une personne pointée et confirmée par
          son superviseur peut recevoir une ration ou un plat. Un jour de repos, de congé ou d'absence au calendrier, elle n'est pas pointée au travail.
          <div className="text-xs mt-1">Planning tenu par <b>{gestionnaire}</b>{gere ? "" : " ; consultation seulement"}.</div>
        </div>
        {regle && <button onClick={() => setReglages(true)} className="px-2.5 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-bold flex items-center gap-1 shrink-0"><Settings className="w-3.5 h-3.5" /> Réglages</button>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(RUBRIQUES_PLANNING).map(([k, r]) => (
          <button key={k} onClick={() => setRubrique(k)} className={`relative rounded-2xl border-2 p-3 text-left bg-white shadow-sm ${rubrique === k ? "border-ls-orange-500 ring-2 ring-ls-orange-100" : "border-slate-200"}`}>
            {rubrique === k && <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-ls-orange-500 text-white flex items-center justify-center shadow"><Check className="w-3 h-3" /></span>}
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center mb-1">{k === "terrain" ? <HardHat className="w-4 h-4" /> : <Briefcase className="w-4 h-4" />}</span>
            <div className="text-xs font-bold text-slate-600 leading-tight">{r.libelle}</div>
            <div className="text-2xl font-black text-ls-blue-800">{compte(k)}</div>
          </button>
        ))}
      </div>
      {rubrique === "terrain" && (
        <div className="flex gap-1.5">
          {Object.entries(SITUATIONS_PLANNING).map(([k, l]) => (
            <button key={k} onClick={() => setSituation(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 inline-flex items-center gap-1 shadow-sm ${situation === k ? (k === "activite" ? "bg-emerald-700 border-emerald-700 text-white" : "bg-slate-600 border-slate-600 text-white") : "bg-white border-slate-200 text-slate-700"}`}>{k === "activite" ? <HardHat className="w-3.5 h-3.5" /> : <Coffee className="w-3.5 h-3.5" />}{l} ({compte("terrain", k)})</button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site"><option value="">Tous les sites</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select>
        <ChoixPersonne value={q} onChange={setQ} personnel={listePersonnel} />
      </div>
      {gere && <button onClick={() => setInscrire(true)} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Inscrire au planning (une, plusieurs ou toutes)</button>}
      <Carte titre={`${lignes.length} personne(s)`}>
        <Tableau lignes={lignes} cle={(d) => d.id} onLigne={(d) => setFiche(d.id)} vide={q ? `${q} n'est pas encore inscrit(e) au planning, ou pas dans cette liste.` : "Personne dans cette liste."} largeurMin={560}
          colonnes={[
            { titre: "Nom", rendu: (d) => <span className="flex items-center gap-2"><span className="w-7 h-7 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[10px] font-black flex items-center justify-center shrink-0">{initiales(d.nom)}</span><b>{d.nom}</b></span> },
            { titre: "Poste", rendu: (d) => POSTES_PLANNING[d.poste] },
            { titre: "Site", rendu: (d) => d.site || "—" },
            { titre: "Période", rendu: (d) => `${jour(d.debut)} → ${jour(d.finPrevue)}` },
            { titre: "Situation", rendu: (d) => <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${d.situation === "repos" ? "bg-slate-200 text-slate-700" : "bg-emerald-100 text-emerald-800"}`}>{SITUATIONS_PLANNING[d.situation]}</span> },
          ]} />
      </Carte>
      {inscrire && <FenetreInscription personnes={listePersonnel} docs={docs} sites={sites} onToast={onToast} onClose={() => setInscrire(false)} />}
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
      <button disabled={envoi || !!erreur} onClick={go} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" />{envoi ? "Enregistrement…" : `Inscrire ${noms.length || ""} personne(s)`}</button>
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
      <div className="mb-3 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 p-3 text-white shadow-sm">
        <span className="w-11 h-11 rounded-full bg-white/15 border border-white/20 text-sm font-black flex items-center justify-center shrink-0">{initiales(d.nom)}</span>
        <div className="min-w-0 text-sm">
          <div className="font-black">{POSTES_PLANNING[d.poste]}</div>
          <div className="flex flex-wrap gap-1 mt-0.5 text-[11px] font-bold">
            <span className={`px-2 py-0.5 rounded-full ${d.situation === "repos" ? "bg-white/20" : "bg-emerald-500"}`}>{SITUATIONS_PLANNING[d.situation]}</span>
            {d.site && <span className="px-2 py-0.5 rounded-full bg-white/15 inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{d.site}</span>}
            <span className="px-2 py-0.5 rounded-full bg-white/15 inline-flex items-center gap-1"><CalendarDays className="w-3 h-3" />{jour(d.debut)} → {jour(d.finPrevue)}</span>
          </div>
          {d.note && <div className="text-xs text-white/80 mt-1">{d.note}</div>}
        </div>
      </div>
      {gere && (<>
        {d.situation === "activite"
          ? <button disabled={envoi} onClick={() => lancer("modifierPlanning", { ...v, ...basculer }, `${d.nom} passé(e) en repos`)} className="w-full mb-2 py-2.5 rounded-xl bg-gradient-to-r from-slate-600 to-slate-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><Coffee className="w-4 h-4" /> Passer « en repos »</button>
          : <p className="text-xs text-slate-600 mb-2">Pour repasser en activité, choisissez la situation « En activité » et le site ci-dessous.</p>}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 mb-2">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ls-blue-700 mb-2"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Modifier (site, situation, poste, dates)</div>
          <ChampsInscription v={v} setV={setV} sites={sites} />
          <Champ label="Motif / note du changement"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          {erreur && <p className="text-xs text-red-700 mb-2">{erreur}</p>}
          <button disabled={envoi || !change || !!erreur} onClick={() => lancer("modifierPlanning", { ...v, motif }, "Planning mis à jour")} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-1.5"><Check className="w-4 h-4" /> Enregistrer</button>
        </div>
        {!retrait ? <button onClick={() => setRetrait(true)} className="mb-2 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-red-50 text-red-700 text-xs font-bold"><Trash2 className="w-3.5 h-3.5" /> Retirer du planning</button> : (
          <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 mb-2">
            <Champ label="Motif du retrait" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
            <button disabled={envoi || motif.trim().length < 4} onClick={() => lancer("retirerPlanning", { motif }, `${d.nom} retiré(e) du planning`)} className="w-full py-2.5 rounded-xl bg-red-600 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5"><Trash2 className="w-4 h-4" /> Retirer</button>
          </div>
        )}
      </>)}
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ls-blue-700 mt-2 mb-1"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Historique</div>
      <div className="space-y-1 border-l-2 border-ls-blue-100 ml-1.5 pl-3">
        {(d.histo || []).slice().reverse().map((h, k) => <div key={k} className="relative text-[11px] py-0.5"><span className="absolute -left-[17px] top-1.5 w-2 h-2 rounded-full bg-ls-blue-500" /><span className="text-slate-500">{formatDateHeure(h.at)}</span> · <b>{h.action}</b> · {h.par?.nom}{h.note ? ` · ${h.note}` : ""}</div>)}
      </div>
    </Fenetre>
  );
}

function FenetreReglages({ cfg, comptes, onToast, onClose }) {
  const [g, setG] = useState(cfg.gestionnaires[0]?.uid || "");
  const [envoi, setEnvoi] = useState(false);
  const go = async () => {
    setEnvoi(true);
    const c = comptes.find((x) => x.uid === g);
    try { await commandePlanning("enregistrerConfigPlanning", { gestionnaire: g ? { uid: g, nom: c?.nom || "" } : null }); onToast("✅ Réglages du planning enregistrés"); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Réglages du planning (Direction)" onClose={onClose}>
      <Champ label="Gestionnaire supplémentaire (en plus des trois habituelles)">
        <Select value={g} onChange={(e) => setG(e.target.value)} className={classeChamp} recherche>
          <option value="">Aucune</option>
          {comptes.filter((x) => x.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom)).map((x) => <option key={x.uid} value={x.uid}>{x.nom}</option>)}
        </Select>
      </Champ>
      <button disabled={envoi} onClick={go} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Enregistrer</button>
    </Fenetre>
  );
}
