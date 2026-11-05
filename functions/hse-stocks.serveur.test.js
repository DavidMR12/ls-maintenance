// Module HSE : stocks et dotations (SAF, 05/11/2026), base simulée.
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
const { COMMANDES_HSE_STOCKS: C } = await import("./hse-stocks.js");
const { clePersonneOps } = await import("./shared/operations/index.js");
const { cleArticle, cleStock } = await import("./shared/hse/stocks.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const auj = new Date().toISOString().slice(0, 10);
const ALI = clePersonneOps("KONE ALI");
const K = cleStock("Tongon", cleArticle("epi", "Casque de chantier", ""));
const stock = (k = K) => base.get(`hse_stocks/${k}`)?.data;
const mvts = () => dansCollection("hse_mouvements").map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("caisse_config/personnel", { personnel: [{ nom: "KONE ALI", poste: "CHAUFFEUR PL", categorie: "CONDUCTEURS" }] });
  ecrire("rh_config/config", { habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }] });
  ecrire("utilisateurs/raf", { nom: "TANO AXELLE", roleCaisse: "RAF" });
  ecrire("utilisateurs/compta", { nom: "COMPTABLE", roleCaisse: "CAISSE" });
  ecrire("utilisateurs/oumou", { nom: "KOUMA OUMOU", roleCaisse: "SUP" });
  for (const u of ["raf", "compta"]) ecrire(`push_tokens/${u}`, { uid: u, token: `jeton-${u}` });
  ecrire("rh_salaries/LS-0007", { matricule: "LS-0007", nom: "KONE ALI", cleNom: "KONE ALI" });
});

const ENTREE = { sorte: "entree", rubrique: "epi", designation: "Casque de chantier", site: "Tongon", date: auj, quantite: 10, prixUnitaire: 5000, fournisseur: "QUINCAILLERIE", facture: "F-12" };
const SORTIE = { sorte: "sortie", rubrique: "epi", designation: "Casque de chantier", site: "Tongon", date: auj, quantite: 2, beneficiaireCle: ALI, motif: "premiere", receptionConfirmee: true };

describe("Stocks HSE (serveur)", () => {
  it("droits : HSE et RH habilitée enregistrent ; RAF, Direction et autres refusés", async () => {
    await expect(C.enregistrerMouvementHse(req("raf", ENTREE, "RAF"))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.enregistrerMouvementHse(req("dg", ENTREE, "DG"))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.enregistrerMouvementHse(req("x", ENTREE, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    await C.enregistrerMouvementHse(req("hse", ENTREE, "HSE"));
    await C.enregistrerMouvementHse(req("oumou", ENTREE, "SUP"));
    expect(stock()).toMatchObject({ entrees: 20, quantite: 20, valeur: 100000 });
  });
  it("sortie : bénéficiaire de la liste avec matricule, stock déduit, finances prévenues, rien dans la Caisse", async () => {
    await C.enregistrerMouvementHse(req("hse", ENTREE, "HSE"));
    const { id } = await C.enregistrerMouvementHse(req("oumou", SORTIE, "SUP"));
    expect(stock()).toMatchObject({ quantite: 8, sorties: 2, valeur: 40000 });
    expect(base.get(`hse_mouvements/${id}`).data).toMatchObject({ montant: 10000, prixUnitaire: 5000, beneficiaire: { nom: "KONE ALI", matricule: "LS-0007", poste: "CHAUFFEUR PL" }, par: { uid: "oumou" } });
    expect(envoyes.at(-1).tokens.sort()).toEqual(["jeton-compta", "jeton-raf"]);
    expect(envoyes.at(-1).data.corps).toMatch(/KONE ALI/);
    expect(dansCollection("notifications")).toHaveLength(1);
    expect(dansCollection("demandes")).toHaveLength(0);
    await expect(C.enregistrerMouvementHse(req("hse", { ...SORTIE, quantite: 9 }, "HSE"))).rejects.toThrow(/insuffisant/);
    await expect(C.enregistrerMouvementHse(req("hse", { ...SORTIE, site: "PFO Soubré" }, "HSE"))).rejects.toThrow(/insuffisant/);
    await expect(C.enregistrerMouvementHse(req("hse", { ...SORTIE, beneficiaireCle: "P_INCONNU" }, "HSE"))).rejects.toThrow(/liste du personnel/);
  });
  it("retour : rebut d'office si usé ; en bon état, réintégré seulement après confirmation", async () => {
    await C.enregistrerMouvementHse(req("hse", ENTREE, "HSE"));
    const { id: s } = await C.enregistrerMouvementHse(req("hse", SORTIE, "HSE"));
    await C.enregistrerMouvementHse(req("hse", { sorte: "retour", site: "Tongon", date: auj, quantite: 1, sortieId: s, etat: "use" }, "HSE"));
    expect(stock()).toMatchObject({ quantite: 8, rebuts: 1 });
    const { id: r } = await C.enregistrerMouvementHse(req("hse", { sorte: "retour", site: "Tongon", date: auj, quantite: 1, sortieId: s, etat: "bon" }, "HSE"));
    expect(stock().quantite).toBe(8);
    await expect(C.enregistrerMouvementHse(req("hse", { sorte: "retour", site: "Tongon", date: auj, quantite: 1, sortieId: s, etat: "bon" }, "HSE"))).rejects.toThrow(/détient encore/);
    await C.deciderRetourHse(req("hse", { id: r, decision: "reintegre" }, "HSE"));
    expect(stock()).toMatchObject({ quantite: 9, retours: 1, valeur: 45000 });
    await expect(C.deciderRetourHse(req("hse", { id: r, decision: "rebut" }, "HSE"))).rejects.toThrow(/déjà prise/);
  });
  it("transfert entre sites, correction historisée (jamais d'effacement)", async () => {
    const { id: e } = await C.enregistrerMouvementHse(req("hse", ENTREE, "HSE"));
    const { id: t } = await C.enregistrerMouvementHse(req("hse", { sorte: "transfert", rubrique: "epi", designation: "Casque de chantier", site: "Tongon", siteDestination: "PFO Soubré", date: auj, quantite: 4 }, "HSE"));
    const KS = cleStock("PFO Soubré", cleArticle("epi", "Casque de chantier", ""));
    expect(stock()).toMatchObject({ quantite: 6, transfertsSortants: 4 });
    expect(stock(KS)).toMatchObject({ quantite: 4, valeur: 20000, transfertsEntrants: 4 });
    await expect(C.corrigerMouvementHse(req("hse", { id: e, motif: "Erreur de quantité" }, "HSE"))).rejects.toThrow(/ne contient plus que 6/);
    await expect(C.corrigerMouvementHse(req("hse", { id: t, motif: "" }, "HSE"))).rejects.toThrow(/motif/);
    await C.corrigerMouvementHse(req("hse", { id: t, motif: "Transfert saisi par erreur" }, "HSE"));
    expect(stock()).toMatchObject({ quantite: 10, transfertsSortants: 0 });
    expect(stock(KS)).toMatchObject({ quantite: 0, valeur: 0 });
    const l = mvts();
    expect(l).toHaveLength(3);
    expect(l.find((m) => m.id === t).annule).toMatchObject({ motif: "Transfert saisi par erreur", par: { uid: "hse" } });
    expect(l.find((m) => m.sorte === "annulation")).toMatchObject({ refId: t });
    await C.corrigerMouvementHse(req("hse", { id: e, motif: "Erreur de quantité" }, "HSE"));
    expect(stock()).toMatchObject({ quantite: 0, valeur: 0 });
  });
});
