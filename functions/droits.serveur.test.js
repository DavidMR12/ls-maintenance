// Fiche des droits (09/11/2026) : commande enregistrerDroits avec une base Firestore simulée.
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
  batch: () => { const w = []; return { set: (r, d, o) => w.push(() => ecrire(r.path, d, o?.merge)), update: (r, d) => w.push(() => ecrire(r.path, d, true)), delete: (r) => w.push(() => base.delete(r.path)), commit: async () => w.forEach((f) => f()) }; },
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
  FieldValue: { delete: () => undefined, serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), increment: (n) => ({ __inc: n }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
const docs = (col) => dansCollection(col).map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));
const claims = new Map();
vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({
    setCustomUserClaims: async (uid, c) => { claims.set(uid, c); },
    updateUser: async () => ({}), revokeRefreshTokens: async () => {}, getUser: async (uid) => ({ uid, displayName: uid }),
    getUserByEmail: async () => { throw Object.assign(new Error("absent"), { code: "auth/user-not-found" }); },
  }),
}));
vi.mock("firebase-admin/messaging", () => ({ getMessaging: () => ({ sendEachForMulticast: async (m) => ({ successCount: 0, responses: m.tokens.map(() => ({ success: true })) }) }) }));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({ bucket: () => ({ file: () => ({ delete: async () => {}, save: async () => {} }) }) }) }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f, onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f, onDocumentDeleted: (o, f) => f }));
vi.mock("firebase-functions/v2/https", () => ({ onCall: (o, f) => f, onRequest: (o, f) => f, HttpsError: class extends Error {} }));
const { enregistrerDroits } = await import("./comptes.js");
const req = (uid, data, c = "RAF") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });

beforeEach(() => {
  base.clear(); claims.clear();
  ecrire("utilisateurs/ali", { nom: "ALI KONE", roleMaintenance: "saisie", roleCaisse: null, actif: true });
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG", actif: true });
  ecrire("utilisateurs/raf", { nom: "RAF", roleCaisse: "RAF", actif: true });
  ecrire("ops_config/config", { responsables: [{ uid: "r", nom: "RESP" }], superviseurs: [{ uid: "b", nom: "BEN", sites: ["Olodio"] }], tarifs: { Tongon: 1000 } });
  ecrire("pointage_config/config", { actif: true, heure: "06:00", superviseurs: [{ uid: "b", nom: "BEN" }], superviseurUids: ["b"], rhUids: [] });
});

describe("Fiche des droits — serveur (09/11/2026)", () => {
  it("RAF : rôles du compte et droits des modules en une fois, mot de passe exigé, historique", async () => {
    const r = await enregistrerDroits(req("raf", { uid: "ali", motif: "superviseur par intérim", compte: { actif: true, roleMaintenance: "saisie", roleCaisse: "SUP" },
      droits: { ops_superviseur: { sites: ["Tongon"], horsSite: false }, pointage_responsable: true, rh_habilite: true } }));
    expect(r.changements).toEqual(["Caisse : aucun → Demandeur", "Opérations : Superviseur de site donné (Tongon)", "Pointage : Responsable du Pointage donné", "RH : Habilité(e) RH donné"]);
    expect(base.get("utilisateurs/ali").data).toMatchObject({ roleCaisse: "SUP", motDePasseRequis: expect.arrayContaining(["pointage", "rh"]) });
    expect(claims.get("ali")).toBeTruthy();
    const ops = base.get("ops_config/config").data;
    expect(ops.superviseurs.map((x) => x.uid)).toEqual(["b", "ali"]);
    expect([ops.tarifs, ops.acteurUids.includes("ali")]).toEqual([{ Tongon: 1000 }, true]);
    expect(base.get("pointage_config/config").data).toMatchObject({ superviseurUids: ["b", "ali"], heure: "06:00", actif: true });
    expect(base.get("rh_config/config").data.habiliteUids).toEqual(["ali"]);
    expect(docs("droits_journal")).toEqual([expect.objectContaining({ uid: "ali", nom: "ALI KONE", motif: "superviseur par intérim", par: { uid: "raf", nom: "RAF" } })]);
    const retrait = await enregistrerDroits(req("raf", { uid: "ali", droits: { pointage_responsable: false } }));
    expect(retrait.changements).toEqual(["Pointage : Responsable du Pointage retiré"]);
    expect(base.get("pointage_config/config").data.superviseurUids).toEqual(["b"]);
    expect(base.get("utilisateurs/ali").data.motDePasseRequis).toEqual(["rh"]);
    expect((await enregistrerDroits(req("raf", { uid: "ali", droits: { rh_habilite: true } }))).changements).toEqual([]);
  });
  it("RAF : ni rôle Direction, ni compte de la Direction, ni son propre compte ; la Direction peut", async () => {
    await expect(enregistrerDroits(req("raf", { uid: "ali", compte: { roleMaintenance: "saisie", roleCaisse: "DG" } }))).rejects.toThrow(/Direction/);
    await expect(enregistrerDroits(req("raf", { uid: "dg", droits: { ops_hse: true } }))).rejects.toThrow(/Direction/);
    await expect(enregistrerDroits(req("raf", { uid: "raf", droits: { ops_hse: true } }))).rejects.toThrow(/propres droits/);
    await expect(enregistrerDroits(req("ali", { uid: "ali", droits: { ops_hse: true } }, "SUP"))).rejects.toThrow();
    expect((await enregistrerDroits(req("dg", { uid: "raf", droits: { ops_hse: true } }, "DG"))).changements).toEqual(["HSE : Responsable HSE donné"]);
  });
});
