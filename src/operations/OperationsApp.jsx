// =============================================================
// Module OPÉRATIONS — lots O1 à O4 (cahier des charges V5.0 du 16/10/2026) : accueil par site, pré-enregistrement des
// chauffeurs avant départ, départ / transit, arrivées à confirmer, affectations exclusives (personnel, véhicules,
// Hors site), sorties, rôles nominatifs. Logique : functions/shared/operations ; écritures : functions/operations.js.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import { FACTURATIONS, NATURES_VEHICULE, libelleVehicule, immatSousTraitant } from "../../functions/shared/operations/index.js";
import { EmettreSignalementRH, peutSignalerRH } from "../rh/SignalementsRH";
import { sitePrefere } from "../sitePrefere";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { IllustrationOperations } from "../IllustrationsModules";
import {
  User, Loader2, LayoutDashboard, Send, Users, Settings, AlertTriangle, Truck, LogOut, ArrowRightLeft, Check, X, Plus, FileCheck2, Bell, BarChart3,
  Home, MapPin, Route, Wrench, Boxes, Wallet, Ellipsis, CalendarDays, ChevronLeft, ShieldCheck, FileText, Fuel, LineChart, MapPinned, Flag, Inbox } from "lucide-react";
import Logo from "../Logo";
import { suivreUtilisateurs, suivreSitesAjoutes } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { Carte as CarteBase, Fenetre, classeChamp } from "../caisse/ui";
import { Champ, GrilleOnglets, Bloc, initiales } from "../hse/habillageHse";
import { EnTetePage, EnTeteModule, BarreBas, PASTILLE_CLAIRE, Chargement, BoutonRetour } from "../habillage";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { suivrePresentsDuJour } from "../pointage/pointage-service";
import { SITUATIONS } from "../../functions/shared/pointage/index.js";
import { ENGINS } from "../data/parc";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  HORS_SITE, contextesOps, personnesOps, estChauffeur, cleVehiculeOps, ETATS_PRE,
  peutEcrireSur, peutPreenregistrer, ecritPartout, peutParametrerOps, contextesEcriture, accesOps, joursDeSejour, niveauSejour,
} from "../../functions/shared/operations/index.js";
import { suivreConfigOps, suivreAffectations, suivrePreenregistrements, suivreTentatives, suivreJournalOps, suivreConvois, suivreEtatsCamions, suivreEquipesOps, suivreRapports, suivreAttestations, suivreAlertesOps, suivreTickets,
  suivreParcMaintenance, suivreEvenementsMaintenance, suivreAnomaliesMateriel, suivreDemandesAchat, suivreSynthesePointage } from "./operations-service";
import { Rapports, Alertes, nonLues } from "./ControleOps";
import { maintenantLocal, versIso, fmt, lancer, Bouton, FenetreMotif, ChoixContexte, CarteOps as Carte } from "./ui-ops";
import { Convois, Camions, Equipes, FenetreAnomalie } from "./ExploitationOps";
import { TableauBord } from "./TableauBordOps";
import { AccueilOps, SuiviCamions, BLDocuments, MaintenanceOps, HseOps, StockOps, DepensesCaisse, ProductionOps } from "./AccueilOps";
import { TableauDispo } from "../maintenance/ParcMaintenance";
import { FenetrePanne } from "../maintenance/DeclarerPanne";
import { PERIODES_ACCUEIL, bornesAccueil } from "../../functions/shared/operations/accueil.js";

export { accesOps };

// En-tête des vues ouvertes depuis la barre du bas (l'accueil garde son habillage ; les autres vues ont le leur)
const ENTETES_OPS = {
  plus: [Ellipsis, "Plus", "Toutes les autres vues du module"],
  personnel: [Users, "Affectation", "Départs, arrivées et affectations du personnel et des camions"],
  exploitation: [Route, "Exploitation", "Convois, camion journalier, états des camions et équipes"],
  rapports: [BarChart3, "Rapports journaliers", "Rapports des sites et attestations de lecture"],
  alertes: [Bell, "Alertes", "Alertes d'exploitation et incidents des conducteurs"],
  reglages: [Settings, "Paramètres", "Rôles, sites à convoi, unités et tarifs"],
};
const TUILES_PLUS = {
  alertes: "rose", tableau: "bleu", production: "vert", suivi: "ciel", bl: "indigo", hse: "sarcelle", equipes: "violet", camions: "orange", carburant: "ambre", rh: "rose", reglages: "ardoise",
};

const COULEUR_SEJOUR = { ok: "bg-slate-100 text-slate-700", orange: "bg-orange-100 text-orange-800", rouge: "bg-red-600 text-white", a_documenter: "bg-amber-100 text-amber-900" };

export default function OperationsApp({ session, onMenu, onToast }) {
  const [cfg, setCfg] = useState(null);
  const [affectations, setAffectations] = useState([]);
  const [pres, setPres] = useState([]);
  const [tentatives, setTentatives] = useState([]);
  const [journal, setJournal] = useState([]);
  const [personnel, setPersonnel] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [convois, setConvois] = useState([]);
  const [etats, setEtats] = useState([]);
  const [equipes, setEquipes] = useState([]);
  const [rapports, setRapports] = useState([]);
  const [attestations, setAttestations] = useState([]);
  const [alertes, setAlertes] = useState([]);
  const [tickets, setTickets] = useState([]);
  useEffect(() => suivreRapports(setRapports), []);
  useEffect(() => suivreAttestations(setAttestations), []);
  useEffect(() => suivreAlertesOps(setAlertes), []);
  useEffect(() => suivreTickets(setTickets), []);
  useEffect(() => suivreConvois(setConvois), []);
  useEffect(() => suivreEtatsCamions(setEtats), []);
  useEffect(() => suivreEquipesOps(setEquipes), []);
  useEffect(() => suivreConfigOps(setCfg), []);
  useEffect(() => suivreAffectations(setAffectations), []);
  useEffect(() => suivrePreenregistrements(setPres), []);
  useEffect(() => suivreTentatives(setTentatives), []);
  useEffect(() => suivreJournalOps(setJournal), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  // Accueil « tableau de bord » : état technique (Maintenance), pannes, anomalies, demandes d'achat, synthèse du Pointage
  const [parc, setParc] = useState([]);
  const [pannes, setPannes] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [demandesAchat, setDemandesAchat] = useState([]);
  const [pointage, setPointage] = useState(null);
  const [sitePresents, setSitePresents] = useState(null);
  useEffect(() => suivreParcMaintenance(setParc), []);
  useEffect(() => suivreEvenementsMaintenance(setPannes), []);
  useEffect(() => suivreAnomaliesMateriel(setAnomalies), []);
  useEffect(() => suivreDemandesAchat(setDemandesAchat), []);
  useEffect(() => suivreSynthesePointage(bornesAccueil("jour").au, setPointage), []);
  const [filtre, setFiltre] = useState(() => ({ site: sitePrefere(), periode: "jour", date: "" }));
  const [panne, setPanne] = useState(false);
  const [anomalie, setAnomalie] = useState(false);
  const u = session;
  const contextes = useMemo(() => contextesOps(tousLesSites(sitesAjoutes)), [sitesAjoutes]);
  const personnes = useMemo(() => personnesOps(personnel?.personnel || [], utilisateurs), [personnel, utilisateurs]);
  const actives = affectations.filter((a) => a.statut === "actif");
  const [vue, setVue] = useVuePersistante("ops", "accueil");
  const [sousVue, setSousVue] = useVuePersistante("ops-personnel", "departs");
  const [sousExpl, setSousExpl] = useVuePersistante("ops-exploitation", "convois");
  if (!cfg) return <Chargement />;
  const ecriture = contextesEcriture(u, cfg, contextes);
  // Navigation (maquette du 17/10/2026) : Accueil, Sites, Convois, Chauffeurs, Maintenance, Stock, Dépenses, Rapports, Plus ;
  // les tuiles de l'accueil ouvrent les autres vues
  const aLire = nonLues(alertes, u);
  const ctx = { u, cfg, contextes, personnes, actives, pres, tentatives, journal, utilisateurs, ecriture, convois, etats, equipes, rapports, attestations, alertes, tickets, onToast };
  const donnees = { parc, pannes, anomalies, demandesAchat, pointage };
  const aller = (v) => {
    if (v === "convois") { setVue("exploitation"); setSousExpl("convois"); }
    else if (v === "journalier") { setVue("exploitation"); setSousExpl("journalier"); }
    else if (v === "camions" || v === "equipes") { setVue("exploitation"); setSousExpl(v); }
    else if (v === "chauffeurs") { setVue("personnel"); setSousVue("departs"); }
    else if (v === "sites") { setVue("personnel"); setSousVue("affectations"); }
    else setVue(v);
    window.scrollTo(0, 0);
  };
  const navActive = { exploitation: ["convois", "journalier"].includes(sousExpl) ? "convois" : "plus", personnel: sousVue === "affectations" ? "sites" : "chauffeurs" }[vue] || vue;
  const NAV = [["accueil", Home, "Accueil"], ["sites", MapPin, "Sites"], ["convois", Route, "Convois"], ["chauffeurs", Users, "Affectation"], ["maintenance", Wrench, "Maintenance"],
    ["stock", Boxes, "Stock"], ["depenses", Wallet, "Dépenses"], ["rapports", BarChart3, "Rapports"], ["plus", Ellipsis, "Plus"]];
  const retour = () => aller("accueil");
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <EnTeteModule module="OPÉRATIONS" session={session} onMenu={onMenu} largeur="max-w-6xl" titreCompte={`Mon compte — ${session.nom}`}>
        <button onClick={() => aller("alertes")} title="Alertes" className={PASTILLE_CLAIRE}>
          <Bell className="w-4 h-4" />
          {aLire > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{aLire}</span>}
        </button>
      </EnTeteModule>
      <main className={`${vue === "accueil" || vue === "tableau" ? "max-w-6xl" : "max-w-3xl"} mx-auto px-4 py-4 space-y-4`}>
        {vue === "accueil" && <EnTetePage Icone={Route} decor={<IllustrationOperations />} titre="Exploitation du jour" sousTitre="Camions, convois, chauffeurs et production sur les sites" />}
        {/* Filtres hors de l'en-tête, comme le Pointage (demande de David du 13/11/2026) : carte bleue de la période, carte blanche du site */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="relative z-20 rounded-3xl bg-gradient-to-br from-ls-blue-900 via-ls-blue-800 to-ls-blue-600 text-white px-4 py-3 shadow-lg flex flex-wrap items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0"><CalendarDays className="w-5 h-5" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-white/75 font-semibold">Période affichée</div>
              <Select value={filtre.periode} aria-label="Période"
                onChange={(e) => setFiltre({ ...filtre, periode: e.target.value, ...(e.target.value === "date" && !filtre.date ? { date: new Date().toISOString().slice(0, 10) } : {}) })}
                className="bg-transparent text-white text-lg font-black min-w-0 [&>option]:text-slate-900">
                {Object.entries(PERIODES_ACCUEIL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </div>
            {filtre.periode === "date" && <input type="date" value={filtre.date || ""} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setFiltre({ ...filtre, date: e.target.value })}
              aria-label="Jour" className="basis-full w-full px-3 py-2.5 rounded-xl bg-white/10 border border-white/30 text-white text-base font-bold [color-scheme:dark]" />}
          </div>
          <div className="relative self-center">
            <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ls-blue-700 fill-ls-blue-100 pointer-events-none z-10" />
            <Select value={filtre.site} onChange={(e) => setFiltre({ ...filtre, site: e.target.value })} aria-label="Site"
              className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-12 pr-3 font-bold text-slate-800 shadow-sm">
              <option value="">Tous les sites</option>{contextes.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>
        </div>
        {!ecriture.length && !peutPreenregistrer(u, cfg) && (
          <div className="rounded-xl border-2 border-slate-200 bg-white p-3 text-sm text-slate-600">Consultation seulement : la saisie est réservée aux rôles Opérations attribués par la Direction.</div>
        )}
        {ENTETES_OPS[vue] && (
          <div className="space-y-2">
            <BoutonRetour onClick={retour}>Accueil</BoutonRetour>
            <EnTetePage Icone={ENTETES_OPS[vue][0]} titre={ENTETES_OPS[vue][1]} sousTitre={ENTETES_OPS[vue][2]} />
          </div>
        )}
        {vue === "accueil" && <AccueilOps ctx={ctx} filtre={filtre} donnees={donnees} onVue={aller} onPanne={() => setPanne(true)} />}
        {vue === "accueil" && <Accueil {...ctx} />}
        {vue === "tableau" && (<>
          {/* 01 — même tableau de bord que la Maintenance : disponibilité du parc par site (état technique unique) */}
          <div className="-mx-4"><TableauDispo session={u} cfgOps={cfg} sites={contextes.filter((c) => c !== HORS_SITE)} entries={pannes} onBack={retour} onToast={onToast} /></div>
          <Carte titre="Personnel du jour par site (Pointage)" Icone={Users} teinte="rose">
            {Object.entries(pointage?.parSite || {}).filter(([s]) => !filtre.site || s === filtre.site).sort().map(([s, n]) => (
              <button key={s} onClick={() => setSitePresents(s)} className="flex flex-wrap w-full items-center justify-between gap-x-2 gap-y-1 rounded-xl border border-slate-200 bg-white hover:border-ls-blue-200 px-3 py-2 text-sm text-left"><b>{s} <span className="text-[10.5px] font-bold text-slate-500">· voir les noms ›</span></b>
                <span className="text-xs text-slate-600">{n.declares} déclaré(s) · {n.travail} au travail · {n.repos} repos · <b className={n.malades ? "text-red-600" : ""}>{n.malades} malade(s)</b> · {n.conges} congé(s)</span></button>
            ))}
            {!Object.keys(pointage?.parSite || {}).length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center"><Users className="w-8 h-8 text-slate-300 mx-auto mb-1" /><p className="text-sm text-slate-500">Aucune journée pointée aujourd'hui.</p></div>}
          </Carte>
          <TableauBord {...ctx} />
          {sitePresents && <PresentsDuSite site={sitePresents} uid={u.uid} onClose={() => setSitePresents(null)} />}
        </>)}
        {vue === "suivi" && <SuiviCamions ctx={ctx} filtre={filtre} donnees={donnees} onRetour={retour} />}
        {vue === "bl" && <BLDocuments ctx={ctx} filtre={filtre} onRetour={retour} />}
        {vue === "maintenance" && <MaintenanceOps ctx={ctx} filtre={filtre} donnees={donnees} onRetour={retour} onPanne={() => setPanne(true)} onAnomalie={() => setAnomalie(true)} />}
        {vue === "hse" && <HseOps ctx={ctx} filtre={filtre} donnees={donnees} onRetour={retour} onEquipes={() => aller("equipes")} />}
        {vue === "stock" && <StockOps filtre={filtre} onRetour={retour} />}
        {vue === "depenses" && <DepensesCaisse sorte="depenses" filtre={filtre} onRetour={retour} />}
        {vue === "carburant" && <DepensesCaisse sorte="carburant" filtre={filtre} onRetour={retour} />}
        {vue === "rh" && (peutSignalerRH(u, cfg)
          ? <EmettreSignalementRH u={u} contextes={contextes} personnes={personnes} siteDefaut={filtre.site} onToast={onToast} onRetour={retour} />
          : <Carte titre="Signaler au service RH"><p className="text-sm text-slate-600">Réservé aux responsables des Opérations, superviseurs, dispatcheurs, à la Maintenance et à la Direction.</p></Carte>)}
        {vue === "production" && <ProductionOps ctx={ctx} filtre={filtre} donnees={donnees} onRetour={retour} onExports={() => aller("tableau")} />}
        {vue === "plus" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[["alertes", Bell, "Alertes"], ["tableau", LayoutDashboard, "Tableau de bord"], ["production", LineChart, "Production & rentabilité"], ["suivi", MapPinned, "Suivi des camions"],
              ["bl", FileText, "BL & documents"], ["hse", ShieldCheck, "HSE & incidents"], ["equipes", Users, "Équipes du jour"], ["camions", Truck, "États des camions"],
              ["carburant", Fuel, "Carburant"], ...(peutSignalerRH(u, cfg) ? [["rh", Flag, "Signaler aux RH (maladie, explication…)"]] : []), ...(peutParametrerOps(u) ? [["reglages", Settings, "Paramètres"]] : [])].map(([v, I, l]) => (
              <button key={v} onClick={() => aller(v)} className="relative rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 transition-shadow p-3 min-h-[104px] flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98]">
                <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${TEINTE[TUILES_PLUS[v] || "bleu"]}`}><I className="w-5 h-5" /></span>
                <span className="text-xs font-bold leading-tight text-slate-800">{l}</span>
                {v === "alertes" && aLire > 0 && <span className="absolute top-2 right-2 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{aLire}</span>}
              </button>
            ))}
          </div>
        )}
        {panne && <FenetrePanne vehicule="" site={filtre.site} onToast={onToast} onClose={() => setPanne(false)} />}
        {anomalie && <FenetreAnomalie contexte={filtre.site || ""} onToast={onToast} onClose={() => setAnomalie(false)} />}
        {vue === "personnel" && (
          <GrilleOnglets colonnes={3} actif={sousVue} onChange={setSousVue} onglets={[
            { id: "departs", libelle: "Départs", Icone: Send, teinte: "orange", badge: pres.filter((p) => p.etat === "prevu").length },
            { id: "arrivees", libelle: "Arrivées", Icone: Flag, teinte: "vert" },
            { id: "affectations", libelle: "Affectations", Icone: ArrowRightLeft, teinte: "bleu" },
          ]} />
        )}
        {vue === "personnel" && sousVue === "departs" && <Departs {...ctx} />}
        {vue === "personnel" && sousVue === "arrivees" && <Arrivees {...ctx} />}
        {vue === "personnel" && sousVue === "affectations" && <Affectations {...ctx} />}
        {vue === "exploitation" && (
          <GrilleOnglets colonnes={4} actif={sousExpl} onChange={setSousExpl} onglets={[
            { id: "convois", libelle: "Convois", Icone: Route, teinte: "bleu" },
            { id: "journalier", libelle: "Camion journalier", Icone: CalendarDays, teinte: "violet" },
            { id: "camions", libelle: "Camions", Icone: Truck, teinte: "orange" },
            { id: "equipes", libelle: "Équipes", Icone: Users, teinte: "sarcelle" },
          ]} />
        )}
        {vue === "exploitation" && sousExpl === "convois" && <Convois {...ctx} />}
        {vue === "exploitation" && sousExpl === "journalier" && <Convois {...ctx} mode="journee" />}
        {vue === "exploitation" && sousExpl === "camions" && <Camions {...ctx} />}
        {vue === "exploitation" && sousExpl === "equipes" && <Equipes {...ctx} />}
        {vue === "rapports" && <Rapports {...ctx} />}
        {vue === "alertes" && <Alertes {...ctx} />}
        {vue === "reglages" && (peutParametrerOps(u) ? <Reglages {...ctx} /> : <Carte titre="Paramètres"><p className="text-sm text-slate-600">Les paramètres (rôles, superviseurs, tarifs) sont réglés par la Direction.</p></Carte>)}
      </main>
      <BarreBas large items={NAV.map(([v, I, l]) => ({ id: v, Icone: I, libelle: l, actif: navActive === v, onClick: () => aller(v) }))} />
    </div>
  );
}

// ---------------------------------------------------------------- Accueil : alertes d'exploitation sous le tableau de bord
function Accueil({ actives, tentatives, convois }) {
  const enRoute = convois.filter((c) => c.statut === "en_route");
  const aCompleter = convois.filter((c) => c.statut === "prevu" && c.aCompleter?.length);
  const longs = actives.filter((a) => a.type === "personne" && !a.transit && a.contexte !== HORS_SITE)
    .map((a) => ({ a, j: joursDeSejour(a.depuis) })).filter((x) => niveauSejour(x.j) !== "ok").sort((x, y) => y.j - x.j);
  const recentes = tentatives.filter((t) => Date.now() - t.at < 7 * 86400000);
  return (
    <div className="space-y-4">
      {recentes.map((t) => (
        <div key={t.id} className="rounded-xl bg-red-600 text-white p-3 text-sm">
          <div className="font-black flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Affectation refusée — {t.nom}</div>
          <div>Déjà à {t.origine} ; tentative sur {t.demande} par {t.par?.nom} · {fmt(t.at)}</div>
        </div>
      ))}
      {aCompleter.map((c) => (
        <div key={c.id} className="rounded-xl bg-amber-100 border-2 border-amber-300 text-amber-900 p-3 text-sm">
          <b>À compléter — {c.id}</b> : équipe {c.aCompleter.map((x) => (x === "hse" ? "HSE" : "Maintenance")).join(" et ")} non déclarée au départ ({c.contexte}).
        </div>
      ))}
      {enRoute.length > 0 && (
        <CarteBase sobre titre={`Convois en route (${enRoute.length})`}>
          {enRoute.map((c) => <div key={c.id} className="text-sm py-1 border-b border-slate-100 last:border-0"><b>{c.id}</b> · {c.contexte} → {c.destination} · parti {fmt(c.departAt)} · {c.vehicules.length} véhicule(s)</div>)}
        </CarteBase>
      )}
      {longs.length > 0 && (
        <CarteBase sobre titre="Séjours longs (21 jours et plus)">
          {longs.map(({ a, j }) => <LigneRessource key={a.cle} a={a} jours={j} />)}
        </CarteBase>
      )}
    </div>
  );
}
function LigneRessource({ a, jours, actions, carte = false }) {
  const niveau = a.type === "personne" && a.contexte !== HORS_SITE && !a.transit ? niveauSejour(jours) : null;
  return (
    <div className={carte ? "flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2" : "flex items-center gap-2 py-2 border-b border-slate-100 last:border-0"}>
      {carte && (a.type === "vehicule"
        ? <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${a.sousTraitant ? "bg-amber-100 text-amber-700" : "bg-ls-blue-100 text-ls-blue-700"}`}><Truck className="w-4 h-4" /></span>
        : <span className="w-9 h-9 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center text-xs font-black shrink-0">{initiales(a.nom)}</span>)}
      <div className="flex-1 min-w-0">
        <div className="text-sm font-bold text-slate-900 truncate">{a.type === "vehicule" && !carte ? <Truck className="w-3.5 h-3.5 inline -mt-0.5 mr-1" /> : null}{a.type === "vehicule" ? libelleVehicule(a) : a.nom}
          {a.type === "vehicule" && a.nature === "engin" && <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold align-middle">ENGIN</span>}</div>
        <div className="text-xs text-slate-500 truncate">{a.poste ? `${a.poste} · ` : ""}{a.modele ? `${a.modele} · ` : ""}{a.contexte}{a.lieu ? ` · ${a.lieu}` : ""}{a.mission && !a.transit ? ` · ${a.mission}` : ""} · depuis {fmt(a.depuis)}</div>
      </div>
      {niveau && <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${COULEUR_SEJOUR[niveau]}`}>{jours} j</span>}
      {actions}
    </div>
  );
}

// ---------------------------------------------------------------- Départs (pré-enregistrement)
function Departs({ u, cfg, contextes, personnes, pres, actives, onToast }) {
  const [form, setForm] = useState(false);
  const [action, setAction] = useState(null); // { sorte, p }
  const peut = peutPreenregistrer(u, cfg);
  return (
    <div className="space-y-4">
      {peut && !form && <button onClick={() => setForm(true)} className="w-full py-3.5 rounded-2xl bg-gradient-to-br from-ls-orange-600 to-ls-orange-400 text-white font-black flex items-center justify-center gap-2 shadow-md"><Plus className="w-5 h-5" /> Pré-enregistrer un chauffeur</button>}
      {form && <FormPre contextes={contextes} personnes={personnes} actives={actives} onToast={onToast} onFin={() => setForm(false)} />}
      <Carte titre={`Chauffeurs prévus et en transit (${pres.length})`} Icone={Send} teinte="orange">
        {pres.length ? pres.sort((a, b) => String(a.departPrevu).localeCompare(String(b.departPrevu))).map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
            <div className="flex items-center gap-2.5">
              <span className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${p.etat === "parti" ? "bg-amber-100 text-amber-800" : "bg-ls-blue-100 text-ls-blue-700"}`}>{initiales(p.nom)}</span>
              <b className="flex-1 min-w-0 text-sm text-slate-900 break-words">{p.nom}</b>
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${p.etat === "parti" ? "bg-amber-100 text-amber-900" : "bg-ls-blue-50 text-ls-blue-800"}`}>{ETATS_PRE[p.etat]}</span>
            </div>
            <div className="text-xs text-slate-600">{p.origine || "?"} → <b>{p.destination}</b> · départ prévu {fmt(p.departPrevu)}{p.departAt ? ` · parti ${fmt(p.departAt)}` : ""}{p.vehicule ? ` · ${p.vehicule}` : ""}</div>
            <div className="text-[11px] text-slate-400">Pré-enregistré par {p.par?.nom} le {fmt(p.at)}</div>
            {p.etat === "prevu" && (peut || (p.origine && peutEcrireSur(u, cfg, p.origine))) && (
              <div className="flex flex-wrap gap-2 pt-1.5 border-t border-slate-100">
                <Bouton onClick={() => setAction({ sorte: "depart", p })}><Send className="w-3.5 h-3.5" />Départ réel</Bouton>
                {peut && <Bouton gris onClick={() => setAction({ sorte: "destination", p })}>Changer la destination</Bouton>}
                {peut && <Bouton gris onClick={() => setAction({ sorte: "annuler", p })}>Annuler</Bouton>}
              </div>
            )}
          </div>
        )) : <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun chauffeur prévu.</p>}
      </Carte>
      {action?.sorte === "depart" && (
        <FenetreHeure titre={`Départ réel — ${action.p.nom}`} libelle="Date et heure réelles du départ" onClose={() => setAction(null)}
          onValider={(at) => lancer(onToast, "declarerDepart", { id: action.p.id, at }, "Départ enregistré — en transit")} />
      )}
      {action?.sorte === "destination" && <FenetreDestination p={action.p} contextes={contextes} onClose={() => setAction(null)} onToast={onToast} />}
      {action?.sorte === "annuler" && (
        <FenetreMotif titre={`Annuler — ${action.p.nom}`} onClose={() => setAction(null)}
          onValider={(motif) => lancer(onToast, "annulerPreenregistrement", { id: action.p.id, motif }, "Pré-enregistrement annulé")} />
      )}
    </div>
  );
}
function FormPre({ contextes, personnes, actives, onToast, onFin }) {
  const chauffeurs = personnes.filter(estChauffeur);
  const [p, setP] = useState({ cle: "", origine: "", destination: "", departPrevu: maintenantLocal(), arriveePrevue: "", vehicule: "" });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  // Provenance proposée : l'affectation actuelle du chauffeur
  const choisir = (cle) => { const a = actives.find((x) => x.cle === cle && !x.transit); setP((x) => ({ ...x, cle, origine: a?.contexte !== HORS_SITE ? a?.contexte || x.origine : x.origine })); };
  const envoyer = async () => {
    setEnvoi(true);
    if (await lancer(onToast, "creerPreenregistrement", { ...p, departPrevu: versIso(p.departPrevu), arriveePrevue: versIso(p.arriveePrevue) }, "Chauffeur pré-enregistré — le site d'accueil est prévenu")) onFin();
    setEnvoi(false);
  };
  const sites = contextes.filter((c) => c !== HORS_SITE);
  return (
    <Carte titre="Pré-enregistrement avant départ" Icone={Send} teinte="orange">
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Chauffeur" requis className="col-span-2">
          <Select value={p.cle} onChange={(e) => choisir(e.target.value)} className={classeChamp}>
            <option value="">Choisir le chauffeur</option>
            {chauffeurs.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}
          </Select>
        </Champ>
        <Champ label="Provenance"><Select value={p.origine} onChange={(e) => set("origine", e.target.value)} className={classeChamp}><option value="">—</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select></Champ>
        <Champ label="Destination" requis><Select value={p.destination} onChange={(e) => set("destination", e.target.value)} className={classeChamp}><option value="">Choisir</option>{sites.map((s) => <option key={s}>{s}</option>)}</Select></Champ>
        <Champ label="Départ prévu" requis><input type="datetime-local" value={p.departPrevu} onChange={(e) => set("departPrevu", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Arrivée prévue"><input type="datetime-local" value={p.arriveePrevue} onChange={(e) => set("arriveePrevue", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Camion prévu (facultatif)" className="col-span-2">
          <Select value={p.vehicule} onChange={(e) => set("vehicule", e.target.value)} className={classeChamp}><option value="">—</option>{ENGINS.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</Select>
        </Champ>
      </div>
      <p className="text-xs text-slate-600 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">Pré-enregistré ne veut pas dire arrivé : c'est le superviseur du site d'accueil qui confirme l'arrivée réelle.</p>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onFin} className="py-3 rounded-xl bg-slate-100 font-bold text-slate-700 text-sm">Annuler</button>
        <button disabled={!p.cle || !p.destination || envoi} onClick={envoyer} className="py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm shadow-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
      </div>
    </Carte>
  );
}

function FenetreHeure({ titre, libelle, onClose, onValider }) {
  const [at, setAt] = useState(maintenantLocal());
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={titre} onClose={onClose}>
      <Champ label={libelle} requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={!at || envoi} onClick={async () => { setEnvoi(true); if (await onValider(versIso(at))) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md shadow-sm flex items-center justify-center gap-2"><Check className="w-4 h-4" />{envoi ? "Envoi…" : "Confirmer"}</button>
    </Fenetre>
  );
}
function FenetreDestination({ p, contextes, onClose, onToast }) {
  const [destination, setDestination] = useState(p.destination);
  const [motif, setMotif] = useState("");
  return (
    <Fenetre titre={`Changer la destination — ${p.nom}`} onClose={onClose}>
      <Champ label="Nouvelle destination" requis><Select value={destination} onChange={(e) => setDestination(e.target.value)} className={classeChamp}>{contextes.filter((c) => c !== HORS_SITE).map((s) => <option key={s}>{s}</option>)}</Select></Champ>
      <Champ label="Motif"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <p className="text-xs text-slate-500">L'ancien et le nouveau site sont prévenus.</p>
      <button disabled={destination === p.destination} onClick={async () => { if (await lancer(onToast, "modifierPreenregistrement", { id: p.id, destination, motif }, "Destination modifiée")) onClose(); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md shadow-sm flex items-center justify-center gap-2"><Check className="w-4 h-4" />Enregistrer</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Arrivées
function Arrivees({ u, cfg, personnes, pres, ecriture, actives, onToast }) {
  const attendus = pres.filter((p) => ecriture.includes(p.destination));
  const [action, setAction] = useState(null);
  return (
    <div className="space-y-4">
      <Carte titre={`Attendus sur mes sites (${attendus.length})`} Icone={Flag} teinte="vert">
        {attendus.length ? attendus.map((p) => (
          <div key={p.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5">
            <span className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-black shrink-0">{initiales(p.nom)}</span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-slate-900">{p.nom}</div>
              <div className="text-xs text-slate-600">→ {p.destination} · {ETATS_PRE[p.etat]}{p.departAt ? ` le ${fmt(p.departAt)}` : ` · départ prévu ${fmt(p.departPrevu)}`}</div>
            </div>
            <Bouton onClick={() => setAction({ sorte: "arrivee", p })}><Check className="w-3.5 h-3.5" /> Arrivé</Bouton>
          </div>
        )) : <p className="text-sm text-slate-500">{ecriture.length ? "Aucun chauffeur attendu sur vos sites." : "Vous n'avez pas de site attribué."}</p>}
      </Carte>
      {ecriture.length > 0 && <button onClick={() => setAction({ sorte: "sans" })} className="w-full py-3 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 shadow-sm"><Plus className="w-4 h-4 text-emerald-600" />Arrivée sans pré-enregistrement…</button>}
      {action?.sorte === "arrivee" && (
        <FenetreHeure titre={`Arrivée réelle — ${action.p.nom}`} libelle={`Date et heure d'arrivée à ${action.p.destination}`} onClose={() => setAction(null)}
          onValider={(at) => lancer(onToast, "confirmerArrivee", { id: action.p.id, at }, "Arrivée confirmée — séjour démarré")} />
      )}
      {action?.sorte === "sans" && <ArriveeSans u={u} cfg={cfg} personnes={personnes} ecriture={ecriture} actives={actives} onToast={onToast} onClose={() => setAction(null)} />}
    </div>
  );
}

/**
 * Arrivée sans pré-enregistrement (formation du 19/10/2026, point 8) : tout le personnel, chauffeurs et maintenanciers
 * compris (monté plus tôt) ; l'arrivée est une présence constatée sur place par le superviseur du site d'accueil ;
 * pour un chauffeur, motif obligatoire (tracé, superviseurs des départs prévenus).
 */
function ArriveeSans({ u, cfg, personnes, ecriture, onToast, onClose }) {
  const [cle, setCle] = useState("");
  const [site, setSite] = useState(ecriture.find((c) => c !== HORS_SITE) || "");
  const [at, setAt] = useState(maintenantLocal());
  const [motif, setMotif] = useState("");
  const p = personnes.find((x) => x.cle === cle);
  const chauffeur = p && estChauffeur(p);
  const exception = chauffeur;
  const valider = () => lancer(onToast, "confirmerArrivee", { cle, site, at: versIso(at), motif }, "Arrivée enregistrée");
  return (
    <Fenetre titre="Arrivée sans pré-enregistrement" onClose={onClose}>
      <Champ label="Personne" requis><Select value={cle} onChange={(e) => setCle(e.target.value)} className={classeChamp} recherche><option value="">Choisir</option>{personnes.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}</Select></Champ>
      <Champ label="Site" requis><Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>{ecriture.filter((c) => c !== HORS_SITE).map((s) => <option key={s}>{s}</option>)}</Select></Champ>
      <Champ label="Date et heure d'arrivée" requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      <p className="text-[11px] text-slate-500">Confirmez seulement une personne que vous voyez sur le site : un pré-enregistrement ne vaut pas arrivée.</p>
      {exception && <Champ label="Motif (chauffeur non pré-enregistré)" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. monté plus tôt, présence constatée" className={classeChamp} /></Champ>}
      <button disabled={!cle || !site || (chauffeur && motif.trim().length < 4)} onClick={async () => { if (await valider()) onClose(); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md shadow-sm flex items-center justify-center gap-2"><Check className="w-4 h-4" />Confirmer l'arrivée</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Affectations (personnel, véhicules, Hors site)
function Affectations({ u, cfg, contextes, personnes, actives, ecriture, onToast }) {
  const [contexte, setContexte] = useState(ecriture[0] || contextes[0]);
  const [action, setAction] = useState(null);
  const ici = actives.filter((a) => a.contexte === contexte);
  const peut = peutEcrireSur(u, cfg, contexte);
  return (
    <div className="space-y-4">
      <Bloc Icone={MapPin} titre="Site" teinte="bleu">
        <Select value={contexte} onChange={(e) => setContexte(e.target.value)} className={classeChamp} aria-label="Site">
          {contextes.map((c) => <option key={c} value={c}>{c}{ecriture.includes(c) ? " ✎" : ""}</option>)}
        </Select>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-rose-50 border border-rose-100 px-3 py-2"><div className="text-[10.5px] font-bold text-rose-700">Personnel</div><div className="text-xl font-black text-rose-800 font-chiffres tabular-nums">{ici.filter((a) => a.type === "personne").length}</div></div>
          <div className="rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2"><div className="text-[10.5px] font-bold text-ls-blue-700">Camions et engins</div><div className="text-xl font-black text-ls-blue-800 font-chiffres tabular-nums">{ici.filter((a) => a.type === "vehicule").length}</div></div>
        </div>
      </Bloc>
      {peut && (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setAction({ sorte: "affecter", type: "personne" })} className="py-3 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-md"><Users className="w-4 h-4" /> Affecter du personnel</button>
          <button onClick={() => setAction({ sorte: "affecter", type: "vehicule" })} className="py-3 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-md"><Truck className="w-4 h-4" /> Camion LS / engin</button>
          <button onClick={() => setAction({ sorte: "affecter", type: "vehicule", st: true })} className="col-span-2 py-3.5 rounded-2xl bg-gradient-to-br from-ls-orange-600 to-ls-orange-400 text-white font-black text-sm flex items-center justify-center gap-1.5 shadow-md"><Plus className="w-4 h-4" /> Ajouter un camion sous-traitant (ST)</button>
        </div>
      )}
      <Carte titre={`Personnel — ${contexte} (${ici.filter((a) => a.type === "personne").length})`} Icone={Users} teinte="rose">
        {ici.filter((a) => a.type === "personne").map((a) => (
          <LigneRessource key={a.cle} carte a={a} jours={joursDeSejour(a.depuis)}
            actions={<>
              {estDirectionOps(u) && <button onClick={() => setAction({ sorte: "date", a })} title="Corriger la date d'arrivée (Direction)" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 text-xs font-bold">📅</button>}
              {peut && <button onClick={() => setAction({ sorte: "sortie", a })} aria-label="Sortie" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><LogOut className="w-4 h-4" /></button>}
            </>} />
        ))}
        {!ici.some((a) => a.type === "personne") && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Personne d'affecté.</p>}
      </Carte>
      <Carte Icone={Truck} teinte="bleu" titre={`Véhicules et engins — ${contexte} (${ici.filter((a) => a.type === "vehicule").length}${ici.some((a) => a.type === "vehicule" && a.sousTraitant) ? `, dont ${ici.filter((a) => a.type === "vehicule" && a.sousTraitant).length} sous-traitant(s)` : ""})`}>
        <p className="text-[11px] text-slate-500 mb-1">Formation du 19/10/2026 : les Opérations déclarent ici tous les camions et engins présents sur le site (sous-traitants compris) ; la Maintenance compte le parc du site à partir de cette liste.</p>
        {ici.filter((a) => a.type === "vehicule").map((a) => (
          <LigneRessource key={a.cle} carte a={a}
            actions={peut && <button onClick={() => setAction({ sorte: "sortie", a })} aria-label="Sortie" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><LogOut className="w-4 h-4" /></button>} />
        ))}
        {!ici.some((a) => a.type === "vehicule") && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun véhicule.</p>}
      </Carte>
      {action?.sorte === "affecter" && <FenetreAffecter type={action.type} st={!!action.st} contexte={contexte} u={u} cfg={cfg} personnes={personnes} actives={actives} onToast={onToast} onClose={() => setAction(null)} />}
      {action?.sorte === "sortie" && <FenetreSortie a={action.a} onToast={onToast} onClose={() => setAction(null)} />}
      {action?.sorte === "date" && <FenetreDateAffectation a={action.a} onToast={onToast} onClose={() => setAction(null)} />}
    </div>
  );
}

/** Formation du 19/10/2026 (point 2) : date rétroactive réservée à la Direction générale (et au support) */
const estDirectionOps = (u) => !!u && (u.support === true || (u.roleCaisse || u.c) === "DG");
const ilYA24h = () => { const d = new Date(Date.now() - 24 * 3600000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
function FenetreDateAffectation({ a, onToast, onClose }) {
  const [at, setAt] = useState("");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Corriger la date d'arrivée — ${a.nom}`} onClose={onClose}>
      <p className="text-xs text-slate-600">Actuellement : depuis le {fmt(a.depuis)} ({a.contexte}). La correction recalcule les jours de séjour et reste dans le journal (qui, quand, avant / après).</p>
      <Champ label="Date et heure réelles d'arrivée" requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={!at || motif.trim().length < 4 || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "corrigerDateAffectation", { cle: a.cle, at: versIso(at), motif }, "Date corrigée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md shadow-sm flex items-center justify-center gap-2"><Check className="w-4 h-4" />{envoi ? "Envoi…" : "Corriger"}</button>
    </Fenetre>
  );
}

/** Sortie du site : date et heure réelles, motif obligatoire ; clôt l'affectation et le séjour */
function FenetreSortie({ a, onToast, onClose }) {
  const [at, setAt] = useState(maintenantLocal());
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Sortie — ${a.nom}`} onClose={onClose}>
      <Champ label="Date et heure de sortie" requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Motif (repos, fin de mission, mutation…)" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={!at || motif.trim().length < 3 || envoi}
        onClick={async () => { setEnvoi(true); if (await lancer(onToast, "sortirRessource", { cle: a.cle, at: versIso(at), motif }, "Sortie enregistrée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md shadow-sm flex items-center justify-center gap-2"><Check className="w-4 h-4" />{envoi ? "Envoi…" : "Confirmer la sortie"}</button>
    </Fenetre>
  );
}

function FenetreAffecter({ type, st = false, contexte, u, cfg, personnes, actives, onToast, onClose }) {
  const [cle, setCle] = useState("");
  const [immat, setImmat] = useState("");
  const [at, setAt] = useState(maintenantLocal());
  const [lieu, setLieu] = useState("");
  const [mission, setMission] = useState("");
  const [motif, setMotif] = useState("");
  const [motifChauffeur, setMotifChauffeur] = useState("Déjà présent sur le site");
  // Formation du 19/10/2026 (point 8) : véhicule hors registre (engin oublié, sous-traitant), nature, sous-traitant
  const [horsRegistre, setHorsRegistre] = useState(st);
  const [nature, setNature] = useState("camion");
  const [sousTraitant, setSousTraitant] = useState(st);
  const [nomSousTraitant, setNomSousTraitant] = useState("");
  const [modele, setModele] = useState("");
  const choisirVehicule = (id) => {
    if (id === "__autre") { setHorsRegistre(true); setImmat(""); return; }
    setHorsRegistre(false); setImmat(id);
    const e = ENGINS.find((x) => x.id === id);
    if (e) { setNature(e.famille === "CHANTIER" ? "engin" : "camion"); setModele(e.marque || ""); }
    const deja = actives.find((a) => a.cle === cleVehiculeOps(id));
    if (deja?.sousTraitant) { setSousTraitant(true); setNomSousTraitant(deja.sousTraitant); }
  };
  const hors = contexte === HORS_SITE;
  // Demande du 18/10/2026 : les chauffeurs sont aussi proposés (affectation directe avec motif, tracée)
  const tri = (l) => [...l].sort((a, b) => a.nom.localeCompare(b.nom));
  const chauffeursListe = type === "personne" ? tri(personnes.filter(estChauffeur)) : [];
  const autresListe = type === "personne" ? tri(personnes.filter((p) => !estChauffeur(p))) : [];
  const choisiChauffeur = type === "personne" && !hors && chauffeursListe.some((p) => p.cle === cle);
  // Sous-traitant : immatriculation préfixée « ST » (ex. ST 215 LC 01)
  const immatFinale = type === "vehicule" && sousTraitant ? immatSousTraitant(immat) : immat;
  const cleRessource = type === "personne" ? cle : immat ? cleVehiculeOps(immatFinale) : "";
  const actuelle = actives.find((a) => a.cle === cleRessource);
  const ailleurs = actuelle && actuelle.contexte !== contexte;
  const transfertPossible = ailleurs && peutEcrireSur(u, cfg, actuelle.contexte);
  const envoyer = (transfert) => lancer(onToast, "affecterRessource", { type, cle, immat: immatFinale, contexte, at: versIso(at), lieu, mission, motif, transfert, motifChauffeur: choisiChauffeur ? motifChauffeur : "",
    ...(type === "vehicule" ? { nature, sousTraitant, nomSousTraitant, modele } : {}) },
    transfert ? "Transfert enregistré" : "Affectation enregistrée");
  return (
    <Fenetre titre={`${type === "personne" ? "Affecter du personnel" : st ? "Ajouter un camion sous-traitant" : "Affecter un véhicule"} — ${contexte}`} onClose={onClose}>
      {type === "personne" ? (
        <Champ label="Personne" requis>
          <Select value={cle} onChange={(e) => setCle(e.target.value)} className={classeChamp} recherche><option value="">Choisir</option>
            {chauffeursListe.length > 0 && <optgroup label="Chauffeurs et conducteurs d'engins">{chauffeursListe.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}</optgroup>}
            {autresListe.length > 0 && <optgroup label="Autre personnel">{autresListe.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}</optgroup>}
          </Select>
        </Champ>
      ) : (
        <>
          <Champ label="Camion ou engin" requis>
            <Select value={horsRegistre ? "__autre" : immat} onChange={(e) => choisirVehicule(e.target.value)} className={classeChamp} recherche>
              <option value="">Choisir</option>
              <option value="__autre">➕ Autre camion / engin (hors registre, sous-traitant…)</option>
              {ENGINS.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}
            </Select>
          </Champ>
          {horsRegistre && <Champ label="Immatriculation ou code de l'engin" requis><input value={immat} onChange={(e) => setImmat(e.target.value.toUpperCase())} placeholder={sousTraitant ? "ex. 215 LC 01" : "ex. 2345AB01, PELLE-CAT-01"} className={classeChamp} />
            {sousTraitant && immat.trim() && <span className="text-xs font-bold text-ls-orange-700">Enregistré sous : {immatFinale}</span>}</Champ>}
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Nature"><Select value={nature} onChange={(e) => setNature(e.target.value)} className={classeChamp}>{Object.entries(NATURES_VEHICULE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
            <Champ label="Marque / modèle"><input value={modele} onChange={(e) => setModele(e.target.value)} className={classeChamp} /></Champ>
          </div>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={sousTraitant} onChange={(e) => setSousTraitant(e.target.checked)} className="w-5 h-5" /> Véhicule d'un sous-traitant</label>
          {sousTraitant && <Champ label="Nom du sous-traitant (facultatif)"><input value={nomSousTraitant} onChange={(e) => setNomSousTraitant(e.target.value)} className={classeChamp} /></Champ>}
        </>
      )}
      {hors && <>
        <Champ label="Lieu réel ou itinéraire" requis><input value={lieu} onChange={(e) => setLieu(e.target.value)} placeholder="ex. Bouaké, route Abidjan → Tongon" className={classeChamp} /></Champ>
        <Champ label="Mission / activité" requis><input value={mission} onChange={(e) => setMission(e.target.value)} placeholder="ex. Dépannage, convoyage, lavage extérieur" className={classeChamp} /></Champ>
      </>}
      <Champ label="Date et heure" requis><input type="datetime-local" value={at} max={maintenantLocal()} min={estDirectionOps(u) ? undefined : ilYA24h()} onChange={(e) => setAt(e.target.value)} className={classeChamp} />
        {!estDirectionOps(u) && <span className="text-[11px] text-slate-500">Au plus 24 h en arrière ; une date plus ancienne se fait par la Direction.</span>}</Champ>
      {ailleurs && (
        <div className="rounded-lg bg-red-50 border-2 border-red-200 p-2 text-sm text-red-800">
          <b>Déjà affecté(e) à {actuelle.contexte}{actuelle.lieu ? ` (${actuelle.lieu})` : ""}</b> depuis le {fmt(actuelle.depuis)}.
          {transfertPossible ? " Vous pouvez faire le transfert (sortie et nouvelle affectation ensemble)." : " Le site d'origine doit d'abord faire la sortie, sinon l'affectation sera refusée et signalée."}
        </div>
      )}
      {choisiChauffeur && (
        <Champ label="Motif de l'affectation directe du chauffeur" requis>
          <input value={motifChauffeur} onChange={(e) => setMotifChauffeur(e.target.value)} className={classeChamp} />
          <span className="text-[11px] font-normal text-slate-500">Pour un chauffeur déjà sur place. Un déplacement vers un site passe par le pré-enregistrement (Chauffeurs → Départs), puis la confirmation d'arrivée.</span>
        </Champ>
      )}
      {transfertPossible && <Champ label="Motif du transfert" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={!cleRessource || (type === "vehicule" && immat.trim().length < 3) || (transfertPossible && motif.trim().length < 4) || (choisiChauffeur && motifChauffeur.trim().length < 4)} onClick={async () => { if (await envoyer(!!transfertPossible)) onClose(); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md flex items-center justify-center gap-2">
        {transfertPossible ? <><ArrowRightLeft className="w-4 h-4" /> Transférer</> : "Affecter"}
      </button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Réglages (Direction) : rôles nominatifs
function Reglages({ cfg, contextes, utilisateurs, onToast }) {
  const [c, setC] = useState(cfg);
  const [envoi, setEnvoi] = useState(false);
  const comptes = utilisateurs.filter((x) => x.actif !== false);
  const bascule = (role, x) => setC((v) => ({ ...v, [role]: v[role].some((y) => y.uid === x.uid) ? v[role].filter((y) => y.uid !== x.uid) : [...v[role], { uid: x.uid, nom: x.nom }] }));
  const sup = (uid) => c.superviseurs.find((s) => s.uid === uid);
  const majSup = (x, champs) => setC((v) => {
    const s = v.superviseurs.find((y) => y.uid === x.uid) || { uid: x.uid, nom: x.nom, sites: [], horsSite: false };
    const n = { ...s, ...champs };
    const reste = v.superviseurs.filter((y) => y.uid !== x.uid);
    // Sans site : le superviseur garde l'accès au module en consultation (retrait par le bouton « Retirer »)
    return { ...v, superviseurs: [...reste, n] };
  });
  // Tous les sites d'un coup (demande de David, 18/10/2026) : pour un superviseur, ou pour tous les superviseurs de la liste
  const tousSites = contextes.filter((x) => x !== HORS_SITE);
  const tousSitesPourTous = () => {
    setC((v) => ({ ...v, superviseurs: v.superviseurs.map((x) => ({ ...x, sites: [...tousSites] })) }));
    onToast(`Tous les sites cochés pour ${c.superviseurs.length} superviseur(s) : « Enregistrer les paramètres » pour valider`);
  };
  const retirerSup = (uid) => setC((v) => ({ ...v, superviseurs: v.superviseurs.filter((y) => y.uid !== uid) }));
  /**
   * « Tous les superviseurs » (demande de David, 18/10/2026) : chaque compte dont le poste contient SUPERVISEUR est ajouté ;
   * superviseur HSE → Responsable HSE, superviseur Maintenance → Responsable Maintenance, les autres → Superviseurs de
   * site sans site (accès au module en consultation ; cocher ensuite leurs sites pour la saisie). Rien n'est retiré.
   */
  const tousLesSuperviseurs = () => setC((v) => {
    const n = { ...v, superviseurs: [...v.superviseurs], hse: [...v.hse], maintenance: [...v.maintenance] };
    let ajoutes = 0;
    for (const x of comptes.filter((y) => /SUPERVIS/i.test(y.poste || ""))) {
      const role = /HSE/i.test(x.poste) ? "hse" : /MAINTENANCE/i.test(x.poste) ? "maintenance" : "superviseurs";
      if (n[role].some((y) => y.uid === x.uid)) continue;
      n[role].push(role === "superviseurs" ? { uid: x.uid, nom: x.nom, sites: [], horsSite: false } : { uid: x.uid, nom: x.nom });
      ajoutes++;
    }
    onToast(ajoutes ? `${ajoutes} compte(s) ajouté(s) : cochez leurs sites puis « Enregistrer les paramètres »` : "Tous les superviseurs sont déjà dans les listes");
    return n;
  });
  const [qui, setQui] = useState("");
  const enregistrer = async () => { setEnvoi(true); await lancer(onToast, "enregistrerConfigOps", c, "Rôles Opérations enregistrés"); setEnvoi(false); };
  const liste = (role, titre, aide) => (
    <Carte titre={`${titre} (${c[role].length})`}>
      <p className="text-xs text-slate-500">{aide}</p>
      <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
        {comptes.map((x) => {
          const on = c[role].some((y) => y.uid === x.uid);
          return (
            <button key={x.uid} type="button" onClick={() => bascule(role, x)} aria-pressed={on}
              className={`w-full text-left rounded-xl border-2 px-2.5 py-1.5 flex items-center gap-2.5 transition ${on ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
              <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${on ? "bg-emerald-600 border-emerald-600 text-white" : "border-slate-300 bg-white"}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
              <span className="flex-1 min-w-0"><span className="block text-sm font-bold text-slate-800 break-words leading-tight">{x.nom}</span>{x.poste && <span className="block text-[11px] text-slate-500">{x.poste}</span>}</span>
            </button>
          );
        })}
      </div>
    </Carte>
  );
  const choisi = comptes.find((x) => x.uid === qui);
  return (
    <div className="space-y-4">
      {liste("responsables", "Responsable des opérations", "Saisit sur tous les sites et Hors site ; seul à attester la lecture des rapports (lot O3).")}
      {liste("coordinateurs", "Coordinateur", "Saisit sur tous les sites et Hors site ; ne peut pas attester à la place du responsable.")}
      {liste("preenregistreurs", "Superviseur des départs (pré-enregistrement)", "Pré-enregistre les chauffeurs avant départ ; cela ne donne pas la saisie quotidienne des sites.")}
      {liste("maintenance", "Responsable Maintenance (tickets)", "Reçoit les alertes camion 9 jours et panne de plus de 48 h, et suit les tickets Maintenance.")}
      {liste("hse", "Responsable HSE (équipes HSE)", "Déclare les équipes HSE sur tous les sites et consulte le module ; ne saisit ni affectation ni convoi.")}
      <Carte titre={`Superviseurs de site (${c.superviseurs.length})`}>
        <button onClick={tousLesSuperviseurs} className="w-full py-2.5 rounded-xl bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-800 font-bold text-sm">Tous les superviseurs (comptes dont le poste contient « superviseur »)</button>
        {c.superviseurs.length > 0 && <button onClick={tousSitesPourTous} className="w-full py-2.5 rounded-xl bg-white border-2 border-ls-blue-300 text-ls-blue-800 font-bold text-sm">Tous les sites pour tous les superviseurs ({c.superviseurs.length})</button>}
        <p className="text-xs text-slate-500">Sans site coché : accès au module en consultation. Les sites cochés donnent la saisie sur ces sites. « Hors site » reste à cocher séparément.</p>
        {c.superviseurs.map((s) => (
          <div key={s.uid} className="text-sm rounded-xl border border-slate-200 bg-white px-2.5 py-2 flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center text-[10px] font-black shrink-0">{initiales(s.nom)}</span>
            <span className="flex-1 min-w-0"><b>{s.nom}</b> · {s.sites.join(", ") || <span className="text-amber-700">consultation (aucun site)</span>}{s.horsSite ? " · Hors site" : ""}</span>
            <button onClick={() => setQui(s.uid)} className="px-2 py-1 rounded-xl bg-ls-blue-50 text-xs font-bold text-ls-blue-700">Sites</button>
            <button onClick={() => retirerSup(s.uid)} className="px-2 py-1 rounded-xl bg-red-50 text-xs font-bold text-red-600">Retirer</button>
          </div>
        ))}
        <Champ label="Ajouter ou modifier un superviseur">
          <Select value={qui} onChange={(e) => setQui(e.target.value)} className={classeChamp}><option value="">Choisir un compte</option>{comptes.map((x) => <option key={x.uid} value={x.uid}>{x.nom}</option>)}</Select>
        </Champ>
        {choisi && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600">Sites de {choisi.nom}</span>
              <span className="flex gap-1">
                <button onClick={() => majSup(choisi, { sites: [...tousSites] })} className="px-2 py-1 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-[11px] font-bold">Tous les sites</button>
                <button onClick={() => majSup(choisi, { sites: [] })} className="px-2 py-1 rounded-xl bg-slate-200 text-slate-700 text-[11px] font-bold">Aucun</button>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 max-h-48 overflow-y-auto">
              {contextes.filter((x) => x !== HORS_SITE).map((site) => (
                <label key={site} className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={!!sup(qui)?.sites.includes(site)} onChange={(e) => majSup(choisi, { sites: e.target.checked ? [...(sup(qui)?.sites || []), site] : (sup(qui)?.sites || []).filter((y) => y !== site) })} /> {site}
                </label>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs font-bold"><input type="checkbox" checked={!!sup(qui)?.horsSite} onChange={(e) => majSup(choisi, { horsSite: e.target.checked, sites: sup(qui)?.sites || [] })} /> Habilité Hors site</label>
          </div>
        )}
      </Carte>
      <Carte titre="Sites à convoi et dispatcheurs">
        <p className="text-xs text-slate-500">Le convoi ne s'applique qu'aux sites cochés (Tongon). Les autres sites enregistrent leur production à la journée (« Camion journalier »).</p>
        <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
          {contextes.filter((x) => x !== HORS_SITE).map((site) => (
            <label key={site} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={(c.sitesConvoi || []).includes(site)}
              onChange={(e) => setC((v) => ({ ...v, sitesConvoi: e.target.checked ? [...(v.sitesConvoi || []), site] : (v.sitesConvoi || []).filter((y) => y !== site) }))} /> {site}</label>
          ))}
        </div>
        <p className="text-xs text-slate-500 mt-2">Dispatcheurs : suivent les convois de nuit de leurs sites (création, départ, arrivée, états des camions).</p>
        {(c.dispatcheurs || []).map((d) => (
          <div key={d.uid} className="text-sm rounded-xl border border-slate-200 bg-white px-2.5 py-2 flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-violet-100 text-violet-700 flex items-center justify-center text-[10px] font-black shrink-0">{initiales(d.nom)}</span>
            <span className="flex-1 min-w-0"><b>{d.nom}</b> · {(d.sites || []).join(", ") || "aucun site"}</span>
            <button onClick={() => setC((v) => ({ ...v, dispatcheurs: v.dispatcheurs.filter((y) => y.uid !== d.uid) }))} className="px-2 py-1 rounded-xl bg-red-50 text-xs font-bold text-red-600">Retirer</button>
          </div>
        ))}
        <Select value="" onChange={(e) => { const x = comptes.find((y) => y.uid === e.target.value); if (x) setC((v) => ({ ...v, dispatcheurs: [...(v.dispatcheurs || []).filter((y) => y.uid !== x.uid), { uid: x.uid, nom: x.nom, sites: [...(v.sitesConvoi || ["Tongon"])] }] })); }} className={classeChamp}>
          <option value="">Ajouter un dispatcheur (sites à convoi)…</option>{comptes.map((x) => <option key={x.uid} value={x.uid}>{x.nom}</option>)}
        </Select>
      </Carte>
      {liste("destinatairesProduction", "Alertes tonnage non renseigné et BL manquant", "Reçoivent les alertes « production non renseignée 3 jours après » et « BL manquant » (tous les 7 jours). Vide : Mme TANO et Mme KONE.")}
      <Carte titre="Unité de production par site">
        <p className="text-xs text-slate-500">Unité proposée par défaut dans les convois et le Camion journalier : tonnage, journée, demi-journée ou heure.</p>
        <div className="grid grid-cols-[1fr_9rem] gap-x-2 gap-y-1 max-h-60 overflow-y-auto text-xs items-center">
          {contextes.filter((x) => x !== HORS_SITE).map((site) => (
            <React.Fragment key={site}>
              <span className="truncate">{site}</span>
              <Select recherche={false} value={c.unites?.[site] || "tonnage"} onChange={(e) => setC((v) => ({ ...v, unites: { ...(v.unites || {}), [site]: e.target.value } }))} className="border rounded px-1 py-1">
                {Object.entries(FACTURATIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </React.Fragment>
          ))}
        </div>
      </Carte>
      <Carte titre="Tarifs par site (CA estimé)">
        <p className="text-xs text-slate-500">Au tonnage : FCFA par tonne. En location : FCFA par journée (une demi-journée = la moitié). CA estimé = tonnage × tarif par tonne, ou jours × tarif par jour, du site de départ. Laisser vide si inconnu.</p>
        <div className="grid grid-cols-[1fr_6rem_6rem] gap-x-2 gap-y-1 max-h-72 overflow-y-auto text-xs items-center">
          <span className="font-bold text-slate-500">Site</span><span className="font-bold text-slate-500 text-right">F / tonne</span><span className="font-bold text-slate-500 text-right">F / jour · F / h</span>
          {contextes.filter((x) => x !== HORS_SITE).map((site) => (
            <React.Fragment key={site}>
              <span className="truncate">{site}</span>
              <input inputMode="numeric" aria-label={`Tarif par tonne ${site}`} value={c.tarifs?.[site] ?? ""} onChange={(e) => setC((v) => ({ ...v, tarifs: { ...(v.tarifs || {}), [site]: e.target.value.replace(/[^0-9]/g, "") } }))}
                className="w-full border rounded px-2 py-1 text-right" placeholder="F / t" />
              <span className="flex gap-1">
                <input inputMode="numeric" aria-label={`Tarif par jour ${site}`} value={c.tarifsJour?.[site] ?? ""} onChange={(e) => setC((v) => ({ ...v, tarifsJour: { ...(v.tarifsJour || {}), [site]: e.target.value.replace(/[^0-9]/g, "") } }))}
                  className="w-full border rounded px-2 py-1 text-right" placeholder="F / jour" />
                <input inputMode="numeric" aria-label={`Tarif par heure ${site}`} value={c.tarifsHeure?.[site] ?? ""} onChange={(e) => setC((v) => ({ ...v, tarifsHeure: { ...(v.tarifsHeure || {}), [site]: e.target.value.replace(/[^0-9]/g, "") } }))}
                  className="w-full border rounded px-2 py-1 text-right" placeholder="F / h" />
              </span>
            </React.Fragment>
          ))}
        </div>
      </Carte>
      <button disabled={envoi} onClick={enregistrer} className="sticky bottom-20 w-full py-3.5 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{envoi ? "Enregistrement…" : "Enregistrer les paramètres"}</button>
    </div>
  );
}

/** Pointage → Opérations (04/11/2026) : qui est présent sur le site aujourd'hui, d'après les journées pointées */
const AU_TRAVAIL = ["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"];
function PresentsDuSite({ site, uid, onClose }) {
  const [jours, setJours] = useState(undefined);
  useEffect(() => suivrePresentsDuJour(bornesAccueil("jour").au, uid, setJours), [uid]);
  const ici = (jours || []).filter((j) => j.situation && (j.site || j.affectationOps?.siteAffecte || "Non indiqué") === site)
    .sort((a, b) => (AU_TRAVAIL.includes(b.situation) - AU_TRAVAIL.includes(a.situation)) || String(a.nom).localeCompare(String(b.nom), "fr"));
  const libelle = (k) => SITUATIONS.find((x) => x.k === k)?.court || k;
  return (
    <Fenetre titre={`${site} — pointés aujourd'hui${jours ? ` (${ici.length})` : ""}`} onClose={onClose}>
      {jours === undefined && <p className="text-sm text-slate-500">Chargement…</p>}
      {jours === null && <p className="text-sm text-slate-500">Les noms ne sont visibles que pour les comptes qui lisent les pointages (Direction, Opérations, RH, service financier, superviseurs de l'équipe).</p>}
      {jours && !ici.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune journée visible pour ce site.</p>}
      {ici.map((j) => (
        <div key={j.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 text-[13px]">
          <span className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-black ${AU_TRAVAIL.includes(j.situation) ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{libelle(j.situation)}</span>
          <span className="min-w-0 flex-1 truncate"><b>{j.nom}</b>{j.fonction ? <span className="text-slate-500"> · {j.fonction}</span> : null}</span>
          {j.vehicule && <span className="whitespace-nowrap font-mono text-[11px] text-slate-600">{j.vehicule}</span>}
        </div>
      ))}
    </Fenetre>
  );
}
