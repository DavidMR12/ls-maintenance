// Planificateur et commandes du pointage, avec une base Firestore simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → données
const envoyes = [];
const fusion = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    // Chemin pointé (« soir.compteurFin ») : comme Firestore, met à jour le champ imbriqué
    if (k.includes(".")) { const [a, c] = k.split("."); r[a] = { ...(r[a] || {}), [c]: v }; continue; }
    if (v === "__suppr") { delete r[k]; continue; }
    r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v;
  }
  return r;
};
const docRef = (chemin) => ({
  path: chemin,
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }),
  set: async (d, o) => { base.set(chemin, o?.merge ? fusion(base.get(chemin), d) : fusion({}, d)); },
  update: async (d) => { base.set(chemin, fusion(base.get(chemin), d)); },
  delete: async () => { base.delete(chemin); },
});
let auto = 0;
const collectionRef = (nom) => ({
  doc: (x) => docRef(`${nom}/${x || `auto${++auto}`}`),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
  where: (champ, op, valeurs) => ({
    get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && (op === "array-contains" ? (base.get(k)[champ] || []).includes(valeurs) : op === ">=" ? base.get(k)[champ] >= valeurs : op === "==" ? base.get(k)[champ] === valeurs : valeurs.includes(base.get(k)[champ])))
      .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
  }),
});
const db = {
  doc: docRef,
  collection: collectionRef,
  runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d, o) => r.set(d, o), update: (r, d) => r.update(d), delete: (r) => r.delete() }),
};
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), delete: () => "__suppr" },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));

const { tournerRappels, tournerAlertesJours, COMMANDES_POINTAGE } = await import("./pointage.js");

const t = (h, m = 0) => Date.UTC(2026, 9, 14, h, m);
const PHOTO = { id: "p", path: "photos/pointage/p.jpg", url: "https://firebasestorage.googleapis.com/p" };
import { estResponsableNomme } from "./shared/pointage/index.js";
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });

beforeEach(() => {
  // Les déclarations prennent la date du jour : on fixe l'horloge au 14/10/2026
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 12, 0)));
  base.clear(); envoyes.length = 0;
  base.set("pointage_config/config", { actif: true, sitesPilotes: [], superviseurs: [{ uid: "sup1", nom: "ASSEKE" }, { uid: "sup2", nom: "SEKA" }] });
  base.set("pointage_equipes/tous", { membres: [{ cle: "u:ch1", nom: "KOUASSI JEAN", uid: "ch1" }, { cle: "n:yao-paul", nom: "YAO PAUL", uid: null }] });
  // Processus de Mme SOULAMA (08/11/2026) : seules les personnes planifiées par la RH sont attendues
  for (const nom of ["KOUASSI JEAN", "YAO PAUL"]) base.set(`planning/${nom}`, { nom, poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-09-01" });
  for (const uid of ["ch1", "sup1", "sup2"]) base.set(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  // Responsables : Équipe du jour ouverte avec leur code personnel (functions/code-personnel.js)
  for (const uid of ["sup1", "sup2"]) base.set(`deverrouillages/${uid}`, { pointage: { toMillis: () => Date.now() + 3600000 } });
});

describe("hors connexion (TEC-03, TEC-04, REC34, REC46)", () => {
  const matin = Date.UTC(2026, 9, 13, 8, 30);
  const decl = (o = {}) => ({ site: "Tongon", situation: "repos", photo: PHOTO, horsLigneId: "h1", heureAppareil: matin, depuisFile: true, ...o });
  const soir = "pointage_jours/2026-10-13_u:ch1";
  it("garde la date de saisie, signale l'envoi tardif ; reçue deux fois, une seule prise en compte", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    const j = base.get(soir);
    expect(j).toMatchObject({ date: "2026-10-13", etat: "declaree", situation: "repos", horsLigneIds: ["h1"] });
    expect(j.declaration).toMatchObject({ horsLigne: true, horlogeSuspecte: false, heureAppareil: matin });
    expect(j.histo).toHaveLength(1);
    expect(base.has("pointage_jours/2026-10-14_u:ch1")).toBe(false);
  });
  it("une journée « non renseignée » se complète ; le soir suit le matin ; un relevé plus récent du camion reste le dernier", async () => {
    base.set(soir, { date: "2026-10-13", cle: "u:ch1", etat: "non_renseignee" });
    base.set("pointage_compteurs/1791LR01", { valeur: 5000, date: "2026-10-14" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 4000 })));
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { photo: PHOTO, compteurFin: 4100, horsLigneId: "h2", heureAppareil: matin + 3600000, depuisFile: true }));
    expect(base.get(soir)).toMatchObject({ etat: "declaree", soir: { etat: "declaree", compteurFin: 4100 } });
    expect(base.get("pointage_compteurs/1791LR01")).toMatchObject({ valeur: 5000, date: "2026-10-14" });
  });
  it("ce qui ne peut être retenu n'est pas perdu : journée confirmée, autre déclaration, trop ancienne ; rejouée, une seule trace", async () => {
    base.set(soir, { date: "2026-10-13", cle: "u:ch1", uid: "ch1", etat: "validee", situation: "repos" });
    const r = await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    expect(r.nonRetenue).toMatch(/confirmée/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    expect(base.get(soir).tentatives).toHaveLength(1);
    expect(base.get(soir)).toMatchObject({ etat: "validee" });
    base.set(soir, { date: "2026-10-13", cle: "u:ch1", etat: "declaree", situation: "mission", declaration: { par: { uid: "sup1" }, recuLe: matin + 60000 } });
    expect((await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ horsLigneId: "h3" })))).nonRetenue).toMatch(/autre déclaration/);
    expect(base.get(soir).situation).toBe("mission");
    const vieux = Date.UTC(2026, 9, 1, 8);
    expect((await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ horsLigneId: "h4", heureAppareil: vieux })))).nonRetenue).toMatch(/trop ancienne/);
    expect(base.get("pointage_jours/2026-10-01_u:ch1")).toMatchObject({ etat: "non_renseignee", tentatives: [expect.objectContaining({ id: "h4" })] });
  });
  it("heure du téléphone dans le futur : date du serveur et anomalie ; hors reprise de file, un refus reste un refus", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ heureAppareil: Date.UTC(2026, 9, 20, 8) })));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").declaration).toMatchObject({ horlogeSuspecte: true });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos" }))).rejects.toThrow(/Photo/);
  });
  it("pointage assisté repris de la file : date de saisie gardée, non retenu = sur la journée de la personne, jamais pour un non-responsable", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl({ cle: "n:yao-paul", motifAssistance: "Sans téléphone" })));
    expect(base.get("pointage_jours/2026-10-13_n:yao-paul").declaration).toMatchObject({ assiste: true, horsLigne: true, par: { uid: "sup1" } });
    base.set("pointage_jours/2026-10-12_n:yao-paul", { date: "2026-10-12", etat: "validee" });
    const r = await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl({ cle: "n:yao-paul", motifAssistance: "Sans téléphone", horsLigneId: "h9", heureAppareil: Date.UTC(2026, 9, 12, 9) })));
    expect(r.nonRetenue).toMatch(/confirmée/);
    expect(base.get("pointage_jours/2026-10-12_n:yao-paul").tentatives[0]).toMatchObject({ id: "h9", par: { uid: "sup1" } });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ cle: "n:yao-paul", motifAssistance: "x", horsLigneId: "h10" })))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("planning : jamais bloquant (08/11/2026), mais localisation exigée en cas d'écart (09/11/2026) ; au travail un jour de repos au planning → écart signalé ; non planifié pointable", async () => {
    base.set("planning_lignes/2026-10_KOUASSI JEAN", { cle: "KOUASSI JEAN", mois: "2026-10", j: { 14: { c: "R" } } });
    // 09/11/2026 : écart avec le planning → localisation obligatoire
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 10, photo: PHOTO })))
      .rejects.toThrow(/localisation/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 10, photo: PHOTO, gps: { lat: 9.4, lng: -5.6, precision: 20 } }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").ecartPlanning).toMatch(/planning/);
    base.delete("planning/YAO PAUL");
    // Pointage assisté : écart avec le planning (travail prévu, déclaré en repos) accepté sans localisation
    base.set("planning_lignes/2026-10_YAO PAUL", { cle: "YAO PAUL", mois: "2026-10", j: { 14: { c: "J" } } });
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Sans téléphone" }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").situation).toBe("repos");
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").ecartPlanning).toBe("Travail prévu au planning");
  });
  it("alerte J20 puis J22 : une seule alerte, notifiée à chaque palier ; close au repos confirmé", async () => {
    base.set("pointage_config/config", { actif: true, sitesPilotes: [], enServiceDepuis: "2026-09-01", superviseurs: [{ uid: "sup1", nom: "ASSEKE" }] });
    const midi = (j) => Date.UTC(2026, 8, j, 23);
    for (let i = 1; i <= 20; i++) { const d = `2026-09-${String(i).padStart(2, "0")}`; base.set(`pointage_jours/${d}_u:ch1`, { date: d, cle: "u:ch1", etat: "declaree", situation: "mission" }); }
    await tournerAlertesJours(midi(20));
    await tournerAlertesJours(midi(20));
    const id = "pointage_alertes/u:ch1_2026-09-01";
    expect(base.get(id)).toMatchObject({ n: 20, palier: 20, statut: "active", incomplet: true });
    expect(envoyes).toHaveLength(1);
    for (const j of [21, 22]) base.set(`pointage_jours/2026-09-${j}_u:ch1`, { date: `2026-09-${j}`, cle: "u:ch1", etat: "validee", situation: "sans_camion" });
    await tournerAlertesJours(midi(22));
    expect(base.get(id)).toMatchObject({ n: 22, palier: 22 });
    expect(envoyes).toHaveLength(2);
    expect(envoyes[1].data.corps).not.toMatch(/malad|repos :/i);
    base.set("pointage_jours/2026-09-23_u:ch1", { date: "2026-09-23", cle: "u:ch1", etat: "validee", situation: "repos" });
    await tournerAlertesJours(midi(23));
    expect(base.get(id).statut).toBe("close");
    expect(envoyes).toHaveLength(2);
  });
  it("pointage assisté : jamais antidaté", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl({ cle: "n:yao-paul", depuisFile: false, motifAssistance: "Sans téléphone" })));
    expect(base.has("pointage_jours/2026-10-14_n:yao-paul")).toBe(true);
    expect(base.has("pointage_jours/2026-10-13_n:yao-paul")).toBe(false);
  });
});

describe("planificateur du pointage (matin 8 h, soir 21 h)", () => {
  it("rien avant 8 h ; à 8 h : notification au chauffeur, alerte aux deux responsables pour la personne sans compte", async () => {
    expect((await tournerRappels(t(7, 50))).personnes).toBe(0);
    await tournerRappels(t(8, 0));
    expect(envoyes.map((e) => e.tokens)).toEqual([["jeton-ch1"], ["jeton-sup1", "jeton-sup2"]]);
    expect(envoyes[1].data.corps).toContain("YAO PAUL");
    expect(base.get("pointage_jours/2026-10-14_u:ch1").rappels).toHaveLength(1);
  });
  it("congé validé par les RH : ni rappel ni « non renseignée » ; un congé en attente ne dispense pas", async () => {
    base.set("rh_conges/c1", { agent: "Kouassi  Jean", nature: "exceptionnel", statut: "accorde", motif: "Mariage", jours: ["2026-10-14"] });
    base.set("rh_conges/c2", { agent: "YAO PAUL", nature: "exceptionnel", statut: "attente", jours: ["2026-10-14"] });
    await tournerRappels(t(8, 0));
    expect(envoyes.some((e) => e.tokens.includes("jeton-ch1"))).toBe(false);
    expect(base.has("pointage_jours/2026-10-14_u:ch1")).toBe(false);
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").rappels).toHaveLength(1);
    await tournerRappels(t(20, 5));
    expect(base.has("pointage_jours/2026-10-14_u:ch1")).toBe(false);
    // Le responsable reçoit la clé, jamais la nature ni le motif
    expect(await COMMANDES_POINTAGE.congesDuJourPointage(req("sup1", {}))).toEqual({ cles: ["u:ch1"] });
    await expect(COMMANDES_POINTAGE.congesDuJourPointage(req("ch1", {}))).rejects.toThrow(/responsables/);
  });
  it("mise en service datée par le serveur : une valeur envoyée par l'écran est ignorée", async () => {
    base.set("pointage_config/config", { actif: false });
    base.set("deverrouillages/dg", { pointage: { toMillis: () => Date.now() + 3600000 } });
    await COMMANDES_POINTAGE.enregistrerConfigPointage(req("dg", { actif: true, enServiceDepuis: "2020-01-01" }, "DG"));
    expect(base.get("pointage_config/config")).toMatchObject({ enServiceDepuis: "2026-10-14", arreteLe: null });
    await COMMANDES_POINTAGE.enregistrerConfigPointage(req("dg", { actif: false }, "DG"));
    expect(base.get("pointage_config/config")).toMatchObject({ enServiceDepuis: "2026-10-14", arreteLe: "2026-10-14" });
  });
  it("un seul envoi par rang ; une réponse arrête les rappels", async () => {
    await tournerRappels(t(8, 0));
    await tournerRappels(t(8, 10));
    expect(envoyes).toHaveLength(2);
    await COMMANDES_POINTAGE.declarerSituation({ ...req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }), data: { site: "Tongon", situation: "repos", photo: PHOTO } });
    await tournerRappels(t(8, 30));
    expect(envoyes.some((e) => e.tokens.includes("jeton-ch1") && e.data.titre.includes("Rappel"))).toBe(false);
  });
  it("à 20 h : « non renseignée » (jamais une absence) et point aux responsables", async () => {
    await tournerRappels(t(20, 5));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").etat).toBe("non_renseignee");
    expect(envoyes.at(-1).data.titre).toContain("non renseignée");
  });
  it("soir : rappel seulement après une situation de travail, arrêt après la fin de journée", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO }));
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "malade", motifAssistance: "Pas de téléphone" }));
    envoyes.length = 0;
    await tournerRappels(t(21, 0));
    expect(envoyes.map((e) => e.tokens)).toEqual([["jeton-ch1"]]);
    expect(envoyes[0].data.titre).toContain("soir");
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 119000, photo: PHOTO }))).rejects.toThrow(/inférieur/);
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 120180, photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").soir.compteurFin).toBe(120180);
    expect(base.get("pointage_compteurs/1791LR01").valeur).toBe(120180);
    envoyes.length = 0;
    await tournerRappels(t(21, 30));
    expect(envoyes).toHaveLength(0);
  });
  it("changement de camion pendant la journée (13/11/2026) : fin sur le nouveau camion, les deux relevés mis à jour", async () => {
    base.set("pointage_compteurs/AA025BJ01", { vehicule: "AA-025-BJ01", valeur: 44900, unite: "km", date: "2026-10-12", cle: "u:autre" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO }));
    // Sans changement déclaré : refusé, avec l'indication à suivre
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45200, photo: PHOTO }))).rejects.toThrow(/changé de camion/);
    const ch = { vehicule: "AA-025-BJ01", unite: "km", compteurRemise: 120150, compteurPrise: 45000 };
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45200, changement: { ...ch, compteurPrise: 44000 }, photo: PHOTO }))).rejects.toThrow(/dernier relevé/);
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45200, changement: ch, photo: PHOTO }));
    const j = base.get("pointage_jours/2026-10-14_u:ch1");
    expect(j.soir).toMatchObject({ compteurFin: 45200, changement: { vehicule: "AA-025-BJ01", compteurRemise: 120150, compteurPrise: 45000 } });
    expect(base.get("pointage_compteurs/1791LR01")).toMatchObject({ valeur: 120150, fin: true });
    expect(base.get("pointage_compteurs/AA025BJ01")).toMatchObject({ valeur: 45200, fin: true, avant: 44900, cle: "u:ch1" });
    // Correction de la même fin de journée : toujours contrôlée par le relevé d'avant du nouveau camion
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45250, changement: ch, photo: PHOTO }));
    expect(base.get("pointage_compteurs/AA025BJ01").valeur).toBe(45250);
  });
  it("tous les superviseurs sont responsables de tous les sites ; un autre compte ne peut pas pointer pour quelqu'un", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "test test" })))
      .rejects.toThrow(/responsable/);
    await COMMANDES_POINTAGE.declarerSituation(req("sup2", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }));
    const j = base.get("pointage_jours/2026-10-14_n:yao-paul");
    expect(j.superviseurUids).toEqual(["sup1", "sup2"]);
    expect(j.declaration.assiste).toBe(true);
    await COMMANDES_POINTAGE.decisionPointage(req("sup1", { id: "2026-10-14_n:yao-paul", decision: "valider" }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").etat).toBe("validee");
  });
});

describe("code personnel des responsables", () => {
  it("sans ouverture avec le code (ou après 12 h), un responsable ne peut ni pointer pour quelqu'un ni confirmer", async () => {
    base.delete("deverrouillages/sup1");
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" })))
      .rejects.toThrow(/Code personnel/);
    base.set("deverrouillages/sup1", { pointage: { toMillis: () => Date.now() - 1 } });
    await expect(COMMANDES_POINTAGE.decisionPointage(req("sup1", { id: "2026-10-14_n:yao-paul", decision: "valider" }))).rejects.toThrow(/Code personnel/);
  });
  it("Mme KONE TILOKENI et Mme TANO sont responsables avec leur code, sans les réglages ; un autre compte non", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(req("autre", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" })))
      .rejects.toThrow(/responsable/);
    base.set("deverrouillages/kone tilokeni", { pointage: { toMillis: () => Date.now() + 60000 } });
    await COMMANDES_POINTAGE.declarerSituation(req("kone tilokeni", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }, "CAISSE"));
    await COMMANDES_POINTAGE.decisionPointage(req("kone tilokeni", { id: "2026-10-14_n:yao-paul", decision: "valider" }, "CAISSE"));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").etat).toBe("validee");
    await expect(COMMANDES_POINTAGE.enregistrerConfigPointage(req("kone tilokeni", {}, "CAISSE"))).rejects.toThrow(/Direction/);
    expect(estResponsableNomme("TANO AXELLE MARIE-ANDREE")).toBe(true);
    base.delete("pointage_jours/2026-10-14_n:yao-paul");
  });
  it("la Direction n'a pas besoin du code : une connexion suffit (décision du 16/10/2026)", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("dg1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }, "DG"));
    await COMMANDES_POINTAGE.decisionPointage(req("dg1", { id: "2026-10-14_n:yao-paul", decision: "valider" }, "DG"));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").etat).toBe("validee");
  });
});

describe("lien avec les Opérations (affectation)", () => {
  it("site déclaré différent de l'affectation → écart signalé dans la journée ; sans affectation, rien", async () => {
    base.set("ops_affectations/P_KOUASSI_JEAN", { statut: "actif", contexte: "Nassian" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ ecartSite: true, affectationOps: { site: "Nassian", transit: false } });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Nassian", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").ecartSite).toBe(false);
    base.delete("ops_affectations/P_KOUASSI_JEAN");
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ ecartSite: false, affectationOps: null });
  });
});

describe("site déclaré chaque matin", () => {
  it("le site choisi est enregistré ; un site inconnu est refusé ; pointage hors service refusé", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Nassian", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").site).toBe("Nassian");
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Mars", situation: "repos", photo: PHOTO }))).rejects.toThrow(/Site inconnu/);
    base.set("pointage_config/config", { actif: false });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Nassian", situation: "repos", photo: PHOTO }))).rejects.toThrow(/pas encore en service/);
  });
});
describe("correction d'un relevé de compteur mal saisi (08/11/2026)", () => {
  const releve = () => {
    base.set("pointage_jours/2026-10-12_u:ch1", { date: "2026-10-12", cle: "u:ch1", nom: "KOUASSI JEAN", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "1791LR01", compteur: 912000, unite: "km" }, histo: [] });
    base.set("pointage_compteurs/1791LR01", { vehicule: "1791LR01", valeur: 912000, unite: "km", date: "2026-10-12", cle: "u:ch1", avant: 120000 });
  };
  const decl = { cle: "u:ch1", site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120300, photo: PHOTO, motifAssistance: "Téléphone en panne" };
  it("le relevé faux bloque ; un responsable le corrige (journée + compteur, historique) ; le pointage passe ensuite", async () => {
    releve();
    expect((await COMMANDES_POINTAGE.dernierCompteurPointage(req("sup1", { vehicule: "1791lr01" }))).releve).toMatchObject({ valeur: 912000, date: "2026-10-12", nom: "KOUASSI JEAN", fin: false });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", decl))).rejects.toThrow();
    const r = await COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 120200, motif: "Compteur mal lu" }));
    expect(r).toMatchObject({ ok: true, ancienne: 912000, valeur: 120200 });
    expect(base.get("pointage_compteurs/1791LR01")).toMatchObject({ valeur: 120200, date: "2026-10-12", corrige: { ancienne: 912000, nouvelle: 120200, motif: "Compteur mal lu", par: { uid: "sup1" } } });
    const j = base.get("pointage_jours/2026-10-12_u:ch1");
    expect(j.details.compteur).toBe(120200);
    expect(j.etat).toBe("validee");
    expect(j.histo.at(-1).action).toBe("Compteur du matin corrigé : 912000 → 120200 km");
    expect(j.correctionsCompteur).toHaveLength(1);
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ etat: "declaree", details: { compteur: 120300 } });
  });
  it("réservé aux responsables avec leur code ; motif et valeur exigés", async () => {
    releve();
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("ch1", { vehicule: "1791LR01", valeur: 120200, motif: "Compteur mal lu" }, "CHAUF"))).rejects.toThrow(/responsable/);
    base.delete("deverrouillages/sup2");
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup2", { vehicule: "1791LR01", valeur: 120200, motif: "Compteur mal lu" }))).rejects.toThrow(/Code personnel/);
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 120200, motif: "" }))).rejects.toThrow(/motif/);
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: "", motif: "Compteur mal lu" }))).rejects.toThrow(/valeur/);
    expect(base.get("pointage_compteurs/1791LR01").valeur).toBe(912000);
  });
  it("relevé du soir : corrigé dans la fin de journée, jamais sous le départ du même jour", async () => {
    releve();
    base.set("pointage_jours/2026-10-12_u:ch1", { ...base.get("pointage_jours/2026-10-12_u:ch1"), details: { vehicule: "1791LR01", compteur: 120000, unite: "km" }, soir: { etat: "declaree", compteurFin: 912000 } });
    base.set("pointage_compteurs/1791LR01", { ...base.get("pointage_compteurs/1791LR01"), fin: true });
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 119000, motif: "Compteur mal lu" }))).rejects.toThrow(/inférieur/);
    await COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 120180, motif: "Compteur mal lu" }));
    expect(base.get("pointage_jours/2026-10-12_u:ch1").soir).toMatchObject({ etat: "declaree", compteurFin: 120180 });
  });
});
describe("service de nuit : fin de service de la veille le lendemain matin (08/11/2026)", () => {
  const nuit = () => base.set("pointage_jours/2026-10-13_n:yao-paul", { date: "2026-10-13", cle: "n:yao-paul", nom: "YAO PAUL", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "1791LR01", compteur: 120000, unite: "km" }, soir: { etat: "non_renseignee" }, histo: [] });
  const fin = { cle: "n:yao-paul", photo: PHOTO, compteurFin: 120250, motifAssistance: "Service de nuit fini à 4 h" };
  it("à 6 h, le superviseur ferme la journée de la veille ; sans « veille », la journée du jour reste exigée", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 6, 0)));
    nuit();
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", fin))).rejects.toThrow(/situation du matin/);
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", { ...fin, veille: true }));
    const j = base.get("pointage_jours/2026-10-13_n:yao-paul");
    expect(j.soir).toMatchObject({ etat: "declaree", compteurFin: 120250 });
    expect(j.histo.at(-1).action).toMatch(/le lendemain \(service de nuit\)/);
    expect(base.has("pointage_jours/2026-10-14_n:yao-paul")).toBe(false);
  });
  it("après midi : refusé, à régulariser avec les RH ; personne sans journée la veille : refusé", async () => {
    nuit();
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", { ...fin, veille: true }))).rejects.toThrow(/avant 12 h/);
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 6, 0)));
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", { ...fin, cle: "u:ch1", veille: true }))).rejects.toThrow(/veille à fermer/);
  });
});

describe("modification et suppression d'un pointage (RAF, Direction, support — 22/11/2026)", () => {
  const id = "pointage_jours/2026-10-14_u:ch1";
  beforeEach(async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    base.set("deverrouillages/raf1", { pointage: { toMillis: () => Date.now() + 3600000 } });
  });
  it("refusée au superviseur ; la RAF modifie avec un motif, tracé", async () => {
    await expect(COMMANDES_POINTAGE.corrigerPointage(req("sup1", { id: "2026-10-14_u:ch1", situation: "malade", motif: "Erreur de saisie" }))).rejects.toThrow(/RAF/);
    await expect(COMMANDES_POINTAGE.corrigerPointage(req("raf1", { id: "2026-10-14_u:ch1", situation: "malade" }, "RAF"))).rejects.toThrow(/motif/);
    const r = await COMMANDES_POINTAGE.corrigerPointage(req("raf1", { id: "2026-10-14_u:ch1", situation: "malade", motif: "Erreur du superviseur" }, "RAF"));
    expect(r.resume).toMatch(/Repos → Malade/);
    const j = base.get(id);
    expect(j.situation).toBe("malade");
    expect(j.corrections[0]).toMatchObject({ motif: "Erreur du superviseur", par: { uid: "raf1" } });
    expect(j.histo.at(-1).action).toMatch(/Pointage modifié/);
  });
  it("la Direction supprime : copie dans les suppressions, journée retirée", async () => {
    await COMMANDES_POINTAGE.supprimerPointage(req("dg1", { id: "2026-10-14_u:ch1", motif: "Pointage en double" }, "DG"));
    expect(base.has(id)).toBe(false);
    const trace = [...base.entries()].find(([k]) => k.startsWith("suppressions/"))[1];
    expect(trace).toMatchObject({ collection: "pointage_jours", motif: "Pointage en double", donnees: { situation: "repos" } });
  });
  it("une journée dans un lot de rations ne se supprime pas", async () => {
    base.set("rations_droits/2026-10-14_u:ch1", { lot: "RAT-9", libere: false });
    await expect(COMMANDES_POINTAGE.supprimerPointage(req("dg1", { id: "2026-10-14_u:ch1", motif: "Pointage en double" }, "DG"))).rejects.toThrow(/RAT-9/);
  });
});
