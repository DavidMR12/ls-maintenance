// Module RH (demande du SAF du 14/10/2026) — personnel administratif : pointage des absences, congés
// exceptionnels accordés par la Direction, congés maladie (certificat confidentiel), alerte en cas
// d'absences répétées. Logique pure, partagée par l'application et les Cloud Functions (functions/rh.js).
//
// Précisions de David (14/10/2026) : tous les services travaillent 7 jours sur 7, sauf le service RH qui ne
// travaille pas le week-end ; une demi-journée compte pour 0,5 jour ; Mme KOUMA Oumou a accès au module.

export const TYPES_ABSENCE = {
  non_justifiee: "Absence non justifiée",
  justifiee: "Absence justifiée",
  conge_exceptionnel: "Congé exceptionnel",
  conge_maladie: "Congé maladie",
};
/** Types saisis directement dans le pointage (les congés y arrivent depuis leur formulaire) */
export const TYPES_SAISIS = ["non_justifiee", "justifiee"];
export const DUREES = { journee: { libelle: "Journée", jours: 1 }, demi: { libelle: "Demi-journée", jours: 0.5 } };
export const MOTIFS_CONGE = ["Mariage", "Naissance", "Décès", "Autre"];
export const NATURES_CONGE = { exceptionnel: "Congé exceptionnel", maladie: "Congé maladie" };
export const STATUTS_CONGE = {
  attente: "En attente de l'accord de la Direction",
  accorde: "Accordé",
  refuse: "Refusé",
  justificatif_attente: "Justificatif en attente",
  justifie: "Justifié",
  annule: "Annulé",
};
export const CONFIG_RH_DEFAUT = { seuil: 3, fenetre: 30, habilites: [], habiliteUids: [] };
/** Durée maximale d'un congé saisi (garde-fou contre une erreur de date) */
export const MAX_JOURS_CONGE = 366;

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const cleAgent = (nom) => String(nom || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "X";
const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Configuration : seuil d'alerte (absences non justifiées) sur une fenêtre de N jours, personnes habilitées */
export function fusionnerConfigRH(c) {
  const seuil = Math.round(Number(c?.seuil));
  const fenetre = Math.round(Number(c?.fenetre));
  const habilites = (Array.isArray(c?.habilites) ? c.habilites : [])
    .filter((h) => h && typeof h.uid === "string" && h.uid)
    .map((h) => ({ uid: h.uid.slice(0, 128), nom: texte(h.nom, 80) }))
    .filter((h, i, l) => l.findIndex((x) => x.uid === h.uid) === i)
    .slice(0, 20);
  return {
    seuil: seuil >= 1 && seuil <= 30 ? seuil : CONFIG_RH_DEFAUT.seuil,
    fenetre: fenetre >= 1 && fenetre <= 365 ? fenetre : CONFIG_RH_DEFAUT.fenetre,
    habilites, habiliteUids: habilites.map((h) => h.uid),
  };
}

// --- Droits : RAF et Direction voient tout ; la RAF et les personnes habilitées saisissent ;
//     la Direction accorde les congés exceptionnels ; le certificat médical : RAF et Direction seulement.
const role = (u) => u?.roleCaisse || u?.c || "";
export const estDirection = (u) => role(u) === "DG";
export const estRAF = (u) => role(u) === "RAF";
export const estHabiliteRH = (u, config) => !!u?.uid && (config?.habiliteUids || []).includes(u.uid);
export const accesRH = (u, config) => !!u && (u.support === true || estDirection(u) || estRAF(u) || estHabiliteRH(u, config));
export const peutSaisirRH = (u, config) => !!u && (u.support === true || estRAF(u) || estDirection(u) || estHabiliteRH(u, config));
export const peutAccorderConge = (u) => estDirection(u) && u?.support !== true;
export const peutVoirCertificat = (u) => !!u && (u.support === true || estDirection(u) || estRAF(u));
export const peutParametrerRH = (u) => !!u && (u.support === true || estDirection(u) || estRAF(u));

// --- Agents : personnel administratif (liste du personnel + comptes), sans doublon
export const CATEGORIE_ADMIN = "ADMINISTRATION";
/** Service RH : pas de travail le week-end (poste « RH » ou « ressources humaines » ; pas « RHSE ») */
export const estServiceRH = (agent) => /(^|[^A-Z])RH([^A-Z]|$)|RESSOURCES HUMAINES/i.test(String(agent?.poste || ""));
/** Agents : personnel administratif, ou tout le personnel (`tous`, lot RH2 : absences des conducteurs saisies par les RH) */
export function agentsRH(personnel = [], comptes = [], { tous = false } = {}) {
  const vus = new Map();
  for (const p of [...personnel, ...comptes]) {
    if (!p?.nom || (!tous && String(p.categorie || "").toUpperCase() !== CATEGORIE_ADMIN) || p.actif === false) continue;
    const cle = cleAgent(p.nom);
    const deja = vus.get(cle);
    if (!deja) vus.set(cle, { cle, nom: texte(p.nom, 80).toUpperCase(), poste: texte(p.poste, 80), site: texte(p.site, 40), categorie: texte(p.categorie, 60) });
    else if (!deja.poste && p.poste) deja.poste = texte(p.poste, 80);
  }
  return [...vus.values()].sort((a, b) => a.nom.localeCompare(b.nom));
}

// --- Dates
const jourSemaine = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 dimanche, 6 samedi
export const estWeekEnd = (iso) => [0, 6].includes(jourSemaine(iso));
export const ajouterJours = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** Jours d'un congé : tous les jours du calendrier, sauf samedi et dimanche pour le service RH */
export function joursDuConge(debut, fin, agent) {
  if (!estDate(debut) || !estDate(fin) || fin < debut) return [];
  const jours = [];
  for (let d = debut; d <= fin && jours.length <= MAX_JOURS_CONGE; d = ajouterJours(d, 1)) {
    if (!(estServiceRH(agent) && estWeekEnd(d))) jours.push(d);
  }
  return jours;
}

// --- Lignes du pointage : absences saisies + jours des congés (exceptionnels accordés, maladie non annulés)
export const congeDansLePointage = (c) => (c.nature === "exceptionnel" ? c.statut === "accorde" : c.statut !== "annule");
/** Congé qui réserve ses jours (on ne peut plus y pointer une absence ni un autre congé) */
const congeActif = (c) => !["refuse", "annule"].includes(c.statut);
export function lignesPointage(absences = [], conges = []) {
  const lignes = absences.map((a) => ({ ...a, source: "absence", jours: DUREES[a.duree]?.jours || 1 }));
  for (const c of conges.filter(congeDansLePointage)) {
    for (const date of c.jours || []) {
      lignes.push({
        id: `${c.id}_${date}`, congeId: c.id, source: "conge", date, cle: c.cle, agent: c.agent,
        type: c.nature === "exceptionnel" ? "conge_exceptionnel" : "conge_maladie", duree: "journee", jours: 1,
        observation: c.nature === "exceptionnel" ? (c.motif === "Autre" ? c.motifAutre : c.motif) : STATUTS_CONGE[c.statut] || "",
      });
    }
  }
  return lignes.sort((a, b) => b.date.localeCompare(a.date) || a.agent.localeCompare(b.agent));
}

// --- Contrôles (le serveur refuse ; l'écran affiche les mêmes messages)
/** Absence saisie : champs obligatoires, une seule par agent et par date, pas un jour de congé, pas le week-end au service RH */
export function controlerAbsence(a, { agents, absences = [], conges = [], aujourdhui }) {
  const agent = agents.find((x) => x.cle === a.cle);
  if (!estDate(a.date)) return "Date obligatoire.";
  if (aujourdhui && a.date > aujourdhui) return "Une absence ne se pointe pas à l'avance.";
  if (!agent) return "Choisir l'agent dans la liste.";
  if (!TYPES_SAISIS.includes(a.type)) return "Choisir le type d'absence (les congés se saisissent dans l'onglet Congés).";
  if (!DUREES[a.duree]) return "Choisir la durée : journée ou demi-journée.";
  if (estServiceRH(agent) && estWeekEnd(a.date)) return "Le service RH ne travaille pas le week-end.";
  if (absences.some((x) => x.cle === a.cle && x.date === a.date && x.id !== a.id)) return `${agent.nom} est déjà pointé(e) absent(e) le ${formatJour(a.date)}.`;
  const c = conges.find((x) => x.cle === a.cle && congeActif(x) && (x.jours || []).includes(a.date));
  if (c) return `${agent.nom} est en ${NATURES_CONGE[c.nature].toLowerCase()} le ${formatJour(a.date)}.`;
  return null;
}

/** Congé : agent, dates, motif (exceptionnel), sans chevaucher une absence ou un autre congé */
export function controlerConge(c, { agents, absences = [], conges = [] }) {
  const agent = agents.find((x) => x.cle === c.cle);
  if (!NATURES_CONGE[c.nature]) return "Nature du congé inconnue.";
  if (!agent) return "Choisir l'agent dans la liste.";
  if (!estDate(c.debut) || !estDate(c.fin)) return "Dates de début et de fin obligatoires.";
  if (c.fin < c.debut) return "La date de fin est avant la date de début.";
  const jours = joursDuConge(c.debut, c.fin, agent);
  if (!jours.length) return "Aucun jour de travail dans cette période.";
  if (jours.length > MAX_JOURS_CONGE) return `Congé trop long (plus de ${MAX_JOURS_CONGE} jours).`;
  if (c.nature === "exceptionnel") {
    if (!MOTIFS_CONGE.includes(c.motif)) return "Choisir le motif : mariage, naissance, décès ou autre.";
    if (c.motif === "Autre" && texte(c.motifAutre).length < 3) return "Préciser le motif.";
  }
  const absence = absences.find((x) => x.cle === c.cle && jours.includes(x.date));
  if (absence) return `${agent.nom} est déjà pointé(e) absent(e) le ${formatJour(absence.date)} : retirer ce pointage d'abord.`;
  const autre = conges.find((x) => x.id !== c.id && x.cle === c.cle && congeActif(x) && (x.jours || []).some((d) => jours.includes(d)));
  if (autre) return `${agent.nom} a déjà un ${NATURES_CONGE[autre.nature].toLowerCase()} sur cette période.`;
  return null;
}

// --- Alerte : absences non justifiées sur les N derniers jours (fenêtre glissante qui finit à `date`)
export function absencesNonJustifiees(cle, absences, date, fenetre) {
  const debut = ajouterJours(date, -(fenetre - 1));
  return absences.filter((a) => a.cle === cle && a.type === "non_justifiee" && a.date >= debut && a.date <= date)
    .map((a) => a.date).sort();
}
/** Alerte « Absences répétées » d'un agent à une date : { nombre, dates } ou null */
export function alerteAgent(cle, absences, config, date) {
  const dates = absencesNonJustifiees(cle, absences, date, config.fenetre);
  return dates.length >= config.seuil ? { nombre: dates.length, dates } : null;
}
/** L'ajout d'une absence fait-il déclencher l'alerte (fenêtre qui se termine ce jour-là) ? Notification une fois */
export function franchitLeSeuil(a, avant, config) {
  if (a.type !== "non_justifiee") return false;
  return !alerteAgent(a.cle, avant, config, a.date) && !!alerteAgent(a.cle, [...avant, a], config, a.date);
}

// --- Totaux par mois et par année (jours : 1 ou 0,5), par type
export function totauxAgent(lignes) {
  const mois = {}; const annees = {};
  for (const l of lignes) {
    for (const [cle, table] of [[l.date.slice(0, 7), mois], [l.date.slice(0, 4), annees]]) {
      const t = (table[cle] ||= { total: 0 });
      t[l.type] = (t[l.type] || 0) + l.jours;
      t.total += l.jours;
    }
  }
  return { mois, annees };
}

// --- Filtres de la liste : agent, type, jour / période / mois
export function filtrerLignes(lignes, f = {}) {
  return lignes.filter((l) => (!f.cle || l.cle === f.cle) && (!f.type || l.type === f.type)
    && (!f.du || l.date >= f.du) && (!f.au || l.date <= f.au));
}

export const formatJour = (iso) => (estDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
export const formatJours = (n) => `${String(n).replace(".", ",")} jour${n > 1 ? "s" : ""}`;
