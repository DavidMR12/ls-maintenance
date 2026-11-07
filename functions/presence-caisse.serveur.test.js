// Caisse : pointages confirmés pour les rations et plats (processus de Mme SOULAMA, 08/11/2026), base simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
const docRef = (chemin) => ({ path: chemin, get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }) });
const collectionRef = (nom) => ({
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }),
  where: (champ, op, v) => ({ get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && (op === "in" ? v.includes(base.get(k)[champ]) : base.get(k)[champ] === v))
    .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }) }),
});
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => ({ doc: docRef, collection: collectionRef }), FieldValue: {} }));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({}) }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));

const { COMMANDES_CAISSE } = await import("./caisse.js");
const req = (data, c = "SUP") => ({ auth: { uid: "sup", nom: "SUP", token: { actif: true, c } }, data });

beforeEach(() => {
  base.clear();
  base.set("pointage_jours/2026-11-08_u:a", { date: "2026-11-08", cle: "u:a", nom: "A", site: "Tongon", situation: "en_fonction_camion", etat: "validee", photo: { url: "x" } });
  base.set("pointage_jours/2026-11-08_n:b", { date: "2026-11-08", cle: "n:b", nom: "B", site: "Tongon", situation: "repos", etat: "declaree" });
  base.set("pointage_jours/2026-11-07_u:a", { date: "2026-11-07", cle: "u:a", nom: "A", site: "Tongon", situation: "repos", etat: "validee" });
  base.set("rations_droits/2026-11-07_u:a", { date: "2026-11-07", cle: "u:a", demande: "rat-1", libere: false });
  base.set("demandes/rat-1", { statut: "attente" });
});

describe("Caisse : pointages pour les rations et plats", () => {
  it("renvoie les journées des dates demandées sans photo ni clé, et les journées déjà dans un lot actif", async () => {
    const r = await COMMANDES_CAISSE.presencesNourriture(req({ dates: ["2026-11-08", "2026-11-07"] }));
    expect(r.jours).toHaveLength(3);
    expect(r.jours[0]).not.toHaveProperty("photo");
    expect(r.jours[0]).not.toHaveProperty("cle");
    expect(r.engages).toEqual(["2026-11-07|A"]);
  });
  it("un lot rejeté libère la journée ; réservé aux membres de la Caisse", async () => {
    base.set("demandes/rat-1", { statut: "refuse" });
    expect((await COMMANDES_CAISSE.presencesNourriture(req({ dates: ["2026-11-07"] }))).engages).toEqual([]);
    await expect(COMMANDES_CAISSE.presencesNourriture(req({ dates: ["2026-11-07"] }, "INCONNU"))).rejects.toMatchObject({ code: "permission-denied" });
  });
});
