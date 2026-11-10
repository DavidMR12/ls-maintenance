// =============================================================
// Module HSE — formations (RH5, décision de David du 10/11/2026). Enregistrées par le service HSE (ANKRA KOMET YVES
// EMMANUEL, responsable HSE), sans FDFP. Pour chaque formation : thème, date, site, formateur, participants choisis dans
// la liste du personnel avec leur présence, et un résultat facultatif par personne présente (acquis / à revoir).
// Mêmes droits que les stocks HSE : le service HSE, les RH habilitées et le support enregistrent ; RAF, comptabilité et
// Direction consultent. Logique pure, partagée par l'application et les Cloud Functions (functions/hse-formations.js).
//
//   hse_formations/{id} { theme, date, site, formateur, duree, observations,
//                         participants [{ cle, nom, poste, matricule, present, resultat }],
//                         par { uid, nom }, at, annulee { at, par, motif } | null, histo [] }
// Rien ne s'efface : une formation saisie par erreur est annulée avec son motif.
// =============================================================

export const THEMES_PROPOSES = [
  "Accueil sécurité site", "Port des EPI", "Conduite défensive", "Premiers secours", "Lutte contre l'incendie",
  "Travail en hauteur", "Consignation / déconsignation", "Gestes et postures", "Arrimage des charges", "Risques chimiques",
];
export const RESULTATS = { acquis: "Acquis", a_revoir: "À revoir" };
export const MAX_PARTICIPANTS = 200;

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));

/** Saisie nettoyée ; les participants ne gardent que leur clé, leur présence et leur résultat (le reste est relu sur le serveur) */
export function nettoyerFormation(v = {}) {
  const vus = new Set();
  const participants = (Array.isArray(v.participants) ? v.participants : []).map((p) => {
    const cle = texte(p?.cle, 120);
    const present = p?.present !== false;
    return { cle, present, resultat: present && Object.hasOwn(RESULTATS, p?.resultat) ? p.resultat : "" };
  }).filter((p) => p.cle && !vus.has(p.cle) && vus.add(p.cle));
  return {
    theme: texte(v.theme, 120), date: estDate(v.date) ? v.date : "", site: texte(v.site, 80), formateur: texte(v.formateur, 120),
    duree: texte(v.duree, 40), observations: texte(v.observations, 1000), participants,
  };
}

/** Message d'erreur, ou null */
export function controlerFormation(f, { aujourdhui, sites = [] } = {}) {
  if (f.theme.length < 3) return "Indiquer le thème de la formation.";
  if (!f.date) return "Indiquer la date de la formation.";
  if (aujourdhui && f.date > aujourdhui) return "La date ne peut pas être dans le futur : enregistrer la formation une fois faite.";
  if (!f.site) return "Choisir le site de la formation.";
  if (sites.length && !sites.includes(f.site)) return "Site inconnu : le choisir dans la liste.";
  if (f.formateur.length < 3) return "Indiquer le formateur (nom ou organisme).";
  if (!f.participants.length) return "Choisir au moins un participant dans la liste du personnel.";
  if (f.participants.length > MAX_PARTICIPANTS) return `${MAX_PARTICIPANTS} participants au plus par formation.`;
  return null;
}

export const formationsValides = (liste = []) => (liste || []).filter((f) => f && !f.annulee);
export const presents = (f) => (f?.participants || []).filter((p) => p.present);

/** Filtre : site, période (date de la formation), recherche (thème, formateur, participant) */
export function filtrerFormations(liste = [], { site = "", du = "", au = "", q = "" } = {}) {
  const mots = String(q || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter(Boolean);
  const plat = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return (liste || []).filter((f) => (!site || f.site === site) && (!du || f.date >= du) && (!au || f.date <= au)
    && (!mots.length || mots.every((m) => plat(`${f.theme} ${f.formateur} ${f.site} ${(f.participants || []).map((p) => p.nom).join(" ")}`).includes(m))))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.at || 0) - (a.at || 0));
}

/** Chiffres d'une liste de formations (annulées exclues) */
export function syntheseFormations(liste = []) {
  const r = { formations: 0, presents: 0, absents: 0, acquis: 0, aRevoir: 0, personnes: 0 };
  const personnes = new Set();
  for (const f of formationsValides(liste)) {
    r.formations++;
    for (const p of f.participants || []) {
      if (!p.present) { r.absents++; continue; }
      r.presents++; personnes.add(p.cle);
      if (p.resultat === "acquis") r.acquis++;
      if (p.resultat === "a_revoir") r.aRevoir++;
    }
  }
  r.personnes = personnes.size;
  return r;
}

/** Formations d'une personne (de la plus récente à la plus ancienne) : [{ id, theme, date, site, formateur, present, resultat }] */
export function formationsDe(liste = [], cle) {
  return formationsValides(liste).flatMap((f) => (f.participants || []).filter((p) => p.cle === cle)
    .map((p) => ({ id: f.id, theme: f.theme, date: f.date, site: f.site, formateur: f.formateur, present: p.present, resultat: p.resultat })))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

/** Lignes de l'export Excel (CSV) : une ligne par participant */
export function lignesExportFormations(liste = []) {
  const entete = ["Date", "Thème", "Site", "Formateur", "Durée", "Participant", "Matricule", "Poste", "Présence", "Résultat", "Enregistrée par"];
  const lignes = formationsValides(liste).flatMap((f) => (f.participants || []).map((p) => [
    f.date.split("-").reverse().join("/"), f.theme, f.site, f.formateur, f.duree || "", p.nom, p.matricule || "", p.poste || "",
    p.present ? "Présent" : "Absent", RESULTATS[p.resultat] || "", f.par?.nom || "",
  ]));
  return [entete, ...lignes];
}
