// Contrats RH : import du tableur et alerte de fin de contrat à J-5 (base simulée).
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
    const x = champ.split(".").reduce((o, c) => o?.[c], base.get(k).data);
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
const R = await import("./rh-dossiers.js");
const C = R.COMMANDES_RH_DOSSIERS;
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("rh_config/config", { habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }] });
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  for (const x of ["oumou", "dg"]) ecrire(`push_tokens/${x}`, { uid: x, token: `jeton-${x}` });
  ecrire("rh_salaries/LS-0001", { matricule: "LS-0001", nom: "SAVANE ALPHA", cleNom: "SAVANE ALPHA", statut: "actif", groupe: "chauffeurs" });
});

describe("Contrats RH", () => {
  it("import : fiche existante mise à jour, fiche manquante créée sur demande, CDI sans fin", async () => {
    const lignes = [
      { "Nom et prénoms": "SAVANE ALPHA", "Date de début": "2024-10-22", "Date de fin": "2026-12-30", "Type de contrat": "Durée déterminée", Contact: "05 04 35 38 42" },
      { "Nom et prénoms": "KANATE LASSANA", "Date de début": "2022-06-01", "Type de contrat": "Durée indéterminée", Catégorie: "Conducteur 12 Roues", Fonction: "CHEF CHAUFFEUR" },
    ];
    const r1 = await C.importerContratsRH(req("dg", { lignes }, "DG"));
    expect(r1).toMatchObject({ misAJour: 1, crees: 0, nonTrouves: ["KANATE LASSANA"] });
    expect(base.get("rh_salaries/LS-0001").data.contrat).toMatchObject({ debut: "2024-10-22", fin: "2026-12-30", type: "cdd" });
    const r2 = await C.importerContratsRH(req("dg", { lignes, creerManquants: true }, "DG"));
    expect(r2).toMatchObject({ misAJour: 1, crees: 1 });
    const cree = dansCollection("rh_salaries").map((k) => base.get(k).data).find((s) => s.nom === "KANATE LASSANA");
    expect(cree).toMatchObject({ groupe: "chauffeurs", contrat: { type: "cdi", fin: "" } });
    await expect(C.importerContratsRH(req("chauffeur", { lignes }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("alerte à 5 jours de la fin : Direction et RH prévenus une seule fois", async () => {
    ecrire("rh_salaries/LS-0001", { matricule: "LS-0001", nom: "SAVANE ALPHA", cleNom: "SAVANE ALPHA", statut: "actif", contrat: { type: "cdd", debut: "2024-10-22", fin: "2026-10-30" } }, true);
    expect(await R.tournerAlertesRH("2026-10-24")).toBe(0); // J-6 : rien
    expect(await R.tournerAlertesRH("2026-10-25")).toBe(1); // J-5
    expect(base.get("rh_alertes/CONTRAT_LS-0001_2026-10-30").data).toMatchObject({ regle: "FIN_CONTRAT", palier: 5 });
    expect(envoyes.at(-1).tokens).toEqual(expect.arrayContaining(["jeton-dg", "jeton-oumou"]));
    expect(envoyes.at(-1).data.corps).toMatch(/SAVANE ALPHA/);
    expect(await R.tournerAlertesRH("2026-10-26")).toBe(0); // déjà prévenu
  });
});

describe("Import avec rapprochement et chauffeurs communautaires", () => {
  it("ligne rattachée à une fiche choisie (autre orthographe) ; nouvelle personne créée sur demande", async () => {
    ecrire("rh_salaries/LS-0002", { matricule: "LS-0002", nom: "HIEN AMED", cleNom: "HIEN AMED", statut: "actif" });
    const r = await C.importerContratsRH(req("dg", { lignes: [
      { "Nom et prénoms": "HIEN HAMED", "Date de fin": "2026-12-31", "Type de contrat": "Durée déterminée", matricule: "LS-0002" },
      { "Nom et prénoms": "NOUVEAU CHAUFFEUR", "Date de fin": "2027-01-31", "Type de contrat": "Durée déterminée", creer: true },
      { "Nom et prénoms": "INCONNU TOTAL", "Date de fin": "2027-01-31", "Type de contrat": "Durée déterminée" },
    ] }, "DG"));
    expect(r).toMatchObject({ misAJour: 1, crees: 1, nonTrouves: ["INCONNU TOTAL"] });
    expect(base.get("rh_salaries/LS-0002").data).toMatchObject({ contrat: { fin: "2026-12-31" }, autresNoms: ["HIEN HAMED"] });
  });
  it("marquer des chauffeurs communautaires (sans contrat)", async () => {
    const r = await C.marquerCommunautairesRH(req("dg", { matricules: ["LS-0001"] }, "DG"));
    expect(r.n).toBe(1);
    expect(base.get("rh_salaries/LS-0001").data.communautaire).toBe(true);
    expect((await C.marquerCommunautairesRH(req("dg", { matricules: ["LS-0001"], valeur: false }, "DG"))).n).toBe(1);
    expect(base.get("rh_salaries/LS-0001").data.communautaire).toBe(null);
  });
});
