// =============================================================
// Module Maintenance V5 — lot M1 : état du parc, journal quotidien, remise en service, preuves photo (cahier intégral
// V5.0 du 17/10/2026). Logique pure : shared/maintenance/etats.js.
//
// Collections (écrites uniquement ici) :
//   mnt_parc/{cle}            état principal courant d'un matériel (cle = immatriculation normalisée) : site (repris des
//                             affectations des Opérations), etat, depuis, motif, episode, retour (attestations),
//                             confirmeLe, panneActive, creneauOps
//   mnt_historique/{id}       changements d'état (de, vers, heure réelle, heure serveur, source, auteur, motif)
//   mnt_episodes/{id}         épisodes d'immobilisation clos
//   mnt_journaux/{site}_{date} journal quotidien signé (lignes, équipe, récapitulatif), versions conservées
//   mnt_activite/{id}         événements métier pour l'activité de saisie sur 24 h (jamais l'ouverture d'une page)
//   mnt_photos/{entree}       suivi des preuves photo : t0, relances, escalade rouge, régularisation
// La Maintenance est la seule source de l'état technique (réponse de David du 17/10/2026) : chaque indisponibilité est
// recopiée en créneau dans ops_etats_camions (source « maintenance ») pour la planification des Opérations.
// =============================================================
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  ETATS, ETAT_OPERATIONS, appliquerEtat, attesterRetour, cleMateriel, controlerJournal, recapJournal, estIndisponible, dureeImmobilisation,
  TYPES_A_PHOTO, SEUIL_PHOTO_H, statutPhotos, jourDe,
} from "./shared/maintenance/etats.js";
import { fusionnerConfigOps, peutEcrireSur, cleVehiculeOps, HORS_SITE } from "./shared/operations/index.js";
import { etapeCycle, intervenantsDe, otSuivant, ORIGINES_PANNE } from "./shared/maintenance/cycle.js";
import { TYPES_TICKET, cleCompteurTicket, formatTicket } from "./shared/maintenance/tickets.js";
import { GRAVITES } from "./shared/maintenance/etats.js";
import { couperAuMot } from "./shared/texte.js";

const db = () => getFirestore();
class ErreurMnt extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurMnt(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const HEURE = 3600000;
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
/** Responsable Maintenance : rôle Maintenance « responsable » ou désigné dans les Opérations (tickets) */
const estResponsableMaintenance = (u, cfg) => u.support || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid);
/** Saisie pour un site : superviseur du site (Opérations), responsable / coordinateur des opérations, responsable Maintenance */
const peutSaisirSite = (u, cfg, site) => u.support || estResponsableMaintenance(u, cfg) || peutEcrireSur(u, cfg, site || HORS_SITE);

async function prevenir(uids, message, url = "/") {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url }, "maintenance");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url, tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
async function uidsDG() {
  const s = await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}
async function uidsResponsablesMaintenance(cfg) {
  const s = await db().collection("utilisateurs").where("roleMaintenance", "==", "responsable").get();
  return [...s.docs.filter((d) => d.data().actif !== false).map((d) => d.id), ...cfg.maintenance.map((x) => x.uid)];
}
/** Opérations d'un site : superviseurs du site, responsables, coordinateurs */
const operationsDuSite = (cfg, site) => [...cfg.superviseurs.filter((x) => (site === HORS_SITE ? x.horsSite : x.sites.includes(site))).map((x) => x.uid),
  ...cfg.responsables.map((x) => x.uid), ...cfg.coordinateurs.map((x) => x.uid)];
const superviseursDuSite = (cfg, site) => cfg.superviseurs.filter((x) => (site === HORS_SITE ? x.horsSite : x.sites.includes(site))).map((x) => x.uid);

function activite(tx, { site, nature, materiel = null, cle, at = Date.now(), par = null }) {
  const ref = db().doc(`mnt_activite/${String(cle).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 140)}`);
  const ligne = { site: site || "Non affecté", nature, materiel, at, cle, ...(par ? { par } : {}) };
  return tx ? tx.set(ref, ligne) : ref.set(ligne);
}

// ---------------------------------------------------------------- Changement d'état (transaction unique)
/**
 * Applique un changement d'état à un matériel : état courant, historique, épisode, créneau miroir dans les Opérations
 * (fermeture du précédent, ouverture du nouveau), puis notification (Opérations + DG) après validation.
 */
export async function changerEtat(immat, demande) {
  const cle = cleMateriel(immat);
  if (!cle) refus("Immatriculation manquante.");
  const ref = db().doc(`mnt_parc/${cle}`);
  const res = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const m = s.exists ? s.data() : { cle, immat: String(immat).toUpperCase(), site: demande.site || null, etat: "a_confirmer" };
    let r;
    try { r = demande.retour ? attesterRetour(m, demande.retour) : appliquerEtat(m, demande); } catch (e) { refus(e.message); }
    const apres = { ...r.materiel, cle, immat: m.immat || String(immat).toUpperCase(), majLe: Date.now(), ...(demande.panneActive !== undefined ? { panneActive: demande.panneActive } : {}) };
    if (r.evenement) {
      // Créneau miroir dans les Opérations : celui de la Maintenance se ferme à chaque changement d'état
      if (m.creneauOps) tx.update(db().doc(`ops_etats_camions/${m.creneauOps}`), { fin: r.evenement.effectifLe, finPar: r.evenement.par || null });
      const etatOps = ETAT_OPERATIONS[apres.etat];
      if (etatOps) {
        const refC = db().collection("ops_etats_camions").doc();
        tx.set(refC, { cle: cleVehiculeOps(apres.immat), immat: apres.immat, contexte: apres.site || HORS_SITE, etat: etatOps, debut: r.evenement.effectifLe, fin: null,
          motif: `${ETATS[apres.etat].nom}${apres.motif ? ` — ${apres.motif}` : ""}`, source: "maintenance", entreeMaintenance: apres.panneActive || null, par: r.evenement.par || null, at: Date.now() });
        apres.creneauOps = refC.id;
      } else apres.creneauOps = null;
      tx.set(db().collection("mnt_historique").doc(), { cle, immat: apres.immat, site: apres.site || null, ...r.evenement, enregistreLe: Date.now(), sourceId: demande.sourceId || null });
    }
    if (r.episodeClos) tx.set(db().doc(`mnt_episodes/${r.episodeClos.id || `${cle}_${r.episodeClos.debut}`}`), { cle, immat: apres.immat, site: apres.site || null, ...r.episodeClos });
    tx.set(ref, apres);
    return { avant: m, apres, notification: r.notification || (r.termine ? "retour" : null), termine: r.termine };
  });
  if (res.notification) await notifierEtat(res).catch((e) => console.error("Notification état :", e));
  await cycleApresEtat(res, demande).catch((e) => console.error("Cycle du ticket :", e.message));
  return res;
}

// ---------------------------------------------------------------- Ticket de panne unique (avenant V94, §2)
/** Ajoute une étape horodatée au ticket de panne (sans doublon d'une même étape à la même seconde) */
async function ajouterEtape(entreeId, etape, opts = {}) {
  if (!entreeId) return;
  await db().doc(`entries/${entreeId}`).update({ cycle: FieldValue.arrayUnion(etapeCycle(etape, { ...opts, at: Math.floor((opts.at ?? Date.now()) / 1000) * 1000 })) });
}
/** Étapes déduites des changements d'état du matériel */
async function cycleApresEtat({ avant, apres, termine }, demande) {
  const panne = apres.panneActive || avant.panneActive || apres.dernierePanne || avant.dernierePanne;
  if (!panne) return;
  if (demande.retour) {
    await ajouterEtape(panne, termine ? "cloture" : "controle", { par: demande.retour.par, note: demande.retour.note });
    if (termine) await db().doc(`mnt_parc/${apres.cle}`).update({ dernierePanne: null }).catch(() => {});
    return;
  }
  if (apres.etat === avant.etat) return;
  if (apres.etat === "attente_piece") await ajouterEtape(panne, "attente_pieces", { par: demande.par, note: demande.motif });
  else if (avant.etat === "attente_piece" && apres.etat === "panne") await ajouterEtape(panne, "intervention", { par: demande.par, note: demande.motif });
}
/** Numéro d'OT suivant de l'année (même format que la saisie de l'application) */
async function numeroOt(annee) {
  const debut = `OT-${annee}-`;
  const s = await db().collection("entries").where("ot_numero", ">=", debut).where("ot_numero", "<=", `${debut}\uf8ff`).get();
  const max = s.docs.map((d) => d.data().ot_numero).filter((n) => /^OT-\d{4}-\d+$/.test(n || "")).sort((a, b) => Number(a.split("-")[2]) - Number(b.split("-")[2])).at(-1);
  return otSuivant(max, annee);
}
/**
 * Lot P3 : numéro de ticket TYPE-AAAA-MM-NNNN (PAN, INC, ACC) attribué une seule fois, dans la même transaction que le
 * compteur du type et du mois de l'événement (compteurs/TK-PAN-2026-10) ; jamais réutilisé ni modifié.
 */
export async function numeroterTicket(ref, e) {
  if (!TYPES_TICKET[e?.type] || e.ticket_numero) return null;
  const at = (e.survenue_le && Date.parse(e.survenue_le)) || (e.ts?.toMillis?.() ?? Date.parse(e.ts)) || Date.now();
  const rc = db().doc(`compteurs/${cleCompteurTicket(e.type, at)}`);
  return db().runTransaction(async (tx) => {
    const [s, c] = [await tx.get(ref), await tx.get(rc)];
    if (!s.exists || s.data().ticket_numero || s.data().doublon_de) return null;
    const n = (c.data()?.n || 0) + 1;
    const numero = formatTicket(e.type, at, n);
    tx.set(rc, { n, at: FieldValue.serverTimestamp() });
    tx.update(ref, { ticket_numero: numero });
    return numero;
  });
}
/**
 * Nouveau ticket de panne, quel que soit le point d'entrée (saisie, journal, Opérations, Pointage) : un seul OT,
 * première étape « déclaration » ; sans maintenancier affecté, le ticket reste « affectation Maintenance en attente »
 * et le responsable Maintenance est sollicité (T01).
 */
async function ouvrirTicket(ref, id, e) {
  const at = (e.ts?.toMillis?.() ?? Date.parse(e.ts)) || Date.now();
  const maj = {};
  if (!e.ot_numero) maj.ot_numero = await numeroOt(new Date(at).getUTCFullYear());
  if (!(Array.isArray(e.cycle) && e.cycle.length)) {
    maj.cycle = [etapeCycle("declaration", { at, par: { uid: e.declarant?.uid || null, nom: e.declarant?.nom || e.maintenancier || "" }, note: ORIGINES_PANNE[e.origine] || ORIGINES_PANNE.maintenance })];
    if (intervenantsDe(e).length) maj.cycle.push(etapeCycle("affectation", { at, par: { nom: e.maintenancier || "" }, note: intervenantsDe(e).join(", ") }));
  }
  // Une panne active existe déjà pour ce matériel (PAN-04) : rattachée au ticket existant, pas de nouvelle sollicitation
  const actif = e.camion ? (await db().doc(`mnt_parc/${cleMateriel(e.camion)}`).get()).data()?.panneActive : null;
  if (actif && actif !== id) maj.doublon_de = actif;
  if (Object.keys(maj).length) await ref.update(maj);
  // Doublon rattaché au ticket existant : pas de nouveau numéro de ticket
  const numero = maj.doublon_de ? null : await numeroterTicket(ref, e).catch((er) => { console.error("Numéro de ticket :", er.message); return null; });
  if (!maj.doublon_de && !intervenantsDe(e).length && e.statut !== "termine") {
    const cfg = await lireCfgOps();
    await prevenir(await uidsResponsablesMaintenance(cfg), { titre: `🛠️ Panne à affecter : ${e.camion}`, corps: `${numero || maj.ot_numero || e.ot_numero || ""} · ${e.site || ""} · ${String(e.description || "").slice(0, 90)} (${ORIGINES_PANNE[e.origine] || "Maintenance"})`,
      tag: `mnt-affecter-${id}` }, "/").catch(() => {});
  }
}
/** Étapes saisies dans la Maintenance : affectation des maintenanciers, diagnostic, réparation terminée */
async function suivreTicket(id, avant, apres) {
  const par = { nom: apres.closed_by || apres.maj_par || apres.maintenancier || "" };
  if (JSON.stringify(intervenantsDe(avant)) !== JSON.stringify(intervenantsDe(apres)) && intervenantsDe(apres).length) {
    await ajouterEtape(id, "affectation", { par: { nom: apres.affecte_par || par.nom }, note: intervenantsDe(apres).join(", ") });
  }
  if (!avant.diagnostic?.at && apres.diagnostic?.at) await ajouterEtape(id, "diagnostic", { at: Date.parse(apres.diagnostic.at) || Date.now(), par: { nom: apres.diagnostic.par || "" } });
  if (avant.statut !== "termine" && apres.statut === "termine") await ajouterEtape(id, "reparation", { par: { nom: apres.closed_by || "" }, note: apres.resolution_note || "" });
}

async function notifierEtat({ apres, notification }) {
  const cfg = await lireCfgOps();
  const site = apres.site || HORS_SITE;
  const uids = [...operationsDuSite(cfg, site), ...(await uidsDG()), ...(notification === "retour" ? await uidsResponsablesMaintenance(cfg) : [])];
  const d = apres.episode?.debut ? dureeImmobilisation(apres.episode.debut) : null;
  const titre = notification === "retour" ? `✅ ${apres.immat} de nouveau opérationnel` : notification === "mise_a_jour" ? `🟠 ${apres.immat} : ${ETATS[apres.etat].nom}` : `🔴 ${apres.immat} indisponible : ${ETATS[apres.etat].nom}`;
  const corps = [site, d ? `J${d.jour}` : null, apres.motif || null].filter(Boolean).join(" · ");
  await prevenir(uids, { titre, corps, tag: `mnt-etat-${apres.cle}-${notification}-${apres.depuis}` }, "/?vue=dispo");
}

// ---------------------------------------------------------------- Commandes
/** Changement d'état hors journal (fiche panne → attente de pièce, entretien, lavage, arrêt, fin de lavage…) */
async function changerEtatMateriel(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const v = request.data || {};
  const m = (await db().doc(`mnt_parc/${cleMateriel(v.immat)}`).get()).data();
  if (!peutSaisirSite(u, cfg, m?.site || v.site)) refus("Réservé aux superviseurs du site, aux responsables des opérations et au responsable Maintenance.", "permission-denied");
  const at = v.at ? Date.parse(v.at) : Date.now();
  if (!Number.isFinite(at) || at > Date.now() + 5 * 60000) refus("Heure réelle invalide.");
  const motif = texte(v.motif);
  if (estIndisponible(v.etat) && motif.length < 3) refus("Indiquer le motif.");
  const r = await changerEtat(v.immat, { etat: texte(v.etat, 20), at, motif, source: "manuel", par: signature(u), site: m?.site || v.site || null });
  await activite(null, { site: r.apres.site, nature: "mise_a_jour", materiel: r.apres.cle, cle: `etat_${r.apres.cle}_${at}` });
  return { ok: true, etat: r.apres.etat };
}

/** Attestation de remise en service : superviseur du site et responsable Maintenance (deux personnes) */
async function attesterRemiseEnService(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const cle = cleMateriel(request.data?.immat);
  const m = (await db().doc(`mnt_parc/${cle}`).get()).data();
  if (!m) refus("Matériel introuvable.", "not-found");
  const role = request.data?.role === "responsable" ? "responsable" : "superviseur";
  if (role === "responsable" && !estResponsableMaintenance(u, cfg)) refus("Attestation réservée au responsable Maintenance.", "permission-denied");
  if (role === "superviseur" && !(u.support || peutEcrireSur(u, cfg, m.site || HORS_SITE))) refus("Attestation réservée au superviseur du site.", "permission-denied");
  const note = texte(request.data?.note);
  if (note.length < 3) refus("Indiquer l'essai ou le contrôle réalisé.");
  const r = await changerEtat(m.immat, { retour: { role, par: signature(u), at: Date.now(), note }, site: m.site });
  await activite(null, { site: m.site, nature: "mise_a_jour", materiel: cle, cle: `retour_${cle}_${role}_${Date.now()}` });
  if (!r.termine) {
    // Premier visa : l'autre partie est prévenue
    const autres = role === "superviseur" ? await uidsResponsablesMaintenance(cfg) : superviseursDuSite(cfg, m.site || HORS_SITE);
    await prevenir(autres, { titre: `🔧 ${m.immat} : remise en service à attester`, corps: `Premier visa (${role === "superviseur" ? "superviseur" : "responsable Maintenance"}) : ${u.nom}`, tag: `mnt-retour-${cle}` }, "/?vue=dispo").catch(() => {});
  }
  return { ok: true, termine: !!r.termine };
}

/**
 * Journal quotidien signé (§6) : chaque ligne confirmée (même état) ou changée (nouvel état + motif + heure), équipe du
 * jour, récapitulatif lu, signature. Une correction après signature crée une nouvelle version (l'ancienne est gardée).
 * Une ligne passée « en panne » crée le ticket de panne tout de suite (ou réutilise la panne active du matériel).
 */
async function signerJournal(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const v = request.data || {};
  const site = texte(v.site, 60); const date = texte(v.date, 10);
  if (!peutSaisirSite(u, cfg, site)) refus(`Vous n'êtes pas habilité(e) à saisir le journal de ${site}.`, "permission-denied");
  if (date > jourDe(Date.now())) refus("Le journal ne peut pas être daté de demain.");
  const lignes = (Array.isArray(v.lignes) ? v.lignes : []).slice(0, 300).map((l) => ({
    immat: texte(l.immat, 30).toUpperCase(), cle: cleMateriel(l.immat), ancien: texte(l.ancien, 20) || "a_confirmer",
    confirme: l.confirme === true ? true : l.confirme === false ? false : null, nouveau: l.confirme === false ? texte(l.nouveau, 20) : null,
    motif: texte(l.motif), heure: texte(l.heure, 30),
  }));
  const equipe = (Array.isArray(v.equipe) ? v.equipe : []).slice(0, 80).map((p) => ({ nom: texte(p.nom, 80), fonction: texte(p.fonction, 60),
    presence: ["present", "absent", "repos", "remplacant"].includes(p.presence) ? p.presence : "present", debut: texte(p.debut, 5), fin: texte(p.fin, 5) }));
  const j = { site, date, lignes, equipeConfirmee: v.equipeConfirmee === true, recapLu: v.recapLu === true };
  const pb = controlerJournal(j);
  if (pb.length) refus(pb[0]);
  if (!v.signature || String(v.signature).length > 120000) refus("Signer le journal.");
  // Matériels vraiment affectés au site (pas de matériel d'un autre site dans ce journal)
  const parc = (await db().collection("mnt_parc").where("site", "==", site).get()).docs.map((d) => d.data());
  const autresSites = lignes.filter((l) => !parc.some((m) => m.cle === l.cle));
  if (autresSites.length) refus(`${autresSites[0].immat} n'est pas affecté à ${site} : passez par l'affectation (Opérations) ou retirez-le.`);
  const ref = db().doc(`mnt_journaux/${site.replace(/[^A-Za-z0-9]/g, "_")}_${date}`);
  const avant = await ref.get();
  const motifCorrection = texte(v.motifCorrection);
  if (avant.exists && motifCorrection.length < 4) refus("Journal déjà signé : indiquer le motif de la correction (une nouvelle version sera créée).");
  const now = Date.now();
  const version = (avant.data()?.version || 0) + 1;
  const precedente = (await db().collection("mnt_journaux").where("site", "==", site).get()).docs.filter((d) => d.data().date < date).sort((a, b) => b.data().date.localeCompare(a.data().date));
  const doc = { site, date, version, superviseur: signature(u), lignes, equipe, recap: recapJournal(lignes), signature: v.signature, signeLe: now,
    precedent: precedente.length ? { id: precedente[0].id, date: precedente[0].data().date } : null, debutSaisie: Number(v.debutSaisie) || null,
    versions: avant.exists ? [...(avant.data().versions || []), { version: avant.data().version, signeLe: avant.data().signeLe, superviseur: avant.data().superviseur, lignes: avant.data().lignes, equipe: avant.data().equipe, motifCorrection }] : [] };
  await ref.set(doc);
  // Changements d'état (chaque ligne : sa propre transaction) ; pannes : ticket immédiat
  const pannes = [];
  for (const l of lignes) {
    if (l.confirme === true) {
      await db().doc(`mnt_parc/${l.cle}`).set({ confirmeLe: now, confirmePar: signature(u) }, { merge: true });
      continue;
    }
    const at = l.heure ? Date.parse(l.heure) : now;
    let panneActive;
    if (l.nouveau === "panne") {
      const m = parc.find((x) => x.cle === l.cle);
      panneActive = m?.panneActive || null;
      if (!panneActive) {
        const e = db().collection("entries").doc();
        await e.set({ ts: Timestamp.fromMillis(at), type: "panne", maintenancier: u.nom, camion: l.immat, site, description: l.motif, statut: "en_cours",
          closed_at: null, closed_by: null, resolution_note: null, duration_ms: null, origine: "journal", journal: ref.id, photoURL: null, t0: now, diagnostic_a_completer: true });
        panneActive = e.id;
        pannes.push({ immat: l.immat, id: e.id });
      }
    }
    try {
      await changerEtat(l.immat, { etat: l.nouveau, at: Number.isFinite(at) ? at : now, motif: l.motif, source: "journal", sourceId: ref.id, par: signature(u), site, ...(panneActive ? { panneActive } : {}) });
    } catch (e) { console.error(`Journal ${ref.id} : ${l.immat}`, e.message); }
  }
  const changees = lignes.filter((l) => l.confirme === false).length;
  await activite(null, { site, nature: changees ? "mise_a_jour" : "ras", cle: `journal_${ref.id}_v${version}` });
  return { ok: true, id: ref.id, version, pannes };
}

/** Parc de départ : matériels du registre (immatriculation, catégorie) ; l'état reste « à confirmer » */
async function initialiserParcMaintenance(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!(u.support || u.roleCaisse === "DG" || estResponsableMaintenance(u, cfg))) refus("Réservé à la Direction et au responsable Maintenance.", "permission-denied");
  const engins = (Array.isArray(request.data?.engins) ? request.data.engins : []).slice(0, 400);
  const affect = (await db().collection("ops_affectations").where("type", "==", "vehicule").get()).docs.map((d) => d.data()).filter((a) => a.statut === "actif");
  let crees = 0;
  for (const e of engins) {
    const cle = cleMateriel(e.immat);
    if (!cle) continue;
    const ref = db().doc(`mnt_parc/${cle}`);
    const s = await ref.get();
    const a = affect.find((x) => cleMateriel(x.nom) === cle);
    const base = { immat: texte(e.immat, 30).toUpperCase(), categorie: e.categorie === "engin" ? "engin" : e.categorie === "attelage" ? "attelage" : "camion",
      marque: texte(e.marque, 60), famille: texte(e.famille, 60), site: a?.contexte || s.data()?.site || null };
    if (s.exists) { await ref.set(base, { merge: true }); continue; }
    await ref.set({ cle, ...base, etat: "a_confirmer", depuis: Date.now(), motif: "", episode: null, retour: null, confirmeLe: null, panneActive: null, creneauOps: null, majLe: Date.now() });
    crees++;
  }
  return { ok: true, crees };
}

/**
 * Avenant V94 (§2, T01) : bouton « Déclarer une panne / un problème » du Pointage. Le conducteur (ou tout compte actif)
 * crée le ticket dans la Maintenance, registre unique des pannes ; s'il existe déjà une panne active pour ce matériel,
 * son signalement s'ajoute à ce ticket (pas de seconde panne).
 */
async function declarerPanneTerrain(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const immat = texte(v.immat, 30).toUpperCase();
  const cle = cleMateriel(immat);
  if (!cle) refus("Choisir le véhicule ou l'engin.");
  const description = texte(v.description, 500);
  if (description.length < 5) refus("Décrire la panne ou le problème (5 caractères au moins).");
  // SAF, 29/10/2026 : chauffeur présent sur le camion obligatoire (suivi des pannes par chauffeur)
  const chauffeur = texte(v.chauffeur, 100).toUpperCase();
  if (chauffeur.length < 3) refus("Indiquer le chauffeur présent sur le camion.");
  const gravite = GRAVITES[v.gravite] ? v.gravite : "moyenne";
  const photo = typeof v.photo?.path === "string" && v.photo.path.startsWith("photos/pointage/") && String(v.photo.url || "").startsWith("https://firebasestorage.googleapis.com/") ? String(v.photo.url) : null;
  const compteur = Number(String(v.compteur ?? "").replace(/\s/g, "").replace(",", "."));
  const m = (await db().doc(`mnt_parc/${cle}`).get()).data();
  // Formation du 19/10/2026 (point 7) : panne en trajet hors des sites → « Hors site » avec le lieu (ville, axe)
  const lieu = v.horsSite === true ? texte(v.lieu, 120) : "";
  if (v.horsSite === true && lieu.length < 2) refus("Hors site : indiquer le lieu (ville, axe).");
  const site = lieu ? HORS_SITE : m?.site || texte(v.site, 60) || HORS_SITE;
  const now = Date.now();
  if (m?.panneActive) {
    await db().doc(`entries/${m.panneActive}`).update({ signalements: FieldValue.arrayUnion({ at: now, par: signature(u), description, gravite, photo, origine: "pointage", chauffeur }),
      cycle: FieldValue.arrayUnion(etapeCycle("declaration", { at: now, par: signature(u), note: `Nouveau signalement (Pointage) : ${couperAuMot(description, 120)}` })) });
    const cfg = await lireCfgOps();
    await prevenir(await uidsResponsablesMaintenance(cfg), { titre: `🛠️ ${immat} : nouveau signalement`, corps: couperAuMot(`${u.nom} · ${description}`, 140), tag: `mnt-signal-${m.panneActive}` }, "/").catch(() => {});
    return { ok: true, id: m.panneActive, existant: true };
  }
  const ref = db().collection("entries").doc();
  await ref.set({ ts: Timestamp.fromMillis(now), type: "panne", maintenancier: u.nom, camion: immat, site, description, statut: "en_cours", gravite,
    closed_at: null, closed_by: null, resolution_note: null, duration_ms: null, origine: "pointage", declarant: signature(u), chauffeur_nom: chauffeur, photoURL: photo, t0: now, diagnostic_a_completer: true, ...(lieu ? { lieu } : {}),
    ...(Number.isFinite(compteur) && compteur > 0 ? { [v.unite === "h" ? "heures" : "km"]: compteur } : {}) });
  return { ok: true, id: ref.id, existant: false };
}

export const COMMANDES_MAINTENANCE = { changerEtatMateriel, attesterRemiseEnService, signerJournal, initialiserParcMaintenance, declarerPanneTerrain };

// ---------------------------------------------------------------- Déclencheurs
/** Site d'un véhicule : celui de son affectation active dans les Opérations (source unique) */
export const onAffectationVehicule = onDocumentWritten({ document: "ops_affectations/{id}", region: "europe-west1" }, async (event) => {
  if (!String(event.params.id).startsWith("V_")) return;
  const a = event.data?.after?.data();
  const cle = String(event.params.id).slice(2);
  const ref = db().doc(`mnt_parc/${cle}`);
  const s = await ref.get();
  const site = a?.statut === "actif" ? a.contexte : null;
  // Formation du 19/10/2026 (point 8) : engin déclaré par les Opérations, sous-traitant (entre parenthèses)
  const infos = a ? { ...(a.nature ? { categorie: a.nature === "engin" ? "engin" : "camion" } : {}), sousTraitant: a.sousTraitant || null, ...(a.modele ? { marque: a.modele } : {}) } : {};
  const m = s.exists ? s.data() : null;
  if (m && m.site === site && Object.entries(infos).every(([k, x]) => (m[k] ?? null) === (x ?? null))) return;
  await ref.set(m ? { site, ...infos } : { cle, immat: a?.nom || cle, categorie: "camion", ...infos, site, etat: "a_confirmer", depuis: Date.now(), episode: null, retour: null, confirmeLe: null, panneActive: null, creneauOps: null }, { merge: true });
});

const champsMetier = ["statut", "description", "diag_systeme", "diag_sous_systeme", "diag_composant", "diag_symptome", "diag_gravite", "diag_cause", "diag_action", "photoURL", "closed_at"];
/**
 * Saisies de la Maintenance : une panne ouverte rend le matériel indisponible (ticket = la saisie), un accident avec
 * immobilisation aussi ; un entretien ou un lavage déclaré indisponible aussi ; T0 des preuves photo ; activité 24 h ;
 * clôture d'une panne → remise en service à attester ; photo ajoutée → régularisation.
 */
export const onEntreeParc = onDocumentWritten({ document: "entries/{id}", region: "europe-west1" }, async (event) => {
  const id = event.params.id;
  const avant = event.data?.before?.data(); const apres = event.data?.after?.data();
  if (!apres) return;
  const site = apres.site || null;
  // Activité de saisie (création, ou mise à jour d'un champ métier)
  const auteur = apres.maintenancier ? { uid: null, nom: String(apres.maintenancier).split(" (")[0] } : null;
  if (!avant) await activite(null, { site, nature: "creation", materiel: cleMateriel(apres.camion) || null, cle: `entree_${id}`, par: auteur }).catch(() => {});
  else if (champsMetier.some((k) => JSON.stringify(avant[k] ?? null) !== JSON.stringify(apres[k] ?? null))) {
    await activite(null, { site, nature: "mise_a_jour", materiel: cleMateriel(apres.camion) || null, cle: `maj_${id}_${Date.now()}` }).catch(() => {});
  }
  // T0 des preuves photo : création serveur du dossier, jamais réinitialisé
  if (TYPES_A_PHOTO.includes(apres.type) && apres.t0 == null) {
    await event.data.after.ref.update({ t0: Date.now() }).catch(() => {});
  }
  if (apres.type === "panne" && !avant) await ouvrirTicket(event.data.after.ref, id, apres).catch((e) => console.error("Ticket de panne :", e.message));
  else if (TYPES_TICKET[apres.type] && !avant) await numeroterTicket(event.data.after.ref, apres).catch((e) => console.error("Numéro de ticket :", e.message));
  else if (apres.type === "panne" && avant?.type === "panne") await suivreTicket(id, avant, apres).catch((e) => console.error("Cycle du ticket :", e.message));
  if (!apres.camion) return;
  const par = { uid: null, nom: apres.maintenancier || "Maintenance" };
  const at = (apres.ts?.toMillis?.() ?? Date.parse(apres.ts)) || Date.now();
  // Panne ouverte (nouvelle) → indisponible, avec le ticket
  if (apres.type === "panne" && apres.statut !== "termine" && (!avant || avant.type !== "panne")) {
    const m = (await db().doc(`mnt_parc/${cleMateriel(apres.camion)}`).get()).data();
    if (m?.panneActive && m.panneActive !== id) return; // une panne active existe déjà : pas de seconde panne (PAN-04)
    await changerEtat(apres.camion, { etat: m?.etat === "attente_piece" ? "attente_piece" : "panne", at: Math.min(at, Date.now()), motif: apres.description || "Panne déclarée",
      source: "panne", sourceId: id, par, site: m?.site || site, panneActive: id }).catch((e) => console.error("État après panne :", e.message));
    return;
  }
  // Panne clôturée dans la Maintenance → reste indisponible jusqu'aux deux attestations ; on prévient les attestataires
  if (apres.type === "panne" && avant?.statut !== "termine" && apres.statut === "termine") {
    const ref = db().doc(`mnt_parc/${cleMateriel(apres.camion)}`);
    const m = (await ref.get()).data();
    if (m?.panneActive === id) await ref.update({ panneActive: null, panneCloseLe: Date.now(), dernierePanne: id });
    if (m && estIndisponible(m.etat)) {
      const cfg = await lireCfgOps();
      await prevenir([...superviseursDuSite(cfg, m.site || HORS_SITE), ...(await uidsResponsablesMaintenance(cfg))],
        { titre: `🔧 ${m.immat} : réparation terminée`, corps: "Remise en service à attester (superviseur du site et responsable Maintenance).", tag: `mnt-retour-${m.cle}` }, "/?vue=dispo").catch(() => {});
    }
    return;
  }
  // Accident avec immobilisation, entretien ou lavage déclaré indisponible
  if (!avant && ((apres.type === "accident" && apres.accident_immobilise) || (["maintenance_journaliere", "lavage"].includes(apres.type) && apres.indisponible))) {
    const etat = apres.type === "accident" ? (apres.etat_resultant === "arret" ? "arret" : "panne") : apres.type === "lavage" ? "lavage" : "entretien";
    const m = (await db().doc(`mnt_parc/${cleMateriel(apres.camion)}`).get()).data();
    if (estIndisponible(m?.etat) && etat !== "panne") return;
    await changerEtat(apres.camion, { etat, at: Math.min(at, Date.now()), motif: apres.description || ETATS[etat].nom, source: apres.type, sourceId: id, par, site: m?.site || site })
      .catch((e) => console.error("État après saisie :", e.message));
  }
});

// ---------------------------------------------------------------- Preuves photo et saisie manquante (planificateur horaire)
export async function tournerPhotosMaintenance(maintenant = Date.now()) {
  const cfg = await lireCfgOps();
  const jour = jourDe(maintenant);
  const entrees = (await db().collection("entries").where("type", "in", TYPES_A_PHOTO).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const dg = await uidsDG(); const resp = await uidsResponsablesMaintenance(cfg);
  const utilisateurs = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
  const uidDe = (nom) => utilisateurs.find((x) => String(x.nom || "").toUpperCase() === String(nom || "").toUpperCase())?.uid;
  let relances = 0; let rouges = 0; const enRouge = [];
  for (const e of entrees) {
    const st = statutPhotos(e, maintenant);
    if (!st || st === "complet") continue;
    const ref = db().doc(`mnt_photos/${e.id}`);
    const suivi = (await ref.get()).data() || {};
    const quoi = `${e.type === "panne" ? "Panne" : e.type === "accident" ? "Accident / incident" : "Incident pneu"} ${e.camion || ""}`.trim();
    const destinataires = [uidDe(e.maintenancier), ...superviseursDuSite(cfg, e.site || HORS_SITE)];
    if (st === "regularise") {
      if (!suivi.regulariseLe) {
        await ref.set({ regulariseLe: maintenant }, { merge: true });
        await prevenir([...dg, ...resp], { titre: `✅ Photos reçues : ${quoi}`, corps: `${e.site || ""} — dossier régularisé.`, tag: `mnt-photo-${e.id}-ok` }).catch(() => {});
      }
      continue;
    }
    if (st === "rouge") {
      enRouge.push(e);
      if (!suivi.rougeLe) {
        await ref.set({ entree: e.id, t0: e.t0, rougeLe: maintenant }, { merge: true });
        await db().doc(`entries/${e.id}`).update({ photoRouge: true }).catch(() => {});
        await prevenir([...dg, ...resp], { titre: `🔴 Photos manquantes (7 jours) : ${quoi}`, corps: couperAuMot(`${e.site || ""} · ${e.description || ""}`, 180), tag: `mnt-photo-${e.id}-rouge` }).catch(() => {});
        rouges++;
      }
    }
    // Relance quotidienne au déclarant et au superviseur (une par jour et par dossier)
    if (suivi.relanceJour !== jour) {
      await ref.set({ entree: e.id, t0: e.t0 ?? null, relanceJour: jour, relances: FieldValue.increment(1) }, { merge: true });
      await prevenir(destinataires, { titre: `${st === "rouge" ? "🔴" : "🟠"} Photo à ajouter : ${quoi}`, corps: "Ajoutez au moins une photo au dossier.", tag: `mnt-photo-${e.id}` }).catch(() => {});
      relances++;
    }
  }
  // Synthèse quotidienne des dossiers rouges (Direction, responsable Maintenance)
  const synth = db().doc("mnt_photos/_synthese");
  if (enRouge.length && (await synth.get()).data()?.jour !== jour) {
    await synth.set({ jour, nombre: enRouge.length, at: maintenant });
    await prevenir([...dg, ...resp], { titre: `🔴 ${enRouge.length} dossier(s) sans photo depuis plus de 7 jours`, corps: enRouge.slice(0, 5).map((e) => e.camion).join(", "), tag: `mnt-photo-synthese-${jour}` }).catch(() => {});
  }
  // (Avenant V94c : l'ancienne alerte « aucune saisie depuis 24 h » est remplacée par les sites silencieux à l'heure limite,
  // functions/maintenance-relances.js)
  console.log(`Photos Maintenance : ${relances} relance(s), ${rouges} escalade(s) rouge(s), ${enRouge.length} dossier(s) rouge(s)`);
  return { relances, rouges, enRouge: enRouge.length };
}
export const photosMaintenance = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => tournerPhotosMaintenance());
