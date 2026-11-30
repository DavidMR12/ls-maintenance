import { describe, it, expect } from "vitest";
import {
  CONFIG_DEFAUT, fusionnerConfig, creerDemande, valider, refuserPaiement, peutRefuserPaiement, paiementRefuse, peutModifier, modifier,
  libelleEtat, notificationRefusPaiement, avecEtat, peutPayer,
} from "./index.js";

// Formation du 19/10/2026, point 19 : « Refuser le paiement » à côté de « Marquer payé » (règle de David du 21/10/2026)
const cfg = fusionnerConfig(JSON.parse(JSON.stringify(CONFIG_DEFAUT)));
const NOW = 1_790_000_000_000;
const u = (uid, roles, x = {}) => ({ uid, nom: `Nom ${uid}`, roles, ...x });
const LEONIE = u("leonie", ["DG"]);
const RAF = u("raf", ["RAF"], { payeur: true });
const CAISSE = u("caisse", ["CAISSE"], { payeur: true });
const CAISSE_NON = u("caisse2", ["CAISSE"]);
const SUP = u("sup", ["SUP"]);
const form = (o = {}) => ({
  type: "carburant", service: "Administration", site: "Tongon", sites: ["Tongon"], date: "2026-10-14", objet: "Frais de route Tongon",
  lignes: [{ lib: "Route", mt: 20000 }], benef: "KOUASSI JEAN", fournisseur: "Péage", mode: "Espèces",
  executant: "c", executantNom: "Caisse", demandeurNom: "Nom sup", camions: ["1791LR01"], ...o,
});
const validee = () => {
  let d = creerDemande(form(), SUP, cfg, { now: NOW, num: "LS-2610-060", photos: [{ id: "p", label: "Photo" }] });
  for (let i = 0; d.statut === "attente" && i < 6; i++) d = valider(d, d.etape === d.circuit.length - 1 ? LEONIE : RAF, cfg, { now: NOW + i });
  return d;
};

describe("Refuser le paiement", () => {
  it("seulement sur une demande validée non payée, par la caisse habilitée, la RAF ou la Direction ; motif obligatoire", () => {
    const d = validee();
    expect(d.statut).toBe("valide");
    expect(peutPayer(d, CAISSE)).toBe(true);
    expect(peutRefuserPaiement(d, CAISSE)).toBe(true);
    expect(peutRefuserPaiement(d, RAF)).toBe(true);
    expect(peutRefuserPaiement(d, LEONIE)).toBe(true);
    expect(peutRefuserPaiement(d, CAISSE_NON)).toBe(false);
    expect(peutRefuserPaiement(d, SUP)).toBe(false);
    expect(() => refuserPaiement(d, CAISSE, cfg, { now: NOW, motif: "" })).toThrow(/motif/);
  });
  it("la demande revient au demandeur (état, libellé, notification), qui la corrige : le circuit repart du début", () => {
    const d0 = validee();
    const d = avecEtat(refuserPaiement(d0, CAISSE, cfg, { now: NOW + 10, motif: "Bénéficiaire inconnu de la caisse" }));
    expect(d.statut).toBe("refuse");
    expect(paiementRefuse(d)).toBe(true);
    expect(libelleEtat(d)).toMatch(/Paiement refusé/);
    expect(peutRefuserPaiement(d, CAISSE)).toBe(false);
    const n = notificationRefusPaiement(d0, d, "x");
    expect(n.uids).toContain("sup");
    expect(n.corps).toMatch(/Bénéficiaire inconnu/);
    expect(notificationRefusPaiement(d, d, "x")).toBe(null);
    expect(peutModifier(d, SUP)).toBe(true);
    const c = modifier(d, form({ benef: "YAO PAUL" }), SUP, cfg, { now: NOW + 20 });
    expect(c.statut).toBe("attente");
    expect(c.etape).toBe(0);
    expect(c.refus).toBe(null);
  });
});
