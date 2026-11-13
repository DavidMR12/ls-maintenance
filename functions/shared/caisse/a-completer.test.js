import { describe, it, expect } from "vitest";
import { groupeAffichage, actionAttendue } from "./index.js";
describe("à compléter : en tête chez le demandeur, pas chez la Direction", () => {
  const d = { statut: "attente", fournisseur: "", circuit: [{ role: "DG", roles: ["DG"], finale: true }], etape: 0, demandeur: { uid: "dem" } };
  it("Direction : pas dans « À faire par moi »", () => expect(groupeAffichage(d, { uid: "dg", roles: ["DG"] })).not.toBe(1));
  it("demandeur : en tête, avec l'action", () => {
    expect(groupeAffichage(d, { uid: "dem", roles: ["SUP"] })).toBe(1);
    expect(actionAttendue(d, { uid: "dem", roles: ["SUP"] })).toMatch(/Fournisseur manquant/);
  });
});
