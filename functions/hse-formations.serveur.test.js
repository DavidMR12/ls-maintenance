// Module HSE : formations (RH5, décision de David du 10/11/2026), base simulée (même banc que hse-stocks).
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
const { COMMANDES_HSE_FORMATIONS: C } = await import("./hse-formations.js");
const { clePersonneOps } = await import("./shared/operations/index.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const auj = new Date().toISOString().slice(0, 10);
const ALI = clePersonneOps("KONE ALI");
const AWA = clePersonneOps("YAO AWA");
const formations = () => dansCollection("hse_formations").map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("caisse_config/personnel", { personnel: [{ nom: "KONE ALI", poste: "CHAUFFEUR PL", categorie: "CONDUCTEURS" }, { nom: "YAO AWA", poste: "MAINTENANCIER", categorie: "MAINTENANCE" }] });
  ecrire("rh_config/config", { habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }] });
  ecrire("utilisateurs/oumou", { nom: "KOUMA OUMOU", roleCaisse: "SUP" });
  ecrire("rh_salaries/LS-0007", { matricule: "LS-0007", nom: "KONE ALI", cleNom: "KONE ALI" });
});

const F = { theme: "Conduite défensive", date: auj, site: "Tongon", formateur: "ANKRA KOMET YVES EMMANUEL", duree: "4 h",
  participants: [{ cle: ALI, present: true, resultat: "acquis" }, { cle: AWA, present: false, resultat: "acquis" }] };

describe("Formations HSE (serveur)", () => {
  it("droits : HSE et RH habilitée enregistrent ; RAF, Direction et autres refusés", async () => {
    for (const [u, c] of [["raf", "RAF"], ["dg", "DG"], ["x", "SUP"]]) await expect(C.enregistrerFormationHse(req(u, F, c))).rejects.toMatchObject({ code: "permission-denied" });
    await C.enregistrerFormationHse(req("ankra", F, "HSE"));
    await C.enregistrerFormationHse(req("oumou", F, "SUP"));
    expect(formations()).toHaveLength(2);
  });
  it("participants relus dans la liste du personnel, matricule RH, résultat seulement si présent", async () => {
    const { id } = await C.enregistrerFormationHse(req("ankra", F, "HSE"));
    const f = base.get(`hse_formations/${id}`).data;
    expect(f).toMatchObject({ theme: "Conduite défensive", site: "Tongon", par: { uid: "ankra" }, annulee: null });
    expect(f.participants).toEqual([
      { cle: ALI, nom: "KONE ALI", poste: "CHAUFFEUR PL", matricule: "LS-0007", present: true, resultat: "acquis" },
      { cle: AWA, nom: "YAO AWA", poste: "MAINTENANCIER", matricule: null, present: false, resultat: "" },
    ]);
  });
  it("refus : personne hors liste, site inconnu, date future, sans participant", async () => {
    await expect(C.enregistrerFormationHse(req("ankra", { ...F, participants: [{ cle: "INCONNU" }] }, "HSE"))).rejects.toThrow(/liste du personnel/);
    await expect(C.enregistrerFormationHse(req("ankra", { ...F, site: "Lune" }, "HSE"))).rejects.toThrow(/Site inconnu/);
    await expect(C.enregistrerFormationHse(req("ankra", { ...F, date: "2099-01-01" }, "HSE"))).rejects.toThrow(/futur/);
    await expect(C.enregistrerFormationHse(req("ankra", { ...F, participants: [] }, "HSE"))).rejects.toThrow(/au moins un participant/);
  });
  it("modification et annulation motivées, historique gardé ; une formation annulée ne se modifie plus", async () => {
    const { id } = await C.enregistrerFormationHse(req("ankra", F, "HSE"));
    await expect(C.modifierFormationHse(req("ankra", { ...F, id, theme: "Port des EPI" }, "HSE"))).rejects.toThrow(/motif/);
    await C.modifierFormationHse(req("ankra", { ...F, id, theme: "Port des EPI", motif: "Erreur de thème" }, "HSE"));
    expect(base.get(`hse_formations/${id}`).data.theme).toBe("Port des EPI");
    await C.annulerFormationHse(req("ankra", { id, motif: "Saisie en double" }, "HSE"));
    const f = base.get(`hse_formations/${id}`).data;
    expect(f.annulee).toMatchObject({ motif: "Saisie en double", par: { uid: "ankra" } });
    expect(f.histo.map((h) => h.action)).toEqual(["Formation enregistrée", "Formation modifiée", "Formation annulée"]);
    await expect(C.modifierFormationHse(req("ankra", { ...F, id, motif: "Encore" }, "HSE"))).rejects.toThrow(/annulée/);
  });
});
