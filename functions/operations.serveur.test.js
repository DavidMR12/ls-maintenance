// Module Opérations, lot O1 : commandes du serveur avec une base Firestore simulée en mémoire.
// Les transactions sont rejouées quand une autre a modifié un document lu (comme Firestore) : cela permet
// de vérifier qu'une double saisie simultanée ne crée jamais deux affectations actives (T02).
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
  doc: (id) => docRef(`${nom}/${id || `auto${++compteur}`}`),
  add: async (d) => { const r = docRef(`${nom}/auto${++compteur}`); await r.set(d); return r; },
  get: async () => ({ docs: dansCollection(nom).map(snap) }),
  where: (champ, op, val) => ({
    get: async () => ({ docs: dansCollection(nom).filter((k) => (op === "in" ? val.includes(base.get(k).data[champ]) : base.get(k).data[champ] === val)).map(snap) }),
  }),
});
const db = {
  doc: docRef,
  collection: collectionRef,
  async runTransaction(fn) {
    for (let essai = 0; essai < 5; essai++) {
      const lus = new Map(); const ecritures = [];
      const tx = {
        get: async (r) => { lus.set(r.path, base.get(r.path)?.v || 0); return snap(r.path); },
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

const { COMMANDES_OPERATIONS: C } = await import("./operations.js");
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const actif = (cle) => base.get(`ops_affectations/${cle}`)?.data;
const P = (nom) => `P_${nom.replace(/ /g, "_")}`;
const IL_Y_A = (h) => new Date(Date.now() - h * 3600000).toISOString();

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("caisse_config/personnel", { personnel: [
    { nom: "KOUASSI JEAN", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "YAO PAUL", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "KONE ALI", poste: "MECANICIEN", categorie: "MAINTENANCE" },
  ] });
  ecrire("ops_config/config", {
    responsables: [{ uid: "resp", nom: "KAMARA" }], coordinateurs: [{ uid: "coord", nom: "COORD" }],
    preenregistreurs: [{ uid: "ibra", nom: "TRAORE IBRAHIMA" }],
    superviseurs: [{ uid: "supT", nom: "SUP TONGON", sites: ["Tongon"] }, { uid: "supC", nom: "SUP CML", sites: ["CML"] }],
  });
  for (const uid of ["resp", "coord", "ibra", "supT", "supC"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
});

describe("Opérations — affectations exclusives (AFF-001)", () => {
  it("T01 : salarié actif à Tongon, tentative à CML → refus 409, une seule affectation, alerte aux deux sites", async () => {
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(2) }));
    await expect(C.affecterRessource(req("supC", { cle: P("KONE ALI"), contexte: "CML", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "aborted", message: expect.stringMatching(/AFFECTATION REFUSÉE.*Tongon.*CML/) });
    expect(actif(P("KONE ALI")).contexte).toBe("Tongon");
    expect(dansCollection("ops_tentatives")).toHaveLength(1);
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-supT", "jeton-supC", "jeton-resp"]));
  });
  it("T02 : deux sites enregistrent le même salarié au même moment → une seule affectation valide", async () => {
    const r = await Promise.allSettled([
      C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(1) })),
      C.affecterRessource(req("supC", { cle: P("KONE ALI"), contexte: "CML", at: IL_Y_A(1) })),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(dansCollection("ops_tentatives")).toHaveLength(1);
  });
  it("T03 : transfert par une personne habilitée sur les deux sites → sortie de A puis activation de B, séjour clos", async () => {
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(48) }));
    await C.affecterRessource(req("resp", { cle: P("KONE ALI"), contexte: "CML", at: IL_Y_A(1), transfert: true, motif: "Mutation" }));
    expect(actif(P("KONE ALI")).contexte).toBe("CML");
    const sejours = dansCollection("ops_sejours").map((k) => base.get(k).data);
    expect(sejours.map((s) => [s.site, s.clos])).toEqual([["Tongon", true], ["CML", false]]);
    // Un superviseur d'un seul site ne peut pas transférer depuis un autre site
    await expect(C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(0.5), transfert: true }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("T33 / T34 : superviseur de Tongon sur CML, compte non habilité → 403, aucune écriture", async () => {
    await expect(C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "CML", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.affecterRessource(req("meca", { cle: P("KONE ALI"), contexte: "CML", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "permission-denied" });
    expect(actif(P("KONE ALI"))).toBeUndefined();
  });
  it("T35 : le coordinateur saisit sur n'importe quel site, avec auteur et heure", async () => {
    await C.affecterRessource(req("coord", { cle: P("KONE ALI"), contexte: "CML", at: IL_Y_A(1) }));
    expect(actif(P("KONE ALI"))).toMatchObject({ contexte: "CML", par: { uid: "coord" } });
  });
  it("T36 / T37 : Hors site exige lieu et mission ; jamais actif Hors site et sur un site en même temps", async () => {
    await expect(C.affecterRessource(req("resp", { cle: P("KONE ALI"), contexte: "Hors site", at: IL_Y_A(1) }))).rejects.toThrow(/lieu réel/);
    await C.affecterRessource(req("resp", { cle: P("KONE ALI"), contexte: "Hors site", lieu: "Bouaké", mission: "Dépannage sur la route", at: IL_Y_A(2) }));
    await expect(C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "aborted" });
    expect(actif(P("KONE ALI")).contexte).toBe("Hors site");
    expect(dansCollection("ops_sejours")).toHaveLength(0); // Hors site ne compte pas comme présence sur un site
  });
  it("véhicules : même exclusivité", async () => {
    await C.affecterRessource(req("supT", { type: "vehicule", immat: "1791-LR-01", contexte: "Tongon", at: IL_Y_A(2) }));
    await expect(C.affecterRessource(req("supC", { type: "vehicule", immat: "1791LR01", contexte: "CML", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "aborted" });
  });
});

describe("Opérations — pré-enregistrement, départ, arrivée (PRE-001)", () => {
  const pre = async (o = {}) => (await C.creerPreenregistrement(req("ibra", { cle: P("KOUASSI JEAN"), origine: "Abidjan", destination: "Tongon", departPrevu: IL_Y_A(10), ...o }))).id;
  it("T29 : chauffeur pré-enregistré → attendu à Tongon, aucun séjour ouvert", async () => {
    const id = await pre();
    expect(base.get(`ops_preenregistrements/${id}`).data.etat).toBe("prevu");
    expect(actif(P("KOUASSI JEAN"))).toBeUndefined();
    expect(envoyes.at(-1).tokens).toContain("jeton-supT");
    await expect(pre()).rejects.toThrow(/déjà un pré-enregistrement ouvert/);
    await expect(C.creerPreenregistrement(req("supT", { cle: P("YAO PAUL"), destination: "Tongon", departPrevu: IL_Y_A(1) }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("départ puis arrivée : transit Hors site, puis affectation et séjour à l'heure réelle d'arrivée (T30)", async () => {
    const id = await pre();
    await C.declarerDepart(req("ibra", { id, at: IL_Y_A(8) }));
    expect(actif(P("KOUASSI JEAN"))).toMatchObject({ contexte: "Hors site", transit: true });
    await expect(C.confirmerArrivee(req("supC", { id, at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "permission-denied" });
    const arrivee = IL_Y_A(1);
    await C.confirmerArrivee(req("supT", { id, at: arrivee }));
    expect(actif(P("KOUASSI JEAN"))).toMatchObject({ contexte: "Tongon", transit: false });
    expect(base.get(`ops_preenregistrements/${id}`).data.etat).toBe("arrive");
    const [sejour] = dansCollection("ops_sejours").map((k) => base.get(k).data);
    expect(sejour).toMatchObject({ site: "Tongon", clos: false, arriveeAt: Date.parse(arrivee) });
  });
  it("arrivée avant le départ, ou dans le futur : refusée", async () => {
    const id = await pre();
    await C.declarerDepart(req("ibra", { id, at: IL_Y_A(5) }));
    await expect(C.confirmerArrivee(req("supT", { id, at: IL_Y_A(6) }))).rejects.toThrow(/précéder le départ/);
    await expect(C.confirmerArrivee(req("supT", { id, at: new Date(Date.now() + 3600000).toISOString() }))).rejects.toThrow(/futur/);
  });
  it("T31 : chauffeur non pré-enregistré → refusé au superviseur ; exception du responsable avec motif, superviseur des départs prévenu", async () => {
    await expect(C.confirmerArrivee(req("supT", { cle: P("YAO PAUL"), site: "Tongon", at: IL_Y_A(1) }))).rejects.toThrow(/non pré-enregistré/);
    await expect(C.confirmerArrivee(req("resp", { cle: P("YAO PAUL"), site: "Tongon", at: IL_Y_A(1) }))).rejects.toThrow(/motif obligatoire/);
    await C.confirmerArrivee(req("resp", { cle: P("YAO PAUL"), site: "Tongon", at: IL_Y_A(1), motif: "Remplacement urgent" }));
    expect(actif(P("YAO PAUL")).contexte).toBe("Tongon");
    expect(envoyes.at(-1).tokens).toEqual(["jeton-ibra"]);
  });
  it("T32 : destination modifiée avant départ → ancien et nouveau sites prévenus, historique gardé", async () => {
    const id = await pre();
    await C.modifierPreenregistrement(req("ibra", { id, destination: "CML", motif: "Besoin à CML" }));
    const p = base.get(`ops_preenregistrements/${id}`).data;
    expect(p.destination).toBe("CML");
    expect(p.histo.at(-1).action).toMatch(/Tongon → CML/);
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-supT", "jeton-supC"]));
  });
  it("un chauffeur arrive sur un site seulement par le pré-enregistrement", async () => {
    await expect(C.affecterRessource(req("supT", { cle: P("YAO PAUL"), contexte: "Tongon", at: IL_Y_A(1) }))).rejects.toThrow(/pré-enregistrement/);
  });
  it("T09 : sortie puis nouvelle arrivée → nouveau séjour", async () => {
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(100) }));
    await C.sortirRessource(req("supT", { cle: P("KONE ALI"), at: IL_Y_A(50), motif: "Repos" }));
    expect(actif(P("KONE ALI")).statut).toBe("clos");
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(2) }));
    expect(dansCollection("ops_sejours").map((k) => base.get(k).data.clos)).toEqual([true, false]);
  });
});

describe("Opérations O2 — convois, états des camions, équipes", () => {
  const H = (h, m = 0, jour = 0) => new Date(Date.UTC(2026, 9, 15 + jour, h, m)).toISOString(); // le 15/10 (jour 0) et le 16/10
  const LIGNE = (immat, chauffeur, o = {}) => ({ immat, chauffeur: P(chauffeur), kmDepart: 1000, ...o });
  const convoi = async (vehicules, o = {}) => (await C.creerConvoi(req("supT", { contexte: "Tongon", date: "2026-10-15", mission: "Transport minerai", depart: "Tongon", destination: "Abidjan", vehicules, ...o }))).id;
  const equipes = async (debut = "06:00", fin = "18:00") => {
    for (const service of ["maintenance", "hse"]) {
      await C.declarerEquipe(req("supT", { contexte: "Tongon", date: "2026-10-15", service, rotation: "Jour", membres: [{ cle: P("KONE ALI"), presence: "present", debut, fin }] }));
    }
  };
  beforeEach(async () => {
    // Chauffeurs arrivés à Tongon (pré-enregistrement puis arrivée), mécanicien affecté, équipes déclarées
    for (const nom of ["KOUASSI JEAN", "YAO PAUL"]) {
      const { id } = await C.creerPreenregistrement(req("ibra", { cle: P(nom), destination: "Tongon", departPrevu: H(0) }));
      await C.confirmerArrivee(req("supT", { id, at: H(1) }));
    }
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: H(1) }));
  });

  it("T11 / T12 : plusieurs convois le même jour, plusieurs véhicules par convoi, numéros distincts", async () => {
    const a = await convoi([LIGNE("1791LR01", "KOUASSI JEAN"), LIGNE("1745KE01", "YAO PAUL")]);
    const b = await convoi([LIGNE("443WWCI01", "KOUASSI JEAN")]);
    const c = await convoi([LIGNE("443WWCI01", "YAO PAUL")]);
    expect([a, b, c]).toEqual(["CV-20261015-TONGON-01", "CV-20261015-TONGON-02", "CV-20261015-TONGON-03"]);
    expect(base.get(`ops_convois/${a}`).data.vehicules).toHaveLength(2);
    await expect(convoi([LIGNE("1791LR01", "KOUASSI JEAN"), LIGNE("1791-LR-01", "YAO PAUL")])).rejects.toThrow(/même camion/);
    await expect(convoi([LIGNE("1791LR01", "KOUASSI JEAN"), LIGNE("1745KE01", "KOUASSI JEAN")])).rejects.toThrow(/même chauffeur/);
  });

  it("T16 / T17 : départ sans équipe Maintenance ni HSE → À COMPLÉTER, convoi toujours prévu, superviseur prévenu", async () => {
    const id = await convoi([LIGNE("1791LR01", "KOUASSI JEAN")]);
    await expect(C.departConvoi(req("supT", { id, at: H(8) }))).rejects.toThrow(/À COMPLÉTER.*Maintenance et HSE/);
    expect(base.get(`ops_convois/${id}`).data).toMatchObject({ statut: "prevu", aCompleter: ["maintenance", "hse"] });
    expect(envoyes.at(-1).tokens).toContain("jeton-supT");
  });

  it("T13 / T14 : même camion ou même chauffeur dans deux convois en route → refus", async () => {
    await equipes();
    const a = await convoi([LIGNE("1791LR01", "KOUASSI JEAN")]);
    const b = await convoi([LIGNE("1791LR01", "YAO PAUL")]);
    const c = await convoi([LIGNE("1745KE01", "KOUASSI JEAN")]);
    await C.departConvoi(req("supT", { id: a, at: H(8) }));
    await expect(C.departConvoi(req("supT", { id: b, at: H(9) }))).rejects.toMatchObject({ code: "aborted", message: expect.stringMatching(/1791LR01.*CV-20261015-TONGON-01/) });
    await expect(C.departConvoi(req("supT", { id: c, at: H(9) }))).rejects.toThrow(/déjà en route.*KOUASSI JEAN/);
    // À l'arrivée du premier, les ressources sont libérées
    await C.arriveeConvoi(req("supT", { id: a, at: H(10), vehicules: [{ immat: "1791LR01", kmArrivee: 1120 }] }));
    await C.departConvoi(req("supT", { id: b, at: H(11) }));
    expect(base.get(`ops_convois/${a}`).data.vehicules[0].distance).toBe(120);
  });

  it("T15 : convoi de nuit 23:20 → 01:10 le lendemain = 1 h 50 ; kilométrage d'arrivée inférieur refusé sans motif", async () => {
    await equipes("18:00", "06:00");
    const id = await convoi([LIGNE("1791LR01", "KOUASSI JEAN")]);
    await C.departConvoi(req("supT", { id, at: H(23, 20) }));
    await expect(C.arriveeConvoi(req("supT", { id, at: H(1, 10, 1), vehicules: [{ immat: "1791LR01", kmArrivee: 900 }] }))).rejects.toThrow(/inférieur au départ/);
    await C.arriveeConvoi(req("supT", { id, at: H(1, 10, 1), vehicules: [{ immat: "1791LR01", kmArrivee: 1180 }] }));
    expect(base.get(`ops_convois/${id}`).data).toMatchObject({ statut: "arrive", duree: 110 });
  });

  it("le chauffeur doit être arrivé et affecté au site : un pré-enregistrement seul ne suffit pas", async () => {
    await equipes();
    await C.creerPreenregistrement(req("ibra", { cle: P("BAMBA ISSA"), destination: "Tongon", departPrevu: H(2) })).catch(() => {});
    ecrire("caisse_config/personnel", { personnel: [...base.get("caisse_config/personnel").data.personnel, { nom: "BAMBA ISSA", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" }] });
    await C.creerPreenregistrement(req("ibra", { cle: P("BAMBA ISSA"), destination: "Tongon", departPrevu: H(2) }));
    const id = await convoi([LIGNE("1791LR01", "BAMBA ISSA")]);
    await expect(C.departConvoi(req("supT", { id, at: H(8) }))).rejects.toThrow(/BAMBA ISSA n'est pas arrivé/);
  });

  it("T44 / T47 : lavage 09:00–10:00 → départ refusé à 09:30, permis à 10:00 ; aucune panne créée", async () => {
    await equipes();
    await C.declarerEtatCamion(req("supT", { immat: "1791LR01", contexte: "Tongon", etat: "lavage", debut: H(9), fin: H(10) }));
    const id = await convoi([LIGNE("1791LR01", "KOUASSI JEAN")]);
    await expect(C.departConvoi(req("supT", { id, at: H(9, 30) }))).rejects.toThrow(/lavage en cours/);
    await C.departConvoi(req("supT", { id, at: H(10) }));
    expect(dansCollection("entries")).toHaveLength(0);
  });

  it("créneaux incompatibles : maintenance qui chevauche un lavage du même camion refusée", async () => {
    await C.declarerEtatCamion(req("supT", { immat: "1791LR01", contexte: "Tongon", etat: "lavage", debut: H(9), fin: H(10) }));
    await expect(C.declarerEtatCamion(req("supT", { immat: "1791LR01", contexte: "Tongon", etat: "maintenance", debut: H(9, 30), fin: H(11) }))).rejects.toThrow(/chevauche/);
    await C.declarerEtatCamion(req("supT", { immat: "1745KE01", contexte: "Tongon", etat: "maintenance", debut: H(9, 30), fin: H(11) }));
  });

  it("T45 / T48 / T25 : la maintenance n'est pas une panne ; une vraie panne est créée dans la Maintenance et bloque le départ jusqu'à sa clôture", async () => {
    await equipes();
    await C.declarerEtatCamion(req("supT", { immat: "1745KE01", contexte: "Tongon", etat: "maintenance", debut: H(2), fin: H(4) }));
    expect(dansCollection("entries")).toHaveLength(0);
    await expect(C.declarerEtatCamion(req("supT", { immat: "1791LR01", contexte: "Tongon", etat: "panne", debut: H(5) }))).rejects.toThrow(/décrire/);
    const { entreeMaintenance } = await C.declarerEtatCamion(req("supT", { immat: "1791LR01", contexte: "Tongon", etat: "panne", debut: H(5), motif: "Fuite circuit de freinage" }));
    expect(base.get(`entries/${entreeMaintenance}`).data).toMatchObject({ type: "panne", camion: "1791LR01", statut: "en_cours", origine: "operations", description: "Fuite circuit de freinage" });
    const id = await convoi([LIGNE("1791LR01", "KOUASSI JEAN")]);
    await expect(C.departConvoi(req("supT", { id, at: H(8) }))).rejects.toThrow(/panne ouverte/);
    // Remise en service faite dans la Maintenance (fermeture de la tâche)
    ecrire(`entries/${entreeMaintenance}`, { statut: "termine", closed_at: H(7) }, true);
    await C.departConvoi(req("supT", { id, at: H(8) }));
  });

  it("équipe : un membre doit être affecté au site (AFF-001) ; heures obligatoires pour un présent", async () => {
    await expect(C.declarerEquipe(req("supT", { contexte: "Tongon", date: "2026-10-15", service: "hse", membres: [{ cle: P("KONE ALI"), presence: "present" }] }))).rejects.toThrow(/heures/);
    await C.affecterRessource(req("supC", { type: "vehicule", immat: "AA1", contexte: "CML", at: H(1) }));
    await expect(C.declarerEquipe(req("supC", { contexte: "CML", date: "2026-10-15", service: "hse", membres: [{ cle: P("KONE ALI"), presence: "present", debut: "06:00", fin: "18:00" }] }))).rejects.toThrow(/n'est pas affecté/);
  });
});
