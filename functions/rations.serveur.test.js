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
  where: (c, op, v) => requete(nom, [...filtres, (d) => (op === ">=" ? d[c] >= v : op === "==" ? d[c] === v : op === "in" ? v.includes(d[c]) : d[c] <= v)]),
  get: async () => ({ docs: docsDe(nom, (d) => filtres.every((x) => x(d))) }),
});
const db = {
  doc: docRef,
  collection: (nom) => ({ doc: () => docRef(`${nom}/L${++n}`), ...requete(nom, []) }),
  runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d), update: (r, d) => r.update(d) }),
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db, FieldValue: { arrayUnion: (...x) => ({ __union: x }), serverTimestamp: () => 1, increment: (n) => ({ __plus: n }) } }));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {}, verifierCodePersonnel: async (_u, c) => { if (c !== "1234") throw new Error("Code incorrect"); } }));
const { COMMANDES_RATIONS: C } = await import("./rations.js");

const req = (uid, c, data, nom = uid.toUpperCase()) => ({ auth: { uid, nom, token: { actif: true, c } }, data });
const jour = (cle, plus = {}) => ({ date: "2026-11-03", cle, nom: cle.toUpperCase(), site: "Tongon", etat: "validee", situation: "repos", fonction: "CHAUFFEUR", ...plus });
const periode = { site: "Tongon", du: "2026-11-03", au: "2026-11-03", mode: "Mobile money (Wave)", wave: "0707000000" };

beforeEach(() => {
  base.clear();
  base.set("pointage_config/config", { superviseurs: [{ uid: "sup", nom: "SUP" }, { uid: "sup2", nom: "SUP2" }] });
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
    expect(base.get(`demandes/${r.id}`)).toMatchObject({ type: "ration", benef: "SUP", total: 7575, statut: "attente", etat: "attente" });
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

describe("remise sur site", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const envoye = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    const demande = r.id;
    base.set(`demandes/${demande}`, { ...base.get(`demandes/${demande}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    return { lot: demande.replace("rat-", ""), demande };
  };
  it("réception, signature, retour confirmé par la caisse, clôture : la journée non remise revient au calcul", async () => {
    const { lot } = await envoye();
    await expect(C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }))).rejects.toThrow(/reste/);
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await expect(C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: "" }))).rejects.toThrow(/signature/);
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }));
    expect(base.get(`rations_emargements/${lot}_a`)).toMatchObject({ nom: "A", montant: 5000, signature: SIG });
    await C.declarerRetourRations(req("sup", "SUP", { id: lot, montant: 2500, motif: "B absent" }));
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.bilan).toMatchObject({ recu: 7500, distribue: 5000, resteADistribuer: 0 });
    expect(f.personnes.find((p) => p.cle === "a").emargement.signature).toBe(SIG);
    await expect(C.cloturerRemiseRations(req("raf", "RAF", { id: lot }))).rejects.toThrow(/caisse/);
    await expect(C.confirmerRetourRations(req("sup", "SUP", { id: lot, retour: f.remise.retours[0].id, compte: "especes" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.confirmerRetourRations(req("raf", "RAF", { id: lot, retour: f.remise.retours[0].id, compte: "especes" }));
    expect(docsDe("caisse_mouvements")[0].data()).toMatchObject({ type: "retour_ration", compte: "especes", montant: 2500 });
    expect(base.get("caisse_solde/especes").montant).toEqual({ __plus: 2500 });
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(0);
    await expect(C.cloturerRemiseRations(req("sup", "SUP", { id: lot }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.cloturerRemiseRations(req("raf", "RAF", { id: lot }));
    expect((await C.apercuRations(req("sup", "SUP", periode))).droits.map((l) => l.nom)).toEqual(["B"]);
  });
  it("caisse habilitée : code exigé ; compte Caisse non habilité : refusé", async () => {
    const { lot } = await envoye();
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.declarerRetourRations(req("sup", "SUP", { id: lot, montant: 7500, motif: "Personne présente" }));
    const retour = base.get(`rations_lots/${lot}`).remise.retours[0].id;
    await expect(C.confirmerRetourRations(req("c", "CAISSE", { id: lot, retour, compte: "especes" }))).rejects.toMatchObject({ code: "permission-denied" });
    base.set("utilisateurs/c", { payeur: true });
    await expect(C.confirmerRetourRations(req("c", "CAISSE", { id: lot, retour, compte: "especes", code: "0000" }))).rejects.toThrow(/Code/);
    await C.confirmerRetourRations(req("c", "CAISSE", { id: lot, retour, compte: "especes", code: "1234" }));
    expect(base.get(`rations_lots/${lot}`).remise.retours[0].confirme.compte).toBe("especes");
  });
  it("liste du site : un lot rejeté n'y figure pas", async () => {
    const { demande } = await envoye();
    expect((await C.listeRemises(req("sup", "SUP", { site: "Tongon" }))).lots).toHaveLength(1);
    base.set(`demandes/${demande}`, { ...base.get(`demandes/${demande}`), statut: "refuse" });
    expect((await C.listeRemises(req("sup", "SUP", { site: "Tongon" }))).lots).toHaveLength(0);
  });
});

describe("remise sans réseau", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const heure = Date.now() - 3600000;
  const lotPaye = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    return r.id.replace("rat-", "");
  };
  const file = (d) => ({ ...d, depuisFile: true, heureAppareil: heure });
  it("heure du téléphone gardée, entrée arrivée deux fois comptée une fois", async () => {
    const lot = await lotPaye();
    const rec = file({ id: lot, montant: 7500, horsLigneId: "h1" });
    await C.recevoirFondsRations(req("sup", "SUP", rec));
    await C.recevoirFondsRations(req("sup", "SUP", rec));
    const sig = file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h2" });
    await C.emargerRation(req("sup", "SUP", sig));
    await C.emargerRation(req("sup", "SUP", sig));
    const f = await C.ficheRemise(req("sup", "SUP", { id: lot }));
    expect(f.bilan).toMatchObject({ recu: 7500, distribue: 5000 });
    expect(f.remise.emarges[0]).toMatchObject({ at: heure, horsLigneId: "h2" });
    expect(f.remise.tentatives).toHaveLength(0);
  });
  it("deux téléphones signent la même personne : la seconde signature n'est pas perdue et n'est pas comptée", async () => {
    const lot = await lotPaye();
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.emargerRation(req("sup", "SUP", file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h1" })));
    const r = await C.emargerRation(req("sup2", "SUP", file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h2" })));
    expect(r.nonRetenue).toMatch(/déjà émargé/);
    const f = await C.ficheRemise(req("sup", "SUP", { id: lot }));
    expect(f.bilan.distribue).toBe(5000);
    expect(f.remise.tentatives[0]).toMatchObject({ sorte: "emargement", nom: "A", signature: SIG });
    expect(f.personnes.find((p) => p.cle === "a").emargement.par.uid).toBe("sup");
  });
  it("un envoi sans droit reste dans la file : le serveur refuse au lieu de classer", async () => {
    const lot = await lotPaye();
    await expect(C.emargerRation(req("x", "SUP", file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h" })))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("photo de la feuille signée : responsable, photo du pointage exigée, origine galerie gardée ; pas sans droit", async () => {
    const lot = await lotPaye();
    const photo = { path: "photos/pointage/f1.jpg", url: "https://firebasestorage.googleapis.com/f1" };
    await expect(C.joindreFeuilleEmargement(req("sup", "SUP", { id: lot, photo: { path: "ailleurs/x.jpg", url: photo.url } }))).rejects.toThrow(/obligatoire/);
    await expect(C.joindreFeuilleEmargement(req("x", "SUP", { id: lot, photo }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.joindreFeuilleEmargement(req("sup", "SUP", { id: lot, photo, galerie: true }));
    const f = await C.ficheRemise(req("sup", "SUP", { id: lot }));
    expect(f.remise.feuilles).toHaveLength(1);
    expect(f.remise.feuilles[0]).toMatchObject({ path: photo.path, galerie: true, par: { uid: "sup" } });
    expect(f.peut.feuille).toBe(true);
  });
});

describe("barème à l'écran", () => {
  const demain = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const v = { depuis: demain, plein: 6000, reduit: 3000, motif: "Nouvelle décision" };
  it("seule la Direction le change, le support non ; le calcul s'en sert", async () => {
    await expect(C.modifierBaremeRations(req("raf", "RAF", v))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.modifierBaremeRations({ auth: { uid: "t", nom: "T", token: { actif: true, c: "DG", t: true } }, data: v })).rejects.toMatchObject({ code: "permission-denied" });
    await C.modifierBaremeRations(req("dg", "DG", v));
    const r = await C.lireBaremesRations(req("raf", "RAF", {}));
    expect(r.baremes.map((b) => b.plein)).toEqual([5000, 6000]);
    expect(r.peutModifier).toBe(false);
    base.set("pointage_jours/9", jour("z", { date: demain, situation: "repos" }));
    expect((await C.apercuRations(req("sup", "SUP", { site: "Tongon", du: demain, au: demain }))).total).toBe(3000);
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(7500);
    await C.modifierBaremeRations(req("dg", "DG", { annuler: demain }));
    expect((await C.lireBaremesRations(req("dg", "DG", {}))).baremes).toHaveLength(1);
  });
});

describe("correction après paiement", () => {
  const lotPaye = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    return { lot: r.id.replace("rat-", ""), demande: r.id };
  };
  const correction = (lot, cle, valeur) => ({ id: lot, date: "2026-11-03", cle, valeur, motif: "Erreur de situation" });
  const dejaSignee = async (lot, cle) => {
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.emargerRation(req("sup", "SUP", { id: lot, cle, signature: `data:image/png;base64,${"A".repeat(200)}` }));
  };
  it("REC26 : trop payé : ajustement lié, lot et paiement inchangés, remboursement au solde", async () => {
    const { lot, demande } = await lotPaye();
    await dejaSignee(lot, "a");
    const avantLot = JSON.stringify(base.get(`rations_lots/${lot}`));
    const avantDem = JSON.stringify(base.get(`demandes/${demande}`));
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "a", "reduit")));
    await expect(C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "a", "zero")))).rejects.toThrow(/déjà ouverte/);
    await expect(C.traiterCorrectionRation(req("o", "OPS", { id, sorte: "decider", decision: "valider" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    expect(base.get(`rations_ajustements/${id}`)).toMatchObject({ etat: "a_rembourser", avant: 5000, apres: 2500, ecart: -2500 });
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "rembourser", compte: "especes" }));
    expect(docsDe("caisse_mouvements")[0].data()).toMatchObject({ type: "retour_ration", montant: 2500, compte: "especes" });
    expect(JSON.stringify(base.get(`rations_lots/${lot}`))).toBe(avantLot);
    expect(JSON.stringify(base.get(`demandes/${demande}`))).toBe(avantDem);
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.ajustements[0].etat).toBe("rembourse");
    await expect(C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "rembourser", compte: "especes" }))).rejects.toThrow(/Rien à rembourser/);
  });
  it("complément : mini-lot et demande de Caisse liés ; rejeté en Caisse, il ne compte pas", async () => {
    const { lot } = await lotPaye();
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "b", "plein")));
    await expect(C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }))).rejects.toThrow(/mode/);
    const r = await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider", mode: "Espèces" }));
    const a = base.get(`rations_ajustements/${id}`);
    expect(a.etat).toBe("complement");
    expect(base.get(`rations_lots/${a.complement.lot}`)).toMatchObject({ complementDe: base.get(`rations_lots/${lot}`).num, total: 2500 });
    expect(base.get(`demandes/${a.complement.demande}`)).toMatchObject({ type: "ration", total: 2500, statut: "attente", benef: "SUP", num: r.num });
    base.set(`demandes/${a.complement.demande}`, { ...base.get(`demandes/${a.complement.demande}`), statut: "refuse" });
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.ajustements[0].rejete).toBe(true);
    await expect(C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "b", "plein")))).resolves.toBeTruthy();
  });
  it("jamais sa propre correction, pas avant le paiement, abandon par la Direction seule", async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    const lot = r.id.replace("rat-", "");
    await expect(C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "a", "reduit")))).rejects.toThrow(/pas encore payé/);
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    await dejaSignee(lot, "a");
    const { id } = await C.proposerCorrectionRation(req("dg", "DG", correction(lot, "a", "reduit")));
    await expect(C.traiterCorrectionRation(req("dg", "DG", { id, sorte: "decider", decision: "valider" }))).rejects.toThrow(/propre correction/);
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    await expect(C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "abandonner", motif: "Personne partie" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.traiterCorrectionRation(req("dg", "DG", { id, sorte: "abandonner", motif: "Personne partie" }));
    expect(base.get(`rations_ajustements/${id}`).etat).toBe("abandonne");
  });
});

describe("remise et correction", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const pret = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    const lot = r.id.replace("rat-", "");
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    return lot;
  };
  const cor = (lot) => ({ id: lot, date: "2026-11-03", cle: "a", valeur: "reduit", motif: "Était en repos" });
  it("signature refusée pendant la correction ; baisse validée avant signature : déduite, pas de remboursement", async () => {
    const lot = await pret();
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", cor(lot)));
    await expect(C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }))).rejects.toThrow(/bloquée/);
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "b", signature: SIG }));
    await expect(C.cloturerRemiseRations(req("raf", "RAF", { id: lot }))).rejects.toThrow(/décision de la Finance/);
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    expect(base.get(`rations_ajustements/${id}`).etat).toBe("deduite");
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }));
    expect(base.get(`rations_emargements/${lot}_a`).montant).toBe(2500);
  });
  it("déjà signée : la baisse reste un remboursement", async () => {
    const lot = await pret();
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }));
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", cor(lot)));
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    expect(base.get(`rations_ajustements/${id}`).etat).toBe("a_rembourser");
  });
  it("signature arrivée de la file pendant une correction : gardée, pas comptée", async () => {
    const lot = await pret();
    await C.proposerCorrectionRation(req("sup", "SUP", cor(lot)));
    const r = await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG, horsLigneId: "h", heureAppareil: Date.now() - 1000, depuisFile: true }));
    expect(r.nonRetenue).toMatch(/bloquée/);
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.bilan.distribue).toBe(0);
    expect(f.remise.tentatives[0]).toMatchObject({ sorte: "emargement", signature: SIG });
  });
});

describe("journée corrigée revenue au calcul", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const nonServieCorrigee = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    const lot = r.id.replace("rat-", "");
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "b", signature: SIG }));
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", { id: lot, date: "2026-11-03", cle: "a", valeur: "reduit", motif: "Était en repos" }));
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    await C.declarerRetourRations(req("sup", "SUP", { id: lot, montant: 5000, motif: "A absent" }));
    const retour = base.get(`rations_lots/${lot}`).remise.retours[0].id;
    await C.confirmerRetourRations(req("raf", "RAF", { id: lot, retour, compte: "especes" }));
    await C.cloturerRemiseRations(req("raf", "RAF", { id: lot }));
  };
  it("elle revient au montant corrigé, pas à celui du pointage", async () => {
    await nonServieCorrigee();
    const a = await C.apercuRations(req("sup", "SUP", periode));
    expect(a.droits.map((l) => [l.nom, l.montant])).toEqual([["A", 2500]]);
    expect(a.total).toBe(2500);
    expect(a.droits[0].raison).toMatch(/corrigé/);
  });
  it("le nouveau lot garde ce montant ; rejeté, la journée le garde encore", async () => {
    await nonServieCorrigee();
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    expect(r.total).toBe(2500);
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "refuse" });
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(2500);
  });
});
