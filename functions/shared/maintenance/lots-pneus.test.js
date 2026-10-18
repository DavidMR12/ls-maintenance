// Avenant V94b : lots de pneus « séries à compléter » (logique pure)
import { describe, it, expect } from "vitest";
import { etatLot, ajouterSeries, peutReceptionnerLot, lotDeReprise, relancesSeries, controlerLot, nettoyerLot } from "./lots-pneus.js";

const cfg = { responsables: [{ uid: "kamara" }], coordinateurs: [{ uid: "ibra" }], maintenance: [{ uid: "boris" }], superviseurs: [{ uid: "supT", sites: ["Tongon"] }] };
describe("Lots de pneus", () => {
  it("réception : superviseurs du site, responsables des opérations, coordinateur, responsable Maintenance, Direction", () => {
    expect(["supT", "kamara", "ibra", "boris"].map((uid) => peutReceptionnerLot({ uid }, cfg, "Tongon"))).toEqual([true, true, true, true]);
    expect([peutReceptionnerLot({ uid: "supT" }, cfg, "Fonondara"), peutReceptionnerLot({ uid: "x" }, cfg, "Tongon"), peutReceptionnerLot({ uid: "x", roleCaisse: "DG" }, cfg, "Tongon")]).toEqual([true, false, true]); // superviseur : tous les sites (18/10/2026)
  });
  it("contrôles du lot et avancement ; les pneus sans numéro n'existent pas dans le registre", () => {
    expect(controlerLot(nettoyerLot({ site: "Tongon", qte: "0", date: "2026-10-17" }))).toEqual([expect.stringMatching(/quantité/), expect.stringMatching(/dimension/)]);
    const lot = { num: "PN-2610-001", site: "Tongon", qte: 12, dim: "315/80 R22.5", series: [] };
    const r = ajouterSeries(lot, ["a1234", "B 5678"], {}, { now: Date.parse("2026-10-17T10:00:00Z") });
    expect(r.series).toEqual(["A1234", "B 5678"]);
    expect(r.pneus.map((p) => [p.cle, p.location, p.lieu, p.lot])).toEqual([["A1234", "STOCK", "Tongon", "PN-2610-001"], ["B-5678", "STOCK", "Tongon", "PN-2610-001"]]);
    expect(etatLot({ ...lot, series: r.series })).toEqual({ recus: 12, identifies: 2, reste: 10, statut: "series_a_completer" });
    expect(() => ajouterSeries(lot, ["AB"], {})).toThrow(/trop court/);
  });
  it("reprise : dimension retrouvée dans la désignation ; relance groupée par site", () => {
    expect(lotDeReprise({ part: "PNEU 12.00 R24 MICHELIN", site: "Tongon", quantity: 8 }, { date: "2026-10-17", motif: "x" })).toMatchObject({ qte: 8, dim: "12.00R24", site: "Tongon" });
    const r = relancesSeries([{ num: "A", site: "Tongon", qte: 12, series: ["1", "2"] }, { num: "B", site: "Tongon", qte: 3, series: ["1", "2", "3"] }, { num: "C", site: "Fonondara", qte: 4, series: [] }]);
    expect(r.map((x) => [x.site, x.reste, x.lots.length])).toEqual([["Tongon", 10, 1], ["Fonondara", 4, 1]]);
  });
});
