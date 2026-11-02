// Module RH V2, lot RH2 : calcul serveur de la traçabilité des conducteurs, avec une base Firestore simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → { data, v }
let compteur = 0;
const envoyes = [];
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v && typeof v === "object" && "__inc" in v ? (Number(r[k]) || 0) + v.__inc : v;
  return r;
};
const ecrire = (chemin, d, fusion) => {
  const ancien = base.get(chemin);
  base.set(chemin, { data: fusion ? union(ancien?.data, d) : union({}, d), v: (ancien?.v || 0) + 1 });
};
const snap = (chemin) => ({ exists: base.has(chemin), data: () => base.get(chemin)?.data, id: chemin.split("/").pop(), ref: docRef(chemin) });
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => snap(chemin),
  set: async (d, o) => ecrire(chemin, d, o?.merge),
  update: async (d) => { if (!base.has(chemin)) throw new Error("absent"); ecrire(chemin, d, true); },
  delete: async () => { base.delete(chemin); },
  create: async (d) => { if (base.has(chemin)) throw Object.assign(new Error("already exists"), { code: 6 }); ecrire(chemin, d); },
});
const dansCollection = (nom) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && k.split("/").length === 2);
const collectionRef = (nom) => ({
  nom,
  doc: (id) => docRef(`${nom}/${id || `auto${++compteur}`}`),
  add: async (d) => { const r = docRef(`${nom}/auto${++compteur}`); await r.set(d); return r; },
  get: async () => ({ docs: dansCollection(nom).map(snap) }),
  where: (champ, op, val) => requete(nom, [[champ, op, val]]),
});
const requete = (nom, filtres) => {
  const docs = () => dansCollection(nom).filter((k) => filtres.every(([champ, op, val]) => {
    const x = base.get(k).data[champ];
    return op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : op === ">" ? x != null && x > val : op === "<=" ? x != null && x <= val : x === val;
  })).map(snap);
  const q = { estRequete: true, docs, get: async () => { const d = docs(); return { docs: d, empty: !d.length, size: d.length }; },
    where: (c, o, v) => requete(nom, [...filtres, [c, o, v]]), limit: () => q };
  return q;
};
const db = {
  doc: docRef,
  collection: collectionRef,
  async runTransaction(fn) {
    for (let essai = 0; essai < 5; essai++) {
      const lus = new Map(); const ecritures = [];
      const tx = {
        get: async (r) => {
          if (r.estRequete) { const d = r.docs(); return { docs: d, empty: !d.length }; }
          if (r.nom && !r.path) { const d = dansCollection(r.nom).map(snap); return { docs: d, empty: !d.length }; }
          lus.set(r.path, base.get(r.path)?.v || 0); return snap(r.path);
        },
        create: (r, d) => { if (base.has(r.path)) throw new Error("existe déjà"); ecritures.push(() => ecrire(r.path, d)); },
        set: (r, d, o) => ecritures.push(() => ecrire(r.path, d, o?.merge)),
        update: (r, d) => ecritures.push(() => ecrire(r.path, d, true)),
        delete: (r) => ecritures.push(() => base.delete(r.path)),
      };
      const res = await fn(tx);
      await Promise.resolve();
      if ([...lus].every(([p, v]) => (base.get(p)?.v || 0) === v)) { ecritures.forEach((w) => w()); return res; }
    }
    throw new Error("Transaction abandonnée");
  },
};
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), increment: (n) => ({ __inc: n }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));

vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {} }));
const { COMMANDES_RH_TRACABILITE: C, tournerTracabiliteRH } = await import("./rh-tracabilite.js");
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const docs = (col) => dansCollection(col).map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));
const MAINTENANT = Date.parse("2026-12-10T12:00:00Z");

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("rh_salaries/LS-0001", { matricule: "LS-0001", nom: "KOUASSI JEAN", uid: "jean", groupe: "chauffeurs", statut: "actif" });
  ecrire("rh_salaries/LS-0002", { matricule: "LS-0002", nom: "YAO PAUL", groupe: "chauffeurs", statut: "actif" });
  ecrire("rh_config/config", { habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }], habiliteUids: ["oumou"] });
  ecrire("ops_config/config", { responsables: [{ uid: "kamara", nom: "KAMARA JAMES IBRAHIM" }], superviseurs: [{ uid: "supT", nom: "SUP", sites: ["Tongon"] }] });
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
  for (const uid of ["dg", "oumou", "kamara"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  ecrire("ops_convois/CV1", { id: "CV1", contexte: "Tongon", destination: "Abidjan", date: "2026-10-01", statut: "arrive", departAt: Date.parse("2026-10-01T06:00:00Z"), arriveeAt: Date.parse("2026-10-01T18:00:00Z"), vehicules: [{ immat: "1791LR01", chauffeurNom: "KOUASSI JEAN" }] });
  ecrire("pointage_jours/2026-10-09_u:jean", { date: "2026-10-09", uid: "jean", nom: "KOUASSI JEAN", situation: "en_fonction_camion", details: { vehicule: "3003BB01" } });
  for (const [id, camion, ts] of [["p1", "1791LR01", "2026-10-01T10:00:00Z"], ["p2", "3003BB01", "2026-10-09T15:00:00Z"]]) ecrire(`entries/${id}`, { type: "panne", camion, ts });
  ecrire("entries/n1", { type: "incident_pneu", camion: "1791LR01", date_incident: "2026-10-01T12:00:00Z", incident_type: "crevaison", ts: "2026-10-01T13:00:00Z" });
  for (const d of ["2026-10-02", "2026-10-03", "2026-10-20", "2026-11-05", "2026-11-25"]) ecrire(`rh_absences/YAO_PAUL_${d}`, { cle: "YAO_PAUL", agent: "YAO PAUL", date: d, type: "non_justifiee", duree: "journee" });
  ecrire("rh_conges/c1", { cle: "YAO_PAUL", agent: "YAO PAUL", nature: "maladie", statut: "justifie", jours: ["2026-12-01", "2026-12-02"] });
});

describe("RH2 — calcul serveur de la traçabilité", () => {
  it("Pointage en service : conduite sans pointage et journée à régulariser, classée par les RH sans toucher au Pointage", async () => {
    ecrire("pointage_config/config", { actif: true, enServiceDepuis: "2026-09-01" });
    ecrire("pointage_equipes/tous", { membres: [{ cle: "u:jean", nom: "KOUASSI JEAN", uid: "jean" }] });
    const jour = { date: "2026-10-01", cle: "u:jean", uid: "jean", nom: "KOUASSI JEAN", etat: "non_renseignee" };
    ecrire("pointage_jours/2026-10-01_u:jean", jour);
    await tournerTracabiliteRH(MAINTENANT);
    expect(base.get("rh_parcours/LS-0001").data.anomalies).toEqual([expect.objectContaining({ date: "2026-10-01", situation: "manquant" })]);
    const liste = base.get("rh_regularisation/liste").data;
    expect(liste).toMatchObject({ total: 1, lignes: [{ id: "2026-10-01_u:jean", matricule: "LS-0001", conduite: true }] });
    expect(base.get("rh_parcours/LS-0001").data.episodes).toEqual([]);
    await expect(C.classerPointageRH(req("jean", { id: "2026-10-01_u:jean", note: "Présent" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.classerPointageRH(req("oumou", { id: "2026-10-01_u:jean", note: "" }))).rejects.toThrow(/constaté/);
    await C.classerPointageRH(req("oumou", { id: "2026-10-01_u:jean", note: "Présent, a oublié de pointer" }));
    expect(base.get("rh_regularisation/liste").data).toMatchObject({ total: 0, lignes: [] });
    expect(base.get("pointage_jours/2026-10-01_u:jean").data).toEqual(jour);
    await tournerTracabiliteRH(MAINTENANT);
    expect(base.get("rh_regularisation/liste").data.total).toBe(0);
  });
  it("parcours, incidents attribués, épisodes (maladie comprise) et signaux rouges : une alerte par indicateur, notifiée une fois", async () => {
    const r = await tournerTracabiliteRH(MAINTENANT);
    const jean = base.get("rh_parcours/LS-0001").data;
    expect(jean.sessions.map((s) => [s.source, s.statut])).toEqual([["convoi", "valide"], ["pointage", "a_confirmer"]]);
    expect(jean.incidents.map((i) => [i.id, i.attribution.statut])).toEqual([["p2", "a_confirmer"], ["n1", "confirme"], ["p1", "confirme"]]);
    expect(jean.trimestres["2026-T4"].compteurs).toMatchObject({ camions: 2, pannes: 1, pneus: 1 });
    const yao = base.get("rh_parcours/LS-0002").data;
    expect(yao.episodes.map((e) => [e.debut, e.jours])).toEqual([["2026-10-02", 2], ["2026-10-20", 1], ["2026-11-05", 1], ["2026-11-25", 1], ["2026-12-01", 2]]);
    expect(docs("rh_alertes_rouges").map((a) => [a.id, a.texte]).sort()).toEqual([["LS-0001_2026-T4_pneus", "1 incident pneu"], ["LS-0002_2026-T4_absences", "5 absences / T4"]]);
    const notifs = envoyes.length;
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-dg", "jeton-oumou", "jeton-kamara"]));
    expect(envoyes.at(-1).data.corps).not.toMatch(/YAO|KOUASSI/);
    // R13 : relancé, rien de nouveau
    await tournerTracabiliteRH(MAINTENANT);
    expect(envoyes.length).toBe(notifs);
    expect(r.aTraiter).toBe(1);
    expect(base.get("rh_tracabilite/incidents").data.liste.map((i) => [i.id, i.attribution.candidats])).toEqual([["p2", [{ matricule: "LS-0001", nom: "KOUASSI JEAN" }]]]);
  });
  it("confirmation du conducteur : KAMARA ou un superviseur seulement ; R12 : une correction fait passer le signal « levé » sans l'effacer", async () => {
    await tournerTracabiliteRH(MAINTENANT);
    await expect(C.confirmerConducteurIncident(req("jean", { id: "p2", matricule: "LS-0001" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.confirmerConducteurIncident(req("supT", { id: "p2", matricule: "LS-0001" }));
    expect(base.get("rh_liens_incidents/p2").data).toMatchObject({ statut: "confirme", matricule: "LS-0001", par: { uid: "supT" } });
    expect(base.get("rh_parcours/LS-0001").data.incidents.find((i) => i.id === "p2").attribution).toMatchObject({ statut: "confirme", source: "manuel" });
    await expect(C.confirmerConducteurIncident(req("kamara", { id: "n1", statut: "non_determine" }))).rejects.toThrow(/pourquoi/);
    await C.confirmerConducteurIncident(req("kamara", { id: "n1", statut: "non_determine", motif: "Camion partagé ce jour-là" }));
    expect(base.get("rh_alertes_rouges/LS-0001_2026-T4_pneus").data).toMatchObject({ statut: "levee" });
    expect(base.get("rh_alertes_rouges/LS-0001_2026-T4_pneus").data.histo.map((h) => h.action)).toEqual(["Seuil atteint", "Sous le seuil après correction"]);
  });
  it("R11 : recalcul et traitement des signaux réservés aux gestionnaires RH ; clôture avec décision", async () => {
    await tournerTracabiliteRH(MAINTENANT);
    await expect(C.recalculerTracabiliteRH(req("kamara", {}))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.traiterSignalRH(req("oumou", { id: "LS-0002_2026-T4_absences", clore: true }))).rejects.toThrow(/décision/);
    await C.traiterSignalRH(req("oumou", { id: "LS-0002_2026-T4_absences", clore: true, note: "Absences justifiées après entretien" }));
    expect(base.get("rh_alertes_rouges/LS-0002_2026-T4_absences").data.statut).toBe("close");
  });
});
