// =============================================================
// Avenant V94 (§6, lot V94c) : relances quotidiennes du service Maintenance, « RAS », sites silencieux, tableau de la
// Direction. Logique : shared/maintenance/relances.js.
//
// Collections :
//   mnt_activite/{cle}             activité de saisie (déjà alimentée par les saisies) + « ras » et « sans_evolution »
//                                  avec leur auteur (par)
//   mnt_ras/{date}_{uid}           RAS confirmé : nom, site, heure, note (une déclaration par personne et par jour)
//   mnt_config/relances            heures de relance et heure limite (Direction)
//   mnt_relances_jour/{date}_{h}   un envoi par créneau et par jour (anti-doublon), avec les destinataires
//   mnt_sites_jour/{date}_{site}   statut du site à l'heure limite (aucune donnée / RAS / activité), alerte envoyée
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { fusionnerConfigRelances, creneauDu, personnelAttendu, sitesControles, statutSite, derniereSaisie, jourDe, estServiceMaintenance } from "./shared/maintenance/relances.js";
import { etapeCycle } from "./shared/maintenance/cycle.js";
import { fusionnerConfigOps, peutEcrireSur, HORS_SITE } from "./shared/operations/index.js";
import { couperAuMot } from "./shared/texte.js";

const db = () => getFirestore();
class ErreurRelance extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRelance(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const cleSite = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const lireConfig = async () => fusionnerConfigRelances((await db().doc("mnt_config/relances").get()).data());
async function prevenir(uids, message, url = "/?module=maintenance") {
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
/** Site d'une personne : son affectation active dans les Opérations (hors transit et Hors site) */
async function siteDe(uid) {
  const s = await db().collection("ops_affectations").where("uid", "==", uid).get();
  const a = s.docs.map((d) => d.data()).find((x) => x.statut === "actif" && x.type === "personne" && !x.transit && x.contexte !== HORS_SITE);
  return a?.contexte || null;
}

// ---------------------------------------------------------------- Commandes
/**
 * « Confirmer RAS » : déclaration explicite qu'aucun fait nouveau n'est à signaler, datée et signée par le compte ; le
 * site est celui de l'affectation (ou choisi par un responsable habilité). Une déclaration par personne et par jour.
 */
async function confirmerRAS(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const affecte = await siteDe(u.uid);
  const site = texte(request.data?.site, 60) || affecte;
  if (!site) refus("Aucun site d'affectation : choisissez le site (ou demandez votre affectation aux Opérations).");
  const habilite = u.support || u.roleCaisse === "DG" || u.roleMaintenance === "responsable" || site === affecte || peutEcrireSur(u, cfg, site);
  if (!(u.roleMaintenance || u.support) || !habilite) refus(`Confirmation réservée au personnel Maintenance de ${site}.`, "permission-denied");
  const now = Date.now(); const date = jourDe(now);
  const note = texte(request.data?.note, 200);
  const ref = db().doc(`mnt_ras/${date}_${u.uid}`);
  await ref.set({ date, site, uid: u.uid, nom: u.nom, at: now, note });
  await db().doc(`mnt_activite/ras_${date}_${u.uid}`).set({ site, nature: "ras", materiel: null, at: now, cle: `ras_${date}_${u.uid}`, par: signature(u), note });
  return { ok: true, site };
}

/** Panne sans évolution aujourd'hui : signalée sur le ticket (qui reste ouvert), compte comme une information du site */
async function signalerSansEvolution(request) {
  const u = utilisateur(request);
  if (!(u.roleMaintenance || u.support)) refus("Réservé au personnel Maintenance.", "permission-denied");
  const ref = db().doc(`entries/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists || s.data().type !== "panne") refus("Panne introuvable.", "not-found");
  const e = s.data();
  if (e.statut === "termine") refus("Cette panne est déjà terminée.");
  const now = Date.now(); const note = texte(request.data?.note, 200) || "En attente — aucune évolution";
  await ref.update({ cycle: FieldValue.arrayUnion(etapeCycle("sans_evolution", { at: now, par: signature(u), note })) });
  await db().doc(`mnt_activite/sansevol_${ref.id}_${jourDe(now)}`).set({ site: e.site || "Non affecté", nature: "sans_evolution", materiel: e.camion || null, at: now,
    cle: `sansevol_${ref.id}_${jourDe(now)}`, par: signature(u), note });
  return { ok: true };
}

/** Heures de relance et heure limite (Direction ou support) */
async function enregistrerConfigRelances(request) {
  const u = utilisateur(request);
  if (!(u.support || u.roleCaisse === "DG")) refus("Réservé à la Direction.", "permission-denied");
  const c = fusionnerConfigRelances(request.data);
  await db().doc("mnt_config/relances").set({ ...c, majLe: Date.now(), majPar: signature(u) });
  return { ok: true, ...c };
}

export const COMMANDES_RELANCES = { confirmerRAS, signalerSansEvolution, enregistrerConfigRelances };

// ---------------------------------------------------------------- Planificateur (toutes les 15 minutes)
/**
 * Relance (11 h, 15 h) : chaque personne attendue dont le site n'a encore ni information ni RAS reçoit « ajoutez une
 * information ou confirmez RAS ». Heure limite (19 h) : chaque site contrôlé est figé (aucune donnée / RAS / activité) ;
 * un site silencieux déclenche une alerte à la Direction générale et au responsable Maintenance (site, dernière saisie,
 * équipe attendue, durée depuis la dernière mise à jour). Un seul envoi par créneau et par jour.
 */
export async function tournerRelancesMaintenance(maintenant = Date.now()) {
  const cfg = await lireConfig();
  const creneau = creneauDu(maintenant, cfg);
  if (!creneau) return null;
  const date = jourDe(maintenant);
  const refJour = db().doc(`mnt_relances_jour/${date}_${creneau.heure.replace(":", "h")}`);
  try { await refJour.create({ date, ...creneau, at: maintenant }); } catch { return null; } // déjà fait pour ce créneau
  const [comptes, affectations, pointage, parc, activites] = await Promise.all([
    db().collection("utilisateurs").get().then((s) => s.docs.map((d) => ({ uid: d.id, ...d.data() })).filter(estServiceMaintenance)),
    db().collection("ops_affectations").where("statut", "==", "actif").get().then((s) => s.docs.map((d) => d.data())),
    db().collection("pointage_jours").where("date", "==", date).get().then((s) => s.docs.map((d) => d.data())),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => d.data()).filter((m) => !m.retire)),
    db().collection("mnt_activite").where("at", ">", maintenant - 45 * 86400000).get().then((s) => s.docs.map((d) => d.data())),
  ]);
  const attendus = personnelAttendu({ comptes, affectations, pointage });
  const sites = sitesControles(attendus, parc);
  const statuts = Object.fromEntries(sites.map((s) => [s, statutSite(s, date, activites)]));
  if (creneau.sorte === "relance") {
    const cibles = attendus.filter((p) => statuts[p.site]?.statut === "aucune");
    for (const site of [...new Set(cibles.map((p) => p.site))]) {
      await prevenir(cibles.filter((p) => p.site === site).map((p) => p.uid), { titre: `🛠️ Maintenance ${site} : votre journée`, corps: "Ajoutez une information (panne, intervention, entretien, pièce…) ou confirmez « RAS ».", tag: `mnt-journee-${date}-${creneau.heure}` }).catch(() => {});
    }
    await refJour.update({ destinataires: cibles.map((p) => p.nom), sites: [...new Set(cibles.map((p) => p.site))] });
    return { sorte: "relance", personnes: cibles.length };
  }
  // Heure limite : statut figé de chaque site, alerte pour les sites silencieux
  const cfgOps = await lireCfgOps();
  const dg = (await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get()).docs.filter((d) => d.data().actif !== false).map((d) => d.id);
  const resp = [...comptes.filter((c) => c.roleMaintenance === "responsable").map((c) => c.uid), ...cfgOps.maintenance.map((x) => x.uid)];
  let silencieux = 0;
  for (const site of sites) {
    const st = statuts[site];
    const der = derniereSaisie(site, activites);
    const equipe = attendus.filter((p) => p.site === site).map((p) => p.nom);
    const doc = { ...st, derniereSaisie: der, attendus: equipe, figeLe: maintenant, alerte: st.statut === "aucune" };
    await db().doc(`mnt_sites_jour/${date}_${cleSite(site)}`).set(doc);
    if (st.statut !== "aucune") continue;
    silencieux++;
    const depuis = der ? `dernière saisie il y a ${Math.round((maintenant - der) / 3600000)} h` : "aucune saisie connue";
    await prevenir([...dg, ...resp], { titre: `🔕 Site silencieux : ${site}`, corps: couperAuMot(`Aucune information ni RAS aujourd'hui · ${depuis}${equipe.length ? ` · attendus : ${equipe.join(", ")}` : ""}`, 230),
      tag: `mnt-silence-${site}-${date}` }, "/?module=maintenance&vue=sites").catch(() => {});
  }
  await refJour.update({ sites: sites.length, silencieux });
  return { sorte: "limite", sites: sites.length, silencieux };
}
export const relancesMaintenance = onSchedule({ schedule: "every 15 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  const r = await tournerRelancesMaintenance();
  if (r) console.log("Relances Maintenance :", JSON.stringify(r));
});
