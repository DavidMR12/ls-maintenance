// =============================================================
// Maintenance V5 — lot M1 (cahier intégral V5.0 du 17/10/2026) : accueil en tuiles, tableau de disponibilité
// multi-sites, journal quotidien (« Enregistrer la journée »), remise en service à deux attestations, fiche de
// diagnostic d'une panne. Logique : functions/shared/maintenance/etats.js ; écritures : functions/maintenance-parc.js.
// =============================================================
import { sitePrefere } from "../sitePrefere";
import Select from "../Select";
import { voitPannesChauffeurs } from "../../functions/shared/maintenance/pannes-chauffeurs.js";
import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard, ClipboardCheck, AlertTriangle, ShieldAlert, CircleDot, Droplets, ShoppingCart, ClipboardList, PackageCheck, Bell, History,
  ChevronLeft, Loader2, Check, X, Plus, Camera, Gauge, FileText, UserX, Truck,
  Clock, MessageSquare, Stethoscope, RefreshCw, BadgeCheck, LogOut, Hourglass, UserCheck, Wrench,
  Filter, Layers, Building2, Activity, Users, ListChecks, PenLine, History as Releve, CalendarDays, MapPin, Siren, Inbox } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau, BoutonRetour } from "../habillage";
import { Champ as ChampI, Banniere, Bloc, ChoixBoutons, CaseConfirmation, initiales } from "../hse/habillageHse";
import { messageErreur } from "../session";
import { Carte, Fenetre, classeChamp, formatDateHeure } from "../caisse/ui";
import SignaturePad from "../SignaturePad";
import { ENGINS } from "../data/parc";
import {
  ETATS, ORDRE_ETATS, RETOUR_ATTESTE, exigeAttestations, estIndisponible, etatAffiche, dureeImmobilisation, tableauDisponibilite, activite24h, controlerJournal,
  recapJournal, statutPhotos, LIBELLES_PHOTO, SYSTEMES, NOMS_SYSTEMES, GRAVITES, diagnosticComplet, cleMateriel, jourDe,
} from "../../functions/shared/maintenance/etats.js";
import { HORS_SITE, peutEcrireSur } from "../../functions/shared/operations/index.js";
import { suivreParc, suivreActivite, suivreJournauxSite, idJournal, commandeMnt } from "./maintenance-service";
import { commandeOps } from "../operations/operations-service";
import { useDemandesPieces } from "./DemandesPieces";
import { AnomaliesDG } from "./RapportsMaintenance";
import { peutDecider } from "../../functions/shared/maintenance/pieces.js";
import { corrigerTexte } from "../correction.js";
import { peutSortirDuSite } from "../../functions/shared/maintenance/registre.js";

const aujourdhui = () => jourDe(Date.now());
const jourFr = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const pad = (n) => String(n).padStart(2, "0");
const maintenantLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const Pastille = ({ etat, petit }) => (
  <span className={`inline-block rounded-md font-bold whitespace-nowrap ${petit ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"}`}
    style={{ background: ETATS[etat]?.couleur || "#999", color: etat === "a_confirmer" ? "#3D2E00" : "#fff" }}>{ETATS[etat]?.nom || etat}</span>
);
async function lancer(onToast, type, data, message, ops = false) {
  try { const r = await (ops ? commandeOps : commandeMnt)(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}
const couleurTaux = (t) => (t >= 80 ? "bg-emerald-500" : t >= 50 ? "bg-amber-400" : "bg-red-500");
const texteTaux = (t) => (t >= 80 ? "text-emerald-700" : t >= 50 ? "text-amber-700" : "text-red-700");
const categorieDe = (famille) => (famille === "CHANTIER" ? "engin" : ["VL", "MOTOS"].includes(famille) ? "liaison" : famille === "ATTELAGES" ? "attelage" : "camion");
export const CATEGORIES_MATERIEL = { camion: "Camions", engin: "Engins", liaison: "Véhicules de liaison" };

// ---------------------------------------------------------------- Droits (mêmes règles que le serveur)
export const estResponsableMnt = (s, cfg) => !!s && (s.support === true || s.roleMaintenance === "responsable" || (cfg?.maintenance || []).some((x) => x.uid === s.uid));
export const peutSaisirSite = (s, cfg, site) => !!s && !!cfg && (estResponsableMnt(s, cfg) || peutEcrireSur(s, cfg, site || HORS_SITE));

// ---------------------------------------------------------------- Abonnements partagés
/** `demo` (facultatif) : données fournies directement (aperçu des écrans), sans abonnement */
export function useParc(demo) {
  const [parc, setParc] = useState(demo?.parc ?? null);
  const [activite, setActivite] = useState(demo?.activite ?? []);
  useEffect(() => (demo ? undefined : suivreParc(setParc)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (demo ? undefined : suivreActivite(setActivite)), []); // eslint-disable-line react-hooks/exhaustive-deps
  return { parc, activite };
}

// ---------------------------------------------------------------- Accueil : 11 tuiles + compteurs
export function AccueilTuiles({ session, cfgOps, entries, sites, isAdmin, onVue, onNouveau }) {
  const { parc } = useParc();
  const demandes = useDemandesPieces() || [];
  const aApprouver = demandes.filter((d) => peutDecider(d, session)).length;
  const pannesActives = entries.filter((e) => e.type === "panne" && e.statut !== "termine").length;
  const photos = entries.filter((e) => ["orange", "rouge"].includes(statutPhotos(e))).length;
  const achats = isAdmin ? entries.filter((e) => e.validation_achat === "en_attente" || e.validation === "en_attente").length : 0;
  const mesSites = sites.filter((s) => peutSaisirSite(session, cfgOps, s) && (parc || []).some((m) => m.site === s));
  const tuiles = [
    ["dispo", "Tableau de bord", LayoutDashboard, "from-ls-blue-700 to-ls-blue-800", () => onVue("dispo")],
    ["journal", "Enregistrer la journée", ClipboardCheck, "from-emerald-600 to-emerald-700", () => onVue("journal")],
    ["panne", "Déclarer une panne", AlertTriangle, "from-red-600 to-red-700", () => onNouveau("panne")],
    ["accident", "Accident / incident", ShieldAlert, "from-rose-700 to-rose-800", () => onNouveau("accident")],
    ["pneus", "Déclaration pneumatique", CircleDot, "from-slate-700 to-slate-800", () => onVue("pneus")],
    ["entretien", "Entretien & lavage", Droplets, "from-teal-600 to-teal-700", () => onNouveau("maintenance_journaliere")],
    ["suivi_entretien", "Suivi entretien (vidanges, compteurs)", Gauge, "from-cyan-600 to-cyan-700", () => onVue("entretien")],
    ["suivi_admin", "Suivi administratif (VT, assurance)", FileText, "from-indigo-600 to-indigo-700", () => onVue("administratif")],
    ["pieces", "Demandes d'achat (pièces, consommables)", ShoppingCart, "from-purple-700 to-purple-800", () => onVue("pieces")],
    // Lot P3 : tickets uniques (pannes, incidents pneus, accidents) avec pièces et coûts
    ["tickets", "Tickets (pannes, incidents, accidents)", AlertTriangle, "from-rose-600 to-rose-700", () => onVue("tickets")],
    // Lot P4 : achats répétés, changements précoces, coûts, alertes — Direction, RAF, M. Boris Anoma, responsable Maintenance
    ...(session?.support || ["DG", "RAF", "TECH"].includes(session?.roleCaisse) || session?.roleMaintenance === "responsable"
      ? [["direction_pieces", "Pièces : vue Direction", LayoutDashboard, "from-slate-800 to-slate-900", () => onVue("direction_pieces")]] : []),
    // SAF, 29/10/2026 : chauffeurs les plus concernés par des pannes (responsable Maintenance, comptabilité, Direction)
    ...(voitPannesChauffeurs(session) ? [["chauffeurs_pannes", "Pannes et achats par chauffeur", UserX, "from-red-700 to-red-800", () => onVue("chauffeurs_pannes")]] : []),
    // 04/11/2026 : registre de la flotte, géré par les superviseurs (consultation pour les autres)
    ["flotte", "Flotte : camions et engins", Truck, "from-ls-blue-600 to-ls-blue-800", () => onVue("flotte")],
    ["bt", "Bons de travail", ClipboardList, "from-ls-blue-600 to-ls-blue-700", () => onVue("open")],
    ["reception", "Réception & montage", PackageCheck, "from-amber-600 to-amber-700", () => onVue("stock")],
    ["alertes", "Alertes & justificatifs", Bell, "from-ls-orange-500 to-ls-orange-600", () => onVue("alertes")],
    ["historique", "Historique & rapports", History, "from-slate-600 to-slate-700", () => onVue("rapports")],
    // Avenant V94c : tableau « tous sites » de la Direction (aucune donnée / RAS / activité)
    ["sites", "Contrôle des sites (RAS)", ClipboardCheck, "from-red-700 to-red-800", () => onVue("sites")],
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 text-xs font-bold">
        <button onClick={() => onVue("open")} className={`rounded-2xl px-3 py-2.5 text-left border shadow-sm flex items-center gap-2 ${pannesActives ? "bg-red-50 border-red-200 text-red-800" : "bg-white border-slate-200 text-slate-600"}`}>
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${pannesActives ? "bg-red-600 text-white" : "bg-slate-100 text-slate-500"}`}><AlertTriangle className="w-4 h-4" /></span>
          <span className="min-w-0"><span className="block text-lg font-black leading-none">{pannesActives}</span>Pannes actives</span>
        </button>
        <button onClick={() => onVue("alertes")} className={`rounded-2xl px-3 py-2.5 text-left border shadow-sm flex items-center gap-2 ${photos ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-white border-slate-200 text-slate-600"}`}>
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${photos ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-500"}`}><Camera className="w-4 h-4" /></span>
          <span className="min-w-0"><span className="block text-lg font-black leading-none">{photos}</span>Photos à compléter</span>
        </button>
        {mesSites.length > 0 && <button onClick={() => onVue("journal")} className="col-span-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-2.5 text-left shadow-sm flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><ClipboardCheck className="w-4 h-4" /></span>
          <span className="min-w-0">Saisie du jour attendue : {mesSites.join(", ")}</span>
        </button>}
      </div>
      {/* Demandes d'achat bien visibles (demande du 23/10/2026) */}
      {(aApprouver > 0 || (isAdmin && achats > 0)) && (
        <button onClick={() => onVue(aApprouver ? "pieces" : "controle")} className="w-full rounded-2xl border-2 border-emerald-500 bg-gradient-to-br from-emerald-50 to-white p-3 text-left flex items-center gap-3 shadow-md">
          <span className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><ShoppingCart className="w-5 h-5" /></span>
          <div className="flex-1"><div className="text-base font-black text-emerald-900 ">Demandes d'achat à valider par vous : {aApprouver + achats}</div>
            <div className="text-xs text-emerald-800">Touchez pour ouvrir la liste et valider.</div></div>
          <span className="text-2xl font-black text-emerald-700">›</span>
        </button>
      )}
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {tuiles.map(([k, titre, I, couleur, action], i) => (
          <button key={k} onClick={action} className="relative rounded-2xl p-2.5 bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 transition-shadow flex flex-col items-start gap-1.5 min-h-[92px] active:scale-[0.98]">
            <span className="absolute top-2 right-2 text-[9px] font-mono text-slate-400">{String(i + 1).padStart(2, "0")}</span>
            <span className={`w-9 h-9 rounded-xl text-white bg-gradient-to-br ${couleur} shadow flex items-center justify-center`}><I className="w-[18px] h-[18px]" /></span>
            <span className="text-[11px] font-bold leading-tight text-left text-slate-800">{titre}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Tableau de bord de disponibilité (§17, §18)
export function TableauDispo({ session, cfgOps, sites, entries, onBack, onToast, onOuvrirEntree, demo }) {
  const { parc, activite } = useParc(demo);
  const [site, setSite] = useState(() => sitePrefere());
  const [categorie, setCategorie] = useState("");
  const [detail, setDetail] = useState(null);
  const [init, setInit] = useState(false);
  if (parc === null) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const maintenant = Date.now();
  const cartes = tableauDisponibilite(parc.filter((m) => m.categorie !== "attelage"), { site, categorie, maintenant });
  // Formation du 19/10/2026 (point 8) : le parc d'un site est celui que les Opérations y déclarent (affectations) ;
  // les matériels sans affectation ne comptent pas dans le total
  const declares = cartes.filter((c) => c.site !== "Non affecté");
  const nonDeclares = cartes.find((c) => c.site === "Non affecté")?.total || 0;
  const total = declares.reduce((s, c) => s + c.total, 0); const ops = declares.reduce((s, c) => s + c.etats.operationnel, 0);
  const sousTraitants = declares.reduce((s, c) => s + (c.sousTraitants || 0), 0);
  const photosRouges = (s) => entries.filter((e) => (e.site || "") === s && statutPhotos(e, maintenant) === "rouge").length;
  const peutInit = session && (session.support || session.roleCaisse === "DG" || estResponsableMnt(session, cfgOps));
  const initialiser = async () => {
    setInit(true);
    const engins = ENGINS.filter((e) => e.famille !== "ATTELAGES").map((e) => ({ immat: e.id, categorie: categorieDe(e.famille), marque: e.marque || "", famille: e.famille }));
    const r = await lancer(onToast, "initialiserParcMaintenance", { engins });
    if (r) onToast(`✅ Parc initialisé : ${r.crees} matériel(s) ajouté(s), état « à confirmer »`);
    setInit(false);
  };
  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={LayoutDashboard} titre="Disponibilité du parc" sousTitre="État des matériels par site, pannes et saisies des dernières 24 h" />
      <Bloc Icone={Filter} titre="Filtres" teinte="ardoise">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <ChampI label="Site">
            <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site">
              <option value="">Tous les sites</option>{[...sites, HORS_SITE, "Non affecté"].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </ChampI>
          <ChampI label="Catégorie de matériel" Icone={Layers} teinte="orange">
            <Select value={categorie} onChange={(e) => setCategorie(e.target.value)} className={classeChamp} aria-label="Catégorie">
              <option value="">Tous les matériels</option>{Object.entries(CATEGORIES_MATERIEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </ChampI>
        </div>
      </Bloc>
      {!parc.length ? (
        <Carte titre="Parc à initialiser">
          <p className="text-sm text-slate-600 mb-2">Aucun matériel enregistré. Le parc part du registre des engins, chaque matériel à l'état « à confirmer » ; son site est celui de son affectation dans les Opérations.</p>
          {peutInit && <button disabled={init} onClick={initialiser} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{init ? "Initialisation…" : "Initialiser le parc depuis le registre"}</button>}
        </Carte>
      ) : (
        <Bandeau>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white/80 flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{site || "Tous les sites"}</div>
              <div className="text-xl font-black leading-tight">{ops} / {total} opérationnels</div>
            </div>
            <div className="text-4xl font-black leading-none whitespace-nowrap">{total ? String(Math.round((ops / total) * 1000) / 10).replace(".", ",") : 0} %</div>
          </div>
          <div className="h-2.5 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${total ? (ops / total) * 100 : 0}%` }} /></div>
          <div className="grid grid-cols-3 gap-2">
            <ChiffreBandeau libelle="Opérationnels" valeur={ops} />
            <ChiffreBandeau libelle="Autres états" valeur={total - ops} alerte={total - ops > 0 && ops / (total || 1) < 0.5} />
            <ChiffreBandeau libelle="Sites" valeur={declares.length} sous={sousTraitants ? `${sousTraitants} sous-traitant(s)` : undefined} />
          </div>
          {nonDeclares > 0 && !site && <div className="text-[11px] text-white/85 leading-snug">{nonDeclares} matériel(s) non déclaré(s) sur un site par les Opérations (non comptés)</div>}
        </Bandeau>
      )}
      {session && (session.roleCaisse === "DG" || session.support || estResponsableMnt(session, cfgOps) || (cfgOps?.superviseurs || []).some((s) => s.uid === session.uid)) && (
        <AnomaliesDG parc={parc} onToast={onToast} dg={session.roleCaisse === "DG" || session.support} peutResoudre={(a) => !!session && (estResponsableMnt(session, cfgOps) || peutSaisirSite(session, cfgOps, a.site))} />
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        {cartes.map((c) => {
          const a = activite24h(activite, c.site, maintenant);
          return (
            <button key={c.site} onClick={() => setDetail(c.site)} className="text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 transition-shadow p-3 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center shrink-0"><Building2 className="w-5 h-5" /></span>
                <b className="flex-1 min-w-0 text-ls-blue-800 break-words leading-tight">{c.site}</b>
                <span className={`text-lg font-black whitespace-nowrap ${texteTaux(c.taux)}`}>{String(c.taux).replace(".", ",")} %</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full ${couleurTaux(c.taux)}`} style={{ width: `${Math.min(100, c.taux || 0)}%` }} /></div>
              <div className="text-sm font-black text-slate-800">{c.etats.operationnel} / {c.total} opérationnels{c.sousTraitants ? <span className="text-xs font-bold text-slate-500"> (dont {c.sousTraitants} sous-traitant{c.sousTraitants > 1 ? "s" : ""})</span> : null}</div>
              {c.site === "Non affecté" && <div className="text-[11px] font-bold text-amber-700">Pas d'affectation dans les Opérations : non comptés dans le total</div>}
              {ORDRE_ETATS.some((e) => e !== "operationnel" && c.etats[e]) && <div className="flex flex-wrap gap-1.5">{ORDRE_ETATS.filter((e) => e !== "operationnel" && c.etats[e]).map((e) => <span key={e} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2 py-0.5 text-[11px] font-bold text-slate-700"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ETATS[e]?.couleur || "#999" }} />{c.etats[e]} {ETATS[e]?.nom || e}</span>)}</div>}
              <div className={`flex items-start gap-1.5 text-[11px] rounded-lg px-2 py-1.5 ${c.pannesActives || c.plus48 ? "bg-red-50 text-red-800" : "bg-slate-50 text-slate-600"}`}>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span className="min-w-0">{c.pannesActives} panne(s) active(s){c.attentePanne ? ` · ${c.attentePanne} en attente de pièce (panne)` : ""}{c.plus48 ? ` · ${c.plus48} immobilisé(s) > 48 h` : ""}{photosRouges(c.site) ? ` · ${photosRouges(c.site)} dossier(s) photo rouge` : ""}</span>
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
                <Activity className={`w-3.5 h-3.5 shrink-0 mt-px ${a.total ? "text-emerald-600" : "text-amber-600"}`} />
                <span className="min-w-0">{a.total ? `Saisies 24 h : ${a.total} (${a.creations} créations, ${a.misesAJour} mises à jour, ${a.ras} RAS) · ${a.materiels} matériel(s) · dernière ${formatDateHeure(a.derniere)}` : <b className="text-amber-700">Absence de saisie sur 24 h</b>}</span>
              </div>
            </button>
          );
        })}
      </div>
      {detail && <DetailSite site={detail} parc={parc.filter((m) => (m.site || "Non affecté") === detail && m.categorie !== "attelage" && (!categorie || m.categorie === categorie))}
        session={session} cfgOps={cfgOps} entries={entries} onToast={onToast} onOuvrirEntree={onOuvrirEntree} onClose={() => setDetail(null)} />}
    </div>
  );
}

function DetailSite({ site, parc, session, cfgOps, entries, onToast, onOuvrirEntree, onClose }) {
  const [changer, setChanger] = useState(null);
  const [attester, setAttester] = useState(null);
  const [sortir, setSortir] = useState(null);
  const maintenant = Date.now();
  const saisie = peutSaisirSite(session, cfgOps, site);
  const peutSortir = site !== "Non affecté" && peutSortirDuSite(session, cfgOps);
  // Les matériels à traiter d'abord : indisponibles, puis à confirmer, puis opérationnels
  const ordre = ["panne", "attente_piece", "arret", "entretien", "lavage", "a_confirmer", "repos", "operationnel"];
  const lignes = [...parc].sort((a, b) => ordre.indexOf(etatAffiche(a, maintenant)) - ordre.indexOf(etatAffiche(b, maintenant)) || a.immat.localeCompare(b.immat));
  // Résumé des états du site (v285) : une pastille par état présent
  const resume = ordre.map((e) => [e, lignes.filter((m) => etatAffiche(m, maintenant) === e).length]).filter(([, n]) => n);
  return (
    <Fenetre titre={`${site} — ${parc.length} matériel(s)`} onClose={onClose}>
      {resume.length > 1 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {resume.map(([e, n]) => <span key={e} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2 py-0.5 text-[11px] font-bold text-slate-700"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ETATS[e]?.couleur || "#999" }} />{n} {ETATS[e]?.nom || e}</span>)}
        </div>
      )}
      <div className="space-y-3">
      {lignes.map((m) => {
        const etat = etatAffiche(m, maintenant);
        const couleur = ETATS[etat]?.couleur || "#94a3b8";
        const d = m.episode?.debut && estIndisponible(m.etat) ? dureeImmobilisation(m.episode.debut, maintenant) : null;
        const panne = m.panneActive && entries.find((e) => e.id === m.panneActive);
        const photos = panne ? statutPhotos(panne, maintenant) : null;
        const attestations = estIndisponible(m.etat) && RETOUR_ATTESTE.some((x) => x === m.etat || (m.episode?.motifs || []).some((y) => y.etat === x));
        const Visa = ({ libelle, v }) => (
          <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${v ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-amber-50 text-amber-800 border border-amber-200"}`}>
            {v ? <UserCheck className="w-3.5 h-3.5 shrink-0" /> : <Hourglass className="w-3.5 h-3.5 shrink-0" />}
            <span className="min-w-0"><span className="font-bold">{libelle}</span>{v ? ` · ${v.par.nom}` : " · en attente"}</span>
          </span>
        );
        return (
          <div key={m.cle} className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 space-y-2" style={{ borderLeft: `4px solid ${couleur}` }}>
            <div className="flex items-center gap-2.5">
              <span aria-hidden className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${couleur}1A`, color: couleur }}><Truck className="w-5 h-5" /></span>
              <div className="flex-1 min-w-0">
                <div className="font-black text-slate-900 leading-tight">{m.immat}</div>
                {m.marque && <div className="text-[11px] text-slate-500 truncate">{m.marque}</div>}
              </div>
              <Pastille etat={etat} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {d ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-red-50 text-red-800 border border-red-200 px-2 py-1 font-bold"><Clock className="w-3.5 h-3.5" />{d.libelle}</span>
                  <span className="text-slate-500">depuis le {formatDateHeure(m.episode.debut)}</span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 text-slate-500"><Clock className="w-3.5 h-3.5" />{m.confirmeLe ? `Confirmé le ${formatDateHeure(m.confirmeLe)}` : "Jamais confirmé"}</span>
              )}
            </div>
            {m.motif && (
              <div className="flex gap-2 rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2 text-[12px] text-slate-700">
                <MessageSquare className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" /><span className="min-w-0 break-words">{m.motif}</span>
              </div>
            )}
            {panne && (
              <button onClick={() => onOuvrirEntree?.(panne)} className="w-full flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-2.5 py-2 text-left text-[12px] font-bold text-red-800 hover:bg-red-100">
                <Stethoscope className="w-4 h-4 shrink-0" />
                <span className="flex-1 min-w-0">Fiche panne{diagnosticComplet(panne) ? "" : " — diagnostic à compléter"}</span>
                {["orange", "rouge"].includes(photos) && <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] ${photos === "rouge" ? "bg-red-600 text-white" : "bg-orange-100 text-orange-800"}`}><Camera className="w-3 h-3" />{LIBELLES_PHOTO[photos]}</span>}
              </button>
            )}
            {attestations && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[10.5px] font-bold text-slate-500"><Wrench className="w-3.5 h-3.5" />Remise en service</div>
                <div className="flex flex-wrap gap-1.5">
                  <Visa libelle="Superviseur" v={m.retour?.superviseur} />
                  <Visa libelle="Resp. Maintenance" v={m.retour?.responsable} />
                </div>
              </div>
            )}
            {(saisie || (estIndisponible(m.etat) && exigeAttestations(m)) || peutSortir) && (
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                {saisie && <button onClick={() => setChanger(m)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"><RefreshCw className="w-3.5 h-3.5" />Changer l'état</button>}
                {estIndisponible(m.etat) && exigeAttestations(m) && <button onClick={() => setAttester(m)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-bold hover:from-emerald-700"><BadgeCheck className="w-3.5 h-3.5" />Attester la remise en service</button>}
                {peutSortir && <button onClick={() => setSortir(m)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-300 text-red-700 text-xs font-bold hover:bg-red-50"><LogOut className="w-3.5 h-3.5" />Sortir du site</button>}
              </div>
            )}
          </div>
        );
      })}
      </div>
      {!lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun matériel.</p>}
      {changer && <FenetreEtat m={changer} onToast={onToast} onClose={() => setChanger(null)} />}
      {attester && <FenetreRetour m={attester} session={session} cfgOps={cfgOps} onToast={onToast} onClose={() => setAttester(null)} />}
      {sortir && <FenetreSortie m={sortir} site={site} onToast={onToast} onClose={() => setSortir(null)} />}
    </Fenetre>
  );
}

/** Demande du 09/11/2026 : sortir un matériel d'un site où aucune affectation des Opérations ne le rattache (RAF, Direction, responsable Maintenance) */
function FenetreSortie({ m, site, onToast, onClose }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Sortir ${m.immat} de ${site}`} onClose={onClose}>
      <div className="flex gap-2 rounded-2xl bg-red-50 border border-red-200 p-3 mb-3 text-xs text-red-900">
        <LogOut className="w-4 h-4 shrink-0 mt-0.5" />
        <span>Le matériel passe « Non affecté » : il ne compte plus dans le parc ni dans les immobilisations de {site}. Son état, ses pannes et son historique restent. Un matériel affecté à ce site dans les Opérations se sort par Opérations &gt; Affectations (refusé ici).</span>
      </div>
      <ChampI label="Motif" requis className="mb-3"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} placeholder="ex. pas sur ce site, rattaché par erreur à une panne" /></ChampI>
      <button disabled={motif.trim().length < 4 || envoi}
        onClick={async () => { setEnvoi(true); if (await lancer(onToast, "sortirMaterielDuSite", { immat: m.immat, motif }, `${m.immat} sorti de ${site}`)) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}{envoi ? "Envoi…" : "Sortir du site"}</button>
    </Fenetre>
  );
}

function FenetreEtat({ m, onToast, onClose }) {
  const [etat, setEtat] = useState("");
  const [motif, setMotif] = useState("");
  const [heure, setHeure] = useState(maintenantLocal());
  const [envoi, setEnvoi] = useState(false);
  const possibles = ORDRE_ETATS.filter((e) => e !== "a_confirmer" && e !== m.etat && !(e === "operationnel" && RETOUR_ATTESTE.some((x) => x === m.etat || (m.episode?.motifs || []).some((y) => y.etat === x))));
  return (
    <Fenetre titre={`${m.immat} — changer l'état`} onClose={onClose}>
      <div className="flex items-center gap-2 rounded-2xl bg-slate-50 border border-slate-200 p-3 mb-3">
        <span className="w-9 h-9 rounded-xl bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0 text-xs text-slate-600">État actuel <span className="ml-1"><Pastille etat={m.etat} petit /></span><div className="text-[11px] text-slate-500 mt-0.5">Une panne se déclare de préférence par « Déclarer une panne » (fiche complète).</div></div>
      </div>
      <div className="space-y-3 mb-3">
        <ChampI label="Nouvel état" requis Icone={RefreshCw} teinte="bleu">
          <ChoixBoutons options={possibles.map((e) => [e, ETATS[e].nom])} value={etat} onChange={setEtat} colonnes={2} />
        </ChampI>
        <ChampI label="Motif" requis={estIndisponible(etat)}><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} placeholder={etat === "attente_piece" ? "Pièce attendue (nom ou référence provisoire)" : ""} /></ChampI>
        <ChampI label="Heure réelle" Icone={Clock} teinte="ciel"><input type="datetime-local" value={heure} onChange={(e) => setHeure(e.target.value)} className={classeChamp} /></ChampI>
      </div>
      <button disabled={!etat || (estIndisponible(etat) && motif.trim().length < 3) || envoi}
        onClick={async () => { setEnvoi(true); if (await lancer(onToast, "changerEtatMateriel", { immat: m.immat, etat, motif, at: new Date(heure).toISOString() }, "État enregistré")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}

function FenetreRetour({ m, session, cfgOps, onToast, onClose }) {
  const roles = [!m.retour?.superviseur && (session.support || peutEcrireSur(session, cfgOps, m.site || HORS_SITE)) && "superviseur",
    !m.retour?.responsable && estResponsableMnt(session, cfgOps) && "responsable"].filter(Boolean);
  const [role, setRole] = useState(roles[0] || "");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`${m.immat} — remise en service`} onClose={onClose}>
      <div className="flex gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3 mb-3 text-xs text-emerald-900">
        <BadgeCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <span>Deux attestations par deux personnes : le superviseur du site et le responsable Maintenance. Au second visa, le matériel redevient opérationnel et les Opérations et la Direction sont prévenues.</span>
      </div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        {[["superviseur", "Superviseur"], ["responsable", "Resp. Maintenance"]].map(([k, l]) => {
          const v = m.retour?.[k];
          return (
            <div key={k} className={`rounded-xl border px-2.5 py-2 text-[11px] ${v ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
              <div className="flex items-center gap-1 font-bold">{v ? <UserCheck className="w-3.5 h-3.5" /> : <Hourglass className="w-3.5 h-3.5" />}{l}</div>
              <div className="break-words">{v ? v.par?.nom : "en attente"}</div>
            </div>
          );
        })}
      </div>
      {!roles.length ? <p className="text-sm text-slate-500">Vous n'avez pas d'attestation à donner sur ce matériel.</p> : (<div className="space-y-3">
        <ChampI label="J'atteste en tant que" Icone={UserCheck} teinte="vert">
          <ChoixBoutons options={roles.map((r) => [r, r === "superviseur" ? "Superviseur du site" : "Responsable Maintenance", r === "superviseur" ? MapPin : Wrench])} value={role} onChange={setRole} couleur="vert" colonnes={roles.length} />
        </ChampI>
        <ChampI label="Essai ou contrôle réalisé" requis Icone={ListChecks} teinte="sarcelle"><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></ChampI>
        <button disabled={note.trim().length < 3 || envoi}
          onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "attesterRemiseEnService", { immat: m.immat, role, note }); if (r) { onToast(r.termine ? "✅ Remis en service" : "✅ Attestation enregistrée : en attente de la seconde"); onClose(); } else setEnvoi(false); }}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <BadgeCheck className="w-4 h-4" />}{envoi ? "Envoi…" : "Attester"}</button>
      </div>)}
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Journal quotidien (§6)
const brouillonCle = (site, date) => `mnt-journal-${site}-${date}`;
export function JournalJour({ session, cfgOps, sites, personnes, onBack, onToast, onPanneCreee, demo }) {
  const { parc } = useParc(demo);
  const mesSites = sites.concat(HORS_SITE).filter((s) => peutSaisirSite(session, cfgOps, s));
  const [site, setSite] = useState(mesSites[0] || "");
  const [date, setDate] = useState(aujourdhui());
  const [journaux, setJournaux] = useState([]);
  useEffect(() => (site && !demo ? suivreJournauxSite(site, setJournaux) : undefined), [site]); // eslint-disable-line react-hooks/exhaustive-deps
  const [debutSaisie] = useState(Date.now());
  const duSite = useMemo(() => (parc || []).filter((m) => m.site === site && m.categorie !== "attelage").sort((a, b) => a.immat.localeCompare(b.immat)), [parc, site]);
  const precedent = journaux.find((j) => j.date < date);
  const actuel = journaux.find((j) => j.date === date);
  const [etat, setEtatJ] = useState(null);
  // Brouillon local (hors connexion) ou reprise : lignes du parc du site, équipe du dernier relevé ; rien n'est confirmé d'office
  useEffect(() => {
    if (!site || parc === null) return;
    let b = null;
    try { b = JSON.parse(localStorage.getItem(brouillonCle(site, date)) || "null"); } catch {}
    setEtatJ(b || {
      memeParc: null, memeEquipe: null, equipeConfirmee: false, recapLu: false, signature: "", motifCorrection: "",
      lignes: duSite.map((m) => ({ immat: m.immat, ancien: m.etat || "a_confirmer", depuis: m.episode?.debut || m.depuis || null, confirme: null, nouveau: "", motif: "", heure: maintenantLocal() })),
      equipe: (precedent?.equipe || []).map((p) => ({ ...p })),
    });
  }, [site, date, parc === null, precedent?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (etat && site) try { localStorage.setItem(brouillonCle(site, date), JSON.stringify(etat)); } catch {} }, [etat, site, date]);
  const [envoi, setEnvoi] = useState(false);
  const [ajout, setAjout] = useState("");
  const [panneACompleter, setPanneACompleter] = useState(null);
  if (!mesSites.length) return <div className="p-4"><BoutonRetour onClick={onBack}>Accueil</BoutonRetour><p className="mt-4 text-sm text-slate-600">Le journal est tenu par les superviseurs de site (désignés dans Opérations &gt; Réglages), les responsables des opérations et le responsable Maintenance.</p></div>;
  if (parc === null || !etat) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const maj = (champs) => setEtatJ((x) => ({ ...x, ...champs }));
  const majLigne = (immat, champs) => setEtatJ((x) => {
    const k = x.lignes.findIndex((l) => l.immat === immat);
    const m = duSite.find((y) => y.immat === immat);
    const base = k >= 0 ? x.lignes[k] : { immat, ancien: m?.etat || "a_confirmer", depuis: m?.episode?.debut || null, confirme: null, nouveau: "", motif: "", heure: maintenantLocal() };
    const lignes = k >= 0 ? x.lignes.map((l, j) => (j === k ? { ...base, ...champs } : l)) : [...x.lignes, { ...base, ...champs }];
    return { ...x, lignes, recapLu: false };
  });
  // Lignes alignées sur le parc courant du site (ajouts / retraits faits dans les Opérations)
  const lignes = duSite.map((m) => etat.lignes.find((l) => l.immat === m.immat) || { immat: m.immat, ancien: m.etat || "a_confirmer", depuis: m.episode?.debut || null, confirme: null, nouveau: "", motif: "", heure: maintenantLocal() });
  const journal = { site, date, lignes: lignes.map((l) => ({ ...l, heure: l.heure ? new Date(l.heure).toISOString() : "" })), equipeConfirmee: etat.equipeConfirmee, recapLu: etat.recapLu };
  const problemes = controlerJournal(journal);
  const recap = recapJournal(lignes);
  const retard = precedent && precedent.date < jourDe(Date.now() - 86400000 * 1.5);
  const renseignees = lignes.filter((l) => l.confirme !== null).length;
  const presents = etat.equipe.filter((p) => p.presence === "present").length;
  const maintenance = personnes.filter((p) => /MAINTENANCE|MECANI|PNEUMATI|ELECTRI|GRAISS|SOUDEU|HYDRAUL/i.test(`${p.categorie || ""} ${p.poste || ""}`));
  const signer = async () => {
    setEnvoi(true);
    // Correction orthographique automatique (LanguageTool) des motifs de chaque ligne et du motif de correction
    const lignesCorrigees = await Promise.all(journal.lignes.map(async (l) => (l.motif ? { ...l, motif: await corrigerTexte(l.motif) } : l)));
    const motifCorrection = etat.motifCorrection ? await corrigerTexte(etat.motifCorrection) : etat.motifCorrection;
    const r = await lancer(onToast, "signerJournal", { ...journal, lignes: lignesCorrigees, equipe: etat.equipe, signature: etat.signature, motifCorrection, debutSaisie });
    if (r) {
      try { localStorage.removeItem(brouillonCle(site, date)); } catch {}
      onToast(`✅ Journal de ${site} signé (version ${r.version})`);
      if (r.pannes?.length) setPanneACompleter(r.pannes[0]); else onBack();
    }
    setEnvoi(false);
  };
  const ajouterCamion = async () => {
    if (!ajout) return;
    const r = await lancer(onToast, "affecterRessource", { type: "vehicule", immat: ajout, contexte: site, at: new Date().toISOString() }, `${ajout} affecté à ${site}`, true);
    if (r) setAjout("");
  };
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <Banniere Icone={ClipboardCheck} couleur="vert" titre="Enregistrer la journée" sousTitre="Relevé quotidien du parc et de l'équipe, signé par le superviseur"
        pastilles={[site, jourFr(date), `${lignes.length} matériel(s)`, `${presents} présent(s)`]}>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-bold text-white/85"><span>Matériels renseignés</span><span>{renseignees} / {lignes.length}</span></div>
          <div className="h-2 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${lignes.length ? (renseignees / lignes.length) * 100 : 0}%` }} /></div>
        </div>
      </Banniere>
      <Bloc Icone={MapPin} titre="1. Identification" teinte="bleu">
        <div className="grid grid-cols-2 gap-2">
          <ChampI label="Site"><Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site">{mesSites.map((s) => <option key={s} value={s}>{s}</option>)}</Select></ChampI>
          <ChampI label="Date"><input type="date" value={date} max={aujourdhui()} onChange={(e) => e.target.value && setDate(e.target.value)} className={classeChamp} aria-label="Date" /></ChampI>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
          <span className="w-7 h-7 rounded-full bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center text-[10px] font-black shrink-0">{initiales(session.nom)}</span>
          <span className="min-w-0">Superviseur : <b>{session.nom}</b> · début de saisie {formatDateHeure(debutSaisie)}</span>
        </div>
        {actuel && <p className="text-xs text-amber-800 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2">Journal déjà signé le {formatDateHeure(actuel.signeLe)} (version {actuel.version}) : une correction créera une nouvelle version.</p>}
      </Bloc>
      <Bloc Icone={Releve} titre="2. Reprise du dernier relevé" teinte="violet">
        {precedent ? <p className="text-sm">Dernier relevé signé : <b>{jourFr(precedent.date)}</b> à {formatDateHeure(precedent.signeLe).slice(-5)} par {precedent.superviseur?.nom}.</p> : <p className="text-sm text-slate-600">Aucun relevé précédent : la liste part du parc affecté au site.</p>}
        {retard && <p className="text-xs text-red-700 font-bold mt-1">⚠️ Saisie non reçue depuis le {jourFr(precedent.date)} : les jours manquants ne sont pas remplis automatiquement.</p>}
        <p className="text-[11px] text-slate-500">La reprise ne vaut jamais confirmation : chaque ligne est à confirmer ci-dessous.</p>
      </Bloc>
      <Bloc Icone={Truck} titre={`3. Même parc ? (${duSite.length} matériel(s) affecté(s) à ${site})`} teinte="orange">
        <ChoixBoutons options={[[true, "Oui, mêmes immatriculations", Check], [false, "Non, le parc a changé", RefreshCw]]} value={etat.memeParc} onChange={(v) => maj({ memeParc: v })} colonnes={2} />
        {etat.memeParc === false && (
          <div className="space-y-1.5 mt-2">
            <div className="flex gap-2">
              <Select value={ajout} onChange={(e) => setAjout(e.target.value)} className={classeChamp}><option value="">Ajouter un matériel au site…</option>{ENGINS.filter((e) => e.famille !== "ATTELAGES" && !duSite.some((m) => m.cle === cleMateriel(e.id))).map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</Select>
              <button onClick={ajouterCamion} disabled={!ajout} aria-label="Ajouter ce matériel" className="px-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white shrink-0"><Plus className="w-4 h-4" /></button>
            </div>
            <p className="text-[11px] text-slate-500">Un matériel déjà affecté à un autre site est refusé (affectation exclusive, en rouge) : faire d'abord le transfert. Départ, retour HORS SITE et retrait se font dans Opérations &gt; Personnel &gt; Affectations, avec motif.</p>
          </div>
        )}
      </Bloc>
      <Bloc Icone={Users} titre="4. Équipe du jour" teinte="rose">
        <ChoixBoutons options={[[true, "Équipe inchangée", Check], [false, "Équipe modifiée", PenLine]]} value={etat.memeEquipe} onChange={(v) => maj({ memeEquipe: v, equipeConfirmee: false })} colonnes={2} />
        <div className="space-y-2">
          {etat.equipe.map((p, i) => (
            <div key={i} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${p.presence === "present" ? "bg-emerald-100 text-emerald-700" : p.presence === "absent" ? "bg-red-100 text-red-700" : "bg-slate-200 text-slate-600"}`}>{initiales(p.nom)}</span>
                <span className="flex-1 min-w-0 text-xs"><b className="block text-slate-800 break-words leading-tight">{p.nom}</b><span className="text-slate-500">{p.fonction}</span></span>
                <button onClick={() => maj({ equipe: etat.equipe.filter((_, j) => j !== i), equipeConfirmee: false })} aria-label="Retirer" className="p-1.5 rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                <Select value={p.presence} onChange={(e) => maj({ equipe: etat.equipe.map((x, j) => (j === i ? { ...x, presence: e.target.value } : x)), equipeConfirmee: false })} className={`${classeChamp} !py-1.5`} aria-label="Présence">
                  <option value="present">Présent</option><option value="absent">Absent</option><option value="repos">Repos</option><option value="remplacant">Remplaçant</option>
                </Select>
                <input type="time" value={p.debut || ""} onChange={(e) => maj({ equipe: etat.equipe.map((x, j) => (j === i ? { ...x, debut: e.target.value } : x)) })} className={`${classeChamp} !py-1.5 !px-1.5`} aria-label="Début" />
                <input type="time" value={p.fin || ""} onChange={(e) => maj({ equipe: etat.equipe.map((x, j) => (j === i ? { ...x, fin: e.target.value } : x)) })} className={`${classeChamp} !py-1.5 !px-1.5`} aria-label="Fin" />
              </div>
            </div>
          ))}
        </div>
        <Select value="" onChange={(e) => { const p = maintenance.find((x) => x.nom === e.target.value); if (p) maj({ equipe: [...etat.equipe, { nom: p.nom, fonction: p.poste || "", presence: "present", debut: "07:00", fin: "17:00" }], equipeConfirmee: false }); }} className={classeChamp}>
          <option value="">+ Ajouter une personne (maintenance, pneumatique, électricité…)</option>
          {maintenance.filter((p) => !etat.equipe.some((x) => x.nom === p.nom)).map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
        </Select>
        <CaseConfirmation checked={etat.equipeConfirmee} onChange={(v) => maj({ equipeConfirmee: v })} titre="J'ai vérifié les présences une par une" detail={`${presents} présent(s) sur ${etat.equipe.length}`} />
      </Bloc>
      <Bloc Icone={Truck} titre="5. État de chaque matériel" teinte="sarcelle">
        {lignes.map((l) => (
          <div key={l.immat} className={`rounded-2xl border p-2.5 space-y-2 ${l.confirme === true ? "border-emerald-200 bg-emerald-50/50" : l.confirme === false ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2 text-sm">
              <span aria-hidden className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${ETATS[l.ancien]?.couleur || "#94a3b8"}1A`, color: ETATS[l.ancien]?.couleur || "#94a3b8" }}><Truck className="w-4 h-4" /></span>
              <b className="flex-1 min-w-0 break-words">{l.immat}</b>
              <Pastille etat={l.ancien} petit />
            </div>
            {l.depuis && estIndisponible(l.ancien) ? <div className="flex items-center gap-1 text-[11px] text-red-700 font-bold"><Clock className="w-3.5 h-3.5" />Immobilisé : {dureeImmobilisation(l.depuis).libelle}</div> : null}
            <div className="flex items-center gap-2 text-xs">
              <span className="flex-1 text-slate-600 font-semibold">Même état aujourd'hui ?</span>
              <button onClick={() => majLigne(l.immat, { confirme: true })}
                className={`px-3 py-1.5 rounded-xl font-bold border-2 flex items-center gap-1 ${l.confirme === true ? "bg-gradient-to-r from-emerald-600 to-emerald-500 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}><Check className="w-3.5 h-3.5" />Oui</button>
              <button onClick={() => majLigne(l.immat, { confirme: false })}
                className={`px-3 py-1.5 rounded-xl font-bold border-2 flex items-center gap-1 ${l.confirme === false ? "bg-gradient-to-r from-amber-500 to-amber-400 border-amber-500 text-white" : "bg-white border-slate-200 text-slate-700"}`}><X className="w-3.5 h-3.5" />Non</button>
            </div>
            {l.confirme === false && (() => {
              const k = l.immat;
              const possibles = ORDRE_ETATS.filter((e) => e !== l.ancien && e !== "a_confirmer" && !(e === "operationnel" && RETOUR_ATTESTE.includes(l.ancien)));
              return (
                <div className="grid grid-cols-2 gap-1.5">
                  <Select value={l.nouveau} onChange={(e) => majLigne(k, { nouveau: e.target.value })} className={classeChamp}><option value="">Nouvel état…</option>{possibles.map((e) => <option key={e} value={e}>{ETATS[e].nom}</option>)}</Select>
                  <input type="datetime-local" value={l.heure} onChange={(e) => majLigne(k, { heure: e.target.value })} className={classeChamp} />
                  <input value={l.motif} onChange={(e) => majLigne(k, { motif: e.target.value })} placeholder={l.nouveau === "panne" ? "Constat (la fiche panne est créée tout de suite)" : "Motif"} className={`${classeChamp} col-span-2`} />
                  {RETOUR_ATTESTE.includes(l.ancien) && <p className="col-span-2 text-[11px] text-slate-500">Remise en service : par les deux attestations (Tableau de bord), pas par le journal.</p>}
                </div>
              );
            })()}
          </div>
        ))}
        {!lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun matériel affecté à ce site dans les Opérations.</p>}
      </Bloc>
      <Bloc Icone={PenLine} titre="6. Récapitulatif et signature" teinte="vert">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2"><div className="text-[10.5px] font-bold text-ls-blue-700">Matériels</div><div className="text-xl font-black text-ls-blue-800">{lignes.length}</div></div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2"><div className="text-[10.5px] font-bold text-emerald-700">Présents</div><div className="text-xl font-black text-emerald-800">{presents}</div></div>
        </div>
        {ORDRE_ETATS.some((e) => recap[e]) && <div className="flex flex-wrap gap-1.5">{ORDRE_ETATS.filter((e) => recap[e]).map((e) => <span key={e} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2 py-0.5 text-[11px] font-bold text-slate-700"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ETATS[e]?.couleur || "#999" }} />{recap[e]} {ETATS[e]?.nom || e}</span>)}</div>}
        <CaseConfirmation checked={etat.recapLu} onChange={(v) => maj({ recapLu: v })} titre="J'ai relu le récapitulatif" />
        {actuel && <ChampI label="Motif de la correction (nouvelle version)" requis><input value={etat.motifCorrection} onChange={(e) => maj({ motifCorrection: e.target.value })} className={classeChamp} /></ChampI>}
        <SignaturePad value={etat.signature} onChange={(v) => maj({ signature: v })} nom={session.nom} label="Signature du superviseur" />
        {problemes.length > 0 && <p className="flex items-start gap-1.5 text-xs text-red-700 rounded-xl bg-red-50 border border-red-200 px-2.5 py-2"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /><span>{problemes[0]}{problemes.length > 1 ? ` (+${problemes.length - 1})` : ""}</span></p>}
        <button disabled={problemes.length > 0 || !etat.signature || envoi || (actuel && etat.motifCorrection.trim().length < 4)} onClick={signer}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {envoi ? "Envoi…" : "Enregistrer ma journée"}</button>
        {!navigator.onLine && <p className="text-xs text-amber-700">Hors connexion : le brouillon est gardé sur le téléphone ; envoyez-le au retour du réseau.</p>}
      </Bloc>
      {panneACompleter && (
        <Fenetre titre="Panne enregistrée" onClose={() => { setPanneACompleter(null); onBack(); }}>
          <p className="text-sm mb-3">La panne de <b>{panneACompleter.immat}</b> est enregistrée et le matériel est indisponible. Voulez-vous compléter officiellement la fiche de panne maintenant ?</p>
          <button onClick={() => { const p = panneACompleter; setPanneACompleter(null); onPanneCreee?.(p.id); }} className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm mb-2 flex items-center justify-center gap-2"><Stethoscope className="w-4 h-4" />Oui, compléter</button>
          <button onClick={() => { setPanneACompleter(null); onBack(); }} className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm">Plus tard (« diagnostic à compléter »)</button>
        </Fenetre>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Fiche de diagnostic d'une panne (§8)
export function FicheDiagnostic({ entree, onEnregistrer, onAjouterPhoto, onDemanderPieces, onClose }) {
  const [v, setV] = useState({ diag_systeme: "", diag_sous_systeme: "", diag_composant: "", diag_symptome: "", diag_gravite: "", diag_cause: "", diag_action: "",
    immobilise: true, risque_hse: false, survenue_le: "", ...Object.fromEntries(Object.entries(entree).filter(([k]) => k.startsWith("diag_") || ["immobilise", "risque_hse", "survenue_le"].includes(k))) });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const st = statutPhotos(entree);
  return (
    <Fenetre titre={`Fiche panne — ${entree.camion}`} onClose={onClose}>
      {st && st !== "complet" && (
        <div className={`rounded-xl p-2.5 mb-3 text-xs font-bold flex items-center gap-2 ${st === "rouge" ? "bg-red-600 text-white" : st === "regularise" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
          <Camera className="w-4 h-4" /> {LIBELLES_PHOTO[st]}
          {onAjouterPhoto && st !== "regularise" && <label className="ml-auto underline cursor-pointer">Ajouter une photo<input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onAjouterPhoto(entree, e.target.files[0])} /></label>}
        </div>
      )}
      {entree.type !== "panne" && <p className="text-sm text-slate-700 mb-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">{entree.description}</p>}
      {entree.type === "panne" && (<div className="space-y-3 mb-3">
      {entree.description && <div className="flex gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700"><MessageSquare className="w-4 h-4 text-slate-400 shrink-0 mt-px" /><span className="min-w-0 break-words">{entree.description}</span></div>}
      <Bloc Icone={Stethoscope} titre="Diagnostic" teinte="rose">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <ChampI label="Système" Icone={Layers} teinte="bleu"><Select value={v.diag_systeme} onChange={(e) => setV((y) => ({ ...y, diag_systeme: e.target.value, diag_sous_systeme: "" }))} className={classeChamp}><option value="">Choisir…</option>{Object.keys(SYSTEMES).map((k) => <option key={k} value={k}>{NOMS_SYSTEMES[k]}</option>)}</Select></ChampI>
          <ChampI label="Sous-système" Icone={Layers} teinte="indigo"><Select value={v.diag_sous_systeme} onChange={(e) => set("diag_sous_systeme", e.target.value)} className={classeChamp} disabled={!v.diag_systeme}><option value="">Choisir…</option>{(SYSTEMES[v.diag_systeme] || []).map((x) => <option key={x} value={x}>{x}</option>)}</Select></ChampI>
          <ChampI label="Composant" Icone={Wrench} teinte="orange"><input value={v.diag_composant} onChange={(e) => set("diag_composant", e.target.value)} className={classeChamp} /></ChampI>
          <ChampI label="Symptôme" Icone={Activity} teinte="ambre"><input value={v.diag_symptome} onChange={(e) => set("diag_symptome", e.target.value)} className={classeChamp} /></ChampI>
        </div>
        <ChampI label="Gravité" Icone={Siren} teinte="rose">
          <ChoixBoutons options={Object.entries(GRAVITES)} value={v.diag_gravite} onChange={(x) => set("diag_gravite", x)} couleur="orange" colonnes={4} />
        </ChampI>
        <ChampI label="Survenue réelle (si connue)" Icone={CalendarDays} teinte="violet"><input type="datetime-local" value={v.survenue_le ? v.survenue_le.slice(0, 16) : ""} onChange={(e) => set("survenue_le", e.target.value)} className={classeChamp} /></ChampI>
      </Bloc>
      <Bloc Icone={Wrench} titre="Cause et action" teinte="orange">
        <ChampI label="Cause présumée ou confirmée" Icone={FileText} teinte="ambre"><input value={v.diag_cause} onChange={(e) => set("diag_cause", e.target.value)} className={classeChamp} /></ChampI>
        <ChampI label="Action demandée" Icone={ListChecks} teinte="sarcelle"><input value={v.diag_action} onChange={(e) => set("diag_action", e.target.value)} className={classeChamp} /></ChampI>
        <div className="space-y-2">
          <CaseConfirmation checked={!!v.immobilise} onChange={(x) => set("immobilise", x)} titre="Matériel immobilisé" detail="Le matériel ne peut pas travailler" couleur="bleu" />
          <CaseConfirmation checked={!!v.risque_hse} onChange={(x) => set("risque_hse", x)} titre="Risque HSE" detail="Danger pour les personnes ou l'environnement" couleur="bleu" />
        </div>
      </Bloc>
      </div>)}
      {onDemanderPieces && <button onClick={() => onDemanderPieces(entree)} className="w-full mb-2 py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-bold text-sm flex items-center justify-center gap-2"><ShoppingCart className="w-4 h-4" />Demande d'achat pour cette {entree.type === "panne" ? "panne" : "intervention"}</button>}
      {entree.type === "panne" && <button disabled={envoi} onClick={async () => { setEnvoi(true); const ok = await onEnregistrer({ ...entree, ...v, diagnostic_a_completer: !diagnosticComplet(v) }); setEnvoi(false); if (ok) onClose(); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer la fiche"}</button>}
    </Fenetre>
  );
}
