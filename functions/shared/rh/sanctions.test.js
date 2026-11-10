import { describe, it, expect } from "vitest";
import {
  nettoyerSanction, controlerSanction, joursSanction, libelleSanction, peutDeciderSanction, sanctionPlanning, sanctionLe,
  joursDeMiseAPied, executionSanction, compteursSanctions,
} from "./sanctions.js";

// RH3 — décision de David du 10/11/2026 : la RH propose, la Direction valide, puis la sanction est en exécution ;
// le planning signale en rouge et rappelle la sanction.
const base = { cle: "P_YAO_PAUL", type: "mise_a_pied", motif: "Abandon de poste", debut: "2026-11-12", fin: "2026-11-14" };
const ctl = (v) => controlerSanction(nettoyerSanction(v), { aujourdhui: "2026-11-10" });

describe("sanctions : saisie", () => {
  it("contrôles : personne, sanction, motif, dates de la mise à pied", () => {
    expect(ctl(base)).toBeNull();
    expect(ctl({ ...base, cle: "" })).toMatch(/personne/);
    expect(ctl({ ...base, type: "avertissement" })).toMatch(/Choisir la sanction/);
    expect(ctl({ ...base, motif: "x" })).toMatch(/motif/);
    expect(ctl({ ...base, fin: "" })).toMatch(/dernier jour/);
    expect(ctl({ ...base, fin: "2026-11-11" })).toMatch(/précéder/);
    expect(ctl({ ...base, fin: "2027-03-01" })).toMatch(/plus de 90 jours/);
    expect(ctl({ ...base, debut: "2028-11-12", fin: "2028-11-13" })).toMatch(/année/);
    expect(ctl({ cle: "P_X", type: "blame", motif: "Retards répétés", debut: "2026-11-10" })).toBeNull();
    expect(nettoyerSanction({ cle: "P_X", type: "blame", motif: "Retards", debut: "2026-11-10", fin: "2026-11-12" }).fin).toBe("");
  });
  it("durée et libellé", () => {
    expect(joursSanction(base)).toBe(3);
    expect(joursDeMiseAPied(base)).toEqual(["2026-11-12", "2026-11-13", "2026-11-14"]);
    expect(libelleSanction(base)).toBe("Mise à pied du 12/11/2026 au 14/11/2026 (3 jours)");
    expect(libelleSanction({ type: "licenciement", debut: "2026-12-01" })).toBe("Licenciement à compter du 01/12/2026");
  });
});

describe("sanctions : décision et planning", () => {
  it("seule la Direction décide, jamais le support ni l'auteur", () => {
    const s = { par: { uid: "rh" } };
    expect(peutDeciderSanction({ uid: "dg", roleCaisse: "DG" }, s)).toBe(true);
    expect(peutDeciderSanction({ uid: "rh", roleCaisse: "DG" }, s)).toBe(false);
    expect(peutDeciderSanction({ uid: "sup", roleCaisse: "DG", support: true }, s)).toBe(false);
    expect(peutDeciderSanction({ uid: "raf", roleCaisse: "RAF" }, s)).toBe(false);
  });
  it("le planning ne reçoit que les mises à pied et licenciements validés, sans motif", () => {
    const s = { ...base, statut: "validee", personne: { nom: "Yao Paul" }, decision: { at: 5 } };
    expect(sanctionPlanning({ ...s, statut: "proposee" })).toBeNull();
    expect(sanctionPlanning({ ...s, type: "blame" })).toBeNull();
    const p = sanctionPlanning(s);
    expect(p).toEqual({ cle: "YAO PAUL", nom: "Yao Paul", type: "mise_a_pied", libelle: libelleSanction(s), debut: "2026-11-12", fin: "2026-11-14", valideeLe: 5 });
    expect(JSON.stringify(p)).not.toMatch(/Abandon/);
    expect(sanctionLe([p], "YAO PAUL", "2026-11-13")).toBe(p);
    expect(sanctionLe([p], "PAUL YAO", "2026-11-12")).toBe(p);
    expect(sanctionLe([p], "YAO PAUL", "2026-11-15")).toBeNull();
    const l = sanctionPlanning({ ...s, type: "licenciement", debut: "2026-12-01", fin: "" });
    expect(sanctionLe([l], "YAO PAUL", "2027-01-05")).toBe(l);
    expect(sanctionLe([l], "YAO PAUL", "2026-11-30")).toBeNull();
  });
  it("exécution et compteurs", () => {
    const s = { ...base, statut: "validee", personne: { cle: "P1", nom: "A" } };
    expect(executionSanction(s, "2026-11-10")).toBe("a_venir");
    expect(executionSanction(s, "2026-11-13")).toBe("en_cours");
    expect(executionSanction(s, "2026-11-20")).toBe("terminee");
    expect(executionSanction({ ...s, statut: "proposee" }, "2026-11-13")).toBeNull();
    const c = compteursSanctions([s, { ...s, type: "blame", fin: "" }, { ...s, statut: "refusee" }], { annee: "2026" });
    expect(c).toEqual([{ cle: "P1", nom: "A", blame: 1, mise_a_pied: 1, licenciement: 0, joursMiseAPied: 3 }]);
  });
});
