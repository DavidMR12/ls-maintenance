// Maintenance V5, lot M2 : demandes de pièces, quatre visas, demande miroir Caisse, réception et montage (base simulée).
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

vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
const A = (await import("./maintenance-articles.js")).COMMANDES_ARTICLES;
const P = (await import("./maintenance-pieces.js")).COMMANDES_PIECES;
const req = (uid, data, c = null, m = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c, m } }, data });
const fiches = () => dansCollection("mnt_articles").map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));
const fiche = (id) => base.get(`mnt_articles/${id}`).data;
const photo = { id: "a", path: "photos/caisse/a.jpg", url: "https://firebasestorage.googleapis.com/a.jpg" };
const filtre = { designation: "Filtre à huile moteur", famille: "moteur", gabarit: "filtre", origine: "constructeur", references: [{ type: "constructeur", valeur: "LF 9009" }] };

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("ops_config/config", { responsables: [], superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }], maintenance: [] });
});

describe("Lot P1 — référentiel des pièces (serveur)", () => {
  it("création : code LS séquentiel, « à valider » ; droits ; doublon de référence à confirmer", async () => {
    await expect(A.creerArticle(req("caisse", { v: filtre }, "CAISSE"))).rejects.toThrow(/réservée/);
    const r = await A.creerArticle(req("mec", { v: filtre }, null, "saisie"));
    expect(r.code).toBe("LS-PIE-MOT-000001");
    expect(fiche(r.id)).toMatchObject({ statut: "a_valider", refsNorm: ["LF9009"], creePar: { uid: "mec" } });
    await expect(A.creerArticle(req("mec", { v: { ...filtre, designation: "Cartouche", references: [{ valeur: "lf-9009" }] } }, null, "saisie"))).rejects.toThrow(/déjà connue.*LS-PIE-MOT-000001/);
    const r2 = await A.creerArticle(req("mec", { v: { ...filtre, designation: "Cartouche", references: [{ valeur: "lf-9009" }] }, confirmeDifferente: true }, null, "saisie"));
    expect(r2.code).toBe("LS-PIE-MOT-000002");
  });

  it("validation et états par les valideurs ; pièce critique incomplète refusée ; remplacement par une fiche active", async () => {
    const { id } = await A.creerArticle(req("mec", { v: { ...filtre, criticite: "critique" } }, null, "saisie"));
    await expect(A.changerStatutArticle(req("mec", { id, action: "valider" }, null, "saisie"))).rejects.toThrow(/Réservé/);
    await expect(A.changerStatutArticle(req("boris", { id, action: "valider" }, "TECH"))).rejects.toThrow(/Fiche incomplète/);
    await A.modifierArticle(req("boris", { id, v: { ...filtre, criticite: "critique", attributs: { dimensions: "93 x 172", filetage: "1-12 UN", filtration: "Huile" } } }, "TECH"));
    await A.changerStatutArticle(req("boris", { id, action: "valider" }, "TECH"));
    expect(fiche(id)).toMatchObject({ statut: "active", validePar: { uid: "boris" } });
    const n = await A.creerArticle(req("dg", { v: { ...filtre, designation: "Filtre à huile nouvelle génération", references: [{ valeur: "LF 9009-A" }] }, valider: true }, "DG"));
    expect(fiche(n.id).statut).toBe("active");
    await expect(A.changerStatutArticle(req("boris", { id, action: "remplacer", motif: "Nouvelle référence" }, "TECH"))).rejects.toThrow(/remplace/);
    await A.changerStatutArticle(req("boris", { id, action: "remplacer", motif: "Nouvelle référence", remplacant: n.id }, "TECH"));
    expect(fiche(id)).toMatchObject({ statut: "remplacee", remplacant: { id: n.id, code: "LS-PIE-MOT-000002" } });
  });

  it("journal : modification d'une fiche validée avec motif, ancienne et nouvelle valeur ; le créateur ne la modifie plus", async () => {
    const { id } = await A.creerArticle(req("dg", { v: filtre, valider: true }, "DG"));
    await expect(A.modifierArticle(req("dg", { id, v: { ...filtre, references: [{ valeur: "LF 9010" }] } }, "DG"))).rejects.toThrow(/motif/);
    await A.modifierArticle(req("dg", { id, v: { ...filtre, references: [{ valeur: "LF 9010" }] }, motif: "Erreur de saisie" }, "DG"));
    const h = fiche(id).histo.at(-1);
    expect(h).toMatchObject({ action: "Modifiée", motif: "Erreur de saisie", changements: [{ champ: "references", avant: "LF 9009 (Constructeur)", apres: "LF 9010 (Constructeur)" }] });
    const autre = await A.creerArticle(req("mec", { v: { ...filtre, references: [{ valeur: "X1" }] } }, null, "saisie"));
    await A.changerStatutArticle(req("dg", { id: autre.id, action: "valider" }, "DG"));
    await expect(A.modifierArticle(req("mec", { id: autre.id, v: { ...filtre, designation: "Autre", references: [{ valeur: "X1" }] } }, null, "saisie"))).rejects.toThrow(/ne se modifie/);
  });

  it("fusion de deux fiches ; reprise de l'ancien catalogue sans doublon", async () => {
    const a = await A.creerArticle(req("dg", { v: filtre, valider: true }, "DG"));
    const b = await A.creerArticle(req("dg", { v: { ...filtre, designation: "Filtre huile HOWO", references: [{ valeur: "VG1540070007" }] }, confirmeDifferente: true }, "DG"));
    await A.fusionnerArticles(req("dg", { garde: a.id, absorbee: b.id, motif: "Même pièce" }, "DG"));
    expect(fiche(a.id).refsNorm).toEqual(["LF9009", "VG1540070007"]);
    expect(fiche(b.id)).toMatchObject({ statut: "remplacee", remplacant: { id: a.id } });
    ecrire("mnt_referentiels/catalogue", { items: [
      { famille: "moteur", designation: "Filtre", ref: "LF9009", valide: true }, // déjà connue
      { famille: "freinage", designation: "Plaquettes de frein AV", ref: "WVA29087", valide: true },
      { famille: "electricite", designation: "Ampoule 24V", ref: "", valide: false },
    ] });
    expect((await A.importerCatalogueArticles(req("boris", {}, "TECH"))).crees).toBe(2);
    expect((await A.importerCatalogueArticles(req("boris", {}, "TECH"))).crees).toBe(0);
    const imp = fiches().filter((f) => f.histo[0].action === "Reprise de l'ancien catalogue");
    expect(imp.map((f) => [f.code, f.statut])).toEqual(expect.arrayContaining([["LS-PIE-FRE-000003", "active"], ["LS-PIE-ELE-000004", "a_valider"]]));
  });

  it("demande d'achat : ligne rattachée à la fiche de même référence ; fiche remplacée refusée", async () => {
    const a = await A.creerArticle(req("dg", { v: { ...filtre, designation: "Plaquettes de frein", famille: "freinage", references: [{ valeur: "WVA 29087" }] }, valider: true }, "DG"));
    const lignes = [{ famille: "freinage", designation: "Plaquettes", ref: "WVA29087", qte: 2, pu: 45000, fournisseur: "CFAO", photos: [photo] }];
    const entete = { site: "Tongon", immat: "1791LR01", origine: "panne", nature: "remplacement", motif: "Freinage", superviseur: { uid: "sup", nom: "SUP" } };
    const { id } = await P.enregistrerDemandePieces(req("dem", { ...entete, lignes }));
    await P.soumettreDemandePieces(req("dem", { id }));
    expect(base.get(`mnt_demandes/${id}`).data.lignes[0]).toMatchObject({ articleId: a.id, articleCode: "LS-PIE-FRE-000001", articleStatut: "active" });
    expect(fiches()).toHaveLength(1); // pas de fiche provisoire
    const n = await A.creerArticle(req("dg", { v: { ...filtre, designation: "Plaquettes v2", famille: "freinage", references: [{ valeur: "WVA29088" }] }, valider: true }, "DG"));
    await A.changerStatutArticle(req("dg", { id: a.id, action: "remplacer", motif: "Nouvelle génération", remplacant: n.id }, "DG"));
    const d2 = await P.enregistrerDemandePieces(req("dem", { ...entete, immat: "1792LR01", lignes: [{ ...lignes[0], articleId: a.id, articleCode: "LS-PIE-FRE-000001" }] }));
    await expect(P.soumettreDemandePieces(req("dem", { id: d2.id }))).rejects.toThrow(/remplacée par LS-PIE-FRE-000002/);
  });
});
