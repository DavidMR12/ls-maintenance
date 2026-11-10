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

describe("Grille du planning (serveur)", () => {
  const dg = { nom: "SOULAMA LEONIE", c: "DG" };
  const saisir = (o = {}, r = YTE) => P.COMMANDES_PLANNING.saisirPlanning(req(r[0], { cles: ["FOFANA HAROUNA"], du: "2026-11-01", au: "2026-11-30", code: "J", ...o }, r[1]));
  beforeEach(async () => { base.clear(); await P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins(), YTE[1])); });

  it("seule la RH saisit, et seulement pour une personne inscrite", async () => {
    await expect(saisir({}, ["dg", dg])).rejects.toThrow(/gestionnaires du planning/);
    await expect(saisir({ cles: ["KONE ALI"], au: "2026-11-02" })).rejects.toThrow(/pas inscrit/);
    await saisir({ au: "2026-11-02", site: "Tengréla" });
    const l = base.get("planning_lignes/2026-11_FOFANA HAROUNA").data;
    expect(l).toMatchObject({ cle: "FOFANA HAROUNA", mois: "2026-11" });
    expect(l.j["01"]).toMatchObject({ c: "J", s: "Tengréla", par: "YTE FATIMAH KPILE" });
    expect(dansCollection("planning_journal")).toHaveLength(1);
  });
  it("le camion reste sur la case et la semaine précédente est reprise sans toucher aux jours saisis", async () => {
    await saisir({ du: "2026-11-02", au: "2026-11-03", engin: "1793lr01" });
    await saisir({ du: "2026-11-10", au: "2026-11-10", code: "R" });
    expect(base.get("planning_lignes/2026-11_FOFANA HAROUNA").data.j["02"]).toMatchObject({ c: "J", e: "1793LR01" });
    expect(await P.COMMANDES_PLANNING.reprendreSemainePlanning(req(YTE[0], { cles: ["FOFANA HAROUNA"], lundi: "2026-11-09" }, YTE[1]))).toEqual({ ok: true, poses: 0, reprises: 1 });
    const j = base.get("planning_lignes/2026-11_FOFANA HAROUNA").data.j;
    expect(j["09"]).toMatchObject({ c: "J", e: "1793LR01" });
    expect(j["10"].c).toBe("R");
    expect(j["11"]).toBeUndefined();
    await expect(P.COMMANDES_PLANNING.reprendreSemainePlanning(req("dg", { cles: ["FOFANA HAROUNA"], lundi: "2026-11-09" }, dg))).rejects.toThrow(/gestionnaires du planning/);
    await expect(P.COMMANDES_PLANNING.reprendreSemainePlanning(req(YTE[0], { cles: ["FOFANA HAROUNA"], lundi: "2026-11-10" }, YTE[1]))).rejects.toThrow(/semaine/);
  });
  it("23e jour refusé sans rien écrire, puis repos obligatoire posé à la demande", async () => {
    expect(await saisir()).toEqual({ refus: [{ nom: "FOFANA HAROUNA", date: "2026-11-23" }] });
    expect(dansCollection("planning_lignes")).toHaveLength(0);
    expect(await saisir({ placerRepos: true })).toEqual({ ok: true, poses: 1 });
    const j = base.get("planning_lignes/2026-11_FOFANA HAROUNA").data.j;
    expect(j["23"]).toMatchObject({ c: "R", auto: true, par: "YTE FATIMAH KPILE" });
    expect(j["24"].c).toBe("J");
  });
  it("cases du calendrier relues par la Caisse et le Pointage", async () => {
    await saisir({ du: "2026-11-10", au: "2026-11-10", code: "R" });
    const m = await P.casesDesMois(["2026-11"]);
    expect(m.get("FOFANA HAROUNA")["2026-11-10"].c).toBe("R");
    expect((await P.casesDesMois([])).size).toBe(0);
  });
  it("inscription de plusieurs personnes : réservée à la RH, déjà inscrites laissées, poste propre à chacune", async () => {
    const data = { personnes: [{ nom: "FOFANA HAROUNA", poste: "chauffeur" }, { nom: "KONE ALI", poste: "maintenancier" }, { nom: "SEA JORES", poste: "superviseur" }], commun: { site: "Tongon", situation: "activite", debut: "2026-11-01" } };
    await expect(P.COMMANDES_PLANNING.inscrirePlanningGroupe(req("dg", data, dg))).rejects.toThrow(/gestionnaires du planning/);
    expect(await P.COMMANDES_PLANNING.inscrirePlanningGroupe(req(YTE[0], data, YTE[1]))).toEqual({ inscrits: 2, deja: ["FOFANA HAROUNA"] });
    expect(base.get("planning/KONE ALI").data).toMatchObject({ poste: "maintenancier", site: "Tongon", rubrique: "terrain", retire: false });
    await expect(P.COMMANDES_PLANNING.inscrirePlanningGroupe(req(YTE[0], { ...data, personnes: [{ nom: "AUTRE NOM", poste: "" }] }, YTE[1]))).rejects.toThrow(/AUTRE NOM : Choisir le poste/);
    await expect(P.COMMANDES_PLANNING.inscrirePlanningGroupe(req(YTE[0], { ...data, personnes: [] }, YTE[1]))).rejects.toThrow(/Cocher/);
  });
  it("la série commencée le mois d'avant est vue", async () => {
    await saisir({ du: "2026-10-20", au: "2026-11-10" });
    const r = await saisir({ du: "2026-11-11", au: "2026-11-11" });
    expect(r.refus[0].date).toBe("2026-11-11");
    expect((await saisir({ du: "2026-11-11", au: "2026-11-11", code: "R" })).ok).toBe(true);
  });
});

describe("Planning (serveur)", () => {
  beforeEach(() => { base.clear(); });
  it("seule la chargée RH inscrit ; changements de site et de situation tracés ; retrait motivé", async () => {
    await expect(P.COMMANDES_PLANNING.inscrirePlanning(req("dg", ins(), { nom: "SOULAMA LEONIE", c: "DG" }))).rejects.toThrow(/gestionnaires du planning/);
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
  it("le planning commande toujours (08/11/2026) : réglages réservés à la Direction ; lu par la Caisse et le Pointage", async () => {
    await expect(P.COMMANDES_PLANNING.enregistrerConfigPlanning(req(YTE[0], { blocage: true }, YTE[1]))).rejects.toThrow(/Direction/);
    expect([...(await P.planningSiBlocage()).index.keys()]).toEqual([]);
    await P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins(), YTE[1]));
    await P.COMMANDES_PLANNING.enregistrerConfigPlanning(req("dg", { blocage: false }, { nom: "SOULAMA LEONIE", c: "DG" }));
    const p = await P.planningSiBlocage();
    expect(p.cfg.blocage).toBe(true);
    expect([...p.index.keys()]).toEqual(["FOFANA HAROUNA"]);
  });
});

describe("Synthèse de paie arrêtée le 24 (option B, 10/11/2026)", () => {
  beforeEach(async () => { base.clear(); await P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins(), YTE[1])); });
  it("arrêt par la RH à partir du 24, jours 25 → 30 gardés comme prévus, nouvel arrêt motivé", async () => {
    await P.COMMANDES_PLANNING.saisirPlanning(req(YTE[0], { cles: ["FOFANA HAROUNA"], du: "2026-11-01", au: "2026-11-20", code: "J" }, YTE[1]));
    const arreter = (o = {}, r = YTE) => P.COMMANDES_PLANNING.arreterSynthesePaie(req(r[0], { mois: "2026-11", ...o }, r[1]));
    vi.setSystemTime(new Date("2026-11-23T10:00:00Z"));
    await expect(arreter()).rejects.toThrow(/à partir du 24\/11\/2026/);
    vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
    await expect(arreter({}, ["dg", { nom: "SOULAMA LEONIE", c: "DG" }])).rejects.toThrow(/gestionnaires du planning/);
    expect(await arreter()).toEqual({ ok: true, personnes: 1 });
    const s = base.get("planning_syntheses/2026-11").data;
    expect(s).toMatchObject({ mois: "2026-11", arreteLe: "2026-11-24", par: { uid: "yte" } });
    expect(s.lignes[0]).toMatchObject({ nom: "FOFANA HAROUNA", aPayer: 20, ecartPrecedent: 0 });
    expect(Object.keys(s.lignes[0].prevus)).toHaveLength(6);
    await expect(arreter()).rejects.toThrow(/motif/);
    await arreter({ motif: "Correction de la grille" });
    vi.useRealTimers();
  });
});

describe("Sanction validée : pas de jour de travail au planning (David, 10/11/2026)", () => {
  beforeEach(async () => { base.clear(); await P.COMMANDES_PLANNING.inscrirePlanning(req(YTE[0], ins(), YTE[1])); });
  it("mise à pied : travail refusé ces jours-là, repos accepté", async () => {
    base.set("planning_sanctions/s1", { data: { cle: "FOFANA HAROUNA", nom: "FOFANA HAROUNA", type: "mise_a_pied", libelle: "Mise à pied du 12/11/2026 au 14/11/2026 (3 jours)", debut: "2026-11-12", fin: "2026-11-14" }, v: 1 });
    const saisir = (o) => P.COMMANDES_PLANNING.saisirPlanning(req(YTE[0], { cles: ["FOFANA HAROUNA"], code: "J", ...o }, YTE[1]));
    await expect(saisir({ du: "2026-11-10", au: "2026-11-13" })).rejects.toThrow(/Direction\) — pas de jour de travail le 12\/11\/2026/);
    await saisir({ du: "2026-11-10", au: "2026-11-11" });
    await saisir({ du: "2026-11-12", au: "2026-11-14", code: "R" });
  });
});
