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
    get: async () => ({ docs: dansCollection(nom).filter((k) => {
      const x = base.get(k).data[champ];
      return op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : x === val;
    }).map(snap) }),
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

vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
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
    superviseurs: [{ uid: "supT", nom: "SUP TONGON", sites: ["Tongon"] }, { uid: "supC", nom: "SUP Nassian", sites: ["Nassian"] }],
  });
  for (const uid of ["resp", "coord", "ibra", "supT", "supC"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
});

describe("Opérations — affectations exclusives (AFF-001)", () => {
  it("T01 : salarié actif à Tongon, tentative à Nassian → refus 409, une seule affectation, alerte aux deux sites", async () => {
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(2) }));
    await expect(C.affecterRessource(req("supC", { cle: P("KONE ALI"), contexte: "Nassian", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "aborted", message: expect.stringMatching(/AFFECTATION REFUSÉE.*Tongon.*Nassian/) });
    expect(actif(P("KONE ALI")).contexte).toBe("Tongon");
    expect(dansCollection("ops_tentatives")).toHaveLength(1);
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-supT", "jeton-supC", "jeton-resp"]));
  });
  it("T02 : deux sites enregistrent le même salarié au même moment → une seule affectation valide", async () => {
    const r = await Promise.allSettled([
      C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(1) })),
      C.affecterRessource(req("supC", { cle: P("KONE ALI"), contexte: "Nassian", at: IL_Y_A(1) })),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(dansCollection("ops_tentatives")).toHaveLength(1);
  });
  it("T03 : transfert par une personne habilitée sur les deux sites → sortie de A puis activation de B, séjour clos", async () => {
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(20) }));
    await C.affecterRessource(req("resp", { cle: P("KONE ALI"), contexte: "Nassian", at: IL_Y_A(1), transfert: true, motif: "Mutation" }));
    expect(actif(P("KONE ALI")).contexte).toBe("Nassian");
    const sejours = dansCollection("ops_sejours").map((k) => base.get(k).data);
    expect(sejours.map((s) => [s.site, s.clos])).toEqual([["Tongon", true], ["Nassian", false]]);
    // Un superviseur d'un seul site ne peut pas transférer depuis un autre site
    await expect(C.affecterRessource(req("meca", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(0.5), transfert: true }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("T33 / T34 : superviseur de Tongon sur Nassian, compte non habilité → 403, aucune écriture", async () => {
    // Décision du 18/10/2026 : un superviseur saisit sur tous les sites ; seul un compte sans rôle Opérations est refusé
    await expect(C.affecterRessource(req("meca", { cle: P("KONE ALI"), contexte: "Nassian", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "permission-denied" });
    expect(actif(P("KONE ALI"))).toBeUndefined();
  });
  it("T35 : le coordinateur saisit sur n'importe quel site, avec auteur et heure", async () => {
    await C.affecterRessource(req("coord", { cle: P("KONE ALI"), contexte: "Nassian", at: IL_Y_A(1) }));
    expect(actif(P("KONE ALI"))).toMatchObject({ contexte: "Nassian", par: { uid: "coord" } });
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
    await expect(C.affecterRessource(req("supC", { type: "vehicule", immat: "1791LR01", contexte: "Nassian", at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "aborted" });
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
    await expect(C.confirmerArrivee(req("meca", { id, at: IL_Y_A(1) }))).rejects.toMatchObject({ code: "permission-denied" });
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
    await C.modifierPreenregistrement(req("ibra", { id, destination: "Nassian", motif: "Besoin à Nassian" }));
    const p = base.get(`ops_preenregistrements/${id}`).data;
    expect(p.destination).toBe("Nassian");
    expect(p.histo.at(-1).action).toMatch(/Tongon → Nassian/);
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-supT", "jeton-supC"]));
  });
  it("un chauffeur arrive sur un site seulement par le pré-enregistrement", async () => {
    await expect(C.affecterRessource(req("supT", { cle: P("YAO PAUL"), contexte: "Tongon", at: IL_Y_A(1) }))).rejects.toThrow(/pré-enregistrement/);
  });
  it("T09 : sortie puis nouvelle arrivée → nouveau séjour", async () => {
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(20) }));
    await C.sortirRessource(req("supT", { cle: P("KONE ALI"), at: IL_Y_A(10), motif: "Repos" }));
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
      await C.confirmerArrivee(req("supT", { id, at: H(1) }, "DG"));
    }
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: H(1) }, "DG"));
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

  it("Accueil (BL & documents) : BL manquant complété après le départ par le site, jamais avant ni par un autre site", async () => {
    await equipes();
    const id = await convoi([LIGNE("1791LR01", "KOUASSI JEAN", { tonnage: 32 })]);
    await expect(C.completerBLConvoi(req("supT", { id, immat: "1791LR01", bl: "BL-4521" }))).rejects.toThrow(/après le départ/);
    await C.departConvoi(req("supT", { id, at: H(8) }));
    await expect(C.completerBLConvoi(req("autre", { id, immat: "1791LR01", bl: "BL-4521" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.completerBLConvoi(req("supT", { id, immat: "1791-LR-01", bl: "BL-4521" }));
    expect(base.get(`ops_convois/${id}`).data.vehicules[0]).toMatchObject({ bl: "BL-4521", tonnage: 32 });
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

  // Maintenance V5 (17/10/2026) : l'état technique est déclaré dans la Maintenance, qui recopie ses créneaux ici
  const creneauMaintenance = (immat, etat, debut, fin = null, o = {}) => ecrire(`ops_etats_camions/m_${immat}_${debut}`, {
    cle: `V_${immat}`, immat, contexte: "Tongon", etat, debut: Date.parse(debut), fin: fin ? Date.parse(fin) : null, source: "maintenance", ...o });
  it("T44 / T47 : lavage 09:00–10:00 (venu de la Maintenance) → départ refusé à 09:30, permis à 10:00 ; aucune panne créée", async () => {
    await equipes();
    creneauMaintenance("1791LR01", "lavage", H(9), H(10));
    const id = await convoi([LIGNE("1791LR01", "KOUASSI JEAN")]);
    await expect(C.departConvoi(req("supT", { id, at: H(9, 30) }))).rejects.toThrow(/lavage en cours/);
    await C.departConvoi(req("supT", { id, at: H(10) }));
    expect(dansCollection("entries")).toHaveLength(0);
  });

  it("les Opérations ne déclarent plus que des créneaux « en service » ; l'état technique vient de la Maintenance", async () => {
    for (const etat of ["lavage", "maintenance", "panne", "arret"]) {
      await expect(C.declarerEtatCamion(req("supT", { immat: "1791LR01", contexte: "Tongon", etat, debut: H(9), fin: H(10), motif: "Essai" }))).rejects.toThrow(/Maintenance/);
    }
    await C.declarerEtatCamion(req("supT", { immat: "1791LR01", contexte: "Tongon", etat: "service", debut: H(9), fin: H(10) }));
  });

  it("T45 / T48 / T25 : une panne ouverte dans la Maintenance bloque le départ jusqu'à sa clôture", async () => {
    await equipes();
    creneauMaintenance("1745KE01", "maintenance", H(2), H(4));
    ecrire("entries/p1", { type: "panne", camion: "1791LR01", statut: "en_cours", description: "Fuite circuit de freinage", ts: H(5) });
    creneauMaintenance("1791LR01", "panne", H(5), null, { entreeMaintenance: "p1" });
    const id = await convoi([LIGNE("1791LR01", "KOUASSI JEAN")]);
    await expect(C.departConvoi(req("supT", { id, at: H(8) }))).rejects.toThrow(/panne/);
    // Clôture dans la Maintenance (et créneau miroir fermé)
    ecrire("entries/p1", { statut: "termine", closed_at: H(7) }, true);
    ecrire(`ops_etats_camions/m_1791LR01_${H(5)}`, { fin: Date.parse(H(7)) }, true);
    await C.departConvoi(req("supT", { id, at: H(8) }));
  });

  it("équipe : un membre doit être affecté au site (AFF-001) ; heures obligatoires pour un présent", async () => {
    await expect(C.declarerEquipe(req("supT", { contexte: "Tongon", date: "2026-10-15", service: "hse", membres: [{ cle: P("KONE ALI"), presence: "present" }] }))).rejects.toThrow(/heures/);
    await C.affecterRessource(req("supC", { type: "vehicule", immat: "AA1", contexte: "Nassian", at: H(1) }, "DG"));
    await expect(C.declarerEquipe(req("supC", { contexte: "Nassian", date: "2026-10-15", service: "hse", membres: [{ cle: P("KONE ALI"), presence: "present", debut: "06:00", fin: "18:00" }] }))).rejects.toThrow(/n'est pas affecté/);
  });
});

describe("Opérations O3 — rapports et attestation de lecture (LCT-001)", () => {
  const AUJ = new Date().toISOString().slice(0, 10);
  beforeEach(async () => {
    await C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(3) }));
  });
  it("T38 / T41 : trois rapports pour trois sites = trois attestations ; superviseur et coordinateur ne peuvent pas attester", async () => {
    const a = await C.soumettreRapport(req("supT", { contexte: "Tongon", date: AUJ }));
    const b = await C.soumettreRapport(req("supC", { contexte: "Nassian", date: AUJ, neant: true, motifNeant: "Site à l'arrêt" }));
    const c = await C.soumettreRapport(req("resp", { contexte: "Hors site", date: AUJ, neant: true, motifNeant: "Aucune mission" }));
    for (const qui of ["supT", "coord"]) await expect(C.attesterLecture(req(qui, { id: a.id, version: 1 }))).rejects.toMatchObject({ code: "permission-denied" });
    for (const r of [a, b, c]) await C.attesterLecture(req("resp", { id: r.id, version: 1 }));
    expect(dansCollection("ops_attestations")).toHaveLength(3);
    expect(base.get(`ops_rapports/${a.id}`).data.statut).toBe("lu");
    expect(base.get(`ops_rapports/${a.id}`).data.contenu.personnel.map((p) => p.nom)).toEqual(["KONE ALI"]);
  });
  it("T39 : soumis sans attestation → reste à lire", async () => {
    const a = await C.soumettreRapport(req("supT", { contexte: "Tongon", date: AUJ }));
    expect(base.get(`ops_rapports/${a.id}`).data.statut).toBe("soumis");
    expect(envoyes.at(-1).tokens).toEqual(["jeton-resp"]);
  });
  it("T40 : V1 attestée puis corrigée en V2 → V1 gardée, V2 à relire, attestation de V1 refusée", async () => {
    const a = await C.soumettreRapport(req("supT", { contexte: "Tongon", date: AUJ }));
    await C.attesterLecture(req("resp", { id: a.id, version: 1 }));
    await expect(C.soumettreRapport(req("supT", { contexte: "Tongon", date: AUJ }))).rejects.toThrow(/Aucun changement/);
    const b = await C.soumettreRapport(req("supT", { contexte: "Tongon", date: AUJ, observations: "Pluie, piste glissante" }));
    expect(b.version).toBe(2);
    const r = base.get(`ops_rapports/${a.id}`).data;
    expect(r).toMatchObject({ statut: "soumis", version: 2 });
    expect(r.versions.map((x) => x.version)).toEqual([1, 2]);
    await expect(C.attesterLecture(req("resp", { id: a.id, version: 1 }))).rejects.toThrow(/nouvelle version/);
    await C.attesterLecture(req("resp", { id: a.id, version: 2 }));
    expect(dansCollection("ops_attestations").map((k) => base.get(k).data.version).sort()).toEqual([1, 2]);
  });
  it("T43 : rapport « Aucune activité » avec motif ; un superviseur ne soumet pas pour un autre site", async () => {
    await expect(C.soumettreRapport(req("supT", { contexte: "Tongon", date: AUJ, neant: true }))).rejects.toThrow(/motif/);
    await expect(C.soumettreRapport(req("meca", { contexte: "Nassian", date: AUJ }))).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("Opérations O3 — moteur d'alertes (planificateur)", () => {
  let tournerAlertesOps;
  beforeEach(async () => { ({ tournerAlertesOps } = await import("./operations.js")); });
  const JOUR = 86400000;
  const midi = (n) => Date.parse(`${new Date(Date.now() - n * JOUR).toISOString().slice(0, 10)}T10:00:00Z`);
  const alertes = (regle) => dansCollection("ops_alertes").map((k) => base.get(k).data).filter((a) => a.regle === regle);
  beforeEach(() => {
    ecrire("ops_config/config", { ...base.get("ops_config/config").data, maintenance: [{ uid: "boris", nom: "BORIS" }] });
    ecrire("push_tokens/boris", { uid: "boris", token: "jeton-boris" });
    ecrire("utilisateurs/dg1", { nom: "LEONIE", roleCaisse: "DG" });
    ecrire("push_tokens/dg1", { uid: "dg1", token: "jeton-dg1" });
  });

  it("T05 à T08, T26 : séjour 20 j rien, 21 j orange, 31 j rouge + Direction ; relancé 5 fois → une seule alerte par niveau", async () => {
    ecrire("ops_affectations/P_A", { cle: "P_A", nom: "AGENT A", type: "personne", statut: "actif", contexte: "Tongon", depuis: Date.now() - 19 * JOUR, sejourId: "s1" });
    await tournerAlertesOps();
    expect(alertes("SEJ-001")).toHaveLength(0);
    ecrire("ops_affectations/P_A", { depuis: Date.now() - 20 * JOUR }, true);
    for (let i = 0; i < 5; i++) await tournerAlertesOps();
    expect(alertes("SEJ-001").map((a) => a.niveau)).toEqual(["orange"]);
    ecrire("ops_affectations/P_A", { depuis: Date.now() - 30 * JOUR }, true);
    await tournerAlertesOps();
    expect(alertes("SEJ-001").map((a) => a.niveau).sort()).toEqual(["orange", "rouge"]);
    expect(envoyes.at(-1).tokens).toContain("jeton-dg1");
  });

  const convoiDuJour = (n, immat = "1791LR01", o = {}) => ecrire(`ops_convois/CV-${n}-${immat}${o.suffixe || ""}`, {
    id: `CV-${n}`, contexte: "Tongon", date: new Date(midi(n)).toISOString().slice(0, 10), statut: "arrive",
    departAt: midi(n), arriveeAt: midi(n) + 3 * 3600000, vehicules: [{ immat, cleVehicule: `V_${immat}`, chauffeur: "P_X", chauffeurNom: "X" }],
  });
  it("T18 / T19 / T20 / T26 : 8 jours rien ; 9e jour → une alerte + un ticket ; deux convois le même jour comptent une fois", async () => {
    for (let n = 0; n < 8; n++) convoiDuJour(n);
    convoiDuJour(3, "1791LR01", { suffixe: "-bis" });
    await tournerAlertesOps();
    expect(alertes("CAM-001")).toHaveLength(0);
    convoiDuJour(8);
    for (let i = 0; i < 3; i++) await tournerAlertesOps();
    expect(alertes("CAM-001")).toHaveLength(1);
    expect(dansCollection("ops_tickets").map((k) => base.get(k).data)).toMatchObject([{ regle: "CAM-001", ressource: "1791LR01", statut: "a_traiter" }]);
    expect(envoyes.some((e) => e.tokens.includes("jeton-boris"))).toBe(true);
  });
  it("T21 / T22 / T46 / T49 : un jour d'arrêt complet ou sans données interrompt la série ; un lavage d'1 h un jour de convoi ne l'interrompt pas", async () => {
    for (let n = 0; n < 9; n++) if (n !== 4) convoiDuJour(n);
    await tournerAlertesOps();
    expect(alertes("CAM-001")).toHaveLength(0); // jour 4 inconnu : pas de fausse continuité
    convoiDuJour(4);
    ecrire("ops_etats_camions/l1", { cle: "V_1791LR01", immat: "1791LR01", contexte: "Tongon", etat: "lavage", debut: midi(4) + 4 * 3600000, fin: midi(4) + 5 * 3600000 });
    await tournerAlertesOps();
    expect(alertes("CAM-001")).toHaveLength(1);
  });
  it("T23 / T24 / T27 : panne ouverte 47 h 59 rien ; au-delà de 48 h rouge, liée à l'OT unique de la Maintenance (pas de ticket séparé : V94) ; résolue à la clôture", async () => {
    ecrire("entries/p1", { type: "panne", camion: "1745KE01", site: "Tongon", statut: "en_cours", description: "Moteur", ot_numero: "OT-2026-0042", ts: { seconds: (Date.now() - (47 * 60 + 59) * 60000) / 1000 } });
    await tournerAlertesOps();
    expect(alertes("PAN-001")).toHaveLength(0);
    ecrire("entries/p1", { ts: { seconds: (Date.now() - (48 * 60 + 1) * 60000) / 1000 } }, true);
    await tournerAlertesOps(); await tournerAlertesOps();
    expect(alertes("PAN-001")).toMatchObject([{ niveau: "rouge", statut: "active", ressource: "1745KE01", panne: "p1", ot: "OT-2026-0042", ticket: null }]);
    expect(dansCollection("ops_tickets")).toEqual([]);
    ecrire("entries/p1", { statut: "termine" }, true);
    await tournerAlertesOps();
    expect(alertes("PAN-001")[0].statut).toBe("resolue");
  });
  it("tickets : suivi par le responsable Maintenance, clôture avec motif ; accusé de lecture d'une alerte", async () => {
    ecrire("entries/p2", { type: "panne", camion: "1745KE01", site: "Tongon", statut: "en_cours", ts: { seconds: (Date.now() - 50 * 3600000) / 1000 } });
    await tournerAlertesOps();
    ecrire("ops_tickets/t9", { regle: "CAM-001", ressource: "1745KE01", contexte: "Tongon", statut: "a_traiter", at: Date.now(), histo: [] });
    const idT = "t9";
    await expect(C.majTicket(req("supT", { id: idT, statut: "pris_en_charge" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.majTicket(req("boris", { id: idT, statut: "pris_en_charge" }));
    await expect(C.majTicket(req("boris", { id: idT, statut: "cloture" }))).rejects.toThrow(/motif/);
    await C.majTicket(req("boris", { id: idT, statut: "cloture", note: "Pompe remplacée" }));
    expect(base.get(`ops_tickets/${idT}`).data.statut).toBe("cloture");
    const [idA] = dansCollection("ops_alertes").map((k) => k.split("/")[1]);
    await C.accuserAlerte(req("resp", { id: idA }));
    expect(base.get(`ops_alertes/${idA}`).data.statut).toBe("active"); // l'accusé ne ferme pas l'alerte
  });
});

describe("Affectation directe d'un chauffeur (18/10/2026)", () => {
  it("un chauffeur déjà sur place s'affecte directement avec un motif, tracé au journal ; sans motif, refus", async () => {
    const at = new Date(Date.now() - 3600000).toISOString();
    await expect(C.affecterRessource(req("resp", { type: "personne", cle: P("KOUASSI JEAN"), contexte: "Tongon", at }))).rejects.toThrow(/motif/);
    await C.affecterRessource(req("resp", { type: "personne", cle: P("KOUASSI JEAN"), contexte: "Tongon", at, motifChauffeur: "Déjà présent sur le site" }));
    expect(actif(P("KOUASSI JEAN"))).toMatchObject({ statut: "actif", contexte: "Tongon" });
    expect(dansCollection("ops_journal").map((k) => base.get(k).data).some((j) => /Chauffeur affecté directement/.test(j.action) && j.motif === "Déjà présent sur le site")).toBe(true);
  });
});

describe("Formation du 19/10/2026 — date rétroactive (point 2) et suppression par la Direction (point 1)", () => {
  it("date de plus de 24 h : refusée au superviseur, acceptée pour la Direction et tracée ; correction de la date d'une affectation", async () => {
    await expect(C.affecterRessource(req("supT", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(30) }))).rejects.toThrow(/rétroactive/);
    await C.affecterRessource(req("dg", { cle: P("KONE ALI"), contexte: "Tongon", at: IL_Y_A(30) }, "DG"));
    const journal = dansCollection("ops_journal").map((k) => base.get(k).data.action);
    expect(journal.some((a) => /date rétroactive/.test(a))).toBe(true);
    await expect(C.corrigerDateAffectation(req("supT", { cle: P("KONE ALI"), at: IL_Y_A(500), motif: "Arrivée réelle" }))).rejects.toThrow(/Direction/);
    const vrai = IL_Y_A(500);
    await C.corrigerDateAffectation(req("dg", { cle: P("KONE ALI"), at: vrai, motif: "Arrivée réelle le 30/09" }, "DG"));
    const a = base.get(`ops_affectations/${P("KONE ALI")}`).data;
    expect(a.depuis).toBe(Date.parse(vrai));
    expect(base.get(`ops_sejours/${a.sejourId}`).data.arriveeAt).toBe(a.depuis);
    expect(a.corrections[0]).toMatchObject({ motif: "Arrivée réelle le 30/09", par: { uid: "dg" } });
  });

  it("suppression d'une saisie : Direction seule, motif, copie conservée dans « suppressions »", async () => {
    const S = (await import("./suppressions.js")).COMMANDES_SUPPRESSION;
    ecrire("entries/e1", { type: "panne", site: "CML", camion: "1791LR01", description: "Saisie erronée" });
    await expect(S.supprimerSaisie(req("supT", { collection: "entries", id: "e1", motif: "Erreur de site" }))).rejects.toThrow(/Direction/);
    await expect(S.supprimerSaisie(req("dg", { collection: "entries", id: "e1", motif: "" }, "DG"))).rejects.toThrow(/motif/);
    await S.supprimerSaisie(req("dg", { collection: "entries", id: "e1", motif: "Site CML saisi par erreur" }, "DG"));
    expect(base.has("entries/e1")).toBe(false);
    const t = dansCollection("suppressions").map((k) => base.get(k).data)[0];
    expect(t).toMatchObject({ collection: "entries", docId: "e1", motif: "Site CML saisi par erreur", par: { uid: "dg" }, donnees: { site: "CML" } });
  });
});

describe("Formation du 19/10/2026 — lot F2 : convoi à Tongon, Camion journalier, dispatcheurs, production après coup, alertes", () => {
  const ligne = (immat, chauffeur, o = {}) => ({ immat, chauffeur: P(chauffeur), facturation: "tonnage", tonnage: "", ...o });
  const jour = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  it("convoi réservé aux sites à convoi (Tongon) ; ailleurs, journée de production enregistrée en une fois", async () => {
    await expect(C.creerConvoi(req("supC", { contexte: "Nassian", date: jour(0), mission: "Transport", destination: "Usine", vehicules: [ligne("1791LR01", "KOUASSI JEAN")] })))
      .rejects.toThrow(/Camion journalier/);
    await expect(C.enregistrerJourneeProduction(req("supT", { contexte: "Tongon", date: jour(0), vehicules: [ligne("1791LR01", "KOUASSI JEAN")] }))).rejects.toThrow(/convois/);
    const r = await C.enregistrerJourneeProduction(req("supC", { contexte: "Nassian", date: jour(0), vehicules: [ligne("1791LR01", "KOUASSI JEAN", { facturation: "heure", duree: "9" }), ligne("1745KE01", "YAO PAUL", { tonnage: "32" })] }));
    const j = base.get(`ops_convois/${r.id}`).data;
    expect(r.id).toMatch(/^JR-\d{8}-NASSIAN-01$/);
    expect(j).toMatchObject({ mode: "journee", statut: "arrive", contexte: "Nassian" });
    expect(j.vehicules.map((l) => [l.immat, l.facturation, l.duree, l.tonnage])).toEqual([["1791LR01", "heure", 9, null], ["1745KE01", "tonnage", null, 32]]);
    await expect(C.enregistrerJourneeProduction(req("supC", { contexte: "Nassian", date: jour(5), vehicules: [ligne("1791LR01", "KOUASSI JEAN")] }))).rejects.toThrow(/48 h/);
    ecrire("entries/pz", { type: "panne", camion: "443WWCI01", statut: "en_cours" });
    await expect(C.enregistrerJourneeProduction(req("supC", { contexte: "Nassian", date: jour(0), vehicules: [ligne("443WWCI01", "KOUASSI JEAN")] }))).rejects.toThrow(/panne ouverte/);
  });

  it("production (tonnage) saisie après coup, avec ou sans BL ; dispatcheur : convois de son site seulement", async () => {
    const r = await C.enregistrerJourneeProduction(req("supC", { contexte: "Nassian", date: jour(0), vehicules: [ligne("1745KE01", "YAO PAUL")] }));
    await C.completerBLConvoi(req("supC", { id: r.id, immat: "1745KE01", production: { facturation: "tonnage", tonnage: "28,5" } }));
    expect(base.get(`ops_convois/${r.id}`).data.vehicules[0]).toMatchObject({ tonnage: 28.5, bl: "" });
    await C.completerBLConvoi(req("supC", { id: r.id, immat: "1745KE01", bl: "BL-778" }));
    expect(base.get(`ops_convois/${r.id}`).data.vehicules[0]).toMatchObject({ tonnage: 28.5, bl: "BL-778" });
    ecrire("ops_config/config", { dispatcheurs: [{ uid: "disp", nom: "MPAYOULOU", sites: ["Tongon"] }] }, true);
    const c = await C.creerConvoi(req("disp", { contexte: "Tongon", date: jour(0), mission: "Convoi de nuit", destination: "Port", vehicules: [ligne("1791LR01", "KOUASSI JEAN")] }));
    expect(c.id).toMatch(/^CV-/);
    await expect(C.enregistrerJourneeProduction(req("disp", { contexte: "Nassian", date: jour(0), vehicules: [ligne("1791LR01", "KOUASSI JEAN")] }))).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("alertes : tonnage non renseigné à 3 jours, BL manquant tous les 7 jours, à Mme TANO et Mme KONE ; arrivée en retard", async () => {
    const { tournerAlertesOps } = await import("./operations.js");
    for (const [uid, nom] of [["tano", "TANO AXELLE MARIE-ANDREE"], ["kone", "KONE TILOKENI"]]) { ecrire(`utilisateurs/${uid}`, { nom }); ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` }); }
    ecrire("ops_convois/JR-A", { id: "JR-A", mode: "journee", contexte: "Nassian", date: jour(4), statut: "arrive", vehicules: [{ immat: "1745KE01", cleVehicule: "V_1745KE01", facturation: "tonnage", tonnage: null, bl: "" }] });
    ecrire("ops_convois/JR-B", { id: "JR-B", mode: "journee", contexte: "Nassian", date: jour(8), statut: "arrive", vehicules: [{ immat: "1791LR01", cleVehicule: "V_1791LR01", facturation: "jour", duree: 1, bl: "" }] });
    await tournerAlertesOps();
    const cles = dansCollection("ops_alertes").map((k) => k.split("/")[1]);
    expect(cles).toEqual(expect.arrayContaining(["TON-001_JR-A_V_1745KE01", "BL-001_JR-B_V_1791LR01_1"]));
    expect(cles.some((k) => k.startsWith("TON-001_JR-B") || k.startsWith("BL-001_JR-A"))).toBe(false);
    expect(envoyes.some((e) => e.tokens.includes("jeton-tano") && e.tokens.includes("jeton-kone"))).toBe(true);
    const n = dansCollection("ops_alertes").length;
    await tournerAlertesOps();
    expect(dansCollection("ops_alertes").length).toBe(n); // une seule fois par seuil
    // Retard d'arrivée : prévue la veille, confirmée aujourd'hui
    const { id } = await C.creerPreenregistrement(req("ibra", { cle: P("KOUASSI JEAN"), destination: "Tongon", departPrevu: IL_Y_A(50), arriveePrevue: jour(1) }));
    await C.confirmerArrivee(req("supT", { id, at: IL_Y_A(0.01) }, "DG"));
    expect(dansCollection("ops_alertes").some((k) => k.includes("RET-001"))).toBe(true);
    expect(base.get(`ops_preenregistrements/${id}`).data.retardJours).toBe(1);
  });
});
