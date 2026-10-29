// Module Planning (SAF, 29/10/2026) : inscription, changements tracés, droits, blocage (base simulée).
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

const P = await import("./planning.js");
const req = (uid, data, { nom = "", c = "", t = false } = {}) => ({ auth: { uid, nom, token: { actif: true, c, t } }, data });
const YTE = ["yte", { nom: "YTE FATIMAH KPILE", c: "SUP" }];
const ins = (o = {}) => ({ nom: "FOFANA HAROUNA", poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-10-29", ...o });

describe("Planning (serveur)", () => {
  beforeEach(() => { base.clear(); });
  it("seule la chargée RH inscrit ; changements de site et de situation tracés ; retrait motivé", async () => {
    await expect(P.COMMANDES_PLANNING.inscrirePlanning(req("dg", ins(), { nom: "SOULAMA LEONIE", c: "DG" }))).rejects.toThrow(/chargée RH/);
    const { id } = await P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins(), YTE[1]));
    expect(id).toBe("FOFANA HAROUNA");
    await expect(P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins(), YTE[1]))).rejects.toThrow(/déjà inscrit/);
    await P.COMMANDES_PLANNING.modifierPlanning(req(YTE[0], { id, situation: "repos", site: "" }, YTE[1]));
    const f = base.get("planning/FOFANA HAROUNA").data;
    expect(f).toMatchObject({ situation: "repos", site: "", rubrique: "terrain", retire: false });
    expect(f.histo.map((h) => h.action)).toEqual([expect.stringMatching(/^Inscription : Chauffeur · En activité · Tongon/), "Site : Tongon → — ; Situation : En activité → En repos"]);
    expect(f.histo[1].par).toEqual({ uid: "yte", nom: "YTE FATIMAH KPILE" });
    await expect(P.COMMANDES_PLANNING.retirerPlanning(req(YTE[0], { id, motif: "" }, YTE[1]))).rejects.toThrow(/motif/);
    await P.COMMANDES_PLANNING.retirerPlanning(req(YTE[0], { id, motif: "Fin de contrat" }, YTE[1]));
    expect(base.get("planning/FOFANA HAROUNA").data.retire).toBe(true);
    await P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins({ site: "Tengréla" }), YTE[1]));
    expect(base.get("planning/FOFANA HAROUNA").data).toMatchObject({ retire: false, site: "Tengréla" });
  });
  it("interrupteur du blocage : Direction seulement ; blocage lu par la Caisse et le Pointage", async () => {
    await expect(P.COMMANDES_PLANNING.enregistrerConfigPlanning(req(YTE[0], { blocage: true }, YTE[1]))).rejects.toThrow(/Direction/);
    expect(await P.planningSiBlocage()).toBe(null);
    await P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins(), YTE[1]));
    await P.COMMANDES_PLANNING.enregistrerConfigPlanning(req("dg", { blocage: true }, { nom: "SOULAMA LEONIE", c: "DG" }));
    const p = await P.planningSiBlocage();
    expect(p.cfg.blocage).toBe(true);
    expect([...p.index.keys()]).toEqual(["FOFANA HAROUNA"]);
  });
});
