// =============================================================
// Module Opérations — accueil « tableau de bord » (maquette transmise par David le 17/10/2026) : 10 chiffres clés,
// 16 tuiles, activité par site (camions par état, personnel, malades, tonnage, CA estimé) et dernières transactions ;
// vues des tuiles qui n'existaient pas encore (suivi des camions, BL, maintenance, HSE, stock, dépenses, carburant).
// Chiffres : functions/shared/operations/accueil.js (sources existantes, rien n'est ressaisi).
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import { correspondRecherche } from "../../functions/shared/caisse/outils.js";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import {
  Truck, CircleCheck, CirclePause, Wrench, Users, Route, Weight, Coins, FileText, AlertTriangle, LayoutDashboard, FilePlus2, ListChecks,
  MapPinned, LineChart, ShieldCheck, ShoppingCart, Fuel, Wallet, Boxes, BarChart3, Settings, ChevronRight, ChevronLeft,
  Siren, ExternalLink, PackageX, CalendarDays,
} from "lucide-react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { Fenetre, classeChamp } from "../caisse/ui";
import { Champ, ChoixBoutons, Tuile, Recherche } from "../hse/habillageHse";
import { EnTetePage } from "../habillage";
import { HORS_SITE, conducteurDe , productionRenseignee, FACTURATIONS } from "../../functions/shared/operations/index.js";
import { syntheseAccueil, bornesAccueil, tarifSite } from "../../functions/shared/operations/accueil.js";
import { ETATS, estIndisponible, cleMateriel } from "../../functions/shared/maintenance/etats.js";
import { etatTicket } from "../../functions/shared/maintenance/cycle.js";
import { STATUTS as STATUTS_PDR } from "../../functions/shared/maintenance/pieces.js";
import { NATURES_ANOMALIE } from "../../functions/shared/maintenance/rapports.js";
import { fmt, lancer, CarteOps as Carte, BoutonValider } from "./ui-ops";
import Tableau, { Pastille } from "../Tableau";
import { PhotoBL } from "./ExploitationOps";
import { libelleFacturation } from "../../functions/shared/operations/index.js";
import FicheActivite from "../FicheActivite";
import { ficheConvoi, ficheEntree, ficheDemandeAchat } from "../fiches";
import { habillageConvoi } from "./HabillageConvoi";

const nf = (n) => new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0));
/** Heure si c'est aujourd'hui, sinon la date (jj/mm) */
const heure = (t) => (!t ? "" : new Date(t).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)
  ? new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" })
  : new Date(t).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Africa/Abidjan" }));
const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || 0 : t?.seconds ? t.seconds * 1000 : 0);
/** Ouvre un autre module de l'application (même lien que les notifications) */
export const ouvrirModule = (module, vue) => window.location.assign(`/?module=${module}${vue ? `&vue=${vue}` : ""}`);

// ---------------------------------------------------------------- Accueil
export function AccueilOps({ ctx, filtre, donnees, onVue, onPanne }) {
  const { actives, convois, personnes, alertes, journal, cfg } = ctx;
  const { du, au } = bornesAccueil(filtre.periode, Date.now(), filtre.date);
  const s = useMemo(() => syntheseAccueil({ contexte: filtre.site, du, au, actives, parc: donnees.parc || [], convois, personnes,
    pointage: donnees.pointage, alertes, anomalies: donnees.anomalies, tarifs: cfg.tarifs, tarifsJour: cfg.tarifsJour }), [filtre.site, du, au, actives, donnees, convois, personnes, alertes, cfg.tarifs, cfg.tarifsJour]);
  const libPeriode = { jour: "Aujourd'hui", semaine: "7 derniers jours", mois: "Ce mois" }[filtre.periode];
  const kpis = [
    [Truck, "bg-blue-600", "bg-blue-50", "text-blue-700", nf(s.camions), "Camions affectés", s.sousTraitants || s.engins ? [s.sousTraitants && `dont ${s.sousTraitants} sous-traitant(s)`, s.engins && `${s.engins} engin(s)`].filter(Boolean).join(" · ") : "En service sur sites", () => onVue("suivi")],
    [CircleCheck, "bg-emerald-600", "bg-emerald-50", "text-emerald-700", nf(s.production), "En production", `${s.pctProduction} %`.replace(".", ","), () => onVue("suivi")],
    [CirclePause, "bg-orange-500", "bg-orange-50", "text-orange-700", nf(s.disponibles), "Disponibles", `${s.pctDisponibles} %`.replace(".", ","), () => onVue("suivi")],
    [Wrench, "bg-red-600", "bg-red-50", "text-red-700", nf(s.immobilises), "Immobilisés", `${s.pctImmobilises} %`.replace(".", ","), () => onVue("maintenance")],
    [Users, "bg-purple-600", "bg-purple-50", "text-purple-700", nf(s.chauffeurs), "Chauffeurs", `${s.chauffeursEnService} en service`, () => onVue("chauffeurs")],
    [Route, "bg-blue-600", "bg-blue-50", "text-blue-700", nf(s.convois), "Convois réalisés", libPeriode, () => onVue("convois")],
    [Weight, "bg-emerald-700", "bg-emerald-50", "text-emerald-800", `${nf(s.tonnage)} t`, "Tonnage transporté", s.location ? `+ ${String(s.location).replace(".", ",")} j de location` : libPeriode, () => onVue("production")],
    [Coins, "bg-amber-500", "bg-amber-50", "text-amber-800", s.caIncomplet && !s.ca ? "—" : nf(s.ca), "CA estimé", s.caIncomplet ? "FCFA · tarifs à compléter" : "FCFA", () => onVue("production")],
    [FileText, "bg-fuchsia-600", "bg-fuchsia-50", "text-fuchsia-700", nf(s.blManquants), "BL manquants", "À régulariser", () => onVue("bl")],
    [AlertTriangle, "bg-red-600", "bg-red-50", "text-red-700", nf(s.anomalies), "Anomalies à traiter", "Voir les alertes", () => onVue("alertes")],
  ];
  const tuiles = [
    ["01", "Tableau de bord", "Vue globale & par site", LayoutDashboard, "from-[#1E3A6E] to-[#14294F]", () => onVue("tableau")],
    ["02", "Créer un convoi", "Affecter camions & chauffeurs", FilePlus2, "from-emerald-600 to-emerald-700", () => onVue("convois")],
    ["03", "Camion journalier", "Production à la journée (hors Tongon)", ListChecks, "from-blue-600 to-blue-700", () => onVue("journalier")],
    ["04", "Déclarer une panne", "Signalement rapide", AlertTriangle, "from-red-600 to-red-700", onPanne],
    ["05", "Suivi en temps réel", "Positions & statuts camions", MapPinned, "from-orange-500 to-orange-600", () => onVue("suivi")],
    ["06", "Affectation", "Personnel & camions : arrivées, présences", Users, "from-purple-600 to-purple-700", () => onVue("chauffeurs")],
    ["07", "Production & rentabilité", "Tonnage, CA, objectifs", LineChart, "from-teal-600 to-emerald-700", () => onVue("production")],
    ["08", "BL & documents", "Suivi, manquants, validation", FileText, "from-blue-600 to-indigo-700", () => onVue("bl")],
    ["09", "Entretien & maintenance", "Liaisons pannes / opérations", Wrench, "from-rose-700 to-red-800", () => onVue("maintenance")],
    ["10", "HSE & incidents", "Sécurité, EPI, rapports", ShieldCheck, "from-indigo-600 to-indigo-700", () => onVue("hse")],
    ["11", "Demandes pièces", "Vers maintenance & caisse", ShoppingCart, "from-orange-500 to-amber-600", () => ouvrirModule("maintenance", "pieces")],
    ["12", "Carburant & consommables", "Suivi des approvisionnements", Fuel, "from-violet-600 to-purple-700", () => onVue("carburant")],
    ["13", "Dépenses opérationnelles", "Toutes les transactions", Wallet, "from-slate-700 to-slate-800", () => onVue("depenses")],
    ["14", "Stock & consommables", "Disponibilité par site", Boxes, "from-sky-600 to-blue-700", () => onVue("stock")],
    ["15", "Rapports & historiques", "Export & analyse", BarChart3, "from-green-600 to-emerald-700", () => onVue("rapports")],
    ["16", "Paramètres", "Sites, tarifs, affectations", Settings, "from-slate-500 to-slate-600", () => onVue("reglages")],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {kpis.map(([I, fondIcone, fond, texteC, v, t, sous, clic]) => (
          <button key={t} onClick={clic} className={`flex items-stretch rounded-xl overflow-hidden border border-slate-200 text-left ${fond} hover:shadow`}>
            <span className={`${fondIcone} w-11 shrink-0 flex items-center justify-center text-white`}><I className="w-5 h-5" /></span>
            <span className="px-2.5 py-2 min-w-0">
              <span className={`block text-xl font-black leading-tight ${texteC}`}>{v}</span>
              <span className={`block text-[12px] font-bold leading-tight ${texteC}`}>{t}</span>
              <span className="block text-[11px] text-slate-500 leading-tight truncate">{sous}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {tuiles.map(([n, t, sous, I, fond, clic]) => (
          <button key={n} onClick={clic} className={`relative rounded-2xl bg-gradient-to-br ${fond} text-white p-3 pt-3.5 text-left min-h-[112px] shadow-sm hover:shadow-lg active:scale-[0.98] transition`}>
            <span className="absolute top-2.5 right-3 text-[12px] font-bold opacity-80">{n}</span>
            <I className="w-7 h-7 mb-2" strokeWidth={2.2} />
            <span className="block font-black text-[15px] leading-tight pr-4">{t}</span>
            <span className="block text-[11px] opacity-90 leading-tight mt-1 pr-5">{sous}</span>
            <ChevronRight className="absolute right-2 bottom-3 w-4 h-4 opacity-90" />
          </button>
        ))}
      </div>
      <div className="grid md:grid-cols-[1.1fr_1fr] gap-3">
        <ActiviteSites s={s} libPeriode={libPeriode} onVoir={() => onVue("tableau")} />
        <Transactions ctx={ctx} donnees={donnees} site={filtre.site} />
      </div>
    </div>
  );
}

const COULEURS_SITES = ["bg-blue-600", "bg-ls-blue-800", "bg-emerald-600", "bg-red-500", "bg-orange-500", "bg-purple-600", "bg-teal-600", "bg-amber-500", "bg-pink-600", "bg-sky-600"];
function ActiviteSites({ s, libPeriode, onVoir }) {
  // Habillage du 09/11/2026 (demande de David) : une carte par site, barre d'état des camions ; mêmes chiffres qu'avant
  const tot = s.sites.reduce((t, l) => ({ camions: t.camions + (l.camions || 0), production: t.production + (l.production || 0), disponibles: t.disponibles + (l.disponibles || 0), immobilises: t.immobilises + (l.immobilises || 0), personnel: t.personnel + (l.personnel || 0) }), { camions: 0, production: 0, disponibles: 0, immobilises: 0, personnel: 0 });
  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-ls-blue-50 to-white border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shrink-0 shadow-sm"><MapPinned className="w-[18px] h-[18px]" /></span>
          <div className="min-w-0">
            <h3 className="font-black text-slate-900 leading-tight">Activité par site</h3>
            <p className="text-[11px] text-slate-500">{libPeriode} · {tot.camions} camion(s) · {tot.personnel} personne(s)</p>
          </div>
        </div>
        <button onClick={onVoir} className="shrink-0 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-ls-blue-700 hover:bg-ls-blue-50 flex items-center gap-1">Voir tout <ChevronRight className="w-3.5 h-3.5" /></button>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 px-4 pt-3 text-[11px] font-bold text-slate-600">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />En production {tot.production}</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-orange-400" />Disponibles {tot.disponibles}</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-500" />Immobilisés {tot.immobilises}</span>
      </div>
      <ul className="p-3 space-y-2 max-h-[30rem] overflow-y-auto">
        {s.sites.map((l, i) => {
          const n = Math.max(1, (l.production || 0) + (l.disponibles || 0) + (l.immobilises || 0));
          return (
            <li key={l.site} className="rounded-xl border border-slate-200 p-2.5 hover:border-slate-300 hover:shadow-sm transition">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${l.site === HORS_SITE ? "bg-red-700" : COULEURS_SITES[i % COULEURS_SITES.length]}`} />
                <span className="font-black text-sm text-slate-900 truncate flex-1 min-w-0">{l.site}</span>
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-black tabular-nums"><Truck className="w-3 h-3" />{l.camions}</span>
              </div>
              {l.camions > 0 && (
                <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 mt-2" title={`${l.production} en production, ${l.disponibles} disponibles, ${l.immobilises} immobilisés`}>
                  <span className="bg-emerald-500" style={{ width: `${(l.production / n) * 100}%` }} />
                  <span className="bg-orange-400" style={{ width: `${(l.disponibles / n) * 100}%` }} />
                  <span className="bg-red-500" style={{ width: `${(l.immobilises / n) * 100}%` }} />
                </div>
              )}
              <div className="flex flex-wrap gap-1 mt-2 text-[10.5px] font-bold tabular-nums">
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">{l.production} en prod.</span>
                <span className="px-1.5 py-0.5 rounded-md bg-orange-50 text-orange-700">{l.disponibles} disp.</span>
                <span className={`px-1.5 py-0.5 rounded-md ${l.immobilises ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-400"}`}>{l.immobilises} immobilisé(s)</span>
                <span className="px-1.5 py-0.5 rounded-md bg-slate-50 text-slate-600 inline-flex items-center gap-1"><Users className="w-3 h-3" />{l.personnel}</span>
                <span className={`px-1.5 py-0.5 rounded-md ${l.malades ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-400"}`}>{l.malades} malade(s)</span>
                <span className="px-1.5 py-0.5 rounded-md bg-slate-50 text-slate-600 inline-flex items-center gap-1"><Weight className="w-3 h-3" />{nf(l.tonnage)} t{l.location ? ` · ${String(l.location).replace(".", ",")} j` : ""}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 inline-flex items-center gap-1"><Coins className="w-3 h-3" />{l.caInconnu && !l.ca ? "CA —" : `${nf(l.ca)} F`}</span>
              </div>
            </li>
          );
        })}
        {!s.sites.length && <li className="px-2 py-3 text-sm text-slate-500">Aucune affectation ni activité pour l'instant.</li>}
      </ul>
      <p className="text-[11px] text-slate-500 px-4 pb-3">Immobilisés : état de la Maintenance. Malades : pointage du jour. CA estimé : tonnage × tarif par tonne, ou jours de location × tarif par jour (Paramètres).</p>
    </div>
  );
}

/** Dernières transactions : convois, pannes, demandes d'achat, affectations (sources des modules, rien n'est recopié) */
function lignesTransactions({ convois, journal }, { pannes = [], demandesAchat = [] }, site) {
  const duSite = (c) => !site || c === site;
  const l = [];
  for (const c of convois) {
    if (!duSite(c.contexte) || !["en_route", "arrive"].includes(c.statut)) continue;
    const t = (c.vehicules || []).reduce((x, v) => x + (Number(v.tonnage) || 0), 0);
    l.push({ id: `c-${c.id}`, fiche: () => ficheConvoi(c), habillage: () => habillageConvoi(c), at: c.arriveeAt || c.departAt, I: Route, fond: "bg-emerald-600", titre: `Convoi n°${c.id}`, sous: `Site : ${c.contexte}${t ? ` | ${nf(t)} t` : ""}`,
      badge: c.statut === "arrive" ? ["Validé", "bg-emerald-50 text-emerald-700 border-emerald-200"] : ["En route", "bg-blue-50 text-blue-700 border-blue-200"] });
  }
  for (const p of pannes) {
    if (p.type !== "panne" || !duSite(p.site)) continue;
    const e = etatTicket(p);
    l.push({ id: `p-${p.id}`, fiche: () => ficheEntree(p), at: msDe(p.ts), I: Wrench, fond: "bg-red-600", titre: `Panne – ${p.camion}`, sous: `Site : ${p.site || "?"}${p.ot_numero ? ` | ${p.ot_numero}` : ""}`,
      badge: p.statut === "termine" ? ["Réparée", "bg-emerald-50 text-emerald-700 border-emerald-200"] : [e?.cle === "attente_affectation" ? "À affecter" : "Ouverte", "bg-red-50 text-red-700 border-red-200"] });
  }
  for (const d of demandesAchat) {
    if (!duSite(d.site) || d.statut === "brouillon") continue;
    l.push({ id: `d-${d.id}`, fiche: () => ficheDemandeAchat(d), at: d.majLe || d.soumiseLe, I: ShoppingCart, fond: "bg-orange-500", titre: `Demande pièce – ${d.lignes?.[0]?.designation || d.id}`, sous: `Site : ${d.site}`,
      badge: [STATUTS_PDR[d.statut]?.nom?.split(" —")[0] || d.statut, "bg-amber-50 text-amber-700 border-amber-200"] });
  }
  for (const j of journal) {
    if (!duSite(j.contexte) || !/Affect|Arrivée|Départ|Transfert/i.test(j.action || "")) continue;
    l.push({ id: `j-${j.id}`, at: j.at, I: Users, fond: "bg-purple-600", titre: `${j.action}${j.nom ? ` – ${j.nom}` : ""}`, sous: `Site : ${j.contexte || "?"}`, badge: ["Validé", "bg-emerald-50 text-emerald-700 border-emerald-200"] });
  }
  return l.filter((x) => x.at).sort((a, b) => b.at - a.at);
}
function Transactions({ ctx, donnees, site }) {
  const [tout, setTout] = useState(false);
  const [fiche, setFiche] = useState(null);
  const l = lignesTransactions(ctx, donnees, site);
  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-ls-blue-50 to-white border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white flex items-center justify-center shrink-0 shadow-sm"><ListChecks className="w-[18px] h-[18px]" /></span>
          <div className="min-w-0">
            <h3 className="font-black text-slate-900 leading-tight">Dernières transactions</h3>
            <p className="text-[11px] text-slate-500">Convois, pannes, demandes, affectations</p>
          </div>
        </div>
        <button onClick={() => setTout(!tout)} className="shrink-0 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-ls-blue-700 hover:bg-ls-blue-50">{tout ? "Réduire" : "Voir tout"}</button>
      </div>
      <ul className="p-2 space-y-1">
        {l.slice(0, tout ? 40 : 6).map((x) => (
          <li key={x.id} onClick={x.fiche ? () => setFiche({ f: x.fiche(), h: x.habillage?.() || null }) : undefined}
            className={`flex items-center gap-3 px-2 py-2 rounded-xl ${x.fiche ? "cursor-pointer hover:bg-slate-50" : ""}`}>
            <span className={`${x.fond} w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm`}><x.I className="w-5 h-5" /></span>
            <span className="flex-1 min-w-0">
              <span className="block font-bold text-sm text-slate-900 truncate">{x.titre}</span>
              <span className="block text-xs text-slate-500 truncate">{x.sous}</span>
            </span>
            <span className="shrink-0 flex flex-col items-end gap-1">
              <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${x.badge[1]}`}>{x.badge[0]}</span>
              <span className="text-[11px] text-slate-400 tabular-nums">{heure(x.at)}</span>
            </span>
            {x.fiche && <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />}
          </li>
        ))}
        {!l.length && <li className="text-sm text-slate-500 px-2 py-3">Aucune transaction récente.</li>}
      </ul>
      {fiche && <FicheActivite fiche={fiche.f} habillage={fiche.h} auteur={ctx.u?.nom} onClose={() => setFiche(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Vues des tuiles
const Retour = ({ onRetour, titre, Icone = LayoutDashboard, sousTitre }) => (
  <div className="space-y-2">
    <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Accueil</button>
    <EnTetePage Icone={Icone} titre={titre} sousTitre={sousTitre} />
  </div>
);
/** Bouton de renvoi vers un autre module ou une autre vue */
const BoutonLien = ({ onClick, Icone = ExternalLink, couleur = "from-ls-blue-700 to-ls-blue-500", children }) => (
  <button onClick={onClick} className={`w-full py-3 rounded-2xl bg-gradient-to-br ${couleur} text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md`}><Icone className="w-4 h-4" />{children}</button>
);

/** 05 — Suivi des camions : où est chaque camion (site, en route vers…) et son statut (Maintenance + convois) */
export function SuiviCamions({ ctx, filtre, donnees, onRetour }) {
  const { actives, convois } = ctx;
  const [q, setQ] = useState("");
  const parc = new Map((donnees.parc || []).map((m) => [m.cle, m]));
  const enRoute = new Map(convois.filter((c) => c.statut === "en_route").flatMap((c) => (c.vehicules || []).map((v) => [v.cleVehicule, { c, v }])));
  const aujourdhui = bornesAccueil("jour").au;
  const partisJour = new Set(convois.filter((c) => c.date === aujourdhui && ["en_route", "arrive"].includes(c.statut)).flatMap((c) => (c.vehicules || []).map((v) => v.cleVehicule)));
  const lignes = actives.filter((a) => a.statut !== "clos" && a.type === "vehicule" && (!filtre.site || a.contexte === filtre.site))
    .filter((a) => !q || correspondRecherche({ libelle: `${a.nom} ${a.contexte}` }, q))
    .map((a) => {
      const m = parc.get(cleMateriel(a.nom)); const r = enRoute.get(a.cle);
      const st = m && estIndisponible(m.etat) ? ["Immobilisé", "bg-red-600 text-white", ETATS[m.etat]?.nom || m.etat] : r ? ["En route", "bg-blue-600 text-white", `vers ${r.c.destination || "?"} · ${conducteurDe(r.v).nom || ""}`]
        : partisJour.has(a.cle) ? ["En production", "bg-emerald-600 text-white", "convoi du jour"] : ["Disponible", "bg-orange-500 text-white", m?.etat ? ETATS[m.etat]?.nom || "" : "état Maintenance à confirmer"];
      return { a, st };
    }).sort((x, y) => x.a.contexte.localeCompare(y.a.contexte) || x.a.nom.localeCompare(y.a.nom));
  return (
    <div className="space-y-3">
      <Retour onRetour={onRetour} titre="Suivi en temps réel" Icone={MapPinned} sousTitre="Où est chaque camion et dans quel état" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[["Immobilisé", Wrench, "rose"], ["En route", Route, "bleu"], ["En production", CircleCheck, "vert"], ["Disponible", CirclePause, "orange"]].map(([k, I, t]) => (
          <Tuile key={k} libelle={k} valeur={lignes.filter((l) => l.st[0] === k).length} Icone={I} teinte={t} />
        ))}
      </div>
      <Recherche value={q} onChange={setQ} placeholder="Immatriculation ou site" />
      <p className="text-xs text-slate-500">Position = site d'affectation ou convoi en route (pas de GPS). Statut = état de la Maintenance, puis convois.</p>
      <Tableau lignes={lignes} cle={({ a }) => a.cle} vide="Aucun camion affecté." largeurMin={520}
        colonnes={[
          { titre: "Camion", rendu: ({ a }) => <b className="whitespace-nowrap">{a.nom}</b> },
          { titre: "Site", rendu: ({ a }) => a.contexte },
          { titre: "Statut", rendu: ({ st }) => <Pastille classe={st[1]}>{st[0]}</Pastille> },
          { titre: "Détail", rendu: ({ st }) => <span className="text-xs text-slate-600">{st[2] || "—"}</span> },
        ]} />
    </div>
  );
}

/** 08 — BL : véhicules partis avec ou sans n° de BL ; BL manquant complété après le départ (habilités du site) */
export function BLDocuments({ ctx, filtre, onRetour }) {
  const { convois, ecriture, onToast } = ctx;
  const [vue, setVue] = useVuePersistante("ops-accueil", "manquants");
  const [saisie, setSaisie] = useState(null);
  const [fiche, setFiche] = useState(null);
  const { du, au } = bornesAccueil(filtre.periode === "jour" ? "semaine" : filtre.periode, Date.now(), filtre.date);
  const lignes = convois.filter((c) => ["en_route", "arrive"].includes(c.statut) && c.date >= du && c.date <= au && (!filtre.site || c.contexte === filtre.site))
    .flatMap((c) => (c.vehicules || []).map((v) => ({ c, v }))).filter(({ v }) => (vue === "manquants" ? !String(v.bl || "").trim() : vue === "production" ? !productionRenseignee(v) : true))
    .sort((a, b) => b.c.date.localeCompare(a.c.date));
  return (
    <div className="space-y-3">
      <Retour onRetour={onRetour} titre="BL & documents" Icone={FileText} sousTitre="Bons de livraison et production par camion" />
      <ChoixBoutons options={[["manquants", "BL manquants", AlertTriangle], ["production", "Production à saisir", Weight], ["tous", "Tous les BL", FileText]]} value={vue} onChange={setVue} colonnes={3} />
      <p className="flex items-center gap-1.5 text-xs text-slate-600"><CalendarDays className="w-3.5 h-3.5 text-violet-600" /><b>{lignes.length}</b> véhicule(s) · du {du.split("-").reverse().join("/")} au {au.split("-").reverse().join("/")}</p>
      {fiche && <FicheActivite fiche={ficheConvoi(fiche)} habillage={habillageConvoi(fiche)} auteur={ctx.u?.nom} onClose={() => setFiche(null)} />}
      <Tableau lignes={lignes} cle={({ c, v }) => `${c.id}-${v.cleVehicule}`} vide={vue === "manquants" ? "Aucun BL manquant." : "Aucun véhicule parti sur la période."} largeurMin={640}
        onLigne={({ c }) => setFiche(c)}
        colonnes={[
          { titre: "Date", rendu: ({ c }) => <span className="whitespace-nowrap">{c.date.split("-").reverse().join("/")}</span> },
          { titre: "Camion", rendu: ({ v }) => <b className="whitespace-nowrap">{v.immat}</b> },
          { titre: "Convoi", rendu: ({ c }) => <span className="text-xs whitespace-nowrap">{c.id}</span> },
          { titre: "Trajet", rendu: ({ c }) => <span className="text-xs">{c.contexte} → {c.destination || "?"}</span> },
          { titre: "Production", rendu: ({ c, v }) => (productionRenseignee(v) ? <span className="whitespace-nowrap text-xs">{libelleFacturation(v)}</span>
            : ecriture.includes(c.contexte) ? <button onClick={() => setSaisie({ c, v, bl: v.bl || "", photo: null, prod: { facturation: v.facturation || "tonnage", tonnage: "", duree: "" } })} className="px-2 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold whitespace-nowrap">Saisir la production</button>
              : <Pastille classe="bg-amber-100 text-amber-800">À saisir</Pastille>) },
          { titre: "BL", rendu: ({ c, v }) => (String(v.bl || "").trim() ? (
            <span className="whitespace-nowrap"><b className="text-emerald-700">{v.bl}</b>
              {v.blPhoto?.url ? <a href={v.blPhoto.url} target="_blank" rel="noreferrer" className="ml-1.5 font-bold text-ls-blue-700">📷</a>
                : ecriture.includes(c.contexte) ? <button onClick={() => setSaisie({ c, v, bl: v.bl, photo: null })} className="ml-1.5 text-xs font-bold text-fuchsia-700 underline">+ photo</button> : null}</span>)
            : ecriture.includes(c.contexte) ? <button onClick={() => setSaisie({ c, v, bl: "", photo: null })} className="px-2 py-1 rounded-lg bg-fuchsia-600 text-white text-xs font-bold whitespace-nowrap">Saisir le BL</button>
              : <Pastille classe="bg-fuchsia-100 text-fuchsia-700">Manquant</Pastille>) },
        ]} />
      {saisie && (
        <Fenetre titre={`BL — ${saisie.v.immat}`} onClose={() => setSaisie(null)}>
          <p className="text-xs text-slate-500 mb-2">Convoi {saisie.c.id} du {saisie.c.date}</p>
          {saisie.prod && (
            <div className="grid grid-cols-2 gap-2 mb-3">
              <Champ label="Unité"><Select recherche={false} value={saisie.prod.facturation} onChange={(e) => setSaisie({ ...saisie, prod: { ...saisie.prod, facturation: e.target.value } })} className={classeChamp}>{Object.entries(FACTURATIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
              <Champ label={saisie.prod.facturation === "tonnage" ? "Tonnage (t)" : saisie.prod.facturation === "heure" ? "Heures" : saisie.prod.facturation === "jour" ? "Journées" : "Demi-journées"} requis>
                <input inputMode="decimal" value={saisie.prod.facturation === "tonnage" ? saisie.prod.tonnage : saisie.prod.duree}
                  onChange={(e) => setSaisie({ ...saisie, prod: { ...saisie.prod, [saisie.prod.facturation === "tonnage" ? "tonnage" : "duree"]: e.target.value } })} className={classeChamp} /></Champ>
            </div>
          )}
          <Champ label="N° du bon de livraison" requis={!saisie.prod} Icone={FileText} teinte="indigo" className="mb-3"><input value={saisie.bl} onChange={(e) => setSaisie({ ...saisie, bl: e.target.value })} className={classeChamp} /></Champ>
          <div className="mb-3"><PhotoBL photo={saisie.photo} onPhoto={(p) => setSaisie((x) => ({ ...x, photo: p }))} onToast={onToast} /></div>
          <BoutonValider disabled={saisie.prod ? !(saisie.prod.tonnage || saisie.prod.duree) : saisie.bl.trim().length < 2} onClick={async () => { if (await lancer(onToast, "completerBLConvoi", { id: saisie.c.id, immat: saisie.v.immat, bl: saisie.bl, photo: saisie.photo, ...(saisie.prod ? { production: saisie.prod } : {}) }, "Enregistré")) setSaisie(null); }}
>Enregistrer</BoutonValider>
        </Fenetre>
      )}
    </div>
  );
}

/** 09 — Entretien & maintenance : immobilisés (Maintenance), pannes ouvertes avec leur OT, anomalies signalées */
export function MaintenanceOps({ ctx, filtre, donnees, onRetour, onPanne, onAnomalie }) {
  const site = filtre.site;
  const immobilises = (donnees.parc || []).filter((m) => estIndisponible(m.etat) && (!site || m.site === site));
  const pannes = (donnees.pannes || []).filter((p) => p.type === "panne" && p.statut !== "termine" && !p.doublon_de && (!site || p.site === site)).sort((a, b) => msDe(a.ts) - msDe(b.ts));
  const anomalies = (donnees.anomalies || []).filter((a) => !a.resoluLe && (!site || a.site === site));
  const jours = (t) => Math.floor((Date.now() - msDe(t)) / 86400000);
  const [fiche, setFiche] = useState(null);
  return (
    <div className="space-y-3">
      <Retour onRetour={onRetour} titre="Entretien & maintenance" Icone={Wrench} sousTitre="Matériels immobilisés, pannes ouvertes et anomalies" />
      <div className="grid grid-cols-3 gap-2">
        <Tuile libelle="Immobilisés" valeur={immobilises.length} Icone={Truck} teinte="rose" alerte={immobilises.length > 0} />
        <Tuile libelle="Pannes ouvertes" valeur={pannes.length} Icone={Wrench} teinte="orange" />
        <Tuile libelle="Anomalies" valeur={anomalies.length} Icone={AlertTriangle} teinte="ambre" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onPanne} className="py-3 rounded-2xl bg-gradient-to-br from-red-600 to-red-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md"><Siren className="w-4 h-4" />Déclarer une panne</button>
        <button onClick={onAnomalie} className="py-3 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 shadow-sm"><AlertTriangle className="w-4 h-4 text-amber-600" />Signaler une anomalie</button>
      </div>
      <Carte titre={`Matériels immobilisés (${immobilises.length})`}>
        <Tableau lignes={immobilises} cle={(m) => m.cle} vide="Aucun matériel immobilisé." largeurMin={420}
          colonnes={[
            { titre: "Matériel", rendu: (m) => <b>{m.immat}</b> },
            { titre: "Site", rendu: (m) => m.site || "?" },
            { titre: "État", rendu: (m) => <Pastille classe="bg-red-100 text-red-700">{ETATS[m.etat]?.nom}</Pastille> },
            { titre: "Depuis", classe: "text-right", rendu: (m) => (m.episode?.debut ? `J${jours(m.episode.debut) + 1}` : "—") },
          ]} />
      </Carte>
      <Carte titre={`Pannes ouvertes (${pannes.length})`}>
        {fiche && <FicheActivite fiche={ficheEntree(fiche)} auteur={ctx.u?.nom} onClose={() => setFiche(null)} />}
        <Tableau lignes={pannes} cle={(p) => p.id} vide="Aucune panne ouverte." largeurMin={620} onLigne={setFiche}
          colonnes={[
            { titre: "Camion", rendu: (p) => <b className="whitespace-nowrap">{p.camion}</b> },
            { titre: "Ticket / OT", rendu: (p) => <span className="text-xs whitespace-nowrap">{[p.ticket_numero, p.ot_numero].filter(Boolean).join(" · ") || "—"}</span> },
            { titre: "Site", rendu: (p) => p.site },
            { titre: "Depuis", rendu: (p) => <span className="whitespace-nowrap text-xs">{fmt(msDe(p.ts))}</span> },
            { titre: "Constat", rendu: (p) => <span className="text-xs text-slate-600">{String(p.description || "").slice(0, 80)}</span> },
            { titre: "Ticket", rendu: (p) => { const e = etatTicket(p); return e ? <span className="text-[11px] font-bold px-2 py-0.5 rounded-md text-white whitespace-nowrap" style={{ background: e.couleur }}>{e.nom}</span> : null; } },
          ]} />
      </Carte>
      <Carte titre={`Anomalies signalées à la Maintenance (${anomalies.length})`}>
        <div className="space-y-2">{anomalies.map((a) => (
          <div key={a.id} className={`flex items-start gap-2.5 rounded-xl border border-l-4 p-2.5 ${a.comparaison?.niveau === "rouge" ? "border-red-200 border-l-red-600 bg-red-50/40" : "border-slate-200 border-l-amber-400 bg-white"}`}>
            <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0"><AlertTriangle className="w-4 h-4" /></span>
            <div className="min-w-0 text-sm"><b>{a.immat}</b>{a.comparaison?.niveau === "rouge" ? <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold">divergence</span> : null}
              <div className="text-xs text-slate-500 break-words">{a.site} · {NATURES_ANOMALIE[a.nature] || a.nature || ""} · {a.description}</div></div>
          </div>
        ))}</div>
        {!anomalies.length && <p className="text-sm text-slate-500">Aucune anomalie ouverte.</p>}
      </Carte>
      <BoutonLien onClick={() => ouvrirModule("maintenance", "dispo")} Icone={LayoutDashboard}>Ouvrir la Maintenance (tableau de disponibilité)</BoutonLien>
    </div>
  );
}

/** 10 — HSE & incidents : accidents / incidents de la Maintenance et équipes HSE déclarées */
export function HseOps({ ctx, filtre, donnees, onRetour, onEquipes }) {
  const site = filtre.site;
  const { du } = bornesAccueil("mois");
  const incidents = (donnees.pannes || []).filter((p) => ["accident", "incident_pneu"].includes(p.type) && (!site || p.site === site) && new Date(msDe(p.ts)).toISOString().slice(0, 10) >= du)
    .sort((a, b) => msDe(b.ts) - msDe(a.ts));
  const equipes = (ctx.equipes || []).filter((e) => e.service === "hse" && (!site || e.contexte === site));
  return (
    <div className="space-y-3">
      <Retour onRetour={onRetour} titre="HSE & incidents" Icone={ShieldCheck} sousTitre="Accidents, incidents pneus et équipes HSE" />
      <div className="grid grid-cols-2 gap-2">
        <Tuile libelle="Accidents et incidents" valeur={incidents.length} sous="ce mois" Icone={Siren} teinte="rose" alerte={incidents.some((p) => p.type === "accident")} />
        <Tuile libelle="Équipes HSE" valeur={equipes.length} sous="7 derniers jours" Icone={Users} teinte="sarcelle" />
      </div>
      <Carte titre={`Accidents et incidents du mois (${incidents.length})`}>
        <div className="space-y-2">{incidents.map((p) => (
          <div key={p.id} className={`flex items-start gap-2.5 rounded-xl border border-l-4 p-2.5 bg-white ${p.type === "accident" ? "border-red-200 border-l-red-600" : "border-slate-200 border-l-slate-400"}`}>
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${p.type === "accident" ? "bg-red-100 text-red-700" : "bg-slate-200 text-slate-700"}`}>{p.type === "accident" ? <Siren className="w-4 h-4" /> : <Truck className="w-4 h-4" />}</span>
            <div className="min-w-0 text-sm"><b>{p.type === "accident" ? "Accident" : "Incident pneu"} – {p.camion}</b>
              <div className="text-xs text-slate-500">{p.site} · {fmt(msDe(p.ts))}{p.accident_gravite || p.gravite ? ` · ${p.accident_gravite || p.gravite}` : ""}</div>
              <div className="text-xs text-slate-600 break-words">{p.description}</div></div>
          </div>
        ))}</div>
        {!incidents.length && <p className="text-sm text-slate-500">Aucun accident ni incident ce mois.</p>}
      </Carte>
      <Carte titre={`Équipes HSE des 7 derniers jours (${equipes.length})`}>
        <div className="space-y-1.5">{equipes.slice(0, 20).map((e) => (
          <div key={e.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm">
            <span className="w-8 h-8 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0"><ShieldCheck className="w-4 h-4" /></span>
            <span className="flex-1 min-w-0"><b>{e.contexte}</b><span className="block text-xs text-slate-500">{e.date}</span></span>
            <span className="text-xs font-bold text-emerald-700 whitespace-nowrap">{(e.membres || []).filter((m) => m.presence === "present").length} présent(s)</span>
          </div>
        ))}</div>
        {!equipes.length && <p className="text-sm text-slate-500">Aucune équipe HSE déclarée.</p>}
      </Carte>
      <BoutonLien onClick={onEquipes} Icone={Users} couleur="from-indigo-600 to-indigo-500">Déclarer une équipe HSE</BoutonLien>
    </div>
  );
}

/** 14 — Stock de la Maintenance par site (lecture seule ; les mouvements se font dans la Maintenance) */
export function StockOps({ filtre, onRetour }) {
  const [stock, setStock] = useState(null);
  const [q, setQ] = useState("");
  useEffect(() => onSnapshot(collection(db, "stock"), (s) => setStock(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setStock([])), []);
  const l = (stock || []).filter((a) => (!filtre.site || a.site === filtre.site) && (!q || correspondRecherche({ libelle: `${a.part} ${a.ref || ""}` }, q)))
    .sort((a, b) => (Number(a.quantity) || 0) - (Number(b.quantity) || 0) || String(a.part).localeCompare(String(b.part)));
  const ruptures = l.filter((a) => !(Number(a.quantity) > 0)).length;
  return (
    <div className="space-y-3">
      <Retour onRetour={onRetour} titre="Stock & consommables" Icone={Boxes} sousTitre="Stock de la Maintenance par site (consultation)" />
      <div className="grid grid-cols-2 gap-2">
        <Tuile libelle="Articles" valeur={l.length} Icone={Boxes} teinte="ambre" />
        <Tuile libelle="En rupture" valeur={ruptures} Icone={PackageX} teinte="rose" alerte={ruptures > 0} />
      </div>
      <Recherche value={q} onChange={setQ} placeholder="Pièce ou référence" />
      <Carte titre={`${l.length} article(s)${filtre.site ? ` · ${filtre.site}` : ""}${ruptures ? ` · ${ruptures} en rupture` : ""}`}>
        {stock === null ? <p className="text-sm text-slate-500">Chargement…</p> : (
          <Tableau lignes={l.slice(0, 200)} cle={(a) => a.id} vide="Aucun article." largeurMin={480} hauteurMax="60vh"
            classeLigne={(a) => (Number(a.quantity) > 0 ? "" : "!bg-red-50")}
            colonnes={[
              { titre: "Article", rendu: (a) => <b>{a.part}</b> },
              { titre: "Réf.", rendu: (a) => <span className="text-xs text-slate-500">{a.ref || "—"}</span> },
              { titre: "Site", rendu: (a) => a.site },
              { titre: "Qté", classe: "text-right", rendu: (a) => <b className={Number(a.quantity) > 0 ? "text-slate-800" : "text-red-600"}>{nf(a.quantity)}</b> },
            ]} />
        )}
      </Carte>
      <BoutonLien onClick={() => ouvrirModule("maintenance", "pieces")} Icone={ShoppingCart} couleur="from-ls-orange-600 to-ls-orange-400">Faire une demande d'achat (Maintenance)</BoutonLien>
    </div>
  );
}

/** 12 / 13 — Dépenses (service Opération) et carburant : demandes de la Caisse du mois, pour les comptes qui les voient */
export function DepensesCaisse({ sorte, filtre, onRetour }) {
  const [l, setL] = useState(null);
  const [refuse, setRefuse] = useState(false);
  const mois = new Date().toISOString().slice(0, 7);
  useEffect(() => onSnapshot(query(collection(db, "demandes"), where("mois", "==", mois)), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => { setRefuse(true); setL([]); }), [mois]);
  const liste = (l || []).filter((d) => (sorte === "carburant" ? d.type === "carburant" : d.service === "Opération") && !["refuse", "annule"].includes(d.statut)
    && (!filtre.site || (d.sites || [d.site]).includes(filtre.site))).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const total = liste.reduce((s, d) => s + (Number(d.total) || 0), 0);
  return (
    <div className="space-y-3">
      <Retour onRetour={onRetour} titre={sorte === "carburant" ? "Carburant & consommables" : "Dépenses opérationnelles"} Icone={sorte === "carburant" ? Fuel : Wallet} sousTitre="Demandes de la Caisse du mois" />
      {!refuse && l !== null && (
        <div className="grid grid-cols-2 gap-2">
          <Tuile libelle="Demandes" valeur={liste.length} sous="ce mois" Icone={FileText} teinte="indigo" />
          <Tuile libelle="Montant" valeur={`${nf(total)} F`} Icone={Coins} teinte="vert" />
        </div>
      )}
      {refuse ? (
        <Carte titre="Accès"><p className="text-sm text-slate-600">Les demandes de la Caisse ne sont visibles que par les comptes qui voient toutes les demandes (Direction, RAF, comptabilité, opérations). Ouvrez la Caisse pour vos propres demandes.</p></Carte>
      ) : (
        <Carte titre={`${liste.length} demande(s) du mois · ${nf(total)} FCFA`} Icone={sorte === "carburant" ? Fuel : Wallet} teinte="vert">
          <div className="space-y-1.5">
          {l === null ? <p className="text-sm text-slate-500">Chargement…</p> : liste.map((d) => (
            <div key={d.id} className="flex justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm">
              <span className="min-w-0"><b>{d.num}</b> <span className="text-xs text-slate-500">{d.site} · {d.typeNom || d.type} · {d.demandeur?.nom}</span><span className="block text-xs text-slate-600 truncate">{d.objet}</span></span>
              <span className="text-right"><b className="whitespace-nowrap">{nf(d.total)} F</b><span className="block text-[11px] text-slate-500">{d.paiement ? "Payée" : d.statut === "valide" ? "À payer" : "En validation"}</span></span>
            </div>
          ))}
          {l !== null && !liste.length && <p className="text-sm text-slate-500">Aucune demande ce mois.</p>}
          </div>
        </Carte>
      )}
      <BoutonLien onClick={() => ouvrirModule("caisse")} Icone={Wallet} couleur="from-slate-700 to-slate-500">Ouvrir la Caisse</BoutonLien>
    </div>
  );
}

/** 07 — Production & rentabilité : par site, tonnage, voyages et CA estimé avec les tarifs */
export function ProductionOps({ ctx, filtre, donnees, onRetour, onExports }) {
  const { cfg } = ctx;
  const [periode, setPeriode] = useState(filtre.periode === "jour" ? "mois" : filtre.periode);
  const { du, au } = bornesAccueil(periode);
  const s = syntheseAccueil({ contexte: filtre.site, du, au, actives: ctx.actives, parc: donnees.parc || [], convois: ctx.convois, personnes: ctx.personnes, tarifs: cfg.tarifs, tarifsJour: cfg.tarifsJour });
  return (
    <div className="space-y-3">
      <Retour onRetour={onRetour} titre="Production & rentabilité" Icone={LineChart} sousTitre="Convois, tonnage et chiffre d'affaires estimé" />
      <ChoixBoutons options={[["jour", "Aujourd'hui"], ["semaine", "7 derniers jours"], ["mois", "Ce mois"]]} value={periode} onChange={setPeriode} colonnes={3} />
      <div className="grid grid-cols-3 gap-2">
        <Tuile libelle="Convois" valeur={nf(s.convois)} Icone={Route} teinte="bleu" />
        <Tuile libelle="Tonnage" valeur={`${nf(s.tonnage)} t`} sous={s.location ? `${String(s.location).replace(".", ",")} j location` : undefined} Icone={Weight} teinte="orange" />
        <Tuile libelle="CA estimé" valeur={s.caIncomplet && !s.ca ? "—" : `${nf(s.ca)} F`} Icone={Coins} teinte="vert" />
      </div>
      <Carte titre="Par site">
        {s.sites.filter((l) => l.convois || l.tonnage || l.location).map((l) => (
          <div key={l.site} className="flex justify-between items-center gap-2 py-2 border-b border-slate-100 last:border-0 text-sm">
            <b className="flex items-center gap-1.5"><MapPinned className="w-4 h-4 text-ls-blue-600 shrink-0" />{l.site}</b><span className="text-xs text-slate-600 tabular-nums">{l.convois} convoi(s) · {nf(l.tonnage)} t{l.location ? ` · ${String(l.location).replace(".", ",")} j location` : ""} · {l.caInconnu && !l.ca ? "tarif à définir" : `${nf(l.ca)} F`}</span>
          </div>
        ))}
        {!s.sites.some((l) => l.convois) && <p className="text-sm text-slate-500">Aucun convoi parti sur la période.</p>}
      </Carte>
      <p className="text-xs text-slate-500">Le CA est une estimation : tonnage × tarif par tonne du site, ou jours de location × tarif par jour du site (une demi-journée = ½ jour) ; tarifs dans Paramètres (Direction). Les objectifs restent à fixer.</p>
      <BoutonLien onClick={onExports} Icone={BarChart3}>Indicateurs détaillés et exports</BoutonLien>
    </div>
  );
}
