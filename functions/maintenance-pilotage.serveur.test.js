// Maintenance V5, lot M3 : anomalies signalées par les Opérations et catalogue des pièces (base simulée).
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

const { COMMANDES_PILOTAGE: C } = await import("./maintenance-pilotage.js");
const req = (uid, data, c = null, m = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c, m } }, data });
const docs = (col) => dansCollection(col).map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("ops_config/config", { responsables: [{ uid: "kamara", nom: "KAMARA" }], superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }], maintenance: [{ uid: "boris", nom: "BORIS" }] });
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
  for (const uid of ["dg", "sup", "boris", "kamara"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  ecrire("mnt_parc/1791LR01", { cle: "1791LR01", immat: "1791LR01", site: "Tongon", etat: "operationnel", confirmeLe: Date.now() - 3600000 });
});

describe("Maintenance M3 — anomalies Opérations (serveur)", () => {
  it("TDB-04 : divergence (indisponible côté Opérations, opérationnel côté Maintenance) → rouge, comparaison conservée, DG prévenue ; résolution motivée", async () => {
    await expect(C.signalerAnomalieMateriel(req("inconnu", { immat: "1791LR01", nature: "indisponible", description: "Fuite d'huile" }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.signalerAnomalieMateriel(req("kamara", { immat: "1791LR01", nature: "indisponible", gravite: "grave", description: "Fuite d'huile importante" }));
    expect(r.niveau).toBe("rouge");
    const a = docs("ops_anomalies_materiel")[0];
    expect(a).toMatchObject({ site: "Tongon", comparaison: { divergence: true }, maintenanceAuSignalement: { etat: "operationnel" } });
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-sup", "jeton-boris", "jeton-dg"]));
    await C.relancerAnomalieMateriel(req("dg", { id: a.id, note: "Vérifier avant le convoi" }, "DG"));
    // Décision du 18/10/2026 : la Direction saisit partout (elle peut résoudre, avec une conclusion motivée)
    await expect(C.resoudreAnomalieMateriel(req("dg", { id: a.id, note: "ok" }, "DG"))).rejects.toThrow(/vérification/);
    await C.resoudreAnomalieMateriel(req("boris", { id: a.id, note: "Fuite réparée, panne déclarée et close" }, "TECH", "responsable"));
    expect(base.get(`ops_anomalies_materiel/${a.id}`).data).toMatchObject({ resoluPar: { uid: "boris" }, comparaison: { divergence: true }, relances: [expect.objectContaining({ note: "Vérifier avant le convoi" })] });
  });
  it("catalogue : réservé au responsable Maintenance ; références alternatives et validation", async () => {
    await expect(C.enregistrerCatalogue(req("sup", { items: [] }, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    await C.enregistrerCatalogue(req("boris", { items: [{ marque: "HOWO", famille: "freinage", designation: "Plaquettes", ref: "wva29087", alternative: "fdb1234", valide: true }, { designation: "" }] }, "TECH"));
    expect(base.get("mnt_referentiels/catalogue").data.items).toEqual([expect.objectContaining({ ref: "WVA29087", alternative: "FDB1234", valide: true })]);
  });
});
