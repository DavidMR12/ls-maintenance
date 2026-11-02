// Favoris et préremplissage du rapport d'activité (cahier V1.1, ACT-01, ACT-02, ACT-07) : logique pure.
// Un favori ou une journée reprise ne garde que l'activité et ses champs stables : ni heures, ni résultats, ni pièces, ni numéros, ni mesures.
// Une suggestion vient d'une opération réellement faite dans l'application ; elle reste un brouillon jusqu'à l'envoi, puis une ligne à valider comme les autres.
// Le fait d'origine (`application`, `verrou`) est écrit par le serveur et ne se modifie pas : une préparation ne devient pas un paiement. Aucun montant.
import { activiteDe } from "./index.js";

const CHAMPS_VARIABLES = ["reference", "piece", "bon", "ticket", "dossier", "echeance", "avancement", "resolution", "decision", "suite", "observation"];
export const MAX_FAVORIS = 20;

/** Champs reconduits : du texte stable, jamais une mesure ni un numéro de pièce */
function champsStables(code, champs, metier) {
  const a = activiteDe(metier, code);
  const garde = {};
  for (const c of a?.champs || []) if (!c.nombre && !CHAMPS_VARIABLES.includes(c.k) && !c.choix && champs?.[c.k]) garde[c.k] = champs[c.k];
  return garde;
}

const signature = (f) => `${f.code}|${JSON.stringify(Object.entries(f.champs).sort())}`;

export function favoriDepuis(v, metier) {
  const a = activiteDe(metier, v?.code);
  if (!a) return null;
  const champs = champsStables(v.code, v.champs, metier);
  return { code: a.code, libelle: a.libelle, champs, nom: [a.libelle, ...Object.values(champs)].join(" · ").slice(0, 80) };
}

export function ajouterFavori(liste, f, id) {
  if (liste.some((x) => signature(x) === signature(f))) throw new Error("Ce favori existe déjà.");
  if (liste.length >= MAX_FAVORIS) throw new Error(`${MAX_FAVORIS} favoris au plus : retirez-en un.`);
  return [...liste, { ...f, id }];
}

/** Dernière journée saisie avant aujourd'hui : un brouillon par activité différente, à compléter un par un */
export function brouillonsDeLaVeille(lignes, aujourdhui, metier) {
  const date = lignes.map((l) => l.date).filter((d) => d < aujourdhui && d).sort().at(-1);
  if (!date) return { date: null, brouillons: [] };
  const vus = new Set();
  const brouillons = [];
  for (const l of lignes.filter((x) => x.date === date && x.metier === metier && !x.source && !x.tache && !x.communeDe)) {
    const f = favoriDepuis(l, metier);
    if (f && !vus.has(signature(f))) { vus.add(signature(f)); brouillons.push(f); }
  }
  return { date, brouillons };
}

const heureDe = (at) => new Date(at).toISOString().slice(11, 16);
const champReference = (metier, code) => (activiteDe(metier, code)?.champs || []).find((c) => ["reference", "objet", "ticket"].includes(c.k))?.k;

function suggestion(metier, code, source, at, reference, application, extra = {}) {
  const a = activiteDe(metier, code);
  if (!a) return null;
  const k = champReference(metier, code);
  return { source, code, libelle: a.libelle, debut: at ? heureDe(at) : "", application, verrou: { ...(k && reference ? { [k]: reference } : {}), ...extra }, resultat: application };
}

/** Geste de la personne sur une demande de la Caisse. Le paiement ne se déduit que d'un paiement enregistré, jamais d'une validation. */
function gesteCaisse(h, d, metier) {
  const paye = /^Paiement (effectué|du reste)/.test(h.action);
  const acompte = /^Acompte de /.test(h.action);
  const valide = /^Validé : /.test(h.action);
  if (metier === "finance") {
    if (paye || acompte) return { code: "CAI03", texte: paye ? "Paiement enregistré" : "Acompte enregistré" };
    if (valide) return { code: d.type === "ration" ? "TRE02" : "TRE01", texte: "Validation enregistrée" };
  }
  if (metier === "direction" && valide) return { code: "DIR03", texte: "Validation enregistrée" };
  return null;
}

export function suggestionsCaisse(demandes, uid, debut, metier) {
  return demandes.flatMap((d) => (d.histo || []).filter((h) => h.at >= debut && h.by?.uid === uid).map((h) => {
    const g = gesteCaisse(h, d, metier);
    return g && suggestion(metier, g.code, `caisse:${d.id}:${h.at}`, h.at, d.num || d.id, `${g.texte} : ${d.num || d.id}`);
  })).filter(Boolean);
}

const CODES_ENTREE = { panne: "MNT01", reparation: "MNT03", piece_changee: "MNT03", maintenance_journaliere: "MNT02", vidange: "MNT02" };
const LIBELLES_ENTREE = { panne: "Panne saisie", reparation: "Réparation saisie", piece_changee: "Pièce changée", maintenance_journaliere: "Maintenance journalière", vidange: "Vidange saisie" };

export function suggestionsMaintenance(entrees, debut) {
  return entrees.filter((e) => CODES_ENTREE[e.type]).map((e) => suggestion("maintenance", CODES_ENTREE[e.type], `entree:${e.id}`, debut && e.at, e.ticket_numero || e.ot_numero || "",
    `${LIBELLES_ENTREE[e.type]} : ${[e.ticket_numero || e.ot_numero, e.camion].filter(Boolean).join(" · ")}`, e.camion ? { materiel: e.camion } : {})).filter(Boolean);
}

/** Seuls les convois réellement partis comptent : un convoi prévu n'est pas une mission faite */
export function suggestionsConvois(convois, nom) {
  return convois.filter((c) => ["en_route", "arrive"].includes(c.statut)).flatMap((c) => (c.vehicules || []).filter((l) => (l.suppleant || l.chauffeur) === nom).map((l) => {
    const tonnes = Number(l.tonnage) > 0;
    return suggestion("chauffeur", "CHA02", `convoi:${c.id}:${l.immat || l.cleVehicule}`, c.departAt, "", `Convoi ${c.id} : ${c.depart} → ${c.destination}`,
      { camion: l.immat || l.cleVehicule, trajet: `${c.depart} → ${c.destination}`, ...(l.bl ? { bon: l.bl } : {}), ...(tonnes ? { production: Number(l.tonnage), unite: "tonnes" } : {}) });
  })).filter(Boolean);
}
