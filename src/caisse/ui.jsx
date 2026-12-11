// Éléments d'interface communs du module Caisse.
import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Soup, Route, Fuel, Bus, Wrench, CircleDot, HardHat, BedDouble, Home, FileText, Brush, MoreHorizontal, X,
  Banknote, Clock, UtensilsCrossed, HandCoins, HeartPulse, FileDown, Loader2, Handshake,
  AlertTriangle, BarChart3, LineChart, Wallet, Calendar, Coins, Hash, Barcode, Store, UserRound, Phone, Smartphone, CreditCard, MessageSquareText, Package, Layers, Tag, PenLine, Gauge, Timer, Percent, Mail, Building2, Clock3, LogOut, Activity, Plus, Undo2, XCircle, Ban, PackageCheck, MessageSquare, Send, Scale, Receipt, Stethoscope, ShieldCheck, Boxes, CalendarDays, Users, Truck, KeyRound, Settings, MapPin, ListChecks, BadgeCheck, ClipboardList, Megaphone, Camera, Link2, Info, Hourglass, CheckCircle2, Check, Circle,
} from "lucide-react";
import { TEINTES_ETAPES } from "../EtapesSaisie";
import { ROLE_COURT, pad, ETATS, etatDe, libelleEtat } from "../../functions/shared/caisse/index.js";

import IconeWave from "../IconeWave";

const ICONES = {
  bowl: Soup, road: Route, fuel: Fuel, bus: Bus, wrench: Wrench, tire: CircleDot, worker: HardHat,
  bed: BedDouble, home: Home, doc: FileText, broom: Brush, dots: MoreHorizontal,
  salaire: Banknote, heures: Clock, repas: UtensilsCrossed, avance: HandCoins, sante: HeartPulse, prestation: Handshake,
};
export const IconeType = ({ nom, className = "w-5 h-5" }) => {
  const I = ICONES[nom] || MoreHorizontal;
  return <I className={className} />;
};

export const STATUT_COURT = { attente: "Attente", valide: "Validée", refuse: "Refusée", annule: "Annulée" };
export const COULEURS_STATUT = {
  attente: { badge: "bg-orange-100 text-orange-800", bord: "border-l-orange-500", bandeau: "bg-orange-50 border-orange-300 text-orange-900", point: "bg-orange-500" },
  valide: { badge: "bg-emerald-100 text-emerald-800", bord: "border-l-emerald-500", bandeau: "bg-emerald-50 border-emerald-300 text-emerald-900", point: "bg-emerald-500" },
  refuse: { badge: "bg-red-100 text-red-800", bord: "border-l-red-500", bandeau: "bg-red-50 border-red-300 text-red-900", point: "bg-red-500" },
  annule: { badge: "bg-slate-200 text-slate-700", bord: "border-l-slate-400", bandeau: "bg-slate-100 border-slate-300 text-slate-700", point: "bg-slate-400" },
};

export const PointStatut = ({ statut }) => (
  <span className={`inline-block w-2 h-2 rounded-full ${COULEURS_STATUT[statut]?.point || "bg-slate-400"}`} />
);

export const BadgeStatut = ({ statut }) => (
  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${COULEURS_STATUT[statut]?.badge || ""}`}>
    <PointStatut statut={statut} /> {STATUT_COURT[statut] || statut}
  </span>
);

/** Couleur de l'état d'une demande (cahier SAF, point 1) */
export const couleurEtat = (d) => ETATS[etatDe(d)].couleur;

/** Étiquette de couleur de l'état : libellé complet (avec le niveau attendu) ou court */
export function EtiquetteEtat({ d, complet = true, className = "" }) {
  const k = etatDe(d);
  return (
    <span style={{ backgroundColor: ETATS[k].couleur, color: k === "attente" ? "#3D2E00" : "#FFFFFF" }}
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold leading-snug ${className}`}>
      {complet ? libelleEtat(d) : ETATS[k].court}
    </span>
  );
}

/** v379 (maquettes de David du 11/12/2026) : étiquette d'état à fond teinté avec icône ; `plein` = fond de la couleur de l'état */
const ICONES_ETAT = { attente: Clock, a_payer: CreditCard, paiement_partiel: Coins, paye_attente: Hourglass, justifiee: CheckCircle2, refuse: XCircle, annule: Ban };
export function EtiquetteEtatDouce({ d, complet = true, plein = false, grand = false, className = "" }) {
  const k = etatDe(d);
  const c = ETATS[k].couleur;
  const I = ICONES_ETAT[k] || Clock;
  const style = plein ? { backgroundColor: c, color: k === "attente" ? "#3D2E00" : "#FFFFFF" } : { backgroundColor: `${c}24`, color: k === "attente" ? "#D97706" : c };
  return (
    <span style={style} className={`inline-flex items-center gap-1.5 rounded-full font-black leading-snug max-w-full ${grand ? "px-3 py-1 text-xs" : "px-2 py-0.5 text-[11px]"} ${className}`}>
      <I className={`${grand ? "w-4 h-4" : "w-3.5 h-3.5"} shrink-0`} style={plein && k === "attente" ? { color: "#C00000" } : undefined} />
      <span className="min-w-0 mot-entier">{complet ? libelleEtat(d) : ETATS[k].court}</span>
    </span>
  );
}

/**
 * v379 : étapes de validation en tuiles reliées (maquettes de David du 11/12/2026) ; une sous l'autre sur téléphone,
 * côte à côte à partir de 640 px. etapes = [{ titre, sous, etat: fait | encours | attente | refuse }]
 */
const TONS_ETAPE = {
  fait: { tuile: "bg-emerald-50 border-emerald-300", rond: "bg-emerald-500 text-white", titre: "text-[#0B1E45]", lien: "bg-emerald-400" },
  encours: { tuile: "bg-amber-50 border-amber-300", rond: "bg-amber-100 text-amber-500", titre: "text-[#0B1E45]", lien: "bg-amber-300" },
  attente: { tuile: "bg-slate-50 border-slate-200", rond: "bg-white text-slate-400 border-2 border-slate-300", titre: "text-[#0B1E45]", lien: "bg-slate-300" },
  refuse: { tuile: "bg-red-50 border-red-300", rond: "bg-red-500 text-white", titre: "text-red-700", lien: "bg-slate-300" },
};
export function FriseTuiles({ etapes = [], IconeEnCours = Hourglass, className = "" }) {
  if (!etapes.length) return null;
  return (
    <ol className={`flex flex-col sm:flex-row sm:items-stretch ${className}`}>
      {etapes.map((e, i) => {
        const t = TONS_ETAPE[e.etat] || TONS_ETAPE.attente;
        const I = e.etat === "fait" ? Check : e.etat === "refuse" ? XCircle : e.etat === "encours" ? IconeEnCours : null;
        return (
          <React.Fragment key={i}>
            {i > 0 && <li aria-hidden className={`self-center shrink-0 w-0.5 h-3 sm:w-auto sm:h-0.5 sm:min-w-[12px] sm:flex-[0_0_16px] ${(TONS_ETAPE[etapes[i - 1].etat] || t).lien}`} />}
            <li className={`flex-1 min-w-0 flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 ${t.tuile}`}>
              <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${t.rond}`}>{I ? <I className="w-5 h-5" strokeWidth={e.etat === "fait" ? 3 : 2} /> : <Circle className="w-3 h-3 opacity-0" />}</span>
              <span className="min-w-0">
                <span className={`block text-sm font-black leading-tight mot-entier ${t.titre}`}>{e.titre}</span>
                {e.sous && <span className="block text-xs text-slate-600 leading-snug mot-entier">{e.sous}</span>}
              </span>
            </li>
          </React.Fragment>
        );
      })}
    </ol>
  );
}

/**
 * v381 (maquette de David du 11/12/2026) : suite de validation toujours horizontale et compacte (téléphone compris) :
 * petites tuiles côte à côte reliées par un trait. etapes = [{ titre, sous, etat: fait | encours | attente | refuse }]
 */
const TONS_FRISE = {
  fait: { tuile: "bg-emerald-50 border-emerald-200", rond: "bg-emerald-500 text-white", lien: "bg-emerald-300" },
  encours: { tuile: "bg-amber-100/80 border-amber-200", rond: "bg-white text-amber-500", lien: "bg-amber-300" },
  attente: { tuile: "bg-white border-slate-200", rond: "bg-white text-slate-400 border-2 border-slate-300", lien: "bg-slate-300" },
  refuse: { tuile: "bg-red-50 border-red-200", rond: "bg-red-500 text-white", lien: "bg-slate-300" },
};
export function FriseCompacte({ etapes = [], IconeEnCours = Clock, className = "" }) {
  if (!etapes.length) return null;
  // v382 : chaque étape = rond + niveau court (N1, RAF…) + état, colonnes égales : jamais de nom long dans la frise ;
  // le nom complet de la personne attendue est écrit en entier sous la frise.
  const decoupe = (titre) => { const m = String(titre || "").split(/\s+[–-]\s+/); return m.length > 1 ? { code: m[0], nom: m.slice(1).join(" – ") } : { code: String(titre || ""), nom: "" }; };
  const ETAT_COURT = { fait: "Validé", encours: "En cours", attente: "En attente", refuse: "Refusé" };
  const enCours = etapes.find((e) => e.etat === "encours" || e.etat === "refuse");
  const dc = enCours ? decoupe(enCours.titre) : null;
  return (
    <div className={`rounded-xl border border-slate-100 bg-slate-50/70 px-1 pt-2 pb-1.5 ${className}`}>
      <ol className="flex">
        {etapes.map((e, i) => {
          const t = TONS_FRISE[e.etat] || TONS_FRISE.attente;
          const I = e.etat === "fait" ? Check : e.etat === "refuse" ? XCircle : e.etat === "encours" ? IconeEnCours : null;
          const { code } = decoupe(e.titre);
          return (
            <li key={i} className="flex-1 min-w-0 flex flex-col items-center relative">
              {i > 0 && <span aria-hidden className={`absolute top-[11px] h-0.5 ${(TONS_FRISE[etapes[i - 1].etat] || t).lien}`} style={{ left: "calc(-50% + 16px)", right: "calc(50% + 16px)" }} />}
              <span className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center ${t.rond} ${e.etat === "encours" ? "ring-4 ring-amber-100" : ""}`}>{I ? <I className="w-3.5 h-3.5" strokeWidth={e.etat === "fait" ? 3 : 2.5} /> : null}</span>
              <span className="mt-1 text-[11px] font-black text-[#0B1E45] leading-tight text-center whitespace-nowrap">{code}</span>
              <span className={`text-[10px] leading-tight text-center whitespace-nowrap ${e.etat === "encours" ? "text-amber-700 font-bold" : e.etat === "fait" ? "text-emerald-700" : e.etat === "refuse" ? "text-red-700 font-bold" : "text-slate-500"}`}>{ETAT_COURT[e.etat] || ""}</span>
            </li>
          );
        })}
      </ol>
      {dc?.nom && (
        <p className="mt-1.5 px-1.5 text-[11px] text-slate-600 leading-snug text-center">
          {enCours.etat === "refuse" ? "Refusée par " : "Chez "}<span className="font-black text-[#0B1E45] mot-entier">{dc.nom}</span> ({dc.code})
        </p>
      )}
    </div>
  );
}

/** Bouton « Télécharger en PDF » : fabrique le PDF (export asynchrone) et signale une erreur éventuelle */
export function BoutonPdf({ label = "Télécharger en PDF", onExporter, onToast, disabled = false }) {
  const [enCours, setEnCours] = React.useState(false);
  const lancer = async () => {
    setEnCours(true);
    try { await onExporter(); } catch (e) { console.error("PDF :", e); onToast?.("❌ PDF impossible : " + (e?.message || "erreur"), "err"); }
    finally { setEnCours(false); }
  };
  return (
    <button onClick={lancer} disabled={disabled || enCours}
      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-slate-300 bg-white text-slate-700 font-bold text-sm disabled:opacity-50">
      {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} {enCours ? "Préparation du PDF…" : label}
    </button>
  );
}

/** JJ/MM HH:MM à partir d'un horodatage en millisecondes */
export const formatDateHeure = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Qui valide une étape : la personne désignée, sinon les personnes qui ont l'un des rôles
 *  (à défaut, le nom des rôles). Accepte une étape { roles, nom } ou une liste de rôles. */
export function nomsDesRoles(etapeOuRoles, utilisateurs) {
  if (etapeOuRoles?.nom) return etapeOuRoles.nom;
  const roles = Array.isArray(etapeOuRoles) ? etapeOuRoles : etapeOuRoles?.roles || [];
  const noms = (utilisateurs || []).filter((u) => u.actif !== false && roles.includes(u.roleCaisse)).map((u) => u.nom);
  return noms.length ? noms.join(" / ") : roles.map((r) => ROLE_COURT[r] || r).join(" / ");
}

/** Champ de saisie sans largeur imposée (lignes de montants) */
// v340 : même champ que le formulaire de demande d'achat (bord fin, coins arrondis, légère ombre), dans tous les modules
export const classeSaisie = "px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none";
export const classeChamp = `w-full ${classeSaisie}`;

/**
 * Icône d'un champ devinée d'après son libellé (v342, demande de David du 23/11/2026 : tous les champs iconés comme la
 * demande d'achat). L'ordre compte : la première règle qui correspond l'emporte ; à défaut, un crayon.
 */
const ICONES_CHAMP = [
  [/wave|mobile money/i, IconeWave],
  [/t[ée]l[ée]phone|contact|whatsapp/i, Phone],
  [/e-?mail|courriel/i, Mail],
  [/heure|horaire|durée/i, Clock3],
  [/photo|image|scan/i, Camera],
  [/reçu|preuve|facture|justificati|pdf|document|devis|proforma/i, FileText],
  [/date|jour|mois|période|échéance|début|\bfin\b|expiration|semaine|année/i, Calendar],
  [/montant|prix|coût|total|solde|tarif|\(f\)|\bfcfa\b|frais|budget|seuil|reliquat|acompte|somme/i, Coins],
  [/pourcent|taux|%/i, Percent],
  [/mode|paiement|règlement|moyen/i, CreditCard],
  [/fournisseur|prestataire|magasin|boutique|vendeur/i, Store],
  [/banque|entreprise|société|client|agence/i, Building2],
  [/référence|\bn°|numéro|code|matricule|série|\bbl\b|ticket/i, Hash],
  [/immat|camion|engin|véhicule|matériel|plaque/i, Truck],
  [/compteur|kilom|km\b/i, Gauge],
  [/site|lieu|localisation|adresse|ville|destination|provenance|trajet|livraison/i, MapPin],
  [/quantit|nombre|qté|effectif|unité/i, Package],
  [/famille|catégorie|type|nature|service|poste|fonction|rôle|groupe/i, Layers],
  [/pièce|article|désignation|libellé|produit|qualité|marque|modèle/i, Tag],
  [/nom|personne|chauffeur|bénéficiaire|demandeur|valideur|responsable|agent|salarié|réceptionnaire|maintenancier|superviseur|payé par|qui/i, UserRound],
  [/motif|raison|observation|note|commentaire|description|précision|justification|objet|message|réponse|question|détail|conclusion|décision/i, MessageSquareText],
  [/temps|délai/i, Timer],
  // v348 : champs des Opérations
  [/gravit|criticit|urgence/i, AlertTriangle],
  [/tonnage|poids/i, Scale],
  [/facturation/i, Receipt],
  [/suppléant|titulaire|intervenant/i, UserRound],
];
export function iconeDuChamp(label) {
  if (typeof label !== "string") return PenLine;
  const r = ICONES_CHAMP.find(([x]) => x.test(label));
  return r ? r[1] : PenLine;
}

/** Libellé de champ ; icône devinée d'après le libellé (`Icone` pour la choisir, `Icone={false}` pour l'ôter) */
export function Champ({ label, requis, children, className = "", Icone }) {
  const I = Icone === false ? null : Icone || iconeDuChamp(label);
  return (
    <label className={`block text-xs text-slate-700 space-y-1.5 ${className}`}>
      <span className="flex items-start gap-1.5 font-black text-[#0B1E45] leading-tight">
        {I && <I aria-hidden className="w-3.5 h-3.5 shrink-0" />}
        <span className="min-w-0">{label}{requis && <span className="text-red-600"> *</span>}</span>
      </span>
      {children}
    </label>
  );
}

/**
 * Icône de carte devinée d'après le titre (v307) : toutes les cartes ont ainsi une icône de couleur, comme les écrans
 * refaits en v305 / v306. `sobre` garde l'ancien trait orange (accueil des Opérations, à ne pas modifier).
 */
const ICONES_TITRE = [
  [/alerte|anomal|écart|retard|attention/i, AlertTriangle, "rose"],
  [/signal/i, Megaphone, "ambre"],
  [/photo/i, Camera, "ciel"],
  [/rapport|synth|indicateur|tableau|statisti|récapitul/i, BarChart3, "violet"],
  [/convoi|trajet|transport/i, Route, "bleu"],
  [/production|chiffre|rentabilit/i, LineChart, "vert"],
  [/justificatif|reçu|document|pièce jointe|proforma|facture|\bbl\b|courrier|contrat|pdf|export|étiquette/i, FileText, "indigo"],
  [/panne|maintenance|entretien|ticket|répar|immobilis/i, Wrench, "orange"],
  [/hse|incident|sécurité|accident|(^|\s)formations?\b|maladie/i, ShieldCheck, "sarcelle"],
  [/pneu/i, CircleDot, "ardoise"],
  [/(^|\s)codes?\b|accès|mot de passe|droit|habilit/i, KeyRound, "indigo"],
  [/solde|caisse|paiement|payé|acompte|montant|dépense|tarif|barème|ration|wave|banque|bancaire|budget|coût|prix|mouvement|opération|fonds|reliquat/i, Wallet, "vert"],
  [/compatib|équivalen/i, Link2, "indigo"],
  [/stock|pièce|article|consommable|\blots?\b|catalogue|fourniture|livraison|série/i, Boxes, "ambre"],
  [/chauffeur|personnel|équipe|personne|agent|bénéficiaire|salarié|conducteur|membre|émarg|présen|demandeur/i, Users, "rose"],
  [/planning|calendrier|jour|semaine|mois|trimestre|période|historique|congé|absence|repos|horaire|rappel/i, CalendarDays, "ciel"],
  [/véhicule|camion|engin|parc|matériel|flotte/i, Truck, "bleu"],
  [/site|lieu|localisation|arrivée|départ|transit/i, MapPin, "ciel"],
  [/activité|tâche|action|check/i, ListChecks, "violet"],
  [/signature|valid|visa|approb|confirm/i, BadgeCheck, "vert"],
  [/information|général|détail/i, Info, "bleu"],
  [/paramètre|réglage|config|liste|seuil|circuit|service|type|nature|filtre|mise en service/i, Settings, "ardoise"],
  // v349 : sections des fiches d'activité
  [/compteur|kilom|relevé/i, Gauge, "ciel"],
  [/description|observation|commentaire|\bnotes?\b|motif/i, MessageSquareText, "violet"],
  [/diagnostic/i, Stethoscope, "orange"],
];
export function iconeDuTitre(titre) {
  const [, I, t] = ICONES_TITRE.find(([r]) => r.test(String(titre || ""))) || [null, ClipboardList, "ardoise"];
  return [I, TEINTES_ETAPES[t]];
}

/** Carte de section ; `Icone` + `classe` (facultatifs, v284) : icône de couleur devant le titre (devinée sinon, v307) */
export function Carte({ titre, children, className = "", Icone: IconeDonnee, classe: classeDonnee = "", sobre = false }) {
  const [I0, c0] = IconeDonnee || sobre || typeof titre !== "string" ? [null, ""] : iconeDuTitre(titre);
  const Icone = IconeDonnee || I0;
  const classe = IconeDonnee ? classeDonnee : (classeDonnee || c0);
  return (
    // v340 : carte du formulaire de demande d'achat (grande pastille, titre bleu nuit), dans tous les modules ; `sobre` inchangé
    <section className={sobre ? `bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 ${className}` : `bg-white rounded-3xl border border-slate-100 shadow-[0_4px_18px_rgba(15,40,90,0.08)] p-4 space-y-3 ${className}`}>
      {titre && <h3 className={sobre ? "flex items-center gap-2 text-xs font-black text-ls-blue-700" : "flex items-center gap-2.5 text-[15px] font-black text-[#0B1E45] leading-tight"}>
        {Icone ? <span aria-hidden className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${classe}`}><Icone className="w-5 h-5" /></span>
          : <span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />}{titre}</h3>}
      {children}
    </section>
  );
}

/** Fenêtre d'action (bas d'écran sur téléphone) */
/** Icône d'une fenêtre devinée d'après son titre (v344) : d'abord les actions (valider, refuser…), sinon comme une carte */
const ICONES_FENETRE = [
  [/refus|rejet|pas participé/i, XCircle, "rose"],
  [/renvo|régularis|retourn/i, Undo2, "ambre"],
  [/annul|supprim|retir/i, Ban, "rose"],
  [/valid|accord|visa|approuv|confirm|attest|remise en service|clore|classer/i, BadgeCheck, "vert"],
  [/justifi|reçu|devis|proforma|document|joindre|certificat|arrêt de travail|relevé|import|courrier|contrat/i, FileText, "indigo"],
  [/paie|payer|acompte|décaiss|approvision|rembours|solde/i, Wallet, "vert"],
  [/récep/i, PackageCheck, "vert"],
  [/montage|\bposer?\b|défaillance/i, Wrench, "bleu"],
  [/livraison|transfert/i, Truck, "ciel"],
  [/transmettre|envoyer|envoi\b|partager/i, Send, "ciel"],
  [/information|répon|question/i, MessageSquare, "violet"],
  [/sortir|sortie/i, LogOut, "ambre"],
  [/sanction|avertissement/i, AlertTriangle, "rose"],
  [/pointage|présence|heures?\b|relance|échéance/i, Clock3, "ciel"],
  [/affect/i, Users, "rose"],
  [/destination|départ|arrivée|position/i, MapPin, "ciel"],
  [/changer l.état|état d.un|^fin\b/i, Activity, "violet"],
];
/** Fenêtres de saisie générales, quand rien d'autre ne correspond (avant l'icône par défaut) */
const ICONES_FENETRE_SECOURS = [
  [/modifi|correc|corrig|éditer/i, PenLine, "bleu"],
  [/nouveau|nouvelle|ajout|inscrire|proposer/i, Plus, "orange"],
  [/demande/i, ClipboardList, "bleu"],
];
export function iconeDeFenetre(titre) {
  const t = String(titre || "");
  const r = ICONES_FENETRE.find(([x]) => x.test(t))
    || ICONES_TITRE.find(([x]) => x.test(t))
    || ICONES_FENETRE_SECOURS.find(([x]) => x.test(t));
  return r ? [r[1], TEINTES_ETAPES[r[2]]] : [ClipboardList, TEINTES_ETAPES.ardoise];
}

export function Fenetre({ titre, onClose, children, Icone: IconeDonnee, sous, z = "z-50" }) {
  const [IcDevinee, teinteDevinee] = iconeDeFenetre(titre);
  const Icone = IconeDonnee === false ? null : IconeDonnee || (typeof titre === "string" ? IcDevinee : null);
  // icône donnée par l'écran sur un titre non reconnu : teinte bleue plutôt que grise
  const teinte = IconeDonnee && teinteDevinee === TEINTES_ETAPES.ardoise ? TEINTES_ETAPES.bleu : teinteDevinee;
  useEffect(() => {
    const echap = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onClose]);
  return createPortal(
    <div className={`fixed inset-0 ${z} bg-black/50 flex items-end sm:items-center justify-center`} onClick={onClose}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3 max-h-[90vh] overflow-y-auto shadow-2xl">
        <EnTeteFenetre titre={titre} sous={sous} Icone={Icone} teinte={teinte} onClose={onClose} />
        {children}
      </div>
    </div>,
    document.body
  );
}

/** En-tête des fenêtres d'action (v355) : pastille d'icône teintée, titre bleu nuit, croix. `collant` pour une fenêtre
 *  dont le contenu défile sous l'en-tête. Icône et teinte devinées du titre si non données. */
export function EnTeteFenetre({ titre, sous, Icone: IconeDonnee, teinte: teinteDonnee, onClose, collant = false }) {
  const [IcDevinee, teinteDevinee] = iconeDeFenetre(titre);
  const Icone = IconeDonnee === false ? null : IconeDonnee || (typeof titre === "string" ? IcDevinee : null);
  const teinte = teinteDonnee || teinteDevinee;
  return (
    <div className={`flex items-center justify-between gap-2 pb-3 border-b border-slate-100 ${collant ? "sticky top-0 z-10 bg-white px-4 pt-4 rounded-t-3xl" : ""}`}>
      <div className="flex items-center gap-3 min-w-0">
        {Icone && <span aria-hidden className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${teinte}`}><Icone className="w-5 h-5" /></span>}
        <div className="min-w-0">
          <h3 className="font-black text-[17px] text-[#0B1E45] leading-tight mot-entier">{titre}</h3>
          {sous && <p className="text-xs text-slate-500 leading-snug">{sous}</p>}
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Fermer" className="p-2 rounded-xl hover:bg-slate-100 shrink-0"><X className="w-5 h-5" /></button>
    </div>
  );
}

/** Photo en plein écran */
export function Visionneuse({ url, onClose }) {
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-2" onClick={onClose}>
      <img src={url} alt="" className="max-w-full max-h-full object-contain" />
      <button onClick={onClose} aria-label="Fermer" className="absolute top-3 right-3 p-2 rounded-full bg-white/20 text-white">
        <X className="w-6 h-6" />
      </button>
    </div>,
    document.body
  );
}

/** Fichier CSV au format attendu par Excel : « ; », BOM UTF-8, fins de ligne CRLF */
export function telechargerCsv(nom, lignes) {
  const csv = "﻿" + lignes.map((r) => r.map((v) => {
    const s = String(v ?? "");
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
