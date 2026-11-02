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
  collection: (nom) => ({
    doc: () => docRef(`${nom}/a${++n}`),
    where: (champ, op, val) => {
      const trouve = () => [...base.entries()].filter(([k, d]) => k.startsWith(`${nom}/`) && (op === "==" ? d[champ] === val : d[champ] >= val)).map(([k, d]) => ({ id: k.split("/").pop(), data: () => d }));
      return { get: async () => ({ docs: trouve() }), limit: () => ({ get: async () => ({ docs: trouve() }) }) };
    },
  }),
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
  it("le métier vient du poste du compte ; le responsable du métier décide, pas la RAF pour le terrain ; repos : pas d'activité", async () => {
    base.set("utilisateurs/ch1", { poste: "CHAUFFEUR POIDS LOURD" });
    base.set("utilisateurs/sup", { poste: "ASSISTANT SUPERVISEUR" });
    const mission = { code: "CHA02", champs: { camion: "AA-1", production: "30", unite: "tonnes" }, statut: "terminee", resultat: "Deux rotations livrées" };
    const { id } = await C.enregistrerActivite(req("ch1", "SUP", mission));
    expect(base.get(`activites/${id}`)).toMatchObject({ metier: "chauffeur", libelle: "Mission" });
    await expect(C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }))).rejects.toThrow(/responsable/);
    expect((await C.listerActivites(req("sup", "SUP"))).aValider.map((l) => l.id)).toEqual([id]);
    await C.decisionActivite(req("sup", "SUP", { id, decision: "valider" }));
    expect(base.get(`activites/${id}`).etat).toBe("validee");
    base.set("pointage_equipes/tous", { membres: [{ uid: "ch1", nom: "CH1", cle: "ch1" }] });
    const { horloge } = await import("./shared/pointage/index.js");
    base.set(`pointage_jours/${horloge(Date.now()).date}_ch1`, { situation: "repos" });
    await expect(C.enregistrerActivite(req("ch1", "SUP", mission))).rejects.toThrow(/repos/);
  });
  it("saisie assistée : pour un chauffeur sans compte, par son superviseur, qui ne la valide pas ; un coursier est refusé", async () => {
    base.set("utilisateurs/sup", { poste: "SUPERVISEUR SITE" });
    base.set("utilisateurs/sup2", { poste: "ASSISTANT SUPERVISEUR" });
    base.set("caisse_config/personnel", { personnel: [{ nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD" }, { nom: "BA", poste: "COURSIER" }] });
    const v = { code: "CHA01", pour: "KONE ALI", statut: "terminee", resultat: "Contrôle sans anomalie" };
    await expect(C.enregistrerActivite(req("c1", "COURSIER", v))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.enregistrerActivite(req("sup", "SUP", { ...v, pour: "BA" }))).rejects.toThrow(/elle-même/);
    const { id } = await C.enregistrerActivite(req("sup", "SUP", v));
    expect(base.get(`activites/${id}`)).toMatchObject({ nom: "KONE ALI", metier: "chauffeur", saisiePar: { uid: "sup" } });
    await expect(C.decisionActivite(req("sup", "SUP", { id, decision: "valider" }))).rejects.toThrow(/saisie/);
    await C.decisionActivite(req("sup2", "SUP", { id, decision: "retourner", motif: "Camion oublié" }));
    await C.enregistrerActivite(req("sup", "SUP", { ...v, id, champs: { camion: "AA-1" } }));
    expect(base.get(`activites/${id}`)).toMatchObject({ etat: "soumise", nom: "KONE ALI" });
    expect((await C.listerActivites(req("sup", "SUP"))).saisies).toHaveLength(1);
  });
  it("la RAF ne valide pas sa propre ligne ; la Direction le peut", async () => {
    const { id } = await C.enregistrerActivite(req("raf", "RAF", { code: "TRE01", statut: "en_cours", resultat: "Lot préparé, non payé" }));
    await expect(C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }))).rejects.toThrow(/propre/);
    await C.decisionActivite(req("dg", "DG", { id, decision: "valider" }));
    expect(base.get(`activites/${id}`).etat).toBe("validee");
  });
});
