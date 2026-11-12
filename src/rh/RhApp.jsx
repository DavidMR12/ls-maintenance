// =============================================================
// Module RH (demande du SAF du 14/10/2026) — personnel administratif : pointage des absences,
// congés exceptionnels (accord de la Direction), congés maladie (certificat confidentiel),
// alerte en cas d'absences répétées, fiche par agent, filtres et export PDF.
// Logique : functions/shared/rh/index.js ; écritures : functions/rh.js (commandes serveur).
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useMemo, useRef, useState } from "react";
import TableauCommun from "../Tableau";
import {
  User, Loader2, LayoutDashboard, CalendarX, CalendarDays, Users, Settings, AlertTriangle, Paperclip, Trash2, Check, X, ChevronLeft, FileText, FolderOpen, Flag, Wallet,
  ChevronRight, Plus, HeartPulse, Stethoscope, ClipboardCheck,
  Filter, ListChecks, Hourglass, CheckCircle2, BellRing, ShieldCheck, Clock, Tag,
} from "lucide-react";
import { Champ as ChampI, Bloc, ChoixBoutons, Tuile, Recherche } from "../hse/habillageHse";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import Logo from "../Logo";
import { EnTeteFiche } from "../vuesFiche";
import VerrouModule from "../VerrouModule";
import { suivreUtilisateurs, messageErreur } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { Carte, Champ, Fenetre, Visionneuse, classeChamp, BoutonPdf, formatDateHeure } from "../caisse/ui";
import {
  TYPES_ABSENCE, TYPES_SAISIS, DUREES, MOTIFS_CONGE, NATURES_CONGE, STATUTS_CONGE,
  agentsRH, estServiceRH, joursDuConge, controlerAbsence, controlerConge, lignesPointage, alerteAgent, totauxAgent, filtrerLignes,
  peutSaisirRH, peutAccorderConge, peutVoirCertificat, peutParametrerRH, accesRH, formatJour, formatJours,
} from "../../functions/shared/rh/index.js";
import { suivreConfigRH, suivreAbsences, suivreConges, envoyerPieceRH, envoyerCertificatRH, lienCertificat, commandeRH } from "./rh-service";
import { exporterAbsences, exporterFicheAgent, libelleMoisRH } from "./pdf-rh";
import { useDossiers, Dossiers, AlertesEcheances, ReferentielPieces } from "./DossiersRH";
import { SignalementsRH } from "./SignalementsRH";
import PaiementsRH from "./PaiementsRH";
import { personnesOps } from "../../functions/shared/operations/index.js";

export { accesRH };

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const COULEURS_TYPE = {
  non_justifiee: "bg-red-100 text-red-800", justifiee: "bg-amber-100 text-amber-800",
  conge_exceptionnel: "bg-indigo-100 text-indigo-800", conge_maladie: "bg-sky-100 text-sky-800",
};
const BARRES_TYPE = { non_justifiee: "bg-red-500", justifiee: "bg-amber-400", conge_exceptionnel: "bg-indigo-500", conge_maladie: "bg-sky-500" };
const COURT_TYPE = { non_justifiee: "Non just.", justifiee: "Justif.", conge_exceptionnel: "Exc.", conge_maladie: "Maladie" };
const BORDURE_TYPE = { non_justifiee: "border-l-red-500", justifiee: "border-l-amber-400", conge_exceptionnel: "border-l-indigo-500", conge_maladie: "border-l-sky-500" };
const COULEURS_STATUT = {
  attente: "bg-amber-100 text-amber-800", accorde: "bg-emerald-100 text-emerald-800", refuse: "bg-slate-200 text-slate-700",
  justificatif_attente: "bg-orange-100 text-orange-800", justifie: "bg-emerald-100 text-emerald-800", annule: "bg-purple-100 text-purple-800",
};
// Habillage du module (demande de David du 09/11/2026 : pages RH plus belles) : avatar, en-tête de page, chiffres clés
const TEINTES = ["bg-sky-100 text-sky-800", "bg-emerald-100 text-emerald-800", "bg-amber-100 text-amber-800", "bg-indigo-100 text-indigo-800", "bg-rose-100 text-rose-800", "bg-teal-100 text-teal-800"];
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
function Avatar({ nom, grand = false }) {
  const n = [...String(nom || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7);
  return <span aria-hidden className={`shrink-0 rounded-full flex items-center justify-center font-black ${grand ? "w-14 h-14 text-lg" : "w-9 h-9 text-xs"} ${TEINTES[n % TEINTES.length]}`}>{initiales(nom)}</span>;
}
const PAGES = {
  tableau: [LayoutDashboard, "Tableau de bord", "Ce qui demande votre attention aujourd’hui"],
  pointage: [CalendarX, "Absences", "Pointer une absence, retrouver et exporter les absences"],
  conges: [CalendarDays, "Congés", "Congés exceptionnels et congés maladie"],
  agents: [Users, "Agents", "Les absences de chaque personne"],
  dossiers: [FolderOpen, "Dossiers du personnel", "Pièces, contrats et échéances"],
  signalements: [Flag, "Signalements", "Signalements reçus et demandes d’explication"],
  paiements: [Wallet, "Paiements", "Demandes de paiement de la RH"],
  param: [Settings, "Paramètres RH", "Alerte d’absences et personnes habilitées"],
};
function EnTetePage({ vue }) {
  const [I, titre, sousTitre] = PAGES[vue] || PAGES.tableau;
  return (
    <div className="flex items-center gap-3">
      <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shadow-md shrink-0"><I className="w-5 h-5" /></span>
      <div className="min-w-0">
        <h2 className="text-xl font-black text-slate-900 leading-tight">{titre}</h2>
        <p className="text-xs text-slate-500">{sousTitre}</p>
      </div>
    </div>
  );
}
/** Chiffre clé du tableau de bord : touchable, mène à l'écran qui le traite */
function Chiffre({ valeur, libelle, Icone, ton, onClick }) {
  return (
    <button onClick={onClick} className={`text-left rounded-2xl p-3 bg-white/10 hover:bg-white/15 border border-white/15 ${valeur ? "" : "opacity-80"}`}>
      <div className="flex items-center justify-between"><span className="text-3xl font-black leading-none">{valeur}</span><span className={`w-8 h-8 rounded-xl flex items-center justify-center ${ton}`}><Icone className="w-4 h-4" /></span></div>
      <div className="text-[11px] font-bold mt-1.5 text-white/90 leading-tight">{libelle}</div>
    </button>
  );
}
const dateLongue = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const Etiquette = ({ classe, children }) => <span className={`inline-block shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-bold ${classe}`}>{children}</span>;

export default function RhApp({ session, onMenu, onToast }) {
  const [config, setConfig] = useState(null);
  const [absences, setAbsences] = useState(null);
  const [conges, setConges] = useState([]);
  const [personnel, setPersonnel] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  // Module protégé : code personnel à chaque ouverture (Direction et support dispensés) ; rien n'est lu avant
  const [ouvert, setOuvert] = useState(!!session.support || session.roleCaisse === "DG");
  useEffect(() => suivreConfigRH(setConfig), []);
  useEffect(() => (ouvert ? suivreAbsences(setAbsences) : undefined), [ouvert]);
  useEffect(() => (ouvert ? suivreConges(setConges) : undefined), [ouvert]);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  const u = session;
  // Tout le personnel (lot RH2 : absences des conducteurs saisies par les RH)
  const agents = useMemo(() => agentsRH(personnel?.personnel || [], utilisateurs, { tous: true }), [personnel, utilisateurs]);
  const lignes = useMemo(() => lignesPointage(absences || [], conges), [absences, conges]);
  // Point 18 (formation du 19/10/2026) : personnes des signalements et courriers (même liste que les Opérations)
  const personnesSignalement = useMemo(() => personnesOps(personnel?.personnel || [], utilisateurs), [personnel, utilisateurs]);
  // Navigation : Tableau, Absences, Congés, Agents (administratifs), Dossiers (tout le personnel, RH V2) ;
  // Paramètres depuis le Tableau
  // Demandes de paiement de la RH (04/11/2026) : directement dans la Caisse, pour un compte qui y a un rôle
  const vues = ["tableau", "pointage", "conges", "agents", "dossiers", "signalements", ...(session.roleCaisse ? ["paiements"] : [])];
  const [vue, setVue] = useVuePersistante("rh", "tableau");
  const [dossierOuvert, setDossierOuvert] = useState(null);
  const [ficheAgent, setFicheAgent] = useState(null);
  const ouvrirAgent = (cle) => { setFicheAgent(cle); setVue("agents"); };

  if (!config || (ouvert && absences === null)) {
    return <div className="min-h-screen bg-ls-blue-700 flex items-center justify-center"><Loader2 className="w-6 h-6 text-ls-orange-500 animate-spin" /></div>;
  }
  const ctx = { u, config, agents, absences, conges, lignes, utilisateurs, onToast, ouvrirAgent, aller: setVue,
    ouvrirDossier: (m) => { setDossierOuvert(m); setVue("dossiers"); }, ouvrirParametres: peutParametrerRH(u) ? () => setVue("param") : null };
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white flex items-center justify-center shadow-md shrink-0 p-1"><Logo size={32} /></div>
            <div className="min-w-0">
              <div className="font-black text-base tracking-tight leading-tight">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
              <div className="text-ls-orange-300 text-[10px] font-mono tracking-widest leading-tight">RESSOURCES HUMAINES</div>
            </div>
          </div>
          <button onClick={onMenu} title="Mon compte"
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ls-blue-800 hover:bg-ls-blue-900 text-sm border border-ls-blue-500 max-w-[55vw]">
            <User className="w-4 h-4 text-ls-orange-400 shrink-0" /><span className="truncate">{session.nom}</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {!ouvert && <VerrouModule session={session} module="rh" titre="Ressources humaines" onOuvert={() => setOuvert(true)} onToast={onToast} />}
        {ouvert && (<>
        {!(vue === "agents" && ficheAgent) && !(vue === "dossiers" && dossierOuvert) && <EnTetePage vue={vue} />}
        {!agents.length && (
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Aucun agent de la catégorie « ADMINISTRATION » trouvé dans la liste du personnel.
          </div>
        )}
        {vue === "tableau" && <TableauDeBord {...ctx} />}
        <EcransDossiers vue={vue} ctx={ctx} ouvert={dossierOuvert} setOuvert={setDossierOuvert} />
        {vue === "pointage" && <Pointage {...ctx} />}
        {vue === "conges" && <Conges {...ctx} />}
        {vue === "agents" && (ficheAgent
          ? <FicheAgent {...ctx} cle={ficheAgent} onRetour={() => setFicheAgent(null)} />
          : <ListeAgents {...ctx} />)}
        {vue === "param" && <Parametres {...ctx} />}
        {vue === "signalements" && <SignalementsRH personnes={personnesSignalement} onToast={onToast} session={session} />}
        {vue === "paiements" && <PaiementsRH session={session} onToast={onToast} />}
        </>)}
      </main>

      {ouvert && <nav className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        <div className={`max-w-3xl mx-auto grid gap-0.5 px-1 py-1 ${vues.length > 6 ? "grid-cols-7" : "grid-cols-6"}`}>
          {vues.map((v) => {
            const [I, l] = { tableau: [LayoutDashboard, "Tableau"], pointage: [CalendarX, "Absences"], conges: [CalendarDays, "Congés"], agents: [Users, "Agents"], dossiers: [FolderOpen, "Dossiers"], signalements: [Flag, "Signalés"], paiements: [Wallet, "Paiements"] }[v];
            return (
              <button key={v} onClick={() => { setVue(v); if (v === "agents") setFicheAgent(null); if (v === "dossiers") setDossierOuvert(null); }}
                aria-current={vue === v ? "page" : undefined}
                className={`py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10.5px] font-bold transition-colors ${vue === v ? "bg-ls-blue-50 text-ls-blue-700" : "text-slate-500 hover:text-slate-700"}`}>
                <I className={`w-5 h-5 ${vue === v ? "stroke-[2.5]" : ""}`} />{l}
              </button>
            );
          })}
        </div>
      </nav>}
    </div>
  );
}

/**
 * Écrans des dossiers salariés (RH V2) : abonnements ouverts une fois le module déverrouillé ; échéances et conformité
 * sur le Tableau, liste et fiches dans Dossiers, référentiel des pièces dans les Paramètres.
 */
function EcransDossiers({ vue, ctx, ouvert, setOuvert }) {
  const dossiers = useDossiers();
  const personnes = ctx.utilisateurs.filter((x) => x.actif !== false);
  if (vue === "tableau") return (<>
    {ctx.ouvrirParametres && <button onClick={ctx.ouvrirParametres} className="w-full py-3 px-4 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 font-bold text-sm flex items-center gap-3"><Settings className="w-4 h-4 text-ls-blue-700" /><span className="flex-1 text-left">Paramètres RH<span className="block text-[11px] font-normal text-slate-500">Seuil d’alerte, personnes habilitées, pièces des dossiers</span></span><ChevronRight className="w-4 h-4 text-slate-400" /></button>}
    <AlertesEcheances dossiers={dossiers} onOuvrir={ctx.ouvrirDossier} onToast={ctx.onToast} />
  </>);
  if (vue === "dossiers") return <Dossiers u={ctx.u} dossiers={dossiers} onToast={ctx.onToast} ouvert={ouvert} setOuvert={setOuvert} personnes={personnes} />;
  if (vue === "param") return <ReferentielPieces u={ctx.u} dossiers={dossiers} onToast={ctx.onToast} />;
  return null;
}

/** Agents en alerte « Absences répétées » aujourd'hui */
const alertes = (agents, absences, config) => agents
  .map((a) => ({ agent: a, alerte: alerteAgent(a.cle, absences, config, aujourdhui()) }))
  .filter((x) => x.alerte);

function BandeauAlerte({ agent, alerte, onClick }) {
  return (
    <button onClick={onClick} className="w-full text-left rounded-2xl bg-gradient-to-r from-red-600 to-red-500 text-white p-3 text-sm flex items-start gap-3 shadow-sm">
      <span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0"><AlertTriangle className="w-5 h-5" /></span>
      <span className="flex-1 min-w-0">
        <span className="block font-black">Absences répétées{agent ? ` — ${agent.nom}` : ""}</span>
        <span className="block text-xs text-white/90">{alerte.nombre} absences non justifiées : {alerte.dates.map(formatJour).join(", ")}</span>
      </span>
      {onClick && <ChevronRight className="w-4 h-4 mt-2.5 shrink-0" />}
    </button>
  );
}

// ---------------------------------------------------------------- Tableau de bord
function TableauDeBord({ u, config, agents, absences, conges, lignes, ouvrirAgent, onToast, aller }) {
  const jour = aujourdhui();
  const enAlerte = alertes(agents, absences, config);
  const absentsDuJour = lignes.filter((l) => l.date === jour);
  const aAccorder = conges.filter((c) => c.nature === "exceptionnel" && c.statut === "attente");
  const certificats = conges.filter((c) => c.nature === "maladie" && c.statut === "justificatif_attente");
  const mois = jour.slice(0, 7);
  const duMois = lignes.filter((l) => l.date.startsWith(mois));
  const parType = Object.keys(TYPES_ABSENCE).map((k) => [k, duMois.filter((l) => l.type === k).reduce((s, l) => s + l.jours, 0)]);
  const totalMois = parType.reduce((s, [, n]) => s + n, 0);
  const prenom = String(u.nom || "").split(/\s+/).slice(-1)[0] || "";
  const saisie = peutSaisirRH(u, config);
  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white p-4 shadow-lg space-y-3">
        <div>
          <p className="text-xs text-white/70 first-letter:uppercase">{dateLongue(jour)}</p>
          <p className="text-lg font-black">Bonjour{prenom ? ` ${prenom.charAt(0)}${prenom.slice(1).toLowerCase()}` : ""} 👋</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Chiffre valeur={absentsDuJour.length} libelle={absentsDuJour.length > 1 ? "absents ou en congé aujourd’hui" : "absent ou en congé aujourd’hui"} Icone={CalendarX} ton="bg-white/20" onClick={() => aller("pointage")} />
          <Chiffre valeur={aAccorder.length} libelle={aAccorder.length > 1 ? "congés exceptionnels à accorder" : "congé exceptionnel à accorder"} Icone={ClipboardCheck} ton={aAccorder.length ? "bg-ls-orange-500" : "bg-white/20"} onClick={() => aller("conges")} />
          <Chiffre valeur={certificats.length} libelle={certificats.length > 1 ? "certificats médicaux attendus" : "certificat médical attendu"} Icone={Stethoscope} ton={certificats.length ? "bg-ls-orange-500" : "bg-white/20"} onClick={() => aller("conges")} />
          <Chiffre valeur={enAlerte.length} libelle={enAlerte.length > 1 ? "alertes d’absences répétées" : "alerte d’absences répétées"} Icone={AlertTriangle} ton={enAlerte.length ? "bg-red-500" : "bg-white/20"} onClick={() => aller("agents")} />
        </div>
      </section>
      {saisie && (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => aller("pointage")} className="py-3 rounded-2xl bg-white border-2 border-slate-200 font-bold text-sm text-slate-800 flex items-center justify-center gap-2 shadow-sm"><Plus className="w-4 h-4 text-ls-blue-700" /> Pointer une absence</button>
          <button onClick={() => aller("conges")} className="py-3 rounded-2xl bg-white border-2 border-slate-200 font-bold text-sm text-slate-800 flex items-center justify-center gap-2 shadow-sm"><HeartPulse className="w-4 h-4 text-indigo-600" /> Saisir un congé</button>
        </div>
      )}
      {enAlerte.map(({ agent, alerte }) => <BandeauAlerte key={agent.cle} agent={agent} alerte={alerte} onClick={() => ouvrirAgent(agent.cle)} />)}
      <Carte titre={`Aujourd’hui — ${formatJour(jour)}`}>
        {absentsDuJour.length ? <div>{absentsDuJour.map((l) => <LigneAbsence key={l.id} l={l} onAgent={ouvrirAgent} />)}</div>
          : <p className="text-sm text-slate-500 flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600" /> Tout le monde est là : aucune absence ni congé aujourd’hui.</p>}
      </Carte>
      {aAccorder.length > 0 && (
        <Carte titre={`Congés exceptionnels à accorder (${aAccorder.length})`}>
          {aAccorder.map((c) => <CarteConge key={c.id} c={c} u={u} config={config} onToast={onToast} />)}
          {!peutAccorderConge(u) && <p className="text-xs text-slate-500">L’accord est donné par M. ou Mme SOULAMA dans l’application.</p>}
        </Carte>
      )}
      {certificats.length > 0 && (
        <Carte titre={`Congés maladie : certificat en attente (${certificats.length})`}>
          {certificats.map((c) => <CarteConge key={c.id} c={c} u={u} config={config} onToast={onToast} />)}
        </Carte>
      )}
      <Carte titre={`Ce mois-ci — ${libelleMoisRH(mois)}`}>
        <div className="space-y-2.5">
          {parType.map(([k, n]) => (
            <div key={k}>
              <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-full ${BARRES_TYPE[k]}`} />{TYPES_ABSENCE[k]}</span><b>{formatJours(n)}</b></div>
              <div className="h-2 rounded-full bg-slate-100 mt-1 overflow-hidden"><div className={`h-full rounded-full ${BARRES_TYPE[k]}`} style={{ width: `${totalMois ? Math.max(4, (n / totalMois) * 100) : 0}%` }} /></div>
            </div>
          ))}
          <p className="text-xs text-slate-500 pt-1 border-t border-slate-100">Total du mois : <b>{formatJours(totalMois)}</b></p>
        </div>
      </Carte>
      <p className="text-xs text-slate-500">Alerte : {config.seuil} absences non justifiées sur {config.fenetre} jours (modifiable dans Paramètres).</p>
    </div>
  );
}

function LigneAbsence({ l, onAgent, onSupprimer }) {
  return (
    <div className={`flex items-start gap-3 rounded-2xl border border-slate-200 border-l-4 ${BORDURE_TYPE[l.type] || "border-l-slate-300"} bg-white p-2.5 shadow-sm`}>
      <Avatar nom={l.agent} />
      <div className="flex-1 min-w-0">
        <button onClick={() => onAgent?.(l.cle)} className="font-bold text-sm text-slate-900 text-left hover:text-ls-blue-700">{l.agent}</button>
        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
          <span className="text-xs text-slate-600">{formatJour(l.date)}</span>
          <Etiquette classe={COULEURS_TYPE[l.type]}>{TYPES_ABSENCE[l.type]}</Etiquette>
          <span className="text-xs text-slate-600">{DUREES[l.duree]?.libelle}</span>
        </div>
        {l.observation && <div className="text-xs text-slate-500 mt-0.5">{l.observation}</div>}
        {l.piece && <a href={l.piece.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-ls-blue-700 underline inline-flex items-center gap-1"><Paperclip className="w-3 h-3" /> {l.piece.nom}</a>}
      </div>
      {onSupprimer && l.source === "absence" && (
        <button onClick={() => onSupprimer(l)} aria-label="Retirer ce pointage" className="p-2 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Filtres (agent, type, jour / période / mois)
const FILTRE_VIDE = { cle: "", type: "", mode: "mois", jour: "", mois: "", du: "", au: "" };
function bornes(f) {
  if (f.mode === "jour" && f.jour) return { du: f.jour, au: f.jour };
  if (f.mode === "mois" && f.mois) return { du: `${f.mois}-01`, au: `${f.mois}-31` };
  if (f.mode === "periode") return { du: f.du, au: f.au };
  return {};
}
function resume(f, agents) {
  const b = bornes(f);
  return [
    f.cle && `Agent : ${agents.find((a) => a.cle === f.cle)?.nom || f.cle}`,
    f.type && `Type : ${TYPES_ABSENCE[f.type]}`,
    f.mode === "mois" && f.mois ? `Mois : ${libelleMoisRH(f.mois)}` : b.du || b.au ? `Du ${formatJour(b.du) || "…"} au ${formatJour(b.au) || "…"}` : "",
  ].filter(Boolean).join(" · ") || "Toutes les absences et tous les congés";
}

function Filtres({ f, setF, agents }) {
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <ChampI label="Agent" Icone={User} teinte="rose">
          <Select value={f.cle} onChange={(e) => set("cle", e.target.value)} className={classeChamp} aria-label="Agent">
            <option value="">Tous les agents</option>
            {agents.map((a) => <option key={a.cle} value={a.cle}>{a.nom}</option>)}
          </Select>
        </ChampI>
        <ChampI label="Type d’absence" Icone={Tag} teinte="ambre">
          <Select value={f.type} onChange={(e) => set("type", e.target.value)} className={classeChamp} aria-label="Type d'absence">
            <option value="">Tous les types</option>
            {Object.entries(TYPES_ABSENCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </ChampI>
      </div>
      <ChampI label="Période" Icone={CalendarDays} teinte="violet">
        <ChoixBoutons options={[["jour", "Jour", CalendarDays], ["periode", "Période", CalendarDays], ["mois", "Mois", CalendarDays]]} value={f.mode} onChange={(v) => set("mode", v)} colonnes={3} />
      </ChampI>
      <div className="grid grid-cols-2 gap-2">
        {f.mode === "jour" && <ChampI label="Date" className="col-span-2"><input type="date" value={f.jour} onChange={(e) => set("jour", e.target.value)} className={classeChamp} /></ChampI>}
        {f.mode === "mois" && <ChampI label="Mois" Icone={CalendarDays} teinte="violet" className="col-span-2"><input type="month" value={f.mois} onChange={(e) => set("mois", e.target.value)} className={classeChamp} /></ChampI>}
        {f.mode === "periode" && (<>
          <ChampI label="Du"><input type="date" value={f.du} onChange={(e) => set("du", e.target.value)} className={classeChamp} aria-label="Du" /></ChampI>
          <ChampI label="Au"><input type="date" value={f.au} onChange={(e) => set("au", e.target.value)} className={classeChamp} aria-label="Au" /></ChampI>
        </>)}
      </div>
      <button onClick={() => setF(FILTRE_VIDE)} className="text-xs font-bold text-ls-blue-700 underline">Réinitialiser les filtres</button>
    </div>
  );
}

// ---------------------------------------------------------------- Pointage des absences
function Pointage({ u, config, agents, absences, conges, lignes, onToast, ouvrirAgent }) {
  const [f, setF] = useState(FILTRE_VIDE);
  const [aSupprimer, setASupprimer] = useState(null);
  const liste = filtrerLignes(lignes, { cle: f.cle, type: f.type, ...bornes(f) });
  const total = liste.reduce((s, l) => s + l.jours, 0);
  const saisie = peutSaisirRH(u, config);
  return (
    <div className="space-y-4">
      {saisie && <FormAbsence u={u} agents={agents} absences={absences} conges={conges} onToast={onToast} />}
      <Bloc Icone={Filter} titre="Filtres" teinte="ardoise">
        <Filtres f={f} setF={setF} agents={agents} />
      </Bloc>
      <div className="grid grid-cols-3 gap-2">
        <Tuile libelle="Lignes" valeur={liste.length} Icone={ListChecks} teinte="bleu" />
        <Tuile libelle="Jours" valeur={formatJours(total)} Icone={CalendarDays} teinte="orange" />
        <Tuile libelle="Non justifiées" valeur={liste.filter((l) => l.type === "non_justifiee").length} Icone={AlertTriangle} teinte="rose" alerte={liste.some((l) => l.type === "non_justifiee")} />
      </div>
      <Carte titre="Absences et congés" Icone={CalendarX} classe={TEINTE.bleu}>
        <p className="text-[11px] text-slate-500">{resume(f, agents)}</p>
        <div className="space-y-2">
          {liste.length ? liste.map((l) => <LigneAbsence key={l.id} l={l} onAgent={ouvrirAgent} onSupprimer={saisie ? setASupprimer : null} />)
            : <p className="text-sm text-slate-500">Aucune ligne avec ces filtres.</p>}
        </div>
        <div className="flex justify-end"><div className="w-full sm:w-56"><BoutonPdf onToast={onToast} disabled={!liste.length} onExporter={() => exporterAbsences(liste, { filtres: resume(f, agents), auteur: u.nom })} /></div></div>
      </Carte>
      {aSupprimer && (
        <Confirmation titre="Retirer ce pointage ?" texte={`${aSupprimer.agent} — ${formatJour(aSupprimer.date)} — ${TYPES_ABSENCE[aSupprimer.type]}`}
          onClose={() => setASupprimer(null)} onToast={onToast}
          action={() => commandeRH("supprimerAbsenceRH", { id: aSupprimer.id })} message="Pointage retiré" />
      )}
    </div>
  );
}

function FormAbsence({ u, agents, absences, conges, onToast }) {
  const vide = { date: aujourdhui(), cle: "", type: "", duree: "journee", observation: "" };
  const [a, setA] = useState(vide);
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const champFichier = useRef(null);
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }));
  const erreur = controlerAbsence(a, { agents, absences, conges, aujourdhui: aujourdhui() });
  const agent = agents.find((x) => x.cle === a.cle);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const piece = fichier ? await envoyerPieceRH(fichier) : null;
      await commandeRH("enregistrerAbsenceRH", { ...a, piece });
      onToast("✅ Absence enregistrée");
      setA({ ...vide, date: a.date });
      setFichier(null);
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally { setEnvoi(false); }
  };
  const manque = (v) => (String(v ?? "").trim() ? "" : "!border-red-400 !bg-red-50");
  return (
    <Carte titre="Pointer une absence" Icone={CalendarX} classe={TEINTE.orange}>
      <div className="grid grid-cols-2 gap-3">
        <ChampI label="Date" requis><input type="date" value={a.date} max={aujourdhui()} onChange={(e) => set("date", e.target.value)} className={`${classeChamp} ${manque(a.date)}`} /></ChampI>
        <ChampI label="Durée" requis>
          <ChoixBoutons options={Object.entries(DUREES).map(([k, d]) => [k, d.libelle])} value={a.duree} onChange={(v) => set("duree", v)} colonnes={2} />
        </ChampI>
        <ChampI label="Agent" requis className="col-span-2" Icone={User} teinte="rose">
          <Select value={a.cle} onChange={(e) => set("cle", e.target.value)} className={`${classeChamp} ${manque(a.cle)}`}>
            <option value="">Choisir l’agent</option>
            {agents.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}
          </Select>
        </ChampI>
        <ChampI label="Type d’absence" requis className="col-span-2" Icone={Tag} teinte="ambre">
          <ChoixBoutons options={TYPES_SAISIS.map((k) => [k, TYPES_ABSENCE[k], k === "justifiee" ? CheckCircle2 : AlertTriangle])} value={a.type} onChange={(v) => set("type", v)} couleur="orange" colonnes={2} />
        </ChampI>
        <ChampI label="Observation (facultatif)" className="col-span-2">
          <input value={a.observation} onChange={(e) => set("observation", e.target.value)} placeholder="ex. Rendez-vous administratif" className={classeChamp} />
        </ChampI>
      </div>
      <p className="text-xs text-slate-500">Congés exceptionnels et congés maladie : onglet <b>Congés</b>, ils s’ajoutent ensuite tout seuls ici.</p>
      {agent && estServiceRH(agent) && <p className="text-xs text-slate-500">Service RH : pas de pointage le week-end.</p>}
      <ChoixFichier fichier={fichier} setFichier={setFichier} champ={champFichier} label="Joindre une pièce justificative (facultatif)" />
      {erreur && a.cle && a.type && <p className="text-sm font-bold text-red-700">{erreur}</p>}
      <button disabled={!!erreur || envoi} onClick={envoyer}
        className="w-full py-3 rounded-xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer l’absence
      </button>
    </Carte>
  );
}

function ChoixFichier({ fichier, setFichier, champ, label }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <input ref={champ} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setFichier(e.target.files?.[0] || null)} />
      <button type="button" onClick={() => champ.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50 text-ls-blue-700 font-bold text-xs">
        <Paperclip className="w-4 h-4" /> {fichier ? "Changer le fichier" : label}
      </button>
      {fichier && <span className="text-xs text-slate-600 truncate">{fichier.name} <button onClick={() => setFichier(null)} className="text-red-600 font-bold">retirer</button></span>}
    </div>
  );
}

function Confirmation({ titre, texte, action, onClose, onToast, message, motif = false, libelleMotif = "Motif" }) {
  const [m, setM] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    setEnvoi(true);
    try { await action(m); onToast("✅ " + message); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={titre} onClose={onClose}>
      <p className="text-sm text-slate-700">{texte}</p>
      {motif && <Champ label={libelleMotif} requis><input value={m} onChange={(e) => setM(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={envoi || (motif && m.trim().length < 4)} onClick={valider}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Confirmer"}</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Congés
function Conges({ u, config, agents, absences, conges, onToast }) {
  const [form, setForm] = useState(null);
  const [filtre, setFiltre] = useState("ouverts");
  const liste = conges
    .filter((c) => filtre === "tous" || !["annule", "refuse"].includes(c.statut))
    .sort((a, b) => b.debut.localeCompare(a.debut));
  const nb = (test) => conges.filter(test).length;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Tuile libelle="En attente" valeur={nb((c) => c.statut === "attente")} sous="accord Direction" Icone={Hourglass} teinte="ambre" />
        <Tuile libelle="Accordés" valeur={nb((c) => c.statut === "accorde")} Icone={CheckCircle2} teinte="vert" />
        <Tuile libelle="Maladie" valeur={nb((c) => c.nature === "maladie" && !["annule", "refuse"].includes(c.statut))} Icone={Stethoscope} teinte="ciel" />
      </div>
      {peutSaisirRH(u, config) && !form && (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setForm("exceptionnel")} className="py-3 rounded-2xl bg-gradient-to-br from-indigo-600 to-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"><Plus className="w-4 h-4" /> Congé exceptionnel</button>
          <button onClick={() => setForm("maladie")} className="py-3 rounded-2xl bg-gradient-to-br from-sky-600 to-sky-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"><Stethoscope className="w-4 h-4" /> Congé maladie</button>
        </div>
      )}
      {form && <FormConge nature={form} agents={agents} absences={absences} conges={conges} onToast={onToast} onFin={() => setForm(null)} />}
      <Carte titre={`Congés (${liste.length})`} Icone={CalendarDays} classe={TEINTE.indigo}>
        <ChoixBoutons options={[["ouverts", "En cours", Clock], ["tous", "Tous (refusés, annulés)", ListChecks]]} value={filtre} onChange={setFiltre} colonnes={2} />
        {liste.length ? liste.map((c) => <CarteConge key={c.id} c={c} u={u} config={config} onToast={onToast} />)
          : <p className="text-sm text-slate-500">Aucun congé.</p>}
      </Carte>
    </div>
  );
}

function FormConge({ nature, agents, absences, conges, onToast, onFin }) {
  const [c, setC] = useState({ nature, cle: "", debut: aujourdhui(), fin: aujourdhui(), motif: "", motifAutre: "", observation: "" });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const champFichier = useRef(null);
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const agent = agents.find((x) => x.cle === c.cle);
  const jours = agent ? joursDuConge(c.debut, c.fin, agent) : [];
  const erreur = controlerConge(c, { agents, absences, conges });
  const exceptionnel = nature === "exceptionnel";
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const fichierEnvoye = fichier ? await (exceptionnel ? envoyerPieceRH(fichier) : envoyerCertificatRH(fichier)) : null;
      await commandeRH("enregistrerCongeRH", { ...c, ...(exceptionnel ? { piece: fichierEnvoye } : { certificat: fichierEnvoye }) });
      onToast(exceptionnel ? "✅ Congé enregistré — en attente de l’accord de la Direction" : "✅ Congé maladie enregistré");
      onFin();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
      setEnvoi(false);
    }
  };
  const manque = (v) => (String(v ?? "").trim() ? "" : "!border-red-400 !bg-red-50");
  return (
    <Carte titre={NATURES_CONGE[nature]} Icone={nature === "exceptionnel" ? CalendarDays : Stethoscope} classe={nature === "exceptionnel" ? TEINTE.indigo : TEINTE.ciel}>
      <div className="grid grid-cols-2 gap-3">
        <ChampI label="Agent" requis className="col-span-2" Icone={User} teinte="rose">
          <Select value={c.cle} onChange={(e) => set("cle", e.target.value)} className={`${classeChamp} ${manque(c.cle)}`}>
            <option value="">Choisir l’agent</option>
            {agents.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}
          </Select>
        </ChampI>
        <ChampI label="Date de début" requis><input type="date" value={c.debut} onChange={(e) => set("debut", e.target.value)} className={classeChamp} /></ChampI>
        <ChampI label="Date de fin" requis><input type="date" value={c.fin} min={c.debut} onChange={(e) => set("fin", e.target.value)} className={classeChamp} /></ChampI>
        {exceptionnel && (
          <ChampI label="Motif" requis className="col-span-2">
            <Select value={c.motif} onChange={(e) => set("motif", e.target.value)} className={`${classeChamp} ${manque(c.motif)}`}>
              <option value="">Choisir le motif</option>
              {MOTIFS_CONGE.map((m) => <option key={m} value={m}>{m === "Autre" ? "Autre (à préciser)" : m}</option>)}
            </Select>
          </ChampI>
        )}
        {exceptionnel && c.motif === "Autre" && (
          <ChampI label="Préciser le motif" requis className="col-span-2"><input value={c.motifAutre} onChange={(e) => set("motifAutre", e.target.value)} className={`${classeChamp} ${manque(c.motifAutre)}`} /></ChampI>
        )}
        <ChampI label="Observation (facultatif)" className="col-span-2"><input value={c.observation} onChange={(e) => set("observation", e.target.value)} className={classeChamp} /></ChampI>
      </div>
      {agent && (
        <div className="rounded-2xl border border-ls-blue-100 bg-ls-blue-50 px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-ls-blue-700">Nombre de jours{estServiceRH(agent) ? <span className="block normal-case font-normal text-[11px]">service RH : samedis et dimanches non comptés</span> : null}</span>
          <b className="text-2xl font-black text-ls-blue-800">{jours.length}</b>
        </div>
      )}
      <ChoixFichier fichier={fichier} setFichier={setFichier} champ={champFichier}
        label={exceptionnel ? "Joindre un justificatif ou la note d’accord (facultatif)" : "Joindre le certificat ou l’arrêt de travail"} />
      {!exceptionnel && !fichier && <p className="text-xs text-orange-700">Sans certificat, le congé reste « Justificatif en attente » ; il pourra être joint plus tard. Il ne sera visible que par la RAF et la Direction.</p>}
      {exceptionnel && <p className="text-xs text-slate-500">Le congé ne compte comme « Accordé » qu’après l’accord de M. ou Mme SOULAMA dans l’application.</p>}
      {erreur && c.cle && <p className="text-sm font-bold text-red-700">{erreur}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onFin} className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm">Annuler</button>
        <button disabled={!!erreur || envoi} onClick={envoyer}
          className="py-3 rounded-xl bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer"}</button>
      </div>
    </Carte>
  );
}

function CarteConge({ c, u, config, onToast }) {
  const [action, setAction] = useState(null);
  const [zoom, setZoom] = useState(null);
  const ouvrirCertificat = async () => {
    try {
      const { url, pdf } = await lienCertificat(c.id);
      pdf ? window.open(url, "_blank", "noopener") : setZoom(url);
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const motif = c.nature === "exceptionnel" ? (c.motif === "Autre" ? c.motifAutre : c.motif) : "";
  const ouvert = !["annule", "refuse"].includes(c.statut);
  return (
    <div className={`rounded-2xl border border-slate-200 border-l-4 ${BORDURE_TYPE[c.nature === "exceptionnel" ? "conge_exceptionnel" : "conge_maladie"]} bg-white p-3 space-y-2 shadow-sm ${ouvert ? "" : "opacity-70"}`}>
      <div className="flex items-start gap-3">
        <Avatar nom={c.agent} />
        <div className="flex-1 min-w-0 space-y-1">
          <b className="block text-sm text-slate-900">{c.agent}</b>
          <div className="flex flex-wrap gap-1.5">
            <Etiquette classe={COULEURS_TYPE[c.nature === "exceptionnel" ? "conge_exceptionnel" : "conge_maladie"]}>{NATURES_CONGE[c.nature]}</Etiquette>
            <Etiquette classe={COULEURS_STATUT[c.statut]}>{STATUTS_CONGE[c.statut]}</Etiquette>
          </div>
        </div>
        <div className="text-right shrink-0"><div className="text-xl font-black text-slate-900 leading-none">{String(c.nb).replace(".", ",")}</div><div className="text-[10px] font-bold text-slate-500 uppercase">jour(s)</div></div>
      </div>
      <div className="flex items-center gap-1.5 text-xs text-slate-700 rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-1.5"><CalendarDays className="w-3.5 h-3.5 text-violet-600 shrink-0" /><span>Du <b>{formatJour(c.debut)}</b> au <b>{formatJour(c.fin)}</b>{motif ? ` · ${motif}` : ""}</span></div>
      {c.observation && <div className="text-xs text-slate-500">{c.observation}</div>}
      {c.accord && <div className="text-xs text-slate-600">{c.statut === "accorde" ? "Accordé" : "Refusé"} par {c.accord.by?.nom} le {formatDateHeure(c.accord.at)}{c.accord.note ? ` · « ${c.accord.note} »` : ""}</div>}
      {c.annulation && <div className="text-xs text-slate-600">Annulé par {c.annulation.by?.nom} · {c.annulation.motif}</div>}
      {c.piece && <a href={c.piece.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-ls-blue-700 underline inline-flex items-center gap-1"><Paperclip className="w-3 h-3" /> {c.piece.nom}</a>}
      <div className="flex flex-wrap gap-2 pt-1">
        {c.nature === "exceptionnel" && c.statut === "attente" && peutAccorderConge(u) && (<>
          <button onClick={() => setAction("accorder")} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Accorder</button>
          <button onClick={() => setAction("refuser")} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold text-xs flex items-center gap-1"><X className="w-3.5 h-3.5" /> Refuser</button>
        </>)}
        {c.nature === "maladie" && c.certificat && peutVoirCertificat(u) && (
          <button onClick={ouvrirCertificat} className="px-3 py-1.5 rounded-lg bg-sky-50 text-sky-800 font-bold text-xs flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Voir le certificat</button>
        )}
        {c.nature === "maladie" && c.certificat && !peutVoirCertificat(u) && <span className="text-xs text-slate-500">Certificat joint (visible par la RAF et la Direction)</span>}
        {c.nature === "maladie" && c.statut === "justificatif_attente" && peutSaisirRH(u, config) && (
          <button onClick={() => setAction("certificat")} className="px-3 py-1.5 rounded-lg bg-orange-100 text-orange-800 font-bold text-xs flex items-center gap-1"><Paperclip className="w-3.5 h-3.5" /> Joindre le certificat</button>
        )}
        {ouvert && peutSaisirRH(u, config) && (
          <button onClick={() => setAction("annuler")} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs">Annuler le congé</button>
        )}
      </div>
      {action === "accorder" && <Confirmation titre="Accorder ce congé ?" texte={`${c.agent} — ${formatJours(c.nb)} (${motif})`} onClose={() => setAction(null)} onToast={onToast}
        message="Congé accordé" action={() => commandeRH("deciderCongeRH", { id: c.id, decision: "accorde" })} />}
      {action === "refuser" && <Confirmation titre="Refuser ce congé ?" texte={`${c.agent} — ${formatJours(c.nb)} (${motif})`} onClose={() => setAction(null)} onToast={onToast}
        motif libelleMotif="Motif du refus" message="Congé refusé" action={(m) => commandeRH("deciderCongeRH", { id: c.id, decision: "refuse", note: m })} />}
      {action === "annuler" && <Confirmation titre="Annuler ce congé ?" texte={`${c.agent} — du ${formatJour(c.debut)} au ${formatJour(c.fin)}. Les jours sortent du pointage.`} onClose={() => setAction(null)} onToast={onToast}
        motif libelleMotif="Motif de l’annulation" message="Congé annulé" action={(m) => commandeRH("annulerCongeRH", { id: c.id, motif: m })} />}
      {action === "certificat" && <JoindreCertificat id={c.id} onClose={() => setAction(null)} onToast={onToast} />}
      {zoom && <Visionneuse url={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

/** Certificat ou arrêt de travail joint après coup (visible seulement par la RAF et la Direction) */
function JoindreCertificat({ id, onClose, onToast }) {
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const champ = useRef(null);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      await commandeRH("joindreCertificatRH", { id, certificat: await envoyerCertificatRH(fichier) });
      onToast("✅ Certificat joint");
      onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Joindre le certificat ou l’arrêt de travail" onClose={onClose}>
      <p className="text-xs text-slate-600">Visible seulement par la RAF et la Direction.</p>
      <ChoixFichier fichier={fichier} setFichier={setFichier} champ={champ} label="Choisir le fichier (photo ou PDF)" />
      <button disabled={!fichier || envoi} onClick={envoyer}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Joindre"}</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Agents et fiche agent
const cleAgentRecherche = (t) => String(t || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
function ListeAgents({ agents, absences, lignes, config, ouvrirAgent }) {
  const annee = aujourdhui().slice(0, 4);
  const [q, setQ] = useState("");
  const cherche = cleAgentRecherche(q);
  const visibles = agents.filter((a) => !cherche || cleAgentRecherche(`${a.nom} ${a.poste} ${a.site}`).includes(cherche))
    .map((a) => ({ a, alerte: alerteAgent(a.cle, absences, config, aujourdhui()) }))
    .sort((x, y) => !!y.alerte - !!x.alerte || x.a.nom.localeCompare(y.a.nom));
  return (
    <Carte titre={`Agents (${agents.length})`} Icone={Users} classe={TEINTE.bleu}>
      <Recherche value={q} onChange={setQ} placeholder="Rechercher un nom, un poste…" />
      {visibles.some((x) => x.alerte) && <p className="flex items-center gap-1.5 text-xs font-bold text-red-700 rounded-xl bg-red-50 border border-red-200 px-2.5 py-1.5"><AlertTriangle className="w-3.5 h-3.5" />{visibles.filter((x) => x.alerte).length} agent(s) en alerte « Absences répétées » (en tête de liste)</p>}
      {!visibles.length && <p className="text-sm text-slate-500">Aucun agent ne correspond.</p>}
      {visibles.map(({ a, alerte }) => {
        const t = totauxAgent(lignes.filter((l) => l.cle === a.cle)).annees[annee];
        return (
          <button key={a.cle} onClick={() => ouvrirAgent(a.cle)} className={`w-full text-left rounded-2xl border p-2.5 flex items-center gap-3 shadow-sm hover:shadow-md transition-shadow ${alerte ? "border-red-200 bg-red-50/40" : "border-slate-200 bg-white"}`}>
            <Avatar nom={a.nom} />
            <div className="flex-1 min-w-0">
              <div className="font-bold text-sm text-slate-900 truncate">{a.nom}</div>
              <div className="text-xs text-slate-500 truncate">{a.poste}{estServiceRH(a) ? " · service RH (pas le week-end)" : ""}</div>
              {alerte && <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-600 text-white text-[10.5px] font-bold"><AlertTriangle className="w-3 h-3" /> Absences répétées</span>}
            </div>
            <span className="text-right shrink-0"><b className="block text-sm text-slate-900">{formatJours(t?.total || 0)}</b><span className="text-[10px] text-slate-500">en {annee}</span></span>
            <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
          </button>
        );
      })}
    </Carte>
  );
}

function FicheAgent({ cle, agents, absences, lignes, config, u, onToast, onRetour }) {
  const agent = agents.find((a) => a.cle === cle) || { cle, nom: lignes.find((l) => l.cle === cle)?.agent || cle, poste: "" };
  const siennes = lignes.filter((l) => l.cle === cle);
  const alerte = alerteAgent(cle, absences, config, aujourdhui());
  const { mois, annees } = totauxAgent(siennes);
  const types = Object.keys(TYPES_ABSENCE);
  const anneeEnCours = aujourdhui().slice(0, 4);
  // Tableau commun (v276) : totaux d'absences par période
  const Totaux = ({ table, libelle }) => (
    <TableauCommun lignes={Object.keys(table).sort().reverse()} cle={(k) => k} largeurMin={360}
      colonnes={[
        { titre: "Période", rendu: (k) => <b className="whitespace-nowrap">{libelle(k)}</b> },
        ...types.map((t) => ({ titre: <span className="flex items-center gap-1 whitespace-nowrap" title={TYPES_ABSENCE[t]}><span className={`w-2 h-2 rounded-full ${BARRES_TYPE[t]}`} />{COURT_TYPE[t]}</span>, classe: "text-right", rendu: (k) => String(table[k][t] || 0).replace(".", ",") })),
        { titre: "Total", classe: "text-right", rendu: (k) => <b>{String(table[k].total).replace(".", ",")}</b> },
      ]} />
  );
  return (
    <div className="space-y-4">
      <button onClick={onRetour} className="flex items-center gap-1 text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Agents</button>
      {/* En-tête de la fiche (habillage du 09/11/2026) : mêmes informations qu'avant */}
      <EnTeteFiche Icone={() => <span className="text-base font-black">{initiales(agent.nom)}</span>} surTitre="Fiche agent" numero={`Absences ${anneeEnCours}`} mono={false}
        montant={formatJours(annees[anneeEnCours]?.total || 0)} montantLibelle={`Total ${anneeEnCours}`} couleur={alerte ? "#DC2626" : "#2E78D0"} titre={agent.nom}
        meta={[agent.poste, agent.site, estServiceRH(agent) && "Service RH : pas de travail le week-end"]}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {types.map((k) => (
            <div key={k} className={`rounded-2xl p-2.5 ${COULEURS_TYPE[k]}`}>
              <div className="text-lg font-black leading-none">{formatJours(annees[anneeEnCours]?.[k] || 0)}</div>
              <div className="text-[10.5px] font-bold mt-1 leading-tight">{TYPES_ABSENCE[k]} en {anneeEnCours}</div>
            </div>
          ))}
        </div>
      </EnTeteFiche>
      {alerte && <BandeauAlerte alerte={alerte} />}
      <Carte titre="Totaux par année (jours)">{Object.keys(annees).length ? <Totaux table={annees} libelle={(k) => k} /> : <p className="text-sm text-slate-500">Aucune absence.</p>}</Carte>
      <Carte titre="Totaux par mois (jours)">{Object.keys(mois).length ? <Totaux table={mois} libelle={libelleMoisRH} /> : <p className="text-sm text-slate-500">Aucune absence.</p>}</Carte>
      <Carte titre={`Historique (${siennes.length})`}>
        {siennes.map((l) => <LigneAbsence key={l.id} l={l} />)}
        <BoutonPdf onToast={onToast} onExporter={() => exporterFicheAgent(agent, siennes, { alerte, auteur: u.nom })} />
      </Carte>
    </div>
  );
}

// ---------------------------------------------------------------- Paramètres (RAF, Direction)
function Parametres({ config, utilisateurs, onToast }) {
  const [seuil, setSeuil] = useState(String(config.seuil));
  const [fenetre, setFenetre] = useState(String(config.fenetre));
  const [habilites, setHabilites] = useState(config.habilites);
  const [envoi, setEnvoi] = useState(false);
  const comptes = utilisateurs.filter((x) => x.actif !== false && !["DG", "RAF"].includes(x.roleCaisse)).sort((a, b) => a.nom.localeCompare(b.nom));
  const coche = (x) => setHabilites((h) => (h.some((y) => y.uid === x.uid) ? h.filter((y) => y.uid !== x.uid) : [...h, { uid: x.uid, nom: x.nom }]));
  const enregistrer = async () => {
    setEnvoi(true);
    try { await commandeRH("enregistrerConfigRH", { seuil: Number(seuil), fenetre: Number(fenetre), habilites }); onToast("✅ Paramètres enregistrés"); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    finally { setEnvoi(false); }
  };
  return (
    <div className="space-y-4">
      <Carte titre="Alerte « Absences répétées »" Icone={BellRing} classe={TEINTE.rose}>
        <div className="grid grid-cols-2 gap-3">
          <ChampI label="Nombre d’absences non justifiées" Icone={AlertTriangle} teinte="rose"><input type="number" min="1" max="30" value={seuil} onChange={(e) => setSeuil(e.target.value)} className={classeChamp} /></ChampI>
          <ChampI label="Sur une période de (jours)" Icone={CalendarDays} teinte="violet"><input type="number" min="1" max="365" value={fenetre} onChange={(e) => setFenetre(e.target.value)} className={classeChamp} /></ChampI>
        </div>
        <p className="text-xs text-slate-600 rounded-xl bg-rose-50 border border-rose-100 px-2.5 py-2">Alerte dès <b>{seuil || "?"}</b> absence(s) non justifiée(s) sur <b>{fenetre || "?"}</b> jour(s) : la RAF et la Direction reçoivent une notification.</p>
      </Carte>
      <Carte titre={`Personnes habilitées à saisir (${habilites.length})`} Icone={ShieldCheck} classe={TEINTE.vert}>
        <p className="text-xs text-slate-500">La RAF et la Direction ont toujours accès. Cochez les autres personnes qui pointent les absences et saisissent les congés (ex. KOUMA OUMOU, coordinatrice RH). Elles ne voient pas les certificats médicaux. Une personne cochée doit se connecter avec un mot de passe personnel et ouvrir le module avec son code personnel.</p>
        <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
          {comptes.map((x) => {
            const on = habilites.some((y) => y.uid === x.uid);
            return (
              <button key={x.uid} type="button" onClick={() => coche(x)} aria-pressed={on}
                className={`w-full text-left rounded-xl border-2 px-2.5 py-2 flex items-center gap-2.5 transition ${on ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${on ? "bg-emerald-600 border-emerald-600 text-white" : "border-slate-300 bg-white"}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                <Avatar nom={x.nom} />
                <span className="flex-1 min-w-0"><span className="block text-sm font-bold text-slate-800 break-words leading-tight">{x.nom}</span><span className="block text-[11px] text-slate-500">{x.poste || x.categorie || ""}</span></span>
              </button>
            );
          })}
        </div>
      </Carte>
      <button disabled={envoi} onClick={enregistrer} className="w-full py-3 rounded-xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{envoi ? "Enregistrement…" : "Enregistrer les paramètres"}
      </button>
    </div>
  );
}
