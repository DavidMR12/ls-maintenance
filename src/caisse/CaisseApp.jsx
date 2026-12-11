// =============================================================
// Module Caisse : demandes de dépenses, circuit de validation, paiement, reçu.
// Règles métier : functions/shared/caisse/ (mêmes fonctions que le serveur).
// =============================================================
import { Search } from "lucide-react";
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, Clock, Download, Plus, ListChecks, Settings, CircleDot, Banknote, CalendarDays,
  Check, Receipt, Camera, Loader2, WifiOff, Wallet, Bell, CheckSquare, Square, History,
  CheckCircle2, FileWarning, CreditCard, X, MapPin, Layers, RotateCcw, Truck, User, Hourglass, ChevronDown, FileText, Coins, Car, Image as ImageIcon,
} from "lucide-react";
import { EnTeteModule, EnTetePageModerne, BarreBas, ValeurAjustee, Chargement, ChargementZone } from "../habillage";
import { suivreUtilisateurs, suivreSitesAjoutes, messageErreur } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import { sitesEntrainement, estDemandeEntrainement } from "../../functions/shared/caisse/entrainement.js";
import {
  formatF, formatDate, aujourdhui, moisDe, decalerMois, libelleMois, norm, typeDe, peutVoirSolde, soldeBas, peutVoirOperations,
  etapeCourante, estDemandeur, aJustificatif, ETATS, etatDe, libelleEtat, justificatifsManquants,
  groupeAffichage, actionAttendue, classerParPriorite, titresGroupes, peutValider, peutValiderPdrEnCaisse, fournisseurManquant, infosEnAttente, peutRepondreInfos, sansRecuEnAttente,
  estDemandeMaintenance, estRepriseMaintenance, alerteAchatMaintenance, TEXTE_ALERTE_MAINTENANCE, COULEUR_ALERTE_MAINTENANCE,
  voitToutesLesDemandes, TYPES_N1, estValideurRations, TYPES_VALIDEUR_RATIONS, FILTRE_DATE_VIDE, plageDuFiltre, filtreActif, filtrerParDateEtMontant, resumeFiltre, montantPaye, resteAPayer, acomptesDe,
  droitAjoutPersonne, chauffeursDemande, libelleConcernes,
} from "../../functions/shared/caisse/index.js";
import MonCodeCaisse from "./CodeCaisse";
import {
  suivreConfigCaisse, suivreDemandesDuMois, suivreDemandesEnAttente, suivreDemandesATraiter, suivreMigrations,
  suivreMesDemandes, suivreDemandesTypesDuMois, suivreDemandesTypesEnAttente, suivreDemandesParPlage,
  suivrePersonnel, suivreSoldes, suivreMouvements, commandeCaisse,
} from "./caisse-service";
import { IconeType, EtiquetteEtat, EtiquetteEtatDouce, FriseTuiles, couleurEtat, nomsDesRoles, classeChamp, telechargerCsv, formatDateHeure, BoutonPdf, Fenetre, Champ } from "./ui";
import { exporterListeDemandes } from "./pdf";
import NouvelleDemande from "./NouvelleDemande";
import DetailDemande from "./DetailDemande";
import Parametres from "./Parametres";
import Pneus from "./Pneus";
import Solde, { AlerteSolde } from "./Solde";
import Operations from "./Operations";
import Historique from "./Historique";
import { suivreConfigOps } from "../operations/operations-service";
import { activerPushTelephone, pushActifPour } from "../push";

export default function CaisseApp({ session, onMenu, onToast }) {
  const [configBase, setConfigBase] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  // Sites d'entraînement (v376) proposés jusqu'au 11/12/2026 17 h, après les sites réels
  const config = useMemo(() => configBase && { ...configBase, sites: [...tousLesSites(sitesAjoutes), ...sitesEntrainement()] }, [configBase, sitesAjoutes]);
  const [mois, setMois] = useState(moisDe(aujourdhui()));
  const [duMois, setDuMois] = useState(null);
  const [enAttente, setEnAttente] = useState([]);
  const [aTraiter, setATraiter] = useState([]);
  const [erreurLecture, setErreurLecture] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  // Superviseurs désignés dans les Opérations : ajout de chauffeurs (04/11/2026) ; illisible → rôle SUP seulement
  const [cfgOps, setCfgOps] = useState(null);
  useEffect(() => suivreConfigOps(setCfgOps), []);
  const [vue, setVue] = useVuePersistante("caisse", "liste", { exclure: ["detail", "nouvelle"] });
  const [detailId, setDetailId] = useState(null);
  const [modif, setModif] = useState(null);
  const [filtre, setFiltre] = useState({ statut: "tous", site: "", service: "", q: "", dm: FILTRE_DATE_VIDE });
  const [online, setOnline] = useState(navigator.onLine);

  // Habilitation à payer et code de caisse : lus dans le profil (liste des comptes)
  const profil = utilisateurs.find((x) => x.uid === session.uid);
  const utilisateur = useMemo(() => ({
    uid: session.uid, nom: session.nom, roles: session.roleCaisse ? [session.roleCaisse] : [], support: !!session.support,
    payeur: profil?.payeur === true, codeCaisse: profil?.codeCaisse === true,
  }), [session.uid, session.nom, session.roleCaisse, session.support, profil?.payeur, profil?.codeCaisse]);
  // Ce que la personne peut lire (point 9) : tout, ou ses demandes (+ transport et ration pour le N1)
  const tout = voitToutesLesDemandes(utilisateur);
  // Types suivis hors de ses demandes : rations, transport, frais de route, prestations et carburant pour le N1 ; rations et transport pour le valideur RH (Mme SORO, 30/11/2026)
  const typesSuivis = utilisateur.roles.includes("N1") ? TYPES_N1 : estValideurRations(utilisateur) ? TYPES_VALIDEUR_RATIONS : null;
  const estN1 = !!typesSuivis;

  // Soldes : RAF, DG, caisse (et support) — les règles Firestore refusent les autres. `solde` = compte Wave
  const voitSolde = peutVoirSolde(utilisateur);
  const voitOperations = peutVoirOperations(utilisateur);
  const [soldes, setSoldes] = useState({});
  const solde = soldes.wave;
  const [mouvements, setMouvements] = useState([]);
  useEffect(() => (voitSolde ? suivreSoldes(setSoldes) : undefined), [voitSolde]);
  useEffect(() => (voitSolde ? suivreMouvements(setMouvements) : undefined), [voitSolde]);

  useEffect(() => suivreConfigCaisse(setConfigBase), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);

  // Personnes proposées dans les listes : personnel de la paie + comptes absents de cette liste
  const personnes = useMemo(() => {
    const liste = (personnel?.personnel || []).map((p) => ({ nom: p.nom, categorie: p.categorie || "AUTRES", poste: p.poste || "", site: p.site || "" }));
    const connus = new Set(liste.map((p) => norm(p.nom)));
    utilisateurs.filter((u) => u.actif !== false && !connus.has(norm(u.nom)))
      .forEach((u) => liste.push({ nom: u.nom, categorie: u.categorie || "AUTRES", poste: u.poste || "", site: u.site || "" }));
    return liste.sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, utilisateurs]);
  const [mes, setMes] = useState(null);
  useEffect(() => {
    if (tout) return suivreDemandesEnAttente(setEnAttente, setErreurLecture);
    if (estN1) return suivreDemandesTypesEnAttente(typesSuivis, setEnAttente, setErreurLecture);
    setEnAttente([]);
    return undefined;
  }, [tout, estN1]);
  useEffect(() => (tout ? suivreDemandesATraiter(setATraiter, setErreurLecture) : setATraiter([])), [tout]);
  useEffect(() => (tout ? setMes([]) : suivreMesDemandes(session.uid, setMes, setErreurLecture)), [tout, session.uid]);
  // Demandes écrites avant la v52 : l'état (à payer, justificatif en attente…) y est recopié une seule fois,
  // par le premier compte de Direction (ou le support) qui ouvre la Caisse
  const [migrations, setMigrations] = useState(null);
  useEffect(() => suivreMigrations(setMigrations), []);
  const migrationLancee = React.useRef(false);
  useEffect(() => {
    if (!migrations || migrations.etats || migrationLancee.current || !navigator.onLine) return;
    if (session.roleCaisse !== "DG") return;
    migrationLancee.current = true;
    commandeCaisse("recalculerEtatsDemandes", {}).catch((e) => console.error("États des demandes :", e));
  }, [migrations, session.roleCaisse]);
  // Lot 3 (une seule fois) : TRAORE IBRAHIMA valideur N1, habilitations à payer des comptes Caisse
  const profilsLances = React.useRef(false);
  useEffect(() => {
    if (!migrations || profilsLances.current || !navigator.onLine) return;
    if (migrations.profils && migrations.mouvements && migrations.finale && migrations.circuitN1Rh) return;
    if (session.roleCaisse !== "DG") return;
    profilsLances.current = true;
    if (!migrations.profils) commandeCaisse("migrerProfilsCaisse", {}).catch((e) => console.error("Profils Caisse :", e));
    // Lot 4 : compte et résumé de la demande dans les anciens mouvements (opérations journalières)
    if (!migrations.mouvements) commandeCaisse("completerMouvements", {}).catch((e) => console.error("Mouvements :", e));
    // v67 : validation finale de M. ou Mme SOULAMA ajoutée aux demandes déjà en circuit
    if (!migrations.finale) commandeCaisse("migrerValidationFinale", {}).catch((e) => console.error("Validation finale :", e));
    // v371 : rectification de la Direction (30/11/2026) : N1 valideur n° 1, Mme SORO n° 2 (rations, transport)
    if (!migrations.circuitN1Rh) commandeCaisse("ajusterCircuitsN1Rh", {}).catch((e) => console.error("Circuit N1 / RH :", e));
  }, [migrations, session.roleCaisse]);
  useEffect(() => {
    setDuMois(null);
    if (tout) return suivreDemandesDuMois(mois, setDuMois, setErreurLecture);
    if (estN1) return suivreDemandesTypesDuMois(typesSuivis, mois, setDuMois, setErreurLecture);
    setDuMois([]);
    return undefined;
  }, [mois, tout, estN1]);
  // Demandes du mois visibles : celles de la requête, plus ses propres demandes de ce mois
  const duMoisVu = useMemo(() => {
    if (tout) return duMois;
    if (duMois === null || mes === null) return null;
    const m = new Map();
    duMois.forEach((d) => m.set(d.id, d));
    mes.filter((d) => d.mois === mois).forEach((d) => m.set(d.id, d));
    return [...m.values()];
  }, [tout, duMois, mes, mois]);
  useEffect(() => {
    const maj = () => setOnline(navigator.onLine);
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  // Toutes les demandes chargées (mois affiché + en attente, à payer, à justifier de tous les mois)
  // Filtre de dates (jour, période, mois) : demandes de la plage, quel que soit le mois affiché.
  // Demandeurs et coursiers ont déjà toutes leurs demandes (`mes`).
  const plage = plageDuFiltre(filtre.dm);
  const [dansPlage, setDansPlage] = useState([]);
  useEffect(() => {
    setDansPlage([]);
    if (!plage || (!tout && !estN1)) return undefined;
    return suivreDemandesParPlage(plage, filtre.dm.champ, tout ? null : typesSuivis, setDansPlage, setErreurLecture);
  }, [plage?.de, plage?.a, filtre.dm.champ, tout, estN1]);

  const toutes = useMemo(() => {
    const m = new Map();
    dansPlage.forEach((d) => m.set(d.id, d));
    aTraiter.forEach((d) => m.set(d.id, d));
    enAttente.forEach((d) => m.set(d.id, d));
    (mes || []).forEach((d) => m.set(d.id, d));
    (duMoisVu || []).forEach((d) => m.set(d.id, d));
    return [...m.values()];
  }, [duMoisVu, enAttente, aTraiter, mes, dansPlage]);

  const ouvrir = (id) => { setDetailId(id); setVue("detail"); window.scrollTo(0, 0); };
  const aller = (v) => { setVue(v); if (v !== "nouvelle") setModif(null); window.scrollTo(0, 0); };

  if (!config) {
    return <Chargement />;
  }

  const estDG = utilisateur.roles.includes("DG");
  const contexte = { config, utilisateur, utilisateurs, personnes, toutes, onToast };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <EnTeteModule module="CAISSE" session={session} onMenu={onMenu}>
        {voitSolde && solde !== undefined && (
          <button onClick={() => aller("solde")} title="Solde Wave de la caisse"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-black border shrink-0 ${
              solde && soldeBas(solde.montant, config.seuilSolde) ? "bg-gradient-to-r from-red-600 to-red-500 border-red-300 text-white" : "bg-white/5 hover:bg-white/10 border-white/25 text-ls-orange-200"}`}>
            <Wallet className="w-4 h-4" />{solde && <span className="hidden min-[440px]:inline whitespace-nowrap">{formatF(solde.montant)}</span>}
          </button>
        )}
        {!online && (
          <span title="Hors connexion" className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-ls-orange-600/40 border border-ls-orange-300/40 text-ls-orange-100 text-xs font-bold shrink-0">
            <WifiOff className="w-3.5 h-3.5" /><span className="hidden sm:inline">Hors ligne</span>
          </span>
        )}
      </EnTeteModule>

      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {voitSolde && vue !== "solde" && <AlerteSolde solde={solde} seuil={config.seuilSolde} onOuvrir={() => aller("solde")} />}
        {erreurLecture && (
          <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800">
            Lecture des demandes impossible ({erreurLecture.code || "erreur"}). Vérifiez votre connexion ou demandez à la Direction de vérifier votre rôle Caisse.
          </div>
        )}
        {vue === "liste" && <EnTetePageModerne Icone={ListChecks} titre="Demandes de dépenses" sousTitre={sousTitreCaisse(utilisateur)} decor={<IllustrationPortefeuille />} />}
        {vue === "liste" && ["OPS", "RAF", "DG"].includes(session.roleCaisse) && (
          <ProposerNotifications session={session} onToast={onToast} />
        )}
        {vue === "liste" && voitToutesLesDemandes(utilisateur) && (
          <button onClick={() => aller("historique")}
            className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-2xl border border-slate-200 shadow-sm bg-white text-ls-blue-700 hover:border-ls-blue-300">
            <span className="w-10 h-10 shrink-0 rounded-xl bg-ls-blue-50 grid place-items-center"><History className="w-5 h-5" /></span>
            <span className="min-w-0 text-left leading-tight">
              <span className="block font-bold text-sm mot-entier">Historique des achats</span>
              <span className="block text-xs text-slate-500 mot-entier">Pièces · Fournisseurs</span>
            </span>
          </button>
        )}
        {vue === "historique" && voitToutesLesDemandes(utilisateur) && (
          <Historique utilisateur={utilisateur} onOuvrir={ouvrir} onRetour={() => aller("liste")} onToast={onToast} />
        )}
        {vue === "liste" && (
          <ListeDemandes {...contexte} mois={mois} setMois={setMois} duMois={duMoisVu} filtre={filtre} setFiltre={setFiltre}
            onOuvrir={ouvrir} onNouvelle={() => aller("nouvelle")} />
        )}
        {/* Module HSE (SAF, 04/11/2026) : le profil HSE crée ses demandes dans le module HSE, nulle part ailleurs */}
        {vue === "nouvelle" && session.roleCaisse === "HSE" && !modif && (
          <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 space-y-1">
            <b className="block text-base">Vos demandes se font dans le module HSE</b>
            <p>Revenez au portail (menu de votre compte) et ouvrez la tuile « HSE » : la demande arrivera ici, dans la Caisse, au service HSE.</p>
          </div>
        )}
        {vue === "nouvelle" && !(session.roleCaisse === "HSE" && !modif) && (
          <NouvelleDemande {...contexte} key={modif?.id || "nouvelle"} modif={modif} online={online} serviceImpose={session.roleCaisse === "HSE" ? "HSE" : undefined}
            onAnnuler={() => (modif ? ouvrir(modif.id) : aller("liste"))}
            onEnvoyee={(id) => { setModif(null); ouvrir(id); }} />
        )}
        {vue === "detail" && detailId && (
          <DetailDemande {...contexte} id={detailId} online={online} soldeWave={solde?.montant}
            onRetour={() => aller("liste")}
            onModifier={(d) => { setModif(d); setVue("nouvelle"); window.scrollTo(0, 0); }} />
        )}
        {vue === "solde" && voitSolde && (
          <Solde soldes={soldes} mouvements={mouvements} config={config} utilisateur={utilisateur} onToast={onToast} onRetour={() => aller("liste")}
            onOuvrirDemande={ouvrir} onOperations={voitOperations ? () => aller("operations") : null} />
        )}
        {vue === "operations" && voitOperations && (
          <Operations config={config} utilisateur={utilisateur} personnes={personnes} toutes={toutes} onOuvrirDemande={ouvrir} onRetour={() => aller("liste")} onToast={onToast} />
        )}
        {vue === "pneus" && <Pneus {...contexte} />}
        {vue === "param" && utilisateur.payeur && <MonCodeCaisse utilisateur={utilisateur} onToast={onToast} />}
        {vue === "param" && <Parametres {...contexte} personnel={personnel} sitesAjoutes={sitesAjoutes} lectureSeule={!estDG && !session.support} ajoutPersonne={droitAjoutPersonne({ ...utilisateur, support: session.support }, cfgOps)} />}
      </main>

      <BarreBas items={[
        { id: "liste", Icone: ListChecks, libelle: "Demandes", actif: vue === "liste" || vue === "detail" || vue === "historique", onClick: () => aller("liste") },
        { id: "nouvelle", Icone: Plus, libelle: "Nouvelle", actif: vue === "nouvelle", central: true, onClick: () => { setModif(null); aller("nouvelle"); } },
        ...(voitOperations ? [{ id: "operations", Icone: CalendarDays, libelle: "Opérations", actif: vue === "operations" || vue === "solde", onClick: () => aller("operations") }] : []),
        { id: "pneus", Icone: CircleDot, libelle: "Pneus", actif: vue === "pneus", onClick: () => aller("pneus") },
        { id: "param", Icone: Settings, libelle: "Paramètres", actif: vue === "param", onClick: () => aller("param") },
      ]} />
    </div>
  );
}

/** Portefeuille et pièces (maquette de David du 22/11/2026), à la place du camion sur la page des demandes */
function IllustrationPortefeuille() {
  return (
    <svg viewBox="0 0 120 90" className="w-14 h-auto drop-shadow-md" aria-hidden>
      <defs>
        <linearGradient id="pf-bleu" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2E78D0" /><stop offset="1" stopColor="#123A7A" /></linearGradient>
        <linearGradient id="pf-or" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFD45C" /><stop offset="1" stopColor="#E59A12" /></linearGradient>
      </defs>
      <rect x="22" y="8" width="58" height="30" rx="4" fill="#F4B63C" transform="rotate(-8 50 22)" />
      <rect x="28" y="10" width="58" height="30" rx="4" fill="#3B82F6" transform="rotate(-3 56 25)" />
      <rect x="10" y="20" width="80" height="58" rx="10" fill="url(#pf-bleu)" />
      <rect x="10" y="20" width="80" height="12" rx="6" fill="#ffffff" opacity="0.12" />
      <rect x="66" y="40" width="28" height="20" rx="6" fill="#123A7A" />
      <circle cx="75" cy="50" r="3.5" fill="#E97A28" />
      {[0, 1, 2, 3].map((i) => <ellipse key={`a${i}`} cx="96" cy={80 - i * 6} rx="14" ry="5" fill="url(#pf-or)" stroke="#C47F0E" strokeWidth="0.8" />)}
      {[0, 1, 2].map((i) => <ellipse key={`b${i}`} cx="76" cy={84 - i * 6} rx="12" ry="4.5" fill="url(#pf-or)" stroke="#C47F0E" strokeWidth="0.8" />)}
    </svg>
  );
}

/** Tuile d'état de la liste (maquette du 22/11/2026) : pastille, nombre, montant, flèche, vague de la couleur de l'état */
/**
 * Tuile d'état : dégradé du blanc vers la couleur de l'état, plus soutenu qu'en v329 (demande de David du 22/11/2026) ;
 * jamais de couleur assombrie vers le noir (le jaune et l orange tournaient au marron, refusé).
 * Dégradé mesuré en pixels depuis le coin bas droit (v337) : mêmes nuances sur téléphone et ordinateur, quelle que soit la largeur.
 */
function TuileEtat({ Icone, label, nombre, montant, sous, couleur, choisie, onClick, large = false }) {
  return (
    <button onClick={onClick} style={{ backgroundImage: `linear-gradient(315deg, ${couleur}A6 0px, ${couleur}59 72px, #ffffff 152px)`, borderColor: choisie ? couleur : "#E2E8F0" }}
      className={`relative overflow-hidden rounded-3xl border-2 shadow-sm hover:shadow-md transition-shadow text-left px-2.5 py-2 min-w-0 flex flex-col justify-start ${large ? "col-span-2" : ""}`}>
      <svg aria-hidden viewBox="0 0 200 60" preserveAspectRatio="none" className={`pointer-events-none absolute bottom-0 right-0 w-3/4 h-5 ${large ? "max-w-[260px]" : "max-w-[130px]"}`}>
        <path d="M0 60 C60 55 110 30 200 8 L200 60 Z" fill={couleur} opacity="0.45" />
        <path d="M70 60 C120 52 160 40 200 26 L200 60 Z" fill={couleur} opacity="0.85" />
      </svg>
      <div className="relative flex items-center gap-2">
        <span className="w-5 h-5 rounded-full flex items-center justify-center text-white shadow-sm shrink-0" style={{ backgroundColor: couleur }}><Icone className="w-3 h-3" /></span>
        <span className="text-xs font-black text-[#0B1E45] leading-tight">{label}</span>
      </div>
      <div className="relative flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-chiffres text-xl font-extrabold text-[#0B1E45] leading-tight">{nombre}</div>
          <ValeurAjustee className="text-xs font-extrabold text-[#0B1E45]">{montant}</ValeurAjustee>
          {sous && <div className="text-[11px] italic text-[#0B1E45]/80 leading-tight">{sous}</div>}
        </div>
        <span className="w-6 h-6 rounded-full bg-white shadow flex items-center justify-center shrink-0"><ChevronRight className="w-3.5 h-3.5 text-[#0B1E45]" /></span>
      </div>
    </button>
  );
}

const ICONES_GROUPES = { 1: Clock, 2: User, 3: Truck, 4: Hourglass, 5: ListChecks };

/** Sous-titre de la liste selon la personne connectée (« parlant », demande de David du 13/11/2026) */
function sousTitreCaisse(u) {
  const r = u.roles || [];
  if (r.includes("DG")) return "Valider les dépenses, suivre les paiements et les justificatifs";
  if (r.includes("RAF")) return u.payeur ? "Valider, payer et suivre les justificatifs" : "Valider les dépenses et suivre les justificatifs";
  if (r.includes("CAISSE")) return "Payer les demandes validées, joindre les reçus";
  if (r.includes("N1")) return "Rations, transport et frais de route à valider";
  if (u.support) return "Toutes les demandes : validation, paiement et justificatifs";
  return "Vos demandes, où elles en sont et les pièces à joindre";
}

/** Valideurs (rations, transport du personnel) : recevoir sur ce téléphone les demandes qui arrivent chez eux */
function ProposerNotifications({ session, onToast }) {
  const cle = `ls-caisse-notif-masquee-${session.uid}`;
  const [masque, setMasque] = useState(() => { try { return pushActifPour(session.uid) || !!localStorage.getItem(cle); } catch { return true; } });
  const [enCours, setEnCours] = useState(false);
  if (masque || typeof Notification === "undefined") return null;
  const fermer = () => { try { localStorage.setItem(cle, "1"); } catch { /* stockage indisponible */ } setMasque(true); };
  const activer = async () => {
    setEnCours(true);
    try {
      await activerPushTelephone({ uid: session.uid, nom: session.nom, sujets: ["caisse"] });
      onToast("✅ Notifications activées : vous serez prévenu des demandes à valider");
      setMasque(true);
    } catch (e) {
      onToast("❌ " + (e?.message || "Activation impossible"), "err");
    } finally { setEnCours(false); }
  };
  return (
    <div className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 p-3 flex items-start gap-3">
      <Bell className="w-5 h-5 text-ls-blue-700 shrink-0 mt-0.5" />
      <div className="flex-1 space-y-2">
        <p className="text-sm text-ls-blue-900"><b>Être prévenu sur ce téléphone</b> quand une demande de ration ou de transport attend votre validation.</p>
        <div className="flex gap-2">
          <button onClick={activer} disabled={enCours} className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {enCours ? "Activation…" : "Activer les notifications"}
          </button>
          <button onClick={fermer} className="px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600">Plus tard</button>
        </div>
      </div>
    </div>
  );
}

/** Confirmation de la validation groupée : liste, total, note facultative ; résultat demande par demande */
function ValidationGroupee({ demandes, onClose, onFini, onToast }) {
  const [note, setNote] = useState("");
  const [enCours, setEnCours] = useState(false);
  const total = demandes.reduce((s, d) => s + (d.total || 0), 0);
  const valider = async () => {
    setEnCours(true);
    try {
      // Demandes d'achat de la Maintenance (RAF, Direction) : visa envoyé à la Maintenance, une par une
      const pdr = demandes.filter((d) => d.origine?.pdr && d.circuit?.[d.etape]?.maintenance);
      const autres = demandes.filter((d) => !pdr.includes(d));
      const r = autres.length ? await commandeCaisse("validerDemandesGroupe", { ids: autres.map((d) => d.id), note }) : { validees: [], erreurs: [] };
      for (const d of pdr) {
        try { await commandeCaisse("deciderDemandePieces", { id: d.origine.pdr, decision: "valider", note }); r.validees.push(d.id); }
        catch (e) { r.erreurs.push({ id: d.id, message: messageErreur(e) }); }
      }
      const num = (id) => demandes.find((d) => d.id === id)?.num || id;
      if (r.erreurs?.length) {
        onToast(`✅ ${r.validees.length} validée(s) · ❌ ${r.erreurs.length} non validée(s) : ${r.erreurs.map((e) => `${num(e.id)} (${e.message})`).join(" ; ")}`, "err");
      } else {
        onToast(`✅ ${r.validees.length} demande${r.validees.length > 1 ? "s" : ""} validée${r.validees.length > 1 ? "s" : ""}`);
      }
      onFini();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
      setEnCours(false);
    }
  };
  return (
    <Fenetre titre={`Valider ${demandes.length} demande${demandes.length > 1 ? "s" : ""}`} onClose={onClose}>
      <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-sm">
        {demandes.map((d) => (
          <li key={d.id} className="py-1.5 flex justify-between gap-2">
            <span className="min-w-0 truncate"><span className="font-mono text-xs text-slate-500">{d.num}</span> {d.objet}</span>
            <b className="whitespace-nowrap">{formatF(d.total)}</b>
          </li>
        ))}
      </ul>
      <div className="flex justify-between text-sm font-black text-slate-900 border-t-2 border-slate-200 pt-2"><span>Total</span><span>{formatF(total)}</span></div>
      <Champ label="Note (facultatif, ajoutée à chaque demande)">
        <input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} />
      </Champ>
      <p className="text-xs text-slate-500">Chaque demande est validée séparément, avec les mêmes contrôles qu’une à une. Pour refuser, ouvrez la demande (motif obligatoire).</p>
      <button onClick={valider} disabled={enCours}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2">
        {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {enCours ? "Validation en cours…" : `Valider les ${demandes.length} demandes`}
      </button>
    </Fenetre>
  );
}

/** Carte d'une demande dans les listes : bordure et étiquette à la couleur de l'état */
/** Nom court d'une étape du circuit (tuiles de la carte) */
function nomEtapeCircuit(x, utilisateurs) {
  if (x.finale) return "Direction";
  if (x.maintenance) return "Resp. maintenance";
  if (x.nom) return x.nom;
  if (x.niveau && x.niveau !== "N1") return x.niveau;
  return nomsDesRoles(x, utilisateurs);
}
function etapesDeLaCarte(d, utilisateurs) {
  return (d.circuit || []).map((x, i) => {
    const ici = i === d.etape;
    const etat = x.fait ? "fait" : ici && d.statut === "attente" ? "encours" : ici && d.statut === "refuse" ? "refuse" : "attente";
    return { titre: `N${i + 1} – ${nomEtapeCircuit(x, utilisateurs)}`, sous: { fait: "Validée", encours: "Validation en cours", refuse: "Rejetée", attente: "En attente" }[etat], etat };
  });
}
const Puce = ({ Icone, children }) => (
  <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-800 max-w-full">
    <Icone className="w-4 h-4 text-ls-blue-800 shrink-0" /><span className="min-w-0 mot-entier">{children}</span>
  </span>
);

/** Carte d'une demande, v379 (maquette de David du 11/12/2026) : grande icône du type, n° et date, objet, montant en tuile, puces, état, étapes en tuiles */
function CarteDemande({ d, config, utilisateurs, onOuvrir }) {
  const t = typeDe(d.type, config);
  const manque = justificatifsManquants(d);
  const etapes = d.statut === "annule" ? [] : etapesDeLaCarte(d, utilisateurs);
  const concernes = chauffeursDemande(d);
  const nbPhotos = d.photos?.length || 0;
  return (
    <button onClick={() => onOuvrir(d.id)} style={{ borderLeftColor: couleurEtat(d) }}
      className="w-full text-left bg-white rounded-3xl border border-slate-200 border-l-[6px] shadow-[0_4px_18px_rgba(15,40,90,0.08)] overflow-hidden hover:shadow-md transition-shadow">
      {alerteAchatMaintenance(d) && (
        <div className="px-3 py-1 text-[11px] font-black text-white" style={{ backgroundColor: COULEUR_ALERTE_MAINTENANCE }}>{TEXTE_ALERTE_MAINTENANCE}</div>
      )}
      <div className="p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="flex items-stretch gap-3 flex-1 min-w-[220px]">
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-ls-blue-50 text-ls-blue-800 flex items-center justify-center shrink-0 [&_svg]:w-8 [&_svg]:h-8">
              <IconeType nom={t.icon} />
            </span>
            <span aria-hidden className="w-px bg-slate-200 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><FileText className="w-4 h-4 text-slate-500" />{d.num}</span>
                <span aria-hidden className="w-px h-4 bg-slate-300" />
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-chiffres"><CalendarDays className="w-4 h-4 text-slate-500" />{formatDate(d.date)}</span>
              </div>
              <div className="font-black text-lg sm:text-xl text-[#0B1E45] leading-snug mot-entier">{d.objet || d.typeNom || t.nom}</div>
            </div>
          </div>
          <span className="ml-auto inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-ls-blue-50 shrink-0">
            <Coins className="w-6 h-6 text-ls-blue-800" /><span className="font-black text-xl text-[#0B1E45] whitespace-nowrap font-chiffres">{formatF(d.total)}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {d.site && <Puce Icone={MapPin}>{d.site}</Puce>}
          {d.benef && <Puce Icone={User}>{d.benef}</Puce>}
          {d.camion && <Puce Icone={Car}>{d.camion}</Puce>}
        </div>
        {concernes.length > 0 && <div className="text-sm text-slate-700 mot-entier">{/^hse\b/i.test(String(d.service || "").trim()) ? "👤" : "🚚"} {libelleConcernes(d, concernes.length)} : <b className="text-[#0B1E45]">{concernes.join(", ")}</b></div>}
        <div><EtiquetteEtatDouce d={d} plein grand /></div>
        {etapes.length > 0 && <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-2"><FriseTuiles etapes={etapes} IconeEnCours={Clock} /></div>}
        {d.statut === "refuse" && d.refus && <div className="text-xs text-slate-700">Motif du rejet : {d.refus.motif}</div>}
        {infosEnAttente(d) && <div className="text-xs font-bold text-purple-800">❓ Informations demandées : {d.infos.echanges[d.infos.echanges.length - 1]?.texte}</div>}
        {acomptesDe(d).length > 0 && !d.paiement && <div className="text-xs font-bold" style={{ color: "#8E2BC4" }}>Payé {formatF(montantPaye(d))} · reste {formatF(resteAPayer(d))} ({acomptesDe(d).length} acompte{acomptesDe(d).length > 1 ? "s" : ""})</div>}
        {manque.length > 0 && <div className="text-xs font-bold" style={{ color: "#B35A1A" }}>À joindre : {manque.join(" et ")}</div>}
        {(estRepriseMaintenance(d) || estDemandeEntrainement(d) || d.repetition?.achats?.length > 0 || estDemandeMaintenance(d)) && (
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
            {estRepriseMaintenance(d) && <span className="font-bold text-purple-700">Saisie Maintenance · {d.origine.maintenancier}</span>}
            {estDemandeEntrainement(d) && <span className="font-bold text-amber-700">Entraînement</span>}
            {d.repetition?.achats?.length > 0 && <span className="font-bold text-orange-700">Achat répété (90 j)</span>}
            {estDemandeMaintenance(d) && !estRepriseMaintenance(d) && (d.sansProforma
              ? <span className="font-bold text-orange-700">Sans proforma</span>
              : (d.proformas?.length > 0 && <span className="font-bold text-slate-700">Proformas : {d.proformas.length}</span>))}
          </div>
        )}
        {nbPhotos > 0 && (
          <span className="inline-flex items-center gap-3 px-3.5 py-2 rounded-2xl bg-ls-blue-50/70 border border-slate-200 text-sm font-bold text-ls-blue-800">
            <ImageIcon className="w-5 h-5" />{nbPhotos} pièce{nbPhotos > 1 ? "s" : ""} jointe{nbPhotos > 1 ? "s" : ""}<ChevronRight className="w-4 h-4 text-slate-700" />
          </span>
        )}
      </div>
    </button>
  );
}

// Filtres de la liste. « paye » = payées (justifiées ou non). Les états à traiter se suivent sur tous les mois.
const FILTRES = [
  ["tous", "Toutes"], ["attente", "À valider"], ["paye_attente", "À compléter"], ["a_payer", "À payer"], ["paiement_partiel", "Paiement partiel"],
  ["paye", "Payées"], ["refuse", "Rejetées"], ["annule", "Annulées"],
];
const TOUS_LES_MOIS = ["attente", "a_payer", "paiement_partiel", "paye_attente"];
// Demande de David du 13/11/2026 : cinq boutons disjoints ; « Payées » = payées et justifiées, les payées sans pièce
// justificative sont dans « À compléter »
const PAYEES = ["justifiee"];
// « À payer » comprend les demandes en paiement partiel (SAF, 23/10/2026)
const correspond = (d, f) => (f === "paye" ? PAYEES.includes(etatDe(d)) : f === "a_payer" ? ["a_payer", "paiement_partiel"].includes(etatDe(d)) : etatDe(d) === f);

/** Filtres par date (jour, période, mois ; création ou paiement) et par montant, avec « Réinitialiser » */
function FiltresDateMontant({ dm, paye, onChange, onReinitialiser }) {
  const [ouvert, setOuvert] = useState(filtreActif(dm));
  const set = (k, v) => onChange({ ...dm, [k]: v });
  const montant = (k) => (
    <input type="text" inputMode="numeric" value={dm[k] ? new Intl.NumberFormat("fr-FR").format(Number(dm[k])) : ""}
      onChange={(e) => set(k, e.target.value.replace(/\D/g, ""))} placeholder={k === "min" ? "Minimum" : "Maximum"} className={classeChamp} />
  );
  return (
    <div className="rounded-2xl border-2 border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-3 py-2">
        <button onClick={() => setOuvert((o) => !o)} className="flex-1 min-w-0 flex items-center gap-2 text-sm font-black text-ls-blue-700 text-left">
          <CalendarDays className="w-5 h-5 shrink-0" /> <span className="min-w-0">Filtrer par date et montant</span> {filtreActif(dm) && <span className="w-2 h-2 rounded-full bg-ls-orange-500 shrink-0" />}
        </button>
        <span aria-hidden className="w-px h-7 bg-slate-200 shrink-0" />
        <button onClick={onReinitialiser} className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#0B1E45] bg-white border-2 border-slate-200 hover:bg-slate-50"><RotateCcw className="w-3.5 h-3.5" /> Réinitialiser</button>
      </div>
      {ouvert && (
        <div className="px-3 pb-3 space-y-2">
          <div className="flex gap-1.5 flex-wrap">
            {[["", "Toutes dates"], ["jour", "Jour"], ["periode", "Période"], ["mois", "Mois"]].map(([k, l]) => (
              <button key={k} onClick={() => set("mode", k)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 ${dm.mode === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
            ))}
          </div>
          {dm.mode === "jour" && <input type="date" value={dm.jour} onChange={(e) => set("jour", e.target.value)} className={classeChamp} aria-label="Jour" />}
          {dm.mode === "periode" && (
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={dm.debut} onChange={(e) => set("debut", e.target.value)} className={classeChamp} aria-label="Du" />
              <input type="date" value={dm.fin} min={dm.debut} onChange={(e) => set("fin", e.target.value)} className={classeChamp} aria-label="Au" />
            </div>
          )}
          {dm.mode === "mois" && <input type="month" value={dm.mois} onChange={(e) => set("mois", e.target.value)} className={classeChamp} aria-label="Mois" />}
          {dm.mode && paye && (
            <div className="flex gap-3 text-xs font-bold text-slate-700">
              <label className="flex items-center gap-1.5"><input type="radio" checked={dm.champ !== "paiement"} onChange={() => set("champ", "creation")} /> Date de création</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={dm.champ === "paiement"} onChange={() => set("champ", "paiement")} /> Date de paiement</label>
            </div>
          )}
          {dm.mode && !paye && <p className="text-[11px] text-slate-500">Date de création de la demande.</p>}
          <div className="grid grid-cols-2 gap-2">{montant("min")}{montant("max")}</div>
          <p className="text-[11px] text-slate-500">Montant total de la demande (F). Remplir seulement le minimum pour « plus de… ».</p>
        </div>
      )}
    </div>
  );
}

function ListeDemandes({ config, utilisateur, utilisateurs, toutes, mois, setMois, duMois, filtre, setFiltre, onOuvrir, onNouvelle, onToast }) {
  const liste = duMois || [];
  const duMoisEn = (f) => liste.filter((d) => correspond(d, f));
  const somme = (l) => l.reduce((a, d) => a + (d.total || 0), 0);
  // « Justificatifs en attente » : toutes les demandes pour la caisse, la RAF et la Direction ; les siennes pour les autres
  const voitTousJustificatifs = ["CAISSE", "RAF", "DG"].some((r) => utilisateur.roles.includes(r));
  const visible = (d) => etatDe(d) !== "paye_attente" || voitTousJustificatifs || estDemandeur(d, utilisateur);
  const nbJustificatifs = toutes.filter((d) => etatDe(d) === "paye_attente" && visible(d)).length;

  // Avec un filtre de dates, le mois affiché ne compte plus : seule la plage choisie s'applique
  const parDates = !!plageDuFiltre(filtre.dm);
  let items = filtre.statut === "tous"
    ? toutes.filter((d) => parDates || d.mois === mois || d.statut === "attente" || groupeAffichage(d, utilisateur) < 4)
    : toutes.filter((d) => correspond(d, filtre.statut) && (parDates || TOUS_LES_MOIS.includes(filtre.statut) || d.mois === mois)
      && (filtre.statut !== "paye_attente" || visible(d)));
  const surPayees = filtre.statut === "paye" || filtre.statut === "paye_attente";
  items = filtrerParDateEtMontant(items, surPayees ? filtre.dm : { ...filtre.dm, champ: "creation" });
  if (filtre.site) items = items.filter((d) => (d.sites || [d.site]).includes(filtre.site));
  if (filtre.service) items = items.filter((d) => d.service === filtre.service);
  if (filtre.q) {
    const q = norm(filtre.q);
    items = items.filter((d) => norm([d.num, d.objet, d.benef, d.site, d.camion, d.typeNom, d.service, d.demandeur?.nom, d.fournisseur, d.executantNom, ...(d.beneficiaires || []), ...chauffeursDemande(d)].join(" ")).includes(q));
  }
  // Classement selon la personne connectée : à faire par moi, mes demandes en cours, à venir, autres en attente, le reste
  const classees = classerParPriorite(items, utilisateur);
  const titres = titresGroupes(utilisateur);
  const groupes = [1, 2, 3, 4, 5].map((g) => ({ g, l: classees.filter((x) => x.g === g).map((x) => x.d) })).filter((x) => x.l.length);
  const avecTitres = groupes.some((x) => x.g < 5);
  // Validation groupée : demandes du groupe « à faire » que la personne peut valider maintenant (même règle que le serveur).
  // Une demande validable seulement par la validation « partout » de la Direction se valide depuis sa fiche.
  const validables = classees.filter((x) => x.g === 1).map((x) => x.d).filter((d) => (peutValider(d, utilisateur, config) && !fournisseurManquant(d)) || peutValiderPdrEnCaisse(d, utilisateur));
  const [choix, setChoix] = useState([]);
  const [confirmer, setConfirmer] = useState(false);
  const choisies = validables.filter((d) => choix.includes(d.id));
  // Informations demandées par un valideur, à fournir par la personne connectée (v108)
  const aCompleter = toutes.filter((d) => peutRepondreInfos(d, utilisateur));
  // Point 15 : opérations sans reçu à valider par la Direction
  // Demande de David du 13/11/2026 : les justificatifs manquants (sans reçu) ne sont plus en tête chez la Direction :
  // encadré après la liste, hors « À faire par moi »
  const sansRecu = (utilisateur.roles || []).includes("DG") ? toutes.filter(sansRecuEnAttente) : [];
  const nbAFaire = (groupes.find((x) => x.g === 1)?.l.length || 0) + aCompleter.length;
  // Un bouton choisi : en tête, seulement les demandes concernées (pas d'encadré au-dessus)
  const sansFiltre = filtre.statut === "tous";
  const basculer = (id) => setChoix((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const filtrer = (statut) => setFiltre((f) => ({ ...f, statut: f.statut === statut && statut !== "tous" ? "tous" : statut }));

  const exporter = () => {
    const signataire = (x) => x?.by?.nom || "";
    const lignes = [["N°", "Date", "Statut", "Nature", "Service", "Site", "Poste (tableau de bord)", "Libellé / Motif", "Camion",
      "Bénéficiaire", "N° Wave", "Montant (FCFA)", "Frais transfert (FCFA)", "Total (FCFA)", "Mode paiement", "Référence paiement",
      "Justificatif (photo)", "Payeur", "Validé par", "Palier", "Demandeur", "Date paiement", "Fournisseur", "Modèle véhicule", "Cause", "Observations", "Bénéficiaires rations", "Chauffeurs"]];
    [...liste].sort((a, b) => (a.num || "").localeCompare(b.num || "")).forEach((d) => lignes.push([
      d.num, formatDate(d.date), libelleEtat(d), d.typeNom, d.service, d.site, d.poste || "", d.objet, d.camion || "",
      d.benef, d.wave || (d.groupe || []).map((p) => `${p.nom} : ${p.wave || "—"} (${p.montant})`).join(" | "), d.montant, d.frais, d.total, d.paiement ? d.paiement.mode : d.mode, d.paiement ? d.paiement.ref : "",
      aJustificatif(d) ? "Oui" : "Non", signataire(d.paiement),
      (d.circuit || []).filter((s) => s.fait).map((s) => signataire(s.fait)).join(" + "), d.palier || "", d.demandeur?.nom || "",
      d.paiement ? formatDateHeure(d.paiement.at) : "", d.fournisseur || "", d.modele || "", d.cause || "",
      (d.obs || "") + (d.refus ? ` | Refus : ${d.refus.motif}` : ""),
      (d.beneficiaires || []).join(" + "),
      chauffeursDemande(d).join(" + "),
    ]));
    telechargerCsv(`caisse_LS_${mois}.csv`, lignes);
  };

  const Tuile = ({ f, label, l, couleur, sous, Icone, large }) => (
    <TuileEtat Icone={Icone} label={label} nombre={l.length} montant={formatF(somme(l))} sous={sous} couleur={couleur}
      choisie={filtre.statut === f} onClick={() => filtrer(f)} large={large} />
  );
  const [replies, setReplies] = useState([]);

  return (
    <div className="space-y-4">
      {/* Mois affiché : barre compacte (la maquette du 22/11/2026 retire le grand bandeau bleu) */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-2 flex items-center gap-2">
        <button onClick={() => setMois(decalerMois(mois, -1))} aria-label="Mois précédent" className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center shrink-0"><ChevronLeft className="w-5 h-5 text-[#0B1E45]" /></button>
        <div className="flex-1 min-w-0 text-center">
          <div className="text-base font-black text-[#0B1E45] capitalize leading-tight">{libelleMois(mois)}</div>
          <div className="text-[11px] text-slate-500 truncate">{duMois === null ? "Chargement…" : `${liste.length} demande${liste.length > 1 ? "s" : ""} · ${formatF(somme(liste.filter((d) => !["refuse", "annule"].includes(etatDe(d)))))}`}</div>
        </div>
        <button onClick={() => setMois(decalerMois(mois, 1))} aria-label="Mois suivant" className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center shrink-0"><ChevronRight className="w-5 h-5 text-[#0B1E45]" /></button>
        {nbAFaire > 0 && (
          <button onClick={() => document.getElementById("a-faire")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="shrink-0 px-3 py-2 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-xs font-black shadow-sm">{nbAFaire} à faire</button>
        )}
      </div>

      {/* Cinq tuiles disjointes (demande de David du 13/11/2026) : À valider (en attente de validation), À compléter
          (payées, pièce justificative manquante), À payer, Payé (justifiées), Rejetées */}
      <div className="grid grid-cols-2 gap-2">
        <Tuile f="attente" Icone={Check} label="À valider" l={duMoisEn("attente")} couleur={ETATS.attente.couleur} />
        <Tuile f="paye_attente" Icone={FileWarning} label="À compléter" l={duMoisEn("paye_attente").filter(visible)} couleur={ETATS.paye_attente.couleur} sous="Justificatif manquant" />
        <Tuile f="a_payer" Icone={CreditCard} label="À payer" l={duMoisEn("a_payer")} couleur={ETATS.a_payer.couleur} />
        <Tuile f="paye" Icone={CheckCircle2} label="Payé" l={duMoisEn("paye")} couleur={ETATS.justifiee.couleur} sous="Justifiées" />
        <Tuile f="refuse" Icone={X} label="Rejetées" l={duMoisEn("refuse")} couleur={ETATS.refuse.couleur} large />
      </div>

      <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input type="search" value={filtre.q} onChange={(e) => setFiltre((f) => ({ ...f, q: e.target.value }))}
            placeholder="Rechercher (n°, objet, bénéficiaire, caissier…)" className="w-full pl-9 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none py-2.5 pr-3" />
        </div>
        <div className="-mx-3 px-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {FILTRES.map(([s, l]) => {
            const c = s === "paye" ? ETATS.justifiee.couleur : ETATS[s]?.couleur;
            return (
              <button key={s} onClick={() => setFiltre((f) => ({ ...f, statut: s }))}
                className={`shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold border-2 ${filtre.statut === s ? "bg-[#0B1E45] border-[#0B1E45] text-white shadow-sm" : "bg-white border-slate-200 text-[#0B1E45] hover:border-ls-blue-300"}`}>
                {c && <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: c }} />} {l}
                {s === "paye_attente" && nbJustificatifs > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-black text-white" style={{ backgroundColor: ETATS.paye_attente.couleur }}>{nbJustificatifs}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {/* v368 : icône dans la liste (alignée avec le texte) */}
          <Select icone={MapPin} value={filtre.site} onChange={(e) => setFiltre((f) => ({ ...f, site: e.target.value }))} className={`${classeChamp} px-3 rounded-2xl text-sm`} aria-label="Site">
            <option value="">Tous les sites</option>
            {config.sites.map((s) => <option key={s}>{s}</option>)}
          </Select>
          {/* Service : « Maintenance » regroupe aussi les achats repris automatiquement du module Maintenance */}
          <Select icone={Layers} value={filtre.service || ""} onChange={(e) => setFiltre((f) => ({ ...f, service: e.target.value }))} className={`${classeChamp} px-3 rounded-2xl text-sm`} aria-label="Service">
            <option value="">Tous les services</option>
            {(config.services || []).map((x) => <option key={x.nom}>{x.nom}</option>)}
          </Select>
        </div>
        <FiltresDateMontant dm={filtre.dm} paye={filtre.statut === "paye" || filtre.statut === "paye_attente"}
          onChange={(dm) => setFiltre((f) => ({ ...f, dm }))}
          onReinitialiser={() => setFiltre({ statut: "tous", site: "", service: "", q: "", dm: FILTRE_DATE_VIDE })} />
      </section>

      {(filtreActif(filtre.dm) || filtre.statut !== "tous" || filtre.site || filtre.service || filtre.q) && duMois !== null && (
        <div className="rounded-2xl bg-ls-blue-50 border border-ls-blue-200 px-3 py-2 text-sm text-ls-blue-900 flex items-center justify-between gap-2">
          <span><b>{items.length}</b> demande{items.length > 1 ? "s" : ""} trouvée{items.length > 1 ? "s" : ""}</span>
          <b className="whitespace-nowrap">{formatF(items.reduce((a, d) => a + (d.total || 0), 0))}</b>
        </div>
      )}
      <div id="a-faire" className="scroll-mt-20" />
      {sansFiltre && aCompleter.length > 0 && (
        <section className="rounded-2xl border-2 border-purple-300 bg-purple-50 p-3 space-y-2">
          <h3 className="text-sm font-black text-purple-900">❓ Informations demandées — à compléter par moi ({aCompleter.length})</h3>
          {aCompleter.map((d) => <CarteDemande key={d.id} d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />)}
        </section>
      )}
      {duMois === null ? (
        <ChargementZone texte="Chargement des demandes…" />
      ) : !items.length ? (
        <div className="text-center py-10 text-slate-500 space-y-2">
          <p><b>Aucune demande</b> {parDates || TOUS_LES_MOIS.includes(filtre.statut) ? "" : `pour ${libelleMois(mois)}`}{filtre.statut !== "tous" || filtre.site || filtre.service || filtre.q || filtreActif(filtre.dm) ? " avec ces filtres" : ""}.</p>
          <button onClick={onNouvelle} className="px-4 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold text-sm">+ Nouvelle demande</button>
        </div>
      ) : (
        <div className="space-y-4">
          {groupes.map(({ g, l }) => (
            <section key={g} className={`space-y-2 ${g === 1 && avecTitres ? "rounded-3xl border border-ls-orange-200 bg-gradient-to-b from-ls-orange-50 to-white p-3 shadow-sm" : ""}`}>
              {avecTitres && g === 1 && (
                <h3 className="flex items-center gap-2 text-sm font-black text-ls-orange-800">
                  <span className="w-7 h-7 rounded-xl bg-ls-orange-500 text-white flex items-center justify-center"><Clock className="w-4 h-4" /></span>
                  <span className="flex-1">{titres[g]}</span>
                  <span className="px-2 py-0.5 rounded-full text-xs bg-ls-orange-500 text-white">{l.length}</span>
                </h3>
              )}
              {avecTitres && g > 1 && (() => { const I = ICONES_GROUPES[g]; const ferme = replies.includes(g); return (
                <button onClick={() => setReplies((r) => (ferme ? r.filter((x) => x !== g) : [...r, g]))}
                  className="w-full flex items-center gap-3 p-3 rounded-3xl bg-white border border-slate-200 shadow-sm text-left hover:shadow-md transition-shadow">
                  <span className="w-11 h-11 rounded-2xl bg-ls-orange-50 text-ls-orange-500 flex items-center justify-center shrink-0"><I className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0 text-sm font-black text-[#0B1E45] leading-snug">{titres[g]}</span>
                  <span className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full bg-ls-orange-50 text-ls-orange-600 text-sm font-black">
                    {l.length} {ferme ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>
              ); })()}
              {g === 1 && validables.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button onClick={() => setChoix(choisies.length === validables.length ? [] : validables.map((d) => d.id))}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border-2 border-ls-orange-300 font-bold text-ls-orange-800">
                    {choisies.length === validables.length ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    {choisies.length === validables.length ? "Tout décocher" : `Tout cocher (${validables.length})`}
                  </button>
                  <span className="text-slate-600">Cochez les demandes à valider en une seule fois.</span>
                </div>
              )}
              {!replies.includes(g) && l.map((d) => {
                const v = validables.includes(d);
                const carte = <CarteDemande d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />;
                return (
                  <div key={d.id} className="space-y-1">
                    {g === 1 && <div className="text-xs font-black text-ls-orange-800">{actionAttendue(d, utilisateur)}</div>}
                    {v && validables.length > 1 ? (
                      <div className="flex items-stretch gap-2">
                        <button onClick={() => basculer(d.id)} aria-label={`Choisir ${d.num}`}
                          className={`shrink-0 w-11 rounded-xl border-2 flex items-center justify-center ${choix.includes(d.id) ? "bg-gradient-to-r from-emerald-600 to-emerald-500 border-emerald-600 text-white" : "bg-white border-slate-300 text-slate-400"}`}>
                          <Check className="w-5 h-5" />
                        </button>
                        <div className="flex-1 min-w-0">{carte}</div>
                      </div>
                    ) : carte}
                    {/* Demande du 21/10/2026 : bouton de validation visible directement sur la demande */}
                    {v && <button onClick={() => { setChoix([d.id]); setConfirmer(true); }} disabled={!navigator.onLine}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><Check className="w-4 h-4" /> Valider {d.num}</button>}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
      {sansFiltre && sansRecu.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 space-y-2">
          <h3 className="text-sm font-black text-amber-900">🧾 Opérations sans reçu ({sansRecu.length}) — motif du demandeur à examiner</h3>
          {sansRecu.map((d) => <CarteDemande key={d.id} d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />)}
        </section>
      )}
      {choisies.length > 0 && (
        <div className="sticky bottom-20 z-20 rounded-xl bg-emerald-700 text-white p-3 shadow-xl flex items-center justify-between gap-2">
          <span className="text-sm"><b>{choisies.length}</b> demande{choisies.length > 1 ? "s" : ""} · <b>{formatF(choisies.reduce((s, d) => s + (d.total || 0), 0))}</b></span>
          <button onClick={() => setConfirmer(true)} disabled={!navigator.onLine}
            className="px-4 py-2 rounded-xl bg-white text-emerald-800 font-black text-sm disabled:opacity-50">Valider la sélection</button>
        </div>
      )}
      {confirmer && (
        <ValidationGroupee demandes={choisies} onToast={onToast}
          onClose={() => setConfirmer(false)} onFini={() => { setConfirmer(false); setChoix([]); }} />
      )}

      <BoutonPdf label="Exporter cette liste (PDF)" disabled={!items.length} onToast={onToast}
        onExporter={() => exporterListeDemandes(classees.map((x) => x.d), {
          titre: parDates ? "Demandes" : `Demandes ${libelleMois(mois)}`, auteur: utilisateur.nom,
          filtres: [`Filtre : ${FILTRES.find(([k]) => k === filtre.statut)?.[1] || "Toutes"}`, resumeFiltre(filtre.dm), filtre.site && `Site : ${filtre.site}`, filtre.service && `Service : ${filtre.service}`,
            filtre.q && `Recherche : ${filtre.q}`].filter(Boolean).join(" · "),
        })} />
      <button onClick={exporter} disabled={!liste.length}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-slate-300 bg-white text-slate-700 font-bold text-sm disabled:opacity-50">
        <Download className="w-4 h-4" /> Exporter le mois (CSV)
      </button>
    </div>
  );
}
