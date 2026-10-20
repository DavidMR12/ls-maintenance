// Maintenance V5, lot M3 — délais, anomalies comparées, indicateurs (TDB-04 / 05, §22)
import { describe, it, expect } from "vitest";
import { delaisDemande, delaisPar, goulot, comparerAnomalie, indicateursSite, qualiteSaisies, disciplinePhotos, statsAnomalies, chronologieMateriel } from "./rapports.js";

const H = 3600000; const T = (iso) => Date.parse(iso);
const dem = (o = {}) => ({ id: "PDR-1", site: "Tongon", immat: "1791LR01", marque: "HOWO", urgence: "urgente", version: 1, statut: "cloturee",
  lignes: [{ designation: "Plaquettes", fournisseur: "CFAO", famille: "freinage", qte: 2, pu: 45000 }],
  soumiseLe: 0, visas: [1, 2, 3, 4].map((n) => ({ etape: n, decision: "valider", version: 1, at: n * 10 * H })), commandeeLe: 50 * H, livraison: { at: 60 * H }, recueLe: 100 * H, monteeLe: 104 * H, ...o });

describe("M3 — délais de la chaîne des pièces", () => {
  it("chaque étape séparée (approbation, fournisseur, acheminement, montage) ; goulot d'étranglement ; moyennes par fournisseur", () => {
    const x = delaisDemande(dem());
    expect(x).toMatchObject({ approbation: 40 * H, total: 104 * H, etapes: { visa1: 10 * H, commande: 10 * H, reception: 40 * H, montage: 4 * H } });
    expect(goulot([dem(), dem({ recueLe: 150 * H, monteeLe: 154 * H })])).toMatchObject({ etape: "reception", moyenneH: 65 });
    expect(delaisPar([dem(), dem({ lignes: [{ designation: "Filtre", fournisseur: "TOTAL" }] })], "fournisseur").map((g) => [g.cle, g.n, g.totalH])).toEqual([["CFAO", 1, 104], ["TOTAL", 1, 104]]);
  });
});

describe("M3 — anomalies OPÉRATIONS / MAINTENANCE (vue DG)", () => {
  const now = T("2026-10-17T12:00:00Z");
  const m = (etat, conf = now - H, site = "Tongon") => ({ etat, confirmeLe: conf, site });
  it("TDB-04 / 05 : divergence rouge (indisponible côté Opérations, opérationnel côté Maintenance, et inversement) ; site divergent ; « à vérifier » si données anciennes", () => {
    const a = { nature: "indisponible", site: "Tongon", at: now - 2 * H };
    expect(comparerAnomalie(a, m("operationnel"), now)).toMatchObject({ divergence: true, niveau: "rouge" });
    expect(comparerAnomalie(a, m("panne"), now)).toMatchObject({ divergence: false, niveau: "ok" });
    expect(comparerAnomalie({ ...a, nature: "disponible" }, m("panne"), now).divergence).toBe(true);
    expect(comparerAnomalie(a, m("panne", now - H, "Nassian"), now)).toMatchObject({ siteDivergent: true, niveau: "rouge" });
    expect(comparerAnomalie({ ...a, at: now - 0.5 * H }, m("panne", now - H), now)).toMatchObject({ aVerifier: true, niveau: "a_verifier" });
    expect(comparerAnomalie(a, m("operationnel", now - 72 * H), now)).toMatchObject({ etat: "a_confirmer", divergence: false, aVerifier: true });
  });
  it("statistiques : divergentes, ouvertes, délai moyen de résolution", () => {
    const l = [{ at: T("2026-10-10T08:00:00Z"), site: "Tongon", comparaison: { divergence: true }, resoluLe: T("2026-10-10T14:00:00Z") }, { at: T("2026-10-11T08:00:00Z"), site: "Tongon", comparaison: {} }];
    expect(statsAnomalies(l, { du: "2026-10-01", au: "2026-10-31" })).toEqual({ total: 2, divergentes: 1, ouvertes: 1, delaiMoyenH: 6 });
  });
});

describe("M3 — indicateurs par site et période", () => {
  const now = T("2026-10-11T00:00:00Z");
  const parc = [{ cle: "A", site: "Tongon", categorie: "camion" }, { cle: "B", site: "Tongon", categorie: "camion", episode: { debut: T("2026-10-10T00:00:00Z") } }];
  const episodes = [{ cle: "A", debut: T("2026-10-02T00:00:00Z"), fin: T("2026-10-04T12:00:00Z") }];
  const entries = [{ type: "panne", site: "Tongon", ts: "2026-10-02T00:00:00Z", diag_systeme: "freinage" }, { type: "lavage", site: "Tongon", ts: "2026-10-05T00:00:00Z" }, { type: "panne", site: "Nassian", ts: "2026-10-02T00:00:00Z" }];
  it("disponibilité moyenne par le temps, immobilisations, pannes par système, coûts des pièces par matériel", () => {
    const r = indicateursSite({ parc, episodes, entries, demandes: [dem({ soumiseLe: T("2026-10-03T00:00:00Z") })], du: "2026-10-01", au: "2026-10-10", site: "Tongon", maintenant: now });
    // 2 matériels × 10 jours = 480 h ; indisponible 60 h (A) + 24 h (B) = 84 h → 82,5 %
    expect([r.disponibilite, r.immobilisations, r.plus48, r.pannes, r.lavages, r.systemes]).toEqual([82.5, 2, 1, 1, 1, [["freinage", 1]]]);
    expect([r.coutTotal, r.coutsMateriel]).toEqual([90000, [["1791LR01", 90000]]]);
  });
  it("qualité des saisies et discipline des photos", () => {
    const q = qualiteSaisies({ journaux: [{ site: "Tongon", date: "2026-10-02", version: 2, lignes: [{ confirme: true }] }, { site: "Tongon", date: "2026-10-03", lignes: [{ confirme: false }] }], du: "2026-10-01", au: "2026-10-04", site: "Tongon" });
    expect(q).toMatchObject({ jours: 4, signes: 2, sansSaisie: ["2026-10-01", "2026-10-04"], corrections: 1, ras: 1, derniere: "2026-10-03" });
    const t0 = T("2026-10-02T00:00:00Z");
    const p = disciplinePhotos({ entries: [{ id: "a", type: "panne", t0, photoURL: "x" }, { id: "b", type: "panne", t0, photoURL: "x", photoRouge: true }, { id: "c", type: "accident", t0 }],
      suivis: { b: { regulariseLe: t0 + 200 * H } }, du: "2026-10-01", au: "2026-10-31", maintenant: t0 + 300 * H });
    expect(p).toMatchObject({ dossiers: 3, complets: 1, regularises: 1, rouges: 1, retardMoyenH: 200 });
  });
  it("chronologie d'un matériel : états, saisies et demandes de pièces, du plus récent au plus ancien", () => {
    const c = chronologieMateriel("1791-LR-01", { historique: [{ cle: "1791LR01", effectifLe: 3, de: "operationnel", vers: "panne" }], entries: [{ camion: "1791LR01", type: "panne", ts: 2, description: "Fuite" }], demandes: [dem({ soumiseLe: 4 })] });
    expect(c.map((x) => x.quoi)).toEqual(["Demande de pièces", "État", "panne"]);
  });
});
