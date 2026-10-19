// Maintenance V5, lot M2 : demandes de pièces, quatre visas, demande miroir Caisse, réception et montage (base simulée).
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

vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
const M = await import("./maintenance-pieces.js");
const C = M.COMMANDES_PIECES;
const req = (uid, data, c = null, m = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c, m } }, data });
const pdr = (id) => base.get(`mnt_demandes/${id}`).data;
const miroir = (id) => base.get(`demandes/pdr-${id}`)?.data;
const photo = { id: "a", path: "photos/caisse/a.jpg", url: "https://firebasestorage.googleapis.com/a.jpg" };
const declencherMiroir = async (id, avant, apres) => M.onDemandeMiroirEcrite({ params: { id: `pdr-${id}` }, data: { before: { data: () => avant }, after: { data: () => apres } } });

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("ops_config/config", { responsables: [], superviseurs: [{ uid: "sup", nom: "SUP TONGON", sites: ["Tongon"] }], maintenance: [{ uid: "boris", nom: "BORIS" }] });
  for (const [uid, c] of [["boris", "TECH"], ["tano", "RAF"], ["dg", "DG"], ["caisse", "CAISSE"]]) ecrire(`utilisateurs/${uid}`, { nom: uid.toUpperCase(), roleCaisse: c });
  for (const uid of ["sup", "boris", "tano", "dg", "caisse", "dem"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });  // Lot P3 : ticket de panne lié aux demandes (exigé avant l'accord final pour une panne)
  ecrire("entries/t1", { type: "panne", site: "Tongon", camion: "1791LR01", ticket_numero: "PAN-2026-10-0001", ts: "2026-10-17T08:00:00Z", description: "Freins" });
});

const brouillon = async () => (await C.enregistrerDemandePieces(req("dem", {
  site: "Tongon", immat: "1791LR01", origine: "panne", nature: "remplacement", motif: "Freinage défaillant", urgence: "critique", ticketId: "t1",
  superviseur: { uid: "sup", nom: "SUP TONGON" },
  lignes: [{ famille: "freinage", designation: "Plaquettes de frein", ref: "WVA29087", qte: 2, pu: 45000, fournisseur: "CFAO", photos: [photo] }],
}))).id;

describe("Maintenance M2 — demande de pièces (serveur)", () => {
  it("ACH-01 / 08 / 10–13 / 16 : brouillon, soumission → une seule demande Caisse, 4 visas dans l'ordre, accord final → payable", async () => {
    const id = await brouillon();
    expect(id).toMatch(/^PDR-\d{4}-000001$/);
    expect(miroir(id)).toBeUndefined();
    await C.soumettreDemandePieces(req("dem", { id }));
    expect(miroir(id)).toMatchObject({ num: id, statut: "attente", service: "Maintenance", origine: { pdr: id }, etat: "attente" });
    expect(envoyes.at(-1).tokens).toEqual(["jeton-sup"]);
    await expect(C.soumettreDemandePieces(req("dem", { id }))).rejects.toThrow(/déjà soumise/);
    await expect(C.deciderDemandePieces(req("boris", { id, decision: "valider" }, "TECH"))).rejects.toThrow(/pas à vous/);
    await C.deciderDemandePieces(req("sup", { id, decision: "valider" }, "SUP"));
    expect(envoyes.at(-1).tokens).toEqual(["jeton-boris"]);
    // Lot P1 : la ligne pointe sur une fiche provisoire, à valider avant le visa technique
    const fiche = pdr(id).lignes[0];
    expect(fiche).toMatchObject({ articleCode: "LS-PIE-FRE-000001", articleStatut: "a_valider" });
    await expect(C.deciderDemandePieces(req("boris", { id, decision: "valider" }, "TECH"))).rejects.toThrow(/Fiche article à valider.*LS-PIE-FRE-000001/);
    const A = (await import("./maintenance-articles.js")).COMMANDES_ARTICLES;
    await A.changerStatutArticle(req("boris", { id: fiche.articleId, action: "valider" }, "TECH"));
    // Lot P2 : compatibilité avec le matériel à confirmer avant le visa technique
    await expect(C.deciderDemandePieces(req("boris", { id, decision: "valider" }, "TECH"))).rejects.toThrow(/Compatibilité à confirmer/);
    await A.enregistrerCompatibilite(req("boris", { articleId: fiche.articleId, entree: { portee: "materiel", immat: "1791LR01", statut: "validee_ls", source: "Essai sur le camion" } }, "TECH"));
    await C.deciderDemandePieces(req("boris", { id, decision: "valider" }, "TECH"));
    await expect(C.deciderDemandePieces(req("tano", { id, decision: "valider" }, "RAF"))).rejects.toThrow(/Devis/);
    await C.joindreDevisPieces(req("dem", { id, devis: [{ id: "d", path: "photos/caisse/devis.pdf", url: "https://firebasestorage.googleapis.com/d.pdf", nom: "Devis CFAO", pdf: true }] }));
    expect(miroir(id)).toMatchObject({ sansProforma: false, proformas: [expect.objectContaining({ nom: "Devis CFAO" })] });
    await C.deciderDemandePieces(req("tano", { id, decision: "valider" }, "RAF"));
    expect(miroir(id).statut).toBe("attente");
    await C.deciderDemandePieces(req("dg", { id, decision: "valider", note: "Accord" }, "DG"));
    expect([pdr(id).statut, miroir(id).statut, miroir(id).etat]).toEqual(["approuvee", "valide", "a_payer"]);
    expect(envoyes.some((e) => e.tokens.includes("jeton-caisse"))).toBe(true);
    expect(dansCollection("demandes")).toHaveLength(1);
  });

  it("ACH-14 / 15 : renvoi pour correction (motif), nouvelle version qui repart du niveau 1, même demande Caisse", async () => {
    const id = await brouillon();
    await C.soumettreDemandePieces(req("dem", { id }));
    await C.deciderDemandePieces(req("sup", { id, decision: "valider" }, "SUP"));
    await C.deciderDemandePieces(req("boris", { id, decision: "renvoyer", note: "Référence incompatible" }, "TECH"));
    const num = miroir(id).num;
    expect([pdr(id).statut, miroir(id).etape]).toEqual(["renvoyee", 0]);
    await C.enregistrerDemandePieces(req("dem", { id, ...pdr(id), lignes: [{ ...pdr(id).lignes[0], ref: "WVA29088", photos: [photo] }] }));
    await C.soumettreDemandePieces(req("dem", { id }));
    expect([pdr(id).version, pdr(id).etape, miroir(id).num, dansCollection("demandes").length]).toEqual([2, 1, num, 1]);
    await expect(C.deciderDemandePieces(req("boris", { id, decision: "valider" }, "TECH"))).rejects.toThrow(/pas à vous/);
  });

  it("ACH-07 : même camion et même référence déjà en commande → soumission refusée sans justification", async () => {
    const a = await brouillon(); await C.soumettreDemandePieces(req("dem", { id: a }));
    const b = await brouillon();
    await expect(C.soumettreDemandePieces(req("dem", { id: b }))).rejects.toThrow(/déjà demandée/);
    await C.enregistrerDemandePieces(req("dem", { id: b, ...pdr(b), justificationDoublon: "Deuxième essieu du même camion" }));
    await C.soumettreDemandePieces(req("dem", { id: b }));
    expect(pdr(b).doublons).toHaveLength(1);
  });

  it("REC / clôture : paiement Caisse → commandée ; réception partielle puis complète (stock, pas par le demandeur) ; montage → clôturée", async () => {
    const id = await brouillon();
    await C.soumettreDemandePieces(req("dem", { id }));
    ecrire(`mnt_demandes/${id}`, { statut: "approuvee", etape: 4 }, true);
    const avant = miroir(id);
    const apres = { ...avant, statut: "valide", paiement: { at: 123, mode: "Wave", ref: "W1" } };
    await declencherMiroir(id, avant, apres);
    expect(pdr(id)).toMatchObject({ statut: "commandee", paiement: { mode: "Wave" } });
    await expect(C.receptionnerPieces(req("dem", { id, bl: "BL1", lignes: [{ index: 0, conforme: 1 }] }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.receptionnerPieces(req("sup", { id, bl: "BL1", lignes: [{ index: 0, conforme: 1 }] }, "SUP"));
    expect(pdr(id).statut).toBe("recue_partielle");
    await C.receptionnerPieces(req("sup", { id, bl: "BL2", lignes: [{ index: 0, conforme: 1 }] }, "SUP"));
    const stock = dansCollection("stock").map((k) => base.get(k).data);
    expect(stock).toEqual([expect.objectContaining({ part: "Plaquettes de frein", site: "Tongon", quantity: 2 })]);
    await expect(C.monterPiece(req("sup", { id, index: 0, qte: 3, technicien: "KONE" }, "SUP"))).rejects.toThrow(/reçues/);
    await C.monterPiece(req("sup", { id, index: 0, qte: 2, technicien: "KONE", ot: "OT-2026-0012" }, "SUP"));
    expect(pdr(id).statut).toBe("cloturee");
    expect(dansCollection("stock").map((k) => base.get(k).data.quantity)).toEqual([0]);
    const entrees = dansCollection("entries").map((k) => base.get(k).data);
    expect(entrees.map((e) => [e.type, e.montant])).toEqual(expect.arrayContaining([["piece_recue", null], ["piece_changee", null]]));
  });
});

describe("Avenant V94 — achats en un seul couloir (serveur)", () => {
  const payee = (id, joursAvant, ref = "WVA29087") => ecrire(`mnt_demandes/${id}`, { id, statut: "commandee", site: "Tongon", immat: "1745KE01", caisseNum: id,
    paiement: { at: Date.now() - joursAvant * 86400000 }, lignes: [{ designation: "Plaquettes de frein", ref, qte: 2, pu: 44000, fournisseur: "CFAO" }] });

  it("T03 / T04 : référence obligatoire ; même identifiant dans la Caisse ; pièce en stock → sortie interne ou motif", async () => {
    const id = (await C.enregistrerDemandePieces(req("dem", { site: "Tongon", immat: "1791LR01", origine: "panne", nature: "remplacement", motif: "Freinage", superviseur: { uid: "sup", nom: "SUP" },
      lignes: [{ famille: "freinage", designation: "Plaquettes de frein", ref: "", qte: 2, pu: 45000, fournisseur: "CFAO", photos: [photo] }] }))).id;
    await expect(C.soumettreDemandePieces(req("dem", { id }))).rejects.toThrow(/référence/);
    ecrire(`mnt_demandes/${id}`, { lignes: [{ ...pdr(id).lignes[0], ref: "WVA29087" }] }, true);
    ecrire("stock/s1", { part: "Plaquettes de frein", site: "Sissingué", quantity: 4 });
    await expect(C.soumettreDemandePieces(req("dem", { id }))).rejects.toThrow(/disponible en stock \(Sissingué 4\)/);
    ecrire(`mnt_demandes/${id}`, { lignes: [{ ...pdr(id).lignes[0], motifMalgreStock: "Sissingué trop loin, camion immobilisé" }] }, true);
    await C.soumettreDemandePieces(req("dem", { id }));
    expect([miroir(id).num, pdr(id).caisseNum, pdr(id).lignes[0].stockVu]).toEqual([id, id, [{ site: "Sissingué", quantite: 4 }]]);
  });

  it("T05 : pièce achetée il y a 60 jours → alerte avec détails, motif du réachat obligatoire, repris dans la Caisse", async () => {
    payee("PDR-2026-000090", 60);
    const id = await brouillon();
    await expect(C.soumettreDemandePieces(req("dem", { id }))).rejects.toThrow(/Réachat de moins de 3 mois : Plaquettes de frein \(WVA29087\) : 2e achat — dernier le .* 1745KE01, 2 × 44000 F, CFAO/);
    ecrire(`mnt_demandes/${id}`, { motifReachat: "Usure anormale : disques à contrôler" }, true);
    await C.soumettreDemandePieces(req("dem", { id }));
    expect(pdr(id)).toMatchObject({ troisiemeAchat: false, reachats: [expect.objectContaining({ rang: 2, precedents: 1 })] });
    expect(miroir(id).repetition).toMatchObject({ motif: "Usure anormale : disques à contrôler", achats: [{ piece: "Plaquettes de frein", achats: [{ num: "PDR-2026-000090" }] }] });
  });

  it("T06 : 3e achat payé d'une même référence → Direction générale prévenue une seule fois (pas doublé par la réception ni un 2e paiement)", async () => {
    payee("PDR-2026-000080", 200); payee("PDR-2026-000081", 150);
    const id = await brouillon();
    await C.soumettreDemandePieces(req("dem", { id }));
    expect(pdr(id).troisiemeAchat).toBe(true);
    const m = miroir(id);
    envoyes.length = 0;
    await declencherMiroir(id, m, { ...m, paiement: { at: Date.now(), mode: "Virement" } });
    const dg = envoyes.filter((e) => e.data.titre.includes("3e achat"));
    expect([dg.length, dg[0]?.tokens]).toEqual([1, ["jeton-dg"]]);
    await declencherMiroir(id, m, { ...m, paiement: { at: Date.now(), mode: "Virement" } });
    expect(envoyes.filter((e) => e.data.titre.includes("3e achat"))).toHaveLength(1);
    expect(dansCollection("mnt_alertes_reachat")).toEqual(["mnt_alertes_reachat/WVA29087_3"]);
  });
});


describe("Lot P3 — ticket lié et urgence incomplète (serveur)", () => {
  const entete = { site: "Tongon", immat: "1791LR01", nature: "remplacement", motif: "Besoin", superviseur: { uid: "sup", nom: "SUP TONGON" } };
  const ligne = (o = {}) => ({ famille: "freinage", designation: "Plaquettes de frein", ref: "WVA29087", qte: 2, pu: 45000, fournisseur: "CFAO", photos: [photo], ...o });
  const A = async () => (await import("./maintenance-articles.js")).COMMANDES_ARTICLES;
  /** Fiches validées et compatibles (lots P1 / P2) pour atteindre l'accord final */
  async function jusquALaDirection(id) {
    await C.soumettreDemandePieces(req("dem", { id }));
    await C.deciderDemandePieces(req("sup", { id, decision: "valider" }, "SUP"));
    const X = await A();
    for (const l of pdr(id).lignes) {
      if (base.get(`mnt_articles/${l.articleId}`).data.statut !== "active") {
        await X.modifierArticle(req("boris", { id: l.articleId, v: { ...base.get(`mnt_articles/${l.articleId}`).data, references: [{ valeur: l.ref || "X-REF" }] } }, "TECH"));
        await X.changerStatutArticle(req("boris", { id: l.articleId, action: "valider" }, "TECH"));
      }
      await X.enregistrerCompatibilite(req("boris", { articleId: l.articleId, entree: { portee: "materiel", immat: "1791LR01", statut: "validee_ls", source: "Essai" } }, "TECH"));
    }
    await C.deciderDemandePieces(req("boris", { id, decision: "valider" }, "TECH"));
    await C.joindreDevisPieces(req("dem", { id, devis: [{ id: "d", path: "photos/caisse/devis.pdf", url: "https://firebasestorage.googleapis.com/d.pdf", nom: "Devis", pdf: true }] }));
    await C.deciderDemandePieces(req("tano", { id, decision: "valider" }, "RAF"));
  }

  it("ticket choisi : instantané relu sur le ticket, origine déduite ; demande Caisse avec le n° du ticket", async () => {
    const { id } = await C.enregistrerDemandePieces(req("dem", { ...entete, ticketId: "t1", lignes: [ligne()] }));
    expect(pdr(id)).toMatchObject({ origine: "panne", lien: "t1", ticket: { id: "t1", numero: "PAN-2026-10-0001", site: "Tongon", immat: "1791LR01" } });
    await expect(C.enregistrerDemandePieces(req("dem", { ...entete, ticketId: "inconnu", lignes: [ligne()] }))).rejects.toThrow(/introuvable/);
    await C.soumettreDemandePieces(req("dem", { id }));
    expect(miroir(id).origine).toMatchObject({ ticket: "PAN-2026-10-0001" });
  });

  it("sans ticket : motif structuré exigé (préventif, stock…) ; panne sans ticket soumise mais refusée à l'accord final", async () => {
    const a = await C.enregistrerDemandePieces(req("dem", { ...entete, origine: "entretien", lignes: [ligne()] }));
    await expect(C.soumettreDemandePieces(req("dem", { id: a.id }))).rejects.toThrow(/motif sans ticket/);
    await C.enregistrerDemandePieces(req("dem", { id: a.id, ...entete, origine: "entretien", motifSansTicket: { code: "preventif" }, lignes: [ligne()] }));
    await C.soumettreDemandePieces(req("dem", { id: a.id }));
    expect(pdr(a.id).statut).toBe("a_valider");
    const b = await C.enregistrerDemandePieces(req("dem", { ...entete, immat: "1791LR01", origine: "panne", lignes: [ligne({ ref: "WVA29088" })] }));
    await jusquALaDirection(b.id);
    await expect(C.deciderDemandePieces(req("dg", { id: b.id, decision: "valider" }, "DG"))).rejects.toThrow(/choisir le ticket avant la validation finale/);
    await C.lierTicketDemande(req("dem", { id: b.id, ticketId: "t1", motif: "Ticket retrouvé" }));
    await expect(C.lierTicketDemande(req("autre", { id: b.id, ticketId: "t1", motif: "x" }))).rejects.toThrow(/demandeur/);
    expect(pdr(b.id).liaisons.at(-1)).toMatchObject({ avant: "Aucun", apres: "Ticket PAN-2026-10-0001", motif: "Ticket retrouvé", par: { uid: "dem" } });
    await C.deciderDemandePieces(req("dg", { id: b.id, decision: "valider" }, "DG"));
    expect(pdr(b.id).statut).toBe("approuvee");
  });

  it("divergence de site ou de matériel avec le ticket : justification exigée", async () => {
    const { id } = await C.enregistrerDemandePieces(req("dem", { ...entete, immat: "1745KE01", ticketId: "t1", lignes: [ligne()] }));
    await expect(C.soumettreDemandePieces(req("dem", { id }))).rejects.toThrow(/Matériel du ticket 1791LR01 ≠ matériel de la demande 1745KE01/);
    await C.enregistrerDemandePieces(req("dem", { id, ...entete, immat: "1745KE01", ticketId: "t1", justificationDivergence: "Pièce prise sur le camion jumeau", lignes: [ligne()] }));
    await C.soumettreDemandePieces(req("dem", { id }));
    expect(pdr(id).statut).toBe("a_valider");
  });

  it("urgence incomplète : soumise sans photo ni référence (justifiée), accord final refusé avant régularisation, visas gardés", async () => {
    const { id } = await C.enregistrerDemandePieces(req("dem", { ...entete, ticketId: "t1", urgence: "critique", lignes: [ligne({ ref: "", photos: [] })] }));
    await expect(C.soumettreDemandePieces(req("dem", { id }))).rejects.toThrow(/référence|photo/);
    await C.enregistrerDemandePieces(req("dem", { id, ...entete, ticketId: "t1", urgence: "critique", incomplet: true, justificationIncomplet: "Camion bloqué sur la piste, plaque illisible", lignes: [ligne({ ref: "", photos: [] })] }));
    await jusquALaDirection(id);
    await expect(C.deciderDemandePieces(req("dg", { id, decision: "valider" }, "DG"))).rejects.toThrow(/régulariser/);
    await C.regulariserLignesPieces(req("dem", { id, lignes: [{ index: 0, ref: "wva29087", photos: [photo] }] }));
    expect(pdr(id)).toMatchObject({ incomplet: false, etape: 4, statut: "a_valider" });
    expect(pdr(id).lignes[0]).toMatchObject({ ref: "WVA29087" });
    await C.deciderDemandePieces(req("dg", { id, decision: "valider" }, "DG"));
    expect(pdr(id).statut).toBe("approuvee");
  });
});
