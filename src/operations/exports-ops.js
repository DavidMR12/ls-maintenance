// Exports du module Opérations (lot O4, §13.2) : une table par sujet (en-têtes + lignes de texte), filtrée sur la période
// [du, au] et le site ; la même table sert au CSV et au PDF. Aucune dépendance Firebase (testé dans exports-ops.test.js).
import {
  HORS_SITE, ETATS_PRE, STATUTS_CONVOI, ETATS_CAMION, SERVICES_EQUIPE, PRESENCES, REGLES, STATUTS_TICKET,
  etatLecture, LIBELLES_LECTURE, formatDuree, FACTURATIONS,
} from "../../functions/shared/operations/index.js";

const JOUR_MS = 86400000;
const debutJour = (d) => Date.parse(`${d}T00:00:00Z`);
const pad = (n) => String(n).padStart(2, "0");
/** Date et heure lisibles (Abidjan = UTC) */
export const dh = (t) => {
  if (!t) return "";
  const d = new Date(typeof t === "string" ? t : Number(t));
  if (Number.isNaN(d.getTime())) return String(t);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
export const jourFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const heures = (ms) => (ms > 0 ? String(Math.round(ms / 360000) / 10).replace(".", ",") : "");
const nom = (p) => p?.nom || "";
const nombre = (n) => (n == null || n === "" ? "" : String(n).replace(".", ","));

export const SUJETS_EXPORT = {
  convois: "Convois (une ligne par véhicule)",
  preenregistrements: "Pré-enregistrements des chauffeurs",
  horsSite: "Missions Hors site",
  etats: "États des camions (créneaux)",
  rapports: "Rapports journaliers et preuves de lecture",
  equipes: "Équipes Maintenance / HSE",
  alertes: "Alertes et pannes",
  tickets: "Tickets Maintenance",
  refus: "Affectations refusées",
};

/**
 * Table d'export : { titre, entete, lignes } pour un sujet de SUJETS_EXPORT, sur la période [du, au] (AAAA-MM-JJ) et un
 * site (contexte vide = tous). `donnees` : listes lues pour la période (convois, preenregistrements, mouvements,
 * affectations, etats, rapports, attestations, equipes, alertes, tickets, tentatives).
 */
export function tableExport(sujet, donnees, { du, au, contexte = "", maintenant = Date.now() }) {
  const D = { convois: [], preenregistrements: [], mouvements: [], affectations: [], etats: [], rapports: [], attestations: [], equipes: [], alertes: [], tickets: [], tentatives: [], ...donnees };
  const debutP = debutJour(du); const finP = debutJour(au) + JOUR_MS;
  const duSite = (c) => !contexte || c === contexte;
  const dansJours = (iso) => !!iso && String(iso).slice(0, 10) >= du && String(iso).slice(0, 10) <= au;
  const dansAt = (t) => t >= debutP && t < finP;
  const parDate = (a, b) => String(a[0]).localeCompare(String(b[0]));
  const titre = SUJETS_EXPORT[sujet] || sujet;
  let entete = []; let lignes = [];
  if (sujet === "convois") {
    entete = ["N° convoi", "Date", "Site", "Statut", "Mission", "Destination", "Départ", "Arrivée", "Durée", "Immatriculation", "Conducteur", "Suppléant (motif)", "Km départ", "Km arrivée", "Distance", "Facturation", "Tonnage", "Durée location", "BL", "Photo du BL"];
    D.convois.filter((c) => dansJours(c.date) && duSite(c.contexte)).sort((a, b) => `${a.date}${a.id}`.localeCompare(`${b.date}${b.id}`)).forEach((c) => {
      const vs = c.vehicules?.length ? c.vehicules : [{}];
      vs.forEach((l) => lignes.push([
        c.id, jourFr(c.date), c.contexte, STATUTS_CONVOI[c.statut] || c.statut, c.mission || "", c.destination || "", dh(c.departAt), dh(c.arriveeAt),
        c.duree != null ? formatDuree(c.duree) : "", l.immat || "", l.chauffeurNom || "", l.suppleant ? `${l.suppleantNom || ""}${l.motifSuppleant ? ` (${l.motifSuppleant})` : ""}` : "",
        nombre(l.kmDepart), nombre(l.kmArrivee), nombre(l.distance), FACTURATIONS[l.facturation || "tonnage"] || "", nombre(l.tonnage),
        l.duree != null ? `${l.duree} ${l.facturation === "demi_journee" ? "demi-j." : "j"}` : "", l.bl || "", l.blPhoto?.url ? "oui" : "",
      ]));
    });
  } else if (sujet === "preenregistrements") {
    entete = ["Départ prévu", "Chauffeur", "Poste", "Origine", "Destination", "Arrivée prévue", "Véhicule", "État", "Départ réel", "Arrivée réelle", "Saisi par"];
    lignes = D.preenregistrements.filter((p) => dansJours(p.departPrevu) && (!contexte || p.destination === contexte || p.origine === contexte))
      .map((p) => [dh(p.departPrevu), p.nom, p.poste || "", p.origine || "", p.destination, dh(p.arriveePrevue), p.vehicule || "", ETATS_PRE[p.etat] || p.etat, dh(p.departAt), dh(p.arriveeAt), nom(p.par)])
      .sort(parDate);
  } else if (sujet === "horsSite") {
    entete = ["Depuis", "Jusqu'à", "Ressource", "Type", "Situation", "Lieu réel", "Mission", "Statut"];
    const toutes = [...D.mouvements, ...D.affectations.filter((a) => a.statut === "actif")];
    lignes = toutes.filter((a) => a.contexte === HORS_SITE && a.depuis < finP && (a.jusqu ?? maintenant) >= debutP)
      .sort((a, b) => a.depuis - b.depuis)
      .map((a) => [dh(a.depuis), a.statut === "actif" ? "en cours" : dh(a.jusqu), a.nom, a.type === "vehicule" ? "Véhicule" : "Personne", a.transit ? "En transit" : "Mission",
        a.lieu || "", a.mission || "", a.statut === "actif" ? "Actif" : `Clos${a.motifCloture ? ` (${a.motifCloture})` : ""}`]);
  } else if (sujet === "etats") {
    entete = ["Début", "Fin", "Camion", "Site", "État", "Durée dans la période (h)", "Motif", "Déclaré par"];
    lignes = D.etats.filter((e) => duSite(e.contexte) && e.debut < finP && (e.fin ?? maintenant) > debutP).sort((a, b) => a.debut - b.debut)
      .map((e) => [dh(e.debut), e.fin ? dh(e.fin) : "en cours", e.immat, e.contexte, ETATS_CAMION[e.etat] || e.etat,
        heures(Math.min(e.fin ?? maintenant, finP, maintenant) - Math.max(e.debut, debutP)), e.motif || "", nom(e.par)]);
  } else if (sujet === "rapports") {
    entete = ["Date", "Site", "Version", "Contenu", "État de lecture", "Soumis par", "Soumis le", "Preuves de lecture (version · lecteur · date)"];
    lignes = D.rapports.filter((r) => dansJours(r.date) && duSite(r.contexte)).sort((a, b) => `${a.date}${a.contexte}`.localeCompare(`${b.date}${b.contexte}`))
      .map((r) => {
        const preuves = D.attestations.filter((a) => a.rapport === r.id).sort((a, b) => a.version - b.version);
        return [jourFr(r.date), r.contexte, String(r.version), r.contenu?.neant ? `Aucune activité (${r.contenu.motifNeant || ""})` : "Activité",
          LIBELLES_LECTURE[etatLecture(r, D.attestations)], nom(r.soumisPar), dh(r.soumisAt),
          preuves.map((a) => `v${a.version} · ${nom(a.par)} · ${dh(a.at)}`).join(" ; ")];
      });
  } else if (sujet === "equipes") {
    entete = ["Date", "Site", "Service", "Rotation", "Chef d'équipe", "Membres (présence, heures)", "Activités"];
    lignes = D.equipes.filter((e) => dansJours(e.date) && duSite(e.contexte)).sort((a, b) => `${a.date}${a.contexte}`.localeCompare(`${b.date}${b.contexte}`))
      .map((e) => [jourFr(e.date), e.contexte, SERVICES_EQUIPE[e.service] || e.service, e.rotation || "", e.chefNom || "",
        (e.membres || []).map((m) => `${m.nom} (${PRESENCES[m.presence] || m.presence}${m.presence === "present" && m.debut ? ` ${m.debut}-${m.fin}` : ""})`).join(" ; "),
        (e.activites || []).join(", ")]);
  } else if (sujet === "alertes") {
    entete = ["Date", "Règle", "Niveau", "Site", "Ressource", "Alerte", "Statut", "Lu par"];
    lignes = D.alertes.filter((a) => dansAt(a.at) && duSite(a.contexte)).sort((a, b) => a.at - b.at)
      .map((a) => [dh(a.at), `${a.regle} ${REGLES[a.regle] || ""}`.trim(), a.niveau, a.contexte || "", a.ressource || "", a.titre || "",
        a.statut === "active" ? "Active" : a.statut === "resolue" ? "Résolue" : a.statut === "archivee" ? "Archivée" : a.statut,
        Object.values(a.lus || {}).map((l) => `${l.nom} ${dh(l.at)}`).join(" ; ")]);
  } else if (sujet === "tickets") {
    entete = ["Ouvert le", "Règle", "Camion", "Site", "Priorité", "Ticket", "Statut", "Clôture (date · par · action)"];
    lignes = D.tickets.filter((t) => dansAt(t.at) && duSite(t.contexte)).sort((a, b) => a.at - b.at)
      .map((t) => [dh(t.at), t.regle, t.ressource || "", t.contexte || "", t.priorite || "", t.titre || "", STATUTS_TICKET[t.statut] || t.statut,
        t.cloture ? `${dh(t.cloture.at)} · ${nom(t.cloture.par)} · ${t.cloture.note || ""}` : ""]);
  } else if (sujet === "refus") {
    entete = ["Date", "Ressource", "Déjà affecté(e) à", "Tentative sur", "Saisi par", "Motif"];
    lignes = D.tentatives.filter((t) => dansAt(t.at) && (!contexte || t.demande === contexte || t.origine === contexte)).sort((a, b) => a.at - b.at)
      .map((t) => [dh(t.at), t.nom, t.origine || "", t.demande || "", nom(t.par), t.motif || ""]);
  }
  return { titre, entete, lignes };
}

/** Sous-titre commun : période, site, nombre de lignes */
export const resumeExport = ({ du, au, contexte }, n) =>
  `Période du ${jourFr(du)} au ${jourFr(au)} · ${contexte || "Tous les sites"} · ${n} ligne${n > 1 ? "s" : ""}`;

/** Lignes du CSV : période, date de génération, nombre de lignes, puis le tableau */
export function lignesCsv(table, filtre, maintenant = Date.now()) {
  return [
    [`LS LOGISTIC & TRANSPORT — Opérations — ${table.titre}`],
    ["Période", `du ${jourFr(filtre.du)} au ${jourFr(filtre.au)}`],
    ["Site", filtre.contexte || "Tous les sites"],
    ["Généré le", dh(maintenant)],
    ["Nombre de lignes", String(table.lignes.length)],
    [],
    table.entete,
    ...table.lignes,
  ];
}
