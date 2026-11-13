// =============================================================
// Habillage de la fiche ouverte d'une journée de pointage (demande de David du 10/11/2026 : « améliore aussi la
// fiche d'une journée de pointage »). En-tête à la couleur de l'état, situation avec son icône, matin et soir côte
// à côte (heure, véhicule, compteurs, distance), décision du responsable, icônes de couleur. Uniquement l'apparence :
// le contenu vient de ficheJourPointage (fiches.js), le PDF ne change pas.
// =============================================================
import React from "react";
import {
  Truck, HardHat, Clock3, Shuffle, Coffee, Thermometer, Palmtree, Plane, HelpCircle, Sunrise, Sunset, MapPin, Calendar, Gauge, Route,
  UserCheck, BadgeCheck, Undo2, Hourglass, MessageSquare, Navigation, ClipboardList, AlertTriangle, Camera, User,
} from "lucide-react";
import { TEINTES_ETAPES } from "../EtapesSaisie";
import { dateLisible } from "../fiches";
import { situationDe, ETATS_JOUR, ETATS_SOIR, ecartCompteur } from "../../functions/shared/pointage/index.js";

const D = (Icone, teinte) => ({ Icone, classe: TEINTES_ETAPES[teinte] });
const ICONES_SITUATION = {
  en_fonction_camion: Truck, sans_camion: HardHat, demi_journee: Clock3, mixte: Shuffle, repos: Coffee, malade: Thermometer,
  conge: Palmtree, mission: Plane, autre: HelpCircle,
};
const SECTIONS = { "Matin": D(Sunrise, "ambre"), "Soir": D(Sunset, "indigo"), "Photos": D(Camera, "ciel") };
const LIGNES = { "Motif": D(ClipboardList, "violet"), "Lieu": D(Navigation, "sarcelle"), "Commentaire": D(MessageSquare, "ardoise"), "Motif d'écart": D(AlertTriangle, "ambre") };
// Repris dans l'en-tête : pas répétés dans les rubriques
const MASQUES = {
  "Matin": new Set(["Situation", "Site déclaré", "Véhicule", "Compteur de départ", "Déclaré à", "Pointé par", "État", "Décision", "Affectation Opérations"]),
  "Soir": new Set(["État", "Compteur de fin"]),
};
const nombre = (n) => new Intl.NumberFormat("fr-FR").format(Number(n) || 0);
const aValeur = (v) => v != null && v !== "";
const jourLong = (iso) => {
  const ms = Date.parse(`${iso}T12:00:00Z`);
  if (!iso || Number.isNaN(ms)) return iso || "";
  const t = new Date(ms).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function Moment({ Icone, titre, teinte, bord, lignes, vide }) {
  const l = lignes.filter(Boolean);
  return (
    <div className={`rounded-2xl border border-slate-200 border-t-4 ${bord} bg-white p-3 min-w-0`}>
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-slate-600">
        <span aria-hidden className={`w-6 h-6 rounded-md flex items-center justify-center ${TEINTES_ETAPES[teinte]}`}><Icone className="w-3.5 h-3.5" /></span>{titre}
      </div>
      <div className="mt-2 space-y-1.5">
        {l.length ? l.map(([Ic, texte, cl], k) => (
          <div key={k} className={`flex items-start gap-1.5 text-[12px] ${cl || "text-slate-800"}`}><Ic className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-70" /><span className="min-w-0 break-words">{texte}</span></div>
        )) : <div className="text-xs text-slate-400">{vide}</div>}
      </div>
    </div>
  );
}

/** En-tête de la fiche ouverte d'une journée de pointage */
export function EnTetePointage({ j }) {
  const s = situationDe(j.situation);
  const Icone = ICONES_SITUATION[j.situation] || HelpCircle;
  const etat = ETATS_JOUR[j.etat];
  const couleur = etat?.couleur || "#2E78D0";
  const soir = j.soir || {};
  const etatSoir = ETATS_SOIR[soir.etat];
  const det = j.details || {};
  const distance = ecartCompteur(j);
  const ch = soir.changement;
  const affecte = j.affectationOps?.siteAffecte;
  const decl = j.declaration || {};
  return (
    <section className="rounded-3xl overflow-hidden shadow-lg bg-white border border-slate-200">
      <div className="text-white px-4 py-4" style={{ background: `linear-gradient(135deg, #173A6A, #2E78D0)` }}>
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 shadow-inner"><Icone className="w-6 h-6" strokeWidth={2.4} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-black uppercase tracking-wider text-white/80">{s?.libelle || j.situation || "Situation non déclarée"}</div>
            <div className="font-black text-lg leading-tight">{jourLong(j.date)}</div>
            {j.nom && <div className="text-xs text-white/85 flex items-center gap-1"><User className="w-3 h-3" />{j.nom}</div>}
          </div>
        </div>
      </div>
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {etat && <span className="px-2 py-1 rounded-lg text-xs font-black" style={{ background: couleur, color: j.etat === "declaree" ? "#3D2E00" : "#fff" }}>{etat.libelle}</span>}
          {j.site && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-800 text-xs font-bold"><MapPin className="w-3 h-3" />{j.site}</span>}
          {affecte && affecte !== j.site && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-bold"><AlertTriangle className="w-3 h-3" />Affecté(e) à {affecte}</span>}
          {decl.assiste && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-xs font-bold"><UserCheck className="w-3 h-3" />Pointé par {decl.par?.nom}{decl.motifAssistance ? ` (${decl.motifAssistance})` : ""}</span>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Moment Icone={Sunrise} titre="Matin" teinte="ambre" bord="border-t-amber-400" vide="Rien de déclaré."
            lignes={[
              decl.recuLe && [Clock3, `Déclaré le ${dateLisible(decl.recuLe)}`],
              det.vehicule && [Truck, det.vehicule, "text-slate-900 font-bold font-mono"],
              aValeur(det.compteur) && [Gauge, `Compteur de départ : ${nombre(det.compteur)}`],
            ]} />
          <Moment Icone={Sunset} titre="Soir" teinte="indigo" bord="border-t-indigo-400" vide={s && s.soir === false ? "Pas de pointage du soir pour cette situation." : "Fin de journée pas encore pointée."}
            lignes={[
              etatSoir && [etatSoir === ETATS_SOIR.declaree ? BadgeCheck : Hourglass, etatSoir.libelle, soir.etat === "declaree" ? "text-emerald-800 font-bold" : soir.etat === "non_renseignee" ? "text-red-700 font-bold" : "text-amber-800 font-bold"],
              ch && [Truck, `Changement de camion : ${det.vehicule || "?"} laissé à ${nombre(ch.compteurRemise)}, ${ch.vehicule} pris à ${nombre(ch.compteurPrise)}`, "text-ls-blue-800 font-bold"],
              aValeur(soir.compteurFin) && [Gauge, `Compteur de fin${ch ? ` (${ch.vehicule})` : ""} : ${nombre(soir.compteurFin)}`],
            ]} />
        </div>
        {distance != null && (
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 px-3 py-1.5 text-sm font-black"><Route className="w-4 h-4" />Écart de compteur sur la journée : {nombre(distance)}</div>
        )}
        {j.decision && j.etat === "validee" && (
          <div className="flex gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 border-l-4 border-l-emerald-500 px-3 py-2.5 text-sm text-emerald-900">
            <BadgeCheck className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0">Confirmée par <b>{j.decision.par?.nom || "le responsable"}</b>{j.decision.motif ? ` : ${j.decision.motif}` : ""}</span>
          </div>
        )}
        {j.decision && j.etat === "retournee" && (
          <div className="flex gap-2 rounded-2xl bg-red-50 border border-red-200 border-l-4 border-l-red-500 px-3 py-2.5 text-sm text-red-900">
            <Undo2 className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0">Retournée par <b>{j.decision.par?.nom || "le responsable"}</b>{j.decision.motif ? ` : ${j.decision.motif}` : ""}</span>
          </div>
        )}
        {j.decision && !["validee", "retournee"].includes(j.etat) && (
          <div className="flex gap-2 rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-sm text-slate-800">
            <Calendar className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0">Décision : {j.decision.par?.nom || ""}{j.decision.motif ? ` : ${j.decision.motif}` : ""}</span>
          </div>
        )}
      </div>
    </section>
  );
}

/** Habillage passé à FicheActivite pour une journée de pointage */
export function habillagePointage(j) {
  return {
    enTete: <EnTetePointage j={j} />,
    masquer: (section, libelle) => !!MASQUES[section]?.has(libelle),
    section: (titre) => SECTIONS[titre],
    ligne: (libelle) => LIGNES[libelle],
  };
}
