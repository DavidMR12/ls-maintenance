// =============================================================
// Lot P3 — tickets et « Ticket lié » (spécification « Identification des pièces et rattachement aux tickets » du
// 19/10/2026, §8, §9 règle de coût, §12 fiche ticket, annexe B, recette « Ticket ancien », « Pointage → panne »,
// « Stock / coût », « Audit »). Un ticket = un événement (panne, incident pneu, accident) enregistré une seule fois
// dans `entries`, quel que soit le module d'origine (saisie Maintenance, journal, Opérations, Pointage) ; son numéro
// TYPE-AAAA-MM-NNNN (PAN, INC, ACC, EVT) est attribué par le serveur à la création, immuable et jamais réutilisé ;
// l'identifiant technique reste l'id du document. Les anciens tickets gardent leur n° d'OT (réponse de David du
// 19/10/2026). Les demandes d'achat pointent sur l'id du ticket. Aucune dépendance Firebase.
// =============================================================
import { etatTicket } from "./cycle.js";

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const n = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]/g, "");
export const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || null : typeof t?.toMillis === "function" ? t.toMillis()
  : typeof t?.seconds === "number" ? t.seconds * 1000 : typeof t?._seconds === "number" ? t._seconds * 1000 : null);

export const TYPES_TICKET = {
  panne: { prefixe: "PAN", nom: "Panne" },
  incident_pneu: { prefixe: "INC", nom: "Incident pneu" },
  accident: { prefixe: "ACC", nom: "Accident / incident" },
  evenement: { prefixe: "EVT", nom: "Autre événement" },
};
/** Un ticket : un événement d'un type suivi (les doublons sont rattachés au ticket existant et ne sont pas proposés) */
export const estTicket = (e) => !!TYPES_TICKET[e?.type] && !e?.doublon_de;

// ---------------------------------------------------------------- Numérotation (§8)
const ym = (at) => { const d = new Date(at); return [d.getUTCFullYear(), String(d.getUTCMonth() + 1).padStart(2, "0")]; };
/** Compteur du type et du mois de l'événement : compteurs/TK-PAN-2026-10 */
export const cleCompteurTicket = (type, at) => { const [a, m] = ym(at); return `TK-${TYPES_TICKET[type]?.prefixe || "EVT"}-${a}-${m}`; };
/** PAN-2026-10-0001 */
export const formatTicket = (type, at, num) => { const [a, m] = ym(at); return `${TYPES_TICKET[type]?.prefixe || "EVT"}-${a}-${m}-${String(num).padStart(4, "0")}`; };
/** Numéro affiché : n° de ticket, sinon (ancien ticket) n° d'OT */
export const numeroTicket = (e) => e?.ticket_numero || e?.ot_numero || (e?.id ? `#${String(e.id).slice(0, 8)}` : "");

/** État affiché du ticket */
export function statutTicket(e) {
  const c = etatTicket(e);
  if (c) return c;
  return e?.statut === "termine" ? { cle: "cloture", nom: "Clôturé", couleur: "#375623" } : { cle: "ouvert", nom: "Ouvert", couleur: "#ED7D31" };
}

// ---------------------------------------------------------------- Résumé et recherche (§8)
const dateHeure = (ms) => { if (!ms) return ""; const d = new Date(ms); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
/** « PAN-2026-10-0024 — Tongon | Panne : frein qui chauffe | 1791LR01 | 17/10/2026 08:30 » + statut */
export function resumeTicket(e) {
  const at = msDe(e?.survenue_le) || msDe(e?.ts) || 0;
  const desc = texte(e?.description || e?.nature_accident || e?.type_incident || "", 50);
  const r = { id: e?.id, numero: numeroTicket(e), type: e?.type, typeNom: TYPES_TICKET[e?.type]?.nom || e?.type, site: e?.site || "", immat: e?.camion || "", at, description: desc,
    statut: statutTicket(e) };
  r.texte = `${r.numero} — ${r.site || "?"} | ${r.typeNom}${desc ? ` : ${desc}` : ""} | ${r.immat || "?"} | ${dateHeure(at)}`;
  return r;
}
/** Instantané gardé dans une demande (lien explicite vers l'id + affichage) */
export const instantaneTicket = (e) => { const r = resumeTicket(e); return { id: r.id, numero: r.numero, type: r.type, site: r.site, immat: r.immat, at: r.at, description: r.description, chauffeur: e?.chauffeur_nom || "" }; };

export const FENETRE_TICKETS_JOURS = 61;
/**
 * Tickets proposés dans le sélecteur : par défaut ceux des deux derniers mois ; une recherche (n° complet ou partiel,
 * site, type, immatriculation, mots) ou un filtre de dates retrouve aussi les plus anciens (rattachement tardif possible).
 */
export function rechercherTickets(entries = [], { q = "", site = "", type = "", immat = "", du = "", au = "", now = Date.now(), fenetreJours = FENETRE_TICKETS_JOURS } = {}) {
  const nq = n(q);
  const mots = String(q).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter((m) => m.length >= 2);
  const dDu = du ? Date.parse(`${du}T00:00:00Z`) : null; const dAu = au ? Date.parse(`${au}T23:59:59Z`) : null;
  const fenetre = !nq && !dDu && !dAu ? now - fenetreJours * 86400000 : null;
  return entries.filter(estTicket).map((e) => ({ e, r: resumeTicket(e) })).filter(({ e, r }) => {
    if (site && r.site !== site) return false;
    if (type && e.type !== type) return false;
    if (immat && n(r.immat) !== n(immat)) return false;
    if (fenetre && r.at < fenetre) return false;
    if (dDu && r.at < dDu) return false;
    if (dAu && r.at > dAu) return false;
    if (nq) {
      const numeros = [e.ticket_numero, e.ot_numero, e.id].map(n).filter(Boolean);
      const cible = String(`${r.site} ${r.immat} ${r.typeNom} ${r.description} ${e.maintenancier || ""}`).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (!(numeros.some((x) => x.includes(nq)) || n(r.immat).includes(nq) || mots.every((m) => cible.includes(m)))) return false;
    }
    return true;
  }).sort((a, b) => b.r.at - a.r.at).map((x) => x.e);
}

// ---------------------------------------------------------------- Ticket lié d'une demande d'achat (§8, annexe B)
export const MOTIFS_SANS_TICKET = {
  preventif: "Entretien préventif / vidange programmée",
  stock: "Stock stratégique du site",
  consommable: "Consommables, outillage, EPI",
  autre: "Autre (à préciser)",
};
/**
 * Entretien ≠ panne (demande du service Maintenance du 04/11/2026) : un achat d'entretien (origine Entretien /
 * Préventif, ou « sans ticket : entretien préventif ») n'est jamais compté dans les pannes, même s'il garde un ancien
 * lien vers un ticket de panne ; les bilans séparent pannes, entretiens et autres achats.
 */
export const ORIGINES_ENTRETIEN = ["entretien", "preventif"];
export const CATEGORIES_ACHAT = { panne: "Pannes / réparations", entretien: "Entretien préventif", autre: "Stock, consommables, autres" };
export function categorieAchat(d) {
  if (ORIGINES_ENTRETIEN.includes(d?.origine) || d?.motifSansTicket?.code === "preventif") return "entretien";
  if (d?.ticket?.id || d?.lien || ["panne", "accident", "pneus"].includes(d?.origine)) return "panne";
  return "autre";
}
/** Mots qui signalent un achat d'entretien (aide au reclassement, jamais automatique) */
const MOTS_ENTRETIEN = /vidange|filtre|huile|graiss|lubrif|entretien|revision|preventi|liquide de refroidissement|bougie|courroie de distribution/;
export const ressembleEntretien = (d) => MOTS_ENTRETIEN.test(String([d?.motif, ...(d?.lignes || []).map((l) => l.designation)].join(" ")).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
/** Origine après un changement de lien : ticket → origine du ticket ; « entretien préventif » → Entretien */
export function origineApresLien(origine, ticket, motifSansTicket) {
  if (ticket) return !origine || ORIGINES_ENTRETIEN.includes(origine) ? origineDuTicket(ticket) || origine || "" : origine;
  if (motifSansTicket?.code === "preventif" && !ORIGINES_ENTRETIEN.includes(origine)) return "entretien";
  return origine || "";
}

/** Origine de la demande qui exige un ticket avant la validation finale (panne, accident) */
export const ticketExige = (d) => ["panne", "accident"].includes(d?.origine);
/** Origine déduite du type de ticket choisi */
export const origineDuTicket = (t) => ({ panne: "panne", accident: "accident", incident_pneu: "pneus" }[t?.type] || "");
export function nettoyerMotifSansTicket(m) {
  if (!m || !MOTIFS_SANS_TICKET[m.code]) return null;
  return { code: m.code, precision: texte(m.precision, 200) };
}
/** Écarts entre le ticket et la demande (site, matériel) : à justifier, validés par le visa technique */
export function divergencesTicket(t, d) {
  if (!t) return [];
  const res = [];
  if (t.site && d?.site && t.site !== d.site) res.push(`Site du ticket ${t.site} ≠ site de la demande ${d.site}`);
  if (t.immat && d?.immat && n(t.immat) !== n(d.immat)) res.push(`Matériel du ticket ${t.immat} ≠ matériel de la demande ${d.immat}`);
  return res;
}
/** Contrôles du lien à la soumission (ticket ou motif structuré ; divergence justifiée) */
export function controlerTicketSoumission(d) {
  const pb = [];
  if (ORIGINES_ENTRETIEN.includes(d?.origine) && d?.ticket?.id) {
    pb.push("Achat d'entretien : ne pas le rattacher à un ticket de panne ; retirer le ticket et choisir « Sans ticket : entretien préventif ».");
  } else if (d?.motifSansTicket?.code === "preventif" && ["panne", "accident"].includes(d?.origine)) {
    pb.push("Motif « entretien préventif » : choisir l'origine Entretien ou Préventif (pas Panne ni Accident).");
  } else if (!d?.ticket?.id) {
    const m = d?.motifSansTicket;
    if (!ticketExige(d)) {
      if (!m) pb.push("Choisir le ticket lié, ou le motif sans ticket (entretien préventif, stock stratégique…).");
      else if (m.code === "autre" && texte(m.precision).length < 4) pb.push("Préciser le motif sans ticket.");
    }
  } else if (divergencesTicket(d.ticket, d).length && texte(d.justificationDivergence).length < 4) {
    pb.push(`${divergencesTicket(d.ticket, d)[0]} : justifier l'écart.`);
  }
  return pb;
}
/** Contrôle avant la validation finale : une panne ou un accident exige son ticket (§8 « Sans ticket ») */
export const controlerTicketFinal = (d) => (ticketExige(d) && !d?.ticket?.id ? ["Demande liée à une panne ou un accident : choisir le ticket avant la validation finale de la Direction."] : []);

// ---------------------------------------------------------------- Fiche ticket : pièces et coûts (§9, §12)
/** Demandes d'achat rattachées au ticket (lien explicite, ou ancien champ `lien`) */
export const demandesDuTicket = (t, demandes = []) => demandes.filter((d) => (d.ticket?.id || d.lien) === t.id && !["annulee"].includes(d.statut) && categorieAchat(d) !== "entretien");
const COMMANDEES = ["commandee", "en_livraison", "recue_partielle", "recue", "montee", "cloturee"];
/**
 * Pièces et coûts d'un ticket, sans double comptage (§9) : le coût d'une pièce achetée est celui de la demande payée
 * (quantité × prix), une seule fois, même si elle est ensuite reçue puis montée ; une sortie du stock rattachée au
 * ticket (pièce changée prise du stock, hors montage d'une demande) compte à son prix unitaire. Prix historiques
 * conservés (ceux de l'opération).
 */
export function piecesEtCoutsTicket(t, demandes = [], entries = []) {
  const lignes = [];
  for (const d of demandesDuTicket(t, demandes)) {
    const payee = !!d.paiement && !["refusee", "annulee"].includes(d.statut);
    for (const l of d.lignes || []) {
      const qte = Number(l.qte) || 0; const pu = Number(l.pu) || 0;
      lignes.push({ source: "demande", demande: d.id, statut: d.statut, designation: l.designation, ref: l.ref || "", code: l.articleCode || "", qte,
        commandee: COMMANDEES.includes(d.statut) || payee ? qte : 0, recue: Number(l.recue) || 0, montee: Number(l.montee) || 0, pu, cout: payee ? Math.round(qte * pu) : 0,
        engage: ["refusee", "annulee"].includes(d.statut) ? 0 : Math.round(qte * pu), at: d.paiement?.at || d.soumiseLe || d.creeLe || 0 });
    }
  }
  const ot = t.ot_numero;
  for (const e of entries) {
    if (e.type !== "piece_changee" || e.validation === "rejetee" || e.provenance === "demande_pieces" || e.provenance === "achat_direct") continue;
    if (!(e.ticket_lie === t.id || (ot && e.ot_numero === ot))) continue;
    const qte = Number(e.quantite) || 1; const pu = Number(e.prix_unitaire) || 0;
    lignes.push({ source: "stock", demande: "", statut: e.validation || "", designation: e.piece || "", ref: e.ref || "", code: "", qte, commandee: 0, recue: 0, montee: qte, pu,
      cout: Math.round(qte * pu), engage: Math.round(qte * pu), at: msDe(e.ts) || 0 });
  }
  const somme = (k, f = () => true) => lignes.filter(f).reduce((s, x) => s + x[k], 0);
  return { lignes: lignes.sort((a, b) => a.at - b.at), achats: somme("cout", (x) => x.source === "demande"), sorties: somme("cout", (x) => x.source === "stock"),
    total: somme("cout"), engage: somme("engage", (x) => x.source === "demande") };
}
/** Immobilisation liée au ticket : de la survenue à la fin (ou maintenant), en heures */
export function dureeTicketHeures(t, now = Date.now()) {
  const debut = msDe(t?.survenue_le) || msDe(t?.ts);
  if (!debut) return null;
  const fin = msDe(t?.closed_at) || (t?.statut === "termine" ? debut : now);
  return Math.max(0, Math.round((fin - debut) / 36e5));
}
/** Interventions rattachées : saisies du même OT (réparations, pièces changées…), sauf le ticket lui-même */
export const interventionsTicket = (t, entries = []) => entries.filter((e) => e.id !== t.id && ((t.ot_numero && e.ot_numero === t.ot_numero) || e.ticket_lie === t.id))
  .sort((a, b) => (msDe(a.ts) || 0) - (msDe(b.ts) || 0));
