// =============================================================
// Écrans du dossier RH du 31/10/2026 (tableau de bord du jour, effectif minimum, chauffeurs et camions, par site, planning
// individuel, partage), repris du module livré sans les heures : la paie se base sur le jour de présence.
// `e` = personne { nom, cle, fonction, categorie, site, tel } ; `plan` = Map clé → { "AAAA-MM-JJ": case } (casesParPersonne).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { clePlanning, POSTES_PLANNING } from "./index.js";
import { CODES_GRILLE, MAX_JOURS_AFFILEE, ajouterJours, estTravail, joursDuMois, serieA } from "./grille.js";

export const SANS_SITE = "Sans site fixe";
export const SEUIL_HSE = 7;
const HORS_SITE = "Hors site";
const SITES_NON_OPERATIONNELS = ["Siège LS", HORS_SITE, SANS_SITE];
export const JOURS_COURTS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const CATEGORIES = ["ADMINISTRATION", "DIRECTION DE SITE", "MAINTENANCE", "CONDUITE D'ENGINS", "CONDUITE POIDS LOURDS", "MANUTENTION", "SERVICES GENERAUX"];
/** Catégorie déduite du poste au planning, pour les comptes qui ne lisent pas la liste du personnel */
const CATEGORIE_DU_POSTE = { chauffeur: "CONDUITE POIDS LOURDS", maintenancier: "MAINTENANCE", superviseur: "DIRECTION DE SITE", bacheur: "MANUTENTION", administratif: "ADMINISTRATION" };

export const jourSemaine = (j) => new Date(`${j}T00:00:00Z`).getUTCDay();
export const lundiDe = (j) => ajouterJours(j, -((jourSemaine(j) + 6) % 7));
export const semaine = (lundi) => Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));
export const dateCourte = (j) => (j ? `${j.slice(8)}/${j.slice(5, 7)}` : "");
export const dateLongue = (j) => (j ? `${j.slice(8)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : "");

const ABREGES = { "Siège LS": "SIÈ", Abidjan: "ABJ", Tongon: "TGN", "Tongon Machine": "TGM", Tengréla: "TEN", "Kasséré-Tongon": "KAS", Korhogo: "KHG", "Fonondara/Boundiali": "FON", "PFO Soubré": "SOU", Gabiadji: "GAB", "PFO Grand-Béréby": "GBY", Olodio: "OLO", Nassian: "NAS", [HORS_SITE]: "HS" };
export function abregeSite(s) {
  if (!s) return "";
  return ABREGES[s] || (String(s).toUpperCase().replace(/^PFO\s+/, "").replace(/[^A-ZÀ-Ý0-9 ]/g, " ").trim().split(/\s+/)[0] || "").slice(0, 3);
}

/** Personnes du planning avec leur fonction et leur catégorie (liste du personnel), triées par catégorie puis par nom */
export function personnesDuPlanning(fiches = [], personnel = []) {
  const parCle = new Map(personnel.map((p) => [clePlanning(p.nom), p]));
  return fiches.map((d) => {
    const cle = clePlanning(d.nom);
    const p = parCle.get(cle);
    return { ...d, cle, fonction: p?.poste || POSTES_PLANNING[d.poste] || "", categorie: p?.categorie || CATEGORIE_DU_POSTE[d.poste] || "", tel: p?.tel || "", site: d.site || "" };
  }).sort((a, b) => rangCategorie(a.categorie) - rangCategorie(b.categorie) || a.nom.localeCompare(b.nom, "fr"));
}
const rangCategorie = (c) => { const i = CATEGORIES.indexOf(c); return i < 0 ? 99 : i; };
export const libelleCategorie = (c) => c || "Sans catégorie";

const celluleDe = (plan, e, j) => plan.get(e.cle)?.[j] || null;
export const siteDeCase = (e, c) => c?.s || e?.site || "";

// ---------------------------------------------------------------- Métiers
const texteMetier = (e) => `${e?.fonction || ""}`;
export const estChauffeurPlanning = (e) => !!e && (/CONDUITE POIDS LOURDS/i.test(e.categorie || "") || /chauffeur/i.test(texteMetier(e)));
export const estOperateur = (e) => !!e && (/CONDUITE D.ENGINS/i.test(e.categorie || "") || /op[ée]rateur|machiniste/i.test(texteMetier(e)));
export const estMecanicien = (e) => !!e && /m[ée]canicien/i.test(texteMetier(e)) && !/aide/i.test(texteMetier(e));
export const estHse = (e) => !!e && /HSE/i.test(texteMetier(e));
export const estSuperviseur = (e) => !!e && /superviseur/i.test(texteMetier(e)) && !/HSE|MAINTENANCE/i.test(texteMetier(e));

// ---------------------------------------------------------------- Camions
const cleImmat = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** flotte : [{ immat, type: "camion" | "engin", site? }] */
const indexFlotte = (flotte = []) => new Map(flotte.map((v) => [cleImmat(v.immat), v]));

/** Site habituel d'un camion : celui de la flotte, sinon le site où il a le plus roulé dans le mois */
export function sitesHabituels(plan, personnes, mois, flotte) {
  const parImmat = indexFlotte(flotte); const compte = new Map(); const libelle = new Map();
  for (const e of personnes.filter(estChauffeurPlanning)) {
    for (const j of joursDuMois(mois)) {
      const c = celluleDe(plan, e, j);
      if (!c?.e || !estTravail(c.c)) continue;
      const k = cleImmat(c.e);
      if (!libelle.has(k)) libelle.set(k, c.e);
      const s = siteDeCase(e, c);
      if (c.c === "V" || c.c === "M" || !s) continue;
      const x = compte.get(k) || {};
      x[s] = (x[s] || 0) + 1;
      compte.set(k, x);
    }
  }
  const r = new Map();
  for (const k of new Set([...libelle.keys(), ...parImmat.keys()])) {
    const f = parImmat.get(k);
    const site = f?.site || Object.entries(compte.get(k) || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    r.set(k, { immat: f?.immat || libelle.get(k), site });
  }
  return r;
}

/** Planning du jour site par site, chauffeurs et camions (la partie camions ne concerne que les chauffeurs) */
export function tableauDuJour(plan, personnes, jour, sites, flotte) {
  const habituels = sitesHabituels(plan, personnes, jour.slice(0, 7), flotte);
  const parSite = new Map();
  const kpi = { travail: 0, repos: 0, absents: 0, nonPlanifies: 0, camionsSurSite: 0, camionsHorsSite: 0 };
  // Détail de chaque chiffre (tuiles cliquables, demande de la Direction du 04/11/2026)
  const detail = { travail: [], repos: [], absents: [], nonPlanifies: [], camionsSurSite: [], camionsHorsSite: [] };
  const site = (s) => {
    if (!parSite.has(s)) parSite.set(s, { site: s, J: 0, N: 0, A: 0, R: 0, AB: 0, np: 0, agents: [], chauffeurs: [], affectes: 0 });
    return parSite.get(s);
  };
  const horsSite = []; const vus = new Set();
  for (const e of personnes) {
    site(e.site || SANS_SITE).affectes++;
    const c = celluleDe(plan, e, jour);
    if (!c) { kpi.nonPlanifies++; site(e.site || SANS_SITE).np++; detail.nonPlanifies.push({ e, c: null, site: e.site || SANS_SITE }); continue; }
    const s = siteDeCase(e, c) || SANS_SITE; const r = site(s);
    if (c.c === "J") r.J++; else if (c.c === "N") r.N++; else if (estTravail(c.c)) r.A++; else if (c.c === "AB") r.AB++; else r.R++;
    const groupe = estTravail(c.c) ? "travail" : c.c === "AB" ? "absents" : "repos";
    kpi[groupe]++; detail[groupe].push({ e, c, site: s });
    let camion = null;
    if (estChauffeurPlanning(e) && estTravail(c.c) && c.e) {
      const k = cleImmat(c.e); const h = habituels.get(k) || { immat: c.e, site: "" };
      const hors = c.c === "V" || c.c === "M" || s === HORS_SITE || s === SANS_SITE || (!!h.site && h.site !== s);
      camion = { immat: h.immat, habituel: h.site, site: s, code: c.c, horsSite: hors };
      if (!vus.has(k)) {
        vus.add(k);
        if (hors) { kpi.camionsHorsSite++; horsSite.push({ ...camion, e }); detail.camionsHorsSite.push({ ...camion, e }); } else { kpi.camionsSurSite++; detail.camionsSurSite.push({ ...camion, e }); }
      }
    }
    if (estChauffeurPlanning(e)) r.chauffeurs.push({ e, c, camion }); else r.agents.push({ e, c });
  }
  const ordre = [...sites, SANS_SITE];
  const liste = [...parSite.values()].sort((a, b) => (ordre.indexOf(a.site) + 1 || 99) - (ordre.indexOf(b.site) + 1 || 99));
  return { kpi, detail, sites: liste, horsSite };
}

/** Effectif minimum de chaque site : camions et engins de la veille (hors garage), comparés au personnel planifié ce jour */
export function besoinsSites(plan, personnes, jour, sites, flotte) {
  const veille = ajouterJours(jour, -1); const parImmat = indexFlotte(flotte); const parSite = new Map();
  const site = (s) => {
    if (!parSite.has(s)) parSite.set(s, { site: s, camions: new Set(), engins: new Set(), planifie: { chauffeurs: 0, operateurs: 0, mecaniciens: 0, superviseurs: 0, hse: 0 } });
    return parSite.get(s);
  };
  const operationnel = (s) => s && !SITES_NON_OPERATIONNELS.includes(s);
  for (const e of personnes) {
    const c = celluleDe(plan, e, veille);
    const s = siteDeCase(e, c);
    if (!c?.e || !estTravail(c.c) || c.c === "M" || !operationnel(s)) continue;
    const k = cleImmat(c.e);
    const type = parImmat.get(k)?.type || (estOperateur(e) ? "engin" : estChauffeurPlanning(e) ? "camion" : "");
    if (type === "engin") site(s).engins.add(k); else if (type === "camion") site(s).camions.add(k);
  }
  for (const e of personnes) {
    const c = celluleDe(plan, e, jour);
    const s = siteDeCase(e, c);
    if (!c || !estTravail(c.c) || !operationnel(s)) continue;
    const p = site(s).planifie;
    if (estChauffeurPlanning(e)) p.chauffeurs++; else if (estOperateur(e)) p.operateurs++;
    if (estMecanicien(e)) p.mecaniciens++;
    if (estSuperviseur(e)) p.superviseurs++;
    if (estHse(e)) p.hse++;
  }
  return [...parSite.values()].filter((r) => r.camions.size || r.engins.size || r.planifie.chauffeurs || r.planifie.operateurs).map((r) => {
    const parc = r.camions.size + r.engins.size; const actif = parc > 0 ? 1 : 0;
    const besoin = { chauffeurs: r.camions.size, operateurs: r.engins.size, mecaniciens: actif, superviseurs: actif, hse: parc >= SEUIL_HSE ? 1 : 0 };
    const manque = Object.fromEntries(Object.keys(besoin).map((k) => [k, Math.max(0, besoin[k] - r.planifie[k])]));
    return { site: r.site, veille, camions: r.camions.size, engins: r.engins.size, besoin, planifie: r.planifie, manque, totalManque: Object.values(manque).reduce((a, b) => a + b, 0) };
  }).sort((a, b) => (sites.indexOf(a.site) + 1 || 99) - (sites.indexOf(b.site) + 1 || 99));
}
/** Toute la flotte : somme des sites ; un surplus ne compense pas un manque ailleurs */
export function totalFlotte(lignes) {
  const zero = () => ({ chauffeurs: 0, operateurs: 0, mecaniciens: 0, superviseurs: 0, hse: 0 });
  const t = { camions: 0, engins: 0, besoin: zero(), planifie: zero(), manque: zero(), sitesSousEffectif: 0 };
  for (const r of lignes) {
    t.camions += r.camions; t.engins += r.engins;
    if (r.totalManque) t.sitesSousEffectif++;
    for (const k of Object.keys(t.besoin)) { t.besoin[k] += r.besoin[k]; t.planifie[k] += r.planifie[k]; t.manque[k] += r.manque[k]; }
  }
  const somme = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  return { ...t, minimum: somme(t.besoin), planifies: somme(t.planifie), totalManque: somme(t.manque) };
}

/** Effectif du jour par site (écran « Par site ») */
export function effectifsParSite(plan, personnes, jour, sites) {
  const lignes = new Map();
  const ligne = (s) => { if (!lignes.has(s)) lignes.set(s, { site: s, affectes: 0, J: 0, N: 0, A: 0, R: 0 }); return lignes.get(s); };
  for (const e of personnes) {
    ligne(e.site || SANS_SITE).affectes++;
    const c = celluleDe(plan, e, jour);
    if (!c) continue;
    const r = ligne(siteDeCase(e, c) || SANS_SITE);
    if (c.c === "J") r.J++; else if (c.c === "N") r.N++; else if (estTravail(c.c)) r.A++; else r.R++;
  }
  const ordre = [...sites, SANS_SITE];
  return [...lignes.values()].sort((a, b) => (ordre.indexOf(a.site) + 1 || 99) - (ordre.indexOf(b.site) + 1 || 99));
}

export function camionsDuChauffeur(plan, e, jours) {
  const m = new Map();
  for (const j of jours) {
    const c = celluleDe(plan, e, j);
    if (!c?.e || !estTravail(c.c)) continue;
    const k = cleImmat(c.e); const x = m.get(k) || { immat: c.e, jours: 0, dernier: j };
    x.jours++; x.dernier = j; m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.jours - a.jours);
}
export function historiqueCamion(plan, personnes, immat, jours) {
  const k = cleImmat(immat); const r = [];
  for (const j of jours) for (const e of personnes.filter(estChauffeurPlanning)) {
    const c = celluleDe(plan, e, j);
    if (c?.e && cleImmat(c.e) === k) r.push({ jour: j, e, c, site: siteDeCase(e, c) });
  }
  return r;
}
/** Même engin donné à deux personnes le même jour sur le même poste : Set « clé|jour » */
export function enginsEnDouble(plan, personnes, jours) {
  const m = new Map();
  for (const e of personnes) for (const j of jours) {
    const c = celluleDe(plan, e, j);
    if (!c?.e || !["J", "N", "V"].includes(c.c)) continue;
    const k = `${j}|${c.c}|${cleImmat(c.e)}`;
    m.set(k, [...(m.get(k) || []), e.cle]);
  }
  const r = new Set();
  for (const [k, cles] of m) if (cles.length > 1) for (const c of cles) r.add(`${c}|${k.split("|")[0]}`);
  return r;
}

/** Plus longue série qui touche ces jours, jours des mois voisins compris */
export const plusLongueSerie = (jours, liste) => Math.max(0, ...liste.map((j) => {
  let n = serieA(jours, j);
  if (n) for (let d = ajouterJours(j, 1); estTravail(jours[d]?.c); d = ajouterJours(d, 1)) n++;
  return n;
}));
export const reposDu = (jours, liste) => liste.some((j) => serieA(jours, j) >= MAX_JOURS_AFFILEE);

/** Bilan d'une personne sur une liste de jours */
export function bilanPersonne(jours, liste) {
  const r = { travail: 0, repos: 0, conge: 0, permission: 0, maladie: 0, absence: 0, nonPlanifies: 0, parCode: {} };
  for (const j of liste) {
    const x = jours[j]; const g = CODES_GRILLE[x?.c]?.groupe;
    if (!g) { r.nonPlanifies++; continue; }
    r.parCode[x.c] = (r.parCode[x.c] || 0) + 1;
    r[g]++;
  }
  return r;
}

/** Périodes consécutives identiques : [{ du, au, c, site }] */
export function periodes(plan, e, liste) {
  const r = []; let cur = null;
  for (const j of liste) {
    const c = celluleDe(plan, e, j);
    const cle = c ? `${c.c}|${siteDeCase(e, c)}|${c.e || ""}` : "";
    if (cur && cle && cur.cle === cle) cur.au = j;
    else { if (cur) r.push(cur); cur = cle ? { cle, c, du: j, au: j, site: siteDeCase(e, c) } : null; }
  }
  if (cur) r.push(cur);
  return r;
}

const pied = "\n\nLS Logistic & Transport";
export function textePlanningPersonne(plan, e, mois, libelleMois) {
  const lignes = periodes(plan, e, joursDuMois(mois)).map((p) => `• ${p.du === p.au ? dateCourte(p.du) : `${dateCourte(p.du)} au ${dateCourte(p.au)}`} : ${CODES_GRILLE[p.c.c]?.libelle || p.c.c}${p.site ? ` — ${p.site}` : ""}${p.c.e ? ` — ${p.c.e}` : ""}${p.c.n ? ` (${p.c.n})` : ""}`);
  return `*Planning ${libelleMois} — ${e.nom}*\n${e.fonction || ""}${e.site ? ` · ${e.site}` : ""}\n\n${lignes.length ? lignes.join("\n") : "Rien de planifié."}${pied}`;
}
export function textePlanningSite(plan, personnes, site, liste, libelle) {
  let t = `*Planning ${site} — ${libelle}*\n`;
  for (const j of liste) {
    const groupes = {};
    for (const e of personnes) {
      const c = celluleDe(plan, e, j);
      if (!c || (site !== SANS_SITE && siteDeCase(e, c) !== site)) continue;
      (groupes[c.c] = groupes[c.c] || []).push(e.nom);
    }
    const parts = Object.keys(CODES_GRILLE).filter((k) => groupes[k]).map((k) => `${CODES_GRILLE[k].libelle} (${groupes[k].length}) : ${groupes[k].join(", ")}`);
    if (parts.length) t += `\n*${JOURS_COURTS[jourSemaine(j)]} ${dateCourte(j)}*\n${parts.join("\n")}\n`;
  }
  return `${t}${pied}`;
}
export function lienWhatsApp(tel, texte) {
  let n = tel ? String(tel).split("/")[0].replace(/\D/g, "") : "";
  if (n.length === 10) n = `225${n}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(texte)}`;
}

/** Lignes du fichier de la grille affichée */
export function lignesGrille(plan, personnes, jours) {
  const codes = Object.keys(CODES_GRILLE);
  return [["Nom", "Catégorie", "Fonction", "Site d'affectation", ...jours.map(dateCourte), ...codes], ...personnes.map((e) => {
    const totaux = {};
    const cases = jours.map((j) => {
      const c = celluleDe(plan, e, j);
      if (!c) return "";
      totaux[c.c] = (totaux[c.c] || 0) + 1;
      const s = siteDeCase(e, c);
      return `${c.c}${s && s !== e.site ? ` ${abregeSite(s)}` : ""}${c.e ? ` ${c.e}` : ""}`;
    });
    return [e.nom, e.categorie, e.fonction, e.site, ...cases, ...codes.map((k) => totaux[k] || "")];
  })];
}
