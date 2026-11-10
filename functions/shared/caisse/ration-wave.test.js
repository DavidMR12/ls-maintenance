import { describe, it, expect } from "vitest";
import { nettoyerLigne, controlerLignes, derniersWaves, cleWave, modesPermis, modeImpose, modePermis, payer } from "./index.js";

// Demande de la comptabilité du 10/11/2026 : numéro Wave de la personne qui reçoit le transfert, sur chaque ligne de ration
const ligne = (benef, wave) => ({ date: "2026-11-10", benef, poste: "Chauffeur", engin: "AB-1234-CI", mt: 5000, ...(wave ? { wave } : {}) });
const controler = (v) => {
  const out = [];
  controlerLignes(v, [], { ok: (m) => out.push({ s: "ok", m }), ko: (m) => out.push({ s: "ko", m }), warn: (m) => out.push({ s: "warn", m }) });
  return out;
};

describe("rations : numéro Wave par ligne", () => {
  it("le numéro est gardé sur la ligne, chiffres seulement", () => {
    expect(nettoyerLigne(ligne("SORO DOKATCHENA", "07 07 12 34 56"), "ration")).toMatchObject({ wave: "0707123456" });
    expect(nettoyerLigne(ligne("SORO DOKATCHENA"), "ration")).not.toHaveProperty("wave");
  });
  it("obligatoire sur chaque ligne, avec le nom de la personne", () => {
    const ko = controler({ type: "ration", mode: "Mobile money (Wave)", lignes: [ligne("A B", "0707123456"), ligne("CISSE MOUSSA")] }).filter((c) => c.s === "ko");
    expect(ko.map((c) => c.m)).toEqual(["Numéro Wave à 10 chiffres obligatoire sur chaque ligne (ligne 2 (CISSE MOUSSA))"]);
    expect(controler({ type: "ration", mode: "Mobile money (Wave)", lignes: [ligne("A B", "0707123456")] }).some((c) => c.s === "ko")).toBe(false);
  });
  it("obligatoire aussi en espèces (David, 10/11/2026)", () => {
    expect(controler({ type: "ration", mode: "Espèces", lignes: [ligne("CISSE MOUSSA")] }).some((c) => c.s === "ko")).toBe(true);
    expect(controler({ type: "ration", mode: "Espèces", lignes: [ligne("CISSE MOUSSA", "0707123456")] }).some((c) => c.s === "ko")).toBe(false);
  });
  it("rations : Wave seulement (David, 10/11/2026), à la demande comme au paiement", () => {
    const modes = ["Mobile money (Wave)", "Espèces", "Virement bancaire", "Chèque"];
    expect(modesPermis("ration", modes)).toEqual(["Mobile money (Wave)"]);
    expect(modesPermis("carburant", modes)).toEqual(modes);
    expect(modeImpose("ration", "Espèces", modes)).toBe("Mobile money (Wave)");
    expect(modeImpose("carburant", "Espèces", modes)).toBe("Espèces");
    expect(modePermis("ration", "Espèces")).toBe(false);
    expect(modePermis("ration", "Mobile money (Wave)")).toBe(true);
    const d = { id: "x", type: "ration", statut: "valide", total: 5000, mode: "Espèces", histo: [], circuit: [], demandeur: { uid: "sup" } };
    expect(() => payer(d, { uid: "c", nom: "C", roles: ["CAISSE"], payeur: true }, {}, { now: 1, mode: "Espèces" })).toThrow(/Wave/);
  });
  it("dernier numéro connu par personne (rations et paiements groupés), le plus récent l'emporte", () => {
    const m = derniersWaves([
      { createdAt: 1, lignes: [{ benef: "Coulibaly Tehinan", wave: "0101010101" }] },
      { createdAt: 2, lignes: [{ benef: "COULIBALY TEHINAN", wave: "0202020202" }, { benef: "X", wave: "12" }] },
      { createdAt: 3, groupe: [{ nom: "FANGNIGUE SEYDOU", wave: "05 05 05 05 05" }] },
    ]);
    expect(m.get(cleWave("coulibaly tehinan"))).toBe("0202020202");
    expect(m.get(cleWave("FANGNIGUE SEYDOU"))).toBe("0505050505");
    expect(m.has(cleWave("X"))).toBe(false);
  });
});
