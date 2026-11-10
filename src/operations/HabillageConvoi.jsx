// =============================================================
// Habillage de la fiche ouverte d'un convoi ou d'une journée « Camion journalier » (demande de David du 10/11/2026 :
// « améliore aussi la fiche d'un convoi »). En-tête à la couleur du statut, trajet départ → destination, chiffres
// clés, une carte par camion, icônes de couleur. Uniquement l'apparence : le contenu vient de ficheConvoi (fiches.js),
// le PDF ne change pas. Branché sur la fiche des convois seulement (le reste des Opérations garde son design).
// =============================================================
import React from "react";
import {
  Route, Truck, MapPin, Flag, Calendar, Clock, Timer, Gauge, Target, UserCheck, UserPlus, FileText, AlertTriangle, XCircle,
  History, Camera, Navigation, Pencil, Users, Scale,
} from "lucide-react";
import { TEINTES_ETAPES } from "../EtapesSaisie";
import { dateLisible } from "../fiches";
import { STATUTS_CONVOI, conducteurDe, libelleFacturation, formatDuree } from "../../functions/shared/operations/index.js";

const D = (Icone, teinte) => ({ Icone, classe: TEINTES_ETAPES[teinte] });
const SECTIONS = { "Convoi": D(Route, "bleu"), "Historique": D(History, "ardoise"), "Photos": D(Camera, "ciel") };
const LIGNES = { "Lieu réel / itinéraire": D(Navigation, "sarcelle"), "Motif (compteur)": D(Pencil, "ambre") };
// Repris dans l'en-tête : pas répétés dans la rubrique « Convoi » ; « Véhicules » devient une carte par camion
const MASQUES = new Set(["Statut", "Mission", "Site", "Lieu de départ", "Destination", "Départ réel", "Arrivée réelle", "Durée", "Équipes à compléter", "Annulation"]);
const DEGRADES = { prevu: "from-slate-600 to-slate-400", en_route: "from-ls-blue-700 to-ls-blue-500", arrive: "from-emerald-700 to-emerald-500", annule: "from-slate-500 to-slate-400" };
const nombre = (n) => new Intl.NumberFormat("fr-FR").format(Number(n) || 0);
const heure = (ms) => (ms ? dateLisible(ms) : "");

function Chiffre({ Icone, teinte, libelle, valeur }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 min-w-0">
      <div className="flex items-start gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500 leading-tight">
        <span aria-hidden className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${TEINTES_ETAPES[teinte]}`}><Icone className="w-3 h-3" /></span>
        <span className="min-w-0">{libelle}</span>
      </div>
      <div className="mt-1 text-lg font-black text-slate-900 leading-tight tabular-nums break-words">{valeur}</div>
    </div>
  );
}

function CarteCamion({ l }) {
  const cond = conducteurDe(l);
  const fact = libelleFacturation(l);
  const puce = "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold";
  return (
    <div className="rounded-2xl border border-slate-200 border-l-4 border-l-ls-blue-500 bg-white shadow-sm p-3 space-y-2">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${TEINTES_ETAPES.bleu}`}><Truck className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0">
          <div className="font-mono font-black text-slate-900 leading-tight">{l.immat}</div>
          {cond.nom && <div className="text-xs text-slate-600 flex items-center gap-1"><UserCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" /><span className="truncate">{cond.nom}</span></div>}
        </div>
        {l.bl ? <span className={`${puce} bg-emerald-50 text-emerald-800 shrink-0`}><FileText className="w-3 h-3" />{/^BL/i.test(String(l.bl)) ? l.bl : `BL ${l.bl}`}</span>
          : <span className={`${puce} bg-amber-50 text-amber-800 shrink-0`}><FileText className="w-3 h-3" />BL à saisir</span>}
      </div>
      {l.suppleant && (
        <div className="flex gap-1.5 rounded-lg bg-indigo-50 text-indigo-900 px-2 py-1 text-[11px]">
          <UserPlus className="w-3.5 h-3.5 shrink-0 mt-px" /><span className="min-w-0">Suppléant : <b>{l.suppleantNom}</b>{l.chauffeurNom ? ` (à la place de ${l.chauffeurNom})` : ""}{l.motifSuppleant ? ` · ${l.motifSuppleant}` : ""}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {(l.kmDepart != null && l.kmDepart !== "") && <span className={`${puce} bg-amber-50 text-amber-800`}><Gauge className="w-3 h-3" />{nombre(l.kmDepart)}{l.kmArrivee != null && l.kmArrivee !== "" ? ` → ${nombre(l.kmArrivee)}` : ""} km</span>}
        {l.distance != null && l.distance !== "" && <span className={`${puce} bg-sky-50 text-sky-800`}><Route className="w-3 h-3" />{nombre(l.distance)} km parcourus</span>}
        {fact && <span className={`${puce} bg-violet-50 text-violet-800`}><Scale className="w-3 h-3" />{fact}</span>}
      </div>
    </div>
  );
}

/** En-tête de la fiche ouverte d'un convoi */
export function EnTeteConvoi({ c }) {
  const journee = c.mode === "journee";
  const vehicules = c.vehicules || [];
  const distance = vehicules.reduce((t, l) => t + (Number(l.distance) || 0), 0);
  const tonnage = vehicules.reduce((t, l) => t + (["jour", "demi_journee", "heure"].includes(l.facturation) ? 0 : Number(l.tonnage) || 0), 0);
  const blManquants = vehicules.filter((l) => !l.bl).length;
  const chiffres = [
    { Icone: Truck, teinte: "bleu", libelle: vehicules.length > 1 ? "Camions" : "Camion", valeur: vehicules.length },
    c.duree != null && { Icone: Timer, teinte: "vert", libelle: "Durée", valeur: formatDuree(c.duree) },
    distance > 0 && { Icone: Route, teinte: "ciel", libelle: "Distance totale", valeur: `${nombre(distance)} km` },
    tonnage > 0 && { Icone: Scale, teinte: "violet", libelle: "Tonnage", valeur: `${nombre(tonnage)} t` },
  ].filter(Boolean);
  const Point = ({ couleur, libelle, lieu, quand }) => (
    <div className="flex gap-2.5 min-w-0">
      <span aria-hidden className={`mt-1 w-3.5 h-3.5 rounded-full border-[3px] shrink-0 bg-white ${couleur}`} />
      <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{libelle}</div>
        <div className="text-sm font-black text-slate-900 break-words">{lieu || "—"}</div>
        {quand && <div className="text-[11px] text-slate-500 inline-flex items-center gap-1"><Clock className="w-3 h-3" />{quand}</div>}
      </div>
    </div>
  );
  return (
    <>
      <section className="rounded-3xl overflow-hidden shadow-lg bg-white border border-slate-200">
        <div className={`bg-gradient-to-br ${DEGRADES[c.statut] || DEGRADES.prevu} text-white px-4 py-4`}>
          <div className="flex items-center gap-3">
            <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 shadow-inner">{journee ? <Truck className="w-6 h-6" strokeWidth={2.4} /> : <Route className="w-6 h-6" strokeWidth={2.4} />}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-black uppercase tracking-wider text-white/80">{journee ? "Camion journalier" : "Convoi"}</div>
              <div className="font-mono font-black text-lg leading-tight break-all">{c.id}</div>
            </div>
            <span className={`shrink-0 px-2.5 py-1 rounded-full bg-white text-xs font-black shadow-sm ${c.statut === "annule" ? "text-red-700" : "text-slate-900"}`}>{STATUTS_CONVOI[c.statut] || c.statut}</span>
          </div>
        </div>
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {c.contexte && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-800 text-xs font-bold"><MapPin className="w-3 h-3" />{c.contexte}</span>}
            {c.date && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800 text-xs font-bold"><Calendar className="w-3 h-3" />{c.date.split("-").reverse().join("/")}</span>}
            {c.mission && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-xs font-bold"><Target className="w-3 h-3" />{c.mission}</span>}
          </div>
          {(c.depart || c.destination || c.departAt || c.arriveeAt) && (
            <div className="relative rounded-2xl bg-slate-50 border border-slate-100 p-3 space-y-3">
              <span aria-hidden className="absolute left-[18px] top-7 bottom-7 w-0.5 bg-gradient-to-b from-ls-blue-400 to-emerald-400" />
              <Point couleur="border-ls-blue-500" libelle="Départ" lieu={c.depart} quand={heure(c.departAt)} />
              <Point couleur="border-emerald-500" libelle="Destination" lieu={c.destination} quand={c.arriveeAt ? `Arrivé le ${heure(c.arriveeAt)}` : c.statut === "en_route" ? "En route" : ""} />
            </div>
          )}
          {chiffres.length > 0 && <div className={`grid gap-2 ${chiffres.length >= 3 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2"}`}>{chiffres.map((x) => <Chiffre key={x.libelle} {...x} />)}</div>}
          {c.annulation && (
            <div className="flex gap-2 rounded-2xl bg-red-50 border border-red-200 border-l-4 border-l-red-500 px-3 py-2.5 text-sm text-red-900">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0"><b>Annulé</b>{c.annulation.par?.nom ? ` par ${c.annulation.par.nom}` : ""} : {c.annulation.motif}</span>
            </div>
          )}
          {(c.aCompleter || []).length > 0 && (
            <div className="flex gap-2 rounded-2xl bg-amber-50 border border-amber-200 border-l-4 border-l-amber-500 px-3 py-2.5 text-sm text-amber-900">
              <Users className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0"><b>Équipes à compléter :</b> {c.aCompleter.join(", ")}</span>
            </div>
          )}
          {blManquants > 0 && c.statut === "arrive" && (
            <div className="flex gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0" /><span>{blManquants} BL à saisir</span>
            </div>
          )}
        </div>
      </section>
      {vehicules.length > 0 && (
        <section className="space-y-2">
          <h4 className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ls-blue-700">
            <span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${TEINTES_ETAPES.bleu}`}><Truck className="w-4 h-4" /></span>
            Véhicules<span className="ml-auto px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">{vehicules.length}</span>
          </h4>
          {vehicules.map((l, k) => <CarteCamion key={`${l.immat}-${k}`} l={l} />)}
        </section>
      )}
    </>
  );
}

/** Habillage passé à FicheActivite pour un convoi */
export function habillageConvoi(c) {
  return {
    enTete: <EnTeteConvoi c={c} />,
    masquer: (section, libelle) => section === "Convoi" && MASQUES.has(libelle),
    masquerSection: (titre) => titre === "Véhicules",
    section: (titre) => SECTIONS[titre],
    ligne: (libelle) => LIGNES[libelle] || { Icone: Flag, classe: TEINTES_ETAPES.ardoise },
  };
}
