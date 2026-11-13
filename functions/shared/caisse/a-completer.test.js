import { describe, it, expect } from "vitest";
import { aCompleterParDemandeur } from "./index.js";

// Demande de David du 13/11/2026 : « En attente » séparé en « À valider » et « À compléter »
describe("aCompleterParDemandeur", () => {
  const base = { statut: "attente", fournisseur: "Garage Kone", circuit: [{ roles: ["DG"] }], etape: 0 };
  it("une demande en attente complète est à valider", () => expect(aCompleterParDemandeur(base)).toBe(false));
  it("informations demandées sans réponse : à compléter", () => expect(aCompleterParDemandeur({ ...base, infos: { attente: true } })).toBe(true));
  it("fournisseur manquant : à compléter", () => expect(aCompleterParDemandeur({ ...base, fournisseur: "" })).toBe(true));
  it("paiement refusé : à compléter", () => expect(aCompleterParDemandeur({ statut: "refuse", refus: { paiement: true } })).toBe(true));
  it("rejet simple : pas à compléter", () => expect(aCompleterParDemandeur({ statut: "refuse", refus: { motif: "non" } })).toBe(false));
  it("demande validée : pas à compléter", () => expect(aCompleterParDemandeur({ ...base, statut: "valide", fournisseur: "" })).toBe(false));
});
