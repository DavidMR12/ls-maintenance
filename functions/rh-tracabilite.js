// =============================================================
// Module RH V2 — lot RH2 : traçabilité des conducteurs (cahier « Module RH » V2.0, §13 à §15).
// Logique pure : shared/rh/tracabilite.js. Le serveur rassemble les sources (convois des Opérations, Pointage,
// pannes et incidents de pneus de la Maintenance, absences des RH), calcule pour chaque salarié son parcours, ses
// incidents, ses épisodes d'absence et ses signaux trimestriels, et écrit le résultat (les sources ne sont jamais
// modifiées). Recalcul toutes les 6 heures, après chaque confirmation de conducteur, et à la demande des RH.
//
// Collections (écrites uniquement ici) :
//   rh_parcours/{matricule}        sessions de conduite, incidents attribués, épisodes, anomalies, compteurs par trimestre
//   rh_tracabilite/incidents       pannes et incidents de pneus sans conducteur confirmé (écran des Opérations)
//   rh_liens_incidents/{incident}  conducteur confirmé (ou « non déterminé ») par le responsable des opérations ou un superviseur
//   rh_regularisation/liste        journées « non renseignée » au Pointage, à régulariser (§15, jamais une absence)
//   rh_regularisation/{jour}       journée classée par les RH (note, auteur) ; la journée du Pointage n'est pas modifiée
//   rh_alertes_rouges/{matricule}_{trimestre}_{indicateur}  signal rouge : une seule alerte par salarié, indicateur et
//                                  trimestre ; compteur mis à jour sans nouvelle notification ; levé (jamais effacé)
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  indexSalaries, resoudre, interventionsMaintenancier, sessionsConduite, anomaliesPointage, incidentsMaintenance, attribuerIncident, episodesAbsence,
  compteursTrimestre, trimestreDe, trimestrePrecedent, cleSignal, INDICATEURS, jourDe, interventionsPneus, aRegulariser,
} from "./shared/rh/tracabilite.js";
import { lignesPointage, fusionnerConfigRH } from "./shared/rh/index.js";
import { gereDossiers, CONDUCTEURS } from "./shared/rh/dossiers.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { participantsDe, avecChauffeursDuPersonnel } from "./shared/pointage/index.js";
import { exigerDeverrouillage } from "./code-personnel.js";

const db = () => getFirestore();
class ErreurRH extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRH(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const FENETRE_JOURS = 400;
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?module=rh" }, "rh");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=rh", tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/** Destinataires des signaux rouges : RH (RAF, habilités), Direction, responsables des opérations */
async function destinatairesSignaux(cfgRH, cfgOps) {
  const snap = await db().collection("utilisateurs").where("roleCaisse", "in", ["DG", "RAF"]).get();
  return [...snap.docs.filter((d) => d.data().actif !== false).map((d) => d.id), ...(cfgRH.habiliteUids || []), ...cfgOps.responsables.map((x) => x.uid)];
}
const stable = (o) => JSON.stringify(o);

// ---------------------------------------------------------------- Calcul complet
export async function tournerTracabiliteRH(maintenant = Date.now()) {
  const depuis = jourDe(maintenant - FENETRE_JOURS * 86400000);
  const lire = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [salaries, convois, jours, entries, absences, conges, liensL, cfgRHs, cfgOpss, journalPneus, equipes, cfgPointage, regularisation] = await Promise.all([
    lire(db().collection("rh_salaries")),
    lire(db().collection("ops_convois").where("date", ">=", depuis)),
    lire(db().collection("pointage_jours").where("date", ">=", depuis)),
    lire(db().collection("entries").where("type", "in", ["panne", "incident_pneu", "reparation"])),
    lire(db().collection("rh_absences")),
    lire(db().collection("rh_conges")),
    lire(db().collection("rh_liens_incidents")),
    db().doc("rh_config/config").get(), db().doc("ops_config/config").get(),
    lire(db().collection("journal_pneus").where("date", ">=", depuis)),
    lire(db().collection("pointage_equipes")), db().doc("pointage_config/config").get(), lire(db().collection("rh_regularisation")),
  ]);
  const cfgRH = fusionnerConfigRH(cfgRHs.data()); const cfgOps = fusionnerConfigOps(cfgOpss.data());
  const index = indexSalaries(salaries);
  const nomDe = new Map(salaries.map((s) => [s.matricule, s.nom]));
  const liens = Object.fromEntries(liensL.map((l) => [l.id, l]));
  const { sessions, ambigus } = sessionsConduite({ convois, jours, index });
  // Contrôles du Pointage : seulement depuis sa mise en service et pour les journées écoulées
  const service = { du: cfgPointage.data()?.enServiceDepuis || null, au: cfgPointage.data()?.arreteLe || null, avant: jourDe(maintenant) };
  const anomalies = anomaliesPointage(sessions, jours, index, { ...service, attendus: avecChauffeursDuPersonnel(participantsDe(equipes), (await db().doc("caisse_config/personnel").get()).data()?.personnel || []) });
  const conduiteSansPointage = new Set(anomalies.filter((a) => a.situation === "manquant").map((a) => `${a.matricule}|${a.date}`));
  const lignesRH = lignesPointage(absences, conges);
  const regulariser = aRegulariser({ ...service, jours, lignes: lignesRH, classes: regularisation.map((x) => x.id), index })
    .map((l) => ({ ...l, conduite: conduiteSansPointage.has(`${l.matricule}|${l.date}`) }));
  await db().doc("rh_regularisation/liste").set({ lignes: regulariser.slice(0, 300), total: regulariser.length, maj: maintenant });
  const matriculeDe = (nom) => (nom ? resoudre(index, { nom })?.matricule || null : null);
  const incidents = incidentsMaintenance(entries).filter((i) => jourDe(i.at) >= depuis)
    .map((i) => ({ ...i, chauffeurMatricule: matriculeDe(i.chauffeur) }))
    .map((i) => ({ ...i, attribution: attribuerIncident(i, sessions, liens) }));
  const pneumatiques = interventionsPneus(journalPneus, matriculeDe);
  // Avenant V94 (§2.2) : pannes prises en charge par chaque maintenancier affecté à l'OT (aucune présomption de responsabilité)
  const interventions = interventionsMaintenancier(entries, (nom) => resoudre(index, { nom })?.matricule || null);
  const episodes = episodesAbsence(lignesRH).map((e) => ({ ...e, ref: resoudre(index, { nom: e.agent }) }));
  const tCourant = trimestreDe(jourDe(maintenant));
  const trimestres = [tCourant, trimestrePrecedent(tCourant), trimestrePrecedent(trimestrePrecedent(tCourant)), trimestrePrecedent(trimestrePrecedent(trimestrePrecedent(tCourant)))];

  // Incidents sans conducteur confirmé (90 derniers jours) : à traiter par le responsable des opérations / superviseurs
  const aTraiter = incidents.filter((i) => ["a_confirmer", "a_attribuer"].includes(i.attribution.statut) && maintenant - i.at < 90 * 86400000)
    .map((i) => ({ ...i, attribution: { ...i.attribution, candidats: (i.attribution.candidats || []).map((m) => ({ matricule: m, nom: nomDe.get(m) || "" })) } }))
    .sort((a, b) => b.at - a.at);
  // Conducteurs proposés pour la confirmation (noms et matricules seulement : aucune donnée de dossier)
  const conducteurs = salaries.filter((s) => s.statut !== "sorti").sort((a, b) => (CONDUCTEURS.includes(b.groupe) - CONDUCTEURS.includes(a.groupe)) || a.nom.localeCompare(b.nom))
    .map((s) => ({ matricule: s.matricule, nom: s.nom, conducteur: CONDUCTEURS.includes(s.groupe) }));
  await db().doc("rh_tracabilite/incidents").set({ liste: aTraiter.slice(0, 300), ambigus: ambigus.length, conducteurs, maj: maintenant });

  const destinataires = await destinatairesSignaux(cfgRH, cfgOps);
  let ecrits = 0; let signaux = 0;
  for (const s of salaries) {
    const m = s.matricule;
    const siennes = sessions.filter((x) => x.matricule === m);
    const pannes = incidents.filter((i) => i.type === "panne" && (i.attribution.matricule === m || i.attribution.candidats?.includes(m)));
    const pneus = incidents.filter((i) => i.type === "pneu" && (i.attribution.matricule === m || i.attribution.candidats?.includes(m)));
    const confirmes = (l) => l.filter((i) => i.attribution.matricule === m);
    const eps = episodes.filter((e) => e.ref?.matricule === m).map(({ ref, ...e }) => e);
    const compteurs = Object.fromEntries(trimestres.map((t) => [t, compteursTrimestre({ trimestre: t, pannes: confirmes(pannes), pneus: confirmes(pneus), episodes: eps, sessions: siennes })]));
    const parcours = { matricule: m, nom: s.nom, sessions: siennes, incidents: [...pannes, ...pneus].sort((a, b) => b.at - a.at), episodes: eps,
      anomalies: anomalies.filter((a) => a.matricule === m), trimestres: compteurs, interventions: interventions.filter((x) => x.matricule === m).slice(0, 200),
      pneumatiques: pneumatiques.filter((x) => x.matricule === m).slice(0, 200) };
    const ref = db().doc(`rh_parcours/${m}`);
    const avant = (await ref.get()).data();
    if (!avant || stable({ ...avant, maj: 0 }) !== stable({ ...parcours, maj: 0 })) { await ref.set({ ...parcours, maj: maintenant }); ecrits++; }

    // Signaux rouges du trimestre en cours et du précédent (correction tardive possible)
    for (const t of trimestres.slice(0, 2)) {
      const actifs = new Map(compteurs[t].signaux.map((x) => [x.indicateur, x]));
      for (const ind of Object.keys(INDICATEURS)) {
        const sig = actifs.get(ind);
        const refS = db().doc(`rh_alertes_rouges/${cleSignal(m, t, ind)}`);
        const ex = await refS.get();
        if (sig && !ex.exists) {
          await refS.set({ matricule: m, nom: s.nom, trimestre: t, indicateur: ind, compteur: sig.compteur, texte: sig.texte, sources: sig.sources,
            statut: "active", at: maintenant, destinataires, histo: [{ at: maintenant, action: "Seuil atteint", compteur: sig.compteur }] });
          signaux++;
          await prevenir(destinataires, { titre: "🔴 Dossier RH à examiner", corps: `Nouveau signal rouge (${t.slice(-2)}). Ouvrez le module RH.`, tag: `rh-rouge-${cleSignal(m, t, ind)}` })
            .catch((e) => console.error("Notification signal rouge :", e));
        } else if (sig && ex.exists && (ex.data().compteur !== sig.compteur || ex.data().statut === "levee")) {
          await refS.update({ compteur: sig.compteur, texte: sig.texte, sources: sig.sources, statut: ex.data().statut === "levee" ? "active" : ex.data().statut,
            histo: FieldValue.arrayUnion({ at: maintenant, action: ex.data().statut === "levee" ? "Seuil de nouveau atteint" : "Compteur recalculé", compteur: sig.compteur }) });
        } else if (!sig && ex.exists && ex.data().statut === "active") {
          await refS.update({ statut: "levee", histo: FieldValue.arrayUnion({ at: maintenant, action: "Sous le seuil après correction", compteur: compteurs[t].compteurs[ind] }) });
        }
      }
    }
  }
  console.log(`Traçabilité RH : ${salaries.length} salarié(s), ${sessions.length} ligne(s) de conduite, ${incidents.length} incident(s), ${aTraiter.length} à confirmer, ${ecrits} parcours écrit(s), ${signaux} nouveau(x) signal(aux)`);
  return { ecrits, signaux, aTraiter: aTraiter.length };
}
export const tracabiliteRH = onSchedule({ schedule: "every 6 hours", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300, memory: "512MiB" },
  () => tournerTracabiliteRH());

// ---------------------------------------------------------------- Commandes
/** Le responsable des opérations (ou un superviseur) confirme le conducteur d'une panne / d'un incident de pneu */
async function confirmerConducteurIncident(request) {
  const u = utilisateur(request);
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const habilite = u.support || u.roleCaisse === "DG" || cfgOps.responsables.some((x) => x.uid === u.uid) || cfgOps.superviseurs.some((x) => x.uid === u.uid);
  if (!habilite) refus("Réservé au responsable des opérations et aux superviseurs.", "permission-denied");
  const id = texte(request.data?.id, 80);
  const statut = request.data?.statut === "non_determine" ? "non_determine" : "confirme";
  const motif = texte(request.data?.motif);
  const entree = await db().doc(`entries/${id}`).get();
  if (!entree.exists || !["panne", "incident_pneu"].includes(entree.data().type)) refus("Panne ou incident introuvable.", "not-found");
  let matricule = null; let nom = "";
  if (statut === "confirme") {
    matricule = texte(request.data?.matricule, 20);
    const s = matricule ? await db().doc(`rh_salaries/${matricule}`).get() : null;
    if (!s?.exists) refus("Choisir le conducteur dans la liste.");
    nom = s.data().nom;
  } else if (motif.length < 4) refus("Indiquer pourquoi le conducteur ne peut pas être déterminé.");
  const now = Date.now();
  await db().doc(`rh_liens_incidents/${id}`).set({ incident: id, type: entree.data().type, camion: entree.data().camion || "", statut, matricule, nom, motif,
    par: signature(u), at: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), statut, matricule, motif }) }, { merge: true });
  await tournerTracabiliteRH().catch((e) => console.error("Recalcul traçabilité :", e));
  return { ok: true };
}

/** Recalcul immédiat (gestionnaires RH) */
async function recalculerTracabiliteRH(request) {
  const u = utilisateur(request);
  const cfgRH = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  if (!gereDossiers(u, cfgRH)) refus("Réservé aux gestionnaires RH.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  return { ok: true, ...(await tournerTracabiliteRH()) };
}

/** Prise en charge / clôture d'un signal rouge par les RH (revue humaine ; rien n'est effacé) */
async function traiterSignalRH(request) {
  const u = utilisateur(request);
  const cfgRH = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  if (!gereDossiers(u, cfgRH)) refus("Réservé aux gestionnaires RH.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  const ref = db().doc(`rh_alertes_rouges/${texte(request.data?.id, 120)}`);
  const s = await ref.get();
  if (!s.exists) refus("Signal introuvable.", "not-found");
  const note = texte(request.data?.note, 500);
  const clore = request.data?.clore === true;
  if (clore && note.length < 4) refus("Indiquer la décision ou l'action réalisée.");
  const now = Date.now();
  await ref.update({ ...(clore ? { statut: "close", cloture: { at: now, par: signature(u), note } } : { [`acquittements.${u.uid}`]: { nom: u.nom, at: now } }),
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: clore ? "Clôturé après revue" : "Pris en charge", note }) });
  return { ok: true };
}

/** Journée à régulariser classée par les RH (personne présente, oubli…) ; une absence se saisit dans l'onglet Absences */
async function classerPointageRH(request) {
  const u = utilisateur(request);
  const cfgRH = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  if (!gereDossiers(u, cfgRH)) refus("Réservé aux gestionnaires RH.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  const id = texte(request.data?.id, 120);
  const note = texte(request.data?.note, 500);
  if (note.length < 4) refus("Indiquer ce qui a été constaté.");
  const ref = db().doc("rh_regularisation/liste");
  await db().runTransaction(async (tx) => {
    const lignes = (await tx.get(ref)).data()?.lignes || [];
    const ligne = lignes.find((l) => l.id === id);
    if (!ligne) refus("Journée introuvable.", "not-found");
    tx.set(db().doc(`rh_regularisation/${id}`), { date: ligne.date, nom: ligne.nom, note, par: signature(u), at: Date.now() });
    tx.update(ref, { lignes: lignes.filter((l) => l.id !== id), total: FieldValue.increment(-1) });
  });
  return { ok: true };
}

export const COMMANDES_RH_TRACABILITE = { confirmerConducteurIncident, recalculerTracabiliteRH, traiterSignalRH, classerPointageRH };
