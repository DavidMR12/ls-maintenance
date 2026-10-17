// Avenant V94b : lots de pneus « séries à compléter », relance quotidienne, reprise du stock pièces (base simulée).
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
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
const L = await import("./maintenance-lots.js");
const P = await import("./maintenance-pieces.js");
const C = L.COMMANDES_LOTS;
const req = (uid, data, c = null, m = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c, m } }, data });
const lot = (num) => base.get(`lots_pneus/${num}`)?.data;
const pneus = () => dansCollection("pneus").map((k) => base.get(k).data);
const photo = { id: "a", path: "photos/caisse/a.jpg", url: "https://firebasestorage.googleapis.com/a.jpg" };

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("ops_config/config", { responsables: [{ uid: "kamara", nom: "KAMARA" }], coordinateurs: [{ uid: "ibra", nom: "TRAORE" }],
    superviseurs: [{ uid: "supT", nom: "SUP TONGON", sites: ["Tongon"] }, { uid: "supF", nom: "SUP FONONDARA", sites: ["Fonondara"] }], maintenance: [{ uid: "boris", nom: "BORIS" }] });
  for (const uid of ["supT", "supF", "kamara", "ibra", "boris", "dg", "mec"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
});

describe("Avenant V94b — pneus : un registre, un numéro de série par pneu", () => {
  it("T09 : lot de 12 pneus, 9 numéros saisis → 3 unités indisponibles ; relance chaque jour tant que ce n'est pas complété", async () => {
    await expect(C.receptionnerLotMaintenance(req("supF", { site: "Tongon", qte: 12, dim: "315/80 R22.5", date: "2026-10-17" }))).rejects.toMatchObject({ code: "permission-denied" });
    const series = Array.from({ length: 9 }, (_, i) => `TG2026-${String(i + 1).padStart(3, "0")}`);
    const { num } = await C.receptionnerLotMaintenance(req("supT", { site: "Tongon", qte: 12, dim: "315/80 R22.5", marque: "michelin", date: "2026-10-17", fournisseur: "SOCIDA", series }));
    expect(num).toMatch(/^PN-2610-\d{3}$/);
    expect(lot(num)).toMatchObject({ qte: 12, identifies: 9, reste: 3, statut: "series_a_completer", origine: "manuel", site: "Tongon" });
    expect(pneus()).toHaveLength(9);
    expect(pneus()[0]).toMatchObject({ location: "STOCK", lieu: "Tongon", lot: num, marque: "MICHELIN", dimension: "315/80 R22.5", etat: "NEUF" });
    expect(dansCollection("journal_pneus")).toHaveLength(9);
    const t = Date.parse("2026-10-18T11:00:00Z");
    expect(await L.tournerRelanceSeries(t)).toBe(1);
    expect(envoyes.at(-1)).toMatchObject({ tokens: expect.arrayContaining(["jeton-supT", "jeton-kamara", "jeton-ibra", "jeton-boris"]), data: { titre: expect.stringMatching(/Tongon \(3\)/) } });
    expect(envoyes.at(-1).tokens).not.toContain("jeton-supF");
    expect(await L.tournerRelanceSeries(t + 3600000)).toBe(0); // une seule relance par site et par jour
    expect(await L.tournerRelanceSeries(t + 86400000)).toBe(1); // et chaque jour suivant
  });

  it("Réception ligne par ligne (Léonie) : n° de série + camion + position ; sans camion « en attente » ; posé plus tard en touchant le pneu", async () => {
    ecrire("pneus/OCC1", { serial: "OCC1", location: "CAMION", immat: "1791LR01", position: "E1G" });
    const lignes = [{ serie: "S0001", immat: "1791LR01", position: "E1D" }, { serie: "S0002" }, { serie: "S0003" }];
    await expect(C.receptionnerLotMaintenance(req("supT", { site: "Tongon", qte: 3, dim: "315/80 R22.5", date: "2026-10-17", lignes: [{ serie: "S0001", immat: "1791LR01", position: "E1G" }] })))
      .rejects.toThrow(/déjà occupée par le pneu OCC1/);
    await expect(C.receptionnerLotMaintenance(req("supT", { site: "Tongon", qte: 3, dim: "315/80 R22.5", date: "2026-10-17", lignes: [{ serie: "S0001", immat: "1791LR01" }] })))
      .rejects.toThrow(/le camion ET la position/);
    const { num } = await C.receptionnerLotMaintenance(req("supT", { site: "Tongon", qte: 3, dim: "315/80 R22.5", date: "2026-10-17", lignes }));
    expect(lot(num)).toMatchObject({ identifies: 3, statut: "complet" });
    expect(base.get("pneus/S0001").data).toMatchObject({ location: "CAMION", immat: "1791LR01", position: "E1D", lieu: "" });
    expect(base.get("pneus/S0002").data).toMatchObject({ location: "STOCK", lieu: "Tongon" });
    const journal = dansCollection("journal_pneus").map((k) => base.get(k).data);
    expect(journal.filter((j) => j.type.startsWith("POSE")).map((j) => [j.seriePose, j.immat, j.position])).toEqual([["S0001", "1791LR01", "E1D"]]);
    await expect(C.poserPneuEnAttente(req("mec", { serie: "S0002", immat: "1791LR01", position: "E1D" }, null, "saisie"))).rejects.toThrow(/déjà occupée par le pneu S0001/);
    await C.poserPneuEnAttente(req("mec", { serie: "s0002", immat: "1791LR01", position: "E2G" }, null, "saisie"));
    expect(base.get("pneus/S0002").data).toMatchObject({ location: "CAMION", immat: "1791LR01", position: "E2G", lieuAvantPose: "Tongon" });
    await expect(C.poserPneuEnAttente(req("mec", { serie: "S0002", immat: "1791LR01", position: "E2D" }, null, "saisie"))).rejects.toThrow(/n'est pas en stock/);
  });

  it("Correction : fiche avec 80 numéros (liste collée) → 80 pneus, lot complet, fiche supprimée, article pièce remis à 0 ; une ligne à plusieurs numéros est refusée", async () => {
    const liste = Array.from({ length: 80 }, (_, i) => `${i + 1}. TA2507${String(i).padStart(5, "0")}`).join(" ");
    ecrire("pneus/BAD", { serial: liste, marque: "CARGOPOWER", etat: "NEUF", location: "STOCK", lieu: "Tongon au magasin de la villa", sculpture: "80", dateEntree: "2026-10-17", note: "80 pneus reçus le 12/10/2026" });
    ecrire("stock/s80", { part: "Pneu", site: "Tongon", quantity: 80 });
    await expect(C.separerFicheMultiple(req("supT", { cle: "BAD", site: "Tongon" }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.separerFicheMultiple(req("boris", { cle: "BAD", site: "Tongon", stockId: "s80" }, null, "responsable"));
    expect(r.pneus).toBe(80);
    expect(base.has("pneus/BAD")).toBe(false);
    expect(pneus()).toHaveLength(80);
    expect(pneus()[0]).toMatchObject({ location: "STOCK", lieu: "Tongon", marque: "CARGOPOWER", etat: "NEUF", lot: r.num });
    expect(lot(r.num)).toMatchObject({ qte: 80, identifies: 80, statut: "complet", origine: "correction", note: expect.stringMatching(/lieu saisi : Tongon au magasin de la villa.*sculpture saisie : 80/) });
    expect(base.get("stock/s80").data.quantity).toBe(0);
    await expect(C.receptionnerLotMaintenance(req("supT", { site: "Tongon", qte: 2, dim: "12R22.5", date: "2026-10-17", lignes: [{ serie: "1. AB12345 2. CD67890" }] }))).rejects.toThrow(/Un seul numéro/);
  });

  it("T10 / T11 : un numéro existant ou saisi deux fois est refusé ; jamais plus de numéros que de pneus ; complet quand tout est identifié", async () => {
    const { num } = await C.receptionnerLotMaintenance(req("kamara", { site: "Tongon", qte: 3, dim: "12R22.5", date: "2026-10-17", series: ["AB1234"] }));
    await expect(C.completerSeriesLot(req("ibra", { num, series: ["AB1234"] }))).rejects.toThrow(/existe déjà/);
    await expect(C.completerSeriesLot(req("ibra", { num, series: ["CD5678", "CD5678"] }))).rejects.toThrow(/deux fois/);
    await expect(C.completerSeriesLot(req("ibra", { num, series: ["E1111", "E2222", "E3333"] }))).rejects.toThrow(/il reste 2/);
    await expect(C.completerSeriesLot(req("mec", { num, series: ["E1111"] }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.completerSeriesLot(req("ibra", { num, series: ["E1111", "E2222"] }));
    expect([r.statut, lot(num).statut, pneus().length]).toEqual(["complet", "complet", 3]);
    await expect(C.completerSeriesLot(req("ibra", { num, series: ["E4444"] }))).rejects.toThrow(/déjà enregistrées/);
  });

  it("Reprise contrôlée des pneus saisis comme pièce : article remis à 0 avec ajustement tracé, lot « séries à compléter » sur le même site", async () => {
    ecrire("stock/s80", { part: "PNEU 315/80 R22.5", site: "Tongon", quantity: 80, prix_unitaire: 250000 });
    ecrire("stock/s1", { part: "Plaquettes de frein", site: "Tongon", quantity: 4 });
    await expect(C.reprendrePneusDuStock(req("supT", { stockId: "s80", motif: "Erreur de saisie" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.reprendrePneusDuStock(req("boris", { stockId: "s1", motif: "Erreur" }))).rejects.toThrow(/pas un pneu/);
    const r = await C.reprendrePneusDuStock(req("boris", { stockId: "s80", motif: "80 pneus saisis comme pièce à Tongon" }));
    expect(base.get("stock/s80").data.quantity).toBe(0);
    expect(lot(r.num)).toMatchObject({ qte: 80, reste: 80, site: "Tongon", origine: "reprise", dim: "315/80R22.5", pu: 250000, statut: "series_a_completer" });
    const aj = dansCollection("entries").map((k) => base.get(k).data);
    expect(aj).toEqual([expect.objectContaining({ type: "ajustement_stock", quantite: -80, ancienne_quantite: 80, origine: "reprise_pneus" })]);
    await expect(C.reprendrePneusDuStock(req("boris", { stockId: "s80", motif: "Encore" }))).rejects.toThrow(/Quantité nulle/);
  });

  it("Demande d'achat de pneus : à la réception, un lot « séries à compléter » naît sur le site (pas d'entrée dans le stock pièces)", async () => {
    for (const [uid, c] of [["boris", "TECH"], ["tano", "RAF"], ["dg", "DG"]]) ecrire(`utilisateurs/${uid}`, { nom: uid.toUpperCase(), roleCaisse: c });
    ecrire("mnt_demandes/PDR-2026-000007", { id: "PDR-2026-000007", site: "Tongon", immat: "1791LR01", statut: "commandee", demandeur: { uid: "dem", nom: "DEM" }, paiement: { at: 1 },
      lignes: [{ famille: "pneumatiques", designation: "Pneu 315/80 R22.5", ref: "315/80R22.5", marque: "Michelin", qte: 10, pu: 240000, fournisseur: "SOCIDA", photos: [photo], recue: 0, montee: 0, montages: [] }], receptions: [] });
    await P.COMMANDES_PIECES.receptionnerPieces(req("supT", { id: "PDR-2026-000007", bl: "BL-77", lignes: [{ index: 0, conforme: 10 }] }));
    const [k] = dansCollection("lots_pneus");
    expect(base.get(k).data).toMatchObject({ qte: 10, reste: 10, origine: "demande", pdr: "PDR-2026-000007", site: "Tongon", fact: "BL-77", pu: 240000, statut: "series_a_completer" });
    expect(dansCollection("stock")).toEqual([]);
    expect(base.get("mnt_demandes/PDR-2026-000007").data.receptions[0].pneusAEnregistrer).toEqual([{ ligne: 0, quantite: 10, lot: k.split("/")[1] }]);
  });
});
