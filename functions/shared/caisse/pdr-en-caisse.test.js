import { describe, it, expect } from "vitest";
import { peutValiderPdrEnCaisse, peutValider, groupePriorite } from "./index.js";

// Demande d'achat de la Maintenance : la RAF et la Direction valident aussi depuis la Caisse (21/10/2026)
const circuit = [
  { label: "M. Boris", roles: ["TECH"], niveauPdr: 2, maintenance: true },
  { label: "Mme Tano", roles: ["RAF"], niveauPdr: 3, maintenance: true },
  { label: "Direction", roles: ["DG"], niveauPdr: 4, maintenance: true, finale: true, strict: true },
];
const d = (etape, o = {}) => ({ statut: "attente", etape, circuit, origine: { pdr: "PDR-2026-000013" }, demandeur: { uid: "dem" }, ...o });
const RAF = { uid: "raf", roles: ["RAF"] };
const DG = { uid: "dg", roles: ["DG"] };
const TECH = { uid: "tech", roles: ["TECH"] };
const SUPPORT = { uid: "s", roles: ["DG"], support: true };

describe("Demandes d'achat de la Maintenance validées depuis la Caisse", () => {
  it("RAF à son étape, Direction à l'accord final ; ni le visa technique, ni le support, ni le demandeur", () => {
    expect(peutValiderPdrEnCaisse(d(1), RAF)).toBe(true);
    expect(peutValiderPdrEnCaisse(d(1), DG)).toBe(false);
    expect(peutValiderPdrEnCaisse(d(2), DG)).toBe(true);
    expect(peutValiderPdrEnCaisse(d(2), RAF)).toBe(false);
    expect(peutValiderPdrEnCaisse(d(2), SUPPORT)).toBe(false);
    expect(peutValiderPdrEnCaisse(d(0), TECH)).toBe(false);
    expect(peutValiderPdrEnCaisse(d(2, { demandeur: { uid: "dg" } }), DG)).toBe(false);
    expect(peutValiderPdrEnCaisse(d(2, { origine: {} }), DG)).toBe(false);
    // Le bouton Caisse habituel reste fermé (la décision passe par la Maintenance)
    expect(peutValider(d(2), DG, {})).toBe(false);
  });
  it("anciennes demandes sans niveauPdr : niveau déduit de l'étape ; message pour le support à l'accord final", async () => {
    const { accordFinalPdrReserve } = await import("./index.js");
    const ancien = circuit.map(({ niveauPdr, ...c }) => c);
    expect(peutValiderPdrEnCaisse(d(2, { circuit: ancien }), DG)).toBe(true);
    expect(peutValiderPdrEnCaisse(d(1, { circuit: ancien }), RAF)).toBe(true);
    expect(accordFinalPdrReserve(d(2), SUPPORT)).toBe(true);
    expect(accordFinalPdrReserve(d(2), DG)).toBe(false);
  });
  it("« À valider par moi » pour la RAF et la Direction à leur étape", () => {
    expect(groupePriorite(d(1), RAF)).toBe(1);
    expect(groupePriorite(d(2), DG)).toBe(1);
  });
});
