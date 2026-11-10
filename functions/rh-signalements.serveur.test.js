// Formation du 19/10/2026, point 18 : signalements, demandes d'explication, maladie, courriers RH (base simulée).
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
const { COMMANDES_RH_SIGNALEMENTS: C } = await import("./rh-signalements.js");
const req = (uid, data, c = null, m = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c, m } }, data });
const auj = new Date().toISOString().slice(0, 10);

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("caisse_config/personnel", { personnel: [
    { nom: "YAO PAUL", poste: "CHAUFFEUR PL", categorie: "CONDUCTEURS" },
    { nom: "KONAN AMA", poste: "COMPTABLE", categorie: "ADMINISTRATION" },
  ] });
  ecrire("ops_config/config", { superviseurs: [{ uid: "supT", nom: "SUP T", sites: ["Tongon"] }], dispatcheurs: [{ uid: "disp", nom: "DISP", sites: ["Tongon"] }] });
  ecrire("rh_config/config", { habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }] });
  ecrire("utilisateurs/raf", { nom: "TANO", roleCaisse: "RAF" });
  for (const u of ["oumou", "raf"]) ecrire(`push_tokens/${u}`, { uid: u, token: `jeton-${u}` });
  ecrire("rh_salaries/LS-0001", { matricule: "LS-0001", nom: "YAO PAUL", cleNom: "YAO PAUL" });
});

describe("Point 18 — signalements et courriers RH", () => {
  it("émetteurs : superviseur, dispatcheur, Direction ; un maintenancier ou un chauffeur ne peut pas", async () => {
    const v = { sorte: "signalement", cle: "P_YAO_PAUL", site: "Tongon", date: auj, motif: "Absence constatée", description: "Absent au départ du convoi de 6 h." };
    await expect(C.emettreSignalementRH(req("chauffeur", v))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.emettreSignalementRH(req("mnt", v, null, "saisie"))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.emettreSignalementRH(req("disp", v));
    const s = base.get(`rh_signalements/${r.id}`).data;
    expect(s).toMatchObject({ sorte: "signalement", statut: "recu", site: "Tongon", par: { uid: "disp" } });
    expect(s.personne).toMatchObject({ nom: "YAO PAUL", population: "conducteurs", matricule: "LS-0001" });
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-oumou", "jeton-raf"]));
    await C.emettreSignalementRH(req("dg", v, "DG"));
  });

  it("contrôles : description, motif « Autre » précisé, pas de date future, personne de la liste", async () => {
    const v = { sorte: "signalement", cle: "P_YAO_PAUL", site: "Tongon", date: auj, motif: "Autre", description: "Faits constatés sur site." };
    await expect(C.emettreSignalementRH(req("supT", v))).rejects.toThrow(/Préciser/);
    await expect(C.emettreSignalementRH(req("supT", { ...v, motif: "Retard", description: "court" }))).rejects.toThrow(/Décrire/);
    await expect(C.emettreSignalementRH(req("supT", { ...v, motif: "Retard", date: "2099-01-01" }))).rejects.toThrow(/futur/);
    await expect(C.emettreSignalementRH(req("supT", { ...v, motif: "Retard", cle: "P_INCONNU" }))).rejects.toThrow(/liste du personnel/);
  });

  it("maladie : reçue par les RH ; demande d'explication : directement un courrier compté", async () => {
    const m = await C.emettreSignalementRH(req("supT", { sorte: "maladie", cle: "P_YAO_PAUL", site: "Tongon", date: auj, description: "Forte fièvre, doit descendre à Abidjan." }));
    expect(base.get(`rh_signalements/${m.id}`).data).toMatchObject({ sorte: "maladie", motif: "Maladie", descente: true });
    const e = await C.emettreSignalementRH(req("supT", { sorte: "explication", cle: "P_YAO_PAUL", site: "Tongon", date: auj, motif: "Non-respect des règles", description: "Vitesse excessive signalée par le convoi." }));
    expect(e.collection).toBe("rh_courriers");
    expect(base.get(`rh_courriers/${e.id}`).data).toMatchObject({ sorte: "explication", statut: "emise", origine: "operations" });
  });

  it("RH : prise en charge, clôture motivée ; lettre d'avertissement liée au signalement ; réponse de l'agent ; annulation", async () => {
    const r = await C.emettreSignalementRH(req("supT", { sorte: "signalement", cle: "P_YAO_PAUL", site: "Tongon", date: auj, motif: "Retard", description: "Arrivé à 10 h au lieu de 6 h." }));
    await expect(C.traiterSignalementRH(req("supT", { id: r.id, action: "prendre" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.traiterSignalementRH(req("dg", { id: r.id, action: "prendre" }, "DG"));
    await expect(C.traiterSignalementRH(req("dg", { id: r.id, action: "clore" }, "DG"))).rejects.toThrow(/décision/);
    const c = await C.enregistrerCourrierRH(req("dg", { sorte: "avertissement", cle: "P_YAO_PAUL", date: auj, objet: "Retards répétés", signalementId: r.id }, "DG"));
    expect(base.get(`rh_courriers/${c.id}`).data).toMatchObject({ sorte: "avertissement", statut: "remise", origine: "rh", signalementId: r.id });
    expect(base.get(`rh_signalements/${r.id}`).data).toMatchObject({ courrierId: c.id, statut: "en_cours" });
    await C.traiterSignalementRH(req("dg", { id: r.id, action: "clore", texte: "Avertissement remis" }, "DG"));
    expect(base.get(`rh_signalements/${r.id}`).data.statut).toBe("clos");
    await C.suivreCourrierRH(req("dg", { id: c.id, action: "repondre", texte: "L'agent reconnaît les faits." }, "DG"));
    expect(base.get(`rh_courriers/${c.id}`).data.statut).toBe("repondue");
    await expect(C.suivreCourrierRH(req("dg", { id: c.id, action: "annuler" }, "DG"))).rejects.toThrow(/motif/);
    await C.suivreCourrierRH(req("dg", { id: c.id, action: "annuler", texte: "Saisie en double" }, "DG"));
    expect(base.get(`rh_courriers/${c.id}`).data.annule).toBe(true);
  });
});

describe("RH3 — sanctions (décision de David du 10/11/2026)", () => {
  const v = { cle: "P_YAO_PAUL", type: "mise_a_pied", motif: "Abandon de poste", faits: "Parti du site sans autorisation.", debut: auj, fin: auj };
  it("la RH propose ; la Direction (autre que l'auteur) valide : en exécution et visible au planning", async () => {
    ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
    ecrire("utilisateurs/dg2", { nom: "SOULAMA 2", roleCaisse: "DG" });
    ecrire("push_tokens/dg", { uid: "dg", token: "jeton-dg" });
    ecrire("deverrouillages/oumou", { rh: { toMillis: () => Date.now() + 60000 } });
    await expect(C.proposerSanctionRH(req("supT", v))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.proposerSanctionRH(req("oumou", { ...v, motif: "" }))).rejects.toThrow(/motif/);
    const { id } = await C.proposerSanctionRH(req("oumou", v));
    const s = base.get(`rh_sanctions/${id}`).data;
    expect(s).toMatchObject({ statut: "proposee", type: "mise_a_pied", personne: { nom: "YAO PAUL" }, par: { uid: "oumou" } });
    expect(envoyes.at(-1).tokens).toEqual(["jeton-dg"]);
    expect(base.has(`planning_sanctions/${id}`)).toBe(false);
    await expect(C.deciderSanctionRH(req("raf", { id, decision: "valider" }, "RAF"))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.deciderSanctionRH(req("sup", { id, decision: "valider" }, "DG"))).resolves.toBeTruthy();
    expect(base.get(`rh_sanctions/${id}`).data.statut).toBe("validee");
    expect(base.get(`planning_sanctions/${id}`).data).toMatchObject({ cle: "YAO PAUL", type: "mise_a_pied", debut: auj, fin: auj });
    expect(JSON.stringify(base.get(`planning_sanctions/${id}`).data)).not.toMatch(/Abandon/);
    await expect(C.deciderSanctionRH(req("dg", { id, decision: "refuser", texte: "Trop tard" }, "DG"))).rejects.toThrow(/déjà/);
    await expect(C.annulerSanctionRH(req("oumou", { id, texte: "Erreur de personne" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.annulerSanctionRH(req("dg", { id, texte: "Erreur de personne" }, "DG"));
    expect(base.get(`rh_sanctions/${id}`).data.statut).toBe("annulee");
    expect(base.has(`planning_sanctions/${id}`)).toBe(false);
  });
  it("le DG auteur ne valide pas sa propre proposition ; refus motivé ; le support ne décide pas", async () => {
    const { id } = await C.proposerSanctionRH(req("dg", v, "DG"));
    await expect(C.deciderSanctionRH(req("dg", { id, decision: "valider" }, "DG"))).rejects.toThrow(/autre membre/);
    const support = { auth: { uid: "t", nom: "SUPPORT", token: { actif: true, t: true, c: "DG" } }, data: { id, decision: "valider" } };
    await expect(C.deciderSanctionRH(support)).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.deciderSanctionRH(req("dg2", { id, decision: "refuser" }, "DG"))).rejects.toThrow(/motif/);
    await C.deciderSanctionRH(req("dg2", { id, decision: "refuser", texte: "Faits non établis" }, "DG"));
    expect(base.get(`rh_sanctions/${id}`).data).toMatchObject({ statut: "refusee", decision: { texte: "Faits non établis" } });
    expect(base.has(`planning_sanctions/${id}`)).toBe(false);
  });
});
