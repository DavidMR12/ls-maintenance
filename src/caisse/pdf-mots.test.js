// v360 : dans un tableau PDF, aucun mot (nom, prénom) n'est coupé en deux
import { describe, it, expect, vi } from "vitest";

vi.mock("./ui", () => ({ formatDateHeure: () => "23/11/2026 10:00" }));

const NOMS = ["ANKRA KOMET YVES EMMANUEL", "OUATTARA MAGA KOFFI PATRICK", "TANO AXELLE MARIE-ANDREE", "BOUANDZI ISAAC LOIC KEVANE"];

async function cellules(colonnes, options = {}) {
  const { nouveauDocument } = await import("./pdf.js");
  const { tableau } = await nouveauDocument("Liste des demandes", "", "Support", false);
  const vues = [];
  const head = [colonnes.map((_, i) => `Colonne ${i + 1}`)];
  const body = NOMS.map((n, k) => colonnes.map((c, i) => (i === 3 ? n : `${c} ${k}`)));
  tableau({ head, body, ...options, didDrawCell: (d) => { if (d.section === "body") vues.push({ texte: d.cell.raw, lignes: d.cell.text }); } });
  return vues;
}

describe("PDF : noms jamais coupés", () => {
  it("un tableau de 9 colonnes garde chaque mot entier", async () => {
    const vues = await cellules(["LS-2611-042", "23/11/2026", "Tongon", "nom", "Pièces", "Maintenance", "Mobile money (Wave)", "Validée", "1 500 000 F"]);
    expect(vues.length).toBeGreaterThan(0);
    for (const v of vues) {
      const mots = new Set(String(v.texte).split(/\s+/));
      for (const ligne of v.lignes) for (const m of ligne.split(/\s+/).filter(Boolean)) expect(mots.has(m), `« ${m} » coupé dans « ${v.texte} »`).toBe(true);
    }
  });
  it("une colonne de largeur fixe trop étroite est élargie", async () => {
    const vues = await cellules(["A", "B", "C", "nom"], { columnStyles: { 3: { cellWidth: 12 } } });
    for (const v of vues.filter((x) => NOMS.includes(x.texte))) {
      const mots = new Set(v.texte.split(/\s+/));
      for (const ligne of v.lignes) for (const m of ligne.split(/\s+/).filter(Boolean)) expect(mots.has(m)).toBe(true);
    }
  });
});
