// =============================================================
// Maintenance V5 — lot M3 : anomalies signalées par les OPÉRATIONS (comparées à l'état Maintenance, vue DG) et
// catalogue des pièces compatibles (cahier intégral V5.0, §13, §19). Logique : shared/maintenance/rapports.js.
//
// Collections (écrites uniquement ici) :
//   ops_anomalies_materiel/{id}   signalement Opérations : matériel, site, nature, gravité, auteur ; comparaison avec la
//                                 Maintenance AU MOMENT du signalement (conservée), résolution datée, relances de la DG
//   mnt_referentiels/catalogue    catalogue des pièces (par marque / modèle) : complété à chaque demande, validé par le
//                                 responsable Maintenance (références alternatives)
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { comparerAnomalie, NATURES_ANOMALIE } from "./shared/maintenance/rapports.js";
import { cleMateriel, GRAVITES } from "./shared/maintenance/etats.js";
import { FAMILLES_PIECES, UNITES } from "./shared/maintenance/pieces.js";
import { fusionnerConfigOps, peutEcrireSur, HORS_SITE } from "./shared/operations/index.js";
import { couperAuMot } from "./shared/texte.js";

const db = () => getFirestore();
class ErreurPil extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurPil(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?vue=dispo" }, "maintenance");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?vue=dispo", tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const estResponsableMaintenance = (u, cfg) => u.support || u.roleMaintenance === "responsable" || cfg.maintenance.some((x) => x.uid === u.uid);
async function responsablesMaintenance(cfg) {
  const s = await db().collection("utilisateurs").where("roleMaintenance", "==", "responsable").get();
  return [...s.docs.filter((d) => d.data().actif !== false).map((d) => d.id), ...cfg.maintenance.map((x) => x.uid)];
}
const superviseursDuSite = (cfg, site) => cfg.superviseurs.filter((x) => (site === HORS_SITE ? x.horsSite : x.sites.includes(site))).map((x) => x.uid);
async function uidsDG() {
  const s = await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}

/** Signalement d'une anomalie matériel par les Opérations (acteurs nommés, Direction, support) */
async function signalerAnomalieMateriel(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!(u.support || u.roleCaisse === "DG" || cfg.acteurUids.includes(u.uid))) refus("Réservé aux acteurs des Opérations.", "permission-denied");
  const v = request.data || {};
  const immat = texte(v.immat, 30).toUpperCase();
  if (!immat) refus("Choisir le matériel.");
  const nature = NATURES_ANOMALIE[v.nature] ? v.nature : null;
  if (!nature) refus("Choisir la nature de l'anomalie.");
  const description = texte(v.description, 500);
  if (description.length < 4) refus("Décrire l'anomalie.");
  const m = (await db().doc(`mnt_parc/${cleMateriel(immat)}`).get()).data() || null;
  const site = texte(v.site, 60) || m?.site || "";
  const now = Date.now();
  const a = { immat, cle: cleMateriel(immat), site, nature, gravite: GRAVITES[v.gravite] ? v.gravite : "moyenne", description, par: signature(u), at: now };
  const comparaison = comparerAnomalie(a, m, now);
  const ref = db().collection("ops_anomalies_materiel").doc();
  await ref.set({ ...a, id: ref.id, comparaison, maintenanceAuSignalement: m ? { etat: comparaison.etat, depuis: m.depuis || null, confirmeLe: m.confirmeLe || null, site: m.site || null, panneActive: m.panneActive || null } : null,
    resoluLe: null, relances: [], histo: [{ at: now, par: signature(u), action: "Signalée" }] });
  const dest = [...superviseursDuSite(cfg, site || HORS_SITE), ...(await responsablesMaintenance(cfg)), ...(comparaison.niveau === "rouge" ? await uidsDG() : [])];
  await prevenir(dest, { titre: `${comparaison.niveau === "rouge" ? "🔴 Divergence" : "⚠️ Anomalie"} Opérations : ${immat}`, corps: couperAuMot(`${site} · ${NATURES_ANOMALIE[nature]} · ${description}`, 180), tag: `anomalie-${ref.id}` }).catch(() => {});
  return { ok: true, id: ref.id, niveau: comparaison.niveau };
}

/** Résolution (responsable Maintenance, superviseur du site, responsable des opérations) : la comparaison initiale reste */
async function resoudreAnomalieMateriel(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const ref = db().doc(`ops_anomalies_materiel/${texte(request.data?.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Anomalie introuvable.", "not-found");
  const a = s.data();
  if (!(estResponsableMaintenance(u, cfg) || peutEcrireSur(u, cfg, a.site || HORS_SITE))) refus("Résolution réservée au responsable Maintenance, au superviseur du site et aux responsables des opérations.", "permission-denied");
  if (a.resoluLe) refus("Anomalie déjà résolue.");
  const note = texte(request.data?.note, 500);
  if (note.length < 4) refus("Indiquer la vérification faite et la conclusion.");
  await ref.update({ resoluLe: Date.now(), resoluPar: signature(u), resolution: note, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Résolue", note }) });
  return { ok: true };
}

/** La Direction (lecture seule sur le constat) notifie le responsable compétent */
async function relancerAnomalieMateriel(request) {
  const u = utilisateur(request);
  if (!(u.roleCaisse === "DG" || u.support)) refus("Réservé à la Direction.", "permission-denied");
  const cfg = await lireCfgOps();
  const ref = db().doc(`ops_anomalies_materiel/${texte(request.data?.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Anomalie introuvable.", "not-found");
  const a = s.data();
  const note = texte(request.data?.note, 300);
  await ref.update({ relances: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), note }) });
  await prevenir([...superviseursDuSite(cfg, a.site || HORS_SITE), ...(await responsablesMaintenance(cfg))], { titre: `📣 La Direction demande une vérification : ${a.immat}`, corps: `${a.site} · ${NATURES_ANOMALIE[a.nature]}${note ? ` · ${note}` : ""}`, tag: `anomalie-${s.id}-dg` }).catch(() => {});
  return { ok: true };
}

/** Catalogue des pièces compatibles : modifié et validé par le responsable Maintenance (RAF / DG / support aussi) */
async function enregistrerCatalogue(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!(estResponsableMaintenance(u, cfg) || ["RAF", "DG"].includes(u.roleCaisse))) refus("Réservé au responsable Maintenance.", "permission-denied");
  const items = (Array.isArray(request.data?.items) ? request.data.items : []).slice(0, 2000).map((x) => ({
    marque: texte(x.marque, 60), famille: FAMILLES_PIECES[x.famille] ? x.famille : "autre", sousSysteme: texte(x.sousSysteme, 80), designation: texte(x.designation, 160),
    ref: texte(x.ref, 60).toUpperCase(), alternative: texte(x.alternative, 60).toUpperCase(), unite: UNITES.includes(x.unite) ? x.unite : "pièce", valide: x.valide === true,
  })).filter((x) => x.designation);
  await db().doc("mnt_referentiels/catalogue").set({ items, majLe: Date.now(), majPar: signature(u) });
  return { ok: true, items: items.length };
}

export const COMMANDES_PILOTAGE = { signalerAnomalieMateriel, resoudreAnomalieMateriel, relancerAnomalieMateriel, enregistrerCatalogue };
