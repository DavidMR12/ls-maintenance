// Avenant V94c : relances quotidiennes du service Maintenance, RAS, sites silencieux (base simulée).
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
const R = await import("./maintenance-relances.js");
const C = R.COMMANDES_RELANCES;
const req = (uid, data, m = "saisie", c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, m, c } }, data });
const T = (h, m = 0) => Date.UTC(2026, 9, 18, h, m);

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(T(14)));
  ecrire("ops_config/config", { responsables: [], coordinateurs: [], superviseurs: [], maintenance: [] });
  ecrire("utilisateurs/mecT", { nom: "MECT", roleMaintenance: "saisie" });
  ecrire("utilisateurs/mecF", { nom: "MECF", roleMaintenance: "saisie" });
  ecrire("utilisateurs/malade", { nom: "MALADE", roleMaintenance: "saisie" });
  ecrire("utilisateurs/boris", { nom: "BORIS", roleMaintenance: "responsable" });
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
  ecrire("ops_affectations/P_MECT", { uid: "mecT", type: "personne", statut: "actif", contexte: "Tongon" });
  ecrire("ops_affectations/P_MECF", { uid: "mecF", type: "personne", statut: "actif", contexte: "Fonondara" });
  ecrire("ops_affectations/P_MALADE", { uid: "malade", type: "personne", statut: "actif", contexte: "Fonondara" });
  ecrire("pointage_jours/j1", { date: "2026-10-18", uid: "malade", situation: "malade" });
  ecrire("mnt_parc/A", { cle: "A", site: "Sissingué", etat: "operationnel" });
  for (const uid of ["mecT", "mecF", "malade", "boris", "dg"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
});

describe("Avenant V94c — journée Maintenance, RAS, sites silencieux", () => {
  it("relance à 11 h : seules les personnes attendues des sites sans information ni RAS ; pas les absents (malade au Pointage) ; une fois par créneau", async () => {
    ecrire("mnt_activite/x", { site: "Tongon", nature: "creation", at: T(9) });
    expect(await R.tournerRelancesMaintenance(T(11, 5))).toEqual({ sorte: "relance", personnes: 1 });
    expect(envoyes.map((e) => e.tokens)).toEqual([["jeton-mecF"]]);
    expect(await R.tournerRelancesMaintenance(T(11, 10))).toBeNull();
    expect(await R.tournerRelancesMaintenance(T(12, 0))).toBeNull();
  });

  it("T08 : RAS confirmé, distinct d'une activité et d'« aucune information » ; pas de fausse alerte de silence", async () => {
    await C.confirmerRAS(req("mecF", { note: "Rien à signaler" }));
    expect(base.get("mnt_ras/2026-10-18_mecF").data).toMatchObject({ site: "Fonondara", nom: "MECF", note: "Rien à signaler" });
    await expect(C.confirmerRAS(req("dg", {}, null, "DG"))).rejects.toThrow(/site/);
    ecrire("mnt_activite/x", { site: "Tongon", nature: "creation", at: T(9) });
    const r = await R.tournerRelancesMaintenance(T(19, 2));
    expect(r).toEqual({ sorte: "limite", sites: 3, silencieux: 1 });
    const statut = (s) => base.get(`mnt_sites_jour/2026-10-18_${s}`).data;
    expect([statut("Tongon").statut, statut("Fonondara").statut, statut("Sissingu_").statut]).toEqual(["activite", "ras", "aucune"]);
    expect(statut("Fonondara").ras).toEqual([expect.objectContaining({ nom: "MECF" })]);
  });

  it("T07 : site sans saisie ni RAS à l'heure limite → Direction générale et responsable Maintenance, avec le nom du site", async () => {
    await R.tournerRelancesMaintenance(T(19, 0));
    const alertes = envoyes.filter((e) => /Site silencieux/.test(e.data.titre));
    expect(alertes.map((e) => e.data.titre).sort()).toEqual(["🔕 Site silencieux : Fonondara", "🔕 Site silencieux : Sissingué", "🔕 Site silencieux : Tongon"]);
    expect(alertes[0].tokens.sort()).toEqual(["jeton-boris", "jeton-dg"]);
    expect(alertes.find((e) => /Fonondara/.test(e.data.titre)).data.corps).toMatch(/attendus : MECF/);
  });

  it("panne sans évolution : le ticket reste ouvert, la journée du site compte une information", async () => {
    ecrire("entries/p1", { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours" });
    await C.signalerSansEvolution(req("mecT", { id: "p1" }));
    expect(base.get("entries/p1").data).toMatchObject({ statut: "en_cours", cycle: [expect.objectContaining({ etape: "sans_evolution" })] });
    await R.tournerRelancesMaintenance(T(19, 0));
    expect(base.get("mnt_sites_jour/2026-10-18_Tongon").data.statut).toBe("activite");
  });
});
