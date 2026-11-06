// =============================================================
// Maintenance V5 — lot M2 : demandes de pièces (cahier intégral V5.0, §13 à §16). Logique : shared/maintenance/pieces.js.
//
// Collections (écrites uniquement ici) :
//   mnt_demandes/{PDR-AAAA-NNNNNN}  demande de pièces : en-tête, superviseur valideur, lignes (photos, fournisseur,
//                                   quantités reçues / montées), devis, visas (version), réceptions, statut, historique
//   demandes/pdr-{id}               demande miroir de la Caisse (créée à la soumission dans la même transaction, une seule)
//   mnt_referentiels/catalogue      pièces déjà demandées (catalogue alimenté au fil de l'eau) ; …/fournisseurs
//   stock, entries                  réception (entrée en stock + saisie « pièce reçue » sans montant) et montage
//                                   (sortie de stock + saisie « pièce changée » validée), pour le journal des mouvements
// =============================================================
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import {
  nettoyerLigne, nettoyerEntete, controlerSoumission, doublonsPieces, decider, recevoir, monter, peutCloturer, demandeMiroir, miroirApresDecision,
  idMiroir, quiPrevenir, ETAPES, norm, totalLigne, estPneu, stockDisponible, reachats, reachatRecent, troisiemeAchat, texteReachat, URGENCES,
  achatsDeLaPiece, clePiece, etapesPour, etapesDe, estPrestation, lignesARegulariser, refExigee, fusionnerConfigAchats, dansPerimetre, cleAlerteAchat, PERIMETRES_ACHAT, ecartsOuverts,
} from "./shared/maintenance/pieces.js";
import {
  posesRapprochees, alertesTracees, textePoseRapprochee, nettoyerPose, controlerPose, traiterEcart, nettoyerDefaillance, disponibilites, controlerTransfert,
} from "./shared/maintenance/stock-pose.js";
import { instantaneTicket, origineDuTicket, estTicket, nettoyerMotifSansTicket, divergencesTicket, MOTIFS_SANS_TICKET, origineApresLien } from "./shared/maintenance/tickets.js";
import { preparerLot } from "./maintenance-lots.js";
import { rattacherLignes, compatibilitesAConfirmer, validerPourVisa, FICHES_BLOQUANTES } from "./maintenance-articles.js";
import { peutDecider, libelleMateriel, materielsDe } from "./shared/maintenance/pieces.js";
import { peutValiderArticle } from "./shared/maintenance/articles.js";
import { fusionnerConfig, avecEtat } from "./shared/caisse/index.js";
import { fusionnerConfigOps, peutEcrireSur, HORS_SITE } from "./shared/operations/index.js";
import { NATURES_JUSTIFICATIF } from "./shared/caisse/transitions.js";

const db = () => getFirestore();
class ErreurPdr extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurPdr(code, m); };
const metier = (f) => { try { return f(); } catch (e) { if (e instanceof ErreurPdr) throw e; refus(e.message); } };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
const PREFIXE = "photos/caisse/";

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
/** Demande urgente ou critique : signalée en tête des notifications (même circuit complet, sans plafond : réponse de David) */
const prefixe = (d) => (d?.urgence && d.urgence !== "normale" ? `🔴 ${URGENCES[d.urgence].toUpperCase()} · ` : "");
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?vue=pieces" }, "maintenance");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?vue=pieces", tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
async function uidsRole(roles) {
  const s = await db().collection("utilisateurs").where("roleCaisse", "in", roles).get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}
/** Valideurs de l'étape courante (superviseur désigné, ou comptes du rôle) */
async function valideurs(d) {
  const qui = quiPrevenir(d);
  if (!qui) return [];
  return qui === "superviseur" ? [d.superviseur?.uid] : uidsRole([qui]);
}
const piecesJointes = (l) => (Array.isArray(l) ? l : []).slice(0, 10).map((p) => ({ id: texte(p.id, 80), path: texte(p.path, 200), url: String(p.url || "").slice(0, 600), nom: texte(p.nom, 120), pdf: !!p.pdf, fournisseur: texte(p.fournisseur, 120), montant: Number(p.montant) || null }))
  .filter((p) => p.path.startsWith(PREFIXE) && p.url.startsWith("https://firebasestorage.googleapis.com/"));
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const lireConfigCaisse = async () => fusionnerConfig((await db().doc("caisse_config/config").get()).data() || null);
/** Lot P4 : périmètre et période du 3e achat, délai des poses rapprochées (mnt_config/achats, Direction) */
export const lireConfigAchats = async () => fusionnerConfigAchats((await db().doc("mnt_config/achats").get()).data());
/**
 * Historique des achats effectués pour le contrôle des réachats (avenant V94, §4.3) : demandes de la Maintenance payées,
 * plus les achats de pièces payés dans la Caisse avant les demandes d'achat (sans les demandes miroir, déjà comptées).
 */
async function historiqueAchats() {
  const [mnt, caisse] = await Promise.all([db().collection("mnt_demandes").get(), db().collection("demandes").where("type", "in", ["pieces", "pneu"]).get()]);
  const anciens = caisse.docs.filter((x) => !x.id.startsWith("pdr-") && x.data().paiement).map((x) => {
    const c = x.data();
    return { id: x.id, num: c.num, paiement: { at: c.paiement.at || Date.parse(c.date) || 0 }, statut: c.statut === "annule" ? "annulee" : c.statut === "refuse" ? "refusee" : "payee",
      site: c.site || "", immat: c.camion || "", lignes: (c.lignes || []).filter((l) => l.piece?.nom).map((l) => ({ designation: l.piece.nom, ref: l.piece.ref || "", qte: l.piece.qte || 1, pu: l.piece.pu || l.mt || 0, fournisseur: c.fournisseur || "" })) };
  });
  return [...mnt.docs.map((x) => ({ id: x.id, ...x.data() })), ...anciens];
}
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const histo = (u, action, note = "") => ({ at: Date.now(), par: u ? signature(u) : { uid: null, nom: "Système" }, action, note });

/** Ticket lié choisi par son id : relu dans `entries` (lien explicite, instantané pour l'affichage) */
async function lireTicket(id) {
  const t = texte(id, 60);
  if (!t) return null;
  const s = await db().doc(`entries/${t}`).get();
  if (!s.exists || !estTicket(s.data())) refus("Ticket lié introuvable (panne, incident ou accident).");
  return instantaneTicket({ id: s.id, ...s.data() });
}
const libelleLien = (d) => (d?.ticket?.numero ? `Ticket ${d.ticket.numero}` : d?.motifSansTicket ? `Sans ticket : ${MOTIFS_SANS_TICKET[d.motifSansTicket.code]}${d.motifSansTicket.precision ? ` (${d.motifSansTicket.precision})` : ""}` : "Aucun");

// ---------------------------------------------------------------- Brouillon et soumission
/** Création ou modification (brouillon, ou renvoyée pour correction) par le demandeur */
async function enregistrerDemandePieces(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const entete = nettoyerEntete(v);
  if (entete.typeDemande === "prestation") entete.nature = "prestation";
  const presta = v.typeDemande === "prestation";
  // Point 14 : plus de nouvelle prestation dans la Maintenance (elles se demandent dans la Caisse) ; les anciennes restent
  if (presta && !texte(v.id, 30)) refus("Main-d'œuvre, lavage et prestations : faites la demande dans la Caisse (service Maintenance, type « Prestation de service »).");
  const lignes = (Array.isArray(v.lignes) ? v.lignes : []).slice(0, 40).map((l) => ({ ...nettoyerLigne(presta ? { ...l, famille: "prestation", ref: "" } : l), photos: piecesJointes(l.photos) }));
  const superviseur = v.superviseur?.uid ? { uid: texte(v.superviseur.uid, 128), nom: texte(v.superviseur.nom, 80) } : null;
  const devis = piecesJointes(v.devis);
  // Lot P3 : ticket lié relu côté serveur ; il préremplit l'origine ; le motif sans ticket n'a de sens que sans ticket
  entete.ticket = await lireTicket(v.ticketId ?? v.ticket?.id ?? v.lien);
  entete.lien = entete.ticket?.id || null;
  if (entete.ticket) { entete.motifSansTicket = null; if (!entete.origine) entete.origine = origineDuTicket(entete.ticket); }
  const id = texte(v.id, 30);
  if (id) {
    const ref = db().doc(`mnt_demandes/${id}`);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Demande introuvable.", "not-found");
      const d = s.data();
      if (d.demandeur.uid !== u.uid && !u.support) refus("Seul le demandeur modifie sa demande.", "permission-denied");
      if (!["brouillon", "renvoyee"].includes(d.statut)) refus("Demande en cours de validation : elle ne se modifie plus (renvoi pour correction nécessaire).");
      const lienChange = libelleLien(d) !== libelleLien(entete);
      tx.update(ref, { ...entete, lignes, superviseur, devis, majLe: Date.now(), histo: FieldValue.arrayUnion(histo(u, "Modifiée")),
        ...(lienChange && d.statut !== "brouillon" ? { liaisons: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), avant: libelleLien(d), apres: libelleLien(entete), motif: "Correction après renvoi" }) } : {}) });
    });
    return { ok: true, id };
  }
  const annee = new Date().toISOString().slice(0, 4);
  const nouvelId = await db().runTransaction(async (tx) => {
    const rc = db().doc(`compteurs/PDR-${annee}`);
    const n = ((await tx.get(rc)).data()?.n || 0) + 1;
    const pdr = `PDR-${annee}-${String(n).padStart(6, "0")}`;
    tx.set(rc, { n, at: FieldValue.serverTimestamp() });
    tx.set(db().doc(`mnt_demandes/${pdr}`), { id: pdr, ...entete, lignes, superviseur, devis, demandeur: signature(u), statut: "brouillon", etape: 0, version: 1, visas: [],
      receptions: [], creeLe: Date.now(), majLe: Date.now(), caisseId: null, histo: [histo(u, "Brouillon créé")] });
    return pdr;
  });
  return { ok: true, id: nouvelId };
}

/**
 * Soumission : contrôles (lignes, photos, fournisseur, superviseur…), doublons justifiés, puis dans UNE transaction le
 * passage « à valider » (niveau 1) et la création (ou la mise à jour après correction) de la demande miroir de la
 * Caisse, numérotée LS-AAMM-NNN. Une correction après visa repart du niveau 1 (nouvelle version).
 */
async function soumettreDemandePieces(request) {
  const u = utilisateur(request);
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const s0 = await ref.get();
  if (!s0.exists) refus("Demande introuvable.", "not-found");
  const d0 = { id, ...s0.data() };
  if (d0.demandeur.uid !== u.uid && !u.support) refus("Seul le demandeur soumet sa demande.", "permission-denied");
  // Stock unique : la disponibilité est relue côté serveur (sortie interne proposée, motif exigé pour acheter quand même)
  const stock = (await db().collection("stock").get()).docs.map((x) => x.data());
  d0.lignes = d0.lignes.map((l) => ({ ...l, stockVu: estPrestation(d0) || l.famille === "prestation" ? [] : stockDisponible(stock, l) }));
  // Circuit selon le demandeur (superviseur, M. Boris, M. Bouandzi : pas de superviseur valideur ; M. Boris : pas de visa technique)
  const cfgCircuit = await lireCfgOps();
  d0.etapes = etapesPour(u, cfgCircuit);
  if (!d0.etapes.includes(1)) d0.superviseur = null;
  // M. Boris choisi comme premier valideur (demande d'un maintenancier) : il ne revalide pas au niveau 2
  if (d0.superviseur?.uid && (await db().doc(`utilisateurs/${d0.superviseur.uid}`).get()).data()?.roleCaisse === "TECH") d0.etapes = d0.etapes.filter((x) => x !== 2);
  const pb = controlerSoumission(d0);
  if (pb.length) refus(pb[0]);
  const cfgAchats = await lireConfigAchats();
  const historique = await historiqueAchats();
  const rea = reachats(d0, historique, Date.now(), cfgAchats);
  // Lot P4 : même pièce posée récemment ou sous garantie sur ce matériel → décision justifiée (alerte tracée)
  const toutesDemandes = historique.filter((x) => x.lignes?.some((l) => l.montages?.length));
  const poses = d0.lignes.flatMap((l) => posesRapprochees(l, d0.immat, toutesDemandes, { jours: cfgAchats.joursPoseRapprochee, sauf: id }));
  if (poses.length && String(d0.justificationPoseRapprochee || "").trim().length < 4) {
    refus(`Pose rapprochée : ${textePoseRapprochee(poses[0])}. Justifier le remplacement (ou étudier la garantie) pour soumettre.`);
  }
  if (reachatRecent(rea) && String(d0.motifReachat || "").trim().length < 4) {
    refus(`Réachat de moins de 3 mois : ${texteReachat(rea.find((x) => x.recents.length))}. Indiquer le motif du réachat pour soumettre.`);
  }
  const cfg = await lireCfgOps();
  // Tout superviseur de la liste des Opérations peut valider en 1er niveau, quel que soit le site (décision du 18/10/2026)
  // Valideurs de niveau 1 : superviseurs et responsables Maintenance (M. Boris…) des Opérations > Paramètres
  if (d0.etapes.includes(1) && ![...cfg.superviseurs, ...cfg.maintenance].find((x) => x.uid === d0.superviseur.uid)) refus(`${d0.superviseur.nom} n'est pas dans la liste des superviseurs ni des responsables Maintenance (Opérations > Paramètres).`);
  const autres = (await db().collection("mnt_demandes").where("immat", "==", d0.immat).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
  const doublons = doublonsPieces(d0, autres);
  if (doublons.length && d0.justificationDoublon.length < 4) refus(`Pièce déjà demandée pour ${d0.immat} (${doublons[0].demande}) : justifier le doublon pour soumettre.`);
  const config = await lireConfigCaisse();
  // Lot P1 : chaque ligne pointe sur une fiche article (choisie, de même référence, ou provisoire « à valider »)
  d0.lignes = await rattacherLignes(d0, u);
  const now = Date.now();
  const refMiroir = db().doc(`demandes/${idMiroir(id)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const d = { id, ...s.data() };
    if (!["brouillon", "renvoyee"].includes(d.statut)) refus("Demande déjà soumise.");
    const version = d.statut === "renvoyee" ? (d.version || 1) + 1 : d.version || 1;
    const apres = { ...d, superviseur: d0.superviseur, etapes: d0.etapes, lignes: d0.lignes, statut: "a_valider", etape: d0.etapes[0], version, soumiseLe: d.soumiseLe || now, doublons, reachats: rea, troisiemeAchat: troisiemeAchat(rea) };
    const posesCourtes = poses.map((p) => ({ demande: p.demande, designation: p.designation, immat: p.immat, datePose: p.datePose, sousGarantie: p.sousGarantie, garantieFin: p.garantieFin || null }));
    // §10 : toutes les alertes levées, avec la décision et la justification, gardées dans la demande
    const alertes = alertesTracees(apres, { poses }).map((a) => ({ ...a, at: now, par: signature(u), version }));
    const m = await tx.get(refMiroir);
    let miroir = demandeMiroir(apres, { config, now, demandeur: d.demandeur });
    // Réachat de moins de 3 mois : affiché dans la Caisse comme un achat répété (motif du demandeur)
    const recents = rea.filter((x) => x.recents.length);
    miroir.repetition = recents.length ? { jours: 90, motif: d.motifReachat || "", achats: recents.map((x) => ({ piece: x.designation, engin: x.dernier?.immat || d.immat,
      achats: x.recents.map((a) => ({ id: a.demande, num: a.num, date: jourIso(a.at) })) })) } : null;
    miroir.troisiemeAchat = apres.troisiemeAchat;
    if (m.exists) {
      miroir = { ...miroir, num: m.data().num, createdAt: m.data().createdAt, histo: [...(m.data().histo || []), { at: now, by: d.demandeur, action: `Version ${version} soumise après correction`, note: "" }] };
    } else {
      // Avenant V94 (T03) : la Caisse affiche le MÊME identifiant que la Maintenance (aucun numéro LS séparé)
      miroir.num = id;
    }
    tx.set(refMiroir, avecEtat(miroir));
    tx.update(ref, { posesRapprochees: posesCourtes, alertes: [...(d.alertes || []).filter((a) => a.version !== version), ...alertes], lignes: d0.lignes, reachats: rea, troisiemeAchat: apres.troisiemeAchat, statut: "a_valider", etape: d0.etapes[0], etapes: d0.etapes, superviseur: d0.superviseur, version, soumiseLe: apres.soumiseLe, doublons, caisseId: refMiroir.id, caisseNum: miroir.num, majLe: now,
      histo: FieldValue.arrayUnion(histo(u, version > 1 ? `Version ${version} soumise` : "Soumise", `Demande Caisse ${miroir.num}`)) });
  });
  // Catalogue et fournisseurs alimentés au fil de l'eau (réponse de David du 17/10/2026)
  await db().doc("mnt_referentiels/catalogue").set({ items: FieldValue.arrayUnion(...d0.lignes.map((l) => ({ marque: d0.marque || "", famille: l.famille, sousSysteme: l.sousSysteme, designation: l.designation, ref: l.ref, unite: l.unite }))) }, { merge: true }).catch(() => {});
  await db().doc("mnt_referentiels/fournisseurs").set({ noms: FieldValue.arrayUnion(...new Set(d0.lignes.map((l) => l.fournisseur))) }, { merge: true }).catch(() => {});
  await prevenir(await valideurs({ ...d0, statut: "a_valider", etape: d0.etapes[0] }), { titre: `${prefixe(d0)}🧾 Demande d'achat à valider : ${libelleMateriel(d0)}`, corps: `${id} · ${d0.lignes.length} ligne(s) · ${d0.demandeur.nom}`, tag: `pdr-${id}` }).catch(() => {});
  return { ok: true };
}

/** Décision au niveau courant (valider, refuser, renvoyer) ; la demande miroir suit dans la même transaction */
async function deciderDemandePieces(request) {
  const u = utilisateur(request);
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const refMiroir = db().doc(`demandes/${idMiroir(id)}`);
  const now = Date.now();
  // Lot P2 : visa technique seulement si chaque pièce est compatible avec le matériel (confirmée ou équivalence validée)
  let fichesIncompletes = [];
  if (request.data?.decision === "valider") {
    const d0 = (await ref.get()).data();
    // Visa technique : fiches provisoires et compatibilité validées par le valideur lui-même ; une fiche incomplète reste
    // « à valider » sans bloquer (22/10/2026). Demande de M. Boris lui-même (pas de visa technique) : la RAF ne fait
    // aucun contrôle technique (elle ne peut ni valider une fiche ni confirmer une compatibilité).
    if (d0?.statut === "a_valider" && d0.etape === 2) {
      if (peutDecider({ id, ...d0 }, u) && peutValiderArticle(u, await lireCfgOps())) fichesIncompletes = (await validerPourVisa({ id, ...d0 }, u)).incompletes || [];
      const manque = await compatibilitesAConfirmer({ id, ...d0 });
      if (manque.length) refus(`Compatibilité à confirmer avant le visa technique : ${manque.map((x) => `${x.code} (${x.ligne}) — ${x.raison}`).join(" ; ")}. Confirmez-la dans la fiche de la pièce.`);
    }
  }
  const apres = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = { id, ...s.data() };
    if (Number(request.data?.version) && Number(request.data.version) !== (d.version || 1)) refus("La demande a changé depuis votre lecture : rouvrez-la.");
    // Lot P1 : le visa technique (M. Boris Anoma) exige des fiches articles validées (annexe B : pas d'achat sur fiche provisoire)
    if (request.data?.decision === "valider" && d.statut === "a_valider" && (d.etape === 2 || (d.etape === 3 && !etapesDe(d).includes(2)))) {
      const ids = [...new Set((d.lignes || []).map((l) => l.articleId).filter(Boolean))];
      const fiches = await Promise.all(ids.map((x) => tx.get(db().doc(`mnt_articles/${x}`))));
      const bloquees = fiches.filter((f) => f.exists && FICHES_BLOQUANTES.includes(f.data().statut));
      if (bloquees.length) refus(`Fiche à remplacer dans la demande : ${bloquees.map((f) => `${f.data().code} (${f.data().designation})`).join(", ")}. Renvoyez la demande pour choisir une fiche active.`);
    }
    const n = metier(() => decider(d, { decision: ["valider", "refuser", "renvoyer"].includes(request.data?.decision) ? request.data.decision : "", u, note: request.data?.note, at: now }));
    const m = await tx.get(refMiroir);
    if (m.exists) tx.set(refMiroir, avecEtat(miroirApresDecision(m.data(), n, now)));
    const v = n.visas.at(-1);
    tx.update(ref, { statut: n.statut, etape: n.etape, visas: n.visas, ...(n.approuveeLe ? { approuveeLe: n.approuveeLe } : {}), majLe: now,
      histo: FieldValue.arrayUnion(histo(u, `${v.decision === "valider" ? "Validé" : v.decision === "refuser" ? "Refusé" : "Renvoyé pour correction"} : ${v.label}`, v.note),
        ...(fichesIncompletes.length ? [histo(u, "Fiche(s) de pièce à compléter dans le référentiel (visa non bloqué)", fichesIncompletes.join(" ; "))] : [])) });
    return n;
  });
  if (apres.statut === "a_valider") await prevenir(await valideurs(apres), { titre: `${prefixe(apres)}🧾 Demande d'achat à valider : ${libelleMateriel(apres)}`,
    corps: `${id} · ${ETAPES[apres.etape - 1].label}${apres.troisiemeAchat && apres.etape === 4 ? " · ⚠ ce dossier constituerait un 3e achat de la même pièce" : ""}`, tag: `pdr-${id}` }).catch(() => {});
  else {
    const msg = { approuvee: "✅ Achat autorisé par la Direction", refusee: "⛔ Demande refusée", renvoyee: "↩️ Demande renvoyée pour correction" }[apres.statut];
    await prevenir([apres.demandeur.uid], { titre: `${msg} : ${libelleMateriel(apres)}`, corps: `${id} · ${apres.visas.at(-1).note || ""}`, tag: `pdr-${id}` }).catch(() => {});
    if (apres.statut === "approuvee") await prevenir(await uidsRole(["CAISSE", "RAF"]), { titre: `💳 Achat de pièces autorisé : ${libelleMateriel(apres)}`, corps: `${id} · demande Caisse ${apres.caisseNum || ""}`, tag: `pdr-${id}-caisse` }).catch(() => {});
  }
  return { ok: true, statut: apres.statut };
}

/** Devis / proforma ajouté (demandeur, M. Boris Anoma, Mme Tano) avant la validation administrative */
async function joindreDevisPieces(request) {
  const u = utilisateur(request);
  const id = texte(request.data?.id, 30);
  const devis = piecesJointes(request.data?.devis);
  if (!devis.length) refus("Joindre le devis (PDF ou photo).");
  const ref = db().doc(`mnt_demandes/${id}`);
  const refMiroir = db().doc(`demandes/${idMiroir(id)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = s.data();
    if (!(d.demandeur.uid === u.uid || ["TECH", "RAF", "DG"].includes(u.roleCaisse) || u.support)) refus("Réservé au demandeur et aux valideurs.", "permission-denied");
    if (!["brouillon", "renvoyee", "a_valider"].includes(d.statut) || (d.statut === "a_valider" && d.etape > 3)) refus("Les devis se joignent avant la validation administrative.");
    const tous = [...(d.devis || []), ...devis];
    const m = await tx.get(refMiroir);
    tx.update(ref, { devis: tous, majLe: Date.now(), histo: FieldValue.arrayUnion(histo(u, "Devis joint", devis.map((x) => x.nom).join(", "))) });
    if (m.exists) tx.update(refMiroir, { proformas: tous.map((p, i) => ({ ...p, retenue: i === 0 })), sansProforma: false, motifSansProforma: "", updatedAt: Date.now() });
  });
  return { ok: true };
}

/** Annulation : le demandeur avant l'accord final ; RAF / Direction / support tant que rien n'est payé */
async function annulerDemandePieces(request) {
  const u = utilisateur(request);
  const id = texte(request.data?.id, 30);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de l'annulation.");
  const ref = db().doc(`mnt_demandes/${id}`);
  const refMiroir = db().doc(`demandes/${idMiroir(id)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = { id, ...s.data() };
    const gestion = ["RAF", "DG"].includes(u.roleCaisse) || u.support;
    if (d.paiement) refus("Achat déjà payé : l'annulation se traite dans la Caisse.");
    if (!(gestion || (d.demandeur.uid === u.uid && ["brouillon", "a_valider", "renvoyee"].includes(d.statut)))) refus("Annulation réservée au demandeur (avant l'accord final), à la RAF et à la Direction.", "permission-denied");
    if (["annulee", "refusee", "cloturee"].includes(d.statut)) refus("Demande déjà close.");
    const n = { ...d, statut: "annulee", annulation: { at: Date.now(), par: signature(u), motif } };
    const m = await tx.get(refMiroir);
    tx.update(ref, { statut: "annulee", annulation: n.annulation, majLe: Date.now(), histo: FieldValue.arrayUnion(histo(u, "Annulée", motif)) });
    if (m.exists) tx.set(refMiroir, avecEtat(miroirApresDecision(m.data(), n, Date.now())));
  });
  return { ok: true };
}

/** Expédition (Caisse / Achats, responsable technique) : transporteur, référence, arrivée prévue */
async function marquerLivraisonPieces(request) {
  const u = utilisateur(request);
  if (!(["CAISSE", "RAF", "DG", "TECH"].includes(u.roleCaisse) || u.support)) refus("Réservé à la Caisse / Achats et au responsable technique.", "permission-denied");
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const s = await ref.get();
  if (!s.exists) refus("Demande introuvable.", "not-found");
  if (!["approuvee", "commandee"].includes(s.data().statut)) refus("La demande n'est pas encore commandée.");
  const livraison = { at: Date.now(), par: signature(u), transporteur: texte(request.data?.transporteur, 120), reference: texte(request.data?.reference, 80), arriveePrevue: texte(request.data?.arriveePrevue, 10) };
  await ref.update({ statut: "en_livraison", livraison, majLe: Date.now(), histo: FieldValue.arrayUnion(histo(u, "En livraison", `${livraison.transporteur} ${livraison.reference}`.trim())) });
  return { ok: true };
}

/** Article de stock du site pour une pièce (créé s'il n'existe pas) */
async function articleStock(tx, site, l) {
  const q = await tx.get(db().collection("stock").where("site", "==", site));
  const k = norm(l.designation);
  const a = q.docs.find((x) => norm(x.data().part) === k);
  return a ? { ref: a.ref, data: a.data() } : null;
}

/**
 * Réception sur site par une personne habilitée (superviseur du site, responsable Maintenance ; pas le demandeur) :
 * quantités conformes entrées en stock du site, non conformes en anomalie, BL et photo ; saisie « pièce reçue » sans
 * montant (l'achat est déjà dans la Caisse) pour le journal des mouvements.
 */
async function receptionnerPieces(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const d0 = (await ref.get()).data();
  if (!d0) refus("Demande introuvable.", "not-found");
  const habilite = u.support || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid) || peutEcrireSur(u, cfg, d0.site || HORS_SITE);
  if (!habilite) refus("Réception réservée au superviseur du site et au responsable Maintenance.", "permission-denied");
  const photo = piecesJointes(request.data?.photo ? [request.data.photo] : [])[0] || null;
  const now = Date.now();
  const lignesRecues = (Array.isArray(request.data?.lignes) ? request.data.lignes : []).map((x) => ({ index: Number(x.index), conforme: Number(x.conforme) || 0, nonConforme: Number(x.nonConforme) || 0, motif: texte(x.motif, 200) }));
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const d = { id, ...s.data() };
    const n = metier(() => recevoir(d, { lignes: lignesRecues, bl: request.data?.bl, photo, par: signature(u), at: now, observation: request.data?.observation }));
    // Les pneus n'entrent pas dans le stock des pièces : ils s'enregistrent un par un dans le registre Pneumatiques
    const pneus = lignesRecues.filter((x) => x.conforme > 0 && estPneu(d.lignes[x.index]?.designation, d.lignes[x.index]?.famille));
    const articles = await Promise.all(lignesRecues.filter((x) => x.conforme > 0 && !pneus.includes(x)).map(async (x) => ({ x, a: await articleStock(tx, d.site, d.lignes[x.index]) })));
    // Pneus reçus : un lot « séries à compléter » par ligne, sur le site de la demande (les fiches naissent avec leur n° de série)
    const lots = [];
    for (const x of pneus) {
      const l = d.lignes[x.index];
      lots.push(await preparerLot(tx, { site: d.site, qte: x.conforme, marque: (l.marque || "").toUpperCase(), dim: l.ref || l.designation, qual: "Neuf", fournisseur: l.fournisseur || "",
        fact: texte(request.data?.bl, 60), pu: l.pu || 0, date: new Date(now).toISOString().slice(0, 10), note: `${l.designation} · demande ${id}` }, { origine: "demande", par: signature(u), extra: { pdr: id, ligne: x.index } }));
    }
    lots.forEach((p) => p.ecrire());
    for (const { x, a } of articles) {
      const l = d.lignes[x.index];
      if (a) tx.update(a.ref, { quantity: FieldValue.increment(x.conforme), updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp() });
      else tx.set(db().collection("stock").doc(), { part: l.designation, site: d.site, quantity: x.conforme, prix_unitaire: l.pu || null, emplacement: "", ref: l.ref, updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp(), origine: "demande_pieces" });
      tx.set(db().collection("entries").doc(), { ts: Timestamp.fromMillis(now), type: "piece_recue", maintenancier: u.nom, statut: "termine", site: d.site, piece: l.designation, quantite: x.conforme,
        camion: materielsDe(d).join(", "), montant: null, prix_unitaire: l.pu || null, fournisseur: l.fournisseur, origine: "demande_pieces", pdr: id, description: `Réception ${id} · BL ${texte(request.data?.bl, 60)}` });
    }
    if (pneus.length) n.receptions.at(-1).pneusAEnregistrer = pneus.map((x, k) => ({ ligne: x.index, quantite: x.conforme, lot: lots[k].lot.num }));
    tx.update(ref, { lignes: n.lignes, receptions: n.receptions, statut: n.statut, ...(n.recueLe ? { recueLe: n.recueLe } : {}), majLe: now, ...(pneus.length ? { pneusAEnregistrer: true } : {}),
      histo: FieldValue.arrayUnion(histo(u, n.statut === "recue" ? "Réception complète" : "Réception partielle", `BL ${texte(request.data?.bl, 60)}${n.receptions.at(-1).anomalies.length ? " · anomalie(s)" : ""}`)) });
  });
  await prevenir([d0.demandeur.uid], { titre: `📦 Pièces reçues : ${libelleMateriel(d0)}`, corps: `${id} · BL ${texte(request.data?.bl, 60)}`, tag: `pdr-${id}-rec` }).catch(() => {});
  return { ok: true };
}

/** Montage d'une pièce reçue (technicien, bon de travail) : sortie du stock et saisie « pièce changée » ; clôture automatique */
async function monterPiece(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = { id, ...s.data() };
    if (!(u.support || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid) || peutEcrireSur(u, cfg, d.site || HORS_SITE) || d.demandeur.uid === u.uid)) refus("Montage déclaré par le site (superviseur, demandeur) ou le responsable Maintenance.", "permission-denied");
    const index = Number(request.data?.index);
    // Lot P4 (§9 « Sortie / pose ») : date, compteur, matériel (ventilation), n° de série, garantie, pièce déposée, essai
    const pose = nettoyerPose({ ...(request.data?.pose || {}), ticket: d.ticket?.id || d.lien || null });
    if (request.data?.pose) { const pb = controlerPose(pose); if (pb.length) refus(pb[0]); }
    const n = metier(() => monter(d, { index, qte: request.data?.qte, technicien: request.data?.technicien, ot: request.data?.ot, at: now, par: signature(u), pose }));
    const l = d.lignes[index]; const q = Number(request.data.qte);
    const cible = pose.immat || d.immat;
    const pneu = estPneu(l.designation, l.famille);
    const a = pneu ? null : await articleStock(tx, d.site, l);
    if (a) tx.update(a.ref, { quantity: FieldValue.increment(-q), updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp() });
    // Pneus : le montage se fait dans le registre Pneumatiques (position, n° de série) ; ici on trace seulement la demande
    if (!pneu) tx.set(db().collection("entries").doc(), { ts: Timestamp.fromMillis(now), type: "piece_changee", maintenancier: texte(request.data?.technicien, 80) || u.nom, statut: "termine", site: d.site, camion: cible,
      ...(pose.compteur != null ? (pose.unite === "h" ? { heures: pose.compteur } : { km: pose.compteur }) : {}), ...(pose.deposee?.etat ? { ancienne_piece: pose.deposee.etat } : {}),
      piece: l.designation, quantite: q, provenance: "demande_pieces", validation: "validee", validatedBy: u.nom, validatedAt: new Date(now).toISOString(), ot_numero: texte(request.data?.ot, 30) || null,
      stockId: a?.ref.id || null, pdr: id, ticket_lie: d.ticket?.id || d.lien || null, montant: null, description: `Montage ${id}` });
    const cloture = peutCloturer(n);
    tx.update(ref, { lignes: n.lignes, statut: cloture ? "cloturee" : n.statut, ...(n.monteeLe ? { monteeLe: n.monteeLe } : {}), ...(cloture ? { clotureeLe: now } : {}), majLe: now,
      histo: FieldValue.arrayUnion(histo(u, `Monté : ${q} × ${l.designation}`, `${texte(request.data?.technicien, 80)}${request.data?.ot ? ` · ${texte(request.data.ot, 30)}` : ""}`)) });
  });
  return { ok: true };
}

/**
 * Lot P3 — changement du ticket lié (ou du motif sans ticket) : le demandeur tant que la demande n'est pas approuvée,
 * M. Boris Anoma, le responsable Maintenance, la Direction ou le support ensuite ; motif obligatoire dès la soumission ;
 * l'ancien lien reste dans l'historique (`liaisons` : ancienne et nouvelle valeur, auteur, motif). Demande Caisse suivie.
 */
async function lierTicketDemande(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const id = texte(request.data?.id, 30);
  const ticket = await lireTicket(request.data?.ticketId);
  const motifSansTicket = ticket ? null : nettoyerMotifSansTicket(request.data?.motifSansTicket);
  const justificationDivergence = texte(request.data?.justificationDivergence, 300);
  const motif = texte(request.data?.motif, 300);
  const ref = db().doc(`mnt_demandes/${id}`);
  const refMiroir = db().doc(`demandes/${idMiroir(id)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = s.data();
    const m = await tx.get(refMiroir);
    const valideur = u.support || ["TECH", "DG"].includes(u.roleCaisse) || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid);
    // Demande clôturée : seul un valideur corrige encore le lien (reclassement entretien / panne des bilans, 04/11/2026)
    if (["annulee", "refusee"].includes(d.statut) || (d.statut === "cloturee" && !valideur)) refus("Demande close : le lien ne se modifie plus.");
    const demandeur = d.demandeur?.uid === u.uid && ["brouillon", "renvoyee", "a_valider"].includes(d.statut);
    if (!valideur && !demandeur) refus("Le lien se corrige par le demandeur (avant l'accord), M. Boris Anoma, le responsable Maintenance ou la Direction.", "permission-denied");
    if (d.statut !== "brouillon" && motif.length < 4) refus("Indiquer le motif de la correction du lien.");
    if (!ticket && !motifSansTicket) refus("Choisir le ticket, ou le motif sans ticket.");
    if (motifSansTicket?.code === "autre" && motifSansTicket.precision.length < 4) refus("Préciser le motif sans ticket.");
    if (ticket && divergencesTicket(ticket, d).length && justificationDivergence.length < 4) refus(`${divergencesTicket(ticket, d)[0]} : justifier l'écart.`);
    const apres = { ticket, motifSansTicket };
    // Entretien ≠ panne (04/11/2026) : l'origine suit le nouveau lien (reclassement en entretien, ou en panne)
    const origine = origineApresLien(d.origine, ticket, motifSansTicket);
    tx.update(ref, { ticket, lien: ticket?.id || null, motifSansTicket, justificationDivergence: ticket ? justificationDivergence : "", majLe: Date.now(),
      ...(origine !== (d.origine || "") ? { origine } : {}),
      liaisons: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), avant: libelleLien(d), apres: libelleLien(apres), motif }),
      histo: FieldValue.arrayUnion(histo(u, `Lien corrigé : ${libelleLien(apres)}${origine !== (d.origine || "") ? ` · origine : ${origine}` : ""}`, motif)) });
    if (m.exists) tx.update(refMiroir, { "origine.ot": ticket?.numero || "", "origine.ticket": ticket?.numero || null, updatedAt: Date.now() });
  });
  return { ok: true };
}

/**
 * Annexe B — régularisation d'une demande urgente incomplète : photo(s) et référence ajoutées aux lignes, sans refaire
 * les visas déjà donnés (tracé dans l'historique). Demandeur, superviseur désigné, M. Boris Anoma, responsable
 * Maintenance, Direction, support.
 */
async function regulariserLignesPieces(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const saisies = (Array.isArray(request.data?.lignes) ? request.data.lignes : []).slice(0, 40);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = { id, ...s.data() };
    if (["cloturee", "annulee", "refusee"].includes(d.statut)) refus("Demande close.");
    const autorise = u.support || d.demandeur?.uid === u.uid || d.superviseur?.uid === u.uid || ["TECH", "DG"].includes(u.roleCaisse) || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid);
    if (!autorise) refus("Régularisation réservée au demandeur, au superviseur valideur et à la Maintenance.", "permission-denied");
    const notes = [];
    const lignes = d.lignes.map((l, i) => {
      const r = saisies.find((x) => Number(x.index) === i);
      if (!r) return l;
      const ref2 = texte(r.ref, 60).toUpperCase();
      const photos = piecesJointes(r.photos);
      if (ref2 && ref2 !== l.ref) notes.push(`ligne ${i + 1} : référence ${ref2}`);
      if (photos.length) notes.push(`ligne ${i + 1} : ${photos.length} photo(s)`);
      return { ...l, ref: ref2 || l.ref, photos: [...(l.photos || []), ...photos].slice(0, 6) };
    });
    if (!notes.length) refus("Rien à régulariser : ajouter une photo ou une référence.");
    const reste = lignesARegulariser({ ...d, lignes }, Date.now());
    tx.update(ref, { lignes, majLe: Date.now(), ...(reste.length ? {} : { incomplet: false, regulariseeLe: Date.now(), regulariseePar: signature(u) }),
      histo: FieldValue.arrayUnion(histo(u, reste.length ? "Régularisation partielle (urgence)" : "Demande régularisée (urgence)", notes.join(" ; "))) });
    return { ok: true, reste: reste.length };
  });
}

// ---------------------------------------------------------------- Lot P4 : écarts, défaillances, transferts, alertes, réglages
const estMaintenanceResp = (u, cfg) => u.support || u.roleMaintenance === "responsable" || ["TECH", "DG"].includes(u.roleCaisse) || cfg.maintenance.some((x) => x.uid === u.uid);
/** Statut recalculé après un écart traité (quantité abandonnée) : reçue / montée / clôturée */
function statutApresEcart(n) {
  const recue = n.lignes.every((l) => l.recue + (l.abandonnee || 0) >= l.qte);
  const montee = n.lignes.every((l) => l.montee + (l.abandonnee || 0) >= l.qte);
  let statut = n.statut;
  if (montee && ["recue", "recue_partielle", "montee"].includes(n.statut)) statut = "montee";
  else if (recue && n.statut === "recue_partielle") statut = "recue";
  return peutCloturer({ ...n, statut }) ? "cloturee" : statut;
}
/** Traitement d'un écart de réception (non conforme) : remplacement attendu, avoir ou abandon — RAF, Direction, Maintenance */
async function traiterEcartPieces(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!(estMaintenanceResp(u, cfg) || u.roleCaisse === "RAF")) refus("Réservé à la Maintenance (responsable, M. Boris Anoma), à la RAF et à la Direction.", "permission-denied");
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = { id, ...s.data() };
    const n = metier(() => traiterEcart(d, { reception: Number(request.data?.reception), anomalie: Number(request.data?.anomalie), decision: request.data?.decision, note: request.data?.note, par: signature(u), at: now }));
    const statut = statutApresEcart(n);
    const a = n.receptions[Number(request.data.reception)].anomalies[Number(request.data.anomalie)];
    tx.update(ref, { receptions: n.receptions, lignes: n.lignes, statut, ...(statut === "cloturee" ? { clotureeLe: now } : {}), majLe: now,
      histo: FieldValue.arrayUnion(histo(u, `Écart traité : ${a.quantite} × ${d.lignes[a.ligne]?.designation} — ${a.decision}`, a.note)) });
    return { ok: true, statut };
  });
}
/** Défaillance d'une pièce posée (garantie, retrait, retour fournisseur, réclamation) */
async function declarerDefaillancePiece(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const id = texte(request.data?.id, 30);
  const ref = db().doc(`mnt_demandes/${id}`);
  const v = nettoyerDefaillance(request.data?.defaillance);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || v.description.length < 4) refus("Indiquer la date et la description de la défaillance.");
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = s.data();
    if (!(estMaintenanceResp(u, cfg) || peutEcrireSur(u, cfg, d.site || HORS_SITE))) refus("Réservé au site et à la Maintenance.", "permission-denied");
    const [i, k] = [Number(request.data?.ligne), Number(request.data?.montage)];
    const m = d.lignes?.[i]?.montages?.[k];
    if (!m) refus("Pose introuvable.", "not-found");
    const lignes = d.lignes.map((l, x) => (x !== i ? l : { ...l, montages: l.montages.map((y, z) => (z !== k ? y : { ...y, defaillance: { ...v, par: signature(u), at: Date.now() } })) }));
    tx.update(ref, { lignes, majLe: Date.now(), histo: FieldValue.arrayUnion(histo(u, `Défaillance déclarée : ${d.lignes[i].designation} (${m.immat || d.immat})`, `${v.description}${v.retourFournisseur ? " · retour fournisseur" : ""}${v.reclamation ? ` · ${v.reclamation}` : ""}`)) });
    return { ok: true };
  });
}
/**
 * Transfert de stock entre sites (§10 « Stock disponible » : proposer un transfert) : jamais plus que le disponible
 * (quantité − réservé), mouvement signé `mnt_mouvements` (origine, destination, motif, demande, ticket).
 */
async function transfererStock(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const stockId = texte(request.data?.stockId, 60);
  const versSite = texte(request.data?.versSite, 60);
  const quantite = Number(request.data?.quantite);
  const motif = texte(request.data?.motif, 300);
  const demande = texte(request.data?.demande, 30) || null;
  const demandes = (await db().collection("mnt_demandes").get()).docs.map((x) => ({ id: x.id, ...x.data() }));
  const refSrc = db().doc(`stock/${stockId}`);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(refSrc);
    if (!s.exists) refus("Article de stock introuvable.", "not-found");
    const a = { id: s.id, ...s.data() };
    if (!(estMaintenanceResp(u, cfg) || (peutEcrireSur(u, cfg, a.site || HORS_SITE) && peutEcrireSur(u, cfg, versSite)))) refus("Transfert réservé aux superviseurs et à la Maintenance.", "permission-denied");
    const dispo = disponibilites([a], demandes, { designation: a.part, ref: a.ref })[0]?.disponible ?? 0;
    const pb = controlerTransfert({ quantite, versSite, motif }, a, dispo);
    if (pb.length) refus(pb[0]);
    const dest = await tx.get(db().collection("stock").where("site", "==", versSite));
    const cible = dest.docs.find((x) => (a.ref && norm(x.data().ref) === norm(a.ref)) || norm(x.data().part) === norm(a.part));
    const now = Date.now();
    tx.update(refSrc, { quantity: FieldValue.increment(-quantite), updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp() });
    const refDest = cible ? cible.ref : db().collection("stock").doc();
    if (cible) tx.update(refDest, { quantity: FieldValue.increment(quantite), updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp() });
    else tx.set(refDest, { part: a.part, ref: a.ref || "", site: versSite, quantity: quantite, prix_unitaire: a.prix_unitaire ?? null, emplacement: "", categorie: a.categorie || "", articleId: a.articleId || null,
      updatedBy: u.nom, updatedAt: FieldValue.serverTimestamp(), origine: "transfert" });
    tx.set(db().collection("mnt_mouvements").doc(), { type: "transfert", at: now, par: signature(u), de: a.site, vers: versSite, part: a.part, ref: a.ref || "", articleId: a.articleId || null,
      quantite, prixUnitaire: a.prix_unitaire ?? null, motif, demande, stockSource: a.id, stockDestination: refDest.id });
    return { ok: true };
  });
}
/** Alerte « 3e achat » prise en charge par la Direction (décision et note gardées) */
async function traiterAlerteAchat(request) {
  const u = utilisateur(request);
  if (!(u.support || u.roleCaisse === "DG")) refus("Réservé à la Direction.", "permission-denied");
  const note = texte(request.data?.note, 300);
  if (note.length < 4) refus("Indiquer la décision (enquête, fournisseur à changer, pièce à surveiller…).");
  const ref = db().doc(`mnt_alertes_reachat/${texte(request.data?.id, 120)}`);
  if (!(await ref.get()).exists) refus("Alerte introuvable.", "not-found");
  await ref.update({ traitee: true, traiteePar: signature(u), traiteeLe: Date.now(), decision: note });
  return { ok: true };
}
/** Réglages de la règle du 3e achat et des poses rapprochées (Direction, support) */
async function enregistrerConfigAchats(request) {
  const u = utilisateur(request);
  if (!(u.support || u.roleCaisse === "DG")) refus("Réservé à la Direction.", "permission-denied");
  const c = fusionnerConfigAchats(request.data);
  await db().doc("mnt_config/achats").set({ ...c, majLe: Date.now(), majPar: signature(u) });
  return { ok: true, ...c };
}

export const COMMANDES_PIECES = {
  enregistrerDemandePieces, soumettreDemandePieces, deciderDemandePieces, joindreDevisPieces, annulerDemandePieces, marquerLivraisonPieces, receptionnerPieces, monterPiece, lierTicketDemande, regulariserLignesPieces, traiterEcartPieces, declarerDefaillancePiece, transfererStock, traiterAlerteAchat, enregistrerConfigAchats,
};

// ---------------------------------------------------------------- Retour de la Caisse (paiement, refus, annulation)
/**
 * La Caisse reste maître de l'achat : le paiement de la demande miroir fait passer la demande « commandée » (et
 * clôturée si tout est déjà monté) ; un refus ou une annulation décidés dans la Caisse sont recopiés.
 */
export const onDemandeMiroirEcrite = onDocumentWritten({ document: "demandes/{id}", region: "europe-west1" }, async (event) => {
  if (!String(event.params.id).startsWith("pdr-")) return;
  const avant = event.data?.before?.data(); const m = event.data?.after?.data();
  if (!m?.origine?.pdr) return;
  const ref = db().doc(`mnt_demandes/${m.origine.pdr}`);
  const s = await ref.get();
  if (!s.exists) return;
  const d = s.data();
  const maj = {};
  if (m.paiement && !avant?.paiement && !d.paiement) {
    maj.paiement = { at: m.paiement.at || Date.now(), mode: m.paiement.mode || m.mode || "", ref: m.paiement.ref || "", par: m.paiement.par || null, num: m.num };
    if (["approuvee"].includes(d.statut)) maj.statut = estPrestation(d) ? "cloturee" : "commandee";
    if (maj.statut === "cloturee") maj.clotureeLe = Date.now();
    if (d.statut === "montee") { maj.statut = "cloturee"; maj.clotureeLe = Date.now(); }
    maj.commandeeLe = maj.paiement.at;
  }
  // Pièce justificative jointe dans la Caisse ou depuis la Maintenance : résumé recopié (affichage dans la fiche)
  const j = m.justificatif ? { at: m.justificatif.at || null, par: m.justificatif.by || null, nature: m.justificatif.nature || null,
    sansRecu: m.justificatif.sansRecu === true, validation: m.justificatif.validation || null, motif: m.justificatif.motif || "",
    photo: m.justificatif.photo ? { url: m.justificatif.photo.url, pdf: m.justificatif.photo.pdf === true, nom: m.justificatif.photo.nom || "" } : null, note: m.justificatif.note || "" } : null;
  if (JSON.stringify(j) !== JSON.stringify(d.justificatif ?? null)) maj.justificatif = j;
  if (m.statut === "refuse" && avant?.statut !== "refuse" && !["refusee", "annulee"].includes(d.statut)) Object.assign(maj, { statut: "refusee", refusCaisse: m.refus || null });
  if (m.statut === "annule" && avant?.statut !== "annule" && !["refusee", "annulee"].includes(d.statut)) Object.assign(maj, { statut: "annulee", annulation: m.annulation || null });
  if (!Object.keys(maj).length) return;
  if (maj.paiement) await alerteTroisiemeAchat({ id: m.origine.pdr, ...d, ...maj }).catch((e) => console.error("3e achat :", e.message));
  const action = maj.statut === "commandee" || maj.paiement ? `Payé dans la Caisse (${m.num})` : maj.statut ? `Caisse : ${maj.statut}`
    : j ? (j.sansRecu ? `Sans reçu : ${j.validation === "validee" ? "validé par la Direction" : "validation de la Direction attendue"}` : `Pièce justificative jointe : ${NATURES_JUSTIFICATIF[j.nature] || "document"}`)
    : "Pièce justificative à joindre de nouveau";
  await ref.update({ ...maj, majLe: Date.now(), histo: FieldValue.arrayUnion({ at: Date.now(), par: { uid: null, nom: "Caisse" }, action, note: "" }) });
});

/**
 * Avenant V94 (§4.3, T06) : notification à la Direction générale dès le 3e achat payé d'une même référence (historique
 * cumulé de l'entreprise), puis signal « réachat récurrent » pour les suivants. Une alerte par pièce et par rang
 * (`mnt_alertes_reachat`), jamais doublée par la réception ni par les paiements successifs d'une même demande.
 */
export async function alerteTroisiemeAchat(d) {
  const achats = await historiqueAchats();
  const cfg = await lireConfigAchats();
  const now = Date.now();
  const avecCelleCi = [...achats.filter((x) => x.id !== d.id), d];
  let n = 0;
  for (const l of d.lignes || []) {
    // Lot P4 : périmètre et période paramétrés (par défaut même pièce, même matériel, 12 mois)
    const prec = achatsDeLaPiece(l, avecCelleCi).filter((a) => dansPerimetre(a, d, cfg, now));
    const rang = prec.length;
    if (rang < 3) continue;
    const ref = db().doc(`mnt_alertes_reachat/${cleAlerteAchat(l, d, cfg, rang)}`);
    try { await ref.create({ cle: clePiece(l), designation: l.designation, ref: l.ref || "", rang, demande: d.id, immat: d.immat || "", site: d.site || "", perimetre: cfg.perimetre, mois: cfg.mois,
      at: now, achats: prec.slice(0, 10), traitee: false }); } catch { continue; }
    const s = prec.slice(0, 3).map((a) => `${jourIso(a.at)} ${a.site} ${a.immat} (${a.num})`).join(" ; ");
    await prevenir(await uidsRole(["DG"]), { titre: rang === 3 ? `⚠️ 3e achat : ${l.designation}` : `⚠️ Réachat récurrent (${rang}e) : ${l.designation}`, corps: `${l.ref || ""} · ${s}`.trim(), tag: `reachat-${clePiece(l)}-${rang}` }).catch(() => {});
    n++;
  }
  return n;
}
