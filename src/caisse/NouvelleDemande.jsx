// Formulaire de demande (création ou modification). Contrôles en direct avec les
// mêmes règles que le serveur ; brouillon gardé sur le téléphone (caisse-draft).
import { usePlanning, useCasesPlanning } from "../planning/planning-service";
import { TYPES_NOURRITURE, filtrerPersonnesPlanning, avecSitesPlanning } from "../../functions/shared/planning/index.js";
import { refusNourriture, listeRefusNourriture } from "../../functions/shared/planning/grille.js";
import { exigePresence, indexPresences, refusPresence, presentsAvecPointage, listeRefusPresence, explicationPresence, clePresence } from "../../functions/shared/rations/presence.js";
import { droitDuJour } from "../../functions/shared/planning/grille.js";
import Select, { EnTeteMenu, ChampRechercheMenu, TitreGroupe, PastilleChoix, TexteChoix, CaseCoche, CocheRonde, CLASSE_PANNEAU, classeLigne, genreListe } from "../Select";
import ListeCoches from "../ListeCoches";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronDown, Plus, Trash2, Camera, ImagePlus, Wrench, Check, X, AlertTriangle, Loader2, Search, Users, FileText, Wallet, ShieldCheck, Send,
  Layers, ListChecks, Building2, HardHat, MapPin, CalendarDays, Truck, UserCheck, Store, Car, ClipboardList, CreditCard, Smartphone, Banknote, Receipt, Landmark,
  HandCoins, UserRound, MessageSquareText, RotateCcw, Briefcase, Coins, Route, Pencil } from "lucide-react";
import {
  CONSTANTES, ROLE_COURT, executantsPossibles, PHOTO_ANCIENNE_PIECE,
  aujourdhui, formatF, norm, typeDe, estTypePieces, exigencesFamille, lignePiece, calculerTotaux,
  controlerDemande, achatMaintenanceHorsCouloir, MESSAGE_ACHAT_PAR_LA_MAINTENANCE, plafondPrecedent, peutModifier, CAS_SANS_CAMION, POUR_STOCK, estPourStock, SANS_IMMAT,
  peutEtreGroupe, groupeParTrajet, waveValide, nettoyerGroupe, lignesDuGroupe, libelleGroupe, lireSaisieRapide, estMobileMoney, modesPermis, modeImpose,
  listeCamions, nettoyerCamions, listeSites, nettoyerSites,
  estDemandeMaintenance, alerteAchatMaintenance, TEXTE_ALERTE_MAINTENANCE, COULEUR_ALERTE_MAINTENANCE,
  sorteLignes, enginsParLigne, nettoyerLigne, derniersWaves, cleWave, estChauffeurRoute, nonChauffeursRoute, texteNonChauffeursRoute, camionsDesLignes, chauffeursDesLignes, NATURES_ADMIN, postesRation, correspondRecherche,
  achatsRepetes, texteRepetition,
  personnesTransport, nomAvecFonction, chauffeurExige, chauffeurPropose, estServiceHse, postesHse, demandeHorsModuleHse, MESSAGE_HSE_PAR_LE_MODULE,
  justificatifsEnRetard, texteRetardJustificatif,
} from "../../functions/shared/caisse/index.js";
import { messageErreur } from "../session";
import { ENGINS, FAMILLES, getEngin, listeVivante } from "../data/parc";
import { compresserImage, envoyerPhotoCaisse, envoyerProforma, commandeCaisse } from "./caisse-service";
import { EnTeteFenetre, IconeType, Carte, iconeDuChamp, classeChamp, classeSaisie, nomsDesRoles, Visionneuse } from "./ui";
import { TEINTES_ETAPES } from "../EtapesSaisie";
import { corrigerChamps } from "../correction.js";
import { EnTetePage, ValeurAjustee, BoutonRetour } from "../habillage";
import { confirmer } from "../Dialogues";
import { estDemandeEntrainement } from "../../functions/shared/caisse/entrainement.js";
import IconeWave from "../IconeWave";

// Habillage du 09/11/2026, en étapes le 10/11/2026 (demande de David : « les couleurs et les icônes qui vont avec chaque champ,
// chaque mention ou même ligne ») : apparence seulement, mêmes champs, mêmes contrôles, même brouillon.
const TEINTES = {
  bleu: "bg-ls-blue-100 text-ls-blue-700", orange: "bg-ls-orange-100 text-ls-orange-700", vert: "bg-emerald-100 text-emerald-700",
  violet: "bg-violet-100 text-violet-700", ambre: "bg-amber-100 text-amber-700", rose: "bg-rose-100 text-rose-700",
  ciel: "bg-sky-100 text-sky-700", indigo: "bg-indigo-100 text-indigo-700", sarcelle: "bg-teal-100 text-teal-700", ardoise: "bg-slate-200 text-slate-700",
};
const DEGRADES = {
  bleu: "from-ls-blue-700 to-ls-blue-500", orange: "from-ls-orange-600 to-ls-orange-400", vert: "from-emerald-600 to-emerald-400",
  violet: "from-violet-600 to-violet-400", ciel: "from-sky-600 to-sky-400",
};
const FONDS = { bleu: "from-ls-blue-50", orange: "from-ls-orange-50", vert: "from-emerald-50", violet: "from-violet-50", ciel: "from-sky-50" };
const ANNEAUX = { bleu: "ring-ls-blue-100", orange: "ring-ls-orange-100", vert: "ring-emerald-100", violet: "ring-violet-100" };
const TEXTES = { bleu: "text-ls-blue-700", orange: "text-ls-orange-700", vert: "text-emerald-700", violet: "text-violet-700" };
const PALETTE_TYPES = ["bg-ls-blue-50 text-ls-blue-700", "bg-ls-orange-50 text-ls-orange-700", "bg-emerald-50 text-emerald-700", "bg-violet-50 text-violet-700",
  "bg-amber-50 text-amber-700", "bg-rose-50 text-rose-700", "bg-sky-50 text-sky-700", "bg-teal-50 text-teal-700", "bg-indigo-50 text-indigo-700"];

function Section({ n, Icone, teinte = "bleu", titre, sous, children }) {
  // v342 : même carte que la demande d'achat de la Maintenance (grande pastille claire, titre bleu nuit, sous-titre)
  return (
    <section className="bg-white rounded-3xl border border-slate-100 shadow-[0_4px_18px_rgba(15,40,90,0.08)] p-4 space-y-3">
      <header className="flex items-center gap-3">
        <span aria-hidden className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-black ${TEINTES[teinte] || TEINTES.bleu}`}>{Icone ? <Icone className="w-5 h-5" /> : n}</span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-black text-[#0B1E45] leading-tight mot-entier">{titre}</h3>
          {sous && <p className="text-xs text-slate-500 leading-snug">{sous}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

/** Champ avec son icône de couleur ; `manque` (texte) : cadre rouge et message sous le champ ; `bloc` : pas de <label> (groupe de boutons) */
function Champ({ label, requis, children, className = "", icone, teinte = "bleu", manque, bloc }) {
  const Balise = bloc ? "div" : "label";
  const Icone = icone || iconeDuChamp(label);
  return (
    <Balise className={`block text-xs text-slate-700 space-y-1.5 ${className}`}>
      <span className="flex items-center gap-1.5 min-w-0 font-black text-[#0B1E45] leading-tight">
        <span aria-hidden className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${TEINTES[teinte] || TEINTES.bleu}`}><Icone className="w-3 h-3" /></span>
        <span className="min-w-0">{label}{requis && <span className="text-red-600"> *</span>}</span>
      </span>
      {manque ? <div className="rounded-xl ring-2 ring-red-400 ring-offset-2">{children}</div> : children}
      {manque && <span className="flex items-start gap-1 text-[11px] font-bold text-red-600"><AlertTriangle className="w-3 h-3 mt-px shrink-0" />{typeof manque === "string" ? manque : "À remplir"}</span>}
    </Balise>
  );
}

const iconeMode = (m) => (/wave|mobile/i.test(m) ? IconeWave : /esp/i.test(m) ? Banknote : /ch[eè]que/i.test(m) ? Receipt : /virement|banque/i.test(m) ? Landmark : CreditCard);
const dateFr = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? d.split("-").reverse().join("/") : d || "");

const ETAPES = [
  { n: 1, titre: "Nature", sous: "Type, service, site", Icone: Layers, teinte: "bleu" },
  { n: 2, titre: "Lignes", sous: "Détail des montants", Icone: ListChecks, teinte: "orange" },
  { n: 3, titre: "Paiement", sous: "Qui reçoit, qui paie", Icone: Wallet, teinte: "vert" },
  { n: 4, titre: "Envoi", sous: "Récapitulatif", Icone: Send, teinte: "violet" },
];

/** Étape où se corrige un contrôle bloquant (messages de controlerDemande) */
function etapeDuControle(m) {
  if (/motif de ce nouvel achat/i.test(m)) return 4;
  if (/site concerné|objet \/ le motif|Date manquante|poste de dépense HSE|chauffeur (présent|concerné)|personnes concernées/i.test(m)) return 1;
  if (/fournisseur|Bénéficiaire nommé|personne autorisée|exécutant|formule la demande|Photo du devis|se paient uniquement|pour un paiement mobile money|proforma/i.test(m)) return 3;
  return 2;
}

function Etapes({ etape, ko, vus, onAller }) {
  const pct = ((etape - 1) / (ETAPES.length - 1)) * 75;
  return (
    <nav aria-label="Étapes de la demande" className="bg-white rounded-2xl border border-slate-200 shadow-sm px-2 pt-3 pb-2">
      <div className="relative">
        <div aria-hidden className="absolute left-[12.5%] right-[12.5%] top-5 h-1 rounded-full bg-slate-100" />
        <div aria-hidden className="absolute left-[12.5%] top-5 h-1 rounded-full bg-gradient-to-r from-ls-blue-600 via-ls-orange-500 to-violet-500 transition-all duration-300" style={{ width: `${pct}%` }} />
        <ol className="relative grid grid-cols-4">
          {ETAPES.map((e) => {
            const actif = e.n === etape;
            // Envoi : vert seulement quand toute la demande est prête
            const nb = e.n === 4 ? Object.values(ko).flat().length : (ko[e.n] || []).length;
            const fait = vus.has(e.n) || e.n < etape;
            const etat = actif ? "actif" : fait && nb ? "erreur" : fait ? "ok" : "attente";
            return (
              <li key={e.n} className="flex justify-center min-w-0">
                <button type="button" onClick={() => onAller(e.n)} aria-current={actif ? "step" : undefined} className="flex flex-col items-center gap-1 w-full min-w-0">
                  <span className={`relative w-10 h-10 rounded-2xl flex items-center justify-center shadow-sm transition-all ${actif ? `bg-gradient-to-br ${DEGRADES[e.teinte]} text-white ring-4 ${ANNEAUX[e.teinte]} scale-110`
                    : etat === "erreur" ? "bg-red-50 text-red-600 border-2 border-red-300" : etat === "ok" ? "bg-emerald-50 text-emerald-600 border-2 border-emerald-300" : "bg-white text-slate-400 border-2 border-slate-200"}`}>
                    <e.Icone className="w-[18px] h-[18px]" />
                    {!actif && etat === "ok" && <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-white"><Check className="w-2.5 h-2.5" /></span>}
                    {!actif && etat === "erreur" && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-white">{nb}</span>}
                  </span>
                  <span className={`text-[11px] font-black leading-tight ${actif ? TEXTES[e.teinte] : etat === "erreur" ? "text-red-600" : "text-slate-500"}`}>{e.n}. {e.titre}</span>
                  <span className="hidden sm:block text-[10px] text-slate-400 leading-tight">{e.sous}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

/** Bas d'étape : points à compléter (sans bloquer), Retour / Suivant */
function NavEtapes({ etape, ko, vus, onAller }) {
  const suivante = ETAPES[etape];
  const precedente = ETAPES[etape - 2];
  const points = ko[etape] || [];
  return (
    <div className="space-y-2">
      {vus.has(etape) && points.length > 0 && (
        <div className="rounded-2xl border-2 border-red-200 border-l-[6px] border-l-red-500 bg-red-50 p-3 text-xs text-red-800">
          <b className="flex items-center gap-1.5 text-sm"><AlertTriangle className="w-4 h-4 shrink-0" /> {points.length} point{points.length > 1 ? "s" : ""} à compléter dans cette étape</b>
          <ul className="mt-1.5 space-y-1">{points.map((m, i) => <li key={i} className="flex gap-1.5"><X className="w-3.5 h-3.5 mt-px shrink-0" />{m}</li>)}</ul>
          <p className="mt-1.5 text-red-700/80">Vous pouvez continuer et revenir plus tard : l’envoi reste bloqué tant qu’un point est en rouge.</p>
        </div>
      )}
      <div className="flex gap-2">
        {precedente && (
          <button type="button" onClick={() => onAller(etape - 1)} className="flex items-center justify-center gap-1 px-4 py-3.5 rounded-xl border-2 border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50">
            <ChevronLeft className="w-5 h-5" /> Retour
          </button>
        )}
        {suivante && (
          <button type="button" onClick={() => onAller(etape + 1)} className={`flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r ${DEGRADES[suivante.teinte]} text-white font-black shadow-md`}>
            Suivant : {suivante.titre} <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Récapitulatif de l'étape 4 : chaque ligne renvoie à l'étape où elle se modifie */
function Recapitulatif({ v, t, sorte, nbPhotos, config, onAller }) {
  const nbLignes = v.groupe ? v.groupe.length : v.lignes.length;
  const lignes = [
    { e: 1, Icone: Layers, teinte: "bleu", lib: "Nature", val: t.nom },
    { e: 1, Icone: Building2, teinte: "indigo", lib: "Service", val: v.service },
    { e: 1, Icone: MapPin, teinte: "rose", lib: "Site(s)", val: v.site },
    { e: 1, Icone: CalendarDays, teinte: "ciel", lib: "Date", val: dateFr(v.date) },
    { e: 1, Icone: FileText, teinte: "violet", lib: "Objet", val: v.objet },
    { e: 2, Icone: ListChecks, teinte: "orange", lib: sorte === "ration" ? "Personnes" : sorte === "route" ? "Trajets" : "Lignes", val: nbLignes ? `${nbLignes} ligne${nbLignes > 1 ? "s" : ""} · ${formatF(v.montant)}` : "" },
    { e: 3, Icone: Store, teinte: "orange", lib: "Fournisseur / prestataire", val: v.fournisseur },
    { e: 3, Icone: iconeMode(v.mode), teinte: "vert", lib: "Mode de paiement", val: v.mode },
    { e: 3, Icone: HandCoins, teinte: "vert", lib: "Bénéficiaire global", val: v.benef },
    { e: 3, Icone: Wallet, teinte: "sarcelle", lib: "Exécutant du paiement", val: v.executantNom },
    { e: 3, Icone: UserRound, teinte: "indigo", lib: "Demande formulée par", val: v.demandeurNom },
    { e: 3, Icone: Camera, teinte: "ciel", lib: "Photos justificatives", val: nbPhotos ? `${nbPhotos} photo${nbPhotos > 1 ? "s" : ""}` : "Aucune" },
  ];
  return (
    <Section Icone={ClipboardList} teinte="violet" titre="Récapitulatif" sous="Touchez une ligne pour la modifier">
      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
        {lignes.map((x, i) => (
          <li key={i}>
            <button type="button" onClick={() => onAller(x.e)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
              <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${TEINTES[x.teinte]}`}><x.Icone className="w-4 h-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10.5px] font-bold text-slate-500">{x.lib}</span>
                <span className="block text-sm font-bold text-slate-900 mot-entier">{x.val || <span className="text-slate-400 font-medium">—</span>}</span>
              </span>
              <Pencil className="w-4 h-4 text-slate-300 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
      <div className="rounded-2xl border border-ls-blue-100 overflow-hidden text-sm">
        <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3 bg-slate-50">
          <span className="text-slate-600">Montant</span><span className="text-right font-bold">{formatF(v.montant)}</span>
          {estMobileMoney(v.mode) && <><span className="text-slate-600">Frais de transfert ({config.fraisPct} %)</span><span className="text-right font-bold">{formatF(v.frais)}</span></>}
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-violet-700 to-violet-500 text-white">
          <span className="font-black flex items-center gap-2"><Coins className="w-5 h-5" /> Total à décaisser</span><span className="font-black text-xl whitespace-nowrap font-chiffres tabular-nums">{formatF(v.total)}</span>
        </div>
      </div>
    </Section>
  );
}

/** En-tête d'une ligne (ration, trajet, personne) : numéro, nom, état de la ligne, montant, suppression */
function EnteteLigne({ n, titre, sous, montant, complet, onRetirer }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black text-white shrink-0 shadow-sm bg-gradient-to-br ${complet ? "from-emerald-600 to-emerald-400" : "from-ls-orange-600 to-ls-orange-400"}`}>{n}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-black text-slate-900 leading-tight mot-entier">{titre}</div>
        <div className={`text-[11px] font-bold flex flex-wrap items-center gap-x-1 ${complet ? "text-emerald-700" : "text-red-600"}`}>
          {complet ? <><Check className="w-3 h-3" /> Ligne complète</> : <><AlertTriangle className="w-3 h-3" /> Champs en rouge à remplir</>}
          {sous && <span className="text-slate-500 font-medium">· {sous}</span>}
        </div>
      </div>
      <span className="shrink-0 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-black whitespace-nowrap">{formatF(Number(montant) || 0)}</span>
      <button type="button" onClick={onRetirer} aria-label="Supprimer la ligne" className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"><Trash2 className="w-4 h-4" /></button>
    </div>
  );
}
const classeCarteLigne = (complet) => `rounded-2xl border-2 bg-white p-3 space-y-2.5 border-l-[6px] shadow-sm ${complet ? "border-emerald-200 border-l-emerald-500" : "border-red-200 border-l-red-400"}`;

const CLE_BROUILLON = "caisse-draft";
const lireBrouillon = (cle = CLE_BROUILLON) => { try { return JSON.parse(localStorage.getItem(cle) || "null"); } catch { return null; } };
const ecrireBrouillon = (f, cle = CLE_BROUILLON) => { try { if (f) localStorage.setItem(cle, JSON.stringify(f)); else localStorage.removeItem(cle); } catch { /* stockage indisponible */ } };

// Ration : la date de la ligne est celle de la ration (jour travaillé sur le site), jamais préremplie avec la date du jour
// (demande de la comptabilité du 10/11/2026) ; une nouvelle ligne reprend la date de la ligne précédente.
function ligneVide(k, config, date) {
  if (!estTypePieces(k)) return { lib: "", mt: "", date: k === "ration" || k === "route" ? date || "" : date || aujourdhui(), benef: "", poste: "", engin: "", nature: "", trajet: "" };
  const famPneu = config.catalogue.find((c) => norm(c.fam).startsWith("pneu"));
  return {
    lib: "", mt: "",
    piece: { fam: k === "pneu" && famPneu ? famPneu.fam : "", choix: "", libre: "", pos: "", posLibre: "", engin: "", spec: "", ref: "", qual: CONSTANTES.qualites[0], qte: 1, pu: "" },
  };
}

function formulaireVide(config, nom) {
  const t = config.types[0];
  return {
    type: t.k, service: t.service, sites: [], date: aujourdhui(), objet: "", camions: [], lignes: [ligneVide(t.k, config)],
    benef: "", beneficiaires: [], groupeActif: false, groupe: [], wave: "", executant: "", executantAutre: "", mode: config.modes[0], demandeurNom: nom, obs: "",
    modele: "", fournisseur: "", cause: "", devis: "1", proformas: [], sansProforma: false, motifSansProforma: "", motifRepetition: "", chauffeur: "", chauffeurs: [], posteHse: "",
  };
}

/** Formulaire prérempli à partir d'une demande existante (modification) */
function formulaireDe(d, config, executants) {
  const connu = executants.some((u) => u.uid === d.executant);
  const pieces = estTypePieces(d.type);
  return {
    type: d.type, service: d.service, sites: listeSites(d), date: d.date, objet: d.objet, camions: listeCamions(d),
    lignes: (d.lignes || []).map((l) => {
      if (!pieces) return { lib: l.lib, mt: String(l.mt), date: l.date || "", benef: l.benef || "", poste: l.poste || "", engin: l.engin || "", nature: l.nature || "", chauffeur: l.chauffeur || "", wave: l.wave || "" };
      const p = l.piece || {};
      const fam = config.catalogue.find((c) => c.fam === p.fam);
      const dansListe = fam && fam.pieces.includes(p.nom);
      return { lib: "", mt: "", piece: { ...p, ...choixLocalisation(p.pos), choix: dansListe ? p.nom : p.nom ? "__autre" : "", libre: dansListe ? "" : p.nom || "", pu: String(p.pu || "") } };
    }),
    benef: d.groupe?.length ? "" : d.benef, beneficiaires: d.beneficiaires || [], wave: d.wave || "",
    groupeActif: !!d.groupe?.length, groupe: (d.groupe || []).map((p) => ({ ...p, montant: String(p.montant || "") })), executant: connu ? d.executant : d.executant ? "__autre" : "",
    executantAutre: connu ? "" : d.executantNom || "", mode: d.mode, demandeurNom: d.demandeur?.nom || "",
    obs: d.obs || "", modele: d.modele || "", fournisseur: d.fournisseur || "", cause: d.cause || "", devis: d.devis || "1",
    proformas: (d.proformas || []).map((p) => ({ ...p, montant: String(p.montant || "") })),
    sansProforma: !!d.sansProforma, motifSansProforma: d.motifSansProforma || "", chauffeur: d.chauffeur || "", chauffeurs: Array.isArray(d.chauffeurs) ? d.chauffeurs : (d.chauffeur ? [d.chauffeur] : []), posteHse: d.posteHse || "",
    motifRepetition: d.repetition?.motif || "",
  };
}

/** Valeurs envoyées au serveur (même forme que le prototype : readForm) */
function valeurs(f, config, executants) {
  const pieces = estTypePieces(f.type);
  const sorte = sorteLignes({ type: f.type, service: f.service });
  // Paiement groupé : une ligne par personne (même calcul que le serveur)
  const groupe = peutEtreGroupe(f.type) && (f.groupeActif || groupeParTrajet(f.type)) ? nettoyerGroupe(f.groupe) : null;
  const lignes = groupe ? lignesDuGroupe(groupe, typeDe(f.type, config).nom) : f.lignes
    .map((l) => (pieces
      ? lignePiece({ ...l.piece, nom: l.piece.choix === "__autre" ? l.piece.libre.trim() : l.piece.choix, pos: localisationSaisie(l.piece) })
      : nettoyerLigne(l, sorte)))
    .filter((l) => (l.piece ? l.piece.fam || l.piece.nom || l.piece.pu
      : sorte === "ration" || sorte === "route" || sorte === "admin" ? l.benef || l.mt || l.engin : l.lib || l.mt));
  // Rations, pièces, maintenance : camions (et chauffeurs des rations) déduits des lignes
  const parLigne = enginsParLigne({ type: f.type, service: f.service }) && !groupe;
  const camions = parLigne ? camionsDesLignes(lignes) : nettoyerCamions(f.camions);
  const mode = modeImpose(f.type, f.mode, config.modes);
  const { montant, frais, total } = calculerTotaux(lignes, mode, config.fraisPct);
  let executant = f.executant;
  let executantNom = "";
  if (executant === "__autre") { executant = f.executantAutre.trim(); executantNom = executant; } else executantNom = executants.find((u) => u.uid === executant)?.nom || "";
  return {
    type: f.type, service: f.service, sites: nettoyerSites(f.sites), site: nettoyerSites(f.sites).join(", "), date: f.date, objet: f.objet.trim(),
    camions, camion: camions.join(", "),
    lignes, montant, frais, total, mode, benef: groupe ? libelleGroupe(groupe) : f.benef.trim(),
    wave: groupe || sorte === "ration" || sorte === "route" ? "" : f.wave.replace(/[^\d+]/g, ""), groupe,
    beneficiaires: f.type === "ration" ? (parLigne ? chauffeursDesLignes(lignes) : f.beneficiaires || []) : [],
    executant, executantNom, demandeurNom: f.demandeurNom.trim(), obs: f.obs.trim(),
    modele: pieces ? f.modele.trim() : "", fournisseur: f.fournisseur.trim(), cause: pieces ? f.cause : "", devis: pieces ? f.devis : "",
    // Proformas : service Maintenance seulement (cahier SAF, point 3)
    proformas: f.service === "Maintenance" ? (f.proformas || []).map((p) => ({ ...p, montant: Math.round(Number(p.montant)) || 0 })) : [],
    sansProforma: f.service === "Maintenance" && !(f.proformas || []).length,
    motifSansProforma: (f.motifSansProforma || "").trim(),
    motifRepetition: (f.motifRepetition || "").trim(),
    chauffeurs: chauffeurPropose(f) ? (f.chauffeurs || []) : [],
    chauffeur: chauffeurPropose(f) ? (f.chauffeurs || []).join(", ") : "",
    posteHse: estServiceHse(f) ? (f.posteHse || "").trim() : "",
  };
}

export default function NouvelleDemande({ config, utilisateur, utilisateurs, personnes: tousLesNoms = [], toutes, onToast, modif, online, onAnnuler, onEnvoyee, serviceImpose, libelleService, typesPermis, libelleRetour = "Demandes" }) {
  // Service imposé (04/11/2026) : demandes faites depuis le module RH (Administration, « RH / Administration ») ou HSE ;
  // brouillon séparé de celui de la Caisse. typesPermis : natures proposées (module HSE).
  const cleBrouillon = serviceImpose ? `${CLE_BROUILLON}-${serviceImpose}` : CLE_BROUILLON;
  if (typesPermis) config = { ...config, types: config.types.filter((t) => typesPermis.includes(t.k)) };
  // Planning (SAF, 29/10/2026) : pas de droit à la nourriture sans inscription au planning (blocage activé par la Direction)
  const planning = usePlanning();
  const casesPlanning = useCasesPlanning();
  const executants = useMemo(
    () => executantsPossibles(utilisateurs),
    [utilisateurs]
  );
  const [f, setF] = useState(() => {
    if (modif) return formulaireDe(modif, config, executants);
    const b = lireBrouillon(cleBrouillon) || {};
    const x = { ...formulaireVide(config, utilisateur.nom), ...(typesPermis && !typesPermis.includes(b.type) ? {} : b), ...(serviceImpose ? { service: serviceImpose } : {}) };
    // Brouillons d'avant la v47-v48 : camion et site en texte
    const y = Array.isArray(x.camions) && x.camions.length ? x : { ...x, camions: listeCamions({ camion: x.camion }) };
    return Array.isArray(y.sites) && y.sites.length ? y : { ...y, sites: listeSites({ site: y.site }) };
  });
  const [photos, setPhotos] = useState([]);
  const [envoi, setEnvoi] = useState("");
  const [zoom, setZoom] = useState(null);
  const fichier = useRef(null);
  const camera = useRef(null);
  const libellePhoto = useRef("Justificatif");

  // Les exécutants arrivent après le premier rendu : recaler une modification
  useEffect(() => {
    if (modif && executants.length) setF((x) => (x.executant === "__autre" && executants.some((u) => u.uid === modif.executant) ? { ...x, executant: modif.executant, executantAutre: "" } : x));
  }, [executants, modif]);
  useEffect(() => { if (!modif) ecrireBrouillon(f, cleBrouillon); }, [f, modif, cleBrouillon]);

  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  // Sites d'entraînement (v376) : ni planning ni pointage, tout le personnel proposé ; jamais payée ni comptée
  const entrainement = estDemandeEntrainement(f);
  const nourriture = TYPES_NOURRITURE.includes(f.type) && !entrainement;
  // Carburant (comptabilité, 03/11/2026) : le chauffeur qui reçoit le montant n'est pas toujours celui du véhicule
  const carburant = f.type === "carburant" && sorteLignes({ type: f.type, service: f.service }) === "simple";
  // Site de chaque personne d'après le planning (07/11/2026 : personnel de Fonondara introuvable, site vide dans la liste) ;
  // le personnel des sites de la demande vient en tête (« 📍 Personnel de … »)
  // v377 (08/12/2026, nouveau superviseur introuvable pour son propre transport) : la personne connectée est toujours
  // proposée, même absente de la liste du personnel de la paie
  const avecMoi = useMemo(() => {
    const moi = String(utilisateur?.nom || "").trim();
    return !moi || tousLesNoms.some((p) => norm(p.nom) === norm(moi)) ? tousLesNoms : [...tousLesNoms, { nom: moi, categorie: "AUTRES", poste: "", site: "" }];
  }, [tousLesNoms, utilisateur?.nom]);
  const avecSites = useMemo(() => avecSitesPlanning(avecMoi, planning.index, f.sites || []), [avecMoi, planning.index, f.sites]);
  const chauffeurs = useMemo(() => personnesTransport(avecSites), [avecSites]);
  // Liste filtrée par le planning pour les rations et les plats seulement (v377) : dans « Transport / Ration – Personnel
  // administratif », une ligne de transport ne dépend pas du planning ; une ligne « Ration » reste contrôlée (refusNourriture)
  const filtrePlanning = nourriture && f.type !== "transport_admin";
  const personnes = useMemo(() => (filtrePlanning ? filtrerPersonnesPlanning(avecSites, planning.index, planning.cfg) : avecSites),
    [filtrePlanning, avecSites, planning.index, planning.cfg]);
  // Transport du personnel : toujours une ligne par trajet (libellé, chauffeur, numéro Wave, montant)
  const parTrajet = groupeParTrajet(f.type);
  const groupeActif = peutEtreGroupe(f.type) && (!!f.groupeActif || parTrajet);
  // Fournisseurs déjà utilisés (suggestions pendant la saisie)
  const fournisseursConnus = useMemo(() => [...new Set(toutes.map((d) => String(d.fournisseur || "").trim()).filter(Boolean))].sort(), [toutes]);
  const optionsPersonnes = useMemo(() => personnes.map((p) => ({
    valeur: p.nom, libelle: p.nom, detail: [p.poste, p.site].filter(Boolean).join(" · "), groupe: p.groupe || p.categorie,
  })), [personnes]);
  const pieces = estTypePieces(f.type);
  const v = valeurs(f, config, executants);
  const t = typeDe(f.type, config);
  const anciennesPhotos = modif?.photos || [];
  const [reponseInfos, setReponseInfos] = useState("");
  // Personnes nourries sans droit selon le planning : non inscrites, ou jour non travaillé (avertissement, ou blocage si activé)
  const nonInscrits = planning.pret && !entrainement ? refusNourriture(v, planning.index, casesPlanning) : [];
  // Ration et plat (processus de Mme SOULAMA, 08/11/2026) : seulement les personnes pointées et confirmées par le superviseur ce jour-là
  const pointage = exigePresence(f.type) && !entrainement;
  const datesVoulues = pointage ? [...new Set([v.date, ...(Array.isArray(v.lignes) ? v.lignes : []).map((l) => l?.date)])]
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""))).sort().slice(0, 30).join(",") : "";
  const [presences, setPresences] = useState({ pret: false, jours: [], engages: [], erreur: "" });
  // Relecture du pointage (08/11/2026) : une confirmation faite pendant que le formulaire est ouvert est prise en compte
  // (bouton, retour sur l'application, et toutes les minutes tant qu'une personne manque)
  const [relecture, setRelecture] = useState(0);
  useEffect(() => {
    if (!datesVoulues) return undefined;
    const relire = () => { if (document.visibilityState === "visible") setRelecture((n) => n + 1); };
    document.addEventListener("visibilitychange", relire);
    window.addEventListener("focus", relire);
    const t = setInterval(relire, 60000);
    return () => { document.removeEventListener("visibilitychange", relire); window.removeEventListener("focus", relire); clearInterval(t); };
  }, [datesVoulues]);
  useEffect(() => {
    if (!datesVoulues) { setPresences({ pret: true, jours: [], engages: [], erreur: "" }); return undefined; }
    let fini = false;
    if (!relecture) setPresences((x) => ({ ...x, pret: false, erreur: "" }));
    commandeCaisse("presencesNourriture", { dates: datesVoulues.split(",") })
      .then((r) => { if (!fini) setPresences({ pret: true, jours: r?.jours || [], engages: r?.engages || [], erreur: "" }); })
      .catch((e) => { if (!fini) setPresences({ pret: false, jours: [], engages: [], erreur: messageErreur(e) }); });
    return () => { fini = true; };
  }, [datesVoulues, relecture]);
  const indexPres = useMemo(() => indexPresences(presences.jours), [presences.jours]);
  const engagesPres = useMemo(() => new Set(presences.engages), [presences.engages]);
  const route = f.type === "route";
  // Frais de route : chauffeurs seulement (David, 10/11/2026)
  const presents = (date) => (entrainement ? (route ? personnes.filter(estChauffeurRoute) : personnes) : presentsAvecPointage(route ? personnes.filter(estChauffeurRoute) : personnes, presences.jours, date, f.sites || [], engagesPres, route));
  const nonChauffeurs = route ? nonChauffeursRoute(v, tousLesNoms) : [];
  const absents = pointage && presences.pret ? refusPresence(v, indexPres, engagesPres) : [];
  const ctl = controlerDemande(v, {
    config, photos: [...photos, ...anciennesPhotos], autres: toutes.filter((d) => d.id !== modif?.id),
  });
  const palier = ctl.circuit.palier;
  // Achat répété pour le même engin dans les 90 jours (vu dans les demandes chargées, ou signalé par le serveur)
  const repetes = achatsRepetes(v, toutes.filter((d) => d.id !== modif?.id));
  const [repetitionServeur, setRepetitionServeur] = useState(false);

  if (modif && !peutModifier(modif, utilisateur)) {
    return <Carte><p className="text-sm text-slate-700">Cette demande ne peut plus être modifiée.</p></Carte>;
  }

  const choisirType = (k) => setF((x) => {
    const nt = typeDe(k, config);
    const memeForme = estTypePieces(k) === estTypePieces(x.type);
    // « Pas de camion » / « Malade » n'existent que pour les rations, « Pour le stock du site » pour les pièces
    const camions = (x.camions || []).filter((c) => !((k !== "ration" && CAS_SANS_CAMION.includes(c)) || (!estTypePieces(k) && estPourStock(c))));
    // Salaires, heures sup., avances : le fournisseur est l'entreprise elle-même
    const fournisseur = !x.fournisseur && ["salaire", "heures_sup", "avance"].includes(k) ? "LS Logistic & Transport (personnel)" : x.fournisseur;
    return {
      ...x, type: k, camions, fournisseur, groupeActif: peutEtreGroupe(k) && x.groupeActif,
      service: serviceImpose || nt.service || x.service, lignes: memeForme ? x.lignes : [ligneVide(k, config)],
      mode: modeImpose(k, x.mode, config.modes),
    };
  });
  const majLigne = (i, l) => setF((x) => ({ ...x, lignes: x.lignes.map((y, j) => (j === i ? l : y)) }));
  const majPiece = (i, champs) => setF((x) => {
    const e = champs.engin ? getEngin(champs.engin) : null;
    return { ...x, modele: e && !x.modele ? e.marque : x.modele, lignes: x.lignes.map((y, j) => (j === i ? { ...y, piece: { ...y.piece, ...champs } } : y)) };
  });
  const sorte = sorteLignes({ type: f.type, service: f.service });
  const waves = useMemo(() => derniersWaves(toutes), [toutes]);
  const retirerLigne = (i) => setF((x) => ({ ...x, lignes: x.lignes.length > 1 ? x.lignes.filter((_, j) => j !== i) : [ligneVide(x.type, config)] }));

  const ajouterPhotos = async (files) => {
    for (const file of Array.from(files || [])) {
      if (!file.type.startsWith("image/")) { onToast("Seules les images sont acceptées", "err"); continue; }
      try {
        const blob = await compresserImage(file);
        setPhotos((p) => [...p, { blob, url: URL.createObjectURL(blob), label: libellePhoto.current }]);
      } catch { onToast("Photo illisible", "err"); }
    }
  };
  const choisirPhoto = (label, entree) => { libellePhoto.current = label; entree.current?.click(); };
  // Ancienne pièce / plaque : choix entre l'appareil photo et la galerie (demande d'un collaborateur du 18/10/2026)
  const [choixSource, setChoixSource] = useState(null);
  // Étapes (10/11/2026) : « Suivant » ne bloque jamais ; une étape quittée affiche ses champs manquants en rouge
  const [etape, setEtape] = useState(1);
  const [vus, setVus] = useState(() => new Set(modif ? [1, 2, 3] : []));

  const effacer = async () => {
    if (!(await confirmer("Effacer le formulaire ? Tout ce qui a été saisi sera perdu.", { titre: "Effacer le formulaire", ok: "Effacer" }))) return;
    setF(formulaireVide(config, utilisateur.nom));
    setPhotos([]);
    ecrireBrouillon(null, cleBrouillon);
  };

  const horsCouloir = (!modif && achatMaintenanceHorsCouloir(v)) || demandeHorsModuleHse(utilisateur.roles, v);
  // Point 15 : justificatif en retard de plus de 48 h → plus de nouvelle demande (le serveur le vérifie aussi)
  const retard = modif ? [] : justificatifsEnRetard(toutes, utilisateur?.uid);
  const envoyer = async () => {
    if (ctl.bloquant || envoi || horsCouloir) return;
    try {
      const refs = [];
      for (let i = 0; i < photos.length; i++) {
        setEnvoi(`Envoi de la photo ${i + 1}/${photos.length}…`);
        refs.push(await envoyerPhotoCaisse(photos[i].blob, photos[i].label));
      }
      setEnvoi("Correction de l'orthographe…");
      // Correction orthographique automatique (LanguageTool) des observations et du motif
      const vc = await corrigerChamps(v, ["obs", "motifRepetition"]);
      delete vc.obs_original; delete vc.motifRepetition_original;
      setEnvoi("Enregistrement…");
      if (modif) {
        await commandeCaisse("modifierDemande", { id: modif.id, v: { ...vc, reponseInfos }, photos: refs });
        onToast(modif.infos?.attente ? `Demande ${modif.num} corrigée : retour à ${modif.circuit?.[modif.etape]?.label || "la validation"}` : `Demande ${modif.num} renvoyée en validation`);
        onEnvoyee(modif.id);
      } else {
        const r = await commandeCaisse("creerDemande", { v: vc, photos: refs });
        ecrireBrouillon(null, cleBrouillon);
        onToast(`Demande ${r.num} envoyée — ${r.etape}`);
        onEnvoyee(r.id);
      }
    } catch (e) {
      if (/derniers jours/.test(messageErreur(e))) setRepetitionServeur(true);
      onToast("❌ Échec de l'envoi : " + messageErreur(e), "err");
    } finally {
      setEnvoi("");
    }
  };

  const koParEtape = { 1: [], 2: [], 3: [], 4: [] };
  ctl.checks.filter((c) => c.s === "ko").forEach((c) => koParEtape[etapeDuControle(c.m)].push(c.m));
  const manque = (n, re) => (vus.has(n) ? (koParEtape[n] || []).find((m) => re.test(m)) || "" : "");
  const allerA = (n) => {
    setVus((x) => new Set([...x, etape]));
    setEtape(n);
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch { /* ancien navigateur */ }
  };

  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onAnnuler}>{modif ? "Retour à la demande" : libelleRetour}</BoutonRetour>
      <EnTetePage Icone={Wallet} titre={modif ? `Modifier la demande ${modif.num}` : "Nouvelle demande de paiement"}
        sousTitre="Quatre étapes : nature, lignes, paiement, envoi. Les contrôles se font en direct." />
      <div className="rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white p-4 shadow-lg flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><IconeType nom={t.icon} className="w-6 h-6" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold text-white/75">{t.nom || "Nature à choisir"}</div>
          <ValeurAjustee className="text-2xl font-black leading-tight">{formatF(v.total)}</ValeurAjustee>
          <div className="text-[11px] text-white/80 truncate">{(f.sites || []).join(", ") || "Site à choisir"} · {v.mode}</div>
        </div>
        <span className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-black whitespace-nowrap ${ctl.bloquant ? "bg-red-500 text-white" : "bg-emerald-400 text-emerald-950"}`}>
          {ctl.bloquant ? `${ctl.checks.filter((c) => c.s === "ko").length} à corriger` : "Prête"}
        </span>
      </div>
      <Etapes etape={etape} ko={koParEtape} vus={vus} onAller={allerA} />
      {modif?.infos?.attente && (
        <div className="rounded-xl border-2 border-purple-300 bg-purple-50 p-3 text-sm text-purple-900 space-y-2">
          <div><b>{[...modif.infos.echanges].reverse().find((x) => x.sorte === "question")?.by?.nom}</b> demande : {[...modif.infos.echanges].reverse().find((x) => x.sorte === "question")?.texte}</div>
          <div>Corrigez la demande : les validations déjà données sont gardées et elle revient directement à « {modif.circuit?.[modif.etape]?.label} ».</div>
          <Champ label="Précision pour le valideur (facultatif)">
            <input value={reponseInfos} onChange={(e) => setReponseInfos(e.target.value)} className={classeChamp} />
          </Champ>
        </div>
      )}
      {modif?.statut === "refuse" && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800">
          Demande refusée — motif : {modif.refus?.motif}. Corrigez puis renvoyez : elle repartira au début du circuit.
        </div>
      )}

      {etape === 1 && (
      <Section Icone={Layers} teinte="bleu" titre="Nature de la dépense" sous="Type, service, site, date et objet">
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {config.types.map((ty, i) => (
            <button key={ty.k} type="button" onClick={() => choisirType(ty.k)}
              aria-pressed={f.type === ty.k}
              className={`relative flex flex-col items-center gap-1.5 p-2 rounded-2xl border-2 text-[11px] font-bold text-center leading-tight min-h-[76px] transition-all ${f.type === ty.k ? "border-ls-orange-500 bg-ls-orange-50 text-ls-orange-800 shadow-md" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:shadow-sm"}`}>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${f.type === ty.k ? "bg-ls-orange-500 text-white" : PALETTE_TYPES[i % PALETTE_TYPES.length]}`}><IconeType nom={ty.icon} /></span>
              {ty.nom}
              {f.type === ty.k && <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-ls-orange-500 text-white flex items-center justify-center"><Check className="w-2.5 h-2.5" /></span>}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Champ label="Service" requis icone={Building2} teinte="indigo">
            {serviceImpose ? <div className={`${classeChamp} bg-slate-50 font-bold text-slate-700`}>{libelleService || serviceImpose}</div> : (
            <Select value={f.service} onChange={(e) => set("service", e.target.value)} className={classeChamp}>
              {config.services.map((s) => <option key={s.nom}>{s.nom}</option>)}
            </Select>)}
          </Champ>
          {estServiceHse(f) && (
            <Champ label="Poste de dépense HSE" requis icone={HardHat} teinte="ambre">
              <Select value={f.posteHse || ""} onChange={(e) => set("posteHse", e.target.value)} className={`${classeChamp} ${!f.posteHse ? "!border-red-300" : ""}`} recherche>
                <option value="">— Choisir le poste —</option>
                {[...new Set([...postesHse(config), ...(f.posteHse ? [f.posteHse] : [])])].map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </Champ>
          )}
          <Champ label="Site(s)" requis icone={MapPin} teinte="rose" manque={manque(1, /site concerné/)}>
            <ChoixSites valeurs={f.sites || []} sites={config.sites} onChange={(l) => set("sites", l)} />
          </Champ>
          {entrainement && <BandeauEntrainement />}
          <Champ label={f.type === "ration" ? "Date de la demande" : "Date"} requis icone={CalendarDays} teinte="ciel" manque={manque(1, /Date manquante/)}><input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
          {!enginsParLigne({ type: f.type, service: f.service }) && <Champ label="Camion(s) / engin(s)" icone={Truck} teinte="bleu">
            <ChoixEngins valeurs={f.camions || []}
              cas={f.type === "ration" ? OPTIONS_RATION : pieces ? OPTIONS_PIECES : []}
              onChange={(liste) => setF((x) => {
                const e = liste.map(getEngin).find(Boolean);
                // Pièces : marque du véhicule reprise du registre (premier engin coché) si elle n'est pas encore saisie
                return { ...x, camions: liste, modele: estTypePieces(x.type) && !x.modele && e ? e.marque : x.modele };
              })} />
          </Champ>}
          {chauffeurPropose(f) && (
            <Champ label={`${estServiceHse(f) ? "Personne(s) concernée(s) : chauffeur, superviseur, administration…" : "Chauffeur(s) présent(s) sur le(s) camion(s)"}${chauffeurExige(f) ? "" : " (facultatif)"} — un ou plusieurs`} requis={chauffeurExige(f)} className="sm:col-span-2" icone={UserCheck} teinte="sarcelle" manque={manque(1, /chauffeur (présent|concerné)|personnes concernées/i)}>
              <ListeCoches options={[...new Set([...(f.chauffeurs || []), ...chauffeurs.map((p) => p.nom)].filter(Boolean))].map((n) => ({ valeur: n, libelle: nomAvecFonction(n, chauffeurs) }))}
                valeurs={f.chauffeurs || []} onChange={(noms) => setF((x) => ({ ...x, chauffeurs: noms, chauffeur: noms.join(", ") }))}
                vide={estServiceHse(f) ? "Rechercher et cocher la ou les personnes…" : chauffeurExige(f) ? "Rechercher et cocher le(s) chauffeur(s)…" : "Aucun chauffeur (rechercher et cocher…)"}
                className={`${classeChamp} ${chauffeurExige(f) && !(f.chauffeurs || []).length ? "!border-red-300" : ""}`} />
              {(f.chauffeurs || []).length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {f.chauffeurs.map((n) => (
                    <span key={n} className="inline-flex items-center gap-1 rounded-full bg-ls-blue-50 text-ls-blue-800 px-2 py-0.5 text-xs font-bold">
                      {estServiceHse(f) ? "👤" : "🚚"} {nomAvecFonction(n, chauffeurs)}
                      <button type="button" aria-label={`Retirer ${n}`} onClick={() => setF((x) => { const noms = (x.chauffeurs || []).filter((y) => y !== n); return { ...x, chauffeurs: noms, chauffeur: noms.join(", ") }; })}><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              )}
            </Champ>
          )}
          <Champ label="Objet / motif" requis className="sm:col-span-2" icone={FileText} teinte="violet" manque={manque(1, /objet/)}>
            <input value={f.objet} onChange={(e) => set("objet", e.target.value)} placeholder="ex. Ration chauffeurs convoi Tongon du 05/10" className={classeChamp} />
          </Champ>
        </div>
      </Section>
      )}

      {etape === 2 && (
      <Section Icone={ListChecks} teinte="orange" titre={sorte === "ration" ? "Personnes et rations" : sorte === "route" ? "Trajets" : "Détail des montants"} sous="Une ligne par dépense ; chaque ligne passe au vert quand elle est complète">
        {pieces && (
          <>
            <div className="rounded-lg bg-ls-blue-50 border border-ls-blue-200 p-2.5 text-xs text-ls-blue-900">
              Décrivez chaque pièce précisément : famille, pièce exacte, référence gravée, position, qualité. Joignez la photo de l’ancienne pièce ou de sa plaque.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Champ label="Marque et modèle du véhicule" requis={!(f.camions || []).some(estPourStock)} icone={Car} teinte="bleu">
                <input value={f.modele} onChange={(e) => set("modele", e.target.value)} list="caisse-modeles" placeholder="ex. HOWO A7 420" className={classeChamp} />
                <datalist id="caisse-modeles">{(config.modeles || []).map((m) => <option key={m} value={m} />)}</datalist>
              </Champ>
              <Champ label="Cause du remplacement" requis icone={Wrench} teinte="ambre">
                <Select value={f.cause} onChange={(e) => set("cause", e.target.value)} className={classeChamp}>
                  <option value="">— choisir —</option>
                  {CONSTANTES.causesRemplacement.map((c) => <option key={c}>{c}</option>)}
                </Select>
              </Champ>
              <Champ label="Devis comparés" icone={ClipboardList} teinte="ardoise">
                <Select value={f.devis} onChange={(e) => set("devis", e.target.value)} className={classeChamp}>
                  {["1", "2", "3 ou plus"].map((c) => <option key={c}>{c}</option>)}
                </Select>
              </Champ>
            </div>
          </>
        )}

        {peutEtreGroupe(f.type) && !parTrajet && (
          <label className="flex items-start gap-2 rounded-xl border-2 border-ls-blue-200 bg-ls-blue-50 p-3 text-sm">
            <input type="checkbox" checked={!!f.groupeActif} onChange={(e) => set("groupeActif", e.target.checked)} className="w-5 h-5 mt-0.5" />
            <span><b>Paiement groupé</b> : plusieurs personnes payées d’un coup, chacune avec son numéro et son montant.</span>
          </label>
        )}
        {groupeActif ? (
          parTrajet
            ? <EditeurTrajets groupe={f.groupe || []} personnes={personnes} onChange={(g) => set("groupe", g)} />
            : <EditeurGroupe groupe={f.groupe || []} personnes={pointage ? presents(f.date) : personnes} mobile={estMobileMoney(f.mode)} onChange={(g) => set("groupe", g)} />
        ) : (<>
        <div className="space-y-2">
          {sorte === "ration" && (
            <div className="rounded-2xl border border-amber-200 border-l-[5px] border-l-amber-500 bg-amber-50 p-2.5 text-xs text-amber-900 space-y-1">
              <p><b>Date de la ration</b> = le jour où la personne a travaillé sur le site et a droit à sa ration, <b>pas la date d’aujourd’hui</b>. Exemple : ration du 07/11 demandée le 10/11 → choisir le 07/11.</p>
              <p>Une ligne par personne. <b className="text-red-700">Tous les champs sont obligatoires</b> : la demande ne part pas tant qu’un champ en rouge est vide.</p>
            </div>
          )}
          {sorte === "route" && (
            <div className="rounded-2xl border border-amber-200 border-l-[5px] border-l-amber-500 bg-amber-50 p-2.5 text-xs text-amber-900 space-y-1">
              <p><b>Chauffeurs seulement</b> : frais d’un camion qui se déplace d’un site à un autre, ou qui vient à Abidjan pour l’entretien général.</p>
              <p><b>Une ligne par trajet</b> : chaque trajet a ses péages et ses corridors, le montant change d’un trajet à l’autre. <b>Date</b> = le jour du trajet.</p>
              <p><b className="text-red-700">Tous les champs sont obligatoires</b> : date, chauffeur, immatriculation, trajet (ex. Tongon → Abidjan), numéro Wave et montant.</p>
            </div>
          )}
          {pointage && <p className="text-xs font-bold text-ls-blue-700">Choisissez d’abord la date : seules les personnes pointées et confirmées par leur superviseur ce jour-là{!route && (f.sites || []).length ? `, sur ${f.sites.join(", ")}` : ""}, sont proposées.{!presences.pret && !presences.erreur ? " Vérification du pointage…" : ""}
            {" "}{route ? "Un chauffeur manque ? Il n'est proposé qu'après la confirmation de sa journée par le superviseur (ni congé, ni maladie)." : "Une personne manque ? Elle n'est proposée que sur le site où elle a été pointée (une demande par site), et seulement après la confirmation du superviseur."}
            {" "}<button type="button" onClick={() => setRelecture((n) => n + 1)} className="underline">Revérifier le pointage</button></p>}
          {pointage && presences.pret && (
            <PourquoiPasPropose personnes={personnes} sites={f.sites || []}
              dates={[...new Set([f.date, ...(f.lignes || []).map((l) => l?.date)])].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""))).sort()}
              expliquer={(nom, date) => {
                if (planning.pret) { const dr = droitDuJour(planning.index, casesPlanning, nom, date); if (!dr.ok) return { ok: false, raison: `${dr.libelle}.`, conseil: "La chargée RH doit l'inscrire au planning (module Planning)." }; }
                const k = clePresence(nom, date);
                return explicationPresence(indexPres.get(k), date, f.sites || [], engagesPres.has(k), route);
              }} />
          )}
          {sorte === "admin" && <p className="text-xs text-slate-500">Une ligne par personne : date, bénéficiaire, transport ou ration, montant.</p>}
          {sorte === "maintenance" && <p className="text-xs text-slate-500">Sur chaque ligne : le libellé, le camion ou l’engin concerné{f.type === "prestation" ? " (facultatif pour une prestation de service)" : " (ou « Équipement sans immatriculation » : Karcher, groupe électrogène…)"}, puis le montant.</p>}
          {carburant && <p className="text-xs text-slate-500">Sur chaque ligne : le libellé, le chauffeur qui reçoit le carburant (s’il s’agit d’un chauffeur), puis le montant.</p>}
          {f.lignes.map((l, i) => (pieces
            ? <LignePiece key={i} l={l} config={config} onChange={(c) => majPiece(i, c)} onRetirer={() => retirerLigne(i)} />
            : sorte === "ration" || sorte === "admin" ? (
              <LignePersonne key={i} n={i + 1} l={l} sorte={sorte} personnes={pointage ? presents(l.date) : personnes} config={config} waves={waves} onChange={(c) => majLigne(i, { ...l, ...c })} onRetirer={() => retirerLigne(i)} />
            ) : sorte === "route" ? (
              <LigneRoute key={i} n={i + 1} l={l} personnes={presents(l.date)} waves={waves} onChange={(c) => majLigne(i, { ...l, ...c })} onRetirer={() => retirerLigne(i)} />
            ) : sorte === "maintenance" ? (
              <div key={i} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_12rem_7rem_auto] gap-2 items-center rounded-xl sm:rounded-none border-2 sm:border-0 border-slate-200 p-2 sm:p-0">
                <input value={l.lib} onChange={(e) => majLigne(i, { ...l, lib: e.target.value })} placeholder="Libellé (ex. Vidange moteur)" className={`${classeSaisie} min-w-0`} />
                <button type="button" onClick={() => retirerLigne(i)} aria-label="Supprimer la ligne" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 sm:order-last"><X className="w-4 h-4" /></button>
                <div className="col-span-2 sm:col-span-1 min-w-0"><SelectEngin valeur={l.engin} cas={OPTIONS_MAINTENANCE} onChange={(engin) => majLigne(i, { ...l, engin })} /></div>
                <input type="number" inputMode="numeric" min="0" step="1" value={l.mt} onChange={(e) => majLigne(i, { ...l, mt: e.target.value })}
                  placeholder="Montant" className={`${classeSaisie} min-w-0 col-span-2 sm:col-span-1`} />
              </div>
            ) : carburant ? (
              <div key={i} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_14rem_7rem_auto] gap-2 items-center rounded-xl sm:rounded-none border-2 sm:border-0 border-slate-200 p-2 sm:p-0">
                <input value={l.lib} onChange={(e) => majLigne(i, { ...l, lib: e.target.value })} placeholder="Libellé (ex. Gasoil convoi Tongon)" className={`${classeSaisie} min-w-0`} />
                <button type="button" onClick={() => retirerLigne(i)} aria-label="Supprimer la ligne" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 sm:order-last"><X className="w-4 h-4" /></button>
                <div className="col-span-2 sm:col-span-1 min-w-0"><SelectPersonne valeur={l.chauffeur || ""} personnes={chauffeurs} vide="Chauffeur bénéficiaire" onChange={(chauffeur) => majLigne(i, { ...l, chauffeur })} /></div>
                <input type="number" inputMode="numeric" min="0" step="1" value={l.mt} onChange={(e) => majLigne(i, { ...l, mt: e.target.value })}
                  placeholder="Montant" className={`${classeSaisie} min-w-0 col-span-2 sm:col-span-1`} />
              </div>
            ) : (
              <div key={i} className="flex gap-2">
                <input value={l.lib} onChange={(e) => majLigne(i, { ...l, lib: e.target.value })} placeholder="Libellé (ex. Péage Yakro…)" className={`${classeSaisie} flex-1 min-w-0`} />
                <input type="number" inputMode="numeric" min="0" step="1" value={l.mt} onChange={(e) => majLigne(i, { ...l, mt: e.target.value })}
                  placeholder="Montant" className={`${classeSaisie} w-28 shrink-0`} />
                <button type="button" onClick={() => retirerLigne(i)} aria-label="Supprimer la ligne" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"><X className="w-4 h-4" /></button>
              </div>
            )))}
        </div>
        <button type="button" onClick={() => set("lignes", [...f.lignes, ligneVide(f.type, config, f.lignes[f.lignes.length - 1]?.date || (f.type === "ration" || f.type === "route" ? "" : f.date))])}
          className="w-full flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/50 hover:bg-ls-blue-50 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> {sorte === "ration" ? "Ajouter une personne" : sorte === "route" ? "Ajouter un trajet" : "Ajouter une ligne"}</button>
        </>)}
        <div className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 bg-gradient-to-r from-ls-orange-600 to-ls-orange-400 text-white">
          <span className="font-black flex items-center gap-2"><Coins className="w-5 h-5" /> Montant des lignes</span><span className="font-black text-lg whitespace-nowrap">{formatF(v.montant)}</span>
        </div>
        {nonInscrits.length > 0 && <div className="rounded-xl border-2 p-3 text-sm border-red-300 bg-red-50 text-red-900"><b>Pas de droit à la nourriture selon le planning</b> : {listeRefusNourriture(nonInscrits)}.</div>}
        {pointage && presences.pret && absents.length > 0 && <div className="rounded-xl border-2 p-3 text-sm border-red-300 bg-red-50 text-red-900"><b>Pas de pointage confirmé</b> : {listeRefusPresence(absents)}.</div>}
      </Section>
      )}

      {etape === 3 && (
      <Section Icone={Wallet} teinte="vert" titre="Paiement" sous="Fournisseur, mode de paiement, qui reçoit, qui paie, qui demande">
        <Champ label="Fournisseur / prestataire" requis icone={Store} teinte="orange" manque={manque(3, /fournisseur/)}>
          <input value={f.fournisseur} onChange={(e) => set("fournisseur", e.target.value)} list="caisse-fournisseurs"
            placeholder="ex. RIMCO-SETACI, station Total Korhogo, maquis du site…" className={classeChamp} />
          <datalist id="caisse-fournisseurs">{fournisseursConnus.map((n) => <option key={n} value={n} />)}</datalist>
        </Champ>

        <Champ label="Mode de paiement" bloc icone={CreditCard} teinte="vert" manque={manque(3, /se paient uniquement|pour un paiement mobile money/)}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {modesPermis(f.type, config.modes).map((m) => {
              const actif = modeImpose(f.type, f.mode, config.modes) === m;
              const I = iconeMode(m);
              return (
                <button key={m} type="button" onClick={() => set("mode", m)} aria-pressed={actif}
                  className={`relative flex flex-col items-center justify-center gap-1.5 min-h-[72px] p-2 rounded-xl border-2 text-[11px] font-bold text-center leading-tight transition-all ${actif ? "border-emerald-500 bg-emerald-50 text-emerald-800 shadow-md" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${actif ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-500"}`}><I className="w-4 h-4" /></span>
                  {m}
                  {actif && <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center"><Check className="w-2.5 h-2.5" /></span>}
                </button>
              );
            })}
          </div>
          {(f.type === "ration" || f.type === "route") && <span className="block text-[11px] text-slate-500 mt-1">Les rations et les frais de route se paient uniquement par Wave.</span>}
        </Champ>
        <div className="rounded-2xl border border-ls-blue-100 overflow-hidden text-sm">
          <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3 bg-slate-50">
            <span className="text-slate-600">Montant</span><span className="text-right font-bold">{formatF(v.montant)}</span>
            {estMobileMoney(f.mode) && <><span className="text-slate-600">Frais de transfert ({config.fraisPct} %)</span><span className="text-right font-bold">{formatF(v.frais)}</span></>}
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white">
            <span className="font-black flex items-center gap-2"><Coins className="w-5 h-5" /> Total à décaisser</span><span className="font-black text-xl whitespace-nowrap font-chiffres tabular-nums">{formatF(v.total)}</span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {f.type === "ration" && !enginsParLigne({ type: f.type, service: f.service }) && (
            <Champ label="Bénéficiaires des rations" className="sm:col-span-2" icone={Users} teinte="sarcelle">
              <ChoixBeneficiaires choisis={f.beneficiaires || []} personnes={pointage ? presents(f.date) : personnes} onChange={(l) => set("beneficiaires", l)} />
            </Champ>
          )}
          {groupeActif ? (
            <p className="sm:col-span-2 text-sm rounded-lg bg-slate-50 p-2.5 text-slate-700">
              Bénéficiaires : les <b>{(v.groupe || []).length}</b> personne(s) du paiement groupé (partie 2), avec leur numéro.
            </p>
          ) : (<>
          <Champ label="Bénéficiaire global (personne qui reçoit les fonds)" requis icone={HandCoins} teinte="vert" manque={manque(3, /personne autorisée/)}>
            <ChoixUnique valeur={f.benef} options={optionsPersonnes} vide="Choisir la personne" libelleAutre="Autre personne (nom et prénom)"
              onChange={(n) => set("benef", n)} />
          </Champ>
          {sorte === "ration" || sorte === "route" ? (
            <p className="text-xs text-slate-500 self-end">Numéro Wave : sur chaque ligne {sorte === "route" ? "de trajet (chauffeur" : "de ration (personne"} qui reçoit le transfert).</p>
          ) : (
          <Champ label="Numéro Wave / mobile money" icone={IconeWave} teinte="ciel" manque={manque(3, /pour un paiement mobile money/)}>
            <input type="tel" inputMode="numeric" value={f.wave} onChange={(e) => set("wave", e.target.value)} placeholder="07 00 00 00 00" className={classeChamp} />
          </Champ>
          )}
          </>)}
          <Champ label="Exécutant du paiement" requis icone={Wallet} teinte="sarcelle" manque={manque(3, /exécutant/)}>
            <Select value={f.executant} onChange={(e) => set("executant", e.target.value)} className={classeChamp}>
              <option value="">— choisir —</option>
              {executants.map((u) => <option key={u.uid} value={u.uid}>{u.nom} — {ROLE_COURT[u.roleCaisse]}</option>)}
              <option value="__autre">Autre (préciser)</option>
            </Select>
          </Champ>
          {f.executant === "__autre" && (
            <Champ label="Préciser l’exécutant" requis icone={Pencil} teinte="sarcelle">
              <input value={f.executantAutre} onChange={(e) => set("executantAutre", e.target.value)} className={classeChamp} />
            </Champ>
          )}
          <Champ label="Demande formulée par" requis icone={UserRound} teinte="indigo" manque={manque(3, /formule la demande/)}>
            <input value={f.demandeurNom} onChange={(e) => set("demandeurNom", e.target.value)} className={classeChamp} />
          </Champ>
          <Champ label="Observations" className="sm:col-span-2" icone={MessageSquareText} teinte="ardoise">
            <textarea value={f.obs} onChange={(e) => set("obs", e.target.value)} rows={2}
              placeholder="Précisions utiles pour la validation (devis comparés, urgence, référence facture…)" className={classeChamp} />
          </Champ>
        </div>
      </Section>
      )}

      {horsCouloir && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-900 font-bold">⛔ {demandeHorsModuleHse(utilisateur.roles, v) ? MESSAGE_HSE_PAR_LE_MODULE : MESSAGE_ACHAT_PAR_LA_MAINTENANCE}</div>
      )}
      {etape === 3 && (<>
      {estDemandeMaintenance(v) && !horsCouloir && (
        <div className="rounded-xl border-2 border-purple-200 bg-purple-50 p-3 text-sm text-purple-950">
          <b>Achats déjà saisis dans le module Maintenance :</b> ils arrivent tout seuls dans la Caisse (étiquette « Saisie Maintenance »).
          Ne les ressaisissez pas ici : vérifiez la liste (filtre Service « Maintenance ») avant d’envoyer.
        </div>
      )}
      {estDemandeMaintenance(v) && (
        <CarteProformas f={f} setF={setF} total={v.total} online={online} onToast={onToast} onZoom={setZoom} />
      )}

      <Section Icone={Camera} teinte="ciel" titre="Photos justificatives" sous="Devis, facture pro forma, bon de livraison, capture d’écran… Les photos sont réduites automatiquement.">
        <div className="grid grid-cols-3 gap-2">
          {anciennesPhotos.map((p) => (
            <button key={p.id} type="button" onClick={() => setZoom(p.url)} className="relative aspect-square rounded-xl overflow-hidden bg-slate-100">
              <img src={p.url} alt="" className="w-full h-full object-cover" />
              <span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[10px] px-1 py-0.5 truncate">{p.label}</span>
            </button>
          ))}
          {photos.map((p, i) => (
            <div key={p.url} className="relative aspect-square rounded-lg overflow-hidden bg-slate-100">
              <img src={p.url} alt="" className="w-full h-full object-cover" onClick={() => setZoom(p.url)} />
              <span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[10px] px-1 py-0.5 truncate">{p.label}</span>
              <button type="button" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} aria-label="Retirer"
                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
            </div>
          ))}
          {pieces && (
            <BoutonPhoto icone={Wrench} label="Ancienne pièce / plaque" onClick={() => setChoixSource(PHOTO_ANCIENNE_PIECE)} />
          )}
          <BoutonPhoto icone={Camera} label="Prendre une photo" onClick={() => choisirPhoto("Justificatif", camera)} />
          <BoutonPhoto icone={ImagePlus} label="Depuis la galerie" onClick={() => choisirPhoto("Justificatif", fichier)} />
        </div>
        <input ref={fichier} type="file" accept="image/*" multiple hidden onChange={(e) => { ajouterPhotos(e.target.files); e.target.value = ""; }} />
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { ajouterPhotos(e.target.files); e.target.value = ""; }} />
        {choixSource && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={() => setChoixSource(null)}>
            <div className="bg-white w-full max-w-sm rounded-t-3xl sm:rounded-3xl p-4 space-y-2.5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <EnTeteFenetre titre={choixSource} Icone={Camera} teinte={TEINTES_ETAPES.bleu} onClose={() => setChoixSource(null)} />
              <button type="button" onClick={() => { choisirPhoto(choixSource, camera); setChoixSource(null); }}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold flex items-center justify-center gap-2"><Camera className="w-5 h-5" /> Prendre une photo</button>
              <button type="button" onClick={() => { choisirPhoto(choixSource, fichier); setChoixSource(null); }}
                className="w-full py-3 rounded-xl bg-white border border-slate-200 shadow-sm text-slate-800 font-bold flex items-center justify-center gap-2 hover:bg-slate-50"><ImagePlus className="w-5 h-5" /> Choisir dans la galerie ou les fichiers</button>
            </div>
          </div>
        )}
      </Section>
      </>)}

      {etape === 4 && (<>
      <Recapitulatif v={v} t={t} sorte={sorte} nbPhotos={photos.length + anciennesPhotos.length} config={config} onAller={allerA} />
      <Section Icone={ShieldCheck} teinte="violet" titre="Circuit de validation et envoi" sous="Qui validera, contrôles avant envoi">
        <p className="text-xs text-slate-600 rounded-xl bg-slate-50 px-3 py-2">
          <b>{palier.nom}</b> — {palier.max == null ? `au-delà de ${formatF(plafondPrecedent(palier, config.seuils))}` : `jusqu’à ${formatF(palier.max)}`} · poste : {t.poste}
        </p>
        <ol className="relative pl-1">
          {ctl.circuit.etapes.map((e, i) => (
            <li key={i} className="relative flex gap-3 items-start pb-3">
              <span aria-hidden className="absolute left-[13px] top-7 bottom-0 w-0.5 bg-ls-blue-100" />
              <span className="relative w-7 h-7 rounded-full bg-ls-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0 ring-4 ring-ls-blue-50"><ShieldCheck className="w-3.5 h-3.5" /></span>
              <div className="min-w-0 pt-0.5"><div className="text-sm font-bold text-slate-900">{i + 1}. {e.label}</div><div className="text-xs text-slate-500">{nomsDesRoles(e, utilisateurs)}</div></div>
            </li>
          ))}
          <li className="relative flex gap-3 items-start">
            <span className="relative w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 ring-4 ring-emerald-50"><Wallet className="w-3.5 h-3.5" /></span>
            <div className="min-w-0 pt-0.5"><div className="text-sm font-bold text-slate-900">{ctl.circuit.etapes.length + 1}. Paiement par {v.executantNom || "l’exécutant"}</div><div className="text-xs text-slate-500">puis photo du reçu</div></div>
          </li>
        </ol>

        {(repetes.length > 0 || repetitionServeur || !!f.motifRepetition) && (
          <div className="rounded-xl border-2 border-orange-300 bg-orange-50 p-3 space-y-2">
            <b className="text-sm text-orange-900">Pièce déjà achetée pour le même engin dans les 90 derniers jours</b>
            {repetes.map((r, i) => <div key={i} className="text-xs text-orange-900">• {texteRepetition(r)}</div>)}
            <Champ label="Motif de ce nouvel achat" requis icone={RotateCcw} teinte="orange">
              <textarea rows={2} value={f.motifRepetition || ""} onChange={(e) => set("motifRepetition", e.target.value)}
                placeholder="ex. Pièce défectueuse sous garantie, casse sur le chantier…" className={classeChamp} />
            </Champ>
            <p className="text-xs text-orange-800">La Direction technique et le HSE seront prévenus. Les éléments filtrants (filtres) ne sont pas concernés.</p>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          <h3 className="text-xs font-black text-ls-blue-700">Contrôles avant envoi</h3>
          <span className="flex gap-1 text-[10.5px] font-black">
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{ctl.checks.filter((c) => c.s === "ok").length} ✓</span>
            {ctl.checks.some((c) => c.s !== "ok" && c.s !== "ko") && <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700">{ctl.checks.filter((c) => c.s !== "ok" && c.s !== "ko").length} !</span>}
            {ctl.checks.some((c) => c.s === "ko") && <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700">{ctl.checks.filter((c) => c.s === "ko").length} ✕</span>}
          </span>
        </div>
        <ul className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {ctl.checks.map((c, i) => (
            <li key={i} className={`flex gap-2.5 items-start text-sm px-3 py-2 ${c.s === "ok" ? "text-emerald-800" : c.s === "ko" ? "text-red-800 font-bold bg-red-50/60" : "text-orange-800 bg-orange-50/50"}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-px ${c.s === "ok" ? "bg-emerald-100" : c.s === "ko" ? "bg-red-100" : "bg-orange-100"}`}>
                {c.s === "ok" ? <Check className="w-3 h-3" /> : c.s === "ko" ? <X className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
              </span>
              <span className="min-w-0">{c.m}</span>
            </li>
          ))}
        </ul>

        {!online && <p className="text-xs font-bold text-ls-orange-700">Hors-ligne : le brouillon est gardé sur le téléphone, l’envoi se fera avec du réseau.</p>}
        {retard.length > 0 && <p className="text-sm font-bold text-red-700 rounded-lg bg-red-50 border-2 border-red-300 p-2">⛔ {texteRetardJustificatif(retard)}</p>}
        <div className="flex gap-2 pt-1">
          {nonInscrits.length > 0 && (
            <div className="rounded-xl border-2 p-3 text-sm mb-2 border-red-300 bg-red-50 text-red-900">
              <b>Pas de droit à la nourriture selon le planning</b> : {listeRefusNourriture(nonInscrits)}. Voir la chargée RH.
            </div>
          )}
          {nonChauffeurs.length > 0 && <div className="rounded-xl border-2 p-3 text-sm mb-2 border-red-300 bg-red-50 text-red-800">{texteNonChauffeursRoute(nonChauffeurs)}</div>}
          {pointage && (presences.erreur
            ? <div className="rounded-xl border-2 p-3 text-sm mb-2 border-amber-300 bg-amber-50 text-amber-900">Vérification du pointage impossible ({presences.erreur}). Réessayez avec du réseau.</div>
            : absents.length > 0 && (
              <div className="rounded-xl border-2 p-3 text-sm mb-2 border-red-300 bg-red-50 text-red-900">
                <b>Pas de pointage confirmé</b> : {listeRefusPresence(absents)}. Une ration ou un plat n'est possible que pour une personne planifiée par la RH, pointée et confirmée par son superviseur ce jour-là.
                <button type="button" onClick={() => setRelecture((n) => n + 1)} className="block mt-1 underline font-bold">Revérifier le pointage</button>
              </div>
            ))}
          <button onClick={envoyer} disabled={nonInscrits.length > 0 || nonChauffeurs.length > 0 || (pointage && (!presences.pret || absents.length > 0)) || ctl.bloquant || horsCouloir || retard.length > 0 || !!envoi || !online}
            className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none disabled:shadow-none">
            {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            {modif ? "Renvoyer la demande" : "Envoyer la demande"}
          </button>
          {!modif && (
            <button onClick={effacer} disabled={!!envoi} className="px-4 py-3 rounded-xl border-2 border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 font-bold" aria-label="Effacer le formulaire">
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>
        {envoi && <p className="text-xs text-slate-600">{envoi}</p>}
      </Section>
      </>)}
      <NavEtapes etape={etape} ko={koParEtape} vus={vus} onAller={allerA} />
      {zoom && <Visionneuse url={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

/**
 * Proformas d'une demande de maintenance : plusieurs fichiers (PDF, JPG, PNG) envoyés dès qu'ils sont
 * choisis, chacun avec son fournisseur et son montant ; une proforma retenue ; sinon « sans proforma » + motif.
 */
function CarteProformas({ f, setF, total, online, onToast, onZoom }) {
  const [envoi, setEnvoi] = useState("");
  const entree = useRef(null);
  const proformas = f.proformas || [];
  const maj = (i, champs) => setF((x) => {
    let liste = x.proformas.map((p, j) => (j === i ? { ...p, ...champs } : p));
    if (champs.retenue) liste = liste.map((p, j) => ({ ...p, retenue: j === i }));
    const r = liste.find((p) => p.retenue);
    // Le fournisseur de la demande suit la proforma retenue s'il n'a pas été saisi
    const fournisseur = champs.retenue && r && !x.fournisseur.trim() ? r.fournisseur : x.fournisseur;
    return { ...x, proformas: liste, fournisseur };
  });
  const retirer = (i) => setF((x) => ({ ...x, proformas: x.proformas.filter((_, j) => j !== i) }));
  const ajouter = async (files) => {
    for (const file of Array.from(files || [])) {
      try {
        setEnvoi(`Envoi de ${file.name || "la proforma"}…`);
        const ref = await envoyerProforma(file);
        setF((x) => ({ ...x, sansProforma: false, proformas: [...(x.proformas || []), { ...ref, fournisseur: "", montant: "", retenue: !(x.proformas || []).length }] }));
      } catch (e) {
        onToast("❌ " + (e?.message || "Envoi impossible"), "err");
      }
    }
    setEnvoi("");
  };
  return (
    <Carte titre="Proformas (maintenance)">
      {alerteAchatMaintenance({ service: "Maintenance", total }) && (
        <div className="rounded-lg px-3 py-2 text-sm font-black text-white" style={{ backgroundColor: COULEUR_ALERTE_MAINTENANCE }}>{TEXTE_ALERTE_MAINTENANCE}</div>
      )}
      <p className="text-xs text-slate-500">Joignez toutes les proformas reçues (PDF, JPG ou PNG) pour comparer les prix, puis indiquez celle qui est retenue.</p>
      {proformas.map((p, i) => (
        <div key={p.id || i} className={`rounded-xl border-2 p-3 space-y-2 ${p.retenue ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => (p.pdf ? window.open(p.url, "_blank", "noopener") : onZoom(p.url))}
              className="flex items-center gap-1.5 text-sm font-bold text-ls-blue-700 min-w-0">
              <FileText className="w-4 h-4 shrink-0" /> <span className="truncate">Proforma {i + 1}{p.nom ? ` · ${p.nom}` : ""}</span>
            </button>
            <button type="button" onClick={() => retirer(i)} className="flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold text-slate-600 hover:bg-white shrink-0">
              <Trash2 className="w-3.5 h-3.5" /> Retirer
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Fournisseur" requis>
              <input value={p.fournisseur} onChange={(e) => maj(i, { fournisseur: e.target.value })} placeholder="ex. CFAO Motors" className={classeChamp} />
            </Champ>
            <Champ label="Montant (F)" requis>
              <input type="number" inputMode="numeric" min="0" step="1" value={p.montant} onChange={(e) => maj(i, { montant: e.target.value })} className={classeChamp} />
            </Champ>
          </div>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <input type="radio" name="proforma-retenue" checked={!!p.retenue} onChange={() => maj(i, { retenue: true })} className="w-4 h-4" />
            Proforma retenue
          </label>
        </div>
      ))}
      <button type="button" onClick={() => entree.current?.click()} disabled={!!envoi || !online}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-dashed border-ls-blue-300 text-ls-blue-700 font-bold text-sm disabled:opacity-50">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} {envoi || "Ajouter une proforma"}
      </button>
      {!online && <p className="text-xs text-ls-orange-700 font-bold">Connexion Internet requise pour joindre une proforma.</p>}
      <input ref={entree} type="file" accept="application/pdf,image/jpeg,image/png" multiple hidden onChange={(e) => { ajouter(e.target.files); e.target.value = ""; }} />
      {!proformas.length && (
        <>
          <p className="text-xs text-slate-500">La proforma est facultative. Sans proforma, vous pouvez en indiquer la raison.</p>
          <Champ label="Motif sans proforma (facultatif)">
            <input value={f.motifSansProforma} onChange={(e) => setF((x) => ({ ...x, motifSansProforma: e.target.value }))}
              placeholder="ex. Panne sur site, fournisseur unique, achat urgent" className={classeChamp} />
          </Champ>
        </>
      )}
    </Carte>
  );
}

/** Camion ou engin choisi dans le registre du parc (liste déroulante, pas de saisie libre) */
function SelectEngin({ valeur, onChange, cas = [], className = "" }) {
  const groupes = [...new Set(OPTIONS_ENGINS.map((o) => o.groupe))];
  const connu = !valeur || cas.some((o) => o.valeur === valeur) || OPTIONS_ENGINS.some((o) => o.valeur === valeur);
  return (
    <Select value={valeur} onChange={(e) => onChange(e.target.value)} className={`${classeSaisie} w-full ${valeur ? "" : "text-slate-400"} ${className}`} aria-label="Immatriculation">
      <option value="">Immatriculation…</option>
      {!connu && <option value={valeur}>{valeur}</option>}
      {cas.length > 0 && <optgroup label="Autres cas">{cas.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}</optgroup>}
      {groupes.map((g) => (
        <optgroup key={g} label={g}>
          {OPTIONS_ENGINS.filter((o) => o.groupe === g).map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle} — {o.detail}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

/** Personne choisie dans la liste du personnel (liste déroulante, pas de saisie libre) */
function SelectPersonne({ valeur, personnes, onChange, vide, className = "" }) {
  const groupeDe = (p) => p.groupe || p.categorie || "AUTRES";
  const categories = [...new Set(personnes.map(groupeDe))].sort((a, b) => Number(b.startsWith("📍")) - Number(a.startsWith("📍")));
  const connu = !valeur || personnes.some((p) => p.nom === valeur);
  return (
    <Select value={valeur} onChange={(e) => onChange(e.target.value)} className={`${classeSaisie} w-full ${valeur ? "" : "text-slate-400"} ${className}`} aria-label={vide}>
      <option value="">{vide}</option>
      {!connu && <option value={valeur}>{valeur}</option>}
      {categories.map((c) => (
        <optgroup key={c} label={c}>
          {personnes.filter((p) => groupeDe(p) === c).map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}{p.site ? ` · ${p.site}` : ""}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

/**
 * Ligne de ration (demande du SAF du 14/10/2026, v2) : date, puis 1. nom, 2. poste, 3. immatriculation, 4. montant,
 * avec des listes à recherche (choix obligatoire dans la liste). Transport administratif : date, bénéficiaire, nature, montant.
 */
function LignePersonne({ n, l, sorte, personnes, config, waves, onChange, onRetirer }) {
  // Champs obligatoires : libellé avec astérisque rouge, cadre rouge tant qu'ils sont vides
  const manque = (v) => (String(v ?? "").trim() ? "" : "!border-red-400 !bg-red-50");
  const ration = sorte === "ration";
  if (ration) return <LigneRation n={n} l={l} personnes={personnes} config={config} waves={waves} onChange={onChange} onRetirer={onRetirer} manque={manque} />;
  return (
    <div className={classeCarteLigne(!!(l.date && l.benef && l.nature && Number(l.mt) > 0))}>
    <EnteteLigne n={n} titre={l.benef || "Bénéficiaire à choisir"} sous={[dateFr(l.date), l.nature].filter(Boolean).join(" · ")} montant={l.mt}
      complet={!!(l.date && l.benef && l.nature && Number(l.mt) > 0)} onRetirer={onRetirer} />
    <div className="grid grid-cols-2 sm:grid-cols-[9rem_1fr_11rem_7rem] gap-2 items-end">
      <Champ label="Date" requis icone={CalendarDays} teinte="ciel">
        <input type="date" value={l.date || ""} onChange={(e) => onChange({ date: e.target.value })} className={`${classeSaisie} w-full ${manque(l.date)}`} />
      </Champ>
      <Champ label={ration ? "Chauffeur" : "Bénéficiaire"} requis className="col-span-2 sm:col-span-1 order-first sm:order-none" icone={UserRound} teinte="indigo">
        <SelectPersonne valeur={l.benef || ""} personnes={personnes} vide={ration ? "Choisir le chauffeur" : "Choisir le bénéficiaire"}
          className={manque(l.benef)} onChange={(benef) => onChange({ benef })} />
      </Champ>
      {ration ? (
        <Champ label="Immatriculation" requis>
          <SelectEngin valeur={l.engin || ""} cas={OPTIONS_RATION} className={manque(l.engin)} onChange={(engin) => onChange({ engin })} />
        </Champ>
      ) : (
        <Champ label="Nature" requis icone={Layers} teinte="violet">
          <Select value={l.nature || ""} onChange={(e) => onChange({ nature: e.target.value })} className={`${classeSaisie} w-full ${l.nature ? "" : "text-slate-400"} ${manque(l.nature)}`}>
            <option value="">Transport ou ration</option>
            {NATURES_ADMIN.map((n) => <option key={n}>{n}</option>)}
          </Select>
        </Champ>
      )}
      <Champ label="Montant (F)" requis icone={Coins} teinte="vert">
        <input type="number" inputMode="numeric" min="0" step="1" value={l.mt} onChange={(e) => onChange({ mt: e.target.value })} placeholder="0"
          className={`${classeSaisie} w-full ${Number(l.mt) > 0 ? "" : "!border-red-400 !bg-red-50"}`} />
      </Champ>
    </div>
    </div>
  );
}

/**
 * Ligne de frais de route (David, 10/11/2026 : « comme les rations ; chaque trajet a ses péages et ses corridors ») :
 * date du trajet, chauffeur pointé et confirmé ce jour-là, immatriculation, trajet, numéro Wave, montant ; tout obligatoire.
 */
function LigneRoute({ n, l, personnes, waves, onChange, onRetirer }) {
  const manque = (v) => (String(v ?? "").trim() ? "" : "!border-red-400 !bg-red-50");
  const optionsNoms = useMemo(() => personnes.map((p) => ({ valeur: p.nom, libelle: p.nom, detail: [p.poste, p.site].filter(Boolean).join(" · ") })), [personnes]);
  const choisirNom = (benef) => {
    const connu = waves?.get(cleWave(benef));
    onChange({ benef, ...(connu && benef !== l.benef ? { wave: connu } : {}) });
  };
  const completRoute = !!(l.date && l.benef && String(l.trajet || "").trim().length >= 3 && l.engin && waveValide(l.wave) && Number(l.mt) > 0);
  return (
    <div className={classeCarteLigne(completRoute)}>
      <EnteteLigne n={n} titre={l.benef || "Chauffeur à choisir"} sous={[dateFr(l.date), l.trajet].filter(Boolean).join(" · ")} montant={l.mt} complet={completRoute} onRetirer={onRetirer} />
      <div className="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-2 items-end">
        <Champ label="Date du trajet" requis icone={CalendarDays} teinte="ciel">
          <input type="date" max={aujourdhui()} value={l.date || ""} onChange={(e) => onChange({ date: e.target.value })} className={`${classeSaisie} w-full ${manque(l.date)}`} />
        </Champ>
        <Champ label="1. Chauffeur" requis icone={UserRound} teinte="indigo">
          <ListeRecherche valeur={l.benef || ""} options={optionsNoms} onChange={choisirNom} placeholder={l.date ? "Tapez le nom…" : "Choisissez d’abord la date"} toutSiVide className={manque(l.benef)} />
        </Champ>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-start">
        {/* Téléphone : trajet et immatriculation sur toute la largeur (jamais coupés), puis Wave et montant côte à côte */}
        <Champ label="2. Trajet" requis className="col-span-2 sm:col-span-1" icone={Route} teinte="rose">
          <input value={l.trajet || ""} onChange={(e) => onChange({ trajet: e.target.value })} placeholder="Tongon → Abidjan"
            className={`${classeSaisie} w-full ${String(l.trajet || "").trim().length >= 3 ? "" : "!border-red-400 !bg-red-50"}`} />
        </Champ>
        <Champ label="3. Immatriculation" requis className="col-span-2 sm:col-span-1" icone={Truck} teinte="bleu">
          <SelectEngin valeur={l.engin || ""} onChange={(engin) => onChange({ engin })} className={manque(l.engin)} />
        </Champ>
        <Champ label="4. N° Wave" requis icone={IconeWave} teinte="ciel">
          <input type="tel" inputMode="numeric" value={l.wave || ""} onChange={(e) => onChange({ wave: e.target.value })} placeholder="07 07 12 34 56"
            className={`${classeSaisie} w-full ${waveValide(l.wave) ? "" : "!border-red-400 !bg-red-50"}`} />
        </Champ>
        <Champ label="5. Montant (F)" requis icone={Coins} teinte="vert">
          <input type="number" inputMode="numeric" min="0" step="1" value={l.mt} onChange={(e) => onChange({ mt: e.target.value })} placeholder="0"
            className={`${classeSaisie} w-full ${Number(l.mt) > 0 ? "" : "!border-red-400 !bg-red-50"}`} />
        </Champ>
      </div>
    </div>
  );
}

/** Poste proposé d'après la liste du personnel (chauffeur, superviseur, maintenancier), s'il est dans la liste */
function posteDeLaPersonne(p, postes) {
  const t = norm(`${p?.poste || ""} ${p?.categorie || ""}`);
  const devine = /superviseur/.test(t) ? "Superviseur" : /mainten|mecani|electric|soudeur|pneumat/.test(t) ? "Maintenancier"
    : /chauffeur|conduc/.test(t) ? "Chauffeur" : "";
  return postes.find((x) => norm(x) === norm(devine)) || "";
}
const AUTRE_POSTE = "Autre (à préciser)";

function LigneRation({ n, l, personnes, config, waves, onChange, onRetirer, manque }) {
  const postes = postesRation(config);
  // « Autre » : le poste exact est saisi ; `poste` garde le texte final
  const [autre, setAutre] = useState(() => !!l.poste && !postes.includes(l.poste));
  // Personnel du site de la demande en tête (07/11/2026, Fonondara), puis toutes les autres personnes pointées et confirmées (v372)
  const optionsNoms = useMemo(() => personnes.map((p) => ({ valeur: p.nom, libelle: `${String(p.groupe || "").startsWith("📍") ? "📍 " : ""}${p.nom}`,
    detail: [p.poste, p.site].filter(Boolean).join(" · "), ici: String(p.groupe || "").startsWith("📍") })), [personnes]);
  const optionsPostes = [...postes, AUTRE_POSTE].map((x) => ({ valeur: x, libelle: x }));
  const choisirNom = (benef) => {
    const p = personnes.find((x) => x.nom === benef);
    // Numéro Wave : dernier numéro connu de la personne, proposé (modifiable)
    const connu = waves?.get(cleWave(benef));
    onChange({ benef, ...(!l.poste && p ? { poste: posteDeLaPersonne(p, postes) } : {}), ...(connu && benef !== l.benef ? { wave: connu } : {}) });
    if (!l.poste && p && posteDeLaPersonne(p, postes)) setAutre(false);
  };
  const choisirPoste = (v) => {
    if (v === AUTRE_POSTE) { setAutre(true); onChange({ poste: "" }); return; }
    setAutre(false); onChange({ poste: v });
  };
  const completRation = !!(l.date && l.benef && String(l.poste || "").trim() && l.engin && waveValide(l.wave) && Number(l.mt) > 0);
  return (
    // En-tête (numéro, nom, état, montant), puis date et nom, puis poste, immatriculation, Wave et montant
    <div className={classeCarteLigne(completRation)}>
      <EnteteLigne n={n} titre={l.benef || "Personne à choisir"} sous={[dateFr(l.date), l.poste].filter(Boolean).join(" · ")} montant={l.mt} complet={completRation} onRetirer={onRetirer} />
      {/* Téléphone : date de la ration puis nom, chacun sur toute la largeur (jamais coupé) ; ordinateur : date, nom */}
      <div className="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-2 items-end">
        <Champ label="Date de la ration" requis icone={CalendarDays} teinte="ciel">
          <input type="date" max={aujourdhui()} value={l.date || ""} onChange={(e) => onChange({ date: e.target.value })} className={`${classeSaisie} w-full ${manque(l.date)}`} />
        </Champ>
        <Champ label="1. Nom" requis icone={UserRound} teinte="indigo">
          <ListeRecherche valeur={l.benef || ""} options={optionsNoms} onChange={choisirNom} placeholder={l.date ? "Tapez le nom ou le site…" : "Choisissez d’abord la date"} toutSiVide className={manque(l.benef)} />
        </Champ>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_10rem_8rem] gap-2 items-start">
        <Champ label="2. Poste" requis icone={Briefcase} teinte="ambre">
          <ListeRecherche valeur={autre ? AUTRE_POSTE : l.poste || ""} options={optionsPostes} onChange={choisirPoste} placeholder="Tapez le poste…"
            toutSiVide className={autre ? "" : manque(l.poste)} />
          {autre && <input value={l.poste || ""} onChange={(e) => onChange({ poste: e.target.value })} placeholder="Poste exact"
            className={`${classeSaisie} w-full mt-1 ${manque(l.poste)}`} />}
        </Champ>
        <Champ label="3. Immatriculation" requis icone={Truck} teinte="bleu">
          <SelectEngin valeur={l.engin || ""} cas={OPTIONS_RATION} onChange={(engin) => onChange({ engin })} className={manque(l.engin)} />
        </Champ>
        <Champ label="4. N° Wave" requis icone={IconeWave} teinte="ciel">
          <input type="tel" inputMode="numeric" value={l.wave || ""} onChange={(e) => onChange({ wave: e.target.value })} placeholder="07 07 12 34 56"
            className={`${classeSaisie} w-full ${waveValide(l.wave) ? "" : "!border-red-400 !bg-red-50"}`} />
        </Champ>
        <Champ label="5. Montant (F)" requis icone={Coins} teinte="vert">
          <input type="number" inputMode="numeric" min="0" step="1" value={l.mt} onChange={(e) => onChange({ mt: e.target.value })} placeholder="0"
            className={`${classeSaisie} w-full ${Number(l.mt) > 0 ? "" : "!border-red-400 !bg-red-50"}`} />
        </Champ>
      </div>
    </div>
  );
}

/**
 * Liste déroulante avec recherche (demande du SAF du 14/10/2026) : la liste n'affiche que les éléments qui
 * correspondent à la saisie, se réduit à chaque lettre, affiche « Aucun résultat » ; la valeur retenue est
 * toujours un élément choisi dans la liste (un texte tapé sans choisir n'est pas gardé).
 */
// v372 (signalement d'un superviseur du 02/12/2026 : « sur 52 personnes pointées, il manque 2 noms ») : la liste s'arrêtait à 40
// noms sans recherche et ne montrait que le personnel planifié sur le site ; désormais tous les noms proposés, ceux du site en tête.
/** Bandeau des demandes d'entraînement (v376) */
export function BandeauEntrainement() {
  return (
    <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <b>Site d'entraînement</b> : cette demande sert seulement à s'exercer. Elle n'est vue que par vous, n'est jamais
      validée ni payée, ne compte pas dans les dépenses ni dans les rapports, et sera supprimée automatiquement le
      vendredi 11/12/2026 à 17 h.
    </div>
  );
}

export function ListeRecherche({ valeur, options, onChange, placeholder, className = "", toutSiVide = false, max = 1000 }) {
  const choisie = options.find((o) => o.valeur === valeur);
  const [texte, setTexte] = useState(null); // null : affiche la valeur choisie
  const [ouvert, setOuvert] = useState(false);
  const recherche = texte ?? "";
  const resultats = recherche.trim() ? options.filter((o) => correspondRecherche(o, recherche)) : toutSiVide ? [...options.filter((o) => o.ici), ...options.filter((o) => !o.ici)] : [];
  const choisir = (o) => { onChange(o.valeur); setTexte(null); setOuvert(false); };
  const genreRech = useMemo(() => genreListe(options.map((o) => ({ valeur: o.valeur, libelle: o.libelle })), placeholder), [options, placeholder]);
  return (
    <div className="relative">
      <input value={texte ?? (choisie?.libelle || valeur || "")} placeholder={placeholder} autoComplete="off"
        onFocus={(e) => { setOuvert(true); setTexte(""); e.target.select(); }}
        onChange={(e) => { setTexte(e.target.value); setOuvert(true); if (valeur) onChange(""); }}
        onBlur={() => setTimeout(() => { setOuvert(false); setTexte(null); }, 150)}
        onKeyDown={(e) => { if (e.key === "Enter" && resultats.length === 1) { e.preventDefault(); choisir(resultats[0]); } }}
        className={`${classeSaisie} w-full ${className}`} />
      {ouvert && (recherche.trim() || toutSiVide) && (
        <div className={`absolute z-30 left-0 right-0 mt-1.5 min-w-[15rem] ${CLASSE_PANNEAU}`}>
          {/* v369 : même habillage que les listes Select (pastilles, détail en sous-titre, choix coché) */}
          <div className="px-3.5 py-2 bg-gradient-to-r from-[#0B1E45] to-ls-blue-600 text-white text-[11px] font-black font-chiffres">{resultats.length} résultat{resultats.length > 1 ? "s" : ""}{recherche.trim() ? ` pour « ${recherche.trim()} »` : ""}</div>
          <div className="max-h-64 overflow-y-auto p-1.5 text-sm">
            {resultats.length ? resultats.slice(0, max).map((o) => (
              <button key={o.valeur} type="button" onMouseDown={(e) => { e.preventDefault(); choisir(o); }} className={classeLigne(o.valeur === valeur)}>
                <PastilleChoix genre={genreRech} texte={o.libelle} />
                <TexteChoix libelle={o.libelle} detail={o.detail || ""} pris={o.valeur === valeur} />
                {o.valeur === valeur && <CocheRonde />}
              </button>
            )) : <div className="px-3 py-5 text-center text-sm text-slate-500"><Search className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />Aucun résultat</div>}
            {resultats.length > max && <div className="px-3 py-1.5 text-xs font-bold text-slate-500">… {resultats.length - max} autres : précisez la recherche</div>}
          </div>
        </div>
      )}
    </div>
  );
}

// Rations : demandées aussi par du personnel sans camion (maintenanciers sur site) ou malade
const OPTIONS_RATION = [
  { valeur: "PAS DE CAMION", libelle: "Pas de camion", detail: "maintenancier, personnel au sol", groupe: "Autres cas" },
  { valeur: "MALADE", libelle: "Malade", detail: "personne malade", groupe: "Autres cas" },
];

// Pièces : achat pour le magasin d'un site, sans camion
const OPTIONS_PIECES = [
  { valeur: POUR_STOCK, libelle: "Pour le stock du site", detail: "achat pour le magasin, sans camion", groupe: "Autres cas" },
];

// Service Maintenance : équipement sans plaque (Karcher, groupe électrogène…), nommé dans le libellé
const OPTIONS_MAINTENANCE = [
  { valeur: SANS_IMMAT, libelle: "Équipement sans immatriculation", detail: "Karcher, groupe électrogène, outillage… (le nommer dans le libellé)", groupe: "Autres cas" },
];

// Engins du registre du parc, rangés par famille
const OPTIONS_ENGINS = listeVivante(() => ENGINS.map((e) => ({
  valeur: e.id, libelle: e.id, detail: e.marque, groupe: FAMILLES.find((f) => f.id === e.famille)?.label || e.famille,
  cherche: [e.id, ...(e.alias || []), e.marque].join(" "),
})));

/** Sites : liste déroulante à cocher (plusieurs sites possibles), avec recherche */
export function ChoixSites({ valeurs, sites, onChange }) {
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const q = norm(recherche);
  const coche = new Set(valeurs);
  const visibles = sites.filter((s) => !q || norm(s).includes(q));
  const basculer = (s) => onChange(coche.has(s) ? valeurs.filter((x) => x !== s) : [...valeurs, s]);
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setOuvert((o) => !o)}
        className={`${classeChamp} flex items-center justify-between gap-2 text-left font-medium`}>
        <span className={`truncate ${valeurs.length ? "text-slate-900" : "text-slate-400"}`}>
          {valeurs.length === 0 ? "Choisir le(s) site(s)" : valeurs.length === 1 ? valeurs[0] : `${valeurs.length} sites cochés`}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className={CLASSE_PANNEAU}>
          <EnTeteMenu Icone={MapPin} titre="Site(s) de la demande" sous={`${valeurs.length} coché${valeurs.length > 1 ? "s" : ""} sur ${sites.length}`} />
          <ChampRechercheMenu value={recherche} onChange={setRecherche} placeholder="Rechercher un site…" />
          <div className="max-h-72 overflow-y-auto p-1.5 text-sm">
            {visibles.map((s) => (
              <label key={s} className={`${classeLigne(coche.has(s))} cursor-pointer`}>
                <input type="checkbox" checked={coche.has(s)} onChange={() => basculer(s)} className="sr-only" />
                <CaseCoche actif={coche.has(s)} />
                <PastilleChoix genre="site" texte={s} />
                <TexteChoix libelle={s} detail="" pris={coche.has(s)} />
              </label>
            ))}
            {!visibles.length && <p className="px-3 py-5 text-center text-sm text-slate-500">Aucun site ne correspond.</p>}
          </div>
        </div>
      )}
      {valeurs.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {valeurs.map((s) => (
            <span key={s} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-bold">
              {s}
              <button type="button" onClick={() => basculer(s)} aria-label={`Retirer ${s}`} className="p-0.5 rounded-full hover:bg-ls-blue-100"><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Camions / engins : liste déroulante à cocher (plusieurs engins possibles), rangée par famille,
 * avec recherche (plaque, ancienne plaque, marque) et saisie libre d'une plaque hors registre.
 * Les « cas » (Pas de camion, Malade, Pour le stock du site) sont exclusifs : cocher l'un décoche le reste.
 */
export function ChoixEngins({ valeurs, cas, onChange }) {
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [autre, setAutre] = useState("");
  const valeursCas = cas.map((o) => o.valeur);
  const q = norm(recherche);
  const visibles = OPTIONS_ENGINS.filter((o) => !q || norm(`${o.libelle} ${o.detail || ""} ${o.cherche || ""}`).includes(q));
  const groupes = visibles.reduce((g, o) => { (g[o.groupe] ||= []).push(o); return g; }, {});
  const coche = new Set(valeurs);
  const basculerEngin = (v) => {
    const sansCas = valeurs.filter((x) => !valeursCas.includes(x));
    onChange(coche.has(v) ? sansCas.filter((x) => x !== v) : [...sansCas, v]);
  };
  const basculerCas = (v) => onChange(coche.has(v) ? [] : [v]);
  const ajouterAutre = () => {
    const v = autre.replace(/\s+/g, " ").trim().toUpperCase();
    if (v.length >= 2 && !coche.has(v)) onChange([...valeurs.filter((x) => !valeursCas.includes(x)), v]);
    setAutre("");
  };
  const libelle = (v) => cas.find((o) => o.valeur === v)?.libelle || v;

  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setOuvert((o) => !o)}
        className={`${classeChamp} flex items-center justify-between gap-2 text-left font-medium`}>
        <span className={`truncate ${valeurs.length ? "text-slate-900" : "text-slate-400"}`}>
          {valeurs.length === 0 ? "Choisir le(s) camion(s) / engin(s)" : valeurs.length === 1 ? libelle(valeurs[0]) : `${valeurs.length} engins cochés`}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>

      {ouvert && (
        <div className={CLASSE_PANNEAU}>
          <EnTeteMenu Icone={Truck} titre="Camion(s) / engin(s)" sous={`${valeurs.length} coché${valeurs.length > 1 ? "s" : ""} sur ${OPTIONS_ENGINS.length}`} />
          <ChampRechercheMenu value={recherche} onChange={setRecherche} placeholder="Rechercher (plaque, marque…)" />
          <div className="max-h-72 overflow-y-auto p-1.5 text-sm">
            {cas.length > 0 && !q && (
              <div>
                <TitreGroupe>Autres cas</TitreGroupe>
                {cas.map((o) => (
                  <label key={o.valeur} className={`${classeLigne(coche.has(o.valeur))} cursor-pointer`}>
                    <input type="checkbox" checked={coche.has(o.valeur)} onChange={() => basculerCas(o.valeur)} className="sr-only" />
                    <CaseCoche actif={coche.has(o.valeur)} />
                    <PastilleChoix genre="simple" texte={o.libelle} />
                    <TexteChoix libelle={o.libelle} detail={o.detail || ""} pris={coche.has(o.valeur)} />
                  </label>
                ))}
              </div>
            )}
            {Object.entries(groupes).map(([g, opts]) => (
              <div key={g}>
                <TitreGroupe>{g}</TitreGroupe>
                {opts.map((o) => (
                  <label key={o.valeur} className={`${classeLigne(coche.has(o.valeur))} cursor-pointer`}>
                    <input type="checkbox" checked={coche.has(o.valeur)} onChange={() => basculerEngin(o.valeur)} className="sr-only" />
                    <CaseCoche actif={coche.has(o.valeur)} />
                    <PastilleChoix genre="engin" texte={o.libelle} />
                    <TexteChoix libelle={o.libelle} detail={o.detail || ""} pris={coche.has(o.valeur)} mono />
                  </label>
                ))}
              </div>
            ))}
            {!visibles.length && <p className="px-3 py-5 text-center text-sm text-slate-500">Aucun engin trouvé : saisissez la plaque ci-dessous.</p>}
          </div>
          <div className="p-2.5 border-t border-slate-100 bg-slate-50/80 flex gap-2">
            <input value={autre} onChange={(e) => setAutre(e.target.value)} placeholder="Autre engin (plaque)" autoCapitalize="characters"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouterAutre(); } }} className={`${classeSaisie} flex-1 min-w-0`} />
            <button type="button" onClick={ajouterAutre} className="px-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm shrink-0" aria-label="Ajouter"><Plus className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      {valeurs.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {valeurs.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-bold">
              {libelle(v)}
              <button type="button" onClick={() => onChange(valeurs.filter((x) => x !== v))} aria-label={`Retirer ${v}`} className="p-0.5 rounded-full hover:bg-ls-blue-100"><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Liste déroulante à choix unique, avec recherche, rangée par groupe, et saisie libre
 * (« Autre ») pour une valeur absente de la liste.
 * options : [{ valeur, libelle, detail, groupe, cherche }]
 */
export function ChoixUnique({ valeur, options, vide, libelleAutre, majuscules = false, onChange }) {
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [autre, setAutre] = useState("");
  const q = norm(recherche);
  const visibles = options.filter((o) => !q || norm(`${o.libelle} ${o.detail || ""} ${o.cherche || ""}`).includes(q));
  const groupes = visibles.reduce((g, o) => { (g[o.groupe || ""] ||= []).push(o); return g; }, {});
  const choisi = options.find((o) => o.valeur === valeur);
  const genreUnique = useMemo(() => genreListe(options.map((o) => ({ valeur: o.valeur, libelle: o.libelle })), vide), [options, vide]);
  const choisir = (v) => { onChange(v); setOuvert(false); setRecherche(""); setAutre(""); };
  const valider = () => {
    const v = autre.replace(/\s+/g, " ").trim();
    if (v.length >= 2) choisir(majuscules ? v.toUpperCase() : v);
  };

  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setOuvert((o) => !o)}
        className={`${classeChamp} flex items-center justify-between gap-2 text-left font-medium`}>
        <span className={`truncate ${valeur ? "text-slate-900" : "text-slate-400"}`}>
          {valeur ? <>{choisi?.libelle || valeur}{choisi?.detail ? <span className="text-slate-500 font-normal"> · {choisi.detail}</span> : null}</> : vide}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {valeur && (
            <span role="button" tabIndex={0} aria-label="Effacer" onClick={(e) => { e.stopPropagation(); onChange(""); }}
              className="p-0.5 rounded-full hover:bg-slate-100"><X className="w-4 h-4 text-slate-400" /></span>
          )}
          <ChevronDown className={`w-4 h-4 transition-transform ${ouvert ? "rotate-180" : ""}`} />
        </span>
      </button>

      {ouvert && (
        <div className={CLASSE_PANNEAU}>
          <EnTeteMenu Icone={genreUnique === "personne" ? Users : Search} titre={vide} sous={`${options.length} choix`} />
          <ChampRechercheMenu value={recherche} onChange={setRecherche} placeholder="Rechercher…" />
          <div className="max-h-72 overflow-y-auto p-1.5 text-sm">
            {Object.entries(groupes).map(([g, opts]) => (
              <div key={g}>
                {g && <TitreGroupe>{g}</TitreGroupe>}
                {opts.map((o) => (
                  <button key={o.valeur} type="button" onClick={() => choisir(o.valeur)} className={classeLigne(o.valeur === valeur)}>
                    <PastilleChoix genre={genreUnique} texte={o.libelle} />
                    <TexteChoix libelle={o.libelle} detail={o.detail || ""} pris={o.valeur === valeur} />
                    {o.valeur === valeur && <CocheRonde />}
                  </button>
                ))}
              </div>
            ))}
            {!visibles.length && <p className="px-3 py-5 text-center text-sm text-slate-500">Aucun résultat : utilisez la saisie libre ci-dessous.</p>}
          </div>
          <div className="p-2.5 border-t border-slate-100 bg-slate-50/80 flex gap-2">
            <input value={autre} onChange={(e) => setAutre(e.target.value)} placeholder={libelleAutre}
              autoCapitalize={majuscules ? "characters" : "words"}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } }}
              className={`${classeSaisie} flex-1 min-w-0`} />
            <button type="button" onClick={valider} className="px-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm shrink-0">OK</button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Bénéficiaires des rations : liste déroulante à cocher (tout le personnel), avec recherche,
 * « tout cocher », et ajout d'un nom hors liste (chauffeur, journalier…).
 */
export function ChoixBeneficiaires({ choisis, personnes, onChange }) {
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [autre, setAutre] = useState("");
  const personnel = useMemo(() => personnes.map((p) => ({ nom: p.nom, cat: p.groupe || p.categorie || "AUTRES", cherche: norm(`${p.nom} ${p.poste} ${p.site}`) })), [personnes]);
  const cle = (n) => norm(n).toUpperCase();
  const pris = new Set(choisis.map(cle));
  const q = norm(recherche);
  const visibles = personnel.filter((p) => !q || p.cherche.includes(q));
  const groupes = visibles.reduce((g, p) => { (g[p.cat] ||= []).push(p.nom); return g; }, {});
  const basculer = (nom) => onChange(pris.has(cle(nom)) ? choisis.filter((n) => cle(n) !== cle(nom)) : [...choisis, nom]);
  const toutCocher = () => onChange([...choisis, ...visibles.map((p) => p.nom).filter((n) => !pris.has(cle(n)))]);
  const toutDecocher = () => { const v = new Set(visibles.map((p) => cle(p.nom))); onChange(choisis.filter((n) => !v.has(cle(n)))); };
  const ajouterAutre = () => {
    const n = autre.replace(/\s+/g, " ").trim();
    if (n.length >= 2 && !pris.has(cle(n))) onChange([...choisis, n]);
    setAutre("");
  };

  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setOuvert((o) => !o)}
        className={`${classeChamp} flex items-center justify-between gap-2 text-left font-medium`}>
        <span className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-ls-blue-600 shrink-0" />
          <span className="truncate">{choisis.length ? `${choisis.length} personne(s) choisie(s)` : "Choisir les bénéficiaires"}</span>
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>

      {ouvert && (
        <div className={CLASSE_PANNEAU}>
          <EnTeteMenu Icone={Users} titre="Bénéficiaires" sous={`${choisis.length} coché${choisis.length > 1 ? "s" : ""} sur ${personnel.length}`} />
          <ChampRechercheMenu value={recherche} onChange={setRecherche} placeholder="Rechercher (nom, poste, site)…"
            enfants={<div className="flex flex-wrap gap-2 mt-2">
              <button type="button" onClick={toutCocher} className="px-3 py-1.5 rounded-full text-xs font-black text-white bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 shadow-sm">Tout cocher{q ? " (résultats)" : ""}</button>
              <button type="button" onClick={toutDecocher} className="px-3 py-1.5 rounded-full text-xs font-black text-slate-700 bg-white border border-slate-200">Tout décocher</button>
            </div>} />
          <div className="max-h-72 overflow-y-auto p-1.5 text-sm">
            {Object.entries(groupes).sort(([a], [b]) => a.localeCompare(b)).map(([cat, noms]) => (
              <div key={cat}>
                <TitreGroupe>{cat}</TitreGroupe>
                {noms.map((n) => (
                  <label key={n} className={`${classeLigne(pris.has(cle(n)))} cursor-pointer`}>
                    <input type="checkbox" checked={pris.has(cle(n))} onChange={() => basculer(n)} className="sr-only" />
                    <CaseCoche actif={pris.has(cle(n))} />
                    <PastilleChoix genre="personne" texte={n} />
                    <TexteChoix libelle={n} detail="" pris={pris.has(cle(n))} />
                  </label>
                ))}
              </div>
            ))}
            {!visibles.length && <p className="px-3 py-5 text-center text-sm text-slate-500">Aucun nom ne correspond.</p>}
          </div>
          <div className="p-2.5 border-t border-slate-100 bg-slate-50/80 flex gap-2">
            <input value={autre} onChange={(e) => setAutre(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouterAutre(); } }}
              placeholder="Autre personne (chauffeur…)" className={`${classeSaisie} flex-1 min-w-0`} />
            <button type="button" onClick={ajouterAutre} className="px-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm shrink-0" aria-label="Ajouter"><Plus className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      {choisis.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {choisis.map((n) => (
            <span key={n} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-bold">
              {n}
              <button type="button" onClick={() => basculer(n)} aria-label={`Retirer ${n}`} className="p-0.5 rounded-full hover:bg-ls-blue-100"><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Paiement groupé : liste des personnes (nom, numéro Wave, montant). Ajout en cochant dans le
 * personnel, ou par saisie rapide (copier-coller de plusieurs lignes « nom ; numéro ; montant »).
 */
function EditeurGroupe({ groupe, personnes, mobile, onChange }) {
  const [rapide, setRapide] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const [montantCommun, setMontantCommun] = useState("");
  const cle = (n) => norm(n).toUpperCase();
  const maj = (i, champs) => onChange(groupe.map((p, j) => (j === i ? { ...p, ...champs } : p)));
  const ajouter = (lignes) => onChange([...groupe, ...lignes]);
  const total = groupe.reduce((s, p) => s + (Math.round(Number(String(p.montant).replace(/\D/g, ""))) || 0), 0);
  const deja = new Set(groupe.map((p) => cle(p.nom)));
  return (
    <div className="space-y-2">
      <div className="space-y-2">
        {groupe.map((p, i) => (
          <div key={i} className="rounded-xl border-2 border-slate-200 p-2 space-y-1.5">
            <div className="flex gap-2">
              <div className="flex-1 min-w-0"><SelectPersonne valeur={p.nom} personnes={personnes} vide="Choisir la personne" onChange={(nom) => maj(i, { nom })} /></div>
              <button type="button" onClick={() => onChange(groupe.filter((_, j) => j !== i))} aria-label="Retirer" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex gap-2">
              <input type="tel" inputMode="numeric" value={p.wave} onChange={(e) => maj(i, { wave: e.target.value })}
                placeholder={mobile ? "N° Wave (obligatoire)" : "N° de téléphone"} className={`${classeSaisie} flex-1 min-w-0`} />
              <input type="number" inputMode="numeric" min="0" step="1" value={p.montant} onChange={(e) => maj(i, { montant: e.target.value })}
                placeholder="Montant" className={`${classeSaisie} w-28 shrink-0`} />
            </div>
          </div>
        ))}
        {!groupe.length && <p className="text-xs text-slate-500">Ajoutez les personnes ci-dessous.</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => ajouter([{ nom: "", wave: "", montant: "" }])}
          className="flex items-center gap-1 px-3 py-2 rounded-xl bg-ls-blue-50 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter une personne</button>
        <button type="button" onClick={() => setOuvert((o) => !o)}
          className="flex items-center gap-1 px-3 py-2 rounded-xl bg-ls-blue-50 text-ls-blue-700 font-bold text-sm"><Users className="w-4 h-4" /> Cocher dans le personnel</button>
      </div>
      {ouvert && (
        <ChoixBeneficiaires choisis={groupe.map((p) => p.nom).filter(Boolean)} personnes={personnes}
          onChange={(noms) => {
            const garder = groupe.filter((p) => !p.nom || noms.some((n) => cle(n) === cle(p.nom)));
            const nouveaux = noms.filter((n) => !deja.has(cle(n))).map((n) => ({ nom: n, wave: "", montant: montantCommun }));
            onChange([...garder, ...nouveaux]);
          }} />
      )}

      <div className="rounded-xl border-2 border-dashed border-slate-300 p-2 space-y-1.5">
        <div className="text-xs font-bold text-slate-600">Saisie rapide : plusieurs numéros d’un coup</div>
        <textarea rows={3} value={rapide} onChange={(e) => setRapide(e.target.value)}
          placeholder={"Une personne par ligne : nom ; numéro ; montant\n(ou un copier-coller depuis Excel, ou seulement les numéros)"}
          className={`${classeChamp} font-mono text-xs`} />
        <button type="button" disabled={!rapide.trim()} onClick={() => { ajouter(lireSaisieRapide(rapide).map((p) => ({ ...p, montant: p.montant || montantCommun }))); setRapide(""); }}
          className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-xs">Ajouter ces lignes</button>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-600 shrink-0">Même montant pour tous :</span>
        <input type="number" inputMode="numeric" min="0" value={montantCommun} onChange={(e) => setMontantCommun(e.target.value)} placeholder="ex. 5000" className={`${classeSaisie} w-28`} />
        <button type="button" disabled={!montantCommun || !groupe.length} onClick={() => onChange(groupe.map((p) => ({ ...p, montant: montantCommun })))}
          className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold disabled:opacity-40">Appliquer à tous</button>
      </div>
      <p className="text-sm font-bold text-ls-blue-800">{groupe.length} personne(s) · {formatF(total)}</p>
    </div>
  );
}

/**
 * Transport du personnel (demande du SAF du 13/10/2026) : une ligne par trajet, dans l'ordre
 * 1. libellé (trajet et motif), 2. chauffeur (liste), 3. numéro Wave (10 chiffres), 4. montant ; tous obligatoires.
 */
function EditeurTrajets({ groupe, personnes, onChange }) {
  const maj = (i, champs) => onChange(lignes.map((p, j) => (j === i ? { ...p, ...champs } : p)));
  const lignes = groupe.length ? groupe : [{ lib: "", nom: "", wave: "", montant: "" }];
  const total = lignes.reduce((s, p) => s + (Math.round(Number(p.montant)) || 0), 0);
  // Tout le personnel : chauffeurs, conducteurs d'engins et superviseurs d'abord (personnesTransport)
  const liste = personnesTransport(personnes);
  const manque = (v) => (String(v ?? "").trim() ? "" : "!border-red-400 !bg-red-50");
  const waveOk = (w) => waveValide(w);
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">Une ligne par trajet. <b className="text-red-700">Libellé, chauffeur, numéro Wave (10 chiffres) et montant sont obligatoires.</b></p>
      {lignes.map((p, i) => (
        <div key={i} className="rounded-xl border-2 border-slate-200 bg-slate-50 p-2.5 grid grid-cols-2 sm:grid-cols-[1fr_14rem_9rem_7rem_auto] gap-2 items-end">
          <Champ label="1. Libellé" requis className="col-span-2 sm:col-span-1">
            <input value={p.lib || ""} onChange={(e) => maj(i, { lib: e.target.value })} placeholder="ex. Transport Tongon → Abidjan pour repos"
              className={`${classeSaisie} w-full ${manque(p.lib)}`} />
          </Champ>
          <Champ label="2. Chauffeur" requis className="col-span-2 sm:col-span-1">
            <SelectPersonne valeur={p.nom || ""} personnes={liste} vide="Choisir le chauffeur" className={manque(p.nom)} onChange={(nom) => maj(i, { nom })} />
          </Champ>
          <Champ label="3. N° Wave" requis>
            <input type="tel" inputMode="numeric" value={p.wave || ""} onChange={(e) => maj(i, { wave: e.target.value })} placeholder="07 07 12 34 56"
              className={`${classeSaisie} w-full ${waveOk(p.wave) ? "" : "!border-red-400 !bg-red-50"}`} />
          </Champ>
          <Champ label="4. Montant" requis>
            <input type="number" inputMode="numeric" min="0" step="1" value={p.montant ?? ""} onChange={(e) => maj(i, { montant: e.target.value })} placeholder="FCFA"
              className={`${classeSaisie} w-full ${manque(p.montant)}`} />
          </Champ>
          <button type="button" onClick={() => onChange(lignes.filter((_, j) => j !== i))} aria-label="Retirer la ligne"
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 justify-self-end"><X className="w-4 h-4" /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...lignes, { lib: "", nom: "", wave: "", montant: "" }])}
        className="flex items-center gap-1 px-3 py-2 rounded-xl bg-ls-blue-50 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter un trajet</button>
      <p className="text-sm font-bold text-ls-blue-800">{groupe.length} ligne(s) · {formatF(total)}</p>
    </div>
  );
}

function BoutonPhoto({ icone: I, label, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="aspect-square rounded-2xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/40 hover:bg-ls-blue-50 text-ls-blue-700 flex flex-col items-center justify-center gap-1.5 text-[11px] font-bold text-center p-1">
      <I className="w-6 h-6" /> {label}
    </button>
  );
}

/** Une pièce : famille, pièce exacte, référence, précision, position, qualité, quantité, prix */
// Localisation d'une pièce (cahier SAF, point 16) : un choix de la liste, ou « Autre (à préciser) » + texte.
// Dans la demande, `pos` garde le texte final (le choix, ou la précision saisie).
const AUTRE_LOCALISATION = "Autre (à préciser)";
/** Choix affiché à partir de la valeur enregistrée (les anciennes valeurs hors liste passent en « Autre ») */
function choixLocalisation(pos = "", posLibre = "") {
  if (!pos || CONSTANTES.positionsPiece.includes(pos)) return { pos, posLibre: pos === AUTRE_LOCALISATION ? posLibre : "" };
  return { pos: AUTRE_LOCALISATION, posLibre: pos };
}
const localisationSaisie = (p) => {
  const c = choixLocalisation(p.pos, p.posLibre);
  return c.pos === AUTRE_LOCALISATION ? c.posLibre.trim() : c.pos;
};

function LignePiece({ l, config, onChange, onRetirer }) {
  const p = l.piece;
  const fam = config.catalogue.find((c) => c.fam === p.fam);
  const noms = fam ? fam.pieces : [];
  const ex = exigencesFamille(p.fam);
  const autre = p.choix === "__autre" || (p.fam && !noms.length);
  return (
    <div className="rounded-xl border-2 border-slate-200 p-3 space-y-2 bg-slate-50">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Champ label="Immatriculation (camion / engin)" requis className="sm:col-span-2">
          <SelectEngin valeur={p.engin || ""} cas={OPTIONS_PIECES} onChange={(engin) => onChange({ engin })} />
        </Champ>
        <Champ label="Famille" requis>
          <Select value={p.fam} onChange={(e) => onChange({ fam: e.target.value, choix: "", libre: "" })} className={classeChamp}>
            <option value="">— choisir —</option>
            {config.catalogue.map((c) => <option key={c.fam}>{c.fam}</option>)}
          </Select>
        </Champ>
        <Champ label="Pièce exacte" requis>
          <Select value={autre ? "__autre" : p.choix} onChange={(e) => onChange({ choix: e.target.value })} className={classeChamp}>
            <option value="">— choisir —</option>
            {noms.map((n) => <option key={n}>{n}</option>)}
            <option value="__autre">Autre (préciser)</option>
          </Select>
        </Champ>
        {autre && (
          <Champ label="Nom exact de la pièce" requis className="sm:col-span-2">
            <input value={p.libre} onChange={(e) => onChange({ choix: "__autre", libre: e.target.value })} className={classeChamp} />
          </Champ>
        )}
        <Champ label="Référence / n° gravé sur la pièce" requis={ex.ref}>
          <input value={p.ref} onChange={(e) => onChange({ ref: e.target.value })} placeholder="ex. VG1540080311" autoCapitalize="characters" className={classeChamp} />
        </Champ>
        <Champ label={ex.label} requis={ex.req}>
          <input value={p.spec} onChange={(e) => onChange({ spec: e.target.value })} placeholder={ex.ph} className={classeChamp} />
        </Champ>
        <Champ label="Localisation de la pièce" requis>
          <Select value={choixLocalisation(p.pos, p.posLibre).pos} onChange={(e) => onChange({ pos: e.target.value, posLibre: "" })} className={classeChamp}>
            <option value="">— choisir —</option>
            {CONSTANTES.positionsPiece.map((x) => <option key={x}>{x}</option>)}
          </Select>
        </Champ>
        {choixLocalisation(p.pos, p.posLibre).pos === AUTRE_LOCALISATION && (
          <Champ label="Localisation de la pièce (à préciser)" requis>
            <input value={choixLocalisation(p.pos, p.posLibre).posLibre} onChange={(e) => onChange({ pos: AUTRE_LOCALISATION, posLibre: e.target.value })}
              placeholder="ex. Essieu 2 droit, remorque" className={classeChamp} />
          </Champ>
        )}
        <Champ label="Qualité">
          <Select value={p.qual} onChange={(e) => onChange({ qual: e.target.value })} className={classeChamp}>
            {CONSTANTES.qualites.map((x) => <option key={x}>{x}</option>)}
          </Select>
        </Champ>
        <Champ label="Quantité" requis>
          <input type="number" inputMode="numeric" min="1" step="1" value={p.qte} onChange={(e) => onChange({ qte: e.target.value })} className={classeChamp} />
        </Champ>
        <Champ label="Prix unitaire (F)" requis>
          <input type="number" inputMode="numeric" min="0" step="1" value={p.pu} onChange={(e) => onChange({ pu: e.target.value })} className={classeChamp} />
        </Champ>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-600">Sous-total : <b>{formatF((Number(p.qte) || 0) * (Number(p.pu) || 0))}</b></span>
        <button type="button" onClick={onRetirer} className="flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold text-slate-600 hover:bg-white"><Trash2 className="w-3.5 h-3.5" /> Retirer</button>
      </div>
    </div>
  );
}

/**
 * « Pourquoi une personne n'est pas proposée ? » (08/11/2026) : on tape un nom, l'écran dit pourquoi, et quoi faire.
 */
function PourquoiPasPropose({ personnes, dates, sites, expliquer }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const [date, setDate] = useState("");
  const jour = dates.includes(date) ? date : dates[dates.length - 1] || "";
  const mots = texte.trim().toUpperCase().normalize("NFD").replace(/\p{M}/gu, "").split(/\s+/).filter(Boolean);
  const trouves = mots.length ? personnes.filter((p) => { const n = String(p.nom).toUpperCase().normalize("NFD").replace(/\p{M}/gu, ""); return mots.every((m) => n.includes(m)); }).slice(0, 30) : []; // v373 : 30 au lieu de 6 (noms proches, homonymes)
  if (!ouvert) {
    return <button type="button" onClick={() => setOuvert(true)} className="text-xs font-bold text-ls-blue-700 underline">Pourquoi une personne n'est pas proposée ?</button>;
  }
  return (
    <div className="rounded-xl border-2 border-ls-blue-200 bg-ls-blue-50 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-black text-ls-blue-900">Pourquoi une personne n'est pas proposée ?</p>
        <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className="text-ls-blue-700"><X className="w-4 h-4" /></button>
      </div>
      {!jour ? <p className="text-xs text-ls-blue-900">Choisissez d'abord la date de la demande.</p> : (<>
        {dates.length > 1 && (
          <Select value={jour} onChange={(e) => setDate(e.target.value)} className={classeChamp} aria-label="Jour">
            {dates.map((d) => <option key={d} value={d}>{d.split("-").reverse().join("/")}</option>)}
          </Select>
        )}
        <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Tapez le nom de la personne" className={classeChamp} aria-label="Nom de la personne" />
        {mots.length > 0 && !trouves.length && (
          <div className="rounded-lg bg-white border border-red-200 p-2 text-sm">
            <p className="font-bold text-red-800">Aucune personne de ce nom dans le personnel de la Caisse.</p>
            <p className="text-xs text-slate-700">Vérifiez l'orthographe ; sinon la Direction doit l'ajouter au personnel.</p>
          </div>
        )}
        {trouves.map((p) => {
          const e = expliquer(p.nom, jour);
          return (
            <div key={p.nom} className={`rounded-lg bg-white border p-2 text-sm ${e.ok ? "border-emerald-200" : "border-red-200"}`}>
              <p className="font-bold text-slate-900">{e.ok ? "✅" : "⛔"} {p.nom}</p>
              <p className={`text-xs font-bold ${e.ok ? "text-emerald-700" : "text-red-700"}`}>{e.raison}</p>
              {e.conseil && <p className="text-xs text-slate-700"><b>Que faire :</b> {e.conseil}</p>}
            </div>
          );
        })}
        {sites.length > 0 && <p className="text-[11px] text-ls-blue-800">Site(s) de cette demande : {sites.join(", ")}.</p>}
      </>)}
    </div>
  );
}
