import { describe, it, expect } from "vitest";
import {
  CONFIG_DEFAUT, fusionnerConfig, avecEtat, etatDe, libelleEtat, valider, payer, groupePriorite,
  peutValider, peutRefuser, peutModifier, peutAnnuler, peutJoindreJustificatif, POUR_STOCK,
  estAchatMaintenance, aReprendre, validationMaintenance, modeCaisse, synchroniserDemande, idDemandeMaintenance,
  estRepriseMaintenance, resumePourMaintenance,
} from "./index.js";

const config = fusionnerConfig(JSON.parse(JSON.stringify(CONFIG_DEFAUT)));
const NOW = Date.parse("2026-10-16T10:00:00Z");
const user = (uid, roles, x = {}) => ({ uid, nom: `Nom ${uid}`, roles, ...x });
const RAF = user("raf", ["RAF"], { payeur: true });
const DG = user("dg", ["DG"]);
const TECH = user("tech", ["TECH"]);
const AUTEUR = user("koffi", ["SUP"]);

const achat = (x = {}) => ({
  ts: "2026-10-16T08:00:00.000Z", type: "achat", maintenancier: "KOFFI JEAN (Service maintenance)", camion: "1791LR01",
  site: "Tongon", piece: "Filtre à huile", quantite: 2, montant: 24000, fournisseur: "CFAO", mode_paiement: "Espèces",
  paye_par: "KOFFI JEAN", validation_achat: "en_attente", photoURL: "https://exemple/photo.jpg", ...x,
});
const ctx = { idSaisie: "e1", config, now: NOW, demandeurUid: "koffi" };
const creer = (e) => { const r = synchroniserDemande(e, null, ctx); return r && avecEtat({ ...r.demande, num: "LS-2610-001" }); };

describe("Reprise des achats de la Maintenance", () => {
  it("reconnaît les achats avec un montant", () => {
    expect(estAchatMaintenance(achat())).toBe(true);
    expect(estAchatMaintenance(achat({ montant: 0 }))).toBe(false);
    expect(estAchatMaintenance({ type: "piece_recue", montant: 5000 })).toBe(true);
    expect(estAchatMaintenance({ type: "piece_changee", provenance: "achat_direct", montant: 5000 })).toBe(true);
    expect(estAchatMaintenance({ type: "piece_changee", provenance: "stock", montant: 5000 })).toBe(false);
    expect(estAchatMaintenance({ type: "panne" })).toBe(false);
  });

  it("ne reprend que les saisies à partir du 15/10/2026", () => {
    expect(aReprendre(achat({ ts: "2026-10-14T20:00:00Z" }))).toBe(false);
    expect(aReprendre(achat({ ts: { seconds: Date.parse("2026-10-15T07:00:00Z") / 1000 } }))).toBe(true);
    expect(synchroniserDemande(achat({ ts: "2026-10-10T08:00:00Z" }), null, ctx)).toBeNull();
  });

  it("crée une demande en attente de l'accord du responsable maintenance", () => {
    const d = creer(achat());
    expect(idDemandeMaintenance("e1")).toBe("mnt-e1");
    expect(estRepriseMaintenance(d)).toBe(true);
    expect(d.service).toBe("Maintenance");
    expect(d.type).toBe("pieces");
    expect(d.total).toBe(24000);
    expect(d.mode).toBe("Espèces");
    expect(d.camions).toEqual(["1791LR01"]);
    expect(d.lignes[0].piece).toMatchObject({ nom: "Filtre à huile", qte: 2, pu: 12000, engin: "1791LR01" });
    expect(d.demandeur).toEqual({ uid: "koffi", nom: "KOFFI JEAN" });
    expect(d.benef).toBe("KOFFI JEAN");
    expect(d.circuit[0]).toMatchObject({ roles: ["TECH"], maintenance: true, fait: null });
    expect(d.etape).toBe(0);
    expect(d.etat).toBe("attente");
    expect(libelleEtat(d)).toBe("En attente de validation – Resp. maintenance");
    expect(d.origine).toMatchObject({ module: "maintenance", id: "e1", maintenancier: "KOFFI JEAN", photo: "https://exemple/photo.jpg" });
  });

  it("l'accord ne se donne pas dans la Caisse", () => {
    const d = creer(achat());
    expect(peutValider(d, TECH, config)).toBe(false);
    expect(peutValider(d, DG, config)).toBe(false);
    expect(groupePriorite(d, TECH)).toBe(3);
    // La RAF et la Direction peuvent toujours refuser ou annuler
    expect(peutRefuser(d, RAF, config)).toBe(true);
    expect(peutAnnuler(d, RAF)).toBe(true);
    // L'auteur corrige ou supprime dans la Maintenance
    expect(peutModifier(d, AUTEUR)).toBe(false);
    expect(peutAnnuler(d, AUTEUR)).toBe(false);
  });

  it("validée dans la Maintenance : passe à la RAF, puis paiement par la caisse", () => {
    const d = creer(achat());
    const e = achat({ validation_achat: "validee", achat_valide_par: "BORIS (Responsable)", achat_valide_le: "2026-10-16T09:00:00Z" });
    const r = synchroniserDemande(e, d, ctx);
    const v = avecEtat(r.demande);
    expect(v.circuit[0].fait).toMatchObject({ by: { nom: "BORIS" }, note: "Validé dans le module Maintenance" });
    expect(v.etape).toBe(1);
    expect(v.statut).toBe("attente");
    expect(peutValider(v, RAF, config)).toBe(true);
    expect(groupePriorite(v, RAF)).toBe(1);
    const apresRaf = avecEtat(valider(avecEtat(valider(v, RAF, config, { now: NOW })), DG, config, { now: NOW }));
    expect(apresRaf.circuit.at(-1).finale).toBe(true);
    expect(apresRaf.etat).toBe("a_payer");
    const paye = avecEtat(payer(apresRaf, RAF, config, { now: NOW, mode: "Espèces" }));
    expect(paye.etat).toBe("paye_attente");
    // Pièce justificative : l'auteur, ou le responsable technique, la RAF, la Direction
    expect(peutJoindreJustificatif(paye, TECH)).toBe(true);
    expect(peutJoindreJustificatif(paye, AUTEUR)).toBe(true);
  });

  it("validée avant d'arriver : la demande arrive directement à l'étape suivante", () => {
    const d = creer(achat({ validation_achat: "validee", achat_valide_par: "BORIS" }));
    expect(d.etape).toBe(1);
    expect(d.circuit[0].fait.by.nom).toBe("BORIS");
  });

  it("refusée dans la Maintenance : la demande est rejetée ; refusée avant d'arriver : rien n'est créé", () => {
    const d = creer(achat());
    const r = synchroniserDemande(achat({ validation_achat: "rejetee", achat_valide_par: "BORIS", achat_motif_refus: "Prix trop élevé" }), d, ctx);
    expect(avecEtat(r.demande).etat).toBe("refuse");
    expect(r.demande.refus.motif).toBe("Prix trop élevé");
    expect(synchroniserDemande(achat({ validation_achat: "rejetee" }), null, ctx)).toBeNull();
  });

  it("pièce achetée directement : décision lue dans la validation des sorties", () => {
    const e = { ...achat(), type: "piece_changee", provenance: "achat_direct", validation: "validee", validatedBy: "BORIS", validation_achat: undefined };
    expect(validationMaintenance(e).etat).toBe("validee");
    expect(creer(e).etape).toBe(1);
  });

  it("suit les corrections de la saisie avant l'accord, plus après", () => {
    const d = creer(achat());
    const r = synchroniserDemande(achat({ montant: 30000 }), d, ctx);
    expect(r.demande.total).toBe(30000);
    expect(r.demande.num).toBe("LS-2610-001");
    expect(r.demande.histo.at(-1).action).toContain("Mise à jour");
    // Rien n'a changé : rien à écrire (pas de boucle avec la recopie dans la saisie)
    expect(synchroniserDemande(achat(), d, ctx)).toBeNull();
    const validee = avecEtat(synchroniserDemande(achat({ validation_achat: "validee", achat_valide_par: "BORIS" }), d, ctx).demande);
    const r2 = synchroniserDemande(achat({ validation_achat: "validee", achat_valide_par: "BORIS", montant: 99000 }), validee, ctx);
    expect(r2).toBeNull();
  });

  it("saisie supprimée : la demande non payée est annulée, la demande payée reste", () => {
    const d = creer(achat());
    const r = synchroniserDemande(null, d, ctx);
    expect(avecEtat(r.demande).etat).toBe("annule");
    const paye = { ...d, statut: "valide", paiement: { at: NOW } };
    expect(synchroniserDemande(null, paye, ctx)).toBeNull();
  });

  it("sans camion : pour le stock du site ; mode de paiement de la caisse", () => {
    const d = creer(achat({ camion: null, type: "piece_recue" }));
    expect(d.camions).toEqual([POUR_STOCK]);
    expect(modeCaisse("Wave", config.modes)).toBe("Mobile money (Wave)");
    expect(modeCaisse("Orange Money", config.modes)).toBe("Mobile money (Wave)");
    expect(modeCaisse("Virement", config.modes)).toBe("Virement bancaire");
    expect(modeCaisse("Chèque", config.modes)).toBe("Chèque");
    expect(modeCaisse("", config.modes)).toBe(config.modes[0]);
  });

  it("résumé recopié dans la saisie", () => {
    const d = creer(achat());
    expect(resumePourMaintenance("mnt-e1", d)).toEqual({ id: "mnt-e1", num: "LS-2610-001", etat: "attente", libelle: libelleEtat(d) });
    expect(etatDe(d)).toBe("attente");
  });
});
