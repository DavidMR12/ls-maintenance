// =============================================================
// Schéma des pneus d'un engin (vue de dessus) : configurations d'essieux par famille du parc, positions (E1G…, R1GE…,
// RS / RSR) et géométrie du dessin. Partagé par l'écran Pneumatiques, la réception des lots (avenant V94b) et le
// serveur (contrôle des positions). Aucune dépendance.
// =============================================================
// Configurations : essieux [code, 1 = roues simples | 2 = jumelées] + roue de secours
export const PNEU_CONFIGS = {
  "8x4": { essieux: [["E1", 1], ["E2", 1], ["E3", 2], ["E4", 2]], secours: "RS" },
  "6x4": { essieux: [["E1", 1], ["E2", 2], ["E3", 2]], secours: "RS" },
  "R3": { essieux: [["R1", 2], ["R2", 2], ["R3", 2]], secours: "RSR", remorque: true },
  "4x2": { essieux: [["E1", 1], ["E2", 1]], secours: "RS" },
};
// Engins de chantier et motos : pas de schéma (chenilles / à définir)
export const PNEU_CONFIG_PAR_FAMILLE = {
  BENNES: ["8x4"], "SEMI-REMORQUES": ["6x4", "R3"], CITERNES: ["6x4"], PLATEAUX: ["6x4"],
  "PORTE-CHAR": ["6x4", "R3"], TRACTEURS: ["6x4"], VL: ["4x2"],
};
// Un attelage (sans compteur) n'a pas de schéma propre : ses pneus sont sur celui du porteur
export const pneuConfigs = (engin) => (engin && engin.compteur && PNEU_CONFIG_PAR_FAMILLE[engin.famille]) || [];

export const TIRE_W = 38;
export const TIRE_H = 50;
const X_SIMPLE = { G: 105, D: 255 };
const X_JUMELE = { GE: 78, GI: 124, DI: 236, DE: 282 };

/** Géométrie du schéma vue de dessus (viewBox 360 de large) */
export function schemaPneus(configs) {
  const tires = [];
  const blocks = [];
  const axles = [];
  let y = 12;
  configs.forEach((c) => {
    const cfg = PNEU_CONFIGS[c];
    const top = y;
    y += cfg.remorque ? 22 : 40;
    cfg.essieux.forEach(([code, n]) => {
      const cy = y + TIRE_H / 2;
      const xs = n === 1 ? X_SIMPLE : X_JUMELE;
      Object.entries(xs).forEach(([side, x]) => tires.push({ code: code + side, x, y: cy }));
      axles.push(cy);
      y += TIRE_H + 14;
    });
    tires.push({ code: cfg.secours, x: 180, y: y + TIRE_H / 2, secours: true });
    y += TIRE_H + 10;
    blocks.push({ top, bottom: y, remorque: !!cfg.remorque });
    y += 14;
  });
  return { tires, blocks, axles, height: y };
}

/** Codes de position d'un engin (vide : pas de schéma, ex. engin de chantier ou attelage) */
export const positionsEngin = (engin) => schemaPneus(pneuConfigs(engin)).tires.map((t) => t.code);
/** Forme d'un code de position (contrôle serveur, sans le registre du parc) */
export const estCodePosition = (c) => /^(?:[ER]\d(?:[GD]|[GD][EI])|RS|RSR)$/.test(String(c || ""));
