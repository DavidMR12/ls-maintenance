import { describe, it, expect } from "vitest";
import {
  reservations, disponibilites, transfertsPossibles, controlerTransfert, nettoyerPose, controlerPose, finGarantie, posesRapprochees, traiterEcart,
  quantitesLigne, alertesTracees, coutsPieces, changementsPrecoces, poses,
} from "./stock-pose.js";
import { reachats, dansPerimetre, cleAlerteAchat, fusionnerConfigAchats, recevoir, monter, peutCloturer, ecartsOuverts } from "./pieces.js";

// Lot P4 — stock, pose, garantie, écarts, alertes, coûts (spécification du 19/10/2026)
const NOW = Date.parse("2026-10-19T12:00:00Z");
const J = 86400000;
const ligne = (o = {}) => ({ designation: "Plaquettes de frein", ref: "WVA29087", qte: 2, pu: 45000, recue: 0, montee: 0, montages: [], ...o });

describe("Règle du 3e achat : même pièce, même matériel, 12 mois (réponse de David)", () => {
  const achat = (id, immat, jours, site = "Tongon") => ({ id, num: id, paiement: { at: NOW - jours * J }, statut: "cloturee", site, immat, lignes: [ligne()] });
  const hist = [achat("A1", "1791LR01", 300), achat("A2", "1791LR01", 200), achat("A3", "1745KE01", 10), achat("A4", "1791LR01", 500)];
  const d = { id: "N", immat: "1791LR01", site: "Tongon", lignes: [ligne()] };
  const cfg = fusionnerConfigAchats({});
  it("configuration par défaut : matériel, 12 mois", () => {
    expect(cfg).toEqual({ perimetre: "materiel", mois: 12, joursPoseRapprochee: 180 });
    expect(fusionnerConfigAchats({ perimetre: "site", mois: 0 })).toMatchObject({ perimetre: "site", mois: 12 });
  });
  it("rang : seuls les achats du même matériel dans les 12 mois ; l'achat de moins de 3 mois est vu sur toute la flotte", () => {
    const r = reachats(d, hist, NOW, cfg)[0];
    expect(r.rang).toBe(3); // A1 et A2 (A4 trop ancien, A3 autre camion)
    expect(r.operations.map((x) => x.demande)).toEqual(["A2", "A1"]);
    expect(r.recents.map((x) => x.demande)).toEqual(["A3"]);
    expect(reachats({ ...d, immat: "1745KE01" }, hist, NOW, cfg)[0].rang).toBe(2);
    expect(reachats(d, hist, NOW, { perimetre: "flotte", mois: 12 })[0].rang).toBe(4);
    expect(reachats(d, hist, NOW)[0].rang).toBe(5); // sans paramètre : ancien calcul
  });
  it("une alerte par pièce, par matériel et par rang", () => {
    expect(cleAlerteAchat(ligne(), d, cfg, 3)).toBe("WVA29087_1791LR01_3");
    expect(dansPerimetre({ at: NOW - 400 * J, immat: "1791LR01" }, d, cfg, NOW)).toBe(false);
  });
});

describe("Stock disponible et réservé, transferts (§10)", () => {
  const stock = [{ id: "s1", site: "Tongon", part: "Plaquettes de frein", ref: "WVA29087", quantity: 3 }, { id: "s2", site: "Tengréla", part: "Plaquettes de frein", quantity: 4 }];
  const demandes = [{ id: "PDR-1", statut: "recue", site: "Tongon", immat: "1791LR01", lignes: [ligne({ recue: 2, montee: 0 })] }];
  it("pièces reçues non posées = réservées pour leur demande ; disponible = quantité − réservé", () => {
    expect(reservations(demandes).get("Tongon|PLAQUETTESDEFREIN")).toEqual([{ demande: "PDR-1", immat: "1791LR01", quantite: 2 }]);
    const d = disponibilites(stock, demandes, ligne());
    expect(d.map((x) => [x.site, x.quantite, x.reserve, x.disponible])).toEqual([["Tengréla", 4, 0, 4], ["Tongon", 3, 2, 1]]);
    expect(transfertsPossibles(d, "Tongon").map((x) => x.site)).toEqual(["Tengréla"]);
  });
  it("transfert : jamais plus que le disponible, autre site, motif", () => {
    expect(controlerTransfert({ quantite: 5, versSite: "Tongon", motif: "Panne Tongon" }, stock[1], 4)[0]).toMatch(/disponible/);
    expect(controlerTransfert({ quantite: 2, versSite: "Tengréla", motif: "x" }, stock[1], 4)).toEqual(["Le site de destination doit être différent.", "Indiquer le motif du transfert."]);
    expect(controlerTransfert({ quantite: 2, versSite: "Tongon", motif: "Panne 1791LR01" }, stock[1], 4)).toEqual([]);
  });
});

describe("Pose, garantie, pose rapprochée (§9, §10)", () => {
  it("pose : date (pas future), pièce déposée, essai et résultat ; fin de garantie", () => {
    const p = nettoyerPose({ datePose: "2026-10-18", garantieMois: "6", compteur: "125 400", deposee: { etat: "rebut" }, test: "Essai de freinage", resultat: "ok", immat: "1792lr01" });
    expect(p).toMatchObject({ compteur: 125400, garantieMois: 6, immat: "1792LR01" });
    expect(controlerPose(p, { aujourdhui: "2026-10-19" })).toEqual([]);
    expect(controlerPose(nettoyerPose({ datePose: "2026-10-30" }), { aujourdhui: "2026-10-19" })).toHaveLength(4);
    expect(new Date(finGarantie(p)).toISOString().slice(0, 10)).toBe("2027-04-18");
  });
  it("montage sur un autre matériel de la flotte (ventilation) ; pose rapprochée ou sous garantie signalée", () => {
    const d = { id: "PDR-1", immat: "1791LR01", statut: "recue", lignes: [ligne({ recue: 2 })] };
    const m = monter(d, { index: 0, qte: 1, technicien: "MEC", at: NOW - 100 * J, pose: nettoyerPose({ datePose: "2026-07-11", garantieMois: 12, immat: "1792LR01" }) });
    expect(m.lignes[0].montages[0]).toMatchObject({ immat: "1792LR01", garantieMois: 12 });
    const demandes = [m];
    expect(posesRapprochees(ligne(), "1792LR01", demandes, { now: NOW })).toEqual([expect.objectContaining({ demande: "PDR-1", sousGarantie: true })]);
    expect(posesRapprochees(ligne(), "1791LR01", demandes, { now: NOW })).toEqual([]);
    expect(posesRapprochees(ligne(), "1792LR01", demandes, { now: NOW + 400 * J, jours: 180 })).toEqual([]);
    expect(poses(demandes)[0]).toMatchObject({ immat: "1792LR01", datePose: "2026-07-11" });
  });
});

describe("Réception partielle et écarts (annexe B)", () => {
  it("quantités suivies séparément ; écart non traité = pas de clôture ; abandon termine la ligne", () => {
    let d = { id: "PDR-1", statut: "commandee", paiement: { at: 1 }, demandeur: { uid: "dem" }, lignes: [ligne({ qte: 3 })] };
    d = recevoir(d, { lignes: [{ index: 0, conforme: 2, nonConforme: 1, motif: "Mauvaise dimension" }], bl: "BL1", par: { uid: "sup" }, at: 1 });
    expect(quantitesLigne(d.lignes[0], d)).toMatchObject({ demandee: 3, commandee: 3, recue: 2, refusee: 1, reservee: 2, posee: 0 });
    d = monter(d, { index: 0, qte: 2, technicien: "MEC", at: 2 });
    expect(d.statut).toBe("recue_partielle");
    expect(ecartsOuverts(d)).toHaveLength(1);
    expect(() => traiterEcart(d, { reception: 0, anomalie: 0, decision: "abandon", note: "" })).toThrow(/détail/);
    d = traiterEcart(d, { reception: 0, anomalie: 0, decision: "avoir", note: "Avoir fournisseur n° 12", par: { nom: "TANO" }, at: 3 });
    expect([d.lignes[0].abandonnee, ecartsOuverts(d).length]).toEqual([1, 0]);
    expect(() => traiterEcart(d, { reception: 0, anomalie: 0, decision: "avoir", note: "Encore une fois" })).toThrow(/déjà/);
    expect(peutCloturer({ ...d, statut: "montee" })).toBe(true);
  });
});

describe("Alertes tracées, coûts et changements précoces (§10, §12)", () => {
  it("chaque alerte garde son message, la décision et la justification", () => {
    const d = { lignes: [ligne({ stockVu: [{ site: "Tengréla", quantite: 4 }], motifMalgreStock: "Trop loin", compat: { niveau: "a_confirmer", raison: "Compatibilité à confirmer" }, photos: [{}] })],
      doublons: [{ ligne: "Plaquettes", demande: "PDR-9" }], justificationDoublon: "Deuxième essieu",
      reachats: [{ designation: "Plaquettes", rang: 3, perimetre: "materiel", mois: 12, recents: [{ at: NOW, site: "Tongon", immat: "1791LR01", quantite: 2, pu: 45000, fournisseur: "CFAO", num: "PDR-8" }] }], motifReachat: "Usure anormale",
      justificationPoseRapprochee: "Pièce défectueuse" };
    const a = alertesTracees(d, { poses: [{ designation: "Plaquettes", datePose: "2026-09-01", immat: "1791LR01", demande: "PDR-7", sousGarantie: true, garantieFin: NOW + J }] });
    expect(a.map((x) => x.code)).toEqual(["stock", "compatibilite", "commande_ouverte", "achat_3_mois", "recurrence", "pose_rapprochee"]);
    expect(a.find((x) => x.code === "stock")).toMatchObject({ decision: "Achat maintenu", justification: "Trop loin" });
    expect(a.find((x) => x.code === "pose_rapprochee")).toMatchObject({ decision: "Réclamation garantie à étudier", justification: "Pièce défectueuse" });
  });
  it("coûts par matériel (ventilés selon les poses), par site et par ticket ; sorties du stock ; pas de double comptage", () => {
    const demandes = [{ id: "PDR-1", site: "Tongon", immat: "1791LR01", ticket: { id: "t1" }, statut: "montee", paiement: { at: NOW - J },
      lignes: [ligne({ qte: 2, pu: 45000, montee: 2, montages: [{ qte: 1, immat: "1792LR01" }, { qte: 1, immat: "1791LR01" }] })] }];
    const entries = [{ type: "piece_changee", provenance: "demande_pieces", camion: "1792LR01", quantite: 1, ts: NOW },
      { type: "piece_changee", provenance: "stock", camion: "1791LR01", site: "Tongon", quantite: 4, prix_unitaire: 2500, ts: new Date(NOW).toISOString(), ticket_lie: "t1" }];
    const c = coutsPieces(demandes, entries, { du: NOW - 30 * J, au: NOW + J });
    expect(c.parMateriel).toEqual([{ cle: "1791LR01", montant: 55000 }, { cle: "1792LR01", montant: 45000 }]);
    expect(c.parSite).toEqual([{ cle: "Tongon", montant: 100000 }]);
    expect(c.parTicket).toEqual([{ cle: "t1", montant: 100000 }]);
    expect(c.total).toBe(100000);
  });
  it("changements précoces : même pièce reposée sur le même matériel dans les 180 jours, et défaillances", () => {
    const d1 = { id: "PDR-1", immat: "1791LR01", lignes: [ligne({ montages: [{ qte: 1, datePose: "2026-06-01", garantieMois: 6 }] })] };
    const d2 = { id: "PDR-2", immat: "1791LR01", lignes: [ligne({ montages: [{ qte: 1, datePose: "2026-09-01", defaillance: { date: "2026-10-01", description: "Grippée" } }] })] };
    const c = changementsPrecoces([d1, d2]);
    expect(c[0]).toMatchObject({ demande: "PDR-2", jours: 92, sousGarantie: true, precedente: expect.objectContaining({ demande: "PDR-1" }) });
    expect(c.some((x) => x.defaillanceSeule)).toBe(true);
  });
});
