// =============================================================
// Lot P4 — stock réservé et transferts, pose et garantie, poses rapprochées, écarts de réception, alertes tracées,
// coûts par matériel / site (spécification « Identification des pièces et rattachement aux tickets » du 19/10/2026,
// §9, §10, §11, §12 « Vue Direction », annexe B « Réception partielle », « Une demande, plusieurs équipements »).
// Aucune dépendance Firebase.
// =============================================================
import { norm, clePiece, refExigee } from "./pieces.js";
import { msDe, categorieAchat } from "./tickets.js";

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nombre = (v) => { const x = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(x) ? x : NaN; };
const JOUR = 86400000;
const OUVERTES = ["approuvee", "commandee", "en_livraison", "recue_partielle", "recue", "montee"];

// ---------------------------------------------------------------- Stock disponible / réservé (§9, §10 « Stock disponible »)
/**
 * Réservé : pièces reçues pour une demande et pas encore posées (elles attendent leur montage sur le matériel de la
 * demande) ; elles restent dans le stock du site mais ne sont pas disponibles pour un autre besoin.
 */
export function reservations(demandes = []) {
  const m = new Map();
  for (const d of demandes) {
    if (!OUVERTES.includes(d.statut)) continue;
    for (const l of d.lignes || []) {
      const q = (Number(l.recue) || 0) - (Number(l.montee) || 0);
      if (q <= 0) continue;
      const k = `${d.site}|${norm(l.designation)}`;
      m.set(k, [...(m.get(k) || []), { demande: d.id, immat: d.immat, quantite: q }]);
    }
  }
  return m;
}
/** Disponibilités d'une pièce par site : quantité, réservé, disponible (même référence ou même désignation) */
export function disponibilites(stock = [], demandes = [], l) {
  const kd = norm(l?.designation); const kr = norm(l?.ref);
  if (!kd && !kr) return [];
  const res = reservations(demandes);
  const par = new Map();
  for (const a of stock) {
    const q = Number(a.quantity) || 0;
    if (q <= 0) continue;
    if (!((kr && norm(a.ref) === kr) || (kd && norm(a.part) === kd) || (l?.articleId && a.articleId === l.articleId))) continue;
    const site = a.site || "?";
    const x = par.get(site) || { site, quantite: 0, reserve: 0, articles: [] };
    x.quantite += q;
    x.articles.push({ id: a.id, quantite: q, part: a.part });
    par.set(site, x);
  }
  for (const x of par.values()) {
    const r = [...new Set(x.articles.map((a) => norm(a.part)))].flatMap((p) => res.get(`${x.site}|${p}`) || []);
    x.reserve = Math.min(x.quantite, r.reduce((s, y) => s + y.quantite, 0));
    x.reservations = r;
    x.disponible = x.quantite - x.reserve;
  }
  return [...par.values()].sort((a, b) => b.disponible - a.disponible);
}
/** Transferts possibles vers le site de la demande : autres sites avec du disponible */
export const transfertsPossibles = (dispos, site) => (dispos || []).filter((x) => x.site !== site && x.disponible > 0);
/** Contrôle d'un transfert entre sites : quantité positive, jamais plus que le disponible (pas de stock négatif, §11) */
export function controlerTransfert({ quantite, versSite, motif }, article, disponible) {
  const pb = [];
  const q = nombre(quantite);
  if (!(q > 0)) pb.push("Quantité supérieure à 0.");
  if (!versSite) pb.push("Choisir le site de destination.");
  if (article && versSite === article.site) pb.push("Le site de destination doit être différent.");
  if (q > (disponible ?? Number(article?.quantity) ?? 0)) pb.push(`Pas plus que le disponible (${disponible ?? article?.quantity}).`);
  if (texte(motif).length < 4) pb.push("Indiquer le motif du transfert.");
  return pb;
}

// ---------------------------------------------------------------- Pose (§9 « Sortie / pose », « Garantie »)
export const ETATS_DEPOSEE = { rebut: "Mise au rebut", conservee: "Conservée (stock / réparation)", retour_fournisseur: "Retour fournisseur", garantie: "Réclamation sous garantie", sans_objet: "Sans objet (première pose)" };
export const RESULTATS_TEST = { ok: "Conforme", ko: "Non conforme" };
export function nettoyerPose(v) {
  const g = nombre(v?.garantieMois);
  const c = nombre(v?.compteur);
  return {
    immat: texte(v?.immat, 30).toUpperCase(), datePose: texte(v?.datePose, 10), compteur: Number.isFinite(c) && c >= 0 ? c : null, unite: v?.unite === "h" ? "h" : "km",
    serie: texte(v?.serie, 60).toUpperCase(), garantieMois: Number.isFinite(g) && g > 0 && g <= 120 ? Math.round(g) : null,
    deposee: { etat: ETATS_DEPOSEE[v?.deposee?.etat] ? v.deposee.etat : "", serie: texte(v?.deposee?.serie, 60).toUpperCase(), note: texte(v?.deposee?.note, 200) },
    test: texte(v?.test, 200), resultat: RESULTATS_TEST[v?.resultat] ? v.resultat : "", ticket: texte(v?.ticket, 60) || null,
  };
}
export function controlerPose(p, { aujourdhui = new Date().toISOString().slice(0, 10) } = {}) {
  const pb = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.datePose)) pb.push("Date de pose.");
  else if (p.datePose > aujourdhui) pb.push("La date de pose ne peut pas être dans le futur.");
  if (!p.deposee.etat) pb.push("Indiquer ce qu'est devenue la pièce déposée (ou « sans objet »).");
  if (p.test.length < 3) pb.push("Décrire l'essai réalisé après la pose.");
  if (!p.resultat) pb.push("Résultat de l'essai.");
  return pb;
}
/** Fin de garantie d'une pose (date de pose + durée en mois), ou null */
export function finGarantie(m) {
  if (!m?.garantieMois || !m?.datePose) return null;
  const d = new Date(`${m.datePose}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + m.garantieMois);
  return d.getTime();
}
const datePoseMs = (m) => (m?.datePose ? Date.parse(`${m.datePose}T00:00:00Z`) : m?.at || 0);
/** Toutes les poses enregistrées (demandes d'achat), avec la pièce, le matériel, la garantie et la défaillance éventuelle */
export function poses(demandes = []) {
  const res = [];
  for (const d of demandes) {
    (d.lignes || []).forEach((l, i) => (l.montages || []).forEach((m, k) => res.push({
      demande: d.id, ligne: i, montage: k, site: d.site, immat: m.immat || d.immat, designation: l.designation, ref: l.ref || "", articleId: l.articleId || null, cle: clePiece(l),
      qte: m.qte, at: datePoseMs(m), datePose: m.datePose || "", technicien: m.technicien, serie: m.serie || "", garantieFin: finGarantie(m), defaillance: m.defaillance || null,
      ticket: m.ticket || d.ticket?.id || null, pu: Number(l.pu) || 0,
    })));
  }
  return res.sort((a, b) => b.at - a.at);
}
/**
 * Pose rapprochée (§10) : la même pièce a déjà été posée sur le même matériel récemment (moins de `jours`), ou est
 * encore sous garantie → signalée (remplacement précoce, réclamation possible). Renvoie les poses concernées.
 */
export function posesRapprochees(l, immat, demandes = [], { jours = 180, now = Date.now(), sauf = null } = {}) {
  const k = clePiece(l);
  if (!k || !norm(immat)) return [];
  return poses(demandes).filter((p) => p.demande !== sauf && norm(p.immat) === norm(immat) && (p.cle === k || (l.articleId && p.articleId === l.articleId))
    && (now - p.at <= jours * JOUR || (p.garantieFin && p.garantieFin >= now)))
    .map((p) => ({ ...p, sousGarantie: !!(p.garantieFin && p.garantieFin >= now) }));
}
export const textePoseRapprochee = (p) => `${p.designation} posée le ${p.datePose || new Date(p.at).toISOString().slice(0, 10)} sur ${p.immat} (${p.demande})${p.sousGarantie ? ` — sous garantie jusqu'au ${new Date(p.garantieFin).toISOString().slice(0, 10)}` : ""}`;
export function nettoyerDefaillance(v) {
  return { date: texte(v?.date, 10), description: texte(v?.description, 500), dateRetrait: texte(v?.dateRetrait, 10), retourFournisseur: v?.retourFournisseur === true, reclamation: texte(v?.reclamation, 200) };
}

// ---------------------------------------------------------------- Écarts de réception (annexe B)
export const DECISIONS_ECART = { remplacement: "Remplacement attendu du fournisseur", avoir: "Avoir / remboursement (quantité abandonnée)", abandon: "Quantité abandonnée" };
/** Quantités d'une ligne suivies séparément : demandée, commandée, reçue, refusée, réservée (reçue non posée), posée, abandonnée */
export function quantitesLigne(l, d) {
  const commandee = ["commandee", "en_livraison", "recue_partielle", "recue", "montee", "cloturee"].includes(d?.statut) || d?.paiement ? Number(l.qte) || 0 : 0;
  return { demandee: Number(l.qte) || 0, commandee, recue: Number(l.recue) || 0, refusee: Number(l.nonConforme) || 0, reservee: Math.max(0, (Number(l.recue) || 0) - (Number(l.montee) || 0)),
    posee: Number(l.montee) || 0, abandonnee: Number(l.abandonnee) || 0 };
}
/** Applique la décision sur un écart : remplacement (reste attendu), avoir ou abandon (quantité abandonnée sur la ligne) */
export function traiterEcart(d, { reception, anomalie, decision, note, par, at }) {
  if (!DECISIONS_ECART[decision]) throw new Error("Choisir la décision.");
  if (texte(note).length < 4) throw new Error("Indiquer le détail (avoir, renvoi, accord fournisseur…).");
  const r = d.receptions?.[reception]; const a = r?.anomalies?.[anomalie];
  if (!a) throw new Error("Écart introuvable.");
  if (a.traitee) throw new Error("Écart déjà traité.");
  const receptions = d.receptions.map((x, i) => (i !== reception ? x : { ...x, anomalies: x.anomalies.map((y, j) => (j !== anomalie ? y : { ...y, traitee: true, decision, note: texte(note, 300), par, at })) }));
  const lignes = decision === "remplacement" ? d.lignes : d.lignes.map((l, i) => (i !== a.ligne ? l : { ...l, abandonnee: Math.min(l.qte - l.recue, (l.abandonnee || 0) + a.quantite) }));
  return { ...d, receptions, lignes };
}

// ---------------------------------------------------------------- Alertes tracées (§10 : affichage, décision, justification)
/**
 * Toutes les alertes levées par une demande au moment de la soumission, avec la décision prise et sa justification :
 * gardées dans la demande (`alertes`) ; aucune n'est une simple fenêtre fermée sans trace.
 */
export function alertesTracees(d, { poses = [] } = {}) {
  const res = [];
  const a = (code, message, decision, justification = "") => res.push({ code, message: texte(message, 300), decision, justification: texte(justification, 300) });
  (d.lignes || []).forEach((l, i) => {
    const n = `Ligne ${i + 1} (${l.designation})`;
    const dispo = (l.stockVu || []).filter((x) => x.quantite > 0);
    if (dispo.length) a("stock", `${n} : en stock ${dispo.map((x) => `${x.site} ${x.quantite}`).join(", ")}`, l.motifMalgreStock ? "Achat maintenu" : "Information", l.motifMalgreStock);
    if (l.compat && !["confirmee", "equivalence"].includes(l.compat.niveau)) a("compatibilite", `${n} : ${l.compat.raison}`, "Validation technique requise (visa de M. Boris Anoma)");
    if (l.articleStatut && l.articleStatut !== "active") a("fiche", `${n} : fiche ${l.articleCode} à valider`, "Validation de la fiche requise avant le visa technique");
    if (!(l.photos || []).length || (refExigee(l, d) && !String(l.ref || "").trim())) if (d.incomplet) a("incomplet", `${n} : photo ou référence manquante`, "Urgence : à régulariser avant l'accord final", d.justificationIncomplet);
  });
  for (const x of d.doublons || []) a("commande_ouverte", `${x.ligne} déjà demandée pour ce matériel (${x.demande})`, "Demande maintenue", d.justificationDoublon);
  for (const x of d.reachats || []) {
    if (x.recents?.length) a("achat_3_mois", `${x.designation} achetée il y a moins de 3 mois (${x.recents.map((y) => `${new Date(y.at).toISOString().slice(0, 10)} ${y.site} ${y.immat} ${y.quantite} × ${y.pu} F ${y.fournisseur} (${y.num})`).join(" ; ")})`, "Réachat maintenu", d.motifReachat);
    if (x.rang >= 3) a("recurrence", `${x.designation} : ${x.rang}e achat (${x.perimetre === "materiel" ? "même matériel" : x.perimetre === "site" ? "même site" : "flotte"}${x.mois ? `, ${x.mois} mois` : ""})`, "Signalé à la Direction générale");
  }
  for (const p of poses) a("pose_rapprochee", textePoseRapprochee(p), p.sousGarantie ? "Réclamation garantie à étudier" : "Remplacement maintenu", d.justificationPoseRapprochee);
  if (d.ticket && d.justificationDivergence) a("divergence", "Site ou matériel différent du ticket", "Écart justifié", d.justificationDivergence);
  return res;
}

// ---------------------------------------------------------------- Coûts par matériel et par site (§9, §12 vue Direction)
/**
 * Coûts imputés sur une période, sans double comptage : chaque ligne d'une demande payée est comptée une fois (date du
 * paiement), ventilée par matériel selon les poses (une demande, plusieurs équipements) — la part non posée reste sur
 * le matériel de la demande ; plus les sorties du stock (pièce changée prise du stock, à son prix unitaire).
 */
export function coutsPieces(demandes = [], entries = [], { du = 0, au = Infinity } = {}) {
  const parMateriel = new Map(); const parSite = new Map(); const parTicket = new Map();
  // Entretien ≠ panne (04/11/2026) : pannes / réparations, entretien préventif, autres achats
  const parCategorie = { panne: 0, entretien: 0, autre: 0 };
  const ajouter = (m, k, v) => { if (!k || !v) return; m.set(k, (m.get(k) || 0) + v); };
  for (const d of demandes) {
    const at = d.paiement?.at;
    if (!at || at < du || at > au || ["refusee", "annulee"].includes(d.statut)) continue;
    for (const l of d.lignes || []) {
      const pu = Number(l.pu) || 0;
      let reste = Number(l.qte) || 0;
      for (const m of l.montages || []) { const q = Math.min(reste, Number(m.qte) || 0); reste -= q; ajouter(parMateriel, m.immat || d.immat, q * pu); }
      ajouter(parMateriel, d.immat, reste * pu);
      ajouter(parSite, d.site, (Number(l.qte) || 0) * pu);
      const cat = categorieAchat(d);
      parCategorie[cat] += (Number(l.qte) || 0) * pu;
      if (cat !== "entretien") ajouter(parTicket, d.ticket?.id || d.lien, (Number(l.qte) || 0) * pu);
    }
  }
  for (const e of entries) {
    if (e.type !== "piece_changee" || e.validation === "rejetee" || ["demande_pieces", "achat_direct"].includes(e.provenance)) continue;
    const at = msDe(e.ts) || 0;
    if (at < du || at > au) continue;
    const v = (Number(e.quantite) || 1) * (Number(e.prix_unitaire) || 0);
    ajouter(parMateriel, e.camion, v); ajouter(parSite, e.site, v); ajouter(parTicket, e.ticket_lie, v);
    parCategorie[e.ticket_lie ? "panne" : "autre"] += v;
  }
  const liste = (m) => [...m.entries()].map(([cle, montant]) => ({ cle, montant: Math.round(montant) })).sort((a, b) => b.montant - a.montant);
  return { parMateriel: liste(parMateriel), parSite: liste(parSite), parTicket: liste(parTicket),
    parCategorie: Object.fromEntries(Object.entries(parCategorie).map(([k, v]) => [k, Math.round(v)])), total: Math.round([...parSite.values()].reduce((s, v) => s + v, 0)) };
}
/** Changements précoces : poses rapprochées sur le même matériel et défaillances (sous garantie ou non) */
export function changementsPrecoces(demandes = [], { jours = 180 } = {}) {
  const p = poses(demandes);
  const res = [];
  for (const x of p) {
    const avant = p.find((y) => y !== x && norm(y.immat) === norm(x.immat) && (y.cle === x.cle || (x.articleId && y.articleId === x.articleId)) && y.at < x.at && x.at - y.at <= jours * JOUR);
    if (avant) res.push({ ...x, precedente: avant, jours: Math.round((x.at - avant.at) / JOUR), sousGarantie: !!(avant.garantieFin && avant.garantieFin >= x.at) });
  }
  for (const x of p) if (x.defaillance) res.push({ ...x, precedente: null, defaillanceSeule: true, sousGarantie: !!(x.garantieFin && Date.parse(x.defaillance.date || "") <= x.garantieFin) });
  return res;
}
