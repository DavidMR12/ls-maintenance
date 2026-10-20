// Profil HSE (demande du SAF du 16/10/2026) : demandeur en caisse, alertes d'achats répétés, équipes HSE dans les Opérations.
import { describe, it, expect } from "vitest";
import { peutVoirDemande, voitToutesLesDemandes, peutValider } from "./caisse/permissions.js";
import { peutVoirSolde } from "./caisse/solde.js";
import { fusionnerConfig } from "./caisse/config.js";
import { fusionnerConfigOps, peutDeclarerEquipe, peutEcrireSur } from "./operations/index.js";
import comptes from "./comptes-initiaux.json" with { type: "json" };

const hse = { uid: "assero", nom: "ASSERO MARTIN", roles: ["HSE"], roleCaisse: "HSE" };

describe("Profil HSE", () => {
  it("caisse : voit ses demandes seulement, ne valide pas, pas de solde", () => {
    expect(voitToutesLesDemandes(hse)).toBe(false);
    expect(peutVoirDemande({ demandeur: { uid: "assero" } }, hse)).toBe(true);
    expect(peutVoirDemande({ demandeur: { uid: "autre" } }, hse)).toBe(false);
    const d = { statut: "attente", etape: 0, circuit: [{ role: "RAF" }], demandeur: { uid: "x" }, fournisseur: "Fournisseur" };
    expect(peutValider(d, hse, fusionnerConfig(null))).toBe(false);
    expect(peutVoirSolde(hse)).toBe(false);
  });
  it("compte ASSERO MARTIN prévu avec le profil HSE ; destinataire des achats répétés par défaut", () => {
    expect(comptes.comptes.find((c) => c.nom === "ASSERO MARTIN")).toMatchObject({ roleCaisse: "HSE", roleMaintenance: "consultation" });
    expect(fusionnerConfig(null).destinatairesRepetition).toContain("ASSERO MARTIN");
  });
  it("opérations : le responsable HSE déclare les équipes HSE de tous les sites, rien d'autre", () => {
    const cfg = fusionnerConfigOps({ hse: [{ uid: "assero", nom: "ASSERO MARTIN" }] });
    expect(cfg.acteurUids).toContain("assero");
    expect(peutDeclarerEquipe(hse, cfg, "Tongon", "hse")).toBe(true);
    expect(peutDeclarerEquipe(hse, cfg, "Nassian", "hse")).toBe(true);
    expect(peutDeclarerEquipe(hse, cfg, "Tongon", "maintenance")).toBe(false);
    expect(peutEcrireSur(hse, cfg, "Tongon")).toBe(false);
  });
});
