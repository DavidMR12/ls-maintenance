// v365 : le pingouin de Wave dans les tableaux PDF
import { describe, it, expect, vi } from "vitest";

vi.mock("./ui", () => ({ formatDateHeure: () => "23/11/2026 10:00" }));

describe("pingouin Wave dans les PDF", () => {
  it("reconnaît les textes Wave et mobile money, pas les autres", async () => {
    const { estTexteWave } = await import("./pdf.js");
    expect(estTexteWave("Mobile money (Wave)")).toBe(true);
    expect(estTexteWave("N° Wave")).toBe(true);
    expect(estTexteWave("Espèces")).toBe(false);
    expect(estTexteWave("Microwaves")).toBe(false);
  });
  it("décale le texte et dessine le pingouin dans la cellule", async () => {
    const { nouveauDocument } = await import("./pdf.js");
    const { doc, tableau } = await nouveauDocument("Essai", "", "Support", false);
    const vues = [];
    const tri = doc.triangle.bind(doc);
    let pingouins = 0;
    doc.triangle = (...a) => { pingouins++; return tri(...a); };
    tableau({ head: [["Mode", "N° Wave", "Montant"]], body: [["Mobile money (Wave)", "0700000000", "5 000 F"], ["Espèces", "", "1 000 F"]],
      didDrawCell: (d) => vues.push({ s: d.section, raw: d.cell.raw, gauche: d.cell.padding("left") }) });
    expect(pingouins).toBe(2); // en-tête « N° Wave » et « Mobile money (Wave) »
    const wave = vues.find((v) => v.raw === "Mobile money (Wave)");
    const esp = vues.find((v) => v.raw === "Espèces");
    expect(wave.gauche).toBeGreaterThan(esp.gauche + 3);
    if (process.env.PDF_WAVE) doc.save(process.env.PDF_WAVE);
  });
});
