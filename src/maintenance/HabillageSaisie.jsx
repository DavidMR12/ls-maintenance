// =============================================================
// Habillage de la fiche ouverte d'une saisie de la Maintenance (demande de David du 10/11/2026 : « on ne peut
// améliorer le design d'un OT lorsqu'il est ouvert, c'est trop simple »). En-tête à la couleur du type, chiffres
// clés, description et résolution mises en avant, icône de couleur sur chaque rubrique et chaque information.
// Uniquement l'apparence : le contenu vient de ficheEntree (fiches.js) et le PDF ne change pas.
// Utilisé seulement par la Maintenance (les autres modules gardent la fiche simple).
// =============================================================
import React from "react";
import {
  Activity, Banknote, Calendar, CalendarClock, Camera, CheckCircle2, CircleDot, ClipboardCheck, ClipboardList, Droplet, FileText,
  Flag, Gauge, Hash, Layers, ListChecks, MapPin, Package, Pencil, ShieldAlert, Sparkles, Stethoscope, Store, Timer, Truck,
  User, UserCheck, Users, Wallet, Wrench, AlertTriangle,
} from "lucide-react";
import { TEINTES_ETAPES } from "../EtapesSaisie";
import { dateLisible } from "../fiches";

const D = (Icone, teinte) => ({ Icone, classe: TEINTES_ETAPES[teinte] });

const SECTIONS = {
  "Informations": D(ClipboardList, "bleu"), "Compteurs": D(Gauge, "ambre"), "Description": D(FileText, "violet"), "Appoints": D(Droplet, "ambre"),
  "Pièce et stock": D(Package, "orange"), "Ordre de travail": D(ClipboardCheck, "bleu"), "Dépenses de l'OT": D(Wallet, "violet"),
  "Diagnostic": D(Stethoscope, "indigo"), "Accident / incident": D(ShieldAlert, "rose"), "Incident pneu": D(CircleDot, "rose"),
  "Prestations": D(Sparkles, "sarcelle"), "Lavage / document": D(Droplet, "ciel"), "Signalements": D(Flag, "rose"),
  "Suivi du ticket": D(Activity, "indigo"), "Modifications": D(Pencil, "ardoise"), "Caisse": D(Wallet, "vert"),
  "Autres informations": D(Layers, "ardoise"), "Photos": D(Camera, "ciel"),
};
const LIGNES = {
  "Origine": D(Flag, "ardoise"), "Durée (minutes)": D(Timer, "ciel"), "Pièce": D(Package, "orange"), "Quantité": D(Hash, "orange"),
  "Provenance": D(Store, "orange"), "Localisation de la pièce": D(Store, "vert"), "Prix unitaire": D(Banknote, "violet"), "Montant": D(Banknote, "violet"),
  "Fournisseur": D(Store, "violet"), "Mode de paiement": D(Wallet, "violet"), "Payé par": D(User, "violet"), "Ancienne pièce": D(Package, "ardoise"),
  "Validation de la sortie": D(CheckCircle2, "vert"), "Validation de l'achat": D(CheckCircle2, "vert"), "Demande d'achat": D(Hash, "indigo"),
  "Nature": D(Layers, "violet"), "Priorité": D(Flag, "rose"), "Intervenants": D(Users, "bleu"), "Gravité": D(Flag, "rose"),
  "Immobilisation": D(AlertTriangle, "ambre"), "État résultant": D(Activity, "indigo"), "Déclaration HSE": D(ShieldAlert, "vert"),
  "Témoins": D(Users, "ardoise"), "Mesures prises": D(CheckCircle2, "vert"), "Type": D(CircleDot, "rose"), "Position": D(CircleDot, "ardoise"),
  "N° de série": D(Hash, "ardoise"), "Date": D(Calendar, "ciel"), "Panne liée": D(AlertTriangle, "rose"), "Chauffeur concerné": D(UserCheck, "sarcelle"),
  "Maintenancier intervenant": D(Wrench, "orange"), "Type de dépannage": D(Wrench, "orange"), "Prestations du jour": D(Sparkles, "sarcelle"),
  "Saisie groupée (engins)": D(Truck, "bleu"), "Type de lavage": D(Droplet, "ciel"), "Document": D(FileText, "indigo"), "Expire le": D(CalendarClock, "rose"),
  "Système": D(Stethoscope, "indigo"), "Sous-système": D(Stethoscope, "indigo"), "Composant": D(Package, "orange"), "Symptôme": D(AlertTriangle, "ambre"),
  "Cause": D(Activity, "rose"), "Action": D(Wrench, "vert"), "Déclaré par": D(User, "ardoise"), "Chauffeur nom": D(UserCheck, "sarcelle"),
};
// Informations reprises dans l'en-tête : pas répétées dans les rubriques (Compteurs et Description entièrement)
const MASQUES = new Set(["Type", "N° de ticket", "N° d'OT", "Engin", "Site", "Ouverte le", "Saisie par", "Statut", "État du ticket", "Fermée le", "Fermée par", "Durée",
  "Travaux réalisés / résolution", "Kilométrage", "Heures moteur", "Description"]);

const dureeLisible = (ms) => {
  if (!(ms > 0)) return "";
  const min = Math.round(ms / 60000); const h = Math.floor(min / 60); const j = Math.floor(h / 24);
  return j ? `${j} j ${h % 24} h` : h ? `${h} h ${String(min % 60).padStart(2, "0")}` : `${min} min`;
};
const nom = (n) => String(n || "").split(" (")[0];
const nombre = (n) => new Intl.NumberFormat("fr-FR").format(Number(n) || 0);

function Chiffre({ Icone, teinte, libelle, valeur, accent }) {
  return (
    <div className={`rounded-2xl border px-3 py-2.5 min-w-0 ${accent || "bg-white border-slate-200"}`}>
      <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
        <span aria-hidden className={`w-5 h-5 rounded-md flex items-center justify-center ${TEINTES_ETAPES[teinte]}`}><Icone className="w-3 h-3" /></span>
        <span className="truncate">{libelle}</span>
      </div>
      <div className="mt-1 text-lg font-black text-slate-900 leading-tight tabular-nums break-words">{valeur}</div>
    </div>
  );
}

/** En-tête de la fiche ouverte : type, engin, n°, état, chiffres clés, description et résolution */
export function EnTeteSaisie({ e, typeObj, statut, etat }) {
  const Icone = typeObj?.icon || Wrench;
  const ouverte = !!typeObj?.requiresClosure && !e.closed_at && e.statut !== "termine";
  const duree = e.duration_ms || (e.closed_at ? Date.parse(e.closed_at) - Date.parse(e.ts) : ouverte ? Date.now() - Date.parse(e.ts) : 0);
  const intervenants = (Array.isArray(e.ot_intervenants) ? e.ot_intervenants : []).map(nom).filter(Boolean);
  const chiffres = [
    (ouverte || duree > 0) && { Icone: Timer, teinte: ouverte ? "rose" : "vert", libelle: ouverte ? "Ouverte depuis" : "Durée", valeur: dureeLisible(duree) || "—",
      accent: ouverte ? "bg-red-50 border-red-200" : "bg-emerald-50 border-emerald-200" },
    e.km != null && e.km !== "" && { Icone: Gauge, teinte: "ambre", libelle: "Kilométrage", valeur: `${nombre(e.km)} km` },
    e.heures != null && e.heures !== "" && { Icone: Gauge, teinte: "ambre", libelle: "Heures moteur", valeur: `${nombre(e.heures)} h` },
    e.duree_min && !e.duration_ms && { Icone: Timer, teinte: "ciel", libelle: "Durée estimée", valeur: `${e.duree_min} min` },
    intervenants.length > 0 && { Icone: Users, teinte: "bleu", libelle: intervenants.length > 1 ? "Intervenants" : "Intervenant", valeur: intervenants.length > 1 ? `${intervenants.length}` : intervenants[0] },
  ].filter(Boolean);
  return (
    <section className="rounded-3xl overflow-hidden shadow-lg bg-white border border-slate-200">
      <div className={`bg-gradient-to-br ${typeObj?.bgGradient || "from-ls-blue-700 to-ls-blue-500"} text-white px-4 py-4`}>
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 shadow-inner"><Icone className="w-6 h-6" strokeWidth={2.4} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-black uppercase tracking-wider text-white/80">{typeObj?.label || e.type}</div>
            <div className="font-mono font-black text-xl leading-tight truncate">{e.camion || "Sans engin"}</div>
          </div>
          {statut && (
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-slate-900 text-xs font-black shadow-sm">
              {statut.icon && <statut.icon className="w-3.5 h-3.5" />}{statut.label}
            </span>
          )}
        </div>
        {(e.ticket_numero || e.ot_numero) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {e.ticket_numero && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 font-mono text-xs font-bold"><Hash className="w-3 h-3" />{e.ticket_numero}</span>}
            {e.ot_numero && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 font-mono text-xs font-bold"><ClipboardCheck className="w-3 h-3" />{e.ot_numero}</span>}
          </div>
        )}
      </div>
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {etat?.nom && <span className="px-2 py-1 rounded-lg text-white text-xs font-black" style={{ background: etat.couleur || "#2E78D0" }}>{etat.nom}</span>}
          {e.ot_priorite && <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold ${e.ot_priorite === "Urgente" ? "bg-red-600 text-white" : "bg-indigo-50 text-indigo-800"}`}><Flag className="w-3 h-3" />{e.ot_priorite}</span>}
          {e.site && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-800 text-xs font-bold"><MapPin className="w-3 h-3" />{e.site}{e.lieu ? ` · ${e.lieu}` : ""}</span>}
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800 text-xs font-bold"><Calendar className="w-3 h-3" />{dateLisible(e.ts)}</span>
          {e.maintenancier && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"><User className="w-3 h-3" />{nom(e.maintenancier)}</span>}
          {e.chauffeur_nom && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 text-teal-800 text-xs font-bold"><UserCheck className="w-3 h-3" />Chauffeur : {e.chauffeur_nom}</span>}
        </div>
        {chiffres.length > 0 && (
          <div className={`grid gap-2 ${chiffres.length >= 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
            {chiffres.map((c) => <Chiffre key={c.libelle} {...c} />)}
          </div>
        )}
        {e.description && (
          <div className="rounded-2xl bg-violet-50/60 border border-violet-100 border-l-4 border-l-violet-400 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wide text-violet-700"><FileText className="w-3.5 h-3.5" />{typeObj?.requiresClosure || e.type === "panne" ? "Constat / travaux demandés" : "Description"}</div>
            <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap break-words">{e.description}</p>
          </div>
        )}
        {(e.closed_at || e.resolution_note) && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-100 border-l-4 border-l-emerald-500 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wide text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" />Travaux réalisés</div>
            {e.resolution_note && <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap break-words">{e.resolution_note}</p>}
            {e.closed_at && <p className="mt-1 text-xs text-emerald-800">Fermée le {dateLisible(e.closed_at)}{e.closed_by ? ` par ${nom(e.closed_by)}` : ""}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

/** Habillage à passer à FicheActivite pour une saisie de la Maintenance */
export function habillageSaisie({ e, typeObj, statut, etat }) {
  return {
    enTete: <EnTeteSaisie e={e} typeObj={typeObj} statut={statut} etat={etat} />,
    masquer: (section, libelle) => (section === "Informations" ? MASQUES.has(libelle) : section === "Compteurs" || section === "Description"
      // chauffeur d'une panne (déjà dans l'en-tête) rangé par ficheEntree sous « Incident pneu »
      || (section === "Incident pneu" && libelle === "Chauffeur concerné" && e.type !== "incident_pneu")),
    section: (titre) => SECTIONS[titre] || (String(titre).startsWith("Check-list") ? D(ListChecks, "vert") : String(titre).startsWith("Signature") ? D(Pencil, "ardoise") : null),
    ligne: (libelle) => LIGNES[libelle] || null,
  };
}
