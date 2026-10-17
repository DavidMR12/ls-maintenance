import { describe, it, expect } from "vitest";
import { bornesDepenses, tableauDepenses, detailMaintenance, seuilsFranchis, groupeService, libelleDepense, fusionnerSeuils, SEUILS_DEPENSES_DEFAUT } from "./depenses.js";

const T = (iso) => Date.parse(`${iso}T10:00:00Z`);
const d = (id, service, total, jour, o = {}) => ({ id, service, total, createdAt: T(jour), statut: "attente", typeNom: "Pièces", ...o });

describe("Tableau de bord des dépenses", () => {
  it("périodes : jour, semaine du lundi au dimanche, mois", () => {
    expect(bornesDepenses("semaine", "2026-10-17")).toEqual({ du: "2026-10-12", au: "2026-10-18" }); // samedi
    expect(bornesDepenses("semaine", "2026-10-12")).toEqual({ du: "2026-10-12", au: "2026-10-18" }); // lundi
    expect(bornesDepenses("semaine", "2026-10-18")).toEqual({ du: "2026-10-12", au: "2026-10-18" }); // dimanche
    expect(bornesDepenses("mois", "2026-02-10")).toEqual({ du: "2026-02-01", au: "2026-02-28" });
  });
  it("totaux par service, part, alerte par service (pas sur le total) ; refusées et annulées exclues ; tous statuts sinon", () => {
    const l = [d("1", "Maintenance", 600000, "2026-10-17"), d("2", "Maintenance", 400000, "2026-10-17", { statut: "valide" }),
      d("3", "Opération", 900000, "2026-10-17", { statut: "valide", paiement: { at: 1 } }), d("4", "HSE", 50000, "2026-10-17", { statut: "refuse" }),
      d("5", "Administration", 100000, "2026-10-17", { statut: "annule" }), d("6", "Opération", 1, "2026-10-16")];
    const t = tableauDepenses(l, { du: "2026-10-17", au: "2026-10-17", seuil: SEUILS_DEPENSES_DEFAUT.jour });
    expect(t.total).toBe(1_900_000);
    const s = Object.fromEntries(t.services.map((x) => [x.service, x]));
    expect([s.Maintenance.total, s.Maintenance.alerte, s.Maintenance.part]).toEqual([1_000_000, true, 52.6]);
    expect([s["Opérations"].total, s["Opérations"].alerte]).toEqual([900000, false]);
    expect(s.HSE.total).toBe(0);
    expect(t.services.map((x) => x.service).slice(0, 4)).toEqual(["Opérations", "HSE", "Maintenance", "RH / Administration"]);
  });
  it("libellé « Service – Nature – Montant » ; Administration = RH", () => {
    expect(libelleDepense(d("1", "Maintenance", 125000, "2026-10-17"))).toBe("Maintenance – Pièces – 125 000 F");
    expect(groupeService("Administration")).toBe("RH / Administration");
  });
  it("maintenance : détail par engin (lignes, puis reste sur les camions) et par nature", () => {
    const l = [d("1", "Maintenance", 300000, "2026-10-17", { lignes: [{ engin: "1791LR01", mt: 200000 }, { engin: "1745KE01", mt: 100000 }] }),
      d("2", "Maintenance", 50000, "2026-10-17", { camions: ["1791LR01"], typeNom: "Prestation de service" }), d("3", "Maintenance", 20000, "2026-10-17")];
    const r = detailMaintenance(l);
    expect(r.parEngin.map((x) => [x.cle, x.total])).toEqual([["1791LR01", 250000], ["1745KE01", 100000], ["Sans immatriculation", 20000]]);
    expect(r.parNature.map((x) => [x.cle, x.total])).toEqual([["Pièces", 320000], ["Prestation de service", 50000]]);
  });
  it("alerte au franchissement seulement (une demande qui fait passer le seuil), pour chaque période concernée", () => {
    const seuils = fusionnerSeuils({ jour: 1000000, semaine: 2500000, mois: 5000000 });
    const autres = [d("a", "Maintenance", 900000, "2026-10-17"), d("b", "Maintenance", 1500000, "2026-10-13"), d("c", "Opération", 5_000_000, "2026-10-17")];
    const nouvelle = d("n", "Maintenance", 200000, "2026-10-17");
    expect(seuilsFranchis(null, nouvelle, autres, seuils).map((x) => x.type)).toEqual(["jour", "semaine"]);
    expect(seuilsFranchis(nouvelle, { ...nouvelle, total: 250000 }, autres, seuils)).toEqual([]); // déjà au-dessus
    expect(seuilsFranchis(null, { ...nouvelle, statut: "refuse" }, autres, seuils)).toEqual([]);
  });
});
