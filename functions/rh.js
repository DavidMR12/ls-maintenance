// =============================================================
// Module RH — commandes serveur (demande du SAF du 14/10/2026), logique dans shared/rh/index.js
//
// Collections (écrites uniquement ici) :
//   rh_config/config        { seuil, fenetre, habilites: [{uid, nom}], habiliteUids }
//   rh_absences/{cle}_{date} une absence par agent et par date (identifiant fixe : jamais deux fois)
//                           { cle, agent, date, type, duree, observation, piece, par, at }
//   rh_conges/{id}          { nature: exceptionnel | maladie, cle, agent, poste, debut, fin, jours, nb, motif, motifAutre,
//                             statut, piece, certificat (booléen), accord, annulation, par, at, histo }
//   rh_certificats/{id}     certificat médical d'un congé maladie (chemin Storage) : RAF et Direction seulement
// Commandes (branchées dans traiterCommande) : enregistrerAbsenceRH, supprimerAbsenceRH, enregistrerCongeRH,
// deciderCongeRH, joindreCertificatRH, annulerCongeRH, enregistrerConfigRH.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import {
  fusionnerConfigRH, agentsRH, controlerAbsence, controlerConge, joursDuConge, franchitLeSeuil, alerteAgent,
  peutSaisirRH, peutAccorderConge, peutParametrerRH, NATURES_CONGE, formatJour,
} from "./shared/rh/index.js";
import { exigerDeverrouillage } from "./code-personnel.js";
import { exigerMotDePasse } from "./mot-de-passe.js";

const db = () => getFirestore();

class ErreurRH extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRH(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
const lireConfig = async () => fusionnerConfigRH((await db().doc("rh_config/config").get()).data());

async function saisisseur(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  if (!peutSaisirRH(u, config)) refus("Réservé à la RAF et aux personnes habilitées.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  return { u, config };
}

/** Personnel administratif : liste du personnel + comptes */
async function lireAgents() {
  const [personnel, comptes] = await Promise.all([db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get()]);
  return agentsRH(personnel.data()?.personnel || [], comptes.docs.map((d) => d.data()), { tous: true });
}
const lireDeLAgent = async (col, cle) => (await db().collection(col).where("cle", "==", cle).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

const PREFIXE_URL = "https://firebasestorage.googleapis.com/";
/** Pièce jointe (justificatif, note d'accord) : fichier du module RH */
function piecePropre(p) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith("photos/rh/pieces/") || !String(p.url || "").startsWith(PREFIXE_URL)) return null;
  return { path: p.path, url: String(p.url), nom: texte(p.nom, 120) || "Pièce jointe", pdf: !!p.pdf, at: Date.now() };
}
/** Certificat médical : seul le chemin est gardé (lecture réservée par les règles Storage) */
function certificatPropre(p) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith("photos/rh/certificats/")) return null;
  return { path: p.path, nom: texte(p.nom, 120) || "Certificat", pdf: !!p.pdf };
}

/** Notification aux comptes RAF et Direction (et aux personnes données) */
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(roles, message) {
  const comptes = await db().collection("utilisateurs").where("roleCaisse", "in", roles).get();
  const uids = comptes.docs.filter((c) => c.data().actif !== false).map((c) => c.id);
  if (!uids.length) return 0;
  await journaliser(uids, { ...message, url: "/?module=rh" }, "rh");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(uids.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", uids.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=rh", tag: message.tag },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });
  const echecs = res.responses.map((r, i) => (r.success ? null : `${r.error?.code || "?"} : ${r.error?.message || ""}`)).filter(Boolean);
  if (echecs.length) console.warn(`Échecs d'envoi (${echecs.length}) :`, [...new Set(echecs)].join(" | "));
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

const aujourdhui = () => new Date().toISOString().slice(0, 10); // Abidjan = UTC

async function enregistrerAbsenceRH(request) {
  const { u, config } = await saisisseur(request);
  const v = request.data || {};
  const a = { cle: texte(v.cle, 80), date: texte(v.date, 10), type: texte(v.type, 30), duree: texte(v.duree, 10) };
  const agents = await lireAgents();
  const [absences, conges] = await Promise.all([lireDeLAgent("rh_absences", a.cle), lireDeLAgent("rh_conges", a.cle)]);
  const erreur = controlerAbsence(a, { agents, absences, conges, aujourdhui: aujourdhui() });
  if (erreur) refus(erreur);
  const agent = agents.find((x) => x.cle === a.cle);
  const id = `${a.cle}_${a.date}`;
  const doc = { ...a, id, agent: agent.nom, poste: agent.poste, observation: texte(v.observation), piece: piecePropre(v.piece), par: signature(u), at: Date.now() };
  // Création seulement : l'identifiant fixe empêche deux pointages le même jour, même en même temps
  await db().doc(`rh_absences/${id}`).create(doc).catch((e) => {
    if (e.code === 6 || /already exists/i.test(e.message)) refus(`${agent.nom} est déjà pointé(e) absent(e) le ${formatJour(a.date)}.`);
    throw e;
  });
  if (franchitLeSeuil(doc, absences, config)) {
    const al = alerteAgent(a.cle, [...absences, doc], config, a.date);
    await prevenir(["RAF", "DG"], {
      titre: `⚠️ Absences répétées : ${agent.nom}`,
      corps: `${al.nombre} absences non justifiées en ${config.fenetre} jours (${al.dates.map(formatJour).join(", ")})`,
      tag: `rh-alerte-${a.cle}`,
    }).catch((e) => console.error("Notification RH :", e));
  }
  return { ok: true, id };
}

async function supprimerAbsenceRH(request) {
  await saisisseur(request);
  const id = texte(request.data?.id, 120);
  const ref = db().doc(`rh_absences/${id}`);
  if (!(await ref.get()).exists) refus("Absence introuvable.", "not-found");
  await ref.delete();
  return { ok: true };
}

async function enregistrerCongeRH(request) {
  const { u } = await saisisseur(request);
  const v = request.data || {};
  const c = {
    nature: texte(v.nature, 20), cle: texte(v.cle, 80), debut: texte(v.debut, 10), fin: texte(v.fin, 10),
    motif: texte(v.motif, 20), motifAutre: texte(v.motifAutre, 120),
  };
  const agents = await lireAgents();
  const [absences, conges] = await Promise.all([lireDeLAgent("rh_absences", c.cle), lireDeLAgent("rh_conges", c.cle)]);
  const erreur = controlerConge(c, { agents, absences, conges });
  if (erreur) refus(erreur);
  const agent = agents.find((x) => x.cle === c.cle);
  const jours = joursDuConge(c.debut, c.fin, agent);
  const certificat = c.nature === "maladie" ? certificatPropre(v.certificat) : null;
  const now = Date.now();
  const ref = db().collection("rh_conges").doc();
  const doc = {
    ...c, agent: agent.nom, poste: agent.poste, jours, nb: jours.length,
    motif: c.nature === "exceptionnel" ? c.motif : "", motifAutre: c.nature === "exceptionnel" && c.motif === "Autre" ? c.motifAutre : "",
    statut: c.nature === "exceptionnel" ? "attente" : certificat ? "justifie" : "justificatif_attente",
    piece: c.nature === "exceptionnel" ? piecePropre(v.piece) : null, certificat: !!certificat,
    accord: null, annulation: null, observation: texte(v.observation), par: signature(u), at: now,
    histo: [{ at: now, by: signature(u), action: `${NATURES_CONGE[c.nature]} enregistré` }],
  };
  const batch = db().batch();
  batch.set(ref, doc);
  if (certificat) batch.set(db().doc(`rh_certificats/${ref.id}`), { ...certificat, par: signature(u), at: now });
  await batch.commit();
  if (c.nature === "exceptionnel") {
    await prevenir(["DG"], {
      titre: `🗓️ Congé exceptionnel à accorder : ${agent.nom}`,
      corps: `${doc.motif === "Autre" ? doc.motifAutre : doc.motif} · du ${formatJour(c.debut)} au ${formatJour(c.fin)} (${jours.length} j)`,
      tag: `rh-conge-${ref.id}`,
    }).catch((e) => console.error("Notification RH :", e));
  }
  return { ok: true, id: ref.id };
}

/** Accord ou refus d'un congé exceptionnel : la Direction (M. ou Mme SOULAMA) */
async function deciderCongeRH(request) {
  const u = utilisateur(request);
  if (!peutAccorderConge(u)) refus("Réservé à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  const id = texte(request.data?.id, 60);
  const decision = request.data?.decision === "accorde" ? "accorde" : "refuse";
  const note = texte(request.data?.note);
  if (decision === "refuse" && note.length < 4) refus("Indiquer le motif du refus.");
  const ref = db().doc(`rh_conges/${id}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Congé introuvable.", "not-found");
    const c = s.data();
    if (c.nature !== "exceptionnel" || c.statut !== "attente") refus("Ce congé n'attend pas d'accord.");
    const now = Date.now();
    tx.update(ref, {
      statut: decision, accord: { at: now, by: signature(u), note },
      histo: FieldValue.arrayUnion({ at: now, by: signature(u), action: decision === "accorde" ? "Accordé par la Direction" : "Refusé par la Direction", note }),
    });
  });
  return { ok: true };
}

async function joindreCertificatRH(request) {
  const { u } = await saisisseur(request);
  const id = texte(request.data?.id, 60);
  const certificat = certificatPropre(request.data?.certificat);
  if (!certificat) refus("Certificat ou arrêt de travail manquant.");
  const ref = db().doc(`rh_conges/${id}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().nature !== "maladie") refus("Congé maladie introuvable.", "not-found");
    if (s.data().statut === "annule") refus("Ce congé est annulé.");
    const now = Date.now();
    tx.set(db().doc(`rh_certificats/${id}`), { ...certificat, par: signature(u), at: now });
    tx.update(ref, { statut: "justifie", certificat: true,
      histo: FieldValue.arrayUnion({ at: now, by: signature(u), action: "Certificat joint" }) });
  });
  return { ok: true };
}

async function annulerCongeRH(request) {
  const { u } = await saisisseur(request);
  const id = texte(request.data?.id, 60);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de l'annulation.");
  const ref = db().doc(`rh_conges/${id}`);
  const s = await ref.get();
  if (!s.exists) refus("Congé introuvable.", "not-found");
  if (["annule", "refuse"].includes(s.data().statut)) refus("Ce congé est déjà clos.");
  const now = Date.now();
  await ref.update({ statut: "annule", annulation: { at: now, by: signature(u), motif },
    histo: FieldValue.arrayUnion({ at: now, by: signature(u), action: "Annulé", note: motif }) });
  return { ok: true };
}

/** Paramètres : seuil d'alerte, fenêtre, personnes habilitées à saisir (RAF ou Direction) */
async function enregistrerConfigRH(request) {
  const u = utilisateur(request);
  if (!peutParametrerRH(u)) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  const c = fusionnerConfigRH(request.data || {});
  await db().doc("rh_config/config").set({ ...c, majLe: FieldValue.serverTimestamp(), majPar: signature(u) });
  // Personnes habilitées : mot de passe personnel obligatoire (décision de David du 14/10/2026)
  const comptes = await exigerMotDePasse("rh", c.habiliteUids);
  return { ok: true, comptes };
}

export const COMMANDES_RH = {
  enregistrerAbsenceRH, supprimerAbsenceRH, enregistrerCongeRH, deciderCongeRH, joindreCertificatRH, annulerCongeRH, enregistrerConfigRH,
};
