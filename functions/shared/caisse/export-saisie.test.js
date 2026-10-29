import { describe, it, expect } from "vitest";
import { COLONNES_SAISIE, ligneSaisie, lignesSaisieCaisse, texteSaisie, classementTdb, siteTdb, payeurTdb, valideurTdb, modeTdb, rattacheTdb } from "./export-saisie.js";
import { fusionnerConfig } from "./config.js";
import { SITES } from "../sites.js";
import REF from "./listes-tableau-de-bord.json";

// Demande du SAF du 29/10/2026 : export collé tel quel dans l'onglet SAISIE CAISSE du tableau de bord
const AT = Date.parse("2026-10-29T10:00:00Z");
const base = (o = {}) => ({
  id: "d1", num: "LS-2610-001", type: "route", service: "Opération", site: "Tongon", objet: "Frais de route Tongon", camion: "1112LC01",
  benef: "FOFANA HAROUNA", montant: 6500, frais: 65, total: 6565, mode: "Mobile money (Wave)", fournisseur: "", obs: "",
  statut: "valide", circuit: [{ role: "N1", fait: { by: { nom: "TRAORE IBRAHIMA" } } }, { role: "RAF", fait: { by: { nom: "TANO AXELLE MARIE-ANDREE" } } }, { role: "DG", finale: true, fait: { by: { nom: "SOULAMA LEONIE" } } }],
  paiement: { at: AT, by: { nom: "KONE TILOKENI" }, mode: "Mobile money (Wave)", ref: "" }, recusPaiement: [{ id: "r" }], justificatif: { nature: "facture", photo: {} },
  lignes: [{ lib: "Route", mt: 6500 }], ...o,
});

describe("Export SAISIE CAISSE (SAF, 29/10/2026)", () => {
  it("22 colonnes dans l'ordre B à W ; une ligne par paiement, valeurs du tableau de bord", () => {
    expect(COLONNES_SAISIE).toHaveLength(22);
    const l = ligneSaisie({ type: "paiement", at: AT, montant: -6565, par: { nom: "KONE TILOKENI" } }, base());
    expect(l).toHaveLength(22);
    expect(l).toEqual(["29/10/2026", "Dépense", "Opération", "TONGON", "Péages + pesées + route", "Péages / pesées / pont-bascule", "Frais de route",
      "OPERATION", "Frais de route Tongon", "1112LC01", "FOFANA HAROUNA", 6500, 65, 6565, "Mobile money", "", "Oui", "KONE", "MISS TANO", "", "LS-2610-001", "Oui"]);
  });
  it("acompte : montant du jour, libellé « Acompte (paiement partiel) », observations avec total et acomptes ; dernier acompte = « Solde »", () => {
    const d = base({ total: 100000, montant: 100000, frais: 0, paiement: null, acomptes: [{ montant: 40000, at: AT - 86400000, by: { nom: "ZIGRE SAHIE" } }, { montant: 60000, at: AT, by: { nom: "ZIGRE SAHIE" }, solde: true }] });
    const a1 = ligneSaisie({ type: "paiement", at: AT - 86400000, montant: -40000, note: "Acompte n° 1" }, d);
    expect(a1[8]).toBe("Frais de route Tongon – Acompte (paiement partiel)");
    expect([a1[11], a1[12], a1[13], a1[17]]).toEqual([40000, 0, 40000, "ZIGRE"]);
    expect(a1[20]).toContain("Total de la demande 100 000 F ; acomptes déjà versés : aucun");
    const a2 = ligneSaisie({ type: "paiement", at: AT, montant: -60000, note: "Acompte n° 2" }, { ...d, paiement: { at: AT } });
    expect(a2[8]).toBe("Frais de route Tongon – Solde");
    expect(a2[20]).toContain("40 000 F le 28/10/2026");
  });
  it("seules les sorties d'argent rattachées à une demande ; ordre chronologique ; texte sans en-tête ni total", () => {
    const d = base();
    const ops = [{ type: "paiement", at: AT + 1, montant: -6565, d }, { type: "appro", at: AT, montant: 500000 }, { type: "paiement", at: AT, montant: -6565, d: base({ num: "LS-2610-000" }) }];
    const l = lignesSaisieCaisse(ops);
    expect(l.map((x) => x[20])).toEqual(["LS-2610-000", "LS-2610-001"]);
    const t = texteSaisie(l);
    expect(t.split("\r\n")).toHaveLength(2);
    expect(t.split("\r\n")[0].split("\t")).toHaveLength(22);
    expect(t).not.toContain("Date\t");
  });
  it("ration : nature Ration, type = poste des lignes ; ration d'un autre service = personnel administratif", () => {
    expect(classementTdb(base({ type: "ration", lignes: [{ poste: "Chauffeur" }, { poste: "chauffeur" }] }))).toMatchObject({ nature: "Ration", poste: "Ration / restauration", type: "Chauffeur" });
    expect(classementTdb(base({ type: "ration", service: "HSE" }))).toMatchObject({ nature: "Ration", poste: "Ration personnel administratif", type: "Personnel" });
  });
  it("toutes les valeurs produites existent lettre pour lettre dans l'onglet LISTES (chaque nature × chaque service)", () => {
    const types = fusionnerConfig(null).types.map((t) => t.k);
    for (const service of ["Opération", "Maintenance", "HSE", "Administration", "Comptabilité"]) {
      for (const type of types) {
        const c = classementTdb(base({ type, service }));
        expect(REF.postes[service], `${type} / ${service}`).toContain(c.poste);
        expect(REF.categories, `${type} / ${service}`).toContain(c.categorie);
        expect(REF.types, `${type} / ${service}`).toContain(c.type);
        expect(REF.natures).toContain(c.nature);
      }
      expect(REF.services).toContain(service);
      expect(REF.rattaches).toContain(rattacheTdb(service));
    }
    for (const s of SITES.filter((x) => !["Hors site", "Fonondara/Boundiali"].includes(x))) expect(REF.sites, s).toContain(siteTdb(s));
    for (const m of fusionnerConfig(null).modes) expect(REF.modes).toContain(modeTdb(m));
    for (const n of ["TANO AXELLE MARIE-ANDREE", "KONE TILOKENI", "ZIGRE SAHIE MARC EMMANUEL OKOU", "OUATTARA MAGA KOFFI PATRICK", "SOULAMA LEONIE"]) expect(REF.payeurs).toContain(payeurTdb(n));
    for (const n of ["SOULAMA ADAMA", "TANO AXELLE", "TRAORE IBRAHIMA", "ANOMAN ASSEMIEN BORIS DIDIER", "BOUANDZI ISAAC LOIC KEVANE"]) expect(REF.valides).toContain(valideurTdb(n));
  });
});
