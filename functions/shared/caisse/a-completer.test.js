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

import { groupeAffichage, actionAttendue } from "./index.js";
describe("à compléter : en tête chez le demandeur, pas chez la Direction", () => {
  const d = { statut: "attente", fournisseur: "", circuit: [{ role: "DG", roles: ["DG"], finale: true }], etape: 0, demandeur: { uid: "dem" } };
  it("Direction : pas dans « À faire par moi »", () => expect(groupeAffichage(d, { uid: "dg", roles: ["DG"] })).not.toBe(1));
  it("demandeur : en tête, avec l'action", () => {
    expect(groupeAffichage(d, { uid: "dem", roles: ["SUP"] })).toBe(1);
    expect(actionAttendue(d, { uid: "dem", roles: ["SUP"] })).toMatch(/Fournisseur manquant/);
  });
});
