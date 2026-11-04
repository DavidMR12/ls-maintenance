// Module RH V2, lot RH1 : dossiers salariés, commandes du serveur avec une base Firestore simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → { data, v }
let compteur = 0;
const envoyes = [];
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v;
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
    return op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : op === ">" ? x != null && x > val : x === val;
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
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));

const fichiers = new Set();
vi.mock("firebase-admin/storage", () => ({
  getStorage: () => ({ bucket: () => ({ file: (p) => ({ exists: async () => [fichiers.has(p)], getSignedUrl: async () => [`https://signe/${p}`] }) }) }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {} }));
const { COMMANDES_RH_DOSSIERS: C, tournerAlertesRH } = await import("./rh-dossiers.js");
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const docs = (col) => dansCollection(col).map((k) => base.get(k).data);
const fichier = (m) => { const p = `rh/dossiers/${m}/f${++compteur}.pdf`; fichiers.add(p); return { path: p, nom: "scan.pdf", pdf: true }; };

beforeEach(() => {
  base.clear(); envoyes.length = 0; fichiers.clear();
  ecrire("caisse_config/personnel", { personnel: [
    { nom: "KOUASSI JEAN", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "TANO AXELLE", poste: "RAF", categorie: "ADMINISTRATION" },
  ] });
  ecrire("utilisateurs/raf", { nom: "TANO AXELLE", roleCaisse: "RAF" });
  ecrire("utilisateurs/jean", { nom: "KOUASSI JEAN", motDePassePersonnel: true });
  ecrire("utilisateurs/paul", { nom: "YAO PAUL" });
  ecrire("rh_config/config", { habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }], habiliteUids: ["oumou"] });
  ecrire("push_tokens/raf", { uid: "raf", token: "jeton-raf" });
});

describe("RH1 — fiches et matricules", () => {
  it("T01 : fiches créées une fois depuis la liste (matricules uniques, compte rattaché), refusées à un non-gestionnaire", async () => {
    await expect(C.initialiserSalariesRH(req("paul", {}))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.initialiserSalariesRH(req("oumou", {}));
    expect(r.crees).toBe(3); // 2 de la liste + le compte YAO PAUL
    expect(docs("rh_salaries").map((s) => [s.matricule, s.nom, s.uid, s.groupe])).toEqual([
      ["LS-0001", "KOUASSI JEAN", "jean", "chauffeurs"], ["LS-0002", "TANO AXELLE", "raf", "administratifs"], ["LS-0003", "YAO PAUL", "paul", "administratifs"]]);
    expect((await C.initialiserSalariesRH(req("oumou", {}))).crees).toBe(0);
    const n = await C.creerSalarieRH(req("raf", { nom: "Kouassi Jean", groupe: "chauffeurs" }, "RAF")); // homonyme : autre matricule
    expect(n.matricule).toBe("LS-0004");
    expect(docs("rh_audit").length).toBe(2);
  });
});

describe("RH1 — pièces", () => {
  beforeEach(async () => { await C.initialiserSalariesRH(req("oumou", {})); });
  it("T02 / T05 : permis déposé, nouvelle version → l'ancienne est conservée « remplacée » ; numéro masqué, complet sur demande tracée", async () => {
    const a = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "permis", categories: ["C", "E"], fin: "2027-03-01", numero: "CI-998877", fichier: fichier("LS-0001") }));
    expect(base.get(`rh_documents/${a.id}`).data).toMatchObject({ statut: "a_verifier", numeroMasque: "••••••877", uid: "jean", version: 1 });
    await C.verifierPieceRH(req("oumou", { id: a.id, decision: "valide" }));
    const b = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "permis", categories: ["C", "E"], fin: "2032-03-01", remplace: a.id, fichier: fichier("LS-0001"), valider: true }));
    expect(base.get(`rh_documents/${a.id}`).data).toMatchObject({ statut: "remplace", remplacePar: b.id });
    expect(base.get(`rh_documents/${b.id}`).data).toMatchObject({ statut: "valide", version: 2, remplace: a.id });
    expect((await C.voirNumeroRH(req("oumou", { id: a.id }))).numero).toBe("CI-998877");
    expect(docs("rh_audit").map((x) => x.action)).toEqual(expect.arrayContaining(["depot", "verification", "nouvelle_version", "numero"]));
  });
  it("fichier absent ou hors du dossier du salarié → refus ; rejet sans motif → refus", async () => {
    await expect(C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "cv", fichier: { path: "rh/dossiers/LS-0001/inexistant.pdf" } }))).rejects.toThrow(/pas été reçu/);
    await expect(C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "cv", fichier: fichier("LS-0002") }))).rejects.toThrow(/Fichier manquant/);
    const a = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "cv", fichier: fichier("LS-0001") }));
    await expect(C.verifierPieceRH(req("oumou", { id: a.id, decision: "rejete" }))).rejects.toThrow(/motif/);
  });
  it("salarié avec mot de passe : dépose dans son dossier (à vérifier, RH prévenus), pas une pièce confidentielle ; sans mot de passe : refusé", async () => {
    const a = await C.deposerPieceRH(req("jean", { type: "identite", fin: "2030-01-01", fichier: fichier("LS-0001") }, null));
    expect(base.get(`rh_documents/${a.id}`).data).toMatchObject({ matricule: "LS-0001", statut: "a_verifier", depot: { parLeSalarie: true } });
    expect(envoyes.at(-1).tokens).toContain("jeton-raf");
    await expect(C.deposerPieceRH(req("jean", { type: "contrat", fichier: fichier("LS-0001") }, null))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.deposerPieceRH(req("paul", { type: "cv", fichier: fichier("LS-0003") }, null))).rejects.toThrow(/mot de passe personnel/);
    // T21 / R11 : ouverture seulement par lien signé ; un autre salarié ne l'obtient pas
    expect((await C.ouvrirPieceRH(req("jean", { id: a.id }, null))).url).toMatch(/^https:\/\/signe\//);
    ecrire("utilisateurs/paul", { motDePassePersonnel: true }, true);
    await expect(C.ouvrirPieceRH(req("paul", { id: a.id }, null))).rejects.toMatchObject({ code: "not-found" });
    expect(docs("rh_audit").filter((x) => x.action === "ouverture")).toHaveLength(1);
  });
  it("T03 / T04 / T17 : alertes J-30 puis jour J, une seule par palier même relancées ; diplôme sans échéance jamais alerté", async () => {
    const a = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "permis", categories: ["C"], fin: "2026-11-10", fichier: fichier("LS-0001"), valider: true }));
    await C.deposerPieceRH(req("oumou", { matricule: "LS-0002", type: "diplome", fichier: fichier("LS-0002"), valider: true }));
    for (let i = 0; i < 3; i++) await tournerAlertesRH("2026-10-17");
    expect(docs("rh_alertes").map((x) => [x.document, x.palier])).toEqual([[a.id, 30]]);
    await tournerAlertesRH("2026-11-10");
    expect(docs("rh_alertes").map((x) => x.palier).sort()).toEqual([0, 30]);
    expect(envoyes.at(-1).data.corps).not.toMatch(/KOUASSI|permis/i); // pas de donnée sensible sur l'écran verrouillé
  });
});

describe("Historique complet du salarié (04/11/2026)", () => {
  it("pointages, rations nominatives, dépenses ; réservé aux gestionnaires RH ; consultation tracée", async () => {
    await C.initialiserSalariesRH(req("oumou", {}));
    const jour = new Date().toISOString().slice(0, 10);
    ecrire("pointage_jours/j1", { nom: "KOUASSI JEAN", uid: "jean", date: jour, site: "Tongon", situation: "en_fonction_camion" });
    ecrire("demandes/d1", { num: "LS-1", type: "ration", typeNom: "Ration", benef: "YAO PAUL", demandeur: { uid: "paul" }, date: jour, total: 6000, statut: "valide",
      paiement: { at: Date.now(), mode: "Wave" }, lignes: [{ benef: "KOUASSI JEAN", mt: 3000 }, { benef: "AUTRE", mt: 3000 }] });
    ecrire("entries/e1", { type: "panne", chauffeur_nom: "KOUASSI JEAN", camion: "443WWCI01", ts: Date.now(), description: "Fuite" });
    await expect(C.historiqueSalarieRH(req("paul", { matricule: "LS-0001" }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.historiqueSalarieRH(req("oumou", { matricule: "LS-0001" }));
    expect(r.totaux).toMatchObject({ journees: 1, travail: 1, verse: 3000 });
    expect(r.depenses.map((d) => d.nature)).toEqual(["Panne"]);
    const p = await C.historiqueSalarieRH(req("oumou", { matricule: "LS-0003" })); // YAO PAUL, superviseur du lot
    expect([p.versements.length, p.depenses.map((d) => d.montant)]).toEqual([0, [6000]]);
    expect(docs("rh_audit").filter((a) => a.action === "historique").length).toBe(2);
  });
});
