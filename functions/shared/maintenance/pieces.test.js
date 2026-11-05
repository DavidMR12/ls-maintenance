import { chauffeurExige } from "../caisse/controles.js";
// Maintenance V5, lot M2 — recette ACH / REC (logique pure)
import { vi, describe, it, expect } from "vitest";
import {
  nettoyerLigne, nettoyerEntete, controlerSoumission, doublonsPieces, decider, peutDecider, recevoir, monter, peutCloturer, demandeMiroir,
  miroirApresDecision, totalDemande, visasValables, estPneu, stockDisponible, reachats, reachatRecent, troisiemeAchat, achatsDeLaPiece,
} from "./pieces.js";
import { achatMaintenanceHorsCouloir } from "../caisse/controles.js";
import { fusionnerConfig } from "../caisse/config.js";
import { peutValider } from "../caisse/permissions.js";
import { etatDe } from "../caisse/etat.js";

// Règles complètes (après la tolérance sur les justificatifs, qui finit le 25/10/2026 à 6 h) : voir tolerance-justificatifs.test.js
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-10-26T08:00:00Z"));

const DEM = { uid: "dem", nom: "MECANICIEN" }; const SUP = { uid: "sup", nom: "SUP TONGON", roleCaisse: "SUP" };
const BORIS = { uid: "boris", nom: "BORIS", roleCaisse: "TECH" }; const TANO = { uid: "tano", nom: "TANO", roleCaisse: "RAF" }; const DG = { uid: "dg", nom: "SOULAMA", roleCaisse: "DG" };
const ligne = (o = {}) => nettoyerLigne({ famille: "freinage", designation: "Plaquettes de frein", ref: "wva-29087", qte: 2, pu: 45000, fournisseur: "CFAO", photos: [{ path: "photos/caisse/a.jpg", url: "https://x/a.jpg" }], ...o });
const base = () => ({ id: "PDR-2026-000001", ...nettoyerEntete({ site: "Tongon", immat: "1791lr01", origine: "panne", chauffeur: "FOFANA HAROUNA", nature: "remplacement", motif: "Freinage défaillant" }),
  ticket: { id: "t1", numero: "PAN-2026-10-0001", site: "Tongon", immat: "1791LR01" },
  demandeur: DEM, superviseur: { uid: "sup", nom: "SUP TONGON" }, lignes: [ligne(), ligne({ designation: "Disque", ref: "D-1", qte: 1, pu: 120000 })], statut: "a_valider", etape: 1, version: 1, visas: [], devis: [] });

describe("M2 — saisie et contrôles", () => {
  it("ACH-03 / 04 / 06 : quantités > 0, totaux, superviseur et immatriculation obligatoires, fournisseur et photo par ligne", () => {
    const d = base();
    expect(totalDemande(d)).toBe(210000);
    expect(controlerSoumission(d)).toEqual([]);
    expect(controlerSoumission({ ...d, immat: "", superviseur: null })).toEqual(expect.arrayContaining([expect.stringMatching(/immatriculation/), expect.stringMatching(/superviseur/)]));
    expect(controlerSoumission({ ...d, lignes: [ligne({ qte: 0, fournisseur: "", photos: [] })] })).toEqual(expect.arrayContaining([expect.stringMatching(/quantité/), expect.stringMatching(/fournisseur/), expect.stringMatching(/photo/)]));
    expect(controlerSoumission({ ...d, superviseur: { uid: "dem" } })).toEqual([expect.stringMatching(/ne peut pas être le demandeur/)]);
  });
  it("ACH-07 : même camion et même référence déjà demandés sur une demande ouverte → doublon signalé", () => {
    const autre = { id: "PDR-2026-000000", immat: "1791-LR-01", statut: "commandee", lignes: [ligne()] };
    expect(doublonsPieces(base(), [autre])).toEqual([{ ligne: "Plaquettes de frein", demande: "PDR-2026-000000", statut: "commandee" }]);
    expect(doublonsPieces(base(), [{ ...autre, statut: "cloturee" }])).toEqual([]);
  });
});

describe("M2 — quatre validations séquentielles", () => {
  it("ACH-10 à ACH-13 : superviseur désigné, puis Boris, puis Mme Tano (devis exigé), puis DG ; personne ne saute d'étape ni ne valide sa demande", () => {
    let d = base();
    expect([peutDecider(d, BORIS), peutDecider(d, DG), peutDecider(d, DEM), peutDecider(d, SUP)]).toEqual([false, false, false, true]);
    d = decider(d, { decision: "valider", u: SUP, at: 1 });
    expect([d.etape, peutDecider(d, TANO), peutDecider(d, BORIS)]).toEqual([2, false, true]);
    d = decider(d, { decision: "valider", u: BORIS, at: 2 });
    expect(() => decider(d, { decision: "valider", u: TANO, at: 3 })).toThrow(/Devis/);
    d = decider({ ...d, devis: [{ path: "photos/caisse/devis.pdf", url: "u", pdf: true }] }, { decision: "valider", u: TANO, at: 3 });
    expect(peutDecider(d, { ...DG, support: true })).toBe(false);
    d = decider(d, { decision: "valider", u: DG, at: 4 });
    expect([d.statut, visasValables(d).length]).toEqual(["approuvee", 4]);
  });
  it("ACH-14 : refus et renvoi exigent un motif et conservent les visas", () => {
    const d = decider(base(), { decision: "valider", u: SUP, at: 1 });
    expect(() => decider(d, { decision: "renvoyer", u: BORIS, at: 2 })).toThrow(/motif/);
    const r = decider(d, { decision: "renvoyer", u: BORIS, at: 2, note: "Référence incompatible avec le modèle" });
    expect([r.statut, r.visas.length]).toEqual(["renvoyee", 2]);
    expect(decider(d, { decision: "refuser", u: BORIS, at: 2, note: "Réparation possible" }).statut).toBe("refusee");
  });
  it("ACH-08 / ACH-09 / ACH-13 : demande miroir dans la Caisse ; la Caisse ne valide aucune étape ; payable seulement après l'accord final", () => {
    const config = fusionnerConfig(null);
    let d = base();
    let m = demandeMiroir(d, { config, now: 1000, demandeur: DEM });
    expect([m.total >= 210000, m.circuit.length, m.circuit.every((c) => c.maintenance), m.circuit.at(-1).finale, m.origine.pdr]).toEqual([true, 4, true, true, "PDR-2026-000001"]);
    expect(peutValider({ ...m, etape: 0 }, { ...DG, roles: ["DG"] }, config)).toBe(false);
    expect(etatDe(m)).toBe("attente");
    for (const [u, extra] of [[SUP, {}], [BORIS, {}], [TANO, { devis: [{ path: "p", url: "u" }] }], [DG, {}]]) {
      d = decider({ ...d, ...extra }, { decision: "valider", u, at: 2000 });
      m = miroirApresDecision(m, d, 2000);
    }
    expect([m.statut, m.circuit.every((c) => c.fait), etatDe(m)]).toEqual(["valide", true, "a_payer"]);
  });
});

describe("M2 — réception, montage, clôture", () => {
  const approuvee = () => ({ ...base(), statut: "commandee", paiement: { at: 5 } });
  it("REC-01 / 02 / 03 : réception par le site (pas le demandeur), BL obligatoire, partielle, non conforme en anomalie", () => {
    expect(() => recevoir(approuvee(), { lignes: [{ index: 0, conforme: 2 }], bl: "BL1", par: DEM, at: 6 })).toThrow(/pas par le demandeur/);
    expect(() => recevoir(approuvee(), { lignes: [{ index: 0, conforme: 2 }], par: SUP, at: 6 })).toThrow(/bon de livraison/);
    const r1 = recevoir(approuvee(), { lignes: [{ index: 0, conforme: 1, nonConforme: 1, motif: "Mauvaise référence" }], bl: "BL1", par: SUP, at: 6 });
    expect([r1.statut, r1.lignes[0].recue, r1.receptions[0].anomalies[0].quantite]).toEqual(["recue_partielle", 1, 1]);
    const r2 = recevoir(r1, { lignes: [{ index: 0, conforme: 1 }, { index: 1, conforme: 1 }], bl: "BL2", par: SUP, at: 7 });
    expect(r2.statut).toBe("recue");
    expect(() => recevoir(r2, { lignes: [{ index: 0, conforme: 1 }], bl: "BL3", par: SUP, at: 8 })).toThrow(/Rien à réceptionner/);
  });
  it("REC-04 : montage rattaché au technicien et à l'OT, jamais plus que reçu ; clôture quand tout est monté et payé", () => {
    let d = recevoir(approuvee(), { lignes: [{ index: 0, conforme: 2 }, { index: 1, conforme: 1 }], bl: "BL1", par: SUP, at: 6 });
    expect(() => monter(d, { index: 0, qte: 3, technicien: "KONE", at: 7 })).toThrow(/reçues/);
    d = monter(d, { index: 0, qte: 2, technicien: "KONE", ot: "OT-2026-0012", at: 7 });
    expect(d.statut).toBe("recue");
    d = monter(d, { index: 1, qte: 1, technicien: "KONE", at: 8 });
    expect([d.statut, peutCloturer(d), d.lignes[0].montages[0].ot]).toEqual(["montee", true, "OT-2026-0012"]);
  });
});

describe("Pneus : un seul circuit (registre Pneumatiques)", () => {
  it("un pneu n'est jamais une pièce de stock ; les consommables de pneumatique, si", () => {
    expect(["Pneu 315/80 R22.5", "PNEUS 12R22.5", "Pneumatique Michelin", "pneu neuf"].map((x) => estPneu(x))).toEqual([true, true, true, true]);
    expect(["Chambre à air 1200R20", "Valve de pneu", "Jante 22.5", "Rustine pneu", "Plaquettes de frein", "Clé à roue pneu"].map((x) => estPneu(x))).toEqual([false, false, false, false, false, false]);
  });
});

describe("Avenant V94 — achats en un seul couloir", () => {
  it("T04 : référence obligatoire (sauf prestation) ; pièce disponible en stock → motif d'achat exigé", () => {
    const d = base();
    expect(controlerSoumission({ ...d, lignes: [ligne({ ref: "" })] })).toEqual([expect.stringMatching(/référence fabricant/)]);
    expect(controlerSoumission({ ...d, lignes: [ligne({ ref: "", famille: "prestation" })] })).toEqual([]);
    const stock = [{ part: "Plaquettes de frein", site: "Sissingué", quantity: 3 }, { part: "plaquettes  de FREIN", site: "Tongon", quantity: 1 }, { part: "Disque", site: "Tongon", quantity: 0 }];
    const vu = stockDisponible(stock, d.lignes[0]);
    expect(vu).toEqual([{ site: "Sissingué", quantite: 3 }, { site: "Tongon", quantite: 1 }]);
    expect(controlerSoumission({ ...d, lignes: [{ ...d.lignes[0], stockVu: vu }] })).toEqual([expect.stringMatching(/disponible en stock/)]);
    expect(controlerSoumission({ ...d, lignes: [{ ...d.lignes[0], stockVu: vu, motifMalgreStock: "Urgence site" }] })).toEqual([]);
  });
  it("T05 / T06 : réachat < 3 mois signalé ; rang dans l'historique cumulé ; un achat = une opération payée (unités et annulations non comptées), filtres exclus", () => {
    const jour = 86400000; const now = Date.parse("2026-10-17T00:00:00Z");
    const achat = (id, j, o = {}) => ({ id, paiement: { at: now - j * jour }, statut: "commandee", site: "Tongon", immat: "1745KE01", lignes: [{ designation: "Plaquettes de frein", ref: "WVA-29087", qte: 6, pu: 40000 }], ...o });
    const hist = [achat("A", 200), achat("B", 60), achat("C", 20, { statut: "annulee" }), achat("D", 10, { paiement: null })];
    const r = reachats(base(), hist, now);
    expect(r).toEqual([expect.objectContaining({ rang: 3, precedents: 2, recents: [expect.objectContaining({ demande: "B" })] })]);
    expect([reachatRecent(r), troisiemeAchat(r)]).toEqual([true, true]);
    expect(achatsDeLaPiece({ designation: "Filtre à huile", ref: "LF3349" }, [{ ...achat("E", 5), lignes: [{ designation: "Filtre à huile", ref: "LF3349" }] }])).toEqual([]);
  });
  it("Caisse : une nouvelle demande de pièces, de pneus ou du service Maintenance est refusée (rations et personnel restent possibles)", () => {
    expect(achatMaintenanceHorsCouloir({ type: "pieces", service: "Opération" })).toBe(true);
    expect(achatMaintenanceHorsCouloir({ type: "fourn", service: "Maintenance" })).toBe(true);
    expect(achatMaintenanceHorsCouloir({ type: "ration", service: "Maintenance" })).toBe(false);
    // Point 14 de la formation du 19/10/2026 : prestations et main-d'œuvre de nouveau dans la Caisse
    expect(achatMaintenanceHorsCouloir({ type: "prestation", service: "Maintenance" })).toBe(false);
    expect(achatMaintenanceHorsCouloir({ type: "autre", service: "Maintenance" })).toBe(false);
    expect(achatMaintenanceHorsCouloir({ type: "fourn", service: "Administration" })).toBe(false);
    expect(achatMaintenanceHorsCouloir({ type: "pieces", origine: { module: "maintenance" } })).toBe(false);
  });
});


describe("Suppléants de M. Boris Anoma au visa technique (décision du 19/10/2026)", () => {
  const d = (visas = []) => ({ statut: "a_valider", etape: 2, version: 1, demandeur: { uid: "dem" }, superviseur: { uid: "sup" }, visas });
  it("la Direction et Loïc peuvent donner le visa technique ; pas un autre compte", () => {
    expect(peutDecider(d(), { uid: "boris", roleCaisse: "TECH" })).toBe(true);
    expect(peutDecider(d(), { uid: "dg", roleCaisse: "DG" })).toBe(true);
    expect(peutDecider(d(), { uid: "loic", nom: "BOUANDZI ISAAC LOIC KEVANE", roleCaisse: "SUP" })).toBe(true);
    expect(peutDecider(d(), { uid: "raf", roleCaisse: "RAF" })).toBe(false);
  });
  it("la personne de la Direction qui a donné le visa technique ne donne pas aussi l'accord final", () => {
    const n = { ...d([{ etape: 2, decision: "valider", version: 1, par: { uid: "dg" } }]), etape: 4 };
    expect(peutDecider(n, { uid: "dg", roleCaisse: "DG" })).toBe(false);
    expect(peutDecider(n, { uid: "dg2", roleCaisse: "DG" })).toBe(true);
  });
});

describe("Chauffeur présent sur le camion (SAF, 29/10/2026)", () => {
  it("obligatoire pour toute demande, panne ou non (04/11/2026)", () => {
    const msg = /chauffeur présent sur le camion/;
    expect(controlerSoumission({ ...base(), chauffeur: "" }).some((p) => msg.test(p))).toBe(true);
    expect(controlerSoumission(base()).some((p) => msg.test(p))).toBe(false);
    expect(controlerSoumission({ ...base(), origine: "entretien", chauffeur: "" }).some((p) => msg.test(p))).toBe(true);
  });
  it("Caisse : exigé pour une demande du service Maintenance, pas pour ses rations ni les autres services", () => {
    expect(chauffeurExige({ service: "Maintenance", type: "mo" })).toBe(true);
    expect(chauffeurExige({ service: "Maintenance", type: "ration" })).toBe(false);
    expect(chauffeurExige({ service: "Maintenance", type: "salaire" })).toBe(false);
    expect(chauffeurExige({ service: "Administration", type: "mo" })).toBe(false);
    // Prestation de service : chauffeur facultatif (05/11/2026)
    expect(chauffeurExige({ service: "Maintenance", type: "prestation" })).toBe(false);
    expect(chauffeurExige({ service: "HSE", type: "prestation" })).toBe(false);
  });
});
