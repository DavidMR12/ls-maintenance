// Rapports d'activité : commandes serveur, avec une base Firestore simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let n = 0;
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin) }),
  set: async (d) => { base.set(chemin, d); },
  update: async (d) => { const a = base.get(chemin); base.set(chemin, { ...a, ...d, histo: d.histo?.__union ? [...a.histo, ...d.histo.__union] : a.histo }); },
});
const db = {
  doc: docRef,
  collection: (nom) => ({ doc: () => docRef(`${nom}/a${++n}`) }),
  runTransaction: async (fn) => fn({ get: (r) => r.get(), update: (r, d) => r.update(d) }),
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db, FieldValue: { arrayUnion: (...x) => ({ __union: x }) } }));
const { COMMANDES_ACTIVITES: C } = await import("./activites.js");

const req = (uid, c, data) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const ligne = { code: "COU01", champs: { reference: "P1" }, statut: "terminee", resultat: "Remis à l'accueil" };

beforeEach(() => { base.clear(); });

describe("rapports d'activité : commandes", () => {
  it("coursier : la ligne est soumise à sa date ; un métier non ouvert est refusé", async () => {
    const { id } = await C.enregistrerActivite(req("c1", "COURSIER", ligne));
    expect(base.get(`activites/${id}`)).toMatchObject({ uid: "c1", metier: "coursier", etat: "soumise", libelle: "Dépôt de courrier" });
    await expect(C.enregistrerActivite(req("s1", "SUP", ligne))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("décision : RAF ou Direction, jamais sa propre ligne ; retour motivé, correction puis validation ; validée = figée", async () => {
    const { id } = await C.enregistrerActivite(req("c1", "COURSIER", ligne));
    await expect(C.decisionActivite(req("c1", "COURSIER", { id, decision: "valider" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.decisionActivite(req("raf", "RAF", { id, decision: "retourner" }))).rejects.toThrow(/motif/);
    await C.decisionActivite(req("raf", "RAF", { id, decision: "retourner", motif: "Référence fausse" }));
    expect(base.get(`activites/${id}`)).toMatchObject({ etat: "retournee" });
    await expect(C.enregistrerActivite(req("c2", "COURSIER", { ...ligne, id }))).rejects.toMatchObject({ code: "not-found" });
    await C.enregistrerActivite(req("c1", "COURSIER", { ...ligne, id, resultat: "Remis, accusé signé" }));
    await C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }));
    expect(base.get(`activites/${id}`)).toMatchObject({ etat: "validee", resultat: "Remis, accusé signé" });
    expect(base.get(`activites/${id}`).histo).toHaveLength(4);
    await expect(C.enregistrerActivite(req("c1", "COURSIER", { ...ligne, id }))).rejects.toThrow(/validée/);
  });
  it("la RAF ne valide pas sa propre ligne ; la Direction le peut", async () => {
    const { id } = await C.enregistrerActivite(req("raf", "RAF", { code: "TRE01", statut: "en_cours", resultat: "Lot préparé, non payé" }));
    await expect(C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }))).rejects.toThrow(/propre/);
    await C.decisionActivite(req("dg", "DG", { id, decision: "valider" }));
    expect(base.get(`activites/${id}`).etat).toBe("validee");
  });
});
