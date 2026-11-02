// Trésorerie (cahier SAF du 12/10/2026, points 6, 8 et 14) : comptes (Wave, caisse en espèces, banque),
// opérations journalières (filtres, totaux) et libellés des mouvements.
//
// Soldes tenus par le serveur dans caisse_solde/{doc} : « actuel » est le solde Wave (le solde affiché
// depuis la v41 correspond au compte Wave, réponse du SAF du 12/10/2026), « especes » et « banque » les
// deux autres. Chaque paiement sort du compte de son mode de paiement.
import { estMobileMoney } from "./montants.js";
import { formatF, norm } from "./outils.js";
import { etatDe } from "./etat.js";

export const COMPTES = {
  wave: { nom: "Wave", doc: "actuel" },
  especes: { nom: "Caisse (espèces)", doc: "especes" },
  banque: { nom: "Banque", doc: "banque" },
};
export const ORDRE_COMPTES = ["wave", "especes", "banque"];

/** Compte d'un mode de paiement : mobile money → Wave, espèces → caisse, chèque / virement → banque */
export function compteDuMode(mode) {
  if (estMobileMoney(mode)) return "wave";
  if (/esp[eè]ces/i.test(String(mode || ""))) return "especes";
  return "banque";
}

/** Compte d'un mouvement (les mouvements d'avant la v57 étaient tous sur le solde Wave) */
export const compteDe = (m) => (COMPTES[m?.compte] ? m.compte : "wave");

/** Paiement Wave refusé si le solde Wave connu ne le permet pas (point 6) ; la validation, elle, n'est jamais bloquée */
export const soldeWaveInsuffisant = (soldeWave, total) =>
  typeof soldeWave === "number" && Number.isFinite(soldeWave) && soldeWave < (Number(total) || 0);

/** Libellé d'un mouvement (point 14) : « Site – Nature – Montant » */
export function libelleMouvement(m) {
  const montant = formatF(Math.abs(Number(m.montant) || 0));
  if (m.type === "appro") return `Siège – Approvisionnement ${COMPTES[compteDe(m)].nom} – ${montant}`;
  if (m.type === "solde") return `Siège – Solde compté ${COMPTES[compteDe(m)].nom} – ${montant}`;
  const d = m.demande || {};
  if (m.type === "retour_ration") return `${d.site || "Site non précisé"} – Retour de reliquat des rations – ${montant}`;
  return `${d.site || "Site non précisé"} – ${d.typeNom || "Paiement"} – ${montant}`;
}

const jourDe = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Période des raccourcis : aujourd'hui, cette semaine (du lundi), ce mois (dates AAAA-MM-JJ) */
export function periodeRaccourci(k, aujourdhuiIso) {
  const [a, m, j] = aujourdhuiIso.split("-").map(Number);
  const jour = new Date(a, m - 1, j);
  if (k === "semaine") {
    const lundi = new Date(jour);
    lundi.setDate(jour.getDate() - ((jour.getDay() + 6) % 7));
    return { debut: jourDe(lundi.getTime()), fin: aujourdhuiIso };
  }
  if (k === "mois") return { debut: `${aujourdhuiIso.slice(0, 7)}-01`, fin: aujourdhuiIso };
  return { debut: aujourdhuiIso, fin: aujourdhuiIso };
}

/** Bornes en millisecondes (heure locale) d'une période AAAA-MM-JJ → AAAA-MM-JJ incluse */
export function bornesPeriode({ debut, fin }) {
  const [a1, m1, j1] = debut.split("-").map(Number);
  const [a2, m2, j2] = fin.split("-").map(Number);
  return { de: new Date(a1, m1 - 1, j1).getTime(), a: new Date(a2, m2 - 1, j2 + 1).getTime() - 1 };
}


/**
 * Opérations journalières (point 8) : mouvements de la période, filtres cumulables.
 * `ops` = mouvements complétés par la demande liée (`d`, lue à jour pour le statut).
 * filtres : { site, service, nature (code du type, ou « appro »), statut (état), compte, q }
 */
export function filtrerOperations(ops, f = {}) {
  const q = norm(f.q);
  return ops.filter((o) => {
    if (o.type === "solde") return !f.site && !f.service && !f.nature && !f.statut && !q && (!f.compte || compteDe(o) === f.compte);
    const d = o.d || o.demande || {};
    if (f.compte && compteDe(o) !== f.compte) return false;
    if (f.nature && (o.type === "appro" ? "appro" : d.type) !== f.nature) return false;
    if (o.type === "appro") return !f.site && !f.service && !f.statut && (!q || norm(o.par?.nom).includes(q));
    if (f.site && !String(d.site || "").split(", ").includes(f.site)) return false;
    if (f.service && d.service !== f.service) return false;
    if (f.statut && (o.d ? etatDe(o.d) : "") !== f.statut) return false;
    if (q && ![d.benef, d.demandeur?.nom, o.demande?.demandeur, o.demande?.benef].some((x) => norm(x).includes(q))) return false;
    return true;
  });
}

/** Totaux de la liste filtrée : entrées (approvisionnements), sorties (paiements), solde de la période */
export function totauxOperations(ops) {
  let entrees = 0;
  let sorties = 0;
  for (const o of ops) {
    if (o.type === "appro" || o.type === "retour_ration") entrees += Number(o.montant) || 0;
    if (o.type === "paiement") sorties += Math.abs(Number(o.montant) || 0);
  }
  return { entrees, sorties, solde: entrees - sorties };
}
