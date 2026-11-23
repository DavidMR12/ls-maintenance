// =============================================================
// Module Pointage (étape 1, sans argent) : situation du jour de chaque salarié, pointage assisté par
// le responsable, équipe du jour, réglages de la Direction. Règles : functions/shared/pointage/.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import { usePlanning, useCasesPlanning } from "../planning/planning-service";
import { ecartPlanning, localisationManquante, MESSAGE_LOCALISATION_ECART } from "../../functions/shared/pointage/compteur.js";
import { droitDuJour } from "../../functions/shared/planning/grille.js";
import { ficheIndex } from "../../functions/shared/planning/index.js";
import Select from "../Select";
import BoutonsPhoto from "./BoutonsPhoto";
import { suivreConfigRH } from "../rh/rh-service";
import React, { useEffect, useMemo, useState } from "react";
import { IllustrationPointage } from "../IllustrationsModules";
import {
  User, Loader2, Camera, MapPin, Check, X, Users, Settings, CalendarCheck, Bell, Undo2, UserCheck, AlertTriangle, ClipboardList, Coins, Search,
  Truck, HardHat, Clock, Shuffle, Gauge, MessageSquare, ArrowRightLeft, CalendarDays, ChevronLeft, ChevronRight, ChevronDown,
  Pencil, Trash2, CheckCircle2, AlertCircle, SlidersHorizontal, Headphones, ClipboardCheck, Coffee, Thermometer, Palmtree, Plane, HelpCircle, Sun, Moon, Power, ShieldCheck, UserPlus, Save, Inbox } from "lucide-react";
import { Bandeau, ChiffreBandeau, Chargement } from "../habillage";
import { CaseConfirmation } from "../hse/habillageHse";
import MesActivites from "./MesActivites";
import Rations from "./Rations";
import RemiseRations from "./RemiseRations";
import { metierDe, peutValiderActivites, peutAssisterActivites } from "../../functions/shared/activites/index.js";
import { FenetrePanne } from "../maintenance/DeclarerPanne";
import FicheActivite from "../FicheActivite";
import { ficheJourPointage } from "../fiches";
import { habillagePointage } from "./HabillagePointage";
import Logo from "../Logo";
import { BarreBas, EnTeteModule, EnTetePage } from "../habillage";
import VerrouModule from "../VerrouModule";
import { suivreUtilisateurs, suivreSitesAjoutes, messageErreur } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  SITUATIONS, MOTIFS_SANS_CAMION, ETATS_JOUR, situationDe, controlerDeclaration, horloge, clePersonne,
  cadenceRappels, resumeJour, bilanEquipe, nettoyerEquipe, ETATS_SOIR, soirAttendu, soirOuvert, veilleDe, finDeVeillePossible, HEURE_LIMITE_VEILLE, controlerFinDeJournee, ecartCompteur,
  participantsDe, attendusTous, avecComptes, avecSuperviseurs, avecChauffeursDuPersonnel, membreConnecte, lecteurPointage, dernierSite, estResponsableNomme, avecCoordinateurs,
} from "../../functions/shared/pointage/index.js";
import { suivreConfigOps } from "../operations/operations-service";
import { rapprochementPointage } from "../../functions/shared/operations/index.js";
import { jourAvecAttente } from "../../functions/shared/pointage/attente.js";
import { peutCorrigerPointage, correctionPointage } from "../../functions/shared/pointage/correction.js";
import { pointer, suivreAttente, synchroniserPointage } from "./attente-service";
import { ENGINS, FAMILLES, getEngin } from "../data/parc";
import { compresserImage, suivrePersonnel } from "../caisse/caisse-service";
import { Carte, Champ, Fenetre, Visionneuse, classeChamp, formatDateHeure } from "../caisse/ui";
import { activerPushTelephone, pushActifPour } from "../push";
import {
  suivreConfigPointage, suivreEquipes, suivreMesJours, suivreJoursDuJour, suivreAlertesJours, envoyerPhotoPointage, positionPonctuelle, commandePointage,
  lireAffectationOps,
} from "./pointage-service";

const heureDe = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const dateFr = (iso) => iso.split("-").reverse().join("/");

/** Étiquette de l'état d'une journée */
function EtatJour({ etat }) {
  const e = ETATS_JOUR[etat] || ETATS_JOUR.attendu;
  return (
    <span className="inline-flex items-center shrink-0 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold leading-5 text-white shadow-sm" style={{ backgroundColor: e.couleur }}>
      {e.libelle}
    </span>
  );
}

import { accesPointage } from "./acces.js";
export { accesPointage };

export default function PointageApp({ session, onMenu, onToast }) {
  const [configBrute, setConfig] = useState(null);
  // Coordinateurs des Opérations = responsables du Pointage (05/11/2026) ; les Réglages gardent la liste enregistrée
  const [cfgOps, setCfgOps] = useState(null);
  useEffect(() => suivreConfigOps(setCfgOps), []);
  const config = useMemo(() => configBrute && avecCoordinateurs(configBrute, cfgOps), [configBrute, cfgOps]);
  const [equipes, setEquipes] = useState([]);
  useEffect(() => suivreConfigPointage(setConfig), []);
  useEffect(() => suivreEquipes(setEquipes), []);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const sites = tousLesSites(sitesAjoutes);
  const admin = session.roleCaisse === "DG" || !!session.support;
  // Liste unique des personnes attendues : les chauffeurs ne sont pas fixes sur un site
  const planning = usePlanning();
  // Chauffeurs ajoutés au personnel (Caisse > Paramètres) : attendus tout de suite (même calcul que le serveur)
  const [personnelCaisse, setPersonnelCaisse] = useState(null);
  useEffect(() => suivrePersonnel(setPersonnelCaisse), []);
  const tousLesParticipants = useMemo(() => avecChauffeursDuPersonnel(participantsDe(equipes), personnelCaisse?.personnel || []), [equipes, personnelCaisse]);
  // Comptes reliés par le nom (Planning → Pointage, 04/11/2026) : même calcul que le serveur
  const [comptes, setComptes] = useState([]);
  useEffect(() => suivreUtilisateurs(setComptes), []);
  const [configRH, setConfigRH] = useState(null);
  useEffect(() => suivreConfigRH(setConfigRH), []);
  // Site pilote : seuls ses inscrits au planning sont attendus ; les Réglages gardent la liste entière
  const participants = useMemo(() => avecComptes(avecSuperviseurs(attendusTous(tousLesParticipants, planning.docs), config || {}),
    comptes.map((c) => ({ uid: c.uid || c.id, nom: c.nom, actif: c.actif }))), [tousLesParticipants, planning.docs, config, comptes]);
  // Ma journée : la personne attendue (par son compte), ou le superviseur qui se pointe lui-même
  const moi = config?.actif ? membreConnecte(participants, session, config) : null;
  // Responsables : tous les superviseurs, pour tous les sites (ils changent de site)
  const nommee = estResponsableNomme(session.nom);
  const responsable = admin || (config?.superviseurUids || []).includes(session.uid);
  // RH habilitée et service financier : tous les pointages, tous les sites, en lecture (04/11/2026)
  const lecteur = !admin && !nommee && !responsable && lecteurPointage(session, configRH?.habiliteUids || []);
  // Équipe du jour : toujours visible pour la Direction / le support ; pour les superviseurs, une fois en service
  const activites = !!metierDe(session) || peutValiderActivites(session) || peutAssisterActivites(session);
  const rations = admin || nommee || (!!config?.actif && (responsable || ROLES_RATIONS.includes(session.roleCaisse)));
  // Demande de David du 09/11/2026 : l'Équipe du jour d'abord (écran d'arrivée), puis Ma journée, les Activités, les Rations
  const vues = [(admin || nommee || lecteur || (responsable && config?.actif)) && "equipe", moi && "jour", activites && "activites", rations && "rations", admin && "reglages"].filter(Boolean);
  const [vue, setVue] = useVuePersistante("pointage", null);
  const vueActive = vues.includes(vue) ? vue : vues[0] || null;
  // Équipe du jour et Réglages : code personnel à chaque ouverture du module (Direction et support dispensés)
  const [ouvert, setOuvert] = useState(!!session.support || session.roleCaisse === "DG");
  const verrou = (vueActive === "equipe" || vueActive === "reglages" || (vueActive === "rations" && (responsable || nommee))) && !ouvert;
  const [enLigne, setEnLigne] = useState(navigator.onLine);
  useEffect(() => {
    const maj = () => setEnLigne(navigator.onLine);
    window.addEventListener("online", maj); window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  if (!config) {
    return <Chargement />;
  }
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Habillage du 13/11/2026 (2e maquette de David) : en-tete bleu nuit arrondi, trait orange, compte en pastille */}
      <EnTeteModule module="POINTAGE" session={session} onMenu={onMenu} />

      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {vueActive && <EnTetePage {...(PAGES_POINTAGE[vueActive] || PAGES_POINTAGE.jour)} decor={<IllustrationPointage />} />}
        {!vueActive && (
          <Carte><p className="text-sm text-slate-700">Le pointage n’est pas encore en service pour vous.</p></Carte>
        )}
        {vueActive === "jour" && <MaJournee session={session} config={config} sites={sites} onToast={onToast} />}
        {vueActive === "activites" && <MesActivites session={session} onToast={onToast} />}
        {verrou && !enLigne && vueActive === "equipe" && <AssisteHorsLigne session={session} participants={participants} sites={sites} onToast={onToast} />}
        {!enLigne && vueActive === "rations" && <RemiseRations session={session} enLigne={false} sites={sites} sitesPilotes={config.sitesPilotes} onToast={onToast} />}
        {verrou && (enLigne || (vueActive !== "equipe" && vueActive !== "rations")) && <VerrouModule session={session} module="pointage" titre={vueActive === "equipe" ? "Équipe du jour" : vueActive === "rations" ? "Rations" : "Réglages du pointage"} onOuvert={() => setOuvert(true)} onToast={onToast} />}
        {!verrou && vueActive === "equipe" && (!config.actif || !participants.length) && (
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {!participants.length ? <><b>Aucune personne attendue.</b> Ajoutez-les dans Réglages → « Personnes attendues », puis « Enregistrer la liste ».</> : null}
            {participants.length > 0 && !config.actif ? <><b>Pointage arrêté.</b> Cochez « Pointage en service » dans Réglages, puis « Enregistrer les réglages ».</> : null}
          </div>
        )}
        {!verrou && vueActive === "equipe" && <EquipeDuJour session={session} admin={admin || nommee || lecteur} lecture={lecteur} participants={participants} sites={sites} onToast={onToast} />}
        {!verrou && enLigne && vueActive === "rations" && <Rations session={session} sites={sites} sitesPilotes={config.sitesPilotes} onToast={onToast} />}
        {!verrou && vueActive === "reglages" && <Reglages config={configBrute} participants={tousLesParticipants} attendus={participants.length} onToast={onToast} />}
      </main>

      {vues.length > 1 && (
        <BarreBas items={vues.map((v) => {
          const [I, l] = { jour: [CalendarCheck, "Ma journée"], activites: [ClipboardList, "Activités"], rations: [Coins, "Rations"], equipe: [Users, "Équipe du jour"], reglages: [Settings, "Réglages"] }[v];
          return { id: v, Icone: I, libelle: l, actif: vueActive === v, onClick: () => setVue(v) };
        })} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Pointage assisté sans réseau
/** Sans réseau, le code personnel ne peut pas être vérifié : la liste du jour reste fermée, seule la saisie est possible */
// En-tête de chaque écran (habillage du 09/11/2026)
const PAGES_POINTAGE = {
  equipe: { Icone: Users, titre: "Équipe du jour", sousTitre: "Qui est là, sur quel site, qui reste à pointer ou à confirmer" },
  jour: { Icone: CalendarCheck, titre: "Ma journée", sousTitre: "Pointer le matin et le soir, voir si c'est confirmé" },
  activites: { Icone: ClipboardList, titre: "Mes activités", sousTitre: "Ce que vous avez fait aujourd'hui, à faire valider" },
  rations: { Icone: Coins, titre: "Rations", sousTitre: "Droits du jour, lots à payer et remise sur site" },
  reglages: { Icone: Settings, titre: "Réglages du pointage", sousTitre: "Mise en service, heures et personnes attendues" },
};
/** Nom en majuscule initiale (« SUPPORT TECHNIQUE » → « Support Technique ») pour la pastille du compte */
const nomAffiche = (n) => String(n || "").toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (x) => x.toUpperCase());
// Habillage du 09/11/2026 : icône et couleur de chaque situation (apparence seulement)
const LOOK_SITUATION = {
  en_fonction_camion: [Truck, "bg-ls-blue-600"], sans_camion: [HardHat, "bg-sky-500"], demi_journee: [Clock, "bg-indigo-500"], mixte: [Shuffle, "bg-violet-500"],
  repos: [Coffee, "bg-teal-500"], malade: [Thermometer, "bg-rose-500"], conge: [Palmtree, "bg-emerald-500"], mission: [Plane, "bg-amber-500"], autre: [HelpCircle, "bg-slate-500"],
};
// Précision courte sous le nom de la tuile (une ligne) ; le libellé complet s'affiche sous la grille une fois choisi
const AIDE_SITUATION = {
  en_fonction_camion: "Camion / engin", sans_camion: "Sur site", demi_journee: "Sur site", mixte: "Siège, site, trajet",
  repos: "Sur site", malade: "Arrêt", conge: "Ou permission", mission: "Déplacement", autre: "À préciser",
};
/** Étape numérotée d'un formulaire */
const Etape = ({ n, titre, fait, children }) => (
  <div className="space-y-2">
    <div className="flex items-center gap-2">
      <span className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 ${fait ? "bg-emerald-600 text-white" : "bg-ls-blue-700 text-white"}`}>{fait ? <Check className="w-3.5 h-3.5" /> : n}</span>
      <span className="text-sm font-black text-slate-800">{titre}</span>
    </div>
    {children}
  </div>
);
function AssisteHorsLigne({ session, participants, sites, onToast }) {
  const [cle, setCle] = useState("");
  const m = participants.find((x) => x.cle === cle);
  return (
    <div className="space-y-3">
      <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        <b>Pas de réseau.</b> Vous pouvez pointer pour une personne sans téléphone. Le pointage restera sur votre téléphone : au retour du réseau, ouvrez l'Équipe du jour et envoyez-le avec votre code personnel.
      </div>
      <Select value={cle} onChange={(e) => setCle(e.target.value)} className={classeChamp} aria-label="Personne">
        <option value="">Choisir la personne…</option>
        {participants.map((x) => <option key={x.cle} value={x.cle}>{x.nom}</option>)}
      </Select>
      {m && <FormSituation key={m.cle} uid={session.uid} donnees={{ cle: m.cle }} assiste nomPersonne={m.nom} sites={sites} onToast={onToast} onFini={() => setCle("")} />}
    </div>
  );
}

// ---------------------------------------------------------------- Ma journée
function MaJournee({ session, config, sites, onToast }) {
  const { date } = horloge();
  const cle = clePersonne({ uid: session.uid });
  const [jours, setJours] = useState(null);
  useEffect(() => suivreMesJours(session.uid, setJours), [session.uid]);
  // Hors connexion : les déclarations gardées sur le téléphone s'affichent comme si elles étaient parties
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreAttente(session.uid, setAttente), [session.uid]);
  const miennes = attente.filter((e) => !e.assiste);
  const jour = jourAvecAttente((jours || []).find((j) => j.date === date) || null, miennes, date);
  const etat = jour?.etat || "attendu";
  const [modifier, setModifier] = useState(false);
  const [notif, setNotif] = useState(() => pushActifPour(session.uid));
  // Lien avec les Opérations : le site d'affectation est proposé ; un écart sera signalé au responsable
  const [affOps, setAffOps] = useState(null);
  useEffect(() => { lireAffectationOps(session.nom).then(setAffOps); }, [session.nom]);
  const rappro = rapprochementPointage(affOps, null);
  const debut = heureDe(cadenceRappels(config)[0]);
  const soir = heureDe(cadenceRappels(config, "soir")[0]);
  const etatSoir = jour?.soir?.etat || "attendu";
  const [modifierSoir, setModifierSoir] = useState(false);
  // Service de nuit (08/11/2026) : la fin de service de la veille se pointe le lendemain matin, jusqu'à midi
  const jourVeille = (jours || []).find((j) => j.date === veilleDe(date));
  const finVeille = finDeVeillePossible() && soirOuvert(jourVeille) ? jourVeille : null;
  const [panne, setPanne] = useState(false);
  const [ficheJour, setFicheJour] = useState(null);

  const activer = async () => {
    try { await activerPushTelephone({ uid: session.uid, nom: session.nom, sujets: ["pointage"] }); setNotif(true); onToast("✅ Rappels de pointage activés sur ce téléphone"); }
    catch (e) { onToast("❌ " + (e?.message || "Activation impossible"), "err"); }
  };

  return (
    <div className="space-y-4">
      {!notif && typeof Notification !== "undefined" && (
        <div className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 p-3 flex items-start gap-3">
          <Bell className="w-5 h-5 text-ls-blue-700 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-2">
            <p className="text-sm text-ls-blue-900">Recevez les rappels de pointage sur ce téléphone : le matin à {debut} et le soir à {soir}.</p>
            <button onClick={activer} className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold">Activer les rappels</button>
          </div>
        </div>
      )}
      {miennes.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>{miennes.length} pointage(s) gardé(s) sur ce téléphone.</b> Ils partiront seuls au retour du réseau. Gardez l'application installée et ne vous déconnectez pas avant l'envoi.
        </div>
      )}
      <Carte titre={`Ma situation du ${dateFr(date)}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-sm font-bold text-slate-700">{jour?.site || "Site à indiquer"}</span>
          <EtatJour etat={etat} />
        </div>
        {jour?.situation && <p className="text-sm text-slate-800"><b>{situationDe(jour.situation)?.libelle}</b> — {resumeJour(jour)}</p>}
        {jour?.declaration?.assiste && <p className="text-xs text-slate-500">Pointé par {jour.declaration.par?.nom} ({jour.declaration.motifAssistance})</p>}
        {etat === "retournee" && jour?.decision?.motif && <p className="text-sm font-bold text-red-700">Retournée par {jour.decision.par?.nom} : {jour.decision.motif}</p>}
        {etat === "validee" && <p className="text-sm text-emerald-700 font-bold">Confirmée par {jour.decision?.par?.nom}.</p>}
        {(jour?.tentatives || []).map((t) => <p key={t.id} className="text-xs font-bold text-amber-800">⚠ Pointage hors connexion non retenu : {t.motif}</p>)}
      </Carte>
      {(etat === "attendu" || etat === "non_renseignee" || etat === "retournee" || modifier) && etat !== "validee" ? (
        <FormSituation uid={session.uid} onToast={onToast} onFini={() => setModifier(false)} donnees={{ cle }} sites={sites} nomPlanning={session.nom}
          siteParDefaut={jour?.site || (rappro && !rappro.transit ? rappro.siteAffecte : "") || dernierSite(jours)} siteAffecte={rappro && !rappro.transit ? rappro.siteAffecte : ""} />
      ) : etat === "declaree" ? (
        <button onClick={() => setModifier(true)} className="w-full py-2.5 rounded-xl border-2 border-slate-300 bg-white font-bold text-sm text-slate-700">
          Corriger ma déclaration
        </button>
      ) : null}
      {/* Avenant V94 (§2, T01) : la panne déclarée ici crée le ticket unique dans la Maintenance */}
      <button onClick={() => setPanne(true)} className="w-full py-3 rounded-xl border-2 border-red-300 bg-red-50 text-red-800 font-bold text-sm flex items-center justify-center gap-2">
        <AlertTriangle className="w-5 h-5" /> Déclarer une panne / un problème
      </button>
      {ficheJour && <FicheActivite fiche={ficheJourPointage({ ...ficheJour, nom: session.nom })} habillage={habillagePointage({ ...ficheJour, nom: session.nom })} auteur={session.nom} onClose={() => setFicheJour(null)} />}
      {panne && <FenetrePanne vehicule={jour?.details?.vehicule || ""} site={jour?.site || ""} chauffeurDefaut={session?.nom || ""} onToast={onToast} onClose={() => setPanne(false)} />}
      {finVeille && (
        <Carte titre={`Fin de service du ${dateFr(finVeille.date)} (service de nuit)`}>
          <p className="text-xs text-slate-600">Votre service d'hier n'est pas encore fermé : pointez le compteur de fin avant {HEURE_LIMITE_VEILLE} h.</p>
          <FormFinDeJournee uid={session.uid} jour={finVeille} donnees={{ cle, veille: true }} onToast={onToast} />
        </Carte>
      )}
      {soirAttendu(jour) && (
        <Carte titre={`Fin de journée (pointage du soir, à partir de ${soir})`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-sm text-slate-700">{jour.soir?.etat === "declaree" ? resumeJour(jour) : "Pas encore pointée"}</span>
            <EtatSoir etat={etatSoir} />
          </div>
          {etatSoir !== "declaree" || modifierSoir ? (
            <FormFinDeJournee uid={session.uid} jour={jour} donnees={{ cle }} onToast={onToast} onFini={() => setModifierSoir(false)} />
          ) : (
            <button onClick={() => setModifierSoir(true)} className="w-full py-2 rounded-xl border-2 border-slate-300 bg-white font-bold text-sm text-slate-700">Corriger ma fin de journée</button>
          )}
        </Carte>
      )}
      <Carte titre="Mes derniers jours">
        {jours === null ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !jours.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun pointage pour l’instant.</p> : (
          <ul className="space-y-1.5 [&>li]:rounded-xl [&>li]:border [&>li]:border-slate-200 [&>li]:bg-white [&>li]:px-3">
            {jours.map((j) => (
              <li key={j.id} onClick={() => setFicheJour(j)} className="py-2 flex items-center justify-between gap-2 text-sm cursor-pointer hover:bg-slate-50">
                <span className="min-w-0"><b>{dateFr(j.date)}</b> <span className="text-slate-600">{resumeJour(j) || "—"}</span></span>
                <EtatJour etat={j.etat} />
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </div>
  );
}

/** Étiquette de l'état du pointage du soir */
function EtatSoir({ etat }) {
  const e = ETATS_SOIR[etat] || ETATS_SOIR.attendu;
  return <span className="inline-flex items-center shrink-0 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold leading-5 text-white shadow-sm" style={{ backgroundColor: e.couleur }}>{e.libelle}</span>;
}

/**
 * Pointage du soir : compteur de fin pour un véhicule (≥ départ ; inchangé avec un motif), photo
 * obligatoire. Par la personne, ou par un responsable (motif obligatoire).
 */
function FormFinDeJournee({ uid, jour, donnees, assiste = false, nomPersonne = "", onToast, onFini }) {
  const [v, setV] = useState({ compteurFin: "", motifEcart: "", commentaire: "", motifAssistance: "" });
  const [photo, setPhoto] = useState(null);
  const [galerie, setGalerie] = useState(false);
  const [apercu, setApercu] = useState(null);
  const [gps, setGps] = useState(undefined);
  const [envoi, setEnvoi] = useState("");
  // Changement de camion pendant la journée (13/11/2026) : remise de l'ancien, prise du nouveau, fin sur le nouveau
  const [changer, setChanger] = useState(false);
  const [ch, setCh] = useState({ vehicule: "", compteurRemise: "", compteurPrise: "" });
  const setC = (k, x) => setCh((y) => ({ ...y, [k]: x }));
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const s = situationDe(jour?.situation);
  const h0 = jour?.details?.unite === "h";
  const uniteNouveau = getEngin(ch.vehicule)?.compteur === "h" ? "h" : "km";
  const changement = changer ? { ...ch, unite: uniteNouveau } : null;
  const h = changer ? uniteNouveau === "h" : h0;
  const borne = changer ? Number(ch.compteurPrise) : Number(jour?.details?.compteur);
  const distance = changer
    ? (ch.compteurRemise !== "" && ch.compteurPrise !== "" && v.compteurFin !== "" && Number(ch.compteurRemise) >= Number(jour.details?.compteur) && Number(v.compteurFin) >= Number(ch.compteurPrise)
      ? Number(ch.compteurRemise) - Number(jour.details?.compteur) + Number(v.compteurFin) - Number(ch.compteurPrise) : null)
    : (v.compteurFin !== "" && Number(v.compteurFin) >= Number(jour?.details?.compteur) ? Number(v.compteurFin) - Number(jour.details?.compteur) : null);
  useEffect(() => { positionPonctuelle().then(setGps); }, []);
  const choisirPhoto = async (file, depuisGalerie = false) => {
    if (!file) return;
    try { const b = await compresserImage(file); setPhoto(b); setGalerie(depuisGalerie); setApercu(URL.createObjectURL(b)); } catch { onToast("Photo illisible", "err"); }
  };
  const erreurs = controlerFinDeJournee({ ...v, changement, photo: photo ? { url: "x" } : null }, jour, { assiste });
  const egal = s?.vehicule && v.compteurFin !== "" && Number(v.compteurFin) === borne && (!changer || Number(ch.compteurRemise) === Number(jour.details?.compteur));
  const envoyer = async () => {
    if (erreurs.length) { onToast(erreurs[0], "err"); return; }
    try {
      const donneesSoir = { ...donnees, ...v, ...(changement ? { changement } : {}), gps: gps || null, photoGalerie: galerie };
      setEnvoi("Enregistrement…");
      // Pointage du soir assisté : la journée du matin doit être connue du serveur, le réseau reste obligatoire
      if (assiste) {
        await commandePointage("declarerFinDeJournee", { ...donneesSoir, photo: await envoyerPhotoPointage(photo), heureAppareil: Date.now() });
        onToast(`Fin de journée de ${nomPersonne} enregistrée`);
      } else {
        const { enAttente } = await pointer({ uid, type: "declarerFinDeJournee", data: donneesSoir, photo });
        onToast(enAttente ? "📴 Fin de journée gardée sur ce téléphone : envoi au retour du réseau" : "✅ Fin de journée enregistrée");
      }
      onFini?.();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(""); }
  };
  return (
    <div className="space-y-4">
      {s?.vehicule && (
        <Etape n={1} titre={h ? "Horamètre de fin" : "Kilométrage de fin"} fait={distance !== null && (!egal || v.motifEcart.trim().length > 0)}>
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white p-3 flex items-center gap-3 shadow-sm">
            <span className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><Gauge className="w-5 h-5" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] font-bold text-white/80">Départ de la journée</div>
              <div className="text-lg font-black leading-tight">{jour.details?.compteur} {h0 ? "h" : "km"}</div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-black whitespace-nowrap flex items-center gap-1"><Truck className="w-3.5 h-3.5" />{jour.details?.vehicule}</span>
          </div>
          <CaseConfirmation checked={changer} onChange={setChanger} couleur="bleu" titre="J'ai changé de camion pendant la journée"
            detail={`Vous avez laissé ${jour.details?.vehicule || "ce camion"} et terminé la journée sur un autre`} />
          {changer ? (
            <div className="space-y-2">
              <Champ label={`${h0 ? "Horamètre" : "Kilométrage"} de ${jour.details?.vehicule} quand vous l'avez laissé (${h0 ? "h" : "km"})`} requis>
                <input type="number" inputMode="numeric" min="0" value={ch.compteurRemise} onChange={(e) => setC("compteurRemise", e.target.value)} className={classeChamp} />
              </Champ>
              <div className="rounded-2xl border-2 border-ls-blue-100 bg-ls-blue-50/50 p-2.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><ArrowRightLeft className="w-4 h-4" />Nouveau camion</div>
                <Champ label="Camion / engin pris" requis>
                  <Select value={ch.vehicule} onChange={(e) => setC("vehicule", e.target.value)} className={classeChamp}>
                    <option value="">Choisir…</option>
                    {OPTIONS_ENGINS.map((g) => (
                      <optgroup key={g.famille} label={g.famille}>{g.engins.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</optgroup>
                    ))}
                  </Select>
                </Champ>
                {ch.vehicule && <DernierReleve vehicule={ch.vehicule} saisie={ch.compteurPrise} peutCorriger={assiste} onToast={onToast} />}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Champ label={`${h ? "Horamètre" : "Kilométrage"} quand vous l'avez pris (${h ? "h" : "km"})`} requis>
                    <input type="number" inputMode="numeric" min="0" value={ch.compteurPrise} onChange={(e) => setC("compteurPrise", e.target.value)} className={classeChamp} />
                  </Champ>
                  <Champ label={`${h ? "Horamètre" : "Kilométrage"} de fin (${h ? "h" : "km"})`} requis>
                    <input type="number" inputMode="numeric" min="0" value={v.compteurFin} onChange={(e) => set("compteurFin", e.target.value)} className={`${classeChamp} font-black`} />
                  </Champ>
                </div>
              </div>
            </div>
          ) : (
            <Champ label={h ? "Horamètre de fin (h)" : "Kilométrage de fin (km)"} requis>
              <input type="number" inputMode="numeric" min="0" value={v.compteurFin} onChange={(e) => set("compteurFin", e.target.value)} className={`${classeChamp} text-lg font-black`} />
            </Champ>
          )}
          {distance !== null && (
            <p className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold"><Check className="w-3.5 h-3.5" />{h0 ? "Durée" : "Distance"} de la journée : {distance} {h0 ? "h" : "km"}{changer ? " (deux camions)" : ""}</p>
          )}
          {egal && (
            <Champ label="Compteur inchangé : pourquoi ?" requis>
              <input value={v.motifEcart} onChange={(e) => set("motifEcart", e.target.value)} placeholder="ex. Attente du chargement, pas de déplacement" className={classeChamp} />
            </Champ>
          )}
        </Etape>
      )}
      <Etape n={s?.vehicule ? 2 : 1} titre={s?.vehicule ? "Photo du compteur" : "Photo sur place"} fait={!!photo}>
        <BoutonsPhoto photo={photo} galerie={galerie} onChoix={choisirPhoto} />
        {apercu && <img src={apercu} alt="" className="w-full max-h-48 object-contain rounded-2xl bg-slate-100 border border-slate-200" />}
      </Etape>
      <Etape n={s?.vehicule ? 3 : 2} titre="Commentaire (facultatif)" fait={v.commentaire.trim().length > 0}>
        <div className="relative">
          <MessageSquare className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={v.commentaire} onChange={(e) => set("commentaire", e.target.value)} placeholder="Un mot sur la journée" aria-label="Commentaire" className={`${classeChamp} pl-9`} />
        </div>
      </Etape>
      {assiste && (
        <Champ label="Pourquoi pointez-vous pour cette personne ?" requis>
          <input value={v.motifAssistance} onChange={(e) => set("motifAssistance", e.target.value)} className={classeChamp} />
        </Champ>
      )}
      {erreurs.length > 0 && <p className="text-xs font-bold text-red-700">{erreurs[0]}</p>}
      <p className={`text-xs flex items-center gap-1.5 rounded-xl px-3 py-2 ${gps ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-500"}`}>
        <MapPin className="w-3.5 h-3.5 shrink-0" /> {gps === undefined ? "Position en cours…" : gps ? `Position enregistrée (± ${Math.round(gps.precision || 0)} m)` : "Position non disponible (facultative)"}
      </p>
      <button onClick={envoyer} disabled={erreurs.length > 0 || !!envoi}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none disabled:shadow-none">
        {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Moon className="w-5 h-5" />} {envoi || (assiste ? `Pointer la fin de journée de ${nomPersonne}` : "Pointer ma fin de journée")}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- Formulaire de situation
const OPTIONS_ENGINS = FAMILLES.map((f) => ({ famille: f.label, engins: ENGINS.filter((e) => e.famille === f.id && e.compteur) })).filter((g) => g.engins.length);

/**
 * Dernier relevé connu du véhicule choisi (demande d'un superviseur du 08/11/2026) : s'il a été mal saisi, le compteur du
 * jour est refusé ; un responsable (pointage assisté) peut alors le corriger ici, avec la bonne valeur et un motif.
 */
function DernierReleve({ vehicule, saisie, peutCorriger, onToast }) {
  const [releve, setReleve] = useState(undefined);
  const [corriger, setCorriger] = useState(false);
  const [valeur, setValeur] = useState("");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const lire = () => commandePointage("dernierCompteurPointage", { vehicule }).then((r) => setReleve(r?.releve || null)).catch(() => setReleve(null));
  useEffect(() => { setReleve(undefined); setCorriger(false); lire(); }, [vehicule]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!releve) return null;
  const u = releve.unite === "h" ? "h" : "km";
  const plusPetit = saisie !== "" && Number(saisie) < releve.valeur && releve.date < horloge().date;
  const valider = async () => {
    if (valeur === "" || motif.trim().length < 4) { onToast("Indiquez la bonne valeur et le motif", "err"); return; }
    setEnvoi(true);
    try {
      const r = await commandePointage("corrigerDernierCompteur", { vehicule, valeur: Number(valeur), motif });
      onToast(`Relevé corrigé : ${r.ancienne} → ${r.valeur} ${u}`);
      setCorriger(false); setValeur(""); setMotif(""); await lire();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <div className={`rounded-lg border p-2 space-y-2 text-xs ${plusPetit ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"}`}>
      <p className="text-slate-700">
        Dernier relevé de ce véhicule : <b>{releve.valeur} {u}</b>{releve.date ? ` le ${releve.date.split("-").reverse().join("/")}` : ""}
        {releve.fin ? " (fin de journée)" : ""}{releve.nom ? `, ${releve.nom}` : ""}
        {releve.corrige ? <span className="block text-[11px] text-slate-500">Corrigé par {releve.corrige.par?.nom} ({releve.corrige.ancienne} → {releve.corrige.nouvelle})</span> : null}
      </p>
      {plusPetit && <p className="font-bold text-red-700">Votre saisie est inférieure à ce relevé. S'il a été mal saisi, {peutCorriger ? "corrigez-le ci-dessous." : "demandez à votre superviseur de le corriger."}</p>}
      {peutCorriger && !corriger && (
        <button type="button" onClick={() => setCorriger(true)} className="font-bold text-ls-orange-700 underline">Ce relevé est faux : le corriger</button>
      )}
      {peutCorriger && corriger && (
        <div className="space-y-2">
          <Champ label={`Bonne valeur du relevé du ${releve.date.split("-").reverse().join("/")} (${u})`} requis>
            <input type="number" inputMode="numeric" min="0" value={valeur} onChange={(e) => setValeur(e.target.value)} className={classeChamp} />
          </Champ>
          <Champ label="Motif de la correction" requis>
            <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Compteur mal lu sur la photo" className={classeChamp} />
          </Champ>
          <div className="flex gap-2">
            <button type="button" onClick={() => setCorriger(false)} className="flex-1 py-2 rounded-xl border border-slate-300 font-bold text-slate-700">Annuler</button>
            <button type="button" onClick={valider} disabled={envoi} className="flex-1 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">{envoi ? "…" : "Corriger le relevé"}</button>
          </div>
          <p className="text-[11px] text-slate-500">La journée du relevé est corrigée aussi ; l'ancienne valeur, votre nom et le motif restent dans l'historique.</p>
        </div>
      )}
    </div>
  );
}

/**
 * Déclaration de la situation du jour. `donnees.cle` = personne pointée ; `assiste` = le responsable
 * pointe pour elle (motif obligatoire). Photo obligatoire (décision du 14/10/2026), GPS facultatif.
 */
export function FormSituation({ uid, donnees, assiste = false, nomPersonne = "", nomPlanning = "", sites = [], siteParDefaut = "", siteAffecte = "", onToast, onFini }) {
  const [v, setV] = useState({ site: siteParDefaut, situation: "", vehicule: "", compteur: "", motif: "", lieu: "", commentaire: "", motifAssistance: "" });
  const [photo, setPhoto] = useState(null);
  const [galerie, setGalerie] = useState(false);
  const [apercu, setApercu] = useState(null);
  const [gps, setGps] = useState(undefined);
  const [envoi, setEnvoi] = useState("");
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const s = situationDe(v.situation);
  const unite = getEngin(v.vehicule)?.compteur === "h" ? "h" : "km";
  useEffect(() => { positionPonctuelle().then(setGps); }, []);
  useEffect(() => () => apercu && URL.revokeObjectURL(apercu), [apercu]);
  // Écart avec le planning de la RH (09/11/2026) : localisation obligatoire
  const casesPlanning = useCasesPlanning();
  const ecart = ecartPlanning(casesPlanning, nomPersonne || nomPlanning, horloge().date, v.situation, v.site);
  const sansLocalisation = !assiste && localisationManquante(ecart, gps); // pas exigée en pointage assisté (09/11/2026)
  const relocaliser = () => { setGps(undefined); positionPonctuelle(15000).then(setGps); };

  const choisirPhoto = async (file, depuisGalerie = false) => {
    if (!file) return;
    try { const b = await compresserImage(file); setPhoto(b); setGalerie(depuisGalerie); setApercu(URL.createObjectURL(b)); } catch { onToast("Photo illisible", "err"); }
  };
  const erreurs = controlerDeclaration({ ...v, unite, photo: photo ? { url: "x" } : null }, { assiste });

  const envoyer = async () => {
    if (erreurs.length) { onToast(erreurs[0], "err"); return; }
    try {
      const declaration = {
        ...donnees, situation: v.situation, vehicule: v.vehicule, compteur: v.compteur, unite, motif: v.motif, lieu: v.lieu,
        commentaire: v.commentaire, motifAssistance: v.motifAssistance, gps: gps || null, site: v.site, photoGalerie: galerie,
      };
      setEnvoi("Enregistrement…");
      const { enAttente } = await pointer({ uid, type: "declarerSituation", data: declaration, photo, assiste, nomPersonne });
      if (enAttente) onToast(assiste ? `📴 Situation de ${nomPersonne} gardée sur ce téléphone` : "📴 Situation gardée sur ce téléphone : envoi au retour du réseau");
      else onToast(assiste ? `Situation de ${nomPersonne} enregistrée` : "✅ Situation du jour enregistrée");
      onFini?.();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally { setEnvoi(""); }
  };

  return (
    <Carte titre={assiste ? `Pointer pour ${nomPersonne}` : "Déclarer ma situation"}>
      <Etape n={1} titre="Site où vous êtes aujourd’hui" fait={!!v.site}>
      <div className="space-y-1">
        <Select value={v.site} onChange={(e) => set("site", e.target.value)} className={`${classeChamp} ${v.site ? "" : "!border-red-400 !bg-red-50"}`}>
          <option value="">Choisir le site…</option>
          {sites.map((x) => <option key={x}>{x}</option>)}
        </Select>
        {siteAffecte && <span className="block text-[11px] font-normal text-slate-500">Site d'affectation (Opérations) : {siteAffecte}</span>}
        {siteAffecte && v.site && v.site !== siteAffecte && (
          <span className="block text-xs font-bold text-amber-800">Différent de votre affectation : l'écart sera signalé à votre responsable.</span>
        )}
      </div>
      </Etape>
      <Etape n={2} titre="Situation du jour" fait={!!v.situation}>
      {/* Grille régulière 3 × 3 : tuiles de même taille, contenu centré ; le libellé complet du choix s'affiche dessous */}
      <div className="grid grid-cols-3 auto-rows-fr gap-2">
        {SITUATIONS.map((x) => {
          const [I, fond] = LOOK_SITUATION[x.k] || [HelpCircle, "bg-slate-500"];
          const pris = v.situation === x.k;
          return (
            <button key={x.k} type="button" onClick={() => set("situation", x.k)} aria-pressed={pris} title={x.libelle}
              className={`relative h-full min-h-[96px] px-1.5 py-2.5 rounded-2xl border-2 flex flex-col items-center justify-center text-center gap-1.5 transition-all ${pris ? "border-ls-orange-500 bg-ls-orange-50 shadow-md" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}>
              <span className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-sm ${fond}`}><I className="w-5 h-5" /></span>
              <span className={`block w-full text-[13px] sm:text-sm font-black leading-tight ${pris ? "text-ls-orange-800" : "text-slate-800"}`}>{x.court}</span>
              {AIDE_SITUATION[x.k] && <span className="block w-full text-[10.5px] sm:text-[11px] leading-tight text-slate-500 truncate">{AIDE_SITUATION[x.k]}</span>}
              {pris && <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-ls-orange-500 text-white flex items-center justify-center"><Check className="w-3 h-3" /></span>}
            </button>
          );
        })}
      </div>
      {s && s.libelle !== s.court && (
        <p className="mt-2 rounded-xl bg-ls-orange-50 border border-ls-orange-200 px-3 py-2 text-xs font-bold text-ls-orange-900 text-center">{s.libelle}</p>
      )}
      </Etape>
      {s && <div className="flex items-center gap-2 pt-1"><span className="w-6 h-6 rounded-full bg-ls-blue-700 text-white text-[11px] font-black flex items-center justify-center">3</span><span className="text-sm font-black text-slate-800">Détails</span></div>}

      {s?.vehicule && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Champ label="Camion / engin" requis>
            <Select value={v.vehicule} onChange={(e) => set("vehicule", e.target.value)} className={classeChamp}>
              <option value="">Choisir…</option>
              {OPTIONS_ENGINS.map((g) => (
                <optgroup key={g.famille} label={g.famille}>{g.engins.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</optgroup>
              ))}
            </Select>
          </Champ>
          <Champ label={unite === "h" ? "Horamètre de départ (h)" : "Kilométrage de départ (km)"} requis>
            <input type="number" inputMode="numeric" min="0" value={v.compteur} onChange={(e) => set("compteur", e.target.value)} className={classeChamp} />
          </Champ>
        </div>
      )}
      {s?.vehicule && v.vehicule && (
        <DernierReleve vehicule={v.vehicule} saisie={v.compteur} peutCorriger={assiste} onToast={onToast} />
      )}
      {s?.motif && (
        <Champ label="Ce que vous faites sans camion" requis>
          <Select value={v.motif} onChange={(e) => set("motif", e.target.value)} className={classeChamp}>
            <option value="">Choisir…</option>{MOTIFS_SANS_CAMION.map((m) => <option key={m}>{m}</option>)}
          </Select>
        </Champ>
      )}
      {s?.lieu && <Champ label="Lieu de la mission" requis><input value={v.lieu} onChange={(e) => set("lieu", e.target.value)} className={classeChamp} /></Champ>}
      {s && (s.commentaire || !s.vehicule) && (
        <Champ label={s.commentaire ? "Précisez la situation" : "Commentaire (facultatif)"} requis={s.commentaire}>
          <input value={v.commentaire} onChange={(e) => set("commentaire", e.target.value)} className={classeChamp} />
        </Champ>
      )}
      {s?.k === "malade" && <p className="text-xs text-slate-500">Ne donnez aucun détail médical ici : le justificatif suit la procédure RH.</p>}

      {s?.photo && (
        <div className="space-y-2">
          <span className="block text-xs font-bold text-slate-600">{s.vehicule ? "Photo du compteur" : "Photo sur place"}<span className="text-red-600"> *</span></span>
          <BoutonsPhoto photo={photo} galerie={galerie} onChoix={choisirPhoto} />
          {apercu && <img src={apercu} alt="" className="w-full max-h-56 object-contain rounded-lg bg-slate-100" />}
        </div>
      )}
      {assiste && (
        <Champ label="Pourquoi pointez-vous pour cette personne ?" requis>
          <input value={v.motifAssistance} onChange={(e) => set("motifAssistance", e.target.value)} placeholder="ex. Téléphone en panne" className={classeChamp} />
        </Champ>
      )}
      {ecart && (
        <div className={`rounded-2xl border-2 p-3 text-sm space-y-2 ${sansLocalisation ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
          <div className="flex items-start gap-2 font-bold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /><span>Différent du planning de la RH : {ecart}.{assiste ? " L'écart sera signalé au responsable." : " La localisation du téléphone est obligatoire."}</span></div>
          {sansLocalisation && gps !== undefined && (
            <button type="button" onClick={relocaliser} className="w-full py-3 bg-gradient-to-r from-red-600 to-red-500 rounded-2xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2"><MapPin className="w-4 h-4" /> Activer / réessayer la localisation</button>
          )}
        </div>
      )}
      <p className={`text-xs flex items-center gap-1.5 rounded-xl px-3 py-2 ${gps ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-500"}`}>
        <MapPin className="w-3.5 h-3.5 shrink-0" /> {gps === undefined ? "Position en cours…" : gps ? `Position enregistrée (± ${Math.round(gps.precision || 0)} m)` : (ecart ? "Position non disponible : obligatoire ici" : "Position non disponible (facultative)")}
      </p>
      {s && erreurs.length > 0 && <p className="text-xs font-bold text-red-700">{erreurs[0]}</p>}
      <button onClick={envoyer} disabled={!s || erreurs.length > 0 || !!envoi || sansLocalisation}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none disabled:shadow-none">
        {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} {envoi || "Enregistrer"}
      </button>
    </Carte>
  );
}

// ---------------------------------------------------------------- Équipe du jour
// Recherche d'un nom : sans accents ni majuscules, chaque mot tapé doit figurer dans le nom, dans n'importe quel ordre
const motsDe = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
export const nomCorrespond = (nom, texte) => { const n = motsDe(nom).join(""); return motsDe(texte).every((m) => n.includes(m)); };

function EquipeDuJour({ session, admin, lecture = false, participants: tousLesParticipants, sites, onToast }) {
  // Calendrier (proposition d'un superviseur du 08/11/2026) : voir un autre jour, fermer le service de nuit de la veille
  const aujourdhui = horloge().date;
  const [date, setDate] = useState(aujourdhui);
  const passe = date < aujourdhui;
  const fermerVeille = date === veilleDe(aujourdhui) && finDeVeillePossible();
  const decaler = (n) => setDate((d) => { const x = new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10); return x > aujourdhui ? aujourdhui : x; });
  // Planning (SAF, 29/10/2026) : blocage activé → seules les personnes au travail ce jour-là au calendrier sont attendues sur site
  const planning = usePlanning();
  const casesPlanning = useCasesPlanning();
  const droitPlanning = (nom) => droitDuJour(planning.index, casesPlanning, nom, date, { situation: true });
  // Décision de David du 08/11/2026 : tout le personnel est proposé, planifié ou non ; le planning est seulement indiqué
  const participants = tousLesParticipants;
  const [filtreSite, setFiltreSite] = useState("");
  const [recherche, setRecherche] = useState("");
  const [jours, setJours] = useState(null);
  useEffect(() => suivreJoursDuJour(date, admin ? null : session.uid, setJours), [date, admin, session.uid]);
  // Congés validés par les RH (cahier RH V2, §09) : le nom seulement, jamais la nature ni le motif
  const [enConge, setEnConge] = useState([]);
  useEffect(() => { commandePointage("congesDuJourPointage", {}).then((r) => setEnConge(r?.cles || [])).catch(() => {}); }, [date]);
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreAttente(session.uid, setAttente), [session.uid]);
  const assistes = attente.filter((e) => e.assiste && !e.remise);
  const envoyerAssistes = async () => {
    const r = await synchroniserPointage(session.uid, { assistes: true });
    if (!r) onToast("❌ Pas de connexion Internet.", "err");
    else if (r.erreur) onToast("❌ " + messageErreur(r.erreur), "err");
    else onToast(r.nonRetenues.length ? `⚠ Non retenu : ${r.nonRetenues[0]}` : `✅ ${r.envoyes} pointage(s) envoyé(s)`, r.nonRetenues.length ? "err" : "ok");
  };
  const [alertes, setAlertes] = useState([]);
  useEffect(() => suivreAlertesJours(admin ? null : session.uid, setAlertes), [admin, session.uid]);
  const [assisteSoir, setAssisteSoir] = useState(null);
  // Service de nuit (08/11/2026) : fins de service de la veille à fermer le lendemain matin, jusqu'à midi
  const veille = veilleDe(aujourdhui);
  const [joursVeille, setJoursVeille] = useState([]);
  useEffect(() => suivreJoursDuJour(veille, admin ? null : session.uid, setJoursVeille), [veille, admin, session.uid]);
  const nomDe = new Map(tousLesParticipants.map((m) => [m.cle, m]));
  const aFermer = finDeVeillePossible() ? joursVeille.filter(soirOuvert).sort((a, b) => String(a.nom).localeCompare(String(b.nom))) : [];
  const parCle = new Map((jours || []).map((j) => [j.cle, j]));
  const conges = participants.filter((m) => enConge.includes(m.cle) && !parCle.get(m.cle)?.situation);
  // Filtre : site déclaré ce jour (« __aucun » = pas encore déclaré). Signalement d'un superviseur du 08/11/2026 : avec son
  // site choisi, les chauffeurs pas encore pointés (donc sans site) disparaissaient et ne pouvaient plus être pointés ; ils
  // restent proposés, ceux que le planning met sur ce site d'abord
  const sitePlanning = (m) => ficheIndex(planning.index, m.nom)?.site || "";
  const rangSite = (m) => { const j = parCle.get(m.cle); return j?.site === filtreSite ? 0 : sitePlanning(m) === filtreSite ? 1 : 2; };
  const visibles = participants.filter((m) => {
    if (conges.includes(m)) return false;
    const j = parCle.get(m.cle);
    if (!filtreSite) return true;
    if (filtreSite === "__aucun") return !j?.site;
    return j?.site ? j.site === filtreSite : true;
  });
  if (filtreSite && filtreSite !== "__aucun") visibles.sort((a, b) => rangSite(a) - rangSite(b));
  // Chiffres du site : pointés sur ce site et pas encore pointés que le planning y met
  const duSite = filtreSite && filtreSite !== "__aucun" ? visibles.filter((m) => rangSite(m) < 2) : visibles;
  const b = bilanEquipe(duSite, (jours || []).filter((j) => duSite.some((m) => m.cle === j.cle)));
  const trouves = recherche.trim() ? visibles.filter((m) => nomCorrespond(m.nom, recherche)) : visibles;
  const sitesDuJour = [...new Set((jours || []).map((j) => j.site).filter(Boolean))].sort();
  const [assiste, setAssiste] = useState(null);
  const [retour, setRetour] = useState(null);
  const [zoom, setZoom] = useState(null);
  // Correction d'un pointage erroné (demande de David du 22/11/2026) : RAF, Direction, support
  const peutCorr = peutCorrigerPointage({ role: session.roleCaisse, support: !!session.support });
  const [aModifier, setAModifier] = useState(null);
  const [aSupprimer, setASupprimer] = useState(null);

  const decider = async (j, decision, motif = "") => {
    try { await commandePointage("decisionPointage", { id: j.id, decision, motif }); onToast(decision === "valider" ? `${j.nom} : confirmé` : `${j.nom} : retourné`); setRetour(null); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  return (
    <div className="space-y-4">
      {lecture && <p className="text-xs rounded-lg bg-ls-blue-50 text-ls-blue-800 p-2">Consultation de tous les pointages (RH, service financier) : les pointages se font par les superviseurs et les personnes elles-mêmes.</p>}
      {assistes.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-center gap-2">
          <span className="flex-1 min-w-0"><b>{assistes.length} pointage(s) assisté(s) à envoyer :</b> {assistes.map((e) => e.nomPersonne).join(", ")}</span>
          <button onClick={envoyerAssistes} className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold">Envoyer</button>
        </div>
      )}
      {alertes.length > 0 && (
        <Carte titre={`Jours travaillés sans repos (${alertes.length})`}>
          {[...alertes].sort((a, b) => b.n - a.n).map((x) => (
            <p key={x.id} className="text-sm"><b>{x.nom}</b> : <b className={x.palier >= 22 ? "text-red-700" : "text-amber-700"}>{x.incomplet ? "au moins " : ""}{x.n} jours</b> depuis le {dateFr(x.debut)}{x.palier >= 22 ? " · relève à organiser" : " · relève à préparer"}</p>
          ))}
          <p className="text-[11px] text-slate-500">Alerte seulement : aucune affectation n'est bloquée. Un repos confirmé remet le compteur à zéro. « Au moins » : historique incomplet.</p>
        </Carte>
      )}
      {/* Carte du jour (2e maquette du 13/11/2026) : date → calendrier ; précédent, Aujourd'hui, suivant */}
      <div className="relative overflow-clip rounded-3xl bg-gradient-to-br from-ls-blue-900 via-ls-blue-800 to-ls-blue-600 text-white p-3.5 shadow-lg space-y-2.5">
        <span aria-hidden className="pointer-events-none absolute -bottom-10 -right-10 w-48 h-24 rounded-[100%] bg-white/10" />
        <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-ls-blue-500 to-ls-blue-600 border border-white/20 flex items-center justify-center shrink-0 shadow-md"><CalendarDays className="w-5 h-5" /></span>
            <label className="relative min-w-0 cursor-pointer">
              <span className="block text-[11px] text-white/75">Jour affiché</span>
              <span className="flex items-center gap-1 text-lg font-black leading-tight whitespace-nowrap">{dateFr(date)}<ChevronDown className="w-4 h-4 text-white/80 shrink-0" /></span>
              <input type="date" value={date} max={aujourdhui} onChange={(e) => e.target.value && setDate(e.target.value > aujourdhui ? aujourdhui : e.target.value)}
                aria-label="Jour affiché" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
            </label>
          </div>
          <div className="flex items-center gap-1.5 ml-auto">
            <button type="button" onClick={() => decaler(-1)} aria-label="Jour précédent" className="w-9 h-9 rounded-xl border border-white/30 bg-white/5 hover:bg-white/15 flex items-center justify-center"><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => setDate(aujourdhui)} disabled={!passe} aria-label="Aujourd'hui" title="Aujourd'hui" className="h-9 px-2.5 min-[420px]:px-3 rounded-xl border border-white/30 bg-white/5 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"><CalendarCheck className="w-4 h-4" /><span className="hidden min-[420px]:inline">Aujourd'hui</span></button>
            <button type="button" onClick={() => decaler(1)} disabled={!passe} aria-label="Jour suivant" className="w-9 h-9 rounded-xl border border-white/30 bg-white/5 hover:bg-white/15 flex items-center justify-center disabled:opacity-35"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
        {passe && (
          <p className="relative flex items-start gap-2 text-xs text-white/85 border-t border-white/10 pt-2.5">
            <Clock className="w-4 h-4 shrink-0 mt-px" />
            <span>{fermerVeille ? `Hier : vous pouvez fermer les fins de service (service de nuit) jusqu'à ${HEURE_LIMITE_VEILLE} h, et confirmer les journées.` : "Jour passé : consultation et confirmation des journées. Le pointage du matin se fait le jour même."}</span>
          </p>
        )}
      </div>
      {!lecture && !passe && aFermer.length > 0 && (
        <Carte titre={`Fins de service du ${dateFr(veille)} à fermer (${aFermer.length})`}>
          <p className="text-xs text-slate-600">Service de nuit ou fin de journée oubliée : pointez le compteur de fin avant {HEURE_LIMITE_VEILLE} h. Au-delà, à régulariser avec les RH.</p>
          <ul className="space-y-1.5 [&>li]:rounded-xl [&>li]:border [&>li]:border-slate-200 [&>li]:bg-white [&>li]:px-3">
            {aFermer.map((j) => (
              <li key={j.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><b>{j.nom}</b> <span className="block text-xs text-slate-500">{resumeJour(j)}{j.site ? ` · ${j.site}` : ""}</span></span>
                <button onClick={() => setAssisteSoir({ m: nomDe.get(j.cle) || { cle: j.cle, nom: j.nom }, j, veille: true })}
                  className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"><UserCheck className="w-4 h-4" /> Fermer</button>
              </li>
            ))}
          </ul>
        </Carte>
      )}
      {!passe && conges.length > 0 && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 space-y-1.5">
          <div className="text-xs font-black text-emerald-900 flex items-center gap-1.5"><Palmtree className="w-4 h-4" /> En congé ({conges.length})</div>
          <div className="flex flex-wrap gap-1">{conges.map((m) => <span key={m.cle} className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-bold text-emerald-800">{m.nom}</span>)}</div>
        </div>
      )}
      <div className="relative" id="filtre-site-pointage">
      <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ls-blue-700 fill-ls-blue-100 pointer-events-none z-10" />
      <Select value={filtreSite} onChange={(e) => setFiltreSite(e.target.value)} className={`${classeChamp} !rounded-2xl !py-3 !pl-12 font-bold text-slate-800 shadow-sm`} aria-label="Site">
        <option value="">Tous les sites ({participants.length - conges.length} personnes attendues)</option>
        {sitesDuJour.map((s) => <option key={s} value={s}>{s} ({(jours || []).filter((j) => j.site === s).length})</option>)}
        <option value="__aucun">Pas encore déclaré</option>
      </Select>
      </div>
      {/* Chiffres du jour (2e maquette du 13/11/2026) : quatre tuiles, puis l'avancement en anneau */}
      {filtreSite && filtreSite !== "__aucun" && <div className="text-xs font-black text-ls-blue-800 px-1">{filtreSite} – {dateFr(date)}</div>}
      <div className="grid grid-cols-4 gap-2 text-center">
        {[["Attendus", b.attendus, <Users key="i" className="w-6 h-6 text-ls-blue-700 fill-ls-blue-200" />, "text-[#0B1E45]", "from-ls-blue-50 to-white border-ls-blue-200", "bg-ls-blue-600"],
          ["Déclarés", b.declares, <span key="i" className="w-6 h-6 rounded-md bg-amber-500 text-white flex items-center justify-center"><ClipboardCheck className="w-4 h-4" /></span>, "text-amber-700", "from-amber-50 to-white border-amber-200", "bg-amber-500"],
          ["Confirmés", b.valides, <span key="i" className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center"><Check className="w-4 h-4" strokeWidth={3} /></span>, "text-[#0B1E45]", "from-emerald-50 to-white border-emerald-200", "bg-emerald-600"],
          ["Manquants", b.manquants, <span key="i" className="w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center text-sm font-black">!</span>, "text-red-700", "from-red-50 to-white border-red-200", "bg-red-500"]].map(([l, n, icone, c, fond, trait]) => (
          <div key={l} className={`rounded-2xl border bg-gradient-to-b px-1 pt-2.5 pb-2 flex flex-col items-center gap-0.5 min-w-0 shadow-sm ${fond}`}>
            {icone}
            <div className={`text-2xl font-black leading-tight ${c}`}>{n}</div>
            <div className="text-[11px] font-bold text-slate-700 truncate max-w-full">{l}</div>
            <span className={`mt-1 w-8 h-1 rounded-full ${trait}`} />
          </div>
        ))}
      </div>
      <section className="relative overflow-clip rounded-3xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3">
        <span aria-hidden className="pointer-events-none absolute -bottom-8 -right-8 w-40 h-16 rounded-[100%] bg-ls-blue-50" />
        {(() => {
          const pc = b.attendus ? Math.round((b.valides / b.attendus) * 100) : 0;
          const c = 2 * Math.PI * 26;
          return (
            <span className="relative w-16 h-16 shrink-0" title="Journées confirmées sur les attendus">
              <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="#E2E8F0" strokeWidth="7" />
                <circle cx="32" cy="32" r="26" fill="none" stroke="#16A34A" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(pc / 100) * c} ${c}`} />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-sm font-black text-[#0B1E45]">{pc}%</span>
            </span>
          );
        })()}
        <span aria-hidden className="w-px self-stretch bg-slate-200 shrink-0" />
        <div className="relative min-w-0 flex-1">
          <div className="text-sm font-black text-[#0B1E45] whitespace-nowrap">Pointage du jour</div>
          <p className="text-xs text-slate-600">{b.soirAttendus > 0 ? <>Fin de journée : <b className="text-ls-blue-700">{b.soirPointes} pointé(s)</b> sur {b.soirAttendus}.</> : "Aucune fin de journée attendue."}</p>
        </div>
        <button type="button" onClick={() => document.getElementById("liste-equipe")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="relative shrink-0 flex items-center gap-1 px-2.5 py-2 rounded-full bg-gradient-to-r from-ls-blue-900 to-ls-blue-700 text-white text-xs font-bold shadow-sm"><ChevronRight className="w-4 h-4" /> Voir le détail</button>
      </section>
      {filtreSite && filtreSite !== "__aucun" && <p className="text-xs text-slate-600">Les personnes <b>pas encore pointées</b> restent dans la liste, quel que soit leur site : celles que le planning met à {filtreSite} d'abord, puis les autres.</p>}
      <div className="flex items-center gap-2 scroll-mt-24" id="liste-equipe">
        <div className="relative flex-1 min-w-0">
          <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
          <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un nom…"
            aria-label="Rechercher une personne par son nom" className={`${classeChamp} !rounded-2xl !py-3 !pl-12 !pr-10 shadow-sm`} />
          {recherche && <button onClick={() => setRecherche("")} aria-label="Effacer la recherche" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-5 h-5" /></button>}
        </div>
        <button type="button" onClick={() => { const z = document.getElementById("filtre-site-pointage"); z?.scrollIntoView({ behavior: "smooth", block: "center" }); z?.querySelector("button, input")?.focus(); }}
          title="Filtrer par site" className="shrink-0 flex items-center gap-1.5 px-3.5 py-3 rounded-2xl bg-white border border-slate-200 shadow-sm text-sm font-bold text-[#0B1E45]"><SlidersHorizontal className="w-5 h-5 text-ls-blue-700" /> Filtres</button>
      </div>
      {recherche.trim() && <p className="text-xs text-slate-600">{trouves.length ? `${trouves.length} personne(s) trouvée(s)` : `Aucun nom ne correspond à « ${recherche.trim()} »${filtreSite ? " pour ce filtre de site" : ""}.`}</p>}
      {jours === null ? <Loader2 className="w-6 h-6 animate-spin text-slate-400 mx-auto" /> : (
        <ul className="space-y-2.5">
          {trouves.map((m) => {
            const j = parCle.get(m.cle);
            const etat = j?.etat || "attendu";
            const peutDecider = j && ["declaree", "retournee"].includes(etat) && !(j.uid && j.uid === session.uid);
            const teinte = { validee: ["border-l-emerald-500", "bg-emerald-500"], declaree: ["border-l-amber-400", "bg-amber-400"], retournee: ["border-l-red-500", "bg-red-500"], non_renseignee: ["border-l-red-500", "bg-red-500"] }[etat] || ["border-l-slate-300", "bg-slate-400"];
            const [IconeSit, fondSit] = LOOK_SITUATION[j?.situation] || [];
            const alertesCarte = [
              planning.pret && !droitPlanning(m.nom).ok && droitPlanning(m.nom).libelle,
              j?.ecartSite && `Affecté(e) à ${j.affectationOps?.site} dans les Opérations`,
              j?.ecartPlanning && `Écart avec le planning : ${j.ecartPlanning}${j.gps ? " (localisé)" : ""}`,
            ].filter(Boolean);
            return (
              <li key={m.cle} className={`bg-white rounded-2xl border border-slate-200 border-l-[5px] ${teinte[0]} shadow-sm p-3 space-y-2.5`}>
                <div className="flex items-start gap-3">
                  <span className="relative shrink-0">
                    <span className="w-10 h-10 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-black flex items-center justify-center">{initialesNom(m.nom)}</span>
                    <span className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${teinte[1]}`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-black text-slate-900 text-sm leading-tight">{m.nom}</div>
                    <div className="text-xs text-slate-500 truncate">{m.fonction || "—"}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${j?.site ? "bg-ls-blue-50 text-ls-blue-800" : "bg-slate-100 text-slate-500"}`}><MapPin className="w-3 h-3" />{j?.site || (sitePlanning(m) ? `prévu(e) à ${sitePlanning(m)}` : "site à indiquer")}</span>
                      {!m.uid && <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-500">sans compte</span>}
                      {j?.gps && <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700">GPS</span>}
                    </div>
                  </div>
                  <EtatJour etat={etat} />
                </div>
                {alertesCarte.length > 0 && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 space-y-0.5">
                    {alertesCarte.map((t) => <div key={t} className="text-xs font-bold text-amber-800 flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />{t}</div>)}
                  </div>
                )}
                {j?.situation && (
                  <div className="flex items-center gap-2.5 text-sm text-slate-800 rounded-xl bg-slate-50 p-2">
                    {j.photo?.url ? <button onClick={() => setZoom(j.photo.url)} className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 shrink-0 ring-2 ring-white shadow-sm"><img src={j.photo.url} alt="" className="w-full h-full object-cover" /></button>
                      : IconeSit && <span className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 ${fondSit}`}><IconeSit className="w-5 h-5" /></span>}
                    <span className="min-w-0 font-semibold">
                      {resumeJour(j)}
                      <span className="block text-[11px] text-slate-500">
                        {formatDateHeure(j.declaration?.recuLe)}{j.declaration?.assiste ? ` · pointé par ${j.declaration.par?.nom}` : ""}{j.gps ? " · GPS" : ""}
                        {j.declaration?.horsLigne ? ` · saisi hors connexion le ${formatDateHeure(j.declaration.heureAppareil)}` : ""}
                      </span>
                      {j.photo?.galerie && <span className="block text-[11px] font-bold text-amber-800">🖼 Photo importée de la galerie</span>}
                      {j.declaration?.horlogeSuspecte && <span className="block text-[11px] font-bold text-amber-800">⚠ Heure du téléphone incohérente : à vérifier</span>}
                    </span>
                  </div>
                )}
                {(j?.tentatives || []).map((t) => (
                  <p key={t.id} className="text-[11px] font-bold text-amber-800">⚠ Pointage hors connexion non retenu ({formatDateHeure(t.heureAppareil)}) : {t.motif}{t.situation ? ` · ${situationDe(t.situation)?.court || t.situation}` : ""}{t.vehicule ? ` · ${t.vehicule}` : ""}</p>
                ))}
                {(j?.rappels || []).length > 0 && etat === "attendu" && <p className="text-[11px] text-orange-700">{j.rappels.length} rappel(s) envoyé(s)</p>}
                {soirAttendu(j) && (
                  <div className="flex items-center gap-2 text-xs">
                    <EtatSoir etat={j.soir?.etat || "attendu"} />
                    {j.soir?.photo?.url && <button onClick={() => setZoom(j.soir.photo.url)} className="underline text-ls-blue-700">photo{j.soir.photo.galerie ? " (galerie)" : ""}</button>}
                    {ecartCompteur(j) !== null && <span className="text-slate-600">{ecartCompteur(j)} {j.details?.unite === "h" ? "h" : "km"}</span>}
                  </div>
                )}
                {(j?.corrections || []).length > 0 && (() => { const c = j.corrections[j.corrections.length - 1]; return (
                  <p className="text-[11px] font-bold text-violet-800 flex items-start gap-1"><Pencil className="w-3 h-3 shrink-0 mt-0.5" />Modifié par {c.par?.nom} le {formatDateHeure(c.at)} · {c.motif}</p>
                ); })()}
                {peutCorr && j?.situation && (
                  <div className="flex gap-2">
                    <button onClick={() => setAModifier(j)} className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 text-xs font-bold"><Pencil className="w-4 h-4" /> Modifier le pointage</button>
                    <button onClick={() => setASupprimer(j)} className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 text-xs font-bold"><Trash2 className="w-4 h-4" /> Supprimer</button>
                  </div>
                )}
                {lecture ? null : <div className="flex gap-2 flex-wrap pt-0.5">
                  {etat !== "validee" && !passe && (
                    <button onClick={() => setAssiste(m)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-ls-blue-50 hover:bg-ls-blue-100 text-ls-blue-800 text-xs font-bold"><UserCheck className="w-4 h-4" /> Pointer pour lui / elle</button>
                  )}
                  {soirAttendu(j) && j.soir?.etat !== "declaree" && (!passe || fermerVeille) && (
                    <button onClick={() => setAssisteSoir({ m, j, veille: passe })} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold"><Moon className="w-4 h-4" /> Fin de journée pour lui / elle</button>
                  )}
                  {peutDecider && <button onClick={() => decider(j, "valider")} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white text-xs font-black shadow-sm"><Check className="w-4 h-4" /> Confirmer</button>}
                  {peutDecider && <button onClick={() => setRetour(j)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 text-xs font-bold"><Undo2 className="w-4 h-4" /> Retourner</button>}
                </div>}
              </li>
            );
          })}
        </ul>
      )}
      {assiste && (
        <Fenetre titre={`Pointage assisté — ${assiste.nom}`} onClose={() => setAssiste(null)}>
          <FormSituation uid={session.uid} donnees={{ cle: assiste.cle }} assiste nomPersonne={assiste.nom} sites={sites} siteParDefaut={parCle.get(assiste.cle)?.site || ""}
            onToast={onToast} onFini={() => setAssiste(null)} />
        </Fenetre>
      )}
      {assisteSoir && (
        <Fenetre titre={`Fin de ${assisteSoir.veille ? `service du ${dateFr(assisteSoir.j.date)}` : "journée"} — ${assisteSoir.m.nom}`} onClose={() => setAssisteSoir(null)}>
          <FormFinDeJournee jour={assisteSoir.j} donnees={{ cle: assisteSoir.m.cle, ...(assisteSoir.veille ? { veille: true } : {}) }} assiste nomPersonne={assisteSoir.m.nom} onToast={onToast} onFini={() => setAssisteSoir(null)} />
        </Fenetre>
      )}
      {aModifier && <FenetreCorrection j={aModifier} sites={sites} onClose={() => setAModifier(null)} onToast={onToast} />}
      {aSupprimer && <FenetreSuppression j={aSupprimer} onClose={() => setASupprimer(null)} onToast={onToast} />}
      {retour && <FenetreRetour j={retour} onClose={() => setRetour(null)} onRetourner={(motif) => decider(retour, "retourner", motif)} />}
      {zoom && <Visionneuse url={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

/** Modification d'un pointage par la RAF, la Direction ou le support : motif obligatoire, tout est tracé */
function FenetreCorrection({ j, sites, onClose, onToast }) {
  const d = j.details || {};
  const [f, setF] = useState({ situation: j.situation, site: j.site || "", vehicule: d.vehicule || "", compteur: d.compteur ?? "", unite: d.unite || "km",
    motifSansCamion: d.motif || "", lieu: d.lieu || "", commentaire: d.commentaire || "", compteurFin: j.soir?.compteurFin ?? "", motif: "" });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const s = situationDe(f.situation);
  const c = correctionPointage(j, f, sites);
  const avecSoir = !!(s?.soir && s?.vehicule && j.soir?.etat === "declaree" && j.soir?.compteurFin != null);
  const vehicules = [...new Set([f.vehicule, ...ENGINS.map((e) => e.id)].filter(Boolean))];
  const enregistrer = async () => {
    setEnvoi(true);
    try { const r = await commandePointage("corrigerPointage", { id: j.id, ...f }); onToast(`✅ ${j.nom} : pointage modifié (${r?.resume || "enregistré"})`); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre={`Modifier le pointage — ${j.nom}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs rounded-lg bg-violet-50 text-violet-900 p-2">Pointage du {dateFr(j.date)}{j.declaration?.par?.nom ? `, saisi par ${j.declaration.par.nom}` : ""}. La modification et son motif restent dans l'historique de la journée.</p>
        <Champ label="Situation" requis>
          <Select value={f.situation} onChange={(e) => set("situation", e.target.value)} className={classeChamp}>
            {SITUATIONS.map((x) => <option key={x.k} value={x.k}>{x.libelle}</option>)}
          </Select>
        </Champ>
        <Champ label="Site" requis={!!s?.surSite}>
          <Select value={f.site} onChange={(e) => set("site", e.target.value)} recherche className={classeChamp}>
            <option value="">Aucun site</option>
            {sites.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Champ>
        {s?.vehicule && <>
          <Champ label="Camion / engin" requis>
            <Select value={f.vehicule} onChange={(e) => set("vehicule", e.target.value)} recherche className={classeChamp}>
              <option value="">Choisir</option>
              {vehicules.map((x) => <option key={x} value={x}>{getEngin(x) ? `${x} (${getEngin(x).marque})` : x}</option>)}
            </Select>
          </Champ>
          <div className="grid grid-cols-2 gap-2">
            <Champ label={`Compteur du matin (${f.unite === "h" ? "h" : "km"})`}>
              <input type="number" inputMode="numeric" value={f.compteur} onChange={(e) => set("compteur", e.target.value)} className={classeChamp} />
            </Champ>
            {avecSoir && <Champ label="Compteur du soir" requis>
              <input type="number" inputMode="numeric" value={f.compteurFin} onChange={(e) => set("compteurFin", e.target.value)} className={classeChamp} />
            </Champ>}
          </div>
        </>}
        {s?.motif && <Champ label="Motif sans camion">
          <Select value={f.motifSansCamion} onChange={(e) => set("motifSansCamion", e.target.value)} className={classeChamp}>
            <option value="">—</option>{MOTIFS_SANS_CAMION.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Champ>}
        {s?.lieu && <Champ label="Lieu"><input value={f.lieu} onChange={(e) => set("lieu", e.target.value)} className={classeChamp} /></Champ>}
        {(s?.commentaire || f.commentaire) && <Champ label="Précision" requis={!!s?.commentaire}><input value={f.commentaire} onChange={(e) => set("commentaire", e.target.value)} className={classeChamp} /></Champ>}
        {s && !s.soir && j.soir && <p className="text-xs font-bold text-amber-800">La fin de journée déjà pointée sera retirée (pas de fin de journée pour cette situation).</p>}
        <Champ label="Motif de la modification" requis>
          <input value={f.motif} onChange={(e) => set("motif", e.target.value)} placeholder="ex. Erreur du superviseur : mauvais camion" className={classeChamp} />
        </Champ>
        {c.champs.length > 0 && <div className="rounded-xl bg-slate-50 border border-slate-200 p-2 text-xs space-y-0.5">
          {c.champs.map((x) => <div key={x.libelle}><b>{x.libelle}</b> : {x.avant} → <b className="text-violet-800">{x.apres}</b></div>)}
        </div>}
        {c.erreurs.length > 0 && <p className="text-xs font-bold text-red-700">{c.erreurs[0]}</p>}
        <button onClick={enregistrer} disabled={envoi || c.erreurs.length > 0 || f.motif.trim().length < 4}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-violet-700 to-violet-500 text-white text-sm font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Enregistrer la modification
        </button>
      </div>
    </Fenetre>
  );
}

/** Suppression d'un pointage : copie gardée dans les suppressions, la personne redevient à pointer ce jour-là */
function FenetreSuppression({ j, onClose, onToast }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const supprimer = async () => {
    setEnvoi(true);
    try { await commandePointage("supprimerPointage", { id: j.id, motif }); onToast(`${j.nom} : pointage du ${dateFr(j.date)} supprimé`); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre={`Supprimer le pointage — ${j.nom}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm rounded-xl bg-red-50 border border-red-200 text-red-900 p-3">
          Pointage du <b>{dateFr(j.date)}</b> : {resumeJour(j)}{j.site ? ` · ${j.site}` : ""}. Il sera retiré de la journée (une copie est gardée pour la Direction) et la personne redeviendra « à pointer » ce jour-là.
        </p>
        <Champ label="Motif de la suppression" requis>
          <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Pointage en double, mauvaise personne" className={classeChamp} />
        </Champ>
        <button onClick={supprimer} disabled={envoi || motif.trim().length < 4}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-red-700 to-red-500 text-white text-sm font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Supprimer le pointage
        </button>
      </div>
    </Fenetre>
  );
}

function FenetreRetour({ j, onClose, onRetourner }) {
  const [motif, setMotif] = useState("");
  return (
    <Fenetre titre={`Retourner — ${j.nom}`} onClose={onClose}>
      <Champ label="Motif du retour" requis>
        <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Photo illisible, mauvais camion" className={classeChamp} />
      </Champ>
      <button onClick={() => onRetourner(motif)} disabled={motif.trim().length < 4}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">Retourner pour correction</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Réglages (Direction)
const initialesNom = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
function Reglages({ config, participants, attendus, onToast }) {
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const [c, setC] = useState(config);
  useEffect(() => setC(config), [config]);
  const [enCours, setEnCours] = useState(false);

  const enregistrerConfig = async () => {
    setEnCours(true);
    try { await commandePointage("enregistrerConfigPointage", c); onToast("Réglages du pointage enregistrés"); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  const basculer = (liste, x) => (liste.includes(x) ? liste.filter((y) => y !== x) : [...liste, x]);

  return (
    <div className="space-y-4">
      {/* Habillage du 09/11/2026 : état en bandeau, réglages en cartes (mêmes champs, même enregistrement) */}
      <Bandeau>
        <div className="flex items-center gap-3">
          <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${config.actif ? "bg-emerald-400 text-emerald-950" : "bg-white/15"}`}><Power className="w-5 h-5" /></span>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white/75">État enregistré</div>
            <div className="text-xl font-black leading-tight">{config.actif ? "Pointage en service" : "Pointage arrêté"}</div>
            {config.actif && config.enServiceDepuis && <div className="text-xs text-white/80">depuis le {config.enServiceDepuis.split("-").reverse().join("/")}</div>}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Attendus" valeur={attendus} sous={config.sitesPilotes.length ? config.sitesPilotes.join(", ") : "tous sites"} />
          <ChiffreBandeau libelle="Responsables" valeur={config.superviseurs.length} alerte={!config.superviseurs.length} />
          <ChiffreBandeau libelle="Suivi RH" valeur={(config.rhUids || []).length} />
        </div>
        <p className="text-[11px] text-white/80">La validation des pointages se fait dans l’onglet <b className="text-white">Équipe du jour</b>.</p>
      </Bandeau>

      <Carte titre="Mise en service">
        <label className={`flex items-center gap-3 rounded-2xl border-2 p-3 cursor-pointer transition-colors ${c.actif ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
          <input type="checkbox" checked={c.actif} onChange={(e) => setC({ ...c, actif: e.target.checked })} className="sr-only peer" />
          <span aria-hidden className={`relative w-12 h-7 rounded-full shrink-0 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ls-blue-400 ${c.actif ? "bg-emerald-500" : "bg-slate-300"}`}>
            <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${c.actif ? "left-6" : "left-1"}`} />
          </span>
          <span className={`text-sm font-bold ${c.actif ? "text-emerald-800" : "text-slate-700"}`}>
            {c.actif ? "Pointage en service : rappels envoyés aux personnes attendues" : "Pointage arrêté : aucun rappel, aucun accès pour le personnel"}
          </span>
        </label>
        <p className="text-sm rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2 text-ls-blue-900">
          <b>Sites en service : tous.</b> Sont attendues les personnes inscrites au planning par la RH, quel que soit leur site.
        </p>
      </Carte>

      <Carte titre="Horaires et rappels">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[["matin", Sun, "Matin", "bg-amber-50 border-amber-200", "text-amber-600", "heure", "fin", "Pointage", "Fin des rappels"], ["soir", Moon, "Soir", "bg-indigo-50 border-indigo-200", "text-indigo-600", "heureSoir", "finSoir", "Pointage", "Fin des rappels"]].map(([k, I, titre, fond, teinte, h, f, lh, lf]) => (
            <div key={k} className={`rounded-2xl border p-3 space-y-2 ${fond}`}>
              <div className="flex items-center gap-2 text-sm font-black text-slate-800"><I className={`w-5 h-5 ${teinte}`} />{titre}</div>
              <div className="grid grid-cols-2 gap-2">
                <Champ label={lh}><input type="time" value={c[h]} onChange={(e) => setC({ ...c, [h]: e.target.value })} className={classeChamp} aria-label={k === "matin" ? "Pointage du matin" : "Pointage du soir"} /></Champ>
                <Champ label={lf}><input type="time" value={c[f]} onChange={(e) => setC({ ...c, [f]: e.target.value })} className={classeChamp} aria-label={k === "matin" ? "Fin des rappels du matin" : "Fin des rappels du soir"} /></Champ>
              </div>
              <div className="flex flex-wrap gap-1">
                {cadenceRappels(c, k === "soir" ? "soir" : undefined).map((m) => <span key={m} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700"><Bell className="w-3 h-3" />{heureDe(m)}</span>)}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">Alerte aux responsables après le 2e rappel ; à la fin, « non renseignée » (jamais une absence).</p>
      </Carte>

      <Carte titre="Responsables de tous les sites">
        <p className="text-xs text-slate-500 -mt-1">Ils confirment les pointages, pointent pour ceux sans téléphone et reçoivent les alertes.</p>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <Select value="" onChange={(e) => { const u = utilisateurs.find((x) => x.uid === e.target.value); if (u) setC({ ...c, superviseurs: [...c.superviseurs, { uid: u.uid, nom: u.nom }] }); }} className={classeChamp}>
              <option value="">Ajouter un responsable…</option>
              {utilisateurs.filter((u) => u.actif !== false && !c.superviseurs.some((s) => s.uid === u.uid)).map((u) => <option key={u.uid} value={u.uid}>{u.nom}{u.poste ? ` — ${u.poste}` : ""}</option>)}
            </Select>
          </div>
          <button type="button" onClick={() => setC({ ...c, superviseurs: [...c.superviseurs, ...utilisateurs
            .filter((u) => u.actif !== false && /SUPERVISEUR/i.test(u.poste || "") && !c.superviseurs.some((s) => s.uid === u.uid))
            .map((u) => ({ uid: u.uid, nom: u.nom }))] })}
            className="shrink-0 px-3 rounded-xl bg-ls-blue-50 hover:bg-ls-blue-100 text-ls-blue-700 text-xs font-bold flex items-center gap-1"><UserPlus className="w-4 h-4" /><span className="hidden sm:inline">Tous les</span> superviseurs</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {c.superviseurs.map((s) => (
            <span key={s.uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-ls-orange-50 border border-ls-orange-200 text-ls-orange-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-ls-orange-500 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(s.nom)}</span>
              {s.nom}<button onClick={() => setC({ ...c, superviseurs: c.superviseurs.filter((x) => x.uid !== s.uid) })} className="w-5 h-5 rounded-full hover:bg-ls-orange-200 flex items-center justify-center" aria-label={`Retirer ${s.nom}`}><X className="w-3 h-3" /></button>
            </span>
          ))}
          {!c.superviseurs.length && <span className="w-full rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />Aucun responsable : personne ne pourra confirmer ni pointer pour les autres.</span>}
        </div>
      </Carte>

      <Carte titre="RH : situations non renseignées">
        <p className="text-xs text-slate-500 -mt-1">Ces personnes reçoivent le point des situations non renseignées en fin de journée.</p>
        <Select value="" onChange={(e) => e.target.value && setC({ ...c, rhUids: basculer(c.rhUids, e.target.value) })} className={classeChamp}>
          <option value="">Ajouter une personne…</option>
          {utilisateurs.filter((u) => u.actif !== false && !c.rhUids.includes(u.uid)).map((u) => <option key={u.uid} value={u.uid}>{u.nom}</option>)}
        </Select>
        <div className="flex flex-wrap gap-1.5">
          {c.rhUids.map((uid) => { const nom = utilisateurs.find((u) => u.uid === uid)?.nom || uid; return (
            <span key={uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-ls-blue-600 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(nom)}</span>
              {nom}<button onClick={() => setC({ ...c, rhUids: basculer(c.rhUids, uid) })} className="w-5 h-5 rounded-full hover:bg-ls-blue-200 flex items-center justify-center" aria-label={`Retirer ${nom}`}><X className="w-3 h-3" /></button>
            </span>
          ); })}
        </div>
      </Carte>

      <div className="sticky bottom-20 z-20">
        <button onClick={enregistrerConfig} disabled={enCours} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm shadow-lg flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {enCours ? "Enregistrement…" : "Enregistrer les réglages"}
        </button>
      </div>

      <Carte titre="Personnes attendues au pointage (tous sites)">
        <p className="text-xs text-slate-500">Les chauffeurs ne sont pas fixes sur un site : chacun indique chaque matin le site où il se trouve.</p>
        <EditeurEquipe participants={participants} utilisateurs={utilisateurs} personnel={personnel?.personnel || []} onToast={onToast} />
      </Carte>
    </div>
  );
}

/** Liste unique des personnes attendues (personnel ; le compte est rattaché par le nom). Responsables : Réglages. */
function EditeurEquipe({ participants, utilisateurs, personnel, onToast }) {
  const [membres, setMembres] = useState(participants || []);
  useEffect(() => setMembres(participants || []), [participants]);
  const [enCours, setEnCours] = useState(false);
  const [recherche, setRecherche] = useState("");
  const trouves = recherche.trim() ? membres.filter((m) => nomCorrespond(m.nom, recherche)) : membres;
  const compteDe = (nom) => utilisateurs.find((u) => u.actif !== false && u.nom === nom)?.uid || null;
  const candidats = useMemo(() => {
    const vus = new Set(membres.map((m) => m.nom));
    return personnel.filter((p) => !vus.has(p.nom)).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, membres]);
  const ajouter = (p) => setMembres((l) => [...l, { nom: p.nom, uid: compteDe(p.nom), fonction: p.poste || "" }]);
  // Ajout en bloc par catégorie de la paie (ex. tous les conducteurs)
  const categories = [...new Set(personnel.map((p) => p.categorie).filter(Boolean))].sort();
  const ajouterCategorie = (cat) => setMembres((l) => {
    const vus = new Set(l.map((m) => m.nom));
    return [...l, ...personnel.filter((p) => p.categorie === cat && !vus.has(p.nom)).map((p) => ({ nom: p.nom, uid: compteDe(p.nom), fonction: p.poste || "" }))];
  });
  const enregistrer = async () => {
    setEnCours(true);
    try {
      const e = nettoyerEquipe({ membres });
      await commandePointage("enregistrerEquipePointage", e);
      onToast(`Liste enregistrée : ${e.membres.length} personne(s) attendue(s) au pointage`);
    } catch (err) { onToast("❌ " + messageErreur(err), "err"); } finally { setEnCours(false); }
  };
  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-bold text-slate-600 mb-1">Personnes attendues au pointage ({membres.length})</div>
        {membres.length > 0 && (
          <div className="relative mb-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher dans la liste par nom"
              aria-label="Rechercher une personne attendue" className={`${classeChamp} pl-9 pr-9`} />
            {recherche && <button onClick={() => setRecherche("")} aria-label="Effacer la recherche" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-4 h-4" /></button>}
          </div>
        )}
        {recherche.trim() && <p className="text-xs text-slate-600 mb-1">{trouves.length ? `${trouves.length} personne(s) trouvée(s) sur ${membres.length}` : `Personne de la liste ne correspond à « ${recherche.trim()} ».`}</p>}
        <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto border border-slate-200 rounded-2xl bg-white">
          {trouves.map((m) => (
            <li key={m.nom} className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50">
              <span className="w-8 h-8 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[11px] font-black flex items-center justify-center shrink-0">{initialesNom(m.nom)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-slate-900">{m.nom}</span>
                <span className="block truncate text-xs text-slate-500">{m.fonction || "—"}</span>
              </span>
              <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold whitespace-nowrap ${m.uid ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{m.uid ? "compte" : "sans compte"}</span>
              <button onClick={() => setMembres((l) => l.filter((x) => x.nom !== m.nom))} className="w-7 h-7 rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center shrink-0" aria-label={`Retirer ${m.nom}`}><X className="w-4 h-4" /></button>
            </li>
          ))}
          {!membres.length && <li className="px-2 py-2 text-xs text-slate-500">Personne pour l’instant.</li>}
        </ul>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {categories.map((cat) => (
            <button key={cat} type="button" onClick={() => ajouterCategorie(cat)} className="px-2.5 py-1 rounded-full bg-ls-blue-50 hover:bg-ls-blue-100 border border-ls-blue-100 text-ls-blue-700 text-[11px] font-bold">
              + {cat.toLowerCase()} ({personnel.filter((p) => p.categorie === cat).length})
            </button>
          ))}
        </div>
        <div className="mt-2">
          <Select value="" onChange={(e) => { const p = candidats.find((x) => x.nom === e.target.value); if (p) ajouter(p); }} className={classeChamp} recherche aria-label="Ajouter une personne">
            <option value="">Ajouter une personne…</option>
            {candidats.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{[p.poste, p.site].filter(Boolean).length ? ` — ${[p.poste, p.site].filter(Boolean).join(" · ")}` : ""}</option>)}
          </Select>
        </div>
      </div>
      <button onClick={enregistrer} disabled={enCours} className="w-full py-3 bg-gradient-to-r from-emerald-600 to-emerald-500 rounded-2xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
        {enCours ? "Enregistrement…" : "Enregistrer la liste"}
      </button>
    </div>
  );
}

