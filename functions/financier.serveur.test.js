// Module Financier : commandes du serveur et reprise des paiements de la Caisse, avec une base Firestore simulée.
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

const fichiers = new Set();
vi.mock("firebase-admin/storage", () => ({
  getStorage: () => ({ bucket: () => ({ file: (p) => ({ exists: async () => [fichiers.has(p)] }) }) }),
}));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {} }));
const { COMMANDES_FINANCIER: C, repriseCaisse, alertesSeuilDepenses, controlerReleves } = await import("./financier.js");
const req = (uid, data, c) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const RAF = (d) => req("raf", d, "RAF"); const CPT = (d) => req("compta", d, "CAISSE");
const docs = (col) => dansCollection(col).map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));
const op = (id) => base.get(`fin_operations/${id}`).data;

beforeEach(async () => {
  base.clear(); envoyes.length = 0; fichiers.clear();
  await C.enregistrerConfigFin(RAF({ banques: [{ nom: "SGBCI", compte: "CI001", entreprise: "LS LOGISTIC & TRANSPORT" }] }));
  await C.definirSoldeBanque(RAF({ banque: "sgbci", montant: 10000000, date: "2026-10-01" }));
});

describe("Financier — saisie et droits", () => {
  it("chèque client : saisi par la comptabilité, client ajouté à la liste, doublon signalé sans blocage ; refusé à un demandeur", async () => {
    const v = { categorie: "client", dateReception: "2026-10-10", client: "ENDEAVOUR", numero: "0012", banqueEmettrice: "BICICI", montant: 1500000 };
    await expect(C.creerOperationFin(req("sup", v, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    const a = await C.creerOperationFin(CPT(v));
    expect(op(a.id)).toMatchObject({ statut: "recu", par: { uid: "compta" } });
    expect(base.get("fin_config/config").data.clients).toContain("ENDEAVOUR");
    const b = await C.creerOperationFin(CPT({ ...v, montant: 2000 }));
    expect(b.doublons).toBe(1);
    expect(op(a.id).doublons).toEqual([b.id]);
  });
  it("cycle reçu → déposé → encaissé ; la comptabilité n'annule pas et ne modifie pas ; la RAF annule avec motif", async () => {
    const { id } = await C.creerOperationFin(CPT({ categorie: "client", dateReception: "2026-10-10", client: "PERSEUS", numero: "9", montant: 500000 }));
    await expect(C.changerStatutFin(CPT({ id, action: "encaisser", date: "2026-10-12" }))).rejects.toThrow(/Impossible/);
    await expect(C.changerStatutFin(CPT({ id, action: "deposer", date: "2026-10-11", banque: "sgbci" }))).rejects.toThrow(/photo/);
    fichiers.add("fin/pieces/depot.jpg");
    await C.changerStatutFin(CPT({ id, action: "deposer", date: "2026-10-11", banque: "sgbci", piece: { path: "fin/pieces/depot.jpg", nom: "Chèque déposé" } }));
    await expect(C.changerStatutFin(CPT({ id, action: "encaisser", date: "2026-10-13" }))).rejects.toThrow(/RAF/);
    await C.changerStatutFin(RAF({ id, action: "encaisser", date: "2026-10-13" }));
    expect(op(id).pieces.map((x) => x.nom)).toEqual(["Chèque déposé"]);
    expect(op(id)).toMatchObject({ statut: "encaisse", dateDepot: "2026-10-11", dateEncaissement: "2026-10-13", banque: "sgbci" });
    await expect(C.changerStatutFin(CPT({ id, action: "annuler", motif: "Erreur de saisie" }))).rejects.toThrow(/RAF/);
    await expect(C.modifierOperationFin(CPT({ id, montant: 1, motif: "Correction" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.changerStatutFin(RAF({ id, action: "annuler", motif: "Erreur de saisie" }));
    expect(op(id).statut).toBe("annule");
  });
  it("CNPS en espèces : sort de la caisse en espèces (mouvement « financier »), y revient à l'annulation ; virement : banque obligatoire", async () => {
    ecrire("caisse_solde/especes", { montant: 1000000 });
    const v = { categorie: "cnps", datePaiement: "2026-10-15", periode: "septembre 2026", nature: "Cotisation", montant: 300000, mode: "especes" };
    const { id } = await C.creerOperationFin(CPT(v));
    expect(base.get("caisse_solde/especes").data.montant).toBe(700000);
    expect(docs("caisse_mouvements")[0]).toMatchObject({ type: "financier", compte: "especes", montant: -300000, demande: { typeNom: "CNPS" } });
    await C.changerStatutFin(RAF({ id, action: "annuler", motif: "Payé deux fois" }));
    expect(base.get("caisse_solde/especes").data.montant).toBe(1000000);
    await expect(C.modifierOperationFin(RAF({ id, montant: 1, motif: "Correction" }))).rejects.toThrow(/annulée/);
    await expect(C.creerOperationFin(CPT({ ...v, mode: "virement" }))).rejects.toThrow(/banque/);
  });
  it("solde de départ : réservé à la RAF / Direction ; un changement exige un motif et reste au journal", async () => {
    await expect(C.definirSoldeBanque(CPT({ banque: "sgbci", montant: 1, date: "2026-10-01" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.definirSoldeBanque(RAF({ banque: "sgbci", montant: 9000000, date: "2026-10-02" }))).rejects.toThrow(/motif/);
    await C.definirSoldeBanque(RAF({ banque: "sgbci", montant: 9000000, date: "2026-10-02", motif: "Relevé corrigé" }));
    expect(base.get("fin_config/config").data.banques[0]).toMatchObject({ soldeDepart: 9000000, dateDepart: "2026-10-02" });
    expect(docs("fin_journal").filter((j) => j.action === "Solde de départ")).toHaveLength(3 - 1);
  });
});

describe("Financier — reprise des paiements de la Caisse", () => {
  const demande = (mode, ref = "") => ({ num: "LS-2610-042", objet: "Pièces", fournisseur: "CFAO", total: 450000, statut: "valide",
    paiement: { mode, ref, at: Date.parse("2026-10-16T09:00:00Z"), par: { uid: "compta", nom: "COMPTA" } } });
  it("chèque → opération fournisseur « émis » à compléter ; virement → « débité » ; Wave ou espèces → rien ; une seule fois", async () => {
    expect(await repriseCaisse("d1", { statut: "valide" }, demande("Chèque"))).toBe("caisse-d1");
    expect(op("caisse-d1")).toMatchObject({ categorie: "fournisseur", statut: "emis", banque: "sgbci", montant: 450000, origine: { num: "LS-2610-042" }, aCompleter: ["numéro du chèque"] });
    expect(await repriseCaisse("d1", { statut: "valide" }, demande("Chèque"))).toBeNull();
    await repriseCaisse("d2", {}, demande("Virement", "VIR-77"));
    expect(op("caisse-d2")).toMatchObject({ statut: "debite", dateDebit: "2026-10-16", numero: "VIR-77", mode: "virement" });
    expect(await repriseCaisse("d3", {}, demande("Wave"))).toBeNull();
    expect(await repriseCaisse("d4", {}, demande("Espèces"))).toBeNull();
    // Le chèque repris passe « débité » au relevé ; le numéro se complète par la RAF
    await C.changerStatutFin(CPT({ id: "caisse-d1", action: "debiter", date: "2026-10-18" }));
    await C.modifierOperationFin(RAF({ id: "caisse-d1", numero: "5521", motif: "Numéro du chèque" }));
    expect(op("caisse-d1")).toMatchObject({ statut: "debite", numero: "5521" });
  });
});

describe("Financier — alertes de seuil des dépenses", () => {
  const T = Date.parse("2026-10-17T10:00:00Z");
  it("le service qui atteint le seuil du jour → une alerte et une notification (comptabilité, Direction), pas deux", async () => {
    ecrire("utilisateurs/raf", { nom: "TANO", roleCaisse: "RAF" }); ecrire("push_tokens/raf", { uid: "raf", token: "jeton-raf" });
    ecrire("demandes/a", { service: "Maintenance", total: 900000, statut: "valide", createdAt: T - 3600000 });
    const n = { num: "LS-2610-050", service: "Maintenance", total: 150000, statut: "attente", createdAt: T };
    ecrire("demandes/n", n);
    expect((await alertesSeuilDepenses("n", null, n)).map((x) => x.type)).toEqual(["jour"]);
    expect(envoyes.at(-1)).toMatchObject({ tokens: ["jeton-raf"], data: { titre: expect.stringMatching(/Seuil journalier atteint : Maintenance/) } });
    expect(await alertesSeuilDepenses("n", null, n)).toEqual([]);
    expect(docs("fin_alertes_depenses")).toHaveLength(1);
  });
});

describe("Financier — relevés mensuels", () => {
  it("relevé manquant après le délai → notification Direction / comptabilité, rappel au plus une fois par semaine ; joint → plus d'alerte", async () => {
    ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" }); ecrire("push_tokens/dg", { uid: "dg", token: "jeton-dg" });
    expect(await controlerReleves("2026-11-03")).toBe(0); // octobre : délai jusqu'au 05/11
    expect(await controlerReleves("2026-11-06")).toBe(1);
    expect(envoyes.at(-1)).toMatchObject({ tokens: ["jeton-dg"], data: { titre: expect.stringMatching(/Relevé bancaire manquant : SGBCI/) } });
    expect(await controlerReleves("2026-11-07")).toBe(0);
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-07T08:00:00Z"));
    fichiers.add("fin/pieces/releve.pdf");
    await expect(C.deposerReleveFin(req("sup", { banque: "sgbci", mois: "2026-10", piece: { path: "fin/pieces/releve.pdf" } }, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    await C.deposerReleveFin(CPT({ banque: "sgbci", mois: "2026-10", piece: { path: "fin/pieces/releve.pdf", nom: "Relevé octobre.pdf" } }));
    expect(base.get("fin_releves/sgbci_2026-10").data).toMatchObject({ mois: "2026-10", piece: { nom: "Relevé octobre.pdf" } });
    expect(base.get("fin_alertes_releves/sgbci_2026-10").data.statut).toBe("resolue");
    vi.useRealTimers();
  });
});
