// Maintenance V5, lot M1 : état du parc, journal, remise en service, preuves photo, avec une base Firestore simulée.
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

vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
const M = await import("./maintenance-parc.js");
const C = M.COMMANDES_MAINTENANCE;
const req = (uid, data, o = {}) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, ...o } }, data });
const docs = (col) => dansCollection(col).map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));
const parc = (cle) => base.get(`mnt_parc/${cle}`)?.data;
/** Déclencheur sur une saisie : avant / après */
async function declencherEntree(id, avant, apres) {
  if (apres) ecrire(`entries/${id}`, apres);
  await M.onEntreeParc({ params: { id }, data: { before: { data: () => avant }, after: { data: () => apres, ref: docRef(`entries/${id}`) } } });
}

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("ops_config/config", { responsables: [{ uid: "kamara", nom: "KAMARA" }], superviseurs: [{ uid: "supT", nom: "SUP TONGON", sites: ["Tongon"] }], maintenance: [{ uid: "boris", nom: "BORIS" }] });
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
  ecrire("utilisateurs/mec", { nom: "MECANICIEN" });
  for (const uid of ["dg", "kamara", "supT", "boris", "mec"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  for (const immat of ["1791LR01", "1745KE01"]) ecrire(`mnt_parc/${immat}`, { cle: immat, immat, site: "Tongon", etat: "operationnel", confirmeLe: Date.now() - 3600000, categorie: "camion" });
});

describe("Maintenance M1 — état du parc (serveur)", () => {
  it("ALR-01 / ETAT-04 : panne déclarée dans la Maintenance → indisponible, créneau miroir dans les Opérations, Opérations + DG prévenus ; PAN-04 : pas de seconde panne", async () => {
    await declencherEntree("p1", undefined, { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours", ts: new Date(Date.now() - 600000).toISOString(), description: "Fuite", maintenancier: "MECANICIEN" });
    expect(parc("1791LR01")).toMatchObject({ etat: "panne", panneActive: "p1", episode: { motifs: [{ etat: "panne" }] } });
    expect(base.get("entries/p1").data.t0).toEqual(expect.any(Number));
    const creneaux = docs("ops_etats_camions");
    expect(creneaux).toEqual([expect.objectContaining({ etat: "panne", source: "maintenance", fin: null, entreeMaintenance: "p1" })]);
    expect(envoyes.at(-1)).toMatchObject({ tokens: expect.arrayContaining(["jeton-supT", "jeton-kamara", "jeton-dg"]), data: { titre: expect.stringMatching(/1791LR01 indisponible/) } });
    const n = envoyes.length;
    await declencherEntree("p2", undefined, { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours", ts: new Date().toISOString() });
    expect([parc("1791LR01").panneActive, envoyes.length]).toEqual(["p1", n]);
  });

  it("ETAT-05 / ETAT-08 / REC-05 : panne → attente de pièce (même épisode), clôture de la panne → reste indisponible ; deux visas → opérationnel, créneau fermé, Opérations prévenus", async () => {
    await declencherEntree("p1", undefined, { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours", ts: new Date(Date.now() - 7200000).toISOString() });
    const debut = parc("1791LR01").episode.debut;
    await C.changerEtatMateriel(req("supT", { immat: "1791LR01", etat: "attente_piece", motif: "Pompe de frein" }));
    expect(parc("1791LR01")).toMatchObject({ etat: "attente_piece", episode: { debut } });
    await expect(C.changerEtatMateriel(req("mec", { immat: "1791LR01", etat: "arret", motif: "x" }))).rejects.toMatchObject({ code: "permission-denied" });
    await declencherEntree("p1", { type: "panne", camion: "1791LR01", statut: "en_cours" }, { type: "panne", camion: "1791LR01", site: "Tongon", statut: "termine" });
    expect(parc("1791LR01")).toMatchObject({ etat: "attente_piece", panneActive: null });
    await expect(C.changerEtatMateriel(req("supT", { immat: "1791LR01", etat: "operationnel" }))).rejects.toThrow(/attestations/);
    await expect(C.attesterRemiseEnService(req("supT", { immat: "1791LR01", role: "responsable", note: "Essai" }))).rejects.toMatchObject({ code: "permission-denied" });
    expect((await C.attesterRemiseEnService(req("supT", { immat: "1791LR01", role: "superviseur", note: "Essai routier OK" }))).termine).toBe(false);
    expect((await C.attesterRemiseEnService(req("boris", { immat: "1791LR01", role: "responsable", note: "Freins contrôlés" }))).termine).toBe(true);
    expect(parc("1791LR01")).toMatchObject({ etat: "operationnel", episode: null });
    expect(docs("ops_etats_camions").every((c) => c.fin)).toBe(true);
    expect(docs("mnt_episodes")).toEqual([expect.objectContaining({ debut, fin: expect.any(Number) })]);
    expect(envoyes.at(-1).data.titre).toMatch(/de nouveau opérationnel/);
  });

  it("JOU : journal signé (ligne confirmée, ligne en panne → ticket immédiat), RAS / mise à jour comptée une fois ; correction = nouvelle version", async () => {
    const j = { site: "Tongon", date: new Date().toISOString().slice(0, 10), equipeConfirmee: true, recapLu: true, signature: "data:image/png;base64,AAA",
      lignes: [{ immat: "1791LR01", ancien: "operationnel", confirme: true }, { immat: "1745KE01", ancien: "operationnel", confirme: false, nouveau: "panne", motif: "Ne démarre pas" }],
      equipe: [{ nom: "MECANICIEN", fonction: "Mécanicien", presence: "present", debut: "07:00", fin: "17:00" }] };
    await expect(C.signerJournal(req("mec", j))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.signerJournal(req("supT", { ...j, lignes: [...j.lignes, { immat: "9999XX01", ancien: "operationnel", confirme: true }] }))).rejects.toThrow(/pas affecté/);
    const r = await C.signerJournal(req("supT", j));
    expect(r.pannes).toHaveLength(1);
    expect(base.get(`entries/${r.pannes[0].id}`).data).toMatchObject({ type: "panne", camion: "1745KE01", origine: "journal", diagnostic_a_completer: true });
    expect(parc("1745KE01")).toMatchObject({ etat: "panne", panneActive: r.pannes[0].id });
    expect(docs("mnt_activite").filter((a) => a.cle.startsWith("journal_"))).toHaveLength(1);
    await expect(C.signerJournal(req("supT", j))).rejects.toThrow(/motif de la correction/);
    const v2 = await C.signerJournal(req("supT", { ...j, lignes: [{ ...j.lignes[0] }, { immat: "1745KE01", ancien: "panne", confirme: true }], motifCorrection: "Oubli d'une observation" }));
    expect(v2.version).toBe(2);
    expect(base.get(`mnt_journaux/${r.id}`).data.versions).toHaveLength(1);
  });

  it("PHO-04 / 05 / 06 / 08 : relance une fois par jour, rouge à 168 h une seule fois (DG + responsable), photo tardive = régularisé", async () => {
    const t0 = Date.parse("2026-10-10T08:00:00Z");
    ecrire("entries/p9", { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours", t0, maintenancier: "MECANICIEN", ts: "2026-10-10T08:00:00Z" });
    await M.tournerPhotosMaintenance(t0 + 3600000);
    await M.tournerPhotosMaintenance(t0 + 2 * 3600000);
    expect(envoyes.filter((e) => e.data.tag === "mnt-photo-p9")).toHaveLength(1);
    expect(envoyes.find((e) => e.data.tag === "mnt-photo-p9").tokens).toEqual(expect.arrayContaining(["jeton-mec", "jeton-supT"]));
    // Avenant V94c : l'alerte « 24 h sans saisie » est remplacée par les sites silencieux à l'heure limite (maintenance-relances.js)
    expect(envoyes.some((e) => /Aucune saisie Maintenance depuis 24 h/.test(e.data.titre))).toBe(false);
    await M.tournerPhotosMaintenance(t0 + 168 * 3600000 - 1000);
    expect(envoyes.some((e) => e.data.tag === "mnt-photo-p9-rouge")).toBe(false);
    await M.tournerPhotosMaintenance(t0 + 168 * 3600000);
    await M.tournerPhotosMaintenance(t0 + 169 * 3600000);
    expect(envoyes.filter((e) => e.data.tag === "mnt-photo-p9-rouge").map((e) => e.tokens)).toEqual([expect.arrayContaining(["jeton-dg", "jeton-boris"])]);
    expect(base.get("entries/p9").data.photoRouge).toBe(true);
    ecrire("entries/p9", { photoURL: "https://photo" }, true);
    await M.tournerPhotosMaintenance(t0 + 200 * 3600000);
    expect(base.get("mnt_photos/p9").data.regulariseLe).toEqual(expect.any(Number));
  });
});

describe("Avenant V94 — ticket de panne unique (serveur)", () => {
  it("T01 : panne déclarée au Pointage → un seul ticket Maintenance avec son OT, responsable Maintenance sollicité ; second signalement rattaché", async () => {
    ecrire("entries/ancien", { type: "panne", ot_numero: `OT-${new Date().getUTCFullYear()}-0041`, camion: "1745KE01", statut: "termine" });
    await expect(C.declarerPanneTerrain(req("chauf", { immat: "1791LR01", description: "Fuite sous le moteur" }))).rejects.toThrow(/chauffeur/);
    const r = await C.declarerPanneTerrain(req("chauf", { immat: "1791lr01", chauffeur: "fofana harouna", description: "Fuite d'huile sous le moteur", gravite: "grave", compteur: "125000" }));
    expect(r.existant).toBe(false);
    const e = base.get(`entries/${r.id}`).data;
    expect(e).toMatchObject({ type: "panne", origine: "pointage", declarant: { uid: "chauf" }, chauffeur_nom: "FOFANA HAROUNA", camion: "1791LR01", site: "Tongon", gravite: "grave", km: 125000 });
    await declencherEntree(r.id, undefined, e);
    const t = base.get(`entries/${r.id}`).data;
    expect(t.ot_numero).toBe(`OT-${new Date().getUTCFullYear()}-0042`);
    expect(t.cycle.map((c) => c.etape)).toEqual(["declaration"]);
    expect(envoyes.some((m) => m.data.titre.includes("Panne à affecter") && m.tokens.includes("jeton-boris"))).toBe(true);
    expect(parc("1791LR01")).toMatchObject({ etat: "panne", panneActive: r.id });
    const r2 = await C.declarerPanneTerrain(req("chauf", { immat: "1791LR01", chauffeur: "FOFANA HAROUNA", description: "Toujours la fuite" }));
    expect([r2.existant, r2.id, docs("entries").filter((x) => x.type === "panne" && x.camion === "1791LR01").length]).toEqual([true, r.id, 1]);
    expect(base.get(`entries/${r.id}`).data.signalements).toHaveLength(1);
  });

  it("T02 : affectation des maintenanciers, attente de pièces, réparation, contrôle et clôture horodatés sur le même ticket", async () => {
    const avant = { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours", ts: new Date(Date.now() - 60000).toISOString(), description: "Embrayage", maintenancier: "MECANICIEN" };
    await declencherEntree("p9", undefined, avant);
    const t0 = base.get("entries/p9").data;
    const affecte = { ...t0, ot_intervenants: ["KONE (Mécanicien)"], affecte_par: "BORIS" };
    await declencherEntree("p9", t0, affecte);
    await C.changerEtatMateriel(req("boris", { immat: "1791LR01", etat: "attente_piece", motif: "Disque commandé" }, { m: "responsable" }));
    const t1 = base.get("entries/p9").data;
    await declencherEntree("p9", t1, { ...t1, statut: "termine", closed_at: new Date().toISOString(), closed_by: "KONE" });
    await C.attesterRemiseEnService(req("supT", { immat: "1791LR01", role: "superviseur", note: "Essai routier OK" }));
    await C.attesterRemiseEnService(req("boris", { immat: "1791LR01", role: "responsable", note: "Contrôle atelier OK" }, { m: "responsable" }));
    expect(base.get("entries/p9").data.cycle.map((c) => c.etape)).toEqual(["declaration", "affectation", "attente_pieces", "reparation", "controle", "cloture"]);
  });
});


describe("Lot P3 — numéros de ticket (serveur)", () => {
  it("PAN / ACC / INC-AAAA-MM-NNNN par type et par mois de l'événement ; doublon sans numéro ; numéro jamais réattribué", async () => {
    await declencherEntree("p1", undefined, { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours", ts: "2026-10-17T08:00:00.000Z", origine: "pointage" });
    expect(base.get("entries/p1").data).toMatchObject({ ticket_numero: "PAN-2026-10-0001", ot_numero: expect.stringMatching(/^OT-2026-/) });
    await declencherEntree("p2", undefined, { type: "panne", camion: "1791LR01", site: "Tongon", statut: "en_cours", ts: "2026-10-17T09:00:00.000Z" });
    expect(base.get("entries/p2").data).toMatchObject({ doublon_de: "p1" });
    expect(base.get("entries/p2").data.ticket_numero).toBeUndefined();
    await declencherEntree("p3", undefined, { type: "panne", camion: "1745KE01", site: "Tongon", statut: "en_cours", ts: "2026-10-18T09:00:00.000Z" });
    expect(base.get("entries/p3").data.ticket_numero).toBe("PAN-2026-10-0002");
    await declencherEntree("a1", undefined, { type: "accident", camion: "1745KE01", site: "Fonondara", ts: "2026-10-17T10:00:00.000Z", description: "Vitre cabine" });
    await declencherEntree("i1", undefined, { type: "incident_pneu", camion: "1791LR01", site: "Tongon", ts: "2026-11-02T10:00:00.000Z" });
    expect([base.get("entries/a1").data.ticket_numero, base.get("entries/i1").data.ticket_numero]).toEqual(["ACC-2026-10-0001", "INC-2026-11-0001"]);
    await declencherEntree("a1", undefined, { ...base.get("entries/a1").data });
    expect(base.get("entries/a1").data.ticket_numero).toBe("ACC-2026-10-0001");
    expect(base.get("compteurs/TK-ACC-2026-10").data.n).toBe(1);
  });
});

describe("Sortie d'un matériel d'un site (demande du 09/11/2026)", () => {
  it("RAF : sortie sans affectation active → « Non affecté », journal de la flotte ; refus si affecté dans les Opérations, sans motif ou sans droit", async () => {
    const R = (await import("./parc-registre.js")).COMMANDES_PARC;
    const sortir = (uid, immat, motif, tok = {}) => R.sortirMaterielDuSite(req(uid, { immat, motif }, tok));
    await expect(sortir("supT", "1791LR01", "pas sur ce site")).rejects.toThrow(/RAF/);
    await expect(sortir("raf", "1791LR01", "ok", { c: "RAF" })).rejects.toThrow(/motif/);
    ecrire("ops_affectations/V_1745KE01", { type: "vehicule", statut: "actif", nom: "1745KE01", contexte: "Tongon" });
    await expect(sortir("raf", "1745-KE-01", "pas sur ce site", { c: "RAF" })).rejects.toThrow(/Opérations > Affectations/);
    const r = await sortir("raf", "1791-LR-01", "rattaché par erreur à une panne", { c: "RAF" });
    expect(r).toMatchObject({ ok: true, site: "Tongon" });
    expect(parc("1791LR01")).toMatchObject({ site: null, etat: "operationnel", sortieSite: { site: "Tongon", par: { uid: "raf" }, motif: "rattaché par erreur à une panne" } });
    expect(base.get("mnt_config/parc").data.journal[0]).toMatchObject({ action: "sortie_site", materiel: "1791LR01" });
    await expect(sortir("boris", "1791LR01", "encore une fois")).rejects.toThrow(/aucun site/);
  });
});
