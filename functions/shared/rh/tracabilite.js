// =============================================================
// Module RH V2 — lot RH2 (cahier « Module RH » V2.0, §13 à §15, recette R01–R14) : parcours véhicules des
// conducteurs, pannes et incidents de pneus rattachés aux périodes de conduite, épisodes d'absence, signaux rouges
// trimestriels. Aucune dépendance Firebase ; calcul fait par le serveur (functions/rh-tracabilite.js).
//
// Sources (jamais confondues, jamais réécrites) : OPÉRATIONS / convois = conduite prouvée (« validée ») ; Pointage =
// véhicule déclaré le matin (« à confirmer », réponse de David du 17/10/2026 : le camion peut encore tomber en panne
// pendant le convoi) ; Maintenance = pannes et incidents de pneus ; RH = absences saisies par les RH.
// Réponses de David (17/10/2026) : lien conducteur-panne confirmé par le responsable des opérations (KAMARA) ou un
// superviseur quand aucun convoi ne le prouve ; les jours « malade » comptent dans le seuil d'absences ; alertes
// rouges aux RH, au responsable des opérations et à la Direction.
// =============================================================
import { cleNom } from "./dossiers.js";
import { etatTicket, interventionsMaintenancier } from "../maintenance/cycle.js";
import { congeDansLePointage } from "./index.js";
export { interventionsMaintenancier };

const JOUR_MS = 86400000;
export const jourDe = (ms) => new Date(Number(ms)).toISOString().slice(0, 10); // Abidjan = UTC
export const cleImmat = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const msDe = (x) => (typeof x === "number" ? x : Date.parse(x?.seconds ? new Date(x.seconds * 1000).toISOString() : x));

// ---------------------------------------------------------------- Trimestres calendaires
/** « 2026-T4 » : T1 janvier-mars, T2 avril-juin, T3 juillet-septembre, T4 octobre-décembre */
export const trimestreDe = (iso) => `${iso.slice(0, 4)}-T${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`;
export function bornesTrimestre(t) {
  const [a, q] = [Number(t.slice(0, 4)), Number(t.slice(-1))];
  const du = `${a}-${String((q - 1) * 3 + 1).padStart(2, "0")}-01`;
  const fin = new Date(Date.UTC(a, q * 3, 0)).toISOString().slice(0, 10);
  return { du, au: fin };
}
export const trimestrePrecedent = (t) => { const [a, q] = [Number(t.slice(0, 4)), Number(t.slice(-1))]; return q === 1 ? `${a - 1}-T4` : `${a}-T${q - 1}`; };

// ---------------------------------------------------------------- Rapprochement des personnes
/**
 * Index des salariés : par compte (uid), par nom normalisé. Deux homonymes ne sont JAMAIS rapprochés par le nom seul
 * (`ambigu`) : la ligne reste « à vérifier ».
 */
export function indexSalaries(salaries = []) {
  const parUid = new Map(); const parNom = new Map();
  for (const s of salaries) {
    if (s.uid) parUid.set(s.uid, s.matricule);
    const k = cleNom(s.nom);
    parNom.set(k, [...(parNom.get(k) || []), s.matricule]);
  }
  return { parUid, parNom };
}
export function resoudre(index, { uid, nom }) {
  if (uid && index.parUid.has(uid)) return { matricule: index.parUid.get(uid) };
  const l = index.parNom.get(cleNom(nom)) || [];
  if (l.length === 1) return { matricule: l[0] };
  return l.length > 1 ? { ambigu: true } : null;
}

// ---------------------------------------------------------------- Parcours véhicules (§13)
const conducteur = (l) => (l.suppleant ? { cle: l.suppleant, nom: l.suppleantNom } : { cle: l.chauffeur, nom: l.chauffeurNom });
/**
 * Lignes de conduite : une par véhicule de convoi réellement parti (validée, source convoi) et une par journée de
 * Pointage « en fonction avec camion » (à confirmer, source pointage) sauf si un convoi prouve déjà ce véhicule ce
 * jour-là pour la même personne. Plusieurs trajets le même jour = plusieurs lignes (R01, R02).
 */
export function sessionsConduite({ convois = [], jours = [], index }) {
  const res = []; const ambigus = [];
  for (const c of convois) {
    if (!["en_route", "arrive"].includes(c.statut) || !c.departAt) continue;
    for (const l of c.vehicules || []) {
      const p = conducteur(l);
      const r = resoudre(index, { nom: p.nom });
      const ligne = { date: jourDe(c.departAt), immat: cleImmat(l.immat), immatAffichee: l.immat, debut: c.departAt, fin: c.arriveeAt || null,
        mission: c.mission || "", trajet: c.destination ? `${c.contexte} → ${c.destination}` : c.contexte, site: c.contexte, convoi: c.id,
        source: "convoi", statut: "valide", nom: p.nom, km: l.distance ?? null };
      if (r?.matricule) res.push({ ...ligne, matricule: r.matricule }); else ambigus.push(ligne);
    }
  }
  const prouve = new Set(res.map((s) => `${s.matricule}|${s.date}|${s.immat}`));
  for (const j of jours) {
    if (j.situation !== "en_fonction_camion" || !j.details?.vehicule) continue;
    const r = resoudre(index, { uid: j.uid, nom: j.nom });
    // Changement de camion pendant la journée (13/11/2026) : les deux camions sont rattachés au conducteur
    for (const immat of [j.details.vehicule, j.soir?.changement?.vehicule].filter(Boolean)) {
      const ligne = { date: j.date, immat: cleImmat(immat), immatAffichee: immat, debut: Date.parse(`${j.date}T00:00:00Z`), fin: null,
        mission: "", trajet: "", site: j.details?.site || j.site || "", convoi: null, source: "pointage", statut: "a_confirmer", nom: j.nom };
      if (!r?.matricule) { ambigus.push(ligne); continue; }
      if (prouve.has(`${r.matricule}|${ligne.date}|${ligne.immat}`)) continue;
      res.push({ ...ligne, matricule: r.matricule });
    }
  }
  return { sessions: res.sort((a, b) => a.debut - b.debut), ambigus };
}

const dansService = (date, { du, au, avant }) => !!du && date >= du && (!au || date <= au) && date < avant;
/**
 * R03 : journée « repos », « malade » ou « congé » au Pointage et conduite prouvée par un convoi → anomalie (sources intactes).
 * §13 : conduite prouvée sans aucun pointage ce jour-là → anomalie aussi, jamais une absence. Seulement pour les personnes
 * attendues au pointage, depuis sa mise en service (`du`, `au`) et pour les journées écoulées (`avant`) : sinon tous les
 * anciens convois sortiraient en anomalie.
 */
export function anomaliesPointage(sessions, jours, index, { attendus = [], du = null, au = null, avant = "" } = {}) {
  const conduite = new Set(sessions.filter((s) => s.source === "convoi").map((s) => `${s.matricule}|${s.date}`));
  const res = [];
  for (const j of jours) {
    if (!["repos", "malade", "conge"].includes(j.situation)) continue;
    const r = resoudre(index, { uid: j.uid, nom: j.nom });
    if (r?.matricule && conduite.has(`${r.matricule}|${j.date}`)) res.push({ matricule: r.matricule, date: j.date, situation: j.situation, motif: "Conduite prouvée par un convoi le même jour" });
  }
  const prevus = new Set(attendus.map((m) => resoudre(index, m)?.matricule).filter(Boolean));
  const declares = new Set(jours.filter((j) => j.situation).map((j) => `${resoudre(index, { uid: j.uid, nom: j.nom })?.matricule}|${j.date}`));
  for (const cle of conduite) {
    const [matricule, date] = cle.split("|");
    if (prevus.has(matricule) && !declares.has(cle) && dansService(date, { du, au, avant })) {
      res.push({ matricule, date, situation: "manquant", motif: "Conduite prouvée par un convoi, aucun pointage ce jour-là" });
    }
  }
  return res;
}

/**
 * §15 : journée « non renseignée » au Pointage = « à régulariser », pas une absence (R09 : aucun épisode n'est créé).
 * La ligne disparaît dès que les RH saisissent une absence ou un congé ce jour-là, ou classent la journée (`classes`).
 */
export function aRegulariser({ jours = [], lignes = [], classes = [], index, du = null, au = null, avant = "" }) {
  const couverts = new Set(lignes.map((l) => `${cleNom(l.agent)}|${l.date}`));
  const fermes = new Set(classes);
  return jours.filter((j) => j.etat === "non_renseignee" && dansService(j.date, { du, au, avant }) && !fermes.has(j.id) && !couverts.has(`${cleNom(j.nom)}|${j.date}`))
    .map((j) => ({ id: j.id, date: j.date, nom: j.nom, matricule: resoudre(index, { uid: j.uid, nom: j.nom })?.matricule || null }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.nom.localeCompare(b.nom));
}

/** §09 : personnes en congé validé par les RH ce jour-là (noms normalisés), sans nature ni motif */
export const enCongeLe = (conges = [], date) =>
  new Set(conges.filter((c) => congeDansLePointage(c) && (c.jours || []).includes(date)).map((c) => cleNom(c.agent)));

/** Résumé du parcours sur une période : véhicules distincts (un véhicule compté une fois), jours de conduite attestés */
export function resumeParcours(sessions, { du, au } = {}) {
  const l = sessions.filter((s) => (!du || s.date >= du) && (!au || s.date <= au));
  const valides = l.filter((s) => s.statut === "valide");
  const derniere = [...l].sort((a, b) => b.debut - a.debut)[0];
  return { lignes: l.length, vehiculesDistincts: new Set(l.map((s) => s.immat)).size, joursAttestes: new Set(valides.map((s) => s.date)).size,
    derniereImmat: derniere?.immatAffichee || "" };
}

// ---------------------------------------------------------------- Pannes et incidents de pneus (§14)
export const TYPES_INCIDENT_PNEU = { crevaison: "Crevaison", eclatement: "Éclatement", coupure: "Coupure", arrachement: "Arrachement", usure: "Usure anormale", autre: "Autre" };
/** Événements techniques de la Maintenance : une panne = une saisie « panne » (réouverture = même événement) */
export function incidentsMaintenance(entries = []) {
  const res = [];
  for (const e of entries) {
    // Avenant V94 : une panne = un ticket ; un second signalement rattaché à une panne active n'est pas une autre panne
    if (e.type === "panne" && e.camion && !e.doublon_de) {
      res.push({ id: e.id, type: "panne", at: msDe(e.ts), immat: cleImmat(e.camion), immatAffichee: e.camion, site: e.site || "", description: e.description || "",
        statut: e.statut, duree: e.duration_ms || null, origine: e.origine || "maintenance", ot: e.ot_numero || null, etat: etatTicket(e)?.nom || null });
    }
    if (e.type === "incident_pneu" && e.camion) {
      res.push({ id: e.id, type: "pneu", at: msDe(e.date_incident || e.ts), immat: cleImmat(e.camion), immatAffichee: e.camion, site: e.site || "",
        description: e.description || "", nature: e.incident_type || "autre", position: e.position_pneu || "", serie: e.serie_pneu || "",
        cout: e.cout_incident ?? null, panne: e.panne_liee || null, photo: e.photoURL || null,
        // Formation du 19/10/2026 (point 12) : chauffeur concerné et maintenancier déclarés à la saisie
        chauffeur: e.chauffeur_nom || null, maintenancier: e.intervenant_pneu || (e.maintenancier ? String(e.maintenancier).split(" (")[0] : null) });
    }
  }
  return res.filter((x) => Number.isFinite(x.at));
}
/**
 * Conducteur d'un incident : lien confirmé à la main (responsable des opérations ou superviseur) en priorité ; sinon un
 * convoi parti couvrant le moment de l'incident sur ce véhicule (un seul conducteur) ; sinon le conducteur déclaré au
 * Pointage ce jour-là est proposé « à confirmer » (jamais compté) ; sinon « à attribuer ». Jamais toutes les anciennes
 * pannes du camion à tous ceux qui l'ont conduit (R06, R14).
 */
export function attribuerIncident(incident, sessions, liens = {}) {
  const lien = liens[incident.id];
  if (lien?.statut === "confirme" && lien.matricule) return { statut: "confirme", matricule: lien.matricule, source: "manuel", par: lien.par || null };
  if (lien?.statut === "non_determine") return { statut: "non_determine", source: "manuel", par: lien.par || null };
  // Chauffeur déclaré par la Maintenance (déclaration pneumatique, point 12) : attribué, corrigeable par un lien manuel
  if (incident.chauffeurMatricule) return { statut: "confirme", matricule: incident.chauffeurMatricule, source: "declaration" };
  const couvrants = sessions.filter((s) => s.source === "convoi" && s.immat === incident.immat && s.debut <= incident.at && incident.at <= (s.fin ?? s.debut + JOUR_MS));
  const mats = [...new Set(couvrants.map((s) => s.matricule))];
  if (mats.length === 1) return { statut: "confirme", matricule: mats[0], source: "convoi", convoi: couvrants[0].convoi };
  const jour = jourDe(incident.at);
  const candidats = [...new Set(sessions.filter((s) => s.immat === incident.immat && s.date === jour).map((s) => s.matricule))];
  if (candidats.length) return { statut: "a_confirmer", candidats, source: "pointage" };
  return { statut: "a_attribuer" };
}

// ---------------------------------------------------------------- Épisodes d'absence (§15)
/**
 * Épisode = période d'absence continue (jours consécutifs) d'une personne : absences saisies par les RH (justifiées
 * ou non) et congés maladie ; les congés exceptionnels accordés ne comptent pas. 3 jours consécutifs = 1 épisode (R08).
 */
export function episodesAbsence(lignes = []) {
  const parCle = new Map();
  for (const l of lignes) {
    if (!["non_justifiee", "justifiee", "conge_maladie"].includes(l.type)) continue;
    parCle.set(l.cle, [...(parCle.get(l.cle) || []), l]);
  }
  const res = [];
  for (const [cle, ls] of parCle) {
    const dates = [...new Set(ls.map((l) => l.date))].sort();
    let ep = null;
    for (const d of dates) {
      const prev = ep ? new Date(Date.parse(`${ep.fin}T00:00:00Z`) + JOUR_MS).toISOString().slice(0, 10) : null;
      if (ep && d === prev) { ep.fin = d; ep.jours++; ep.types.add(ls.find((l) => l.date === d).type); continue; }
      if (ep) res.push(ep);
      ep = { cle, agent: ls[0].agent, debut: d, fin: d, jours: 1, types: new Set([ls.find((l) => l.date === d).type]) };
    }
    if (ep) res.push(ep);
  }
  return res.map((e) => {
    const types = [...e.types];
    return { ...e, id: `${e.cle}_${e.debut}`, types, justifie: !types.includes("non_justifiee"), maladie: types.includes("conge_maladie") };
  });
}

// ---------------------------------------------------------------- Signaux rouges trimestriels (§15)
export const INDICATEURS = {
  pannes: { nom: "Pannes pendant la conduite", seuil: 4, texte: (n, t) => `${n} pannes / ${t.slice(-2)}` },
  absences: { nom: "Épisodes d'absence", seuil: 4, texte: (n, t) => `${n} absences / ${t.slice(-2)}` },
  pneus: { nom: "Pneus endommagés", seuil: 1, texte: (n) => `${n} incident${n > 1 ? "s" : ""} pneu` },
};
/**
 * Compteurs d'un salarié pour un trimestre et signaux rouges : plus de 3 pannes distinctes confirmées (à partir de la
 * 4e), plus de 3 épisodes d'absence (début dans le trimestre), au moins un incident de pneu confirmé. « Dossier à
 * examiner », jamais une sanction. Les incidents à confirmer / à attribuer ne comptent pas.
 */
export function compteursTrimestre({ trimestre, pannes = [], pneus = [], episodes = [], sessions = [] }) {
  const { du, au } = bornesTrimestre(trimestre);
  const dans = (d) => d >= du && d <= au;
  const p = pannes.filter((x) => x.attribution.statut === "confirme" && dans(jourDe(x.at)));
  const pn = pneus.filter((x) => x.attribution.statut === "confirme" && dans(jourDe(x.at)));
  const ep = episodes.filter((e) => dans(e.debut));
  const camions = new Set(sessions.filter((s) => dans(s.date)).map((s) => s.immat)).size;
  const compteurs = { camions, pannes: p.length, pneus: pn.length, absences: ep.length, joursAbsence: ep.reduce((s, e) => s + e.jours, 0),
    absencesInjustifiees: ep.filter((e) => !e.justifie).length };
  const signaux = Object.entries(INDICATEURS).filter(([k, x]) => compteurs[k] >= x.seuil)
    .map(([k, x]) => ({ indicateur: k, compteur: compteurs[k], texte: x.texte(compteurs[k], trimestre),
      sources: (k === "pannes" ? p : k === "pneus" ? pn : ep).map((y) => y.id) }));
  return { trimestre, du, au, compteurs, signaux };
}
export const cleSignal = (matricule, trimestre, indicateur) => `${matricule}_${trimestre}_${indicateur}`;

/**
 * Interventions pneumatiques du registre (journal_pneus : changement, pose, réparation, retrait, permutation) : chaque
 * ligne liée au maintenancier (pneumaticien) et attribuée au chauffeur concerné (formation du 19/10/2026, point 12).
 * Pour la fiche RH : listées, jamais comptées comme incident (seul l'« Incident pneu » compte dans les signaux).
 * `resoudreNom(nom)` → matricule ou null. Renvoie [{ matricule, role: "chauffeur" | "maintenancier", ... }].
 */
export function interventionsPneus(lignes = [], resoudreNom = () => null) {
  const res = [];
  for (const l of lignes) {
    if (!l.immat) continue;
    const base = { id: l.id, date: l.date || String(l.ts || "").slice(0, 10), immat: l.immat, site: l.site || "", type: l.type || "", position: l.position || "",
      serie: l.serieRetire || l.seriePose || "", chauffeur: l.chauffeur || "", maintenancier: l.pneumaticien ? String(l.pneumaticien).split(" (")[0] : "" };
    const mc = l.chauffeur ? resoudreNom(l.chauffeur) : null;
    const mm = base.maintenancier ? resoudreNom(base.maintenancier) : null;
    if (mc) res.push({ ...base, matricule: mc, role: "chauffeur" });
    if (mm && mm !== mc) res.push({ ...base, matricule: mm, role: "maintenancier" });
  }
  return res.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
