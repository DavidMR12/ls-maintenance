import { describe, it, expect } from "vitest";
import {
  CONFIG_DEFAUT, fusionnerConfig, creerDemande, valider, peutValider, peutRefuser, groupePriorite, libelleEtat,
  notificationValidation, avecValidationFinale, ajouterValidationFinale, circuitPour,
} from "./index.js";

// Validation finale de M. ou Mme SOULAMA (demande du SAF du 14/10/2026)
const cfg = fusionnerConfig(JSON.parse(JSON.stringify(CONFIG_DEFAUT)));
const NOW = 1_790_000_000_000;
const u = (uid, roles, x = {}) => ({ uid, nom: `Nom ${uid}`, roles, ...x });
const LEONIE = u("leonie", ["DG"]);
const ADAMA = u("adama", ["DG"]);
const SUPPORT = u("support", ["DG"], { support: true });
const RAF = u("raf", ["RAF"], { payeur: true });
const CAISSE = u("caisse", ["CAISSE"], { payeur: true });
const SUP = u("sup", ["SUP"]);
const form = (o = {}) => ({
  type: "carburant", service: "Administration", site: "Tongon", sites: ["Tongon"], date: "2026-10-14", objet: "Frais de route Tongon",
  lignes: [{ lib: "Route", mt: 20000 }], benef: "KOUASSI JEAN", fournisseur: "Péage", mode: "Espèces",
  executant: "c", executantNom: "Caisse", demandeurNom: "Nom sup", camions: ["1791LR01"], ...o,
});
const demande = (o) => creerDemande(form(o), SUP, cfg, { now: NOW, num: "LS-2610-050", photos: [{ id: "p", label: "Photo" }] });
const finale = (d) => d.circuit.at(-1);

describe("Validation finale M. ou Mme SOULAMA", () => {
  it("dernière étape de toutes les demandes, quel que soit le type ou le montant", () => {
    for (const [service, total, type] of [["Opération", 20000], ["Opération", 900000], ["Maintenance", 20000], ["Administration", 250000, "salaire"], ["Opération", 30000, "ration"], ["Opération", 30000, "transport"]]) {
      const c = circuitPour(service, total, cfg, type).etapes;
      expect(c.at(-1)).toMatchObject({ finale: true, roles: ["DG"], niveau: "SOULAMA" });
      expect(c.slice(0, -1).every((e) => !e.roles.includes("DG"))).toBe(true);
    }
  });
  it("petit montant : la RAF, puis M. ou Mme SOULAMA (plus de validation RAF « ou » Direction)", () => {
    expect(demande().circuit.map((e) => e.label)).toEqual(["Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
  });
  it("un seul des deux suffit ; personne d'autre, ni la caisse ni le support", () => {
    const d = valider(demande(), RAF, cfg, { now: NOW });
    expect(libelleEtat(d)).toBe("En attente de validation – SOULAMA");
    expect(peutValider(d, LEONIE, cfg)).toBe(true);
    expect(peutValider(d, ADAMA, cfg)).toBe(true);
    expect(peutValider(d, SUPPORT, cfg)).toBe(false);
    expect(peutValider(d, CAISSE, cfg)).toBe(false);
    expect(peutValider(d, RAF, cfg)).toBe(false);
    expect(groupePriorite(d, LEONIE)).toBe(1);
    // 18/10/2026 : « À valider par moi » suit peutValider : le support ne voit pas la validation finale comme à valider
    expect(groupePriorite(d, SUPPORT)).not.toBe(1);
    const v = valider(d, ADAMA, cfg, { now: NOW });
    expect(v.statut).toBe("valide");
    expect(finale(v).fait.by.nom).toBe("Nom adama");
  });
  it("pas de paiement avant : la demande reste en attente tant que la validation finale manque", () => {
    const d = valider(demande(), RAF, cfg, { now: NOW });
    expect(d.statut).toBe("attente");
    expect(peutRefuser(d, LEONIE, cfg)).toBe(true);
  });
  it("M. et Mme SOULAMA sont prévenus pour toutes les demandes", () => {
    const d = demande();
    expect(notificationValidation(undefined, d)).toBeNull(); // frais de route : pas de notification à la RAF
    const v = valider(d, RAF, cfg, { now: NOW });
    expect(notificationValidation(d, v)).toMatchObject({ roles: ["DG"], nom: null });
  });
  it("la Direction est retirée des étapes précédentes", () => {
    expect(avecValidationFinale([{ label: "Validation financière", roles: ["RAF", "DG"], fait: null }, { label: "Validation DG", roles: ["DG"], fait: null }])
      .map((e) => e.label)).toEqual(["Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
  });
  it("migration : demandes en attente complétées, validées non payées remises en attente", () => {
    const ancienne = (o) => ({ num: "x", statut: "attente", etape: 0, histo: [], paiement: null, ...o });
    // En attente à la validation financière RAF ou DG
    const a = ajouterValidationFinale(ancienne({ circuit: [{ label: "Validation financière", roles: ["RAF", "DG"], fait: null }] }), NOW);
    expect(a.circuit.map((e) => e.label)).toEqual(["Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
    // Validée par la RAF seule, pas encore payée : revient chez M. ou Mme SOULAMA
    const b = ajouterValidationFinale(ancienne({ statut: "valide", circuit: [{ label: "Validation financière", roles: ["RAF", "DG"], fait: { at: 1 } }] }), NOW);
    expect(b.statut).toBe("attente");
    expect(b.etape).toBe(1);
    expect(finale(b).finale).toBe(true);
    // Dernière étape déjà validée par la Direction : reste à payer
    const c = ajouterValidationFinale(ancienne({ statut: "valide", circuit: [{ roles: ["RAF"], fait: { at: 1 } }, { roles: ["DG"], fait: { at: 2 } }] }), NOW);
    expect(c.statut).toBe("valide");
    expect(finale(c)).toMatchObject({ finale: true, fait: { at: 2 } });
    // Payée, refusée ou déjà migrée : rien
    expect(ajouterValidationFinale(ancienne({ statut: "valide", paiement: { at: 1 }, circuit: [] }), NOW)).toBeNull();
    expect(ajouterValidationFinale(ancienne({ statut: "refuse", circuit: [] }), NOW)).toBeNull();
    expect(ajouterValidationFinale(a, NOW)).toBeNull();
  });
});

describe("Frais de route : premier valideur N1 (SAF, 26/10/2026)", async () => {
  const { fusionnerConfig, CIRCUIT_TRANSPORT_RATION } = await import("./config.js");
  const { TYPES_N1 } = await import("./permissions.js");
  it("le type « route » reçoit le circuit N1 → RAF → Direction et est visible du N1", () => {
    const c = fusionnerConfig(null);
    expect(c.types.find((t) => t.k === "route").circuit).toEqual(CIRCUIT_TRANSPORT_RATION);
    expect(TYPES_N1).toContain("route");
  });
});
