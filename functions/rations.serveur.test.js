// Rations : lot, double envoi et exception, avec une base Firestore simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let n = 0;
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin) }),
  set: async (d) => { base.set(chemin, d); },
  update: async (d) => { const a = base.get(chemin); base.set(chemin, { ...a, ...d, histo: d.histo?.__union ? [...(a.histo || []), ...d.histo.__union] : a.histo }); },
});
const docsDe = (nom, f = () => true) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && f(base.get(k))).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) }));
const requete = (nom, filtres) => ({
  where: (c, op, v) => requete(nom, [...filtres, (d) => (op === ">=" ? d[c] >= v : d[c] <= v)]),
  get: async () => ({ docs: docsDe(nom, (d) => filtres.every((x) => x(d))) }),
});
const db = {
  doc: docRef,
  collection: (nom) => ({ doc: () => docRef(`${nom}/L${++n}`), ...requete(nom, []) }),
  runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d), update: (r, d) => r.update(d) }),
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db, FieldValue: { arrayUnion: (...x) => ({ __union: x }), serverTimestamp: () => 1 } }));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {} }));
const { COMMANDES_RATIONS: C } = await import("./rations.js");

const req = (uid, c, data, nom = uid.toUpperCase()) => ({ auth: { uid, nom, token: { actif: true, c } }, data });
const jour = (cle, plus = {}) => ({ date: "2026-11-03", cle, nom: cle.toUpperCase(), site: "Tongon", etat: "validee", situation: "repos", fonction: "CHAUFFEUR", ...plus });
const periode = { site: "Tongon", du: "2026-11-03", au: "2026-11-03", mode: "Espèces" };

beforeEach(() => {
  base.clear();
  base.set("pointage_config/config", { superviseurs: [{ uid: "sup", nom: "SUP" }] });
  base.set("pointage_jours/1", jour("a", { situation: "en_fonction_camion", details: { vehicule: "1791LR01" }, soir: { etat: "declaree" } }));
  base.set("pointage_jours/2", jour("b"));
  base.set("pointage_jours/3", jour("c", { etat: "declaree" }));
  base.set("pointage_jours/4", jour("d", { situation: "sans_camion" }));
});

describe("lot de rations", () => {
  it("calcule sans écrire, puis crée le lot et une seule demande ; un second envoi ne double rien", async () => {
    const a = await C.apercuRations(req("sup", "SUP", periode));
    expect(a).toMatchObject({ total: 7500, peutEnvoyer: true });
    expect(a.aConfirmer).toHaveLength(1);
    expect(docsDe("demandes")).toHaveLength(0);
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    expect(r).toMatchObject({ total: 7500, lignes: 2 });
    expect(base.get(`demandes/${r.id}`)).toMatchObject({ type: "ration", benef: "SUP", total: 7500, statut: "attente", etat: "attente" });
    expect(docsDe("rations_droits")).toHaveLength(2);
    await expect(C.soumettreLotRations(req("sup", "SUP", periode))).rejects.toThrow(/Aucun droit/);
  });
  it("une demande rejetée libère les journées", async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "refuse" });
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(7500);
    await expect(C.soumettreLotRations(req("sup", "SUP", periode))).resolves.toMatchObject({ total: 7500 });
  });
  it("droits : seul un responsable envoie ; mode de paiement exigé", async () => {
    await expect(C.soumettreLotRations(req("x", "SUP", periode))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.soumettreLotRations(req("sup", "SUP", { ...periode, mode: "" }))).rejects.toThrow(/mode/);
  });
});

describe("exception sans camion", () => {
  it("RH, Opérations, Direction : 2 500 F ensuite ; le support ne décide pas", async () => {
    await expect(C.exceptionRation(req("o", "OPS", { id: "4", action: "justifier", motif: "Camion en panne" }))).rejects.toThrow();
    await C.exceptionRation(req("sup", "DG", { id: "4", action: "justifier", motif: "Camion en panne" }));
    await C.exceptionRation(req("o", "OPS", { id: "4", action: "transmettre" }));
    await expect(C.exceptionRation({ auth: { uid: "t", nom: "T", token: { actif: true, c: "DG", t: true } }, data: { id: "4", action: "valider" } })).rejects.toThrow();
    await C.exceptionRation(req("dg", "DG", { id: "4", action: "valider" }));
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(10000);
  });
});
