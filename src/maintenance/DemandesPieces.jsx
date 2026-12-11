// =============================================================
// Maintenance V5 — lot M2 : « Demander des pièces » (cahier intégral V5.0, §13 à §16) : formulaire guidé multi-lignes
// (photo et fournisseur par ligne, devis), quatre validations (Superviseur → M. Boris Anoma → Mme Tano → DG), demande
// miroir dans la Caisse, livraison, réception (partielle / non conforme), montage, clôture.
// Logique : functions/shared/maintenance/pieces.js ; écritures : functions/maintenance-pieces.js.
// =============================================================
import { LIEN_ENTRANT } from "../lienEntrant";
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Plus, Camera, Trash2, FileText, Check, X, Undo2, Truck, PackageCheck, Wrench, Loader2, ScanLine, ShoppingCart, MapPin, User, Download } from "lucide-react";
import { EnTeteFiche, EtapeFrise, Frise, HistoriqueFiche, ListeNomsTriee } from "../vuesFiche";
import { EnTetePage, Bandeau, ValeurAjustee, BoutonRetour, ChargementZone } from "../habillage";
import { Send, Save, ClipboardList, Users, Siren, Lock, ArrowRight, Calendar, Tag, Layers, XCircle, Ban, CircleDollarSign } from "lucide-react";
import { BookOpen, Info, Hammer, BatteryCharging, CircleDot, Droplets, Hourglass, ChevronDown, Circle } from "lucide-react";
import { Settings, Factory, Zap, CheckCircle2, CloudUpload, Handshake, Minus, ChevronRight, Pencil, CalendarDays, CreditCard, ScanBarcode, ShieldCheck, BadgeCheck, Link2, Barcode, Coins, Clock, SquarePen, Paperclip } from "lucide-react";
import { Ticket, Hash, Store, Package, ListChecks, History, Wallet, Smartphone, AlertTriangle } from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure, FriseCompacte } from "../caisse/ui";
import { compresserImage, envoyerPhotoCaisse, envoyerProforma, suivrePersonnel } from "../caisse/caisse-service";
import { personnesOps, estChauffeur } from "../../functions/shared/operations/index.js";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { ENGINS, FAMILLES as FAMILLES_ENGINS, getEngin } from "../data/parc";
import Scanner, { lireQr } from "../qr/Scanner";
import { SYSTEMES } from "../../functions/shared/maintenance/etats.js";
import {
  lignesARegulariser, ecartsOuverts, etapesPour, etapesDe, TYPES_DEMANDE, MODES_REGLEMENT, estModeWave, estPrestation,
  ORIGINES, NATURES, URGENCES, UNITES, FAMILLES_PIECES, ETAPES, STATUTS, libelleStatut, CATEGORIES_DEMANDE, categorieDemande, peutDecider, controlerSoumission, doublonsPieces,
  totalLigne, totalDemande, estOuverte, visasValables, devisFourni, nettoyerLigne, chauffeursDe,
  stockDisponible, reachats, reachatRecent, troisiemeAchat, texteReachat, refExigee, libelleMateriel, materielsDe,
} from "../../functions/shared/maintenance/pieces.js";
import { HORS_SITE, superviseursPour } from "../../functions/shared/operations/index.js";
import { commandeMnt } from "./maintenance-service";
import { exporterFiche } from "../FicheActivite";
import { Referentiel, FicheArticle, ChoixArticle, EditeurArticle, PastilleArticle, useArticles, useGabarits, useMateriels, materielPour, PastilleCompat, EditeurCompat } from "./Articles";
import { articlePourLigne, refPrincipale, peutValiderArticle, manquesValidation, STATUTS_ARTICLE } from "../../functions/shared/maintenance/articles.js";
import { compatibiliteEtendue, niveauConfirme } from "../../functions/shared/maintenance/compatibilites.js";
import { SelecteurTicket, FicheTicket } from "./Tickets";
import { useConfigAchats } from "./PiecesDirection";
import {
  disponibilites, transfertsPossibles, posesRapprochees, textePoseRapprochee, quantitesLigne, finGarantie, ETATS_DEPOSEE, RESULTATS_TEST, DECISIONS_ECART,
} from "../../functions/shared/maintenance/stock-pose.js";
import { MOTIFS_SANS_TICKET, instantaneTicket, divergencesTicket, ticketExige, origineDuTicket, resumeTicket, nettoyerMotifSansTicket, ORIGINES_ENTRETIEN } from "../../functions/shared/maintenance/tickets.js";
import { ficheDemandeAchat } from "../fiches";
import EncadreRefus from "../EncadreRefus";
import { immatSousTraitant } from "../../functions/shared/operations/index.js";
import { EncadreAValider, EncadreEnAttente, BoutonDecision } from "../EncadreValidation";
import { corrigerChamps } from "../correction.js";
import { NATURES_JUSTIFICATIF } from "../../functions/shared/caisse/transitions.js";

import IconeWave from "../IconeWave";

const Pastille = ({ d }) => (
  <span className="inline-block max-w-full px-2.5 py-0.5 rounded-xl text-[11px] font-bold leading-snug mot-entier shadow-sm" style={{ background: STATUTS[d.statut]?.couleur || "#999", color: d.statut === "a_valider" ? "#3D2E00" : "#fff" }}>{libelleStatut(d)}</span>
);
async function lancer(onToast, type, data, message, onErreur) {
  try { const r = await commandeMnt(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); onErreur?.(messageErreur(e)); return false; }
}
/** Icône d'une ligne de la carte d'après la désignation ou la famille */
function IconeLigne({ l }) {
  const t = `${l?.designation || ""} ${l?.famille || ""}`;
  const I = /batter/i.test(t) ? BatteryCharging : /outil|soud|prestation|main/i.test(t) ? Wrench : /pneu/i.test(t) ? CircleDot : /filtre|huile|lubrif/i.test(t) ? Droplets : Package;
  return <I className="w-3.5 h-3.5" />;
}
const SOUS_ETAPE = { superviseur: "Visa du site", technique: "Contrôle technique", administratif: "Contrôle administratif et financier", direction: "Accord final" };
const TITRE_ETAPE = { superviseur: "Superviseur", technique: "M. Boris", administratif: "RAF", direction: "Direction" };
/**
 * Carte d'une demande d'achat, v379 (maquettes de David du 11/12/2026) : camion et immatriculation, urgence, montant en
 * tuile, n° • site • lignes, chauffeur(s) (liste repliable au-delà d'un), qui doit agir, lignes, visas en tuiles reliées.
 */
function CarteAchat({ d, session, onOuvrir }) {
  const aMoi = peutDecider(d, session);
  const couleur = STATUTS[d.statut]?.couleur || "#999";
  const etapes = ETAPES.filter((e) => etapesDe(d).includes(e.niveau));
  const valides = new Set(visasValables(d).map((v) => v.etape));
  const enCours = d.statut === "a_valider" ? ETAPES.find((e) => e.niveau === d.etape) : null;
  const chauffeurs = chauffeursDe(d);
  const nbLignes = d.lignes?.length || 0;
  const montrerVisas = etapes.length > 0 && ["a_valider", "approuvee", "commandee", "en_livraison", "recue_partielle", "recue", "montee", "cloturee"].includes(d.statut);
  const premiere = d.lignes?.[0];
  const ouvrir = (ev) => { if (ev.target.closest("details")) return; onOuvrir(); };
  return (
    <div role="button" tabIndex={0} onClick={ouvrir} onKeyDown={(ev) => { if (ev.key === "Enter") onOuvrir(); }} style={{ borderLeftColor: couleur }}
      className={`w-full text-left cursor-pointer rounded-2xl bg-white shadow-sm hover:shadow-md transition-shadow border border-l-[5px] ${aMoi ? "border-emerald-500 ring-2 ring-emerald-100" : "border-slate-200"}`}>
      <div className="p-3 space-y-1.5">
        {aMoi && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-black"><Check className="w-3.5 h-3.5" strokeWidth={3} />À vous de valider</span>}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex items-start gap-2">
            <span aria-hidden className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 text-lg">{estPrestation(d) ? "🛠" : "🚚"}</span>
            <div className="min-w-0">
              <div className="font-black text-base text-[#0B1E45] leading-tight mot-entier">{libelleMateriel(d)}{d.urgence !== "normale" ? <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[11px] align-middle"><AlertTriangle className="w-3 h-3" />{URGENCES[d.urgence]}</span> : null}</div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 whitespace-nowrap"><FileText className="w-3.5 h-3.5 text-slate-400" />{d.id}</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap"><MapPin className="w-3.5 h-3.5 text-slate-400" />{d.site}</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap"><Layers className="w-3.5 h-3.5 text-slate-400" />{nbLignes} ligne{nbLignes > 1 ? "s" : ""}</span>
              </div>
            </div>
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 text-lg font-black text-[#0B1E45] whitespace-nowrap font-chiffres"><Coins className="w-4 h-4 text-ls-blue-800" />{formatF(totalDemande(d))}</span>
        </div>
        {chauffeurs.length > 1 ? (
          <details className="text-xs group">
            <summary className="list-none cursor-pointer inline-flex items-center gap-1 text-slate-700"><User className="w-3.5 h-3.5 text-slate-500" /><b>Chauffeurs ({chauffeurs.length})</b><ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" /></summary>
            <p className="mt-1 text-slate-700 mot-entier">{chauffeurs.join(", ")}.</p>
          </details>
        ) : (
          <div className="flex items-center gap-1 text-xs text-slate-700"><User className="w-3.5 h-3.5 text-slate-500 shrink-0" /><span className="mot-entier">Chauffeur : {d.chauffeur ? <b>{d.chauffeur}</b> : <span className="text-slate-400 italic">non renseigné</span>}</span></div>
        )}
        <div><Pastille d={d} /></div>
        {premiere && (
          <div className="flex items-center gap-1.5 text-xs text-slate-700 min-w-0">
            <span className="w-5 h-5 rounded-md bg-ls-blue-50 text-ls-blue-800 flex items-center justify-center shrink-0"><IconeLigne l={premiere} /></span>
            <span className="truncate">{d.lignes.slice(0, 3).map((l) => `${l.qte} × ${l.designation}`).join(" · ")}{nbLignes > 3 ? " …" : ""}</span>
          </div>
        )}
        {montrerVisas && <FriseCompacte IconeEnCours={Hourglass} etapes={etapes.map((e) => {
          const etat = valides.has(e.niveau) ? "fait" : enCours?.niveau === e.niveau ? "encours" : "attente";
          return { titre: TITRE_ETAPE[e.cle] || e.label, sous: { fait: "Validé", encours: "En cours", attente: "En attente" }[etat], etat };
        })} />}
        {enCours && !aMoi && <div className="flex items-center gap-1 text-xs font-bold text-amber-800"><Info className="w-3.5 h-3.5 shrink-0" /><span className="mot-entier">En attente de : {enCours.label}{d.etape === 1 && d.superviseur?.nom ? ` (${d.superviseur.nom})` : ""}</span></div>}
        {d.troisiemeAchat && <div className="text-xs font-bold text-red-700">⚠ 3e achat de cette pièce</div>}
      </div>
    </div>
  );
}

export function useDemandesPieces() {
  const [l, setL] = useState(null);
  useEffect(() => onSnapshot(collection(db, "mnt_demandes"), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([])), []);
  return l;
}
function useReferentiel(nom, champ) {
  const [v, setV] = useState([]);
  useEffect(() => onSnapshot(doc(db, "mnt_referentiels", nom), (s) => setV(s.data()?.[champ] || []), () => setV([])), [nom, champ]);
  return v;
}

// ---------------------------------------------------------------- Liste
/** Teinte claire opaque d'une couleur (mélange avec du blanc), pour les dégradés posés sur fond bleu */
const teinteClaire = (hex, p) => { const n = parseInt(String(hex).slice(1), 16); const m = (v) => Math.round(255 - (255 - v) * p); return `rgb(${m(n >> 16)}, ${m((n >> 8) & 255)}, ${m(n & 255)})`; };
const ICONES_CATEGORIES = { a_valider: Check, a_corriger: SquarePen, a_payer: CreditCard, en_cours: Clock, terminees: CheckCircle2, refusees: XCircle };
export function DemandesPieces({ session, cfgOps, sites, entries, stock = [], preset, ouvrir, onBack, onToast }) {
  const demandes = useDemandesPieces();
  const articles = useArticles();
  const { gabarits } = useGabarits();
  const materiels = useMateriels();
  const [onglet, setOnglet] = useVuePersistante("mnt-demandes", "moi");
  // Bouton d'état choisi (demande de David du 13/11/2026) : la liste ne montre que ses demandes
  const [etat, setEtat] = useState("");
  // Deux options séparées (note du SAF du 20/10/2026) : achats de pièces / règlements de prestations
  const [type, setType] = useState(preset?.typeDemande === "prestation" ? "prestation" : "pieces");
  const [form, setForm] = useState(preset ? { ...preset } : null);
  // Lien direct vers une demande (« /?module=maintenance&vue=pieces&pdr=PDR-… », depuis la fiche Caisse)
  const [ouverte, setOuverte] = useState(() => ouvrir || LIEN_ENTRANT.get("pdr"));
  const [referentiel, setReferentiel] = useState(false);
  if (demandes === null) return <ChargementZone />;
  const tous = demandes;
  const duType = (t) => tous.filter((d) => (estPrestation(d) ? "prestation" : "pieces") === t);
  const compteurs = (t) => { const l = duType(t); return { aMoi: l.filter((d) => peutDecider(d, session)).length, enCours: l.filter((d) => !["cloturee", "annulee", "refusee", "brouillon"].includes(d.statut) && !d.paiement).length,
    payees: l.filter((d) => d.paiement).length }; };
  const demandesType = duType(type);
  const aMoi = demandesType.filter((d) => peutDecider(d, session));
  // Urgentes et critiques d'abord (même circuit complet, sans plafond : réponse de David du 17/10/2026)
  const rangUrgence = (d) => ({ critique: 0, urgente: 1 }[d.urgence] ?? 2);
  const base = onglet === "mes" ? demandesType.filter((d) => d.demandeur?.uid === session.uid) : demandesType;
  const parEtat = (k) => base.filter((d) => categorieDemande(d) === k);
  const liste = (onglet === "moi" ? aMoi : etat ? parEtat(etat) : base)
    // SAF, 23/10/2026 : la plus récente d'abord (date de création) ; à valider par moi : urgences d'abord
    .sort((a, b) => (onglet === "moi" ? rangUrgence(a) - rangUrgence(b) : 0) || (b.creeLe || b.soumiseLe || b.at || 0) - (a.creeLe || a.soumiseLe || a.at || 0));
  const fiche = ouverte && demandes.find((d) => d.id === ouverte);
  if (referentiel) return <Referentiel session={session} cfgOps={cfgOps} stock={stock} demandes={demandes} onToast={onToast} onBack={() => setReferentiel(false)} />;
  if (form) return <FormulairePieces initial={form} session={session} cfgOps={cfgOps} sites={sites} entries={entries} stock={stock} demandes={demandes} articles={articles || []} gabarits={gabarits} fichesTech={materiels} onToast={onToast} onClose={(id) => { setForm(null); if (id) setOuverte(id); }} />;
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      {/* Habillage v340 (maquette transmise par David le 23/11/2026) : bandeau au camion, boutons larges, tuiles d'état en couleur (mêmes données et filtres) */}
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <section className="relative rounded-3xl overflow-hidden shadow-lg bg-gradient-to-r from-ls-blue-800 via-ls-blue-700 to-ls-blue-600 text-white">
        <img src="/camion-entete.jpg" alt="" aria-hidden className="pointer-events-none absolute right-0 top-0 h-full w-auto max-w-[50%] object-cover object-left opacity-80 [mask-image:linear-gradient(to_right,transparent,black_60%)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_60%)]" />
        <svg aria-hidden viewBox="0 0 160 60" preserveAspectRatio="none" className="absolute right-0 bottom-0 w-32 h-9">
          <defs><linearGradient id="liste-vague" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FF9A3C" stopOpacity="0" /><stop offset="0.35" stopColor="#FF8A2B" /><stop offset="1" stopColor="#F57A1C" /></linearGradient></defs>
          <path d="M0 60 C55 58 115 42 160 6 L160 60 Z" fill="url(#liste-vague)" />
        </svg>
        <div className="relative flex items-center gap-3 px-4 py-4 min-h-[96px]">
          <span className="w-14 h-14 rounded-2xl bg-white shadow-md flex items-center justify-center shrink-0"><PanierCouleur trait="#F57A1C" /></span>
          <span aria-hidden className="w-px self-stretch bg-white/25 shrink-0" />
          <div className="min-w-0 [text-shadow:0_1px_6px_rgba(11,30,69,0.6)]">
            <h2 className="text-xl font-black leading-tight">Demandes d'achat</h2>
            <p className="text-xs text-white/90">Pièces, pneus, consommables, outillage</p>
          </div>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setReferentiel(true)} title="Référentiel des pièces" className="py-3 px-2 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0B1E45] text-sm font-black flex items-center justify-center gap-2 shadow-sm"><BookOpen className="w-5 h-5 shrink-0" />Référentiel</button>
        <button type="button" onClick={() => setForm({ typeDemande: "pieces" })} className="py-3 px-2 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-400 hover:from-ls-orange-600 text-white text-[13px] font-black flex items-center justify-center gap-1.5 shadow-md whitespace-nowrap"><Plus className="w-5 h-5 shrink-0" />Nouvelle demande</button>
      </div>
      <div className="flex items-center gap-2.5 rounded-2xl bg-amber-50 border border-amber-200 border-l-4 border-l-ls-orange-500 px-3 py-2.5">
        <span className="w-7 h-7 rounded-full border-2 border-ls-orange-400 text-ls-orange-500 flex items-center justify-center shrink-0"><Info className="w-4 h-4" /></span>
        <p className="text-xs text-amber-900 flex-1 min-w-0">Main-d'œuvre, lavage, prestations externes : demande dans la <b>Caisse</b> (service Maintenance, « Prestation de service »).</p>
      </div>
      {duType("prestation").length > 0 && <div className="grid grid-cols-2 gap-2">
        {[["pieces", Wrench, "Achats de pièces", "bleu", "#2E78D0"], ["prestation", Hammer, "Anciennes prestations", "violet", "#8B5CF6"]].map(([k, I, l, t, c0]) => { const c = compteurs(k); const actif = type === k; return (
          <button key={k} type="button" onClick={() => setType(k)} aria-pressed={actif}
            className={`relative text-left rounded-2xl p-3 pr-8 shadow-sm border min-w-0 ${actif ? "border-ls-blue-300 ring-2 ring-ls-blue-100" : "border-slate-100"}`}
            style={{ background: `linear-gradient(160deg, #ffffff 50%, ${teinteClaire(c0, 0.18)} 100%)` }}>
            <span className="flex items-center gap-2">
              <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${TEINTE[t]}`}><I className="w-4 h-4" /></span>
              <span className="min-w-0 text-[13px] font-black text-[#0B1E45] leading-tight">{l}</span>
            </span>
            <span className="block text-[10.5px] text-slate-500 leading-snug mt-1.5">À moi <b className="text-slate-800">{c.aMoi}</b> · En cours <b className="text-slate-800">{c.enCours}</b> · Payées</span>
            <span className="block font-chiffres text-2xl font-black text-[#0B1E45] leading-tight">{c.payees}</span>
            <span aria-hidden className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white shadow flex items-center justify-center"><ChevronRight className="w-3.5 h-3.5 text-[#0B1E45]" /></span>
          </button>
        ); })}
      </div>}
      <section className="rounded-3xl bg-gradient-to-br from-ls-blue-800 via-ls-blue-700 to-ls-blue-600 p-3 space-y-3 shadow-lg">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white/10 border border-white/15">
          {[["moi", "À approuver", aMoi.length], ["mes", "Mes demandes", null], ["toutes", "Toutes", null]].map(([k, l, n]) => (
            <button key={k} type="button" onClick={() => setOnglet(k)} aria-pressed={onglet === k} className={`px-1 py-2 rounded-full text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 whitespace-nowrap ${onglet === k ? "bg-white text-[#0B1E45] shadow" : "text-white/90 hover:bg-white/10"}`}>
              {l}{n != null && <span className={`min-w-[20px] px-1.5 rounded-full text-[11px] font-chiffres ${n ? "bg-ls-orange-500 text-white" : onglet === k ? "bg-slate-100 text-slate-500" : "bg-white/20"}`}>{n}</span>}
            </button>
          ))}
        </div>
        {/* Six boutons disjoints : chacun n'ouvre que ses demandes (dans « Mes demandes » ou dans « Toutes ») */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {CATEGORIES_DEMANDE.map(([k, l, couleur, sous]) => {
            const actif = onglet !== "moi" && etat === k;
            const I = ICONES_CATEGORIES[k] || ListChecks;
            return (
              <button key={k} type="button" onClick={() => { if (onglet === "moi") setOnglet("toutes"); setEtat(actif ? "" : k); }} aria-pressed={actif}
                className={`relative text-left rounded-2xl p-2.5 pr-7 min-w-0 min-h-[92px] flex items-center gap-2 shadow-sm border-2 ${actif ? "" : "border-transparent"}`}
                style={{ background: `linear-gradient(135deg, #ffffff 45%, ${teinteClaire(couleur, 0.3)} 100%)`, ...(actif ? { borderColor: couleur } : {}) }}>
                <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: teinteClaire(couleur, 0.2) }}>
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-white" style={{ background: couleur }}><I className="w-3.5 h-3.5" strokeWidth={3} /></span>
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-black text-[#0B1E45] leading-tight">{l}</span>
                  <span className="block font-chiffres text-2xl font-black text-[#0B1E45] leading-tight">{parEtat(k).length}</span>
                  {sous && <span className="block text-[10.5px] text-slate-600 leading-tight">{sous[0].toUpperCase() + sous.slice(1)}</span>}
                </span>
                <span aria-hidden className="absolute right-2 top-2 w-5 h-5 rounded-full bg-white shadow flex items-center justify-center"><ChevronRight className="w-3 h-3 text-[#0B1E45]" /></span>
              </button>
            );
          })}
        </div>
      </section>
      <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500" />{onglet === "moi" ? "À approuver par moi" : onglet === "mes" ? "Mes demandes" : "Toutes les demandes"}{onglet !== "moi" && etat ? ` · ${CATEGORIES_DEMANDE.find(([k]) => k === etat)?.[1]}` : ""}<span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">{liste.length}</span>
        {onglet !== "moi" && etat && <button onClick={() => setEtat("")} className="ml-auto normal-case tracking-normal px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-bold">Tout afficher</button>}</div>
      <div className="space-y-2">
        {liste.map((d) => <CarteAchat key={d.id} d={d} session={session} onOuvrir={() => setOuverte(d.id)} />)}
        {!liste.length && <p className="text-sm text-slate-500 bg-white rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center">{onglet === "moi" ? "Rien à valider pour vous en ce moment." : "Aucune demande."}</p>}
      </div>
      {fiche && <FichePieces d={fiche} entries={entries} sites={sites} session={session} cfgOps={cfgOps} articles={articles || []} gabarits={gabarits} materiels={materiels} stock={stock} demandes={demandes} onToast={onToast} onModifier={() => { setForm(fiche); setOuverte(null); }} onClose={() => setOuverte(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Fiche article d'une ligne (lot P1)
function FicheDeLaLigne({ l, articles, materiel, onChoisir, onRetirer, onVoir, onConfirmer }) {
  const a = l.articleId ? articles.find((x) => x.id === l.articleId) : null;
  const auto = !l.articleId ? articlePourLigne(l, articles) : null;
  const c = (a || auto) && materiel ? compatibiliteEtendue(a || auto, materiel, articles) : null;
  return (
    <div className="space-y-2.5">
      {c && <div className="flex items-center gap-2 flex-wrap text-xs"><PastilleCompat c={c} /><span className={c.niveau === "incompatible" ? "text-red-800 font-bold" : "text-slate-600"}>{c.raison}</span>
        {onConfirmer && !niveauConfirme(c.niveau) && c.niveau !== "incompatible" && <button type="button" onClick={() => onConfirmer(a || auto)} className="px-2 py-0.5 rounded bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold">Confirmer pour {materiel.modele || materiel.id}</button>}</div>}
      {a ? (
        <div className="flex items-center gap-2 flex-wrap rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm">
          <button type="button" onClick={() => onVoir(a)} className="font-mono font-bold text-ls-blue-700 underline">{a.code}</button><PastilleArticle a={a} />
          {a.statut === "a_valider" && <span className="text-xs text-amber-800">à valider avant le visa technique</span>}
          <button type="button" onClick={onRetirer} className="ml-auto text-xs text-slate-500 underline">retirer</button>
        </div>
      ) : (
        <div className="flex gap-2.5 rounded-2xl bg-ls-blue-50/70 border border-ls-blue-100 px-3 py-2.5 text-xs text-slate-700">
          <Info aria-hidden className="w-4 h-4 text-ls-blue-600 shrink-0 mt-px" />
          <span>{auto ? <>Fiche trouvée par la référence : <b className="font-mono">{auto.code}</b> (rattachée à la soumission).</> : "Sans fiche : une fiche provisoire sera créée à la soumission (validée par M. Boris Anoma avant son visa)."}</span>
        </div>
      )}
      <button type="button" onClick={onChoisir} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 text-white font-black text-sm shadow-md flex items-center justify-center gap-2.5">
        <Layers className="w-4 h-4" />{a ? "Changer de fiche" : "Choisir dans le référentiel"}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- Habillage du formulaire (v339, maquette transmise par David le 23/11/2026)
// Uniquement l'apparence : mêmes champs, mêmes contrôles, mêmes commandes.
const classeA = "w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none";
/** Carte de section : grande pastille de couleur, titre, sous-titre */
/** v386 : informations d'une ligne en tuiles (icône ronde, libellé, valeur), 2 par rangée, séparées d'un trait */
function TuilesInfosLigne({ items }) {
  const l = items.filter(Boolean);
  if (!l.length) return null;
  // une seule colonne sur les petits téléphones ; la fiche de la pièce (code + état) prend toute la largeur
  return (
    <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
      {l.map(([Ic, teinte, lib, val, large], k) => (
        <div key={lib} className={`min-w-0 rounded-xl bg-slate-50 border border-slate-100 flex items-center gap-2 px-2 py-1.5 ${large || (k === l.length - 1 && k % 2 === 0) ? "min-[360px]:col-span-2" : ""}`}>
          <span aria-hidden className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${teinte}`}><Ic className="w-3.5 h-3.5" /></span>
          <div className="min-w-0 flex-1"><div className="text-[10.5px] font-semibold text-slate-500 leading-tight">{lib}</div><div className="text-[12.5px] font-black text-slate-900 leading-snug mot-entier">{val}</div></div>
        </div>
      ))}
    </div>
  );
}

const COMPAT_COURT = {
  confirmee: ["Confirmée", "bg-emerald-50 text-emerald-800 border-emerald-100", CheckCircle2],
  equivalence: ["Par équivalence validée", "bg-sky-50 text-sky-800 border-sky-100", CheckCircle2],
  a_confirmer: ["À confirmer", "bg-amber-50 text-amber-900 border-amber-200", Hourglass],
  a_verifier: ["Version du matériel à vérifier", "bg-orange-50 text-orange-800 border-orange-200", AlertTriangle],
  inconnue: ["Non renseignée", "bg-slate-50 text-slate-700 border-slate-200", Info],
  incompatible: ["Incompatible", "bg-red-50 text-red-800 border-red-200", XCircle],
};
/** v386 : compatibilité en bandeau de couleur, puis la règle appliquée */
function BandeauCompat({ c, action }) {
  const [lib, cls, Ic] = COMPAT_COURT[c.niveau] || [c.niveau, "bg-slate-50 text-slate-700 border-slate-200", Info];
  return (
    <div className="space-y-1">
      <div className={`rounded-xl border px-2.5 py-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 ${cls}`}>
        <Ic className="w-4 h-4 shrink-0" /><span className="flex-1 min-w-0 text-[12.5px] font-black mot-entier">Compatibilité : {lib}</span>{action}
      </div>
      {c.raison && <div className="flex items-start gap-1.5 px-1 text-[11.5px] text-slate-600"><ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-px text-slate-700" /><span className="min-w-0">{c.raison}</span></div>}
    </div>
  );
}

const QUANTITES_LIGNE = [
  ["demandee", "Demandé", "bg-ls-blue-50 text-ls-blue-800", ClipboardList], ["commandee", "Commandé", "bg-sky-50 text-sky-800", ShoppingCart],
  ["recue", "Reçu", "bg-emerald-50 text-emerald-800", Package], ["refusee", "Refusé", "bg-red-50 text-red-700", XCircle],
  ["reservee", "Réservé", "bg-amber-50 text-amber-800", Lock], ["posee", "Posé", "bg-violet-50 text-violet-800", Wrench], ["abandonnee", "Abandonné", "bg-slate-100 text-slate-600", Ban],
];
/** v386 : quantités en tuiles (Demandé, Reçu, Posé toujours ; les autres seulement si non nulles) */
function TuilesQuantites({ q }) {
  const l = QUANTITES_LIGNE.filter(([k, lib]) => q[k] || ["Demandé", "Reçu", "Posé"].includes(lib));
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(4.6rem,1fr))] gap-1.5">
      {l.map(([k, lib, cls, Ic]) => (
        <div key={k} className={`min-w-0 rounded-xl px-2 py-1.5 flex items-center gap-1.5 ${cls}`}>
          <span aria-hidden className="hidden min-[360px]:flex w-6 h-6 rounded-full bg-white/80 items-center justify-center shrink-0"><Ic className="w-3.5 h-3.5" /></span>
          <div className="min-w-0"><div className="text-[10px] font-bold leading-tight">{lib}</div><div className="font-chiffres text-[14px] font-black leading-tight">{q[k] || 0}</div></div>
        </div>
      ))}
    </div>
  );
}

/** v386 : circuit de validation en tuiles (maquette de David) : n° et icône d'état, rôle, nom du signataire, date, note, pastille d'état */
function VisasDemande({ d, valables }) {
  const version = d.version || 1;
  const liste = ETAPES.filter((e) => etapesDe(d).includes(e.niveau));
  const TONS = {
    fait: ["Validé", "border-l-emerald-500", "bg-emerald-100 text-emerald-700", "bg-emerald-600 text-white", Check],
    encours: ["En attente", "border-l-amber-400", "bg-amber-100 text-amber-700 ring-4 ring-amber-50", "bg-amber-400 text-[#3D2E00]", Hourglass],
    refuse: ["Refusé", "border-l-red-500", "bg-red-100 text-red-700", "bg-red-600 text-white", XCircle],
    attente: ["À venir", "border-l-slate-200", "bg-slate-100 text-slate-400", "bg-slate-100 text-slate-500", Circle],
  };
  return (
    <ol className="space-y-2">
      {liste.map((e, k) => {
        const v = valables.find((x) => x.etape === e.niveau);
        const r = !v ? (d.visas || []).filter((x) => x.etape === e.niveau && x.version === version && x.decision !== "valider").pop() : null;
        const courant = d.statut === "a_valider" && d.etape === e.niveau;
        const etat = v ? "fait" : r && ["refusee", "renvoyee"].includes(d.statut) ? "refuse" : courant ? "encours" : "attente";
        const [libEtat, bord, rond, pastille, Ic] = TONS[etat];
        const [, nomEtape, role] = String(e.label).match(/^(.*?)\s*\((.*)\)$/) || [null, e.label, e.qui === "superviseur" ? "Superviseur du site" : ""];
        const qui = v?.par?.nom || r?.par?.nom || (e.qui === "superviseur" && d.superviseur?.nom) || nomEtape;
        const quand = (v || r)?.at;
        const note = (v || r)?.note;
        return (
          <li key={e.niveau} className={`rounded-xl border border-slate-100 border-l-4 ${bord} bg-white shadow-sm flex items-center gap-2.5 px-2.5 py-2`}>
            <span className={`relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${rond}`}>
              <Ic className="w-4 h-4" />
              <span className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-[#0B1E45] text-white text-[9.5px] font-black flex items-center justify-center ring-2 ring-white">{k + 1}</span>
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-[10.5px] font-semibold text-slate-500 leading-tight mot-entier">Visa {k + 1}{role ? ` · ${role.charAt(0).toUpperCase()}${role.slice(1)}` : ""}</div>
              <div className="text-[13px] font-black text-[#0B1E45] leading-snug mot-entier">{qui}</div>
              {(quand || etat === "encours") && <div className="text-[11px] text-slate-600 leading-snug">{quand ? formatDateHeure(quand) : "Visa attendu"}</div>}
              {note && <div className="text-[11px] italic text-slate-600 leading-snug">« {note} »</div>}
            </div>
            <span className={`shrink-0 self-start px-2 py-0.5 rounded-full text-[10.5px] font-bold whitespace-nowrap ${pastille}`}>{libEtat}</span>
          </li>
        );
      })}
    </ol>
  );
}

function BlocA({ titre, sous, Icone, teinte = "bleu", accent = false, action = null, className = "", children }) {
  return (
    <section className={`bg-white rounded-3xl border border-slate-100 shadow-[0_4px_18px_rgba(15,40,90,0.08)] p-4 space-y-3 ${accent ? "border-l-4 border-l-ls-orange-500" : ""} ${className}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${TEINTE[teinte]}`}><Icone className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-black text-[#0B1E45] leading-tight mot-entier">{titre}</h3>
          {sous && <p className="text-xs text-slate-500 leading-snug">{sous}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
/** Champ avec icône devant le libellé ; `div` quand le contenu porte des boutons (pas de <label> autour) */
function ChampA({ label, Icone, requis, sous, div = false, children, className = "" }) {
  const Balise = div ? "div" : "label";
  return (
    <Balise className={`block space-y-1.5 min-w-0 ${className}`}>
      <span className="flex items-start gap-1.5 text-xs font-black text-[#0B1E45] leading-tight">
        {Icone && <Icone aria-hidden className="w-3.5 h-3.5 shrink-0" />}
        <span className="min-w-0">{label}{requis && <span className="text-red-600"> *</span>}{sous && <span className="block text-[11px] font-medium text-slate-500 mt-0.5">{sous}</span>}</span>
      </span>
      {children}
    </Balise>
  );
}
const ICONES_ETAPES = { superviseur: User, technique: Settings, administratif: Users, direction: ShieldCheck };
/** Étapes du circuit : nom et rôle séparés (« M. Boris Anoma (contrôle technique) ») */
function tuilesDuCircuit(etapes, superviseur) {
  return ETAPES.filter((e) => etapes.includes(e.niveau)).map((e) => {
    if (e.qui === "superviseur") return { Icone: User, nom: superviseur?.nom || "Superviseur", role: superviseur ? "Superviseur (niveau 1)" : "À choisir" };
    const [, nom = e.label, role = ""] = e.label.match(/^(.*?) \((.*)\)$/) || [];
    return { Icone: ICONES_ETAPES[e.cle] || BadgeCheck, nom, role: role ? role[0].toUpperCase() + role.slice(1) : "" };
  });
}
/** Tuiles du circuit reliées par des flèches, toutes de même largeur : deux par ligne sur téléphone, trois sur ordinateur */
function GrilleCircuit({ tuiles, parLigne, className }) {
  const cols = Math.min(tuiles.length, parLigne);
  const items = [];
  tuiles.forEach((t, k) => {
    if (k % cols !== 0) items.push(<ArrowRight key={`f${k}`} aria-hidden className="w-4 h-4 text-slate-500 shrink-0 self-center" />);
    const seule = k === tuiles.length - 1 && k % cols === 0 && cols > 1;
    items.push(
      <div key={k} style={seule ? { gridColumn: "1 / -1", justifySelf: "center", width: `calc((100% - ${(cols - 1) * 28}px) / ${cols})` } : undefined}
        className={`min-h-[76px] rounded-2xl border px-2 py-2 flex flex-col items-center justify-center text-center gap-1 ${t.actif ? "bg-ls-blue-50 border-ls-blue-100" : "bg-white border-slate-100 shadow-sm"}`}>
        <t.Icone aria-hidden className="w-5 h-5 text-ls-blue-600 shrink-0" />
        <span className="text-xs font-black text-[#0B1E45] leading-tight">{t.nom}</span>
        {t.role && <span className="text-[10.5px] text-slate-500 leading-tight">{t.role}</span>}
      </div>,
    );
  });
  return <div className={`gap-x-1.5 gap-y-2 ${className}`} style={{ gridTemplateColumns: Array(cols).fill("minmax(0,1fr)").join(" auto ") }}>{items}</div>;
}
function TuilesCircuit({ tuiles }) {
  return <><GrilleCircuit tuiles={tuiles} parLigne={2} className="grid sm:hidden" /><GrilleCircuit tuiles={tuiles} parLigne={3} className="hidden sm:grid" /></>;
}
/** Panier blanc aux roues orange (bandeau de la demande) */
function PanierCouleur({ trait = "#fff" }) {
  return (
    <svg viewBox="0 0 48 48" className="w-10 h-10" aria-hidden>
      <g transform="translate(1.2 -0.6)">
        <path d="M5 9h5.5l4.5 21h21.5l4-14.5H13" fill="none" stroke={trait} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="18.5" cy="37.5" r="3.7" fill="#FF9A3C" /><circle cx="33" cy="37.5" r="3.7" fill="#FF9A3C" />
      </g>
    </svg>
  );
}
const URGENCES_A = {
  normale: { I: CheckCircle2, on: "border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-100", off: "border-emerald-100 bg-emerald-50/40 text-emerald-800", plein: "bg-emerald-600", ic: "text-emerald-600" },
  urgente: { I: Zap, on: "border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-100", off: "border-amber-100 bg-amber-50/50 text-amber-900", plein: "bg-amber-500", ic: "text-amber-500" },
  critique: { I: AlertTriangle, on: "border-red-500 bg-red-50 text-red-800 ring-2 ring-red-100", off: "border-red-100 bg-red-50/50 text-red-800", plein: "bg-red-600", ic: "text-red-600" },
};

// ---------------------------------------------------------------- Formulaire (§13)
const ligneVide = (presta = false) => ({ famille: presta ? "prestation" : "", sousSysteme: "", composant: "", designation: "", ref: "", marque: "", unite: presta ? "forfait" : "pièce", qte: 1, pu: "", fournisseur: "", photos: [], motifMalgreStock: "" });
/** Constructeur = premier mot de la marque du registre ; modèle = la marque complète (ex. SINOTRUCK / SINOTRUCK HOWO 8X4) */
const constructeur = (e) => String(e?.marque || "").split(/\s+/)[0] || "";
function FormulairePieces({ initial, session, cfgOps, sites, entries, stock, demandes, articles, gabarits, fichesTech = {}, onToast, onClose }) {
  const fournisseurs = useReferentiel("fournisseurs", "noms");
  const [d, setD] = useState({ site: "", immat: "", compteur: "", origine: "", lien: null, nature: "remplacement", urgence: "normale", motif: "", dateSouhaitee: "", lieuLivraison: "", acheminement: "",
    receptionnaire: "", immobilise: false, superviseur: null, justificationDoublon: "", motifReachat: "", devis: [], motifSansTicket: null, justificationDivergence: "", incomplet: false, justificationIncomplet: "",
    ...initial, ticketId: initial.ticketId || initial.ticket?.id || initial.lien || null, lignes: initial.lignes?.length ? initial.lignes : [ligneVide()] });
  const [choixTicket, setChoixTicket] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [scan, setScan] = useState(null);
  // Lot P1 : fiche article de chaque ligne (choix dans le référentiel, ou fiche provisoire « pièce introuvable »)
  const [choix, setChoix] = useState(null);
  const [introuvable, setIntrouvable] = useState(null);
  const [ficheVue, setFicheVue] = useState(null);
  const [confirmer, setConfirmer] = useState(null);
  const materiel = d.immat ? materielPour(d.immat, fichesTech) : null;
  const valideurArt = peutValiderArticle(session, cfgOps);
  const choisirArticle = (i, a) => majLigne(i, { articleId: a.id, articleCode: a.code, articleStatut: a.statut, designation: a.designation, ref: refPrincipale(a) || d.lignes[i].ref,
    famille: a.famille, sousSysteme: a.sousSysteme || d.lignes[i].sousSysteme, unite: a.unite || d.lignes[i].unite });
  // Filtres en cascade (avenant V94, §4.1) : type d'engin → constructeur → modèle → matériel
  const e0 = getEngin(initial.immat);
  const [filtre, setFiltre] = useState({ famille: e0?.famille || "", constructeur: constructeur(e0), modele: e0?.marque || "" });
  const parcFiltre = ENGINS.filter((e) => e.famille !== "ATTELAGES" && (!filtre.famille || e.famille === filtre.famille));
  const constructeurs = [...new Set(parcFiltre.map(constructeur).filter(Boolean))].sort();
  const modeles = [...new Set(parcFiltre.filter((e) => !filtre.constructeur || constructeur(e) === filtre.constructeur).map((e) => e.marque).filter(Boolean))].sort();
  const materiels = parcFiltre.filter((e) => (!filtre.constructeur || constructeur(e) === filtre.constructeur) && (!filtre.modele || e.marque === filtre.modele));
  const [photoEnCours, setPhotoEnCours] = useState(null);
  const [voirPb, setVoirPb] = useState(false);
  const maj = (c) => setD((x) => ({ ...x, ...c }));
  const majLigne = (i, c) => setD((x) => ({ ...x, lignes: x.lignes.map((l, j) => (j === i ? { ...l, ...c } : l)) }));
  const engin = getEngin(d.immat);
  // Autre matériel (hors registre : engin, sous-traitant « ST », autre immatriculation) — demande du 23/10/2026
  const [autreMat, setAutreMat] = useState(() => !!initial.immat && !getEngin(initial.immat) && !(initial.immats?.length > 1));
  // Consommables pour plusieurs matériels (demande de David du 06/11/2026) : un, plusieurs ou tous les camions du type choisi
  const [multiMat, setMultiMat] = useState(() => initial.immats?.length > 1);
  const immats = d.immats || [];
  const optionsMulti = [...materiels, ...immats.filter((x) => !materiels.some((e) => e.id === x)).map((x) => getEngin(x) || { id: x, marque: "" })]
    .map((e) => ({ valeur: e.id, libelle: `${e.id}${e.marque ? ` — ${e.marque}` : ""}` }));
  // Superviseurs du site d'abord, puis tous les autres (tout superviseur peut valider : décision du 18/10/2026)
  // Niveau 1 : superviseurs, puis responsables Maintenance des Opérations > Paramètres (M. Boris, décision du 20/10/2026)
  const superviseurs = [...superviseursPour(cfgOps, d.site), ...(cfgOps?.maintenance || []).map((x) => ({ ...x, nom: `${x.nom} (responsable Maintenance)` }))]
    .filter((s, k, l) => s.uid !== session.uid && l.findIndex((y) => y.uid === s.uid) === k);
  const presta = estPrestation(d);
  const changerType = (t) => setD((x) => ({ ...x, typeDemande: t, nature: t === "prestation" ? "prestation" : x.nature === "prestation" ? "remplacement" : x.nature,
    lignes: x.lignes.every((l) => !l.designation) ? [ligneVide(t === "prestation")] : x.lignes.map((l) => (t === "prestation" ? { ...l, famille: "prestation", ref: "", articleId: null, articleCode: null } : l.famille === "prestation" ? { ...l, famille: "" } : l)) }));
  const pannes = entries.filter((e) => ["panne", "accident", "incident_pneu"].includes(e.type) && d.immat && (e.camion || "").replace(/[^A-Z0-9]/gi, "").toUpperCase() === d.immat.replace(/[^A-Z0-9]/gi, "").toUpperCase()).slice(0, 10);
  // Lot P3 : ticket lié (instantané relu sur le ticket), motif sans ticket, divergences, urgence incomplète
  const ticketEntree = d.ticketId ? entries.find((e) => e.id === d.ticketId) : null;
  const ticketVu = ticketEntree ? instantaneTicket(ticketEntree) : d.ticket || null;
  // SAF, 29/10/2026 : chauffeur présent sur le camion pour une demande liée à une panne (repris de la déclaration)
  const [personnel, setPersonnel] = useState(null);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const chauffeurs = useMemo(() => personnesOps(personnel?.personnel || [], []).filter(estChauffeur).map((p) => p.nom).sort(), [personnel]);
  const chauffeursChoisis = chauffeursDe(d);
  const majChauffeurs = (v) => maj({ chauffeurs: v, chauffeur: v.join(", ") });
  // 04/11/2026 : chauffeur exigé pour toute demande (repris du ticket quand il y en a un)
  useEffect(() => { if (!d.chauffeur && ticketVu?.chauffeur) setD((x) => ({ ...x, chauffeur: ticketVu.chauffeur, chauffeurs: [ticketVu.chauffeur] })); }, [ticketVu?.chauffeur]);
  const divergences = divergencesTicket(ticketVu, d);
  // Circuit selon le demandeur : superviseurs, M. Boris, M. Bouandzi n'ont pas de superviseur valideur
  const etapes = etapesPour(session, cfgOps);
  const avecSuperviseur = etapes.includes(1);
  const dd = { ...d, etapes, superviseur: avecSuperviseur ? d.superviseur : null, ticket: ticketVu, motifSansTicket: ticketVu ? null : nettoyerMotifSansTicket(d.motifSansTicket), incomplet: d.incomplet && d.urgence !== "normale", id: d.id, demandeur: { uid: session.uid, nom: session.nom },
    lignes: d.lignes.map(nettoyerLigne).map((l, i) => ({ ...l, photos: d.lignes[i].photos, stockVu: stockDisponible(stock, l) })) };
  const problemes = controlerSoumission(dd);
  const doublons = doublonsPieces(dd, demandes);
  // Réachats (§4.3) : pièce achetée il y a moins de 3 mois (motif obligatoire) ; 3e achat signalé à la Direction
  const cfgAchats = useConfigAchats();
  const rea = reachats(dd, demandes, Date.now(), cfgAchats);
  // Lot P4 : même pièce posée récemment (ou sous garantie) sur ce matériel
  const posesProches = d.immat ? dd.lignes.flatMap((l) => posesRapprochees(l, d.immat, demandes, { jours: cfgAchats.joursPoseRapprochee, sauf: d.id })) : [];
  const [transfert, setTransfert] = useState(null);
  const peutTransferer = session.support || session.roleMaintenance === "responsable" || ["TECH", "DG"].includes(session.roleCaisse) || (cfgOps?.maintenance || []).some((x) => x.uid === session.uid)
    || (cfgOps?.superviseurs || []).some((x) => x.uid === session.uid);
  const [reachatServeur, setReachatServeur] = useState(false);
  const motifReachatRequis = reachatRecent(rea) || reachatServeur;
  // Suggestions : fiches du référentiel utilisables, de la famille, et des marques du matériel quand la fiche en précise
  const sugg = (famille) => articles.filter((c) => ["active", "a_valider"].includes(c.statut) && (!famille || c.famille === famille)
    && (!engin?.marque || !(c.marques || []).length || c.marques.some((m) => engin.marque.toUpperCase().includes(m) || m.includes(engin.marque.toUpperCase()))));
  const ajouterPhoto = async (i, file) => {
    setPhotoEnCours(i);
    try { const p = await envoyerPhotoCaisse(await compresserImage(file), `Pièce ligne ${i + 1}`); majLigne(i, { photos: [...(d.lignes[i].photos || []), p] }); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setPhotoEnCours(null);
  };
  const ajouterDevis = async (file) => {
    try { const p = await envoyerProforma(file); maj({ devis: [...(d.devis || []), { ...p, nom: p.nom || "Devis" }] }); } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const enregistrer = async (soumettre) => {
    setEnvoi(true);
    // Correction orthographique automatique des textes libres (LanguageTool) avant l'enregistrement
    const dc = await corrigerChamps(d, ["motif", "justificationDoublon", "motifReachat", "justificationDivergence", "justificationIncomplet", "justificationPoseRapprochee", "motifMalgreStock"]);
    for (const k of Object.keys(dc)) if (k.endsWith("_original")) delete dc[k];
    if (Object.keys(dc).some((k) => dc[k] !== d[k])) setD(dc);
    const r = await lancer(onToast, "enregistrerDemandePieces", { ...dc, marque: engin?.marque || d.marque || "" }, soumettre ? null : "Brouillon enregistré");
    if (r && soumettre) {
      let s;
      try { await commandeMnt("soumettreDemandePieces", { id: r.id }); onToast("✅ Demande soumise au superviseur (même demande dans la Caisse)"); s = true; }
      catch (e) { const m = messageErreur(e); if (/Réachat/.test(m)) setReachatServeur(true); onToast("❌ " + m, "err"); s = false; }
      setEnvoi(false);
      if (s) onClose(r.id);
      else if (!d.id) maj({ id: r.id });
      return;
    }
    setEnvoi(false);
    if (r) onClose(r.id);
  };
  // Habillage v339 (maquette du 23/11/2026) : tuiles du circuit, réceptionnaire choisi dans la liste du personnel
  const tuilesEtapes = tuilesDuCircuit(etapes, d.superviseur);
  const nomsPersonnel = [...new Set((personnel?.personnel || []).map((p) => p.nom).filter(Boolean))].sort();
  const nbLignes = `${d.lignes.length} ligne${d.lignes.length > 1 ? "s" : ""}`;
  const pastille = "inline-flex items-center gap-1 px-2.5 py-1 rounded-full border";
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <BoutonRetour onClick={() => onClose(null)}>Demandes d'achat</BoutonRetour>
      <section className="relative rounded-3xl overflow-hidden shadow-xl bg-gradient-to-br from-ls-blue-800 via-ls-blue-700 to-ls-blue-500 text-white">
        <svg aria-hidden viewBox="0 0 160 60" preserveAspectRatio="none" className="absolute right-0 bottom-0 w-36 h-12">
          <defs><linearGradient id="pdr-vague" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FF9A3C" stopOpacity="0" /><stop offset="0.35" stopColor="#FF8A2B" /><stop offset="1" stopColor="#F57A1C" /></linearGradient></defs>
          <path d="M0 60 C55 58 115 42 160 6 L160 60 Z" fill="url(#pdr-vague)" />
        </svg>
        <div className="relative px-4 pt-4 pb-3 flex items-center gap-3">
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-b from-ls-blue-500 to-ls-blue-800 ring-1 ring-white/25 shadow-lg flex items-center justify-center shrink-0">{presta ? <Hammer className="w-8 h-8" /> : <PanierCouleur />}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] sm:text-xs font-bold text-white/80">{presta ? "Règlement de prestation" : "Achat de pièces"} • {d.id ? "Modification" : "Nouvelle demande"}</div>
            <h2 className="text-xl font-black leading-tight mot-entier">{d.id ? `Demande ${d.id}` : "Nouvelle demande d'achat"}</h2>
          </div>
          <div className="hidden sm:block text-right min-w-0 max-w-[40%] border-l border-white/25 pl-4">
            <div className="text-xs font-bold text-white/80">Total estimé</div>
            <ValeurAjustee className="font-chiffres text-xl font-black leading-tight">{formatF(totalDemande(dd))}</ValeurAjustee>
          </div>
        </div>
        <div className="sm:hidden relative mx-4 mb-3 pt-2 border-t border-white/20 flex items-center justify-between gap-3">
          <span className="text-xs font-bold text-white/80">Total estimé</span>
          <ValeurAjustee className="font-chiffres text-xl font-black leading-tight min-w-0">{formatF(totalDemande(dd))}</ValeurAjustee>
        </div>
        <div className="relative px-4 pb-4 flex flex-wrap gap-1.5 text-xs font-bold">
          <span className={`${pastille} border-white/30 bg-white/10`}><Truck className="w-4 h-4" />{multiMat ? `${immats.length} matériel(s)` : d.immat || "Matériel à choisir"}</span>
          <span className={`${pastille} border-white/30 bg-white/10`}><MapPin className="w-4 h-4" />{d.site || "Site à choisir"}</span>
          <span className={`${pastille} ${d.urgence === "critique" ? "border-red-400 bg-red-500 text-white" : d.urgence === "urgente" ? "border-amber-200 bg-amber-300 text-amber-950" : "border-white/30 bg-white/10"}`}><Siren className="w-4 h-4" />Priorité : {d.urgence === "critique" ? "Critique" : URGENCES[d.urgence] || "Normale"}</span>
          <span className={`${pastille} border-white/30 bg-white/10`}><ListChecks className="w-4 h-4" />{nbLignes}</span>
          {d.immobilise && <span className={`${pastille} border-red-400 bg-red-500 text-white`}><Lock className="w-4 h-4" />Matériel immobilisé</span>}
        </div>
      </section>
      {presta && <div className="grid grid-cols-2 gap-2">
        {Object.entries(TYPES_DEMANDE).map(([k, l]) => (
          <button key={k} type="button" onClick={() => changerType(k)}
            className={`py-3 px-2 rounded-2xl border-2 text-sm font-bold ${(d.typeDemande || "pieces") === k ? "border-ls-orange-500 bg-ls-orange-50 text-ls-orange-800" : "border-slate-200 bg-white text-slate-600"}`}>
            {k === "pieces" ? "🔩 " : "🛠 "}{l}
          </button>
        ))}
      </div>}
      <BlocA titre="Matériel concerné" sous="Sélectionnez l'équipement et le matériel à acheter" Icone={Truck} teinte="bleu">
        <div className="grid grid-cols-3 gap-2 items-end">
          <ChampA label="Type d'engin" Icone={Settings}><Select value={filtre.famille} onChange={(e) => setFiltre({ famille: e.target.value, constructeur: "", modele: "" })} className={classeA}><option value="">Tous</option>{FAMILLES_ENGINS.filter((f) => f.id !== "ATTELAGES").map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</Select></ChampA>
          <ChampA label="Marque" Icone={Tag}><Select value={filtre.constructeur} onChange={(e) => setFiltre({ ...filtre, constructeur: e.target.value, modele: "" })} className={classeA}><option value="">Toutes</option>{constructeurs.map((x) => <option key={x} value={x}>{x}</option>)}</Select></ChampA>
          <ChampA label="Modèle" Icone={Layers}><Select value={filtre.modele} onChange={(e) => setFiltre({ ...filtre, modele: e.target.value })} className={classeA}><option value="">Tous</option>{modeles.map((x) => <option key={x} value={x}>{x}</option>)}</Select></ChampA>
        </div>
        <ChampA label="Site" Icone={MapPin} requis><Select value={d.site} onChange={(e) => maj({ site: e.target.value, superviseur: null })} className={classeA}><option value="">Choisir un site</option>{[...sites, HORS_SITE].map((s) => <option key={s} value={s}>{s}</option>)}</Select></ChampA>
        {multiMat ? (
          <ChampA label={`Matériels (${immats.length} sur ${materiels.length})`} Icone={Package} requis div>
            <ListeCoches options={optionsMulti} valeurs={immats} onChange={(v) => maj({ immats: v, immat: v[0] || "", lien: null })} vide="Cocher les matériels…" unite="matériel(s) coché(s)" rechercheTexte="Rechercher (immatriculation, marque…)" className={classeA} />
          </ChampA>
        ) : <ChampA label={`Matériel (${materiels.length})`} Icone={Package} requis><Select value={autreMat ? "__autre" : d.immat} onChange={(e) => { if (e.target.value === "__plusieurs") { setMultiMat(true); setAutreMat(false); maj({ immats: d.immat && !autreMat ? [d.immat] : [], lien: null }); } else if (e.target.value === "__autre") { setAutreMat(true); maj({ immat: "", immats: [], marque: "", lien: null }); } else { setAutreMat(false); maj({ immat: e.target.value, immats: [], lien: null }); } }} className={classeA} recherche>
          <option value="">Choisir un matériel</option>
          <option value="__plusieurs">☑ Plusieurs matériels (consommables)…</option>
          <option value="__autre">➕ Autre matériel / autre immatriculation…</option>
          {(materiels.some((e) => e.id === d.immat) || !d.immat || autreMat ? materiels : [getEngin(d.immat) || { id: d.immat, marque: "" }, ...materiels]).map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}
        </Select></ChampA>}
        {multiMat && (
          <div className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 p-3 space-y-1.5 text-xs">
            <div className="font-bold text-ls-blue-900">Achat commun à plusieurs matériels (consommables)</div>
            <p className="text-slate-700">Le « Type d'engin » choisi plus haut limite la liste : « Tout cocher » prend alors tous les camions (ou engins) de ce type.</p>
            {immats.length > 0 && <div className="flex flex-wrap gap-1">{immats.map((x) => (
              <span key={x} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-ls-blue-200 font-bold text-ls-blue-900">{x}
                <button type="button" onClick={() => { const v = immats.filter((y) => y !== x); maj({ immats: v, immat: v[0] || "", lien: null }); }} aria-label={`Retirer ${x}`}><X className="w-3 h-3" /></button></span>
            ))}</div>}
            <button type="button" onClick={() => { setMultiMat(false); maj({ immat: immats[0] || "", immats: [], lien: null }); }} className="font-bold text-ls-blue-700 underline">Revenir à un seul matériel</button>
          </div>
        )}
        {autreMat && (
          <div className="rounded-2xl border-2 border-ls-orange-300 bg-ls-orange-50 p-3 space-y-2">
            <div className="text-xs font-bold text-ls-orange-900">Matériel hors registre (engin, camion d'un sous-traitant, autre immatriculation)</div>
            <div className="grid grid-cols-2 gap-2">
              <ChampA label="Immatriculation / code" requis><input value={d.immat} onChange={(e) => maj({ immat: e.target.value.toUpperCase(), lien: null })} placeholder="ex. ST 215 LC 01" className={classeA} /></ChampA>
              <ChampA label="Marque / modèle"><input value={d.marque || ""} onChange={(e) => maj({ marque: e.target.value })} placeholder="ex. SINOTRUCK HOWO 8X4" className={classeA} /></ChampA>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={/^ST /.test(d.immat || "")}
              onChange={(e) => maj({ immat: e.target.checked ? immatSousTraitant(d.immat) : String(d.immat || "").replace(/^ST /, "") })} className="w-4 h-4" /> Camion d'un sous-traitant (préfixe « ST »)</label>
          </div>
        )}
        {engin && !multiMat && (
          <div className="flex flex-wrap gap-1.5 text-xs font-bold">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-ls-blue-50 text-ls-blue-800 font-mono"><Truck className="w-3 h-3" />{engin.id}</span>
            {engin.marque && <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700">{engin.marque}</span>}
            {engin.famille && <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700">{engin.famille}</span>}
            {engin.compteur && <span className="px-2 py-1 rounded-lg bg-sky-50 text-sky-800">Compteur {engin.compteur}</span>}
          </div>
        )}
      </BlocA>
      <BlocA titre="Circuit de validation" sous={avecSuperviseur ? "Choisissez le superviseur qui valide en premier ; la demande suit ensuite le circuit ci-dessous." : "Votre demande ne passe pas par un superviseur : elle part directement au circuit ci-dessous."} Icone={ListChecks} teinte="indigo">
        {avecSuperviseur && (
          <ChampA label="Superviseur valideur (niveau 1)" Icone={User} requis>
            <Select value={d.superviseur?.uid || ""} onChange={(e) => { const s = superviseurs.find((x) => x.uid === e.target.value); maj({ superviseur: s ? { uid: s.uid, nom: s.nom } : null }); }} className={classeA} disabled={!d.site}>
              <option value="">{d.site ? (superviseurs.length ? "Choisir le superviseur" : "Aucun superviseur habilité pour ce site (Opérations > Réglages)") : "Choisir d'abord le site"}</option>
              {superviseurs.map((s) => <option key={s.uid} value={s.uid}>{s.nom}</option>)}
            </Select>
          </ChampA>
        )}
        <TuilesCircuit tuiles={[{ Icone: User, nom: "Demandeur", role: "Vous", actif: true }, ...tuilesEtapes]} />
      </BlocA>
      <BlocA titre="Nature du besoin" sous="Décrivez l'origine et la nature de votre demande" Icone={Wrench} teinte="orange">
        <div className="grid grid-cols-2 gap-3 items-end">
          <ChampA label="Origine" Icone={Factory} requis><Select value={d.origine} onChange={(e) => maj({ origine: e.target.value, ...(ORIGINES_ENTRETIEN.includes(e.target.value) && !d.motifSansTicket ? { motifSansTicket: { code: "preventif", precision: "" } } : {}) })} className={classeA}><option value="">Choisir…</option>{Object.entries(ORIGINES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></ChampA>
          {!presta && <ChampA label="Nature" Icone={Layers} requis><Select value={d.nature} onChange={(e) => maj({ nature: e.target.value })} className={classeA}>{Object.entries(NATURES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></ChampA>}
        </div>
        <ChampA label="Urgence" Icone={Siren} div>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(URGENCES).map(([k, l]) => {
              const actif = d.urgence === k;
              const u = URGENCES_A[k];
              const [titre, precision] = l.split(" (");
              return <button key={k} type="button" onClick={() => maj({ urgence: k })} aria-pressed={actif}
                className={`min-h-[72px] px-1.5 py-2 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 text-center shadow-sm ${actif ? u.on : u.off}`}>
                {actif ? <span className={`w-7 h-7 rounded-full ${u.plein} text-white flex items-center justify-center`}><u.I className="w-4 h-4" /></span> : <u.I className={`w-6 h-6 ${u.ic}`} />}
                <span className="text-xs font-black leading-tight">{titre}{precision && <span className="block text-[10.5px] font-bold">({precision}</span>}</span>
              </button>;
            })}
          </div>
        </ChampA>
        <ChampA label="Chauffeur(s) présent(s) sur le(s) camion(s)" sous="Sélectionnez un ou plusieurs chauffeurs" Icone={Users} requis div>
          {chauffeurs.length ? (<>
            <ListeCoches options={[...new Set([...chauffeursChoisis, ...chauffeurs])].map((n) => ({ valeur: n, libelle: n }))} valeurs={chauffeursChoisis} onChange={majChauffeurs}
              vide="Choisir le ou les chauffeurs" unite="chauffeur(s) choisi(s)" rechercheTexte="Rechercher un chauffeur" className={`${classeA} ${!chauffeursChoisis.length ? "!border-red-300" : ""}`} />
            {chauffeursChoisis.length > 0 && <div className="flex flex-wrap gap-1 mt-1.5">{chauffeursChoisis.map((n) => (
              <span key={n} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-teal-50 border border-teal-200 text-xs font-bold text-teal-900"><Users className="w-3 h-3" />{n}
                <button type="button" onClick={() => majChauffeurs(chauffeursChoisis.filter((x) => x !== n))} aria-label={`Retirer ${n}`}><X className="w-3 h-3" /></button></span>
            ))}</div>}
          </>) : <input value={d.chauffeur || ""} onChange={(e) => maj({ chauffeur: e.target.value.toUpperCase(), chauffeurs: [] })} className={classeA} placeholder="Nom du ou des chauffeurs (séparés par des virgules)" />}
        </ChampA>
      </BlocA>
      <BlocA titre="Ticket lié (panne, incident, accident)" sous="Associez un ticket existant (facultatif)" Icone={Ticket} teinte="orange">
        {ticketVu ? (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/70 px-3 py-2.5 text-sm text-slate-800">
            <Ticket className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" /><span className="flex-1 min-w-0 mot-entier font-bold">{resumeTicket(ticketEntree || { ...ticketVu, camion: ticketVu.immat, ticket_numero: ticketVu.numero }).texte}</span>
            <button type="button" onClick={() => maj({ ticketId: null, ticket: null, lien: null })} aria-label="Retirer le ticket" className="shrink-0 p-1 rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="w-4 h-4" /></button></div>
        ) : (<>
          <Select value={d.motifSansTicket?.code || ""} onChange={(e) => maj({ motifSansTicket: e.target.value ? { code: e.target.value, precision: d.motifSansTicket?.precision || "" } : null })} className={classeA} recherche={false}>
            <option value="">Sans ticket : motif…</option>{Object.entries(MOTIFS_SANS_TICKET).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          {d.motifSansTicket?.code === "autre" && <input value={d.motifSansTicket.precision || ""} onChange={(e) => maj({ motifSansTicket: { ...d.motifSansTicket, precision: e.target.value } })} className={classeA} placeholder="Préciser le motif *" />}
        </>)}
        <button type="button" onClick={() => setChoixTicket(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-400 text-white text-sm font-black shadow-md"><Ticket className="w-5 h-5" />{ticketVu ? "Changer de ticket" : "Choisir le ticket"}</button>
        {!ticketVu && ticketExige(d) && <p className="text-xs text-amber-800">Panne ou accident : le ticket est exigé avant la validation finale de la Direction.</p>}
        {ORIGINES_ENTRETIEN.includes(d.origine) && <p className={`text-xs ${ticketVu ? "text-red-700 font-bold" : "text-slate-600"}`}>Entretien : ne pas rattacher à un ticket de panne (sinon l'achat serait compté comme une panne dans les bilans) ; choisir « Sans ticket : entretien préventif ».</p>}
        {divergences.length > 0 && <>
          <p className="text-xs font-bold text-red-800">⚠ {divergences.join(" ; ")}</p>
          <input value={d.justificationDivergence || ""} onChange={(e) => maj({ justificationDivergence: e.target.value })} className={classeA} placeholder="Justifier l'écart *" />
        </>}
      </BlocA>
      <BlocA titre="Besoin et livraison" sous="Détails du besoin, urgence et organisation de la livraison" Icone={Truck} teinte="violet">
        {d.urgence !== "normale" && (
          <div className="rounded-2xl border border-red-200 border-l-4 border-l-red-500 bg-red-50 px-3 py-2.5 space-y-1.5 text-sm text-red-950">
            <label className="flex items-start gap-2"><input type="checkbox" checked={!!d.incomplet} onChange={(e) => maj({ incomplet: e.target.checked })} className="mt-1" /> <span><b>Urgence terrain :</b> photo ou référence impossible pour l'instant. La demande part quand même ; elle devra être régularisée avant la validation finale de la Direction.</span></label>
            {d.incomplet && <input value={d.justificationIncomplet || ""} onChange={(e) => maj({ justificationIncomplet: e.target.value })} className={classeA} placeholder="Pourquoi la photo / la référence manque *" />}
          </div>
        )}
        <ChampA label="Besoin, urgence et immobilisation" Icone={Pencil} requis>
          <textarea value={d.motif} onChange={(e) => maj({ motif: e.target.value })} rows={4} maxLength={500} className={`${classeA} resize-y`} placeholder="Décrivez le besoin, la cause, l'urgence et l'impact sur l'exploitation…" />
          <span className="block text-right text-xs text-slate-500 font-chiffres">{String(d.motif || "").length} / 500</span>
        </ChampA>
        <label className={`flex items-center gap-3 rounded-2xl border px-3 py-3 cursor-pointer ${d.immobilise ? "border-red-300 bg-red-50" : "border-slate-100 bg-slate-50"}`}>
          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${d.immobilise ? "bg-red-600 text-white" : "bg-ls-orange-100 text-ls-orange-600"}`}><Lock className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0"><span className={`block text-sm font-black ${d.immobilise ? "text-red-800" : "text-[#0B1E45]"}`}>Pièce bloquante</span><span className="block text-[11px] text-slate-600 leading-snug">Le matériel est immobilisé tant que la pièce n'est pas disponible.</span></span>
          <input type="checkbox" checked={d.immobilise} onChange={(e) => maj({ immobilise: e.target.checked })} className="w-5 h-5 accent-red-600 shrink-0" />
        </label>
        <div className="grid grid-cols-2 gap-3 items-end">
          <ChampA label="Date souhaitée" Icone={CalendarDays}><input type="date" value={d.dateSouhaitee} onChange={(e) => maj({ dateSouhaitee: e.target.value })} className={classeA} /></ChampA>
          <ChampA label="Lieu de livraison" Icone={MapPin}><Select value={d.lieuLivraison || ""} onChange={(e) => maj({ lieuLivraison: e.target.value })} className={classeA}>
            <option value="">{d.site ? `${d.site} (site de la demande)` : "Choisir un site"}</option>
            {[...new Set([...sites, HORS_SITE, ...(d.lieuLivraison ? [d.lieuLivraison] : [])])].map((s) => <option key={s} value={s}>{s}</option>)}
          </Select></ChampA>
          <ChampA label="Acheminement" Icone={Truck}><input value={d.acheminement} onChange={(e) => maj({ acheminement: e.target.value })} className={classeA} placeholder="Transporteur, camion LS…" /></ChampA>
          <ChampA label="Réceptionnaire" Icone={User}>{nomsPersonnel.length ? (
            <Select value={d.receptionnaire || ""} onChange={(e) => maj({ receptionnaire: e.target.value })} className={classeA} recherche>
              <option value="">Sélectionner…</option>
              {[...new Set([...(d.receptionnaire ? [d.receptionnaire] : []), ...nomsPersonnel])].map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          ) : <input value={d.receptionnaire} onChange={(e) => maj({ receptionnaire: e.target.value })} className={classeA} placeholder="Nom du réceptionnaire" />}</ChampA>
        </div>
      </BlocA>
      <BlocA titre={<>Règlement <span className="text-xs font-bold text-slate-500">(transmis à la Caisse)</span></>} sous="Informations de paiement" Icone={Wallet} teinte="vert">
        <div className="grid grid-cols-2 gap-3 items-end">
          <ChampA label="Mode de règlement" Icone={CreditCard}><Select value={d.modePaiement || ""} onChange={(e) => maj({ modePaiement: e.target.value })} className={classeA} recherche={false}><option value="">À préciser par la Caisse</option>{MODES_REGLEMENT.map((m) => <option key={m} value={m}>{m}</option>)}</Select></ChampA>
          <ChampA label="Bénéficiaire du paiement" Icone={Users}><input value={d.beneficiaire || ""} onChange={(e) => maj({ beneficiaire: e.target.value })} className={classeA} placeholder={presta ? "Par défaut : le prestataire" : "Par défaut : le fournisseur"} /></ChampA>
          {(estModeWave(d.modePaiement) || d.wave) && <ChampA label="Numéro Wave" Icone={IconeWave} requis={estModeWave(d.modePaiement)}><input value={d.wave || ""} inputMode="numeric" maxLength={10} onChange={(e) => maj({ wave: e.target.value.replace(/\D/g, "").slice(0, 10) })} className={`${classeA} font-chiffres`} placeholder="0700000000" /></ChampA>}
        </div>
      </BlocA>
      {presta && d.lignes.map((l, i) => (
        <BlocA key={i} titre={`Prestation ${i + 1}${l.qte && l.pu ? ` · ${formatF(totalLigne(nettoyerLigne(l)))}` : ""}`} sous="Main-d'œuvre ou prestation externe" Icone={Hammer} teinte="orange" accent
          action={d.lignes.length > 1 ? <button type="button" onClick={() => maj({ lignes: d.lignes.filter((_, j) => j !== i) })} aria-label="Retirer cette ligne" className="w-10 h-10 rounded-full text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0"><Trash2 className="w-5 h-5" /></button> : null}>
          <ChampA label="Libellé de la prestation / main-d'œuvre" Icone={Tag} requis><input value={l.designation} onChange={(e) => majLigne(i, { designation: e.target.value })} className={classeA} placeholder="ex. Réfection boîte de vitesses, soudure châssis" /></ChampA>
          <ChampA label="Prestataire" Icone={Users} requis><input list="fournisseurs-pdr" value={l.fournisseur} onChange={(e) => majLigne(i, { fournisseur: e.target.value })} className={classeA} /></ChampA>
          <div className="grid grid-cols-3 gap-2 items-end">
            <ChampA label="Quantité" requis><input value={l.qte} inputMode="decimal" onChange={(e) => majLigne(i, { qte: e.target.value })} className={classeA} /></ChampA>
            <ChampA label="Unité"><Select value={l.unite} onChange={(e) => majLigne(i, { unite: e.target.value })} className={classeA} recherche={false}>{["forfait", "heure", "jour"].map((u) => <option key={u} value={u}>{u}</option>)}</Select></ChampA>
            <ChampA label="Montant unitaire" requis><input value={l.pu} inputMode="numeric" onChange={(e) => majLigne(i, { pu: e.target.value })} className={classeA} /></ChampA>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(l.photos || []).map((p, k) => <img key={p.id || k} src={p.url} alt="" className="w-14 h-14 object-cover rounded-xl border" />)}
            <label className="px-3 py-2.5 rounded-xl border-2 border-dashed border-slate-200 bg-white text-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer"><Camera className="w-4 h-4" /> {photoEnCours === i ? "Envoi…" : "Photo (facultatif)"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && ajouterPhoto(i, e.target.files[0])} /></label>
          </div>
        </BlocA>
      ))}
      {!presta && d.lignes.map((l, i) => {
        const s = sugg(l.famille).filter((c) => !l.sousSysteme || !c.sousSysteme || c.sousSysteme === l.sousSysteme);
        const sousSystemes = [...new Set([...(SYSTEMES[l.famille] || []), ...sugg(l.famille).map((c) => c.sousSysteme)].filter(Boolean))];
        const dispo = dd.lignes[i].stockVu || [];
        const suffit = dispo.some((x) => x.quantite >= (Number(l.qte) || 0));
        // Lot P4 : disponible / réservé par site, transfert proposé vers le site de la demande
        const dispos = disponibilites(stock, demandes, l);
        const transferts = d.site ? transfertsPossibles(dispos, d.site) : [];
        const n = Number(String(l.qte ?? "").replace(",", ".")) || 0;
        return (
          <React.Fragment key={i}>
          <BlocA titre={`Pièce ${i + 1}${l.qte && l.pu ? ` · ${formatF(totalLigne(nettoyerLigne(l)))}` : ""}`} sous="Informations détaillées sur la pièce à acheter" Icone={Package} teinte="orange" accent
            action={d.lignes.length > 1 ? <button type="button" onClick={() => maj({ lignes: d.lignes.filter((_, j) => j !== i) })} aria-label="Retirer cette pièce" className="w-10 h-10 rounded-full text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0"><Trash2 className="w-5 h-5" /></button> : null}>
            <FicheDeLaLigne l={l} articles={articles} materiel={materiel} onConfirmer={valideurArt ? setConfirmer : null} onChoisir={() => setChoix(i)} onRetirer={() => majLigne(i, { articleId: null, articleCode: null, articleStatut: null })} onVoir={(a) => setFicheVue(a.id)} />
            <button type="button" onClick={() => setScan(i)} className="w-full py-3 rounded-xl bg-ls-blue-50 border border-ls-blue-100 text-[#0B1E45] font-black text-sm flex items-center justify-center gap-2"><ScanLine className="w-4 h-4 text-ls-blue-700" /> Scanner l'étiquette QR de la pièce</button>
            <div className="grid grid-cols-2 gap-3 items-end">
              <ChampA label="Système / famille" Icone={Layers}><Select value={l.famille} onChange={(e) => majLigne(i, { famille: e.target.value, sousSysteme: "" })} className={classeA}><option value="">Choisir…</option>{Object.entries(FAMILLES_PIECES).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</Select></ChampA>
              <ChampA label="Sous-ensemble" Icone={Link2}><input list={`ss-${i}`} value={l.sousSysteme} onChange={(e) => majLigne(i, { sousSysteme: e.target.value })} className={classeA} placeholder="Choisir…" /><datalist id={`ss-${i}`}>{sousSystemes.map((x) => <option key={x} value={x} />)}</datalist></ChampA>
            </div>
            <ChampA label="Désignation exacte" Icone={Tag} requis><input list={`des-${i}`} value={l.designation} onChange={(e) => { const c = s.find((x) => x.designation === e.target.value); if (c) choisirArticle(i, c); else majLigne(i, { designation: e.target.value, articleId: null, articleCode: null, articleStatut: null }); }} className={classeA} placeholder="Ex. : Filtre à air, Courroie, Pompe…" />
              <datalist id={`des-${i}`}>{[...new Map(s.map((c) => [c.designation, c])).values()].map((c) => <option key={c.id} value={c.designation}>{c.code} · {refPrincipale(c)}</option>)}</datalist></ChampA>
            {dispo.length > 0 && (
              <div className={`rounded-2xl border p-3 text-xs ${suffit ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
                📦 En stock : {dispo.map((x) => `${x.site} ${x.quantite}`).join(" · ")}{suffit ? " — préférez une sortie interne (Pièce changée, prise du stock)." : ""}
                {suffit && <input value={l.motifMalgreStock || ""} onChange={(e) => majLigne(i, { motifMalgreStock: e.target.value })} className={`${classeA} mt-1.5`} placeholder="Motif de l'achat malgré le stock *" />}
              </div>
            )}
            {dispos.some((x) => x.reserve > 0) && <p className="text-xs text-slate-600">Réservé (reçu pour une autre demande, pas encore posé) : {dispos.filter((x) => x.reserve).map((x) => `${x.site} ${x.reserve}`).join(" · ")} — disponible : {dispos.map((x) => `${x.site} ${x.disponible}`).join(" · ")}</p>}
            {peutTransferer && transferts.length > 0 && <div className="flex flex-wrap gap-1.5">{transferts.map((x) => (
              <button key={x.site} type="button" onClick={() => setTransfert({ dispo: x, ligne: l })} className="px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold">↪ Faire venir de {x.site} ({x.disponible} dispo.)</button>
            ))}</div>}
            <div className="grid grid-cols-2 gap-3 items-end">
              <ChampA label="Référence fabricant / compatible" Icone={Barcode} requis={refExigee(l, d)}><input value={l.ref} onChange={(e) => majLigne(i, { ref: e.target.value, ...(l.articleId ? { articleId: null, articleCode: null, articleStatut: null } : {}) })} className={classeA} placeholder="Réf. : OEM vérifiée" /></ChampA>
              <ChampA label="Composant / précision" Icone={Settings}><input value={l.composant} onChange={(e) => majLigne(i, { composant: e.target.value })} className={classeA} placeholder="Ex. : Avec joint…" /></ChampA>
            </div>
            <div className="grid grid-cols-2 gap-3 items-end">
              <ChampA label="Quantité" Icone={Layers} requis div>
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white shadow-sm px-1 py-1">
                  <button type="button" onClick={() => majLigne(i, { qte: n > 1 ? n - 1 : n })} aria-label="Une de moins" className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"><Minus className="w-4 h-4" /></button>
                  <input value={l.qte} inputMode="decimal" aria-label="Quantité" onChange={(e) => majLigne(i, { qte: e.target.value })} className="flex-1 min-w-0 w-full text-center text-base font-black font-chiffres text-[#0B1E45] bg-transparent focus:outline-none" />
                  <button type="button" onClick={() => majLigne(i, { qte: n + 1 })} aria-label="Une de plus" className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"><Plus className="w-4 h-4" /></button>
                </div>
              </ChampA>
              <ChampA label="Unité" Icone={Layers}><Select value={l.unite} onChange={(e) => majLigne(i, { unite: e.target.value })} className={classeA}>{UNITES.map((u) => <option key={u} value={u}>{u}</option>)}</Select></ChampA>
            </div>
            <ChampA label="Prix unitaire estimé" Icone={Coins}>
              <span className="relative block"><input value={l.pu} inputMode="numeric" onChange={(e) => majLigne(i, { pu: e.target.value })} className={`${classeA} font-chiffres pr-9`} placeholder="0" /><span aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 font-chiffres">F</span></span>
            </ChampA>
            <ChampA label="Fournisseur" Icone={Truck} requis><input list="fournisseurs-pdr" value={l.fournisseur} onChange={(e) => majLigne(i, { fournisseur: e.target.value })} className={classeA} placeholder="Choisir un fournisseur…" /></ChampA>
          </BlocA>
          <BlocA titre={`Photos et référence de la pièce${d.lignes.length > 1 ? ` ${i + 1}` : ""}`} sous="Ajoutez les éléments justificatifs" Icone={Camera} teinte="orange" accent>
            {(l.photos || []).length > 0 && <div className="flex flex-wrap gap-2">{l.photos.map((p, k) => <img key={p.id || k} src={p.url} alt="" className="w-16 h-16 object-cover rounded-xl border" />)}</div>}
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col items-center justify-center text-center gap-1.5 rounded-2xl border border-ls-orange-200 bg-ls-orange-50/70 px-2 py-3 min-h-[108px] cursor-pointer">
                <span className="w-9 h-9 rounded-xl bg-ls-orange-100 text-ls-orange-600 flex items-center justify-center shrink-0">{photoEnCours === i ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}</span>
                <span className="min-w-0"><span className="block text-xs font-black text-ls-orange-700 leading-tight">Photo de la pièce <span className="text-red-600">*</span></span><span className="block text-xs text-slate-600 leading-snug mt-0.5">{photoEnCours === i ? "Envoi…" : "Prendre une photo ou importer un fichier"}</span></span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && ajouterPhoto(i, e.target.files[0])} />
              </label>
              <label className="flex flex-col items-center justify-center text-center gap-1.5 rounded-2xl border border-ls-blue-100 bg-ls-blue-50/70 px-2 py-3 min-h-[108px] cursor-pointer">
                <span className="w-9 h-9 rounded-xl bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center shrink-0"><ScanBarcode className="w-5 h-5" /></span>
                <span className="min-w-0"><span className="block text-xs font-black text-[#0B1E45] leading-tight">Étiquette / référence</span><span className="block text-xs text-slate-600 leading-snug mt-0.5">Photo de l'étiquette</span></span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && ajouterPhoto(i, e.target.files[0])} />
              </label>
            </div>
          </BlocA>
          </React.Fragment>
        );
      })}
      <datalist id="fournisseurs-pdr">{fournisseurs.map((f) => <option key={f} value={f} />)}</datalist>
      <button type="button" onClick={() => maj({ lignes: [...d.lignes, ligneVide(presta)] })} className="w-full py-3 px-3 rounded-2xl bg-white border-2 border-dashed border-ls-orange-300 hover:bg-ls-orange-50 flex flex-col items-center gap-1">
        <span className="flex items-center gap-2.5"><span className="w-7 h-7 rounded-full bg-ls-orange-500 text-white flex items-center justify-center shadow shrink-0"><Plus className="w-4 h-4" /></span><span className="text-sm font-black text-ls-orange-600">{presta ? "Ajouter une prestation" : "Ajouter une pièce"}</span></span>
        <span className="text-xs text-slate-600">{presta ? "Ajoutez d'autres prestations à cette demande" : "Ajoutez d'autres pièces à cette demande"}</span>
      </button>
      {confirmer && materiel && <EditeurCompat a={confirmer} valideur materiels={fichesTech} initial={{ portee: "modele", modele: materiel.modele, statut: "validee_ls" }} onToast={onToast} onClose={() => setConfirmer(null)} />}
      {choixTicket && <SelecteurTicket entries={entries} sites={sites} immat={d.immat} onClose={() => setChoixTicket(false)} onChoisir={(e) => {
        maj({ ticketId: e.id, motifSansTicket: null, ...(!d.site && e.site ? { site: e.site } : {}), ...(!d.immat && e.camion ? { immat: getEngin(e.camion)?.id || e.camion } : {}), ...(!d.origine ? { origine: origineDuTicket(e) } : {}), ...(!d.chauffeur && e.chauffeur_nom ? { chauffeur: e.chauffeur_nom, chauffeurs: [e.chauffeur_nom] } : {}) });
        setChoixTicket(false);
      }} />}
      {choix !== null && <ChoixArticle articles={articles} stock={stock} materiel={materiel} rechercheInitiale={d.lignes[choix]?.ref || d.lignes[choix]?.designation || ""} onClose={() => setChoix(null)}
        onChoisir={(a) => { choisirArticle(choix, a); setChoix(null); }} onIntrouvable={(q) => { setIntrouvable({ i: choix, q }); setChoix(null); }} />}
      {introuvable && <EditeurArticle provisoire articles={articles} gabarits={gabarits} session={session} cfgOps={cfgOps} onToast={onToast}
        initial={{ designation: d.lignes[introuvable.i]?.designation || introuvable.q, famille: d.lignes[introuvable.i]?.famille || "", sousSysteme: d.lignes[introuvable.i]?.sousSysteme || "",
          references: d.lignes[introuvable.i]?.ref ? [{ type: "constructeur", valeur: d.lignes[introuvable.i].ref }] : undefined, photos: d.lignes[introuvable.i]?.photos || [], marques: engin?.marque ? [engin.marque] : [] }}
        onClose={(id, r) => { if (id) majLigne(introuvable.i, { articleId: id, articleCode: r?.code || null, articleStatut: "a_valider" }); setIntrouvable(null); }} />}
      {ficheVue && articles.find((a) => a.id === ficheVue) && <FicheArticle a={articles.find((a) => a.id === ficheVue)} articles={articles} gabarits={gabarits} materiels={fichesTech} session={session} cfgOps={cfgOps} stock={stock} demandes={demandes} onToast={onToast} onClose={() => setFicheVue(null)} onOuvrir={setFicheVue} />}
      {scan !== null && <Scanner titre="Scanner l'étiquette de la pièce" onClose={() => setScan(null)} onResultat={(t) => {
        const q = lireQr(t); const a = q.sorte === "article" ? stock.find((x) => x.id === q.id) : null;
        if (a) majLigne(scan, { designation: a.part, ref: a.ref || d.lignes[scan].ref, ...(a.categorie && FAMILLES_PIECES[a.categorie] ? { famille: a.categorie } : {}) });
        else if (q.sorte === "inconnu" && q.texte) majLigne(scan, { ref: q.texte.slice(0, 60) });
        onToast(a ? `✅ ${a.part}` : q.sorte === "inconnu" ? "Code lu : reporté en référence (à vérifier)" : "Étiquette inconnue");
        setScan(null);
      }} />}
      {posesProches.length > 0 && (
        <BlocA titre="Pose rapprochée sur ce matériel" Icone={AlertTriangle} teinte="ambre">
          {posesProches.map((p, k) => <p key={k} className={`text-xs ${p.sousGarantie ? "text-red-800 font-bold" : "text-amber-900"}`}>{textePoseRapprochee(p)}</p>)}
          <ChampA label={posesProches.some((p) => p.sousGarantie) ? "Justification (réclamation garantie étudiée ?)" : "Justification du remplacement"} requis>
            <input value={d.justificationPoseRapprochee || ""} onChange={(e) => maj({ justificationPoseRapprochee: e.target.value })} className={classeA} />
          </ChampA>
        </BlocA>
      )}
      {transfert && <FenetreTransfert dispo={transfert.dispo} versSite={d.site} demande={d.id} onToast={onToast} onClose={() => setTransfert(null)} />}
      {(rea.length > 0 || reachatServeur) && (
        <BlocA titre={`Achats précédents${troisiemeAchat(rea) ? " — 3e achat (Direction prévenue)" : ""}`} Icone={AlertTriangle} teinte="ambre">
          {rea.map((x, k) => <p key={k} className={`text-xs ${x.recents.length ? "text-red-800 font-bold" : "text-amber-900"}`}>{texteReachat(x)}{x.recents.length ? " · moins de 3 mois" : ""}</p>)}
          {reachatServeur && !rea.length && <p className="text-xs text-red-800 font-bold">Un achat de moins de 3 mois a été trouvé par le serveur (voir le message).</p>}
          {motifReachatRequis && <ChampA label="Motif du réachat" requis><input value={d.motifReachat || ""} onChange={(e) => maj({ motifReachat: e.target.value })} className={classeA} /></ChampA>}
        </BlocA>
      )}
      <BlocA titre={`Devis / proformas${(d.devis || []).length ? ` (${d.devis.length})` : ""}`} sous={devisFourni(d) ? "Devis joint à la demande" : "Obligatoire avant la validation de Mme Tano"} Icone={FileText} teinte="bleu">
        {(d.devis || []).length > 0 && <div className="flex flex-wrap gap-1.5">{(d.devis || []).map((p, k) => (
          <a key={k} href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 max-w-full rounded-lg bg-sky-50 border border-sky-100 px-2.5 py-1.5 text-xs font-bold text-sky-900"><FileText className="w-3.5 h-3.5 shrink-0" /><span className="truncate">{p.nom || "Devis"}</span></a>
        ))}</div>}
        <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f) ajouterDevis(f); }}
          className="flex flex-col sm:flex-row items-center justify-center text-center sm:text-left gap-2 sm:gap-3 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50/30 px-3 py-4 cursor-pointer hover:bg-sky-50">
          <CloudUpload aria-hidden className="w-7 h-7 text-ls-blue-600 shrink-0" />
          <span className="min-w-0"><span className="block text-sm font-black text-ls-blue-700 leading-tight">Joindre un devis (PDF ou photo)</span><span className="block text-xs text-slate-600">Glissez votre fichier ici ou sélectionnez-le</span></span>
          <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => e.target.files?.[0] && ajouterDevis(e.target.files[0])} />
        </label>
      </BlocA>
      {doublons.length > 0 && (
        <BlocA titre="Pièce déjà demandée pour ce matériel" Icone={AlertTriangle} teinte="ambre">
          <p className="text-xs text-amber-900">{doublons.map((x) => `${x.ligne} (${x.demande}, ${STATUTS[x.statut]?.nom})`).join(" ; ")}</p>
          <ChampA label="Justification du doublon" requis><input value={d.justificationDoublon} onChange={(e) => maj({ justificationDoublon: e.target.value })} className={classeA} /></ChampA>
        </BlocA>
      )}
      <div className="rounded-3xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white px-4 py-3 flex items-center gap-3 shadow-md">
        <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><Wallet className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0"><div className="text-sm font-black leading-tight">Total estimé</div><div className="text-xs text-white/85">{nbLignes}{d.urgence !== "normale" ? ` · ${d.urgence === "critique" ? "Critique" : URGENCES[d.urgence]}` : ""}</div></div>
        <div className="min-w-0 max-w-[55%] border-l border-white/30 pl-4 text-right"><ValeurAjustee className="font-chiffres text-xl font-black leading-tight">{formatF(totalDemande(dd))}</ValeurAjustee></div>
      </div>
      {problemes.length > 0 && (
        <div className="rounded-2xl bg-red-50 border border-red-200">
          <button type="button" onClick={() => setVoirPb(!voirPb)} aria-expanded={voirPb} className="w-full flex items-center gap-2 px-3 py-2.5 text-left">
            <AlertTriangle aria-hidden className="w-5 h-5 text-red-600 shrink-0" />
            <span className="flex-1 min-w-0 text-xs font-black text-red-700 leading-snug">{problemes[0]}{problemes.length > 1 ? ` (+${problemes.length - 1} autre${problemes.length > 2 ? "s" : ""})` : ""}</span>
            {problemes.length > 1 && <ChevronRight aria-hidden className={`w-5 h-5 text-red-600 shrink-0 transition-transform ${voirPb ? "rotate-90" : ""}`} />}
          </button>
          {voirPb && problemes.length > 1 && <ul className="px-4 pb-3 ml-5 list-disc space-y-1 text-xs text-red-800">{problemes.slice(1).map((p, k) => <li key={k}>{p}</li>)}</ul>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={envoi || !d.site || !d.immat} onClick={() => enregistrer(false)} className="py-3 rounded-xl bg-white border-2 border-slate-200 text-[#0B1E45] disabled:opacity-50 font-bold text-sm shadow-sm flex items-center justify-center gap-1.5"><Save className="w-4 h-4" /> Brouillon</button>
        <button type="button" disabled={envoi || problemes.length > 0 || (posesProches.length > 0 && String(d.justificationPoseRapprochee || "").trim().length < 4) || (doublons.length > 0 && d.justificationDoublon.trim().length < 4) || (motifReachatRequis && String(d.motifReachat || "").trim().length < 4)} onClick={() => enregistrer(true)} className="py-3 rounded-xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm shadow-md disabled:shadow-none flex items-center justify-center gap-1.5">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{envoi ? "Envoi…" : "Soumettre"}</button>
      </div>
      <div className="rounded-3xl bg-ls-blue-50/70 border border-ls-blue-100 p-4 space-y-3">
        <p className="flex gap-2 text-xs text-slate-700"><Info aria-hidden className="w-4 h-4 text-ls-blue-600 shrink-0 mt-px" /><span>À la soumission, la même demande (même numéro) apparaît dans la Caisse sans ressaisie et suit le circuit :</span></p>
        <TuilesCircuit tuiles={tuilesEtapes} />
        <p className="flex items-center gap-2 text-xs font-black text-[#0B1E45]"><Handshake aria-hidden className="w-5 h-5 text-ls-blue-600 shrink-0" /><span>Aucun achat ni paiement avant l'accord final.{d.wave ? <span className="font-medium"> Paiement Wave au <span className="font-chiffres">{d.wave}</span>.</span> : ""}</span></p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Fiche (§14 à §16)
// Habillage de la fiche (v298, demande de David du 10/11/2026) : parcours de la demande, étiquettes de couleur, avancement des pièces
const APRES_PAIEMENT = ["commandee", "en_livraison", "recue_partielle", "recue", "montee", "cloturee"];
/** Étapes de la demande d'achat : [{ titre, detail, fait, encours, refuse }] (affichage seulement) */
function parcoursPdr(d, valables) {
  const st = d.statut;
  const presta = estPrestation(d);
  const nbVisas = etapesDe(d).length;
  const refus = st === "refusee";
  const soumise = st !== "brouillon";
  const valide = ["approuvee", ...APRES_PAIEMENT].includes(st) || !!d.paiement;
  const paye = APRES_PAIEMENT.includes(st) || !!d.paiement;
  const lignes = d.lignes || [];
  const tout = (k) => lignes.length > 0 && lignes.every((l) => (Number(l[k]) || 0) + (Number(l.abandonnee) || 0) >= (Number(l.qte) || 0));
  const recu = ["recue", "montee", "cloturee"].includes(st) || tout("recue");
  const pose = ["montee", "cloturee"].includes(st) || tout("montee");
  const etapes = [
    { titre: "Soumise", detail: d.soumiseLe ? formatDateHeure(d.soumiseLe).split(" ")[0] : "", fait: soumise, encours: !soumise },
    { titre: "Visas", detail: `${Math.min(valables.length, nbVisas)} sur ${nbVisas}`, fait: valide, encours: soumise && !valide && !refus, refuse: refus },
    { titre: "Payée", detail: d.paiement?.at ? formatDateHeure(d.paiement.at).split(" ")[0] : "", fait: paye, encours: valide && !paye },
  ];
  if (!presta) {
    etapes.push({ titre: "Reçue", detail: st === "recue_partielle" ? "partielle" : "", fait: recu, encours: paye && !recu });
    etapes.push({ titre: "Posée", detail: "", fait: pose, encours: recu && !pose });
  }
  etapes.push({ titre: "Clôturée", detail: "", fait: st === "cloturee", encours: false });
  return etapes;
}
function ParcoursPdr({ d, valables }) {
  const etapes = parcoursPdr(d, valables);
  const arret = ["annulee", "refusee"].includes(d.statut);
  return (
    <ol className={`flex items-start ${d.statut === "annulee" ? "opacity-60" : ""}`}>
      {etapes.map((e, i) => {
        const couleur = e.refuse ? "bg-red-600 border-red-600 text-white" : e.fait ? "bg-emerald-600 border-emerald-600 text-white" : e.encours && !arret ? "bg-amber-50 border-amber-400 text-amber-700" : "bg-white border-slate-300 text-slate-400";
        return (
          <li key={i} className="flex-1 min-w-0 px-0.5 relative flex flex-col items-center text-center">
            {i > 0 && <span aria-hidden className={`absolute top-3.5 right-1/2 w-full h-0.5 ${e.fait || e.refuse ? "bg-emerald-300" : "bg-slate-200"}`} />}
            <span className={`relative z-10 w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-black ${couleur}`}>
              {e.refuse ? <XCircle className="w-4 h-4" /> : e.fait ? <Check className="w-4 h-4" /> : i + 1}
            </span>
            <span className={`mt-1 text-[10.5px] sm:text-[11px] font-bold leading-tight ${e.refuse ? "text-red-700" : e.fait ? "text-slate-900" : e.encours && !arret ? "text-amber-800" : "text-slate-500"}`}>{e.titre}</span>
            {e.detail && <span className="text-[10px] text-slate-500 leading-tight">{e.detail}</span>}
          </li>
        );
      })}
    </ol>
  );
}
const Puce = ({ Icone, cls, children }) => <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold max-w-full ${cls}`}><Icone className="w-3.5 h-3.5 shrink-0" /><span className="min-w-0 mot-entier">{children}</span></span>;
function FichePieces({ d, entries = [], sites = [], session, cfgOps, articles = [], gabarits, materiels = {}, stock = [], demandes = [], onToast, onModifier, onClose }) {
  const [ticketVu, setTicketVu] = useState(false);
  const [lien, setLien] = useState(false);
  const [regul, setRegul] = useState(false);
  const ticketEntree = d.ticket?.id || d.lien ? entries.find((e) => e.id === (d.ticket?.id || d.lien)) : null;
  const aRegulariser = d.incomplet ? lignesARegulariser(d) : [];
  const ecarts = ecartsOuverts(d);
  const [ecart, setEcart] = useState(null);
  const [defaillance, setDefaillance] = useState(null);
  const gereEcarts = session.support || ["TECH", "DG", "RAF"].includes(session.roleCaisse) || session.roleMaintenance === "responsable" || (cfgOps?.maintenance || []).some((x) => x.uid === session.uid);
  const valideurLien = session.support || ["TECH", "DG"].includes(session.roleCaisse) || session.roleMaintenance === "responsable" || (cfgOps?.maintenance || []).some((x) => x.uid === session.uid);
  const peutLier = !["cloturee", "annulee", "refusee"].includes(d.statut) && (valideurLien || (d.demandeur?.uid === session.uid && ["brouillon", "renvoyee", "a_valider"].includes(d.statut)));
  const [action, setAction] = useState(null);
  const [ficheVue, setFicheVue] = useState(null);
  const [confirmer, setConfirmer] = useState(null);
  const materiel = materielPour(d.immat, materiels);
  const valideurArt = peutValiderArticle(session, cfgOps);
  const ficheArt = ficheVue && articles.find((a) => a.id === ficheVue);
  const moi = session.uid;
  const peutModifier = d.demandeur?.uid === moi && ["brouillon", "renvoyee"].includes(d.statut);
  const gestion = ["RAF", "DG"].includes(session.roleCaisse) || session.support;
  const responsable = session.support || session.roleMaintenance === "responsable" || (cfgOps?.maintenance || []).some((x) => x.uid === moi)
    || (cfgOps?.superviseurs || []).some((s) => s.uid === moi);
  const valables = visasValables(d);
  return (
    <Fenetre titre={`${d.id} — ${libelleMateriel(d)}`} Icone={ShoppingCart} onClose={onClose}>
      {/* En-tête de la fiche (habillage du 09/11/2026) : mêmes informations qu'avant */}
      <div className="mb-3">
        <EnTeteFiche Icone={ShoppingCart} surTitre={TYPES_DEMANDE[d.typeDemande || "pieces"]} numero={d.id} montant={formatF(totalDemande(d))} montantLibelle="Total" couleur={STATUTS[d.statut]?.couleur || "#999"}
          etiquette={<div className="flex flex-wrap items-center gap-2"><Pastille d={d} />{d.caisseNum && d.caisseNum !== d.id && <span className="text-xs text-slate-600">Caisse {d.caisseNum}</span>}{d.urgence !== "normale" && <span className="px-2.5 py-0.5 rounded-full bg-red-600 text-xs font-black text-white shadow-sm">{URGENCES[d.urgence]}</span>}</div>}
          titre={libelleMateriel(d)}>
          <div className="flex flex-wrap gap-1.5">
            {d.site && <Puce Icone={MapPin} cls="bg-rose-50 text-rose-800">{d.site}</Puce>}
            {ORIGINES[d.origine] && <Puce Icone={Tag} cls="bg-sky-50 text-sky-800">{ORIGINES[d.origine]}</Puce>}
            {NATURES[d.nature] && <Puce Icone={Layers} cls="bg-indigo-50 text-indigo-800">{NATURES[d.nature]}</Puce>}
            {d.immobilise && <Puce Icone={Lock} cls="bg-red-600 text-white">Matériel immobilisé</Puce>}
            <Puce Icone={User} cls="bg-slate-100 text-slate-700">{d.demandeur?.nom}{d.soumiseLe ? ` · ${formatDateHeure(d.soumiseLe)}` : ""}</Puce>
            {chauffeursDe(d).length === 1 && <Puce Icone={Users} cls="bg-teal-50 text-teal-800">{chauffeursDe(d)[0]}</Puce>}
            {d.dateSouhaitee && <Puce Icone={Calendar} cls="bg-amber-50 text-amber-800">Souhaitée le {d.dateSouhaitee.split("-").reverse().join("/")}</Puce>}
            {(d.lieuLivraison || d.acheminement) && <Puce Icone={Truck} cls="bg-ls-blue-50 text-ls-blue-800">{[d.lieuLivraison && `Livraison : ${d.lieuLivraison}`, d.acheminement].filter(Boolean).join(" · ")}</Puce>}
            {d.receptionnaire && <Puce Icone={PackageCheck} cls="bg-emerald-50 text-emerald-800">Réceptionnaire : {d.receptionnaire}</Puce>}
          </div>
          {/* v385 : plusieurs chauffeurs = liste triée par lettre (maquette de David du 11/12/2026) */}
          {chauffeursDe(d).length > 1 && <ListeNomsTriee noms={chauffeursDe(d)} titre="Chauffeurs concernés" unite="chauffeur" />}
          {d.motif && (
            <div className="rounded-2xl bg-violet-50/60 border border-violet-100 border-l-4 border-l-violet-400 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-black text-violet-700"><ClipboardList className="w-3.5 h-3.5" />Besoin</div>
              <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap break-words">{d.motif}</p>
            </div>
          )}
          {d.statut !== "brouillon" && <div className="rounded-xl bg-slate-50 border border-slate-100 px-2 pt-3 pb-2"><ParcoursPdr d={d} valables={valables} /></div>}
          {(d.modePaiement || d.wave || d.beneficiaire || estPrestation(d)) && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(d.modePaiement || d.wave || d.beneficiaire) && <span className="inline-flex items-center gap-1 rounded-lg bg-violet-50 border border-violet-100 text-violet-800 px-2 py-1 font-semibold"><Wallet className="w-3.5 h-3.5" />{d.modePaiement || "Mode à préciser"}</span>}
              {d.beneficiaire && <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 border border-teal-100 text-teal-800 px-2 py-1 font-semibold"><User className="w-3.5 h-3.5" />{d.beneficiaire}</span>}
              {d.wave && <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-100 text-sky-800 px-2 py-1 font-semibold"><IconeWave className="w-3.5 h-3.5" />Wave {d.wave}</span>}
              {estPrestation(d) && <span className="inline-flex items-center rounded-lg bg-slate-100 text-slate-600 px-2 py-1">clôturée au paiement</span>}
            </div>
          )}
          <button onClick={() => exporterFiche({ ...ficheDemandeAchat(d), auteur: session.nom })} className="px-3 py-2 rounded-full bg-white border border-slate-200 text-ls-blue-700 text-xs font-black inline-flex items-center gap-1.5 shadow-sm"><Download className="w-4 h-4" /> Rapport PDF</button>
        </EnTeteFiche>
      </div>
      {["annulee", "refusee"].includes(d.statut) && (() => {
        const h = (d.histo || []).slice().reverse().find((x) => /annul|refus/i.test(x.action || ""));
        return (
          <div className={`flex gap-2 rounded-2xl border border-l-[5px] px-3 py-2.5 mb-3 text-sm ${d.statut === "refusee" ? "bg-red-50 border-red-200 border-l-red-500 text-red-900" : "bg-violet-50 border-violet-200 border-l-violet-500 text-violet-900"}`}>
            {d.statut === "refusee" ? <XCircle className="w-4 h-4 shrink-0 mt-0.5" /> : <Ban className="w-4 h-4 shrink-0 mt-0.5" />}
            <span className="min-w-0"><b>{d.statut === "refusee" ? "Demande refusée" : "Demande annulée"}</b>{h ? <>{h.par?.nom ? ` par ${h.par.nom}` : ""}{h.at ? ` le ${formatDateHeure(h.at)}` : ""}{h.note ? <span className="block text-xs mt-0.5">{h.note}</span> : null}</> : null}</span>
          </div>
        );
      })()}
      {/* Validation bien visible (demande du 22/10/2026) */}
      {peutDecider(d, session) ? (
        <div className="mb-3">
          <EncadreAValider etape={ETAPES.find((e) => e.niveau === d.etape)?.label} montant={formatF(totalDemande(d))}
            consignes={d.etape === 2 ? "Contrôle technique : vérifiez les pièces, leurs références et le camion. En validant, les fiches de pièces et la compatibilité avec ce modèle sont enregistrées à votre nom." : undefined}>
            <BoutonDecision onClick={() => setAction("valider")}><Check className="w-5 h-5" /> Valider cette demande</BoutonDecision>
            <div className="grid grid-cols-2 gap-2">
              <BoutonDecision couleur="orange" onClick={() => setAction("renvoyer")}><Undo2 className="w-5 h-5" /> Renvoyer</BoutonDecision>
              <BoutonDecision couleur="rouge" onClick={() => setAction("refuser")}><X className="w-5 h-5" /> Refuser</BoutonDecision>
            </div>
          </EncadreAValider>
        </div>
      ) : d.statut === "a_valider" && (
        <div className="mb-3"><EncadreEnAttente etape={ETAPES.find((e) => e.niveau === d.etape)?.label} qui={d.etape === 1 ? d.superviseur?.nom : ""} /></div>
      )}
      {/* Ticket exigé avant l'accord final : alerte et bouton bien visibles (signalement du 21/10/2026) */}
      {ticketExige(d) && !(d.ticket?.id || d.lien) && !["cloturee", "annulee", "refusee"].includes(d.statut) && (
        <div className="rounded-2xl border border-red-200 border-l-[5px] border-l-red-500 bg-red-50 p-3 mb-2 space-y-2 shadow-sm">
          <div className="flex gap-2 text-sm font-bold text-red-800"><Ticket className="w-4 h-4 shrink-0 mt-0.5" /><span>Ticket de la panne à choisir : la Direction ne peut pas donner l'accord final sans lui.</span></div>
          {peutLier ? <button onClick={() => setLien(true)} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black text-sm shadow-md">Choisir le ticket de la panne</button>
            : <div className="text-xs text-red-800">À faire par le demandeur, M. Boris, un responsable Maintenance ou la Direction.</div>}
        </div>
      )}
      {/* v343 : fiche au modèle de la demande d'achat (cartes à grande pastille, titres bleu nuit, boutons larges) */}
      <div className="rounded-3xl border border-slate-100 shadow-[0_4px_18px_rgba(15,40,90,0.08)] bg-white p-4 mb-3 text-xs flex gap-3">
        <span aria-hidden className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${TEINTE.bleu}`}><Ticket className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0 space-y-1">
        <div className="text-[15px] font-black text-[#0B1E45] leading-tight">Ticket lié</div>
        {d.ticket?.id || d.lien ? <button onClick={() => ticketEntree && setTicketVu(true)} className="text-left"><b>Ticket lié :</b> <span className="font-mono text-ls-blue-700 underline">{d.ticket?.numero || ticketEntree?.ot_numero || d.lien}</span>{ticketEntree ? ` — ${resumeTicket(ticketEntree).texte}` : ""}</button>
          : <div><b>Sans ticket :</b> {d.motifSansTicket ? `${MOTIFS_SANS_TICKET[d.motifSansTicket.code]}${d.motifSansTicket.precision ? ` (${d.motifSansTicket.precision})` : ""}` : "—"}{ticketExige(d) ? <span className="text-red-700 font-bold"> · ticket exigé avant l'accord final</span> : null}</div>}
        {d.justificationDivergence && <div className="text-amber-800">Écart justifié : {d.justificationDivergence}</div>}
        {(d.liaisons || []).map((x, k) => <div key={k} className="text-slate-500">{formatDateHeure(x.at)} · {x.par?.nom} : {x.avant} → {x.apres}{x.motif ? ` (${x.motif})` : ""}</div>)}
        {peutLier && !(ticketExige(d) && !(d.ticket?.id || d.lien)) && <button onClick={() => setLien(true)} className="mt-1 px-3 py-1 rounded-full bg-white border border-ls-blue-200 text-ls-blue-700 font-bold">Corriger le lien</button>}
        </div>
      </div>
      {ecarts.length > 0 && (
        <div className="rounded-2xl border border-amber-200 border-l-[5px] border-l-amber-500 bg-amber-50 p-3 mb-2 text-xs text-amber-900 space-y-1">
          <b className="flex items-center gap-1.5 text-sm"><AlertTriangle className="w-4 h-4 shrink-0" />Écarts de réception à traiter (la demande ne se clôture pas avant)</b>
          {ecarts.map((x) => <div key={`${x.reception}-${x.anomalie}`}>• {x.quantite} × {d.lignes[x.ligne]?.designation} : {x.motif}{gereEcarts && <button onClick={() => setEcart(x)} className="ml-2 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-400 text-white font-bold shadow-sm">Traiter</button>}</div>)}
        </div>
      )}
      {(d.alertes || []).length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 mb-2 text-xs"><summary className="font-bold cursor-pointer text-slate-700 inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-amber-600" />Alertes de la demande ({d.alertes.length}) : décision et justification</summary>
          {d.alertes.map((a, k) => <div key={k} className="py-0.5 border-b border-slate-100 last:border-0"><b>{a.message}</b> → {a.decision}{a.justification ? ` · « ${a.justification} »` : ""} <span className="text-slate-500">({a.par?.nom}, v{a.version})</span></div>)}
        </details>
      )}
      {aRegulariser.length > 0 && (
        <div className="rounded-2xl border border-red-200 border-l-[5px] border-l-red-500 bg-red-50 p-3 mb-2 text-xs text-red-900">
          <Siren className="w-4 h-4 inline -mt-0.5 mr-1" /><b>Urgence incomplète</b> — {d.justificationIncomplet} · à régulariser avant l'accord final : {aRegulariser.map(({ l, i }) => `ligne ${i + 1} (${l.designation})`).join(", ")}
          <button onClick={() => setRegul(true)} className="ml-2 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-red-600 to-red-500 text-white font-bold shadow-sm">Régulariser</button>
        </div>
      )}
      {(d.reachats || []).length > 0 && (
        <div className={`rounded-2xl border border-l-[5px] p-3 mb-2 text-xs ${d.troisiemeAchat ? "border-red-200 border-l-red-500 bg-red-50 text-red-900" : "border-amber-200 border-l-amber-500 bg-amber-50 text-amber-900"}`}>
          <b className="flex items-center gap-1.5 text-sm"><History className="w-4 h-4 shrink-0" />{d.troisiemeAchat ? "Ce dossier constituerait un 3e achat de la même pièce" : "Achats précédents de la même pièce"}</b>
          {d.reachats.map((x, k) => <div key={k}>• {texteReachat(x)}</div>)}
          {d.motifReachat && <div><b>Motif du réachat :</b> {d.motifReachat}</div>}
        </div>
      )}
      <BlocA className="mt-3" titre={`${estPrestation(d) ? "Prestations" : "Pièces"} (${d.lignes.length})`} sous={estPrestation(d) ? "Détail de chaque prestation" : "Détail, quantités reçues et posées"} Icone={estPrestation(d) ? Hammer : Package} teinte="orange">
      <div className="space-y-2">
      {d.lignes.map((l, i) => {
        const a = l.articleId ? articles.find((x) => x.id === l.articleId) : null;
        const c = a && materiel ? compatibiliteEtendue(a, materiel, articles) : null;
        const q = quantitesLigne(l, d);
        return (
        <div key={i} className="rounded-2xl border border-slate-100 border-l-4 border-l-ls-orange-400 bg-white shadow-sm p-2.5 text-xs space-y-2">
          {/* v386 : ligne au modèle de la maquette de David (photo, désignation, quantité, montant ; informations en tuiles ; compatibilité ; quantités) */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <div className="relative shrink-0">
              {l.photos?.[0] ? <a href={l.photos[0].url} target="_blank" rel="noreferrer"><img src={l.photos[0].url} alt="" className="w-12 h-12 object-cover rounded-xl ring-1 ring-slate-200" /></a>
                : <span className="w-12 h-12 rounded-xl bg-ls-orange-50 text-ls-orange-600 flex items-center justify-center"><Wrench className="w-5 h-5" /></span>}
              <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-ls-orange-500 text-white text-[10.5px] font-black flex items-center justify-center ring-2 ring-white">{i + 1}</span>
              {(l.photos || []).length > 1 && <span className="absolute -bottom-1 -right-1 px-1 rounded bg-slate-800 text-white text-[9.5px] font-bold">+{l.photos.length - 1}</span>}
            </div>
            <div className="flex-1 min-w-[7rem]">
              <div className="text-[13.5px] font-black text-[#0B1E45] leading-snug mot-entier">{l.designation}</div>
              <span className="mt-1 inline-flex items-center gap-1 rounded-lg bg-ls-orange-50 text-ls-orange-800 px-2 py-0.5 text-[11px] font-bold"><Package className="w-3.5 h-3.5" />{l.qte} {l.unite}</span>
            </div>
            <div className="ml-auto shrink-0 rounded-xl bg-ls-orange-50 px-2.5 py-1.5 text-center">
              <div className="text-[10px] font-bold text-slate-600">Montant total</div>
              <div className="font-chiffres text-[14px] font-black text-[#0B1E45] whitespace-nowrap leading-tight">{formatF(totalLigne(l))}</div>
              {Number(l.pu) > 0 && <div className="text-[10px] text-slate-600 whitespace-nowrap">{l.qte} × {formatF(Number(l.pu))}</div>}
            </div>
          </div>
          <TuilesInfosLigne items={[
            l.ref && [Hash, "bg-violet-100 text-violet-700", "Référence", <span className="text-violet-800 [overflow-wrap:anywhere]">{l.ref}</span>],
            l.fournisseur && [Store, "bg-emerald-100 text-emerald-700", "Fournisseur", <span className="text-emerald-800">{l.fournisseur}</span>],
            l.articleId && [Layers, "bg-indigo-100 text-indigo-700", "Fiche de la pièce", <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><button onClick={() => setFicheVue(l.articleId)} className="text-ls-blue-700 underline text-left whitespace-nowrap">{l.articleCode}</button>{a ? <PastilleArticle a={a} /> : null}</span>, true],
          ]} />
            {/* Fiche de pièce à valider : encadré bien visible (signalement du 22/10/2026) */}
                {a && a.statut !== "active" && (() => {
                  const manques = manquesValidation(a, gabarits);
                  return (
                    <div className="mt-1.5 rounded-xl border-2 border-amber-400 bg-amber-50 p-2.5 space-y-1.5">
                      <div className="text-sm font-black text-amber-900">📋 Fiche de pièce {a.code} : {a.statut === "a_valider" || a.statut === "brouillon" ? "à valider" : STATUTS_ARTICLE[a.statut]?.nom}</div>
                      {manques.length > 0
                        ? <div className="text-xs text-amber-900">Fiche incomplète : {manques.join(" ")} {valideurArt ? "Ouvrez la fiche pour la compléter, puis validez-la." : "M. Boris (ou son suppléant) doit la compléter."} Le visa de la demande n'est pas bloqué pour autant.</div>
                        : <div className="text-xs text-amber-900">{valideurArt ? "La fiche est complète : validez-la pour l'ajouter au référentiel (le visa technique la valide aussi automatiquement)." : "À valider par M. Boris (ou son suppléant) ; son visa technique la valide automatiquement."}</div>}
                      {valideurArt && (
                        <div className="grid grid-cols-2 gap-2">
                          {!manques.length && ["a_valider", "brouillon"].includes(a.statut) && <button onClick={() => lancer(onToast, "changerStatutArticle", { id: a.id, action: "valider" }, "Fiche validée")} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-black">✅ Valider la fiche</button>}
                          <button onClick={() => setFicheVue(l.articleId)} className={`py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-black ${manques.length ? "col-span-2" : ""}`}>{manques.length ? "✏️ Ouvrir et compléter la fiche" : "Voir la fiche"}</button>
                        </div>
                      )}
                    </div>
                  );
                })()}
            {c && <BandeauCompat c={c} action={valideurArt && !niveauConfirme(c.niveau) && c.niveau !== "incompatible" ? <button onClick={() => setConfirmer(a)} className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-[11px] font-bold">Confirmer pour {materiel.modele || materiel.id}</button> : null} />}
            {l.motifMalgreStock ? <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-amber-800">Acheté malgré le stock : {l.motifMalgreStock}</div> : null}
            <TuilesQuantites q={q} />
            {!estPrestation(d) && (Number(l.qte) || 0) > 0 && ((Number(l.recue) || 0) > 0 || (Number(l.montee) || 0) > 0) && (() => {
              const q = Number(l.qte); const rc = Math.min(1, (Number(l.recue) || 0) / q); const po = Math.min(1, (Number(l.montee) || 0) / q);
              return <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden relative" title={`Reçu ${l.recue || 0} · posé ${l.montee || 0} sur ${q}`}>
                <span className="absolute inset-y-0 left-0 bg-emerald-400" style={{ width: `${rc * 100}%` }} /><span className="absolute inset-y-0 left-0 bg-violet-500" style={{ width: `${po * 100}%` }} /></div>;
            })()}
            {(l.montages || []).map((m, k) => (
              <div key={k} className="mt-1 text-[11px] text-slate-600 rounded-xl bg-slate-50 border border-slate-100 px-2 py-1"><Wrench className="w-3 h-3 inline -mt-0.5 mr-1 text-ls-blue-600" />{m.datePose || ""} · {m.immat || d.immat} · {m.qte} posé(s) par {m.technicien}{m.compteur != null ? ` · ${m.compteur} ${m.unite || "km"}` : ""}{m.serie ? ` · n° ${m.serie}` : ""}
                {m.garantieMois ? ` · garantie jusqu'au ${new Date(finGarantie(m)).toISOString().slice(0, 10)}` : ""}{m.resultat ? ` · essai ${RESULTATS_TEST[m.resultat]}` : ""}{m.deposee?.etat ? ` · déposée : ${ETATS_DEPOSEE[m.deposee.etat]}` : ""}
                {m.defaillance ? <b className="text-red-700"> · défaillance le {m.defaillance.date} : {m.defaillance.description}</b> : <button onClick={() => setDefaillance({ ligne: i, montage: k })} className="ml-1 underline text-red-700">défaillance ?</button>}
              </div>
            ))}
        </div>
        );
      })}
      </div>
      <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white px-4 py-3 flex items-center gap-3 shadow-md">
        <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><CircleDollarSign className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0"><div className="text-[11px] font-bold text-white/80">Total de la demande</div>
          <div className="text-xs text-white/80">{d.lignes.length} ligne{d.lignes.length > 1 ? "s" : ""} · {d.lignes.reduce((n, l) => n + (Number(l.qte) || 0), 0)} unité(s)</div></div>
        <ValeurAjustee className="font-chiffres text-xl font-black">{formatF(totalDemande(d))}</ValeurAjustee>
      </div>
      </BlocA>
      <BlocA className="mt-3" titre={`Devis / proformas${(d.devis || []).length ? ` (${d.devis.length})` : ""}`} sous="Documents du fournisseur joints à la demande" Icone={FileText} teinte="ciel">
        {(d.devis || []).length > 0 ? <div className="flex flex-wrap gap-1.5">{d.devis.map((p, k) => <a key={k} href={p.url} target="_blank" rel="noreferrer" className="max-w-full px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-100 text-xs text-sky-900 font-bold inline-flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 shrink-0" /><span className="truncate">{p.nom || "Devis"}</span></a>)}</div>
          : <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">Aucun devis joint{estPrestation(d) ? "." : " : obligatoire avant la validation de Mme Tano."}</p>}
      </BlocA>
      <BlocA className="mt-3" titre="Circuit de validation" sous={`Visas de la version ${d.version || 1} · ${valables.filter((v) => etapesDe(d).includes(v.etape)).length} sur ${etapesDe(d).length} donnés`} Icone={ListChecks} teinte="bleu">
        <VisasDemande d={d} valables={valables} />
      </BlocA>
      <div className="grid grid-cols-2 gap-2 mt-3 [&>*]:flex [&>*]:items-center [&>*]:justify-center [&>*]:gap-1.5 [&>*]:py-3 [&>*]:rounded-2xl [&>*]:text-sm [&>*]:font-black [&>*:last-child:nth-child(odd)]:col-span-2 [&>p]:col-span-2 [&>p]:!text-xs [&>p]:!justify-start">
        {session?.support && d.statut === "a_valider" && d.etape === 4 && <p className="w-full text-xs font-bold text-amber-800 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">Accord final réservé à M. ou Mme SOULAMA : le compte support ne peut pas le donner.</p>}
        {peutModifier && <button onClick={onModifier} className="px-4 py-2 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-xs">{d.statut === "renvoyee" ? "Corriger et renvoyer" : "Compléter / soumettre"}</button>}
        {(d.demandeur?.uid === moi || ["TECH", "RAF", "DG"].includes(session.roleCaisse)) && ["brouillon", "renvoyee", "a_valider"].includes(d.statut) && d.etape <= 3 && (
          <label className="px-4 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 text-xs font-bold cursor-pointer">+ Devis<input type="file" accept="application/pdf,image/*" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            try { const p = await envoyerProforma(f); await lancer(onToast, "joindreDevisPieces", { id: d.id, devis: [{ ...p, nom: p.nom || "Devis" }] }, "Devis joint"); } catch (er) { onToast("❌ " + messageErreur(er), "err"); }
          }} /></label>
        )}
        {!estPrestation(d) && (["CAISSE", "RAF", "DG", "TECH"].includes(session.roleCaisse) || session.support) && ["approuvee", "commandee"].includes(d.statut) && <button onClick={() => setAction("livraison")} className="px-4 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 text-xs font-bold flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> En livraison</button>}
        {!estPrestation(d) && responsable && d.demandeur?.uid !== moi && ["approuvee", "commandee", "en_livraison", "recue_partielle"].includes(d.statut) && <button onClick={() => setAction("reception")} className="px-4 py-2 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-bold shadow-md flex items-center gap-1"><PackageCheck className="w-3.5 h-3.5" /> Réception</button>}
        {(responsable || d.demandeur?.uid === moi) && d.lignes.some((l) => (l.recue || 0) > (l.montee || 0)) && <button onClick={() => setAction("montage")} className="px-4 py-2 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold shadow-md flex items-center gap-1"><Wrench className="w-3.5 h-3.5" /> Montage</button>}
        {!d.paiement && estOuverte(d) && (gestion || (d.demandeur?.uid === moi && ["a_valider", "renvoyee"].includes(d.statut))) && <button onClick={() => setAction("annuler")} className="px-4 py-2 rounded-full bg-white border border-red-200 text-red-700 text-xs font-bold">Annuler</button>}
        {d.demandeur?.uid === moi && d.statut === "brouillon" && <button onClick={() => setAction("annuler")} className="px-4 py-2 rounded-full bg-white border border-red-200 text-red-700 text-xs font-bold">Annuler</button>}
      </div>
      {d.paiement && <BlocJustificatif d={d} moi={moi} session={session} onToast={onToast} />}
      {d.receptions?.length > 0 && <BlocA className="mt-3" titre={`Réceptions (${d.receptions.length})`} sous="Livraisons reçues sur le site" Icone={PackageCheck} teinte="vert"><div className="space-y-1.5">{d.receptions.map((r, k) => (
        <div key={k} className={`flex gap-2.5 rounded-xl border px-2.5 py-2 text-xs ${r.anomalies?.length ? "border-amber-200 bg-amber-50/60" : "border-emerald-100 bg-emerald-50/50"}`}>
          <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0"><PackageCheck className="w-4 h-4" /></span>
          <div className="min-w-0 flex-1"><div className="font-bold text-slate-900">{formatDateHeure(r.at)}{r.bl ? <span className="ml-1.5 font-mono text-slate-600">BL {r.bl}</span> : null}</div><div className="text-slate-600">{r.par?.nom}</div>
            {r.anomalies?.length ? <div className="mt-0.5 font-bold text-amber-800"><AlertTriangle className="w-3 h-3 inline -mt-0.5 mr-1" />{r.anomalies.map((a) => `${a.quantite} non conforme(s) : ${a.motif}`).join(", ")}</div> : null}</div>
        </div>
      ))}</div></BlocA>}
      <BlocA className="mt-3" titre="Historique" sous="Toutes les actions sur la demande" Icone={History} teinte="ardoise">
        <HistoriqueFiche lignes={(d.histo || []).slice().reverse().map((h) => ({ quand: formatDateHeure(h.at), titre: h.action, par: h.par?.nom, note: h.note }))} />
      </BlocA>
      {action && <FenetreAction d={d} action={action} onToast={onToast} onClose={() => setAction(null)} />}
      {confirmer && materiel && <EditeurCompat a={confirmer} valideur materiels={materiels} initial={{ portee: "modele", modele: materiel.modele, statut: "validee_ls" }} onToast={onToast} onClose={() => setConfirmer(null)} />}
      {ticketVu && ticketEntree && <FicheTicket ticket={ticketEntree} entries={entries} demandes={demandes} session={session} onClose={() => setTicketVu(false)} />}
      {lien && <FenetreLien d={d} entries={entries} sites={sites} onToast={onToast} onClose={() => setLien(false)} />}
      {ecart && <FenetreEcart d={d} ecart={ecart} onToast={onToast} onClose={() => setEcart(null)} />}
      {defaillance && <FenetreDefaillance d={d} {...defaillance} onToast={onToast} onClose={() => setDefaillance(null)} />}
      {regul && <FenetreRegularisation d={d} lignes={aRegulariser} onToast={onToast} onClose={() => setRegul(false)} />}
      {ficheArt && <FicheArticle a={ficheArt} articles={articles} gabarits={gabarits} materiels={materiels} session={session} cfgOps={cfgOps} stock={stock} demandes={demandes} onToast={onToast} onClose={() => setFicheVue(null)} onOuvrir={setFicheVue} />}
    </Fenetre>
  );
}

/**
 * Pièce justificative après le paiement (26/10/2026, même règle que la Caisse) : facture, reçu d'achat ou reçu de
 * prestation de service. La preuve de transfert Wave n'en est pas une (la comptabilité la joint comme reçu de paiement).
 */
function BlocJustificatif({ d, moi, session, onToast }) {
  const [ouvert, setOuvert] = useState(false);
  const j = d.justificatif;
  const peut = !j && (d.demandeur?.uid === moi || ["TECH", "RAF", "DG"].includes(session?.roleCaisse));
  return (
    <div className={`mt-3 rounded-3xl border border-l-[5px] p-4 shadow-sm space-y-2 ${j ? "border-emerald-200 border-l-emerald-500 bg-emerald-50" : "border-amber-200 border-l-amber-500 bg-amber-50"}`}>
      <div className="flex items-center gap-3"><span aria-hidden className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${j ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{j ? <CheckCircle2 className="w-5 h-5" /> : <FileText className="w-5 h-5" />}</span>
        <span className="text-[15px] font-black text-[#0B1E45] leading-tight">{j ? "Pièce justificative" : "Pièce justificative à joindre"}</span></div>
      {j?.sansRecu ? <div className="text-sm">Sans reçu — {j.motif} · {j.validation === "validee" ? "validé par la Direction" : "validation de la Direction attendue"}</div>
        : j ? <div className="text-sm"><b>{NATURES_JUSTIFICATIF[j.nature] || "Document"}</b> · {j.par?.nom} · {formatDateHeure(j.at)}{j.note ? ` · ${j.note}` : ""}{j.photo?.url && <> · <a href={j.photo.url} target="_blank" rel="noopener noreferrer" className="text-ls-blue-700 underline">voir</a></>}</div>
        : <div className="text-sm text-amber-900">La demande est payée : joignez la <b>facture</b>, le <b>reçu d'achat</b> ou le <b>reçu de prestation de service</b>. La preuve de transfert Wave n'est pas acceptée.</div>}
      {peut && <button onClick={() => setOuvert(true)} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-400 text-white font-black shadow-md text-sm flex items-center justify-center gap-2"><Paperclip className="w-5 h-5" />Joindre la pièce justificative</button>}
      {ouvert && <FenetreJustificatif d={d} onToast={onToast} onClose={() => setOuvert(false)} />}
    </div>
  );
}
function FenetreJustificatif({ d, onToast, onClose }) {
  const [nature, setNature] = useState("");
  const [fichier, setFichier] = useState(null);
  const [note, setNote] = useState("");
  const [sansRecu, setSansRecu] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const ok = sansRecu ? note.trim().length >= 4 : !!(NATURES_JUSTIFICATIF[nature] && fichier);
  const go = async () => {
    setEnvoi(true);
    try {
      const photo = fichier ? await envoyerProforma(fichier) : null;
      const data = sansRecu ? { pdr: d.id, sansRecu: note, photo } : { pdr: d.id, nature, note, photo: { ...photo, label: NATURES_JUSTIFICATIF[nature] } };
      if (await lancer(onToast, "joindreJustificatifPdr", data, "Pièce justificative enregistrée")) { onClose(); return; }
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Fenetre titre={`Pièce justificative — ${d.id}`} onClose={onClose}>
      <label className="flex items-start gap-2 text-sm rounded-xl bg-amber-50 border border-amber-200 p-2.5 mb-2"><input type="checkbox" checked={sansRecu} onChange={(e) => setSansRecu(e.target.checked)} className="mt-1" />
        <span><b>Pas de reçu</b> (dépannage sur la route, paiement sur place…) : indiquez le motif ; la Direction validera l'opération.</span></label>
      {sansRecu ? <Champ label="Motif d'absence de reçu" requis><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ> : <>
        <Champ label="Document joint" requis>
          <div className="space-y-1.5">
            {Object.entries(NATURES_JUSTIFICATIF).map(([k, l]) => (
              <label key={k} className={`flex items-center gap-2 text-sm rounded-xl border-2 p-2.5 cursor-pointer ${nature === k ? "border-ls-blue-500 bg-ls-blue-50 font-bold shadow-sm" : "border-slate-200 bg-white"}`}>
                <input type="radio" name="natureJustifPdr" checked={nature === k} onChange={() => setNature(k)} className="w-4 h-4" /> {l}
              </label>
            ))}
          </div>
        </Champ>
        <div className="rounded-xl bg-red-50 border border-red-200 border-l-[5px] border-l-red-500 p-2.5 text-xs text-red-800 mb-2"><b>La preuve de transfert Wave n'est pas acceptée</b> comme pièce justificative : elle montre que l'argent a été envoyé, pas ce qu'il a payé.</div>
        <Champ label="Photo ou PDF du document" requis><input type="file" accept="image/*,application/pdf" onChange={(e) => setFichier(e.target.files?.[0] || null)} className="block w-full text-sm" /></Champ>
        <Champ label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} placeholder="ex. Facture n° 0245 ETS SENE" /></Champ>
      </>}
      <button disabled={envoi || !ok} onClick={go} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-400 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer la pièce justificative"}</button>
    </Fenetre>
  );
}

function FenetreAction({ d, action, onToast, onClose }) {
  const [note, setNote] = useState("");
  const [bl, setBl] = useState("");
  const [lignes, setLignes] = useState(d.lignes.map((l, i) => ({ index: i, conforme: Math.max(0, l.qte - (l.recue || 0)), nonConforme: 0, motif: "" })));
  const [photo, setPhoto] = useState(null);
  const [mont, setMont] = useState({ index: d.lignes.findIndex((l) => (l.recue || 0) > (l.montee || 0)), qte: "", technicien: "", ot: "" });
  const [pose, setPose] = useState({ datePose: new Date().toISOString().slice(0, 10), immat: d.immat, compteur: "", unite: getEngin(d.immat)?.compteur === "h" ? "h" : "km", serie: "", garantieMois: "", deposee: { etat: "", serie: "", note: "" }, test: "", resultat: "" });
  const [liv, setLiv] = useState({ transporteur: "", reference: "", arriveePrevue: "" });
  const [envoi, setEnvoi] = useState(false);
  // Refus du serveur : message affiché dans la fenêtre elle-même (signalement du 22/10/2026)
  const [erreur, setErreur] = useState("");
  const titres = { valider: "Valider", renvoyer: "Renvoyer pour correction", refuser: "Refuser", annuler: "Annuler la demande", reception: "Réception sur site", montage: "Montage", livraison: "En livraison" };
  const go = async () => {
    setEnvoi(true); setErreur("");
    let ok;
    if (["valider", "renvoyer", "refuser"].includes(action)) ok = await lancer(onToast, "deciderDemandePieces", { id: d.id, decision: action, note, version: d.version }, titres[action], setErreur);
    else if (action === "annuler") ok = await lancer(onToast, "annulerDemandePieces", { id: d.id, motif: note }, "Demande annulée", setErreur);
    else if (action === "reception") ok = await lancer(onToast, "receptionnerPieces", { id: d.id, bl, photo, observation: note, lignes: lignes.filter((l) => Number(l.conforme) || Number(l.nonConforme)) }, "Réception enregistrée", setErreur);
    else if (action === "montage") ok = await lancer(onToast, "monterPiece", { id: d.id, ...mont, pose }, "Montage enregistré", setErreur);
    else ok = await lancer(onToast, "marquerLivraisonPieces", { id: d.id, ...liv }, "Livraison enregistrée", setErreur);
    setEnvoi(false);
    if (ok) onClose();
  };
  const motifRequis = ["renvoyer", "refuser", "annuler"].includes(action);
  // v344 : bouton de confirmation coloré selon l'action (même principe que la Caisse)
  const BOUTONS = {
    valider: ["Valider la demande", Check, "from-emerald-600 to-emerald-500"], renvoyer: ["Renvoyer au demandeur", Undo2, "from-ls-orange-500 to-ls-orange-400"],
    refuser: ["Refuser la demande", X, "from-red-600 to-red-500"], annuler: ["Annuler la demande", Ban, "from-red-600 to-red-500"],
    reception: ["Enregistrer la réception", PackageCheck, "from-emerald-600 to-emerald-500"], montage: ["Enregistrer le montage", Wrench, "from-ls-blue-800 to-ls-blue-600"],
    livraison: ["Enregistrer la livraison", Truck, "from-ls-blue-800 to-ls-blue-600"],
  };
  const [libBouton, IcBouton, degrade] = BOUTONS[action] || ["Confirmer", Check, "from-ls-blue-800 to-ls-blue-600"];
  return (
    <Fenetre titre={titres[action]} sous={`${d.id} · ${libelleMateriel(d)} · ${formatF(totalDemande(d))}`} onClose={onClose}>
      <EncadreRefus message={erreur} />
      {action === "reception" && (<>
        {d.lignes.map((l, i) => (l.recue || 0) < l.qte && (
          <div key={i} className="rounded-2xl border border-slate-100 border-l-4 border-l-ls-orange-400 bg-slate-50/60 p-3 text-xs space-y-2">
            <div className="flex items-center gap-2"><Package aria-hidden className="w-4 h-4 text-ls-orange-600 shrink-0" /><b className="text-[13px] text-[#0B1E45] min-w-0 mot-entier">{l.designation}</b><span className="ml-auto shrink-0 text-slate-500">reste {l.qte - (l.recue || 0)} {l.unite}</span></div>
            <div className="grid grid-cols-3 gap-1.5 text-[10.5px] font-bold text-slate-500"><span>Conformes</span><span>Non conformes</span><span>Anomalie</span></div>
            <div className="grid grid-cols-3 gap-1.5">
              <input value={lignes[i].conforme} inputMode="decimal" onChange={(e) => setLignes(lignes.map((x, j) => (j === i ? { ...x, conforme: e.target.value } : x)))} className={classeChamp} placeholder="Conformes" />
              <input value={lignes[i].nonConforme} inputMode="decimal" onChange={(e) => setLignes(lignes.map((x, j) => (j === i ? { ...x, nonConforme: e.target.value } : x)))} className={classeChamp} placeholder="Non conformes" />
              <input value={lignes[i].motif} onChange={(e) => setLignes(lignes.map((x, j) => (j === i ? { ...x, motif: e.target.value } : x)))} className={classeChamp} placeholder="Anomalie" />
            </div>
          </div>
        ))}
        <Champ label="N° du bon de livraison" requis><input value={bl} onChange={(e) => setBl(e.target.value)} className={classeChamp} /></Champ>
        <label className={`flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-3 py-3 text-sm font-black cursor-pointer ${photo ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-sky-300 bg-sky-50/40 text-ls-blue-700"}`}><Camera className="w-5 h-5" /> {photo ? "Photo jointe ✓" : "Photo du colis / BL"}<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { setPhoto(await envoyerPhotoCaisse(await compresserImage(f), "Réception")); } catch (er) { onToast("❌ " + messageErreur(er), "err"); } }} /></label>
      </>)}
      {action === "montage" && (<>
        <Champ label="Pièce"><Select value={mont.index} onChange={(e) => setMont({ ...mont, index: Number(e.target.value) })} className={classeChamp}>{d.lignes.map((l, i) => (l.recue || 0) > (l.montee || 0) && <option key={i} value={i}>{l.designation} (reçu {l.recue}, monté {l.montee || 0})</option>)}</Select></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Quantité montée" requis><input value={mont.qte} inputMode="decimal" onChange={(e) => setMont({ ...mont, qte: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="OT / bon de travail"><input value={mont.ot} onChange={(e) => setMont({ ...mont, ot: e.target.value })} className={classeChamp} placeholder="OT-2026-…" /></Champ>
        </div>
        <Champ label="Technicien" requis><input value={mont.technicien} onChange={(e) => setMont({ ...mont, technicien: e.target.value })} className={classeChamp} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date de pose" requis><input type="date" value={pose.datePose} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setPose({ ...pose, datePose: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Posée sur"><Select value={pose.immat} onChange={(e) => setPose({ ...pose, immat: e.target.value })} className={classeChamp}>{ENGINS.filter((x) => x.famille !== "ATTELAGES").map((x) => <option key={x.id} value={x.id}>{x.id} — {x.marque}</option>)}</Select></Champ>
          <Champ label={`Compteur (${pose.unite})`}><input value={pose.compteur} inputMode="numeric" onChange={(e) => setPose({ ...pose, compteur: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="N° de série / lot de la pièce"><input value={pose.serie} onChange={(e) => setPose({ ...pose, serie: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Garantie (mois)"><input value={pose.garantieMois} inputMode="numeric" onChange={(e) => setPose({ ...pose, garantieMois: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Pièce déposée" requis><Select value={pose.deposee.etat} onChange={(e) => setPose({ ...pose, deposee: { ...pose.deposee, etat: e.target.value } })} className={classeChamp} recherche={false}><option value="">Choisir…</option>{Object.entries(ETATS_DEPOSEE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
        </div>
        <Champ label="Essai après pose" requis><input value={pose.test} onChange={(e) => setPose({ ...pose, test: e.target.value })} className={classeChamp} placeholder="ex. essai de freinage sur 2 km" /></Champ>
        <Champ label="Résultat" requis><Select value={pose.resultat} onChange={(e) => setPose({ ...pose, resultat: e.target.value })} className={classeChamp} recherche={false}><option value="">Choisir…</option>{Object.entries(RESULTATS_TEST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
      </>)}
      {action === "livraison" && (<>
        <Champ label="Transporteur / camion LS"><input value={liv.transporteur} onChange={(e) => setLiv({ ...liv, transporteur: e.target.value })} className={classeChamp} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Référence d'expédition"><input value={liv.reference} onChange={(e) => setLiv({ ...liv, reference: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Arrivée prévue"><input type="date" value={liv.arriveePrevue} onChange={(e) => setLiv({ ...liv, arriveePrevue: e.target.value })} className={classeChamp} /></Champ>
        </div>
      </>)}
      {!["montage", "livraison"].includes(action) && <Champ label={motifRequis ? "Motif" : "Commentaire"} requis={motifRequis}><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>}
      <div className="flex gap-2 pt-1">
        <button disabled={envoi || (motifRequis && note.trim().length < 4) || (action === "reception" && !bl.trim())} onClick={go}
          className={`flex-1 flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-gradient-to-r ${degrade} disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md`}>{envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <IcBouton className="w-5 h-5" />}{envoi ? "Envoi…" : libBouton}</button>
        <button onClick={onClose} disabled={envoi} className="px-4 py-3 rounded-2xl bg-white border border-slate-200 shadow-sm font-bold text-slate-700 text-sm">Fermer</button>
      </div>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Lot P3 : correction du lien, régularisation
function FenetreLien({ d, entries, sites, onToast, onClose }) {
  const [t, setT] = useState(d.ticket?.id ? entries.find((e) => e.id === d.ticket.id) || null : null);
  const [choix, setChoix] = useState(false);
  const [sans, setSans] = useState(d.motifSansTicket || null);
  const [just, setJust] = useState(d.justificationDivergence || "");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const div = t ? divergencesTicket(instantaneTicket(t), d) : [];
  const ok = (t || (sans?.code && (sans.code !== "autre" || (sans.precision || "").trim().length >= 4))) && (!div.length || just.trim().length >= 4) && (d.statut === "brouillon" || motif.trim().length >= 4);
  return (
    <Fenetre titre="Corriger le ticket lié" onClose={onClose}>
      <p className="text-xs text-slate-600">L'ancien lien reste dans l'historique (ancienne et nouvelle valeur, auteur, motif). Un achat d'entretien se reclasse en « Sans ticket : entretien préventif » : il sort alors des coûts de panne.</p>
      <button onClick={() => setChoix(true)} className="w-full text-left rounded-xl border-2 border-slate-200 p-2 text-sm">{t ? `🎫 ${resumeTicket(t).texte}` : "Choisir le ticket…"}</button>
      {t && <button onClick={() => setT(null)} className="text-xs text-slate-500 underline">Pas de ticket</button>}
      {!t && <Select value={sans?.code || ""} onChange={(e) => setSans(e.target.value ? { code: e.target.value, precision: sans?.precision || "" } : null)} className={classeChamp} recherche={false}>
        <option value="">Sans ticket : motif…</option>{Object.entries(MOTIFS_SANS_TICKET).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}
      {!t && sans?.code === "autre" && <input value={sans.precision || ""} onChange={(e) => setSans({ ...sans, precision: e.target.value })} className={classeChamp} placeholder="Préciser *" />}
      {div.length > 0 && <><p className="text-xs font-bold text-red-800">⚠ {div.join(" ; ")}</p><input value={just} onChange={(e) => setJust(e.target.value)} className={classeChamp} placeholder="Justifier l'écart *" /></>}
      {d.statut !== "brouillon" && <Champ label="Motif de la correction" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={envoi || !ok} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "lierTicketDemande", { id: d.id, ticketId: t?.id || null, motifSansTicket: t ? null : sans, justificationDivergence: just, motif }, "Lien corrigé")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Enregistrer"}</button>
      {choix && <SelecteurTicket entries={entries} sites={sites} immat={d.immat} onClose={() => setChoix(false)} onChoisir={(e) => { setT(e); setChoix(false); }} />}
    </Fenetre>
  );
}

function FenetreRegularisation({ d, lignes, onToast, onClose }) {
  const [v, setV] = useState(lignes.map(({ l, i }) => ({ index: i, ref: l.ref || "", photos: [], designation: l.designation, manquePhoto: !(l.photos || []).length })));
  const [envoi, setEnvoi] = useState(false);
  const maj = (k, c) => setV(v.map((x, j) => (j === k ? { ...x, ...c } : x)));
  const photo = async (k, f) => { try { const p = await envoyerPhotoCaisse(await compresserImage(f), `Régularisation ligne ${v[k].index + 1}`); maj(k, { photos: [...v[k].photos, p] }); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } };
  return (
    <Fenetre titre="Régulariser la demande urgente" onClose={onClose}>
      {v.map((x, k) => (
        <div key={x.index} className="border-b border-slate-100 pb-2 space-y-1">
          <b className="text-sm">Ligne {x.index + 1} : {x.designation}</b>
          <input value={x.ref} onChange={(e) => maj(k, { ref: e.target.value })} className={classeChamp} placeholder="Référence fabricant / compatible" />
          <label className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50/40 px-3 py-2.5 text-xs font-black text-ls-blue-700 cursor-pointer"><Camera className="w-4 h-4" /> {x.photos.length ? `${x.photos.length} photo(s) ✓` : x.manquePhoto ? "Photo de la pièce *" : "Ajouter une photo"}<input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && photo(k, e.target.files[0])} /></label>
        </div>
      ))}
      <button disabled={envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "regulariserLignesPieces", { id: d.id, lignes: v.map(({ index, ref, photos }) => ({ index, ref, photos })) }, "Régularisation enregistrée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Lot P4 : transfert, écart, défaillance
function FenetreTransfert({ dispo, versSite, demande, onToast, onClose }) {
  const art = dispo.articles[0];
  const [q, setQ] = useState(String(Math.min(dispo.disponible, 1)));
  const [motif, setMotif] = useState(demande ? `Demande ${demande}` : "");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Transfert ${dispo.site} → ${versSite}`} onClose={onClose}>
      <p className="text-sm">{art.part} · disponible à {dispo.site} : <b>{dispo.disponible}</b>{dispo.reserve ? ` (${dispo.reserve} réservé(s))` : ""}</p>
      <Champ label="Quantité" requis><input value={q} inputMode="numeric" onChange={(e) => setQ(e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <p className="text-[11px] text-slate-500">Le stock de {dispo.site} diminue, celui de {versSite} augmente ; le mouvement est signé et gardé. Si la quantité suffit, la ligne de la demande n'a plus besoin d'être achetée.</p>
      <button disabled={envoi || !(Number(q) > 0) || Number(q) > dispo.disponible || motif.trim().length < 4} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "transfererStock", { stockId: art.id, versSite, quantite: Number(q), motif, demande }, "Transfert enregistré")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Transférer"}</button>
    </Fenetre>
  );
}
function FenetreEcart({ d, ecart, onToast, onClose }) {
  const [decision, setDecision] = useState("");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre="Traiter l'écart de réception" onClose={onClose}>
      <p className="text-sm">{ecart.quantite} × {d.lignes[ecart.ligne]?.designation} : {ecart.motif}</p>
      <Champ label="Décision" requis><Select value={decision} onChange={(e) => setDecision(e.target.value)} className={classeChamp} recherche={false}><option value="">Choisir…</option>{Object.entries(DECISIONS_ECART).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
      <Champ label="Détail" requis><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} placeholder="ex. avoir n°, renvoi au fournisseur le…" /></Champ>
      <button disabled={envoi || !decision || note.trim().length < 4} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "traiterEcartPieces", { id: d.id, reception: ecart.reception, anomalie: ecart.anomalie, decision, note }, "Écart traité")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}
function FenetreDefaillance({ d, ligne, montage, onToast, onClose }) {
  const m = d.lignes[ligne].montages[montage];
  const [v, setV] = useState({ date: new Date().toISOString().slice(0, 10), description: "", dateRetrait: "", retourFournisseur: false, reclamation: "" });
  const [envoi, setEnvoi] = useState(false);
  const garantie = finGarantie(m);
  return (
    <Fenetre titre={`Défaillance : ${d.lignes[ligne].designation}`} onClose={onClose}>
      <p className="text-xs text-slate-600">Posée le {m.datePose} sur {m.immat || d.immat}{garantie ? ` · garantie jusqu'au ${new Date(garantie).toISOString().slice(0, 10)}${garantie >= Date.now() ? " (en cours)" : " (terminée)"}` : " · sans garantie renseignée"}</p>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Date de la défaillance" requis><input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Date de retrait"><input type="date" value={v.dateRetrait} onChange={(e) => setV({ ...v, dateRetrait: e.target.value })} className={classeChamp} /></Champ>
      </div>
      <Champ label="Description" requis><input value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} className={classeChamp} /></Champ>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.retourFournisseur} onChange={(e) => setV({ ...v, retourFournisseur: e.target.checked })} /> Retour au fournisseur</label>
      <Champ label="Réclamation (n°, échanges)"><input value={v.reclamation} onChange={(e) => setV({ ...v, reclamation: e.target.value })} className={classeChamp} /></Champ>
      <button disabled={envoi || v.description.trim().length < 4} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "declarerDefaillancePiece", { id: d.id, ligne, montage, defaillance: v }, "Défaillance enregistrée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}
