import { describe, it, expect } from "vitest";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { qrArticle, qrLocalisation, lireQr } from "./codes.js";

/** Image RGBA d'un QR code (4 px par module, marge de 4 modules), comme une étiquette photographiée */
function image(texte) {
  const qr = QRCode.create(texte, { errorCorrectionLevel: "M" });
  const n = qr.modules.size, px = 4, marge = 4, cote = (n + 2 * marge) * px;
  const data = new Uint8ClampedArray(cote * cote * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!qr.modules.get(y, x)) continue;
    for (let dy = 0; dy < px; dy++) for (let dx = 0; dx < px; dx++) {
      const i = (((y + marge) * px + dy) * cote + (x + marge) * px + dx) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
  }
  return { data, cote };
}

describe("étiquettes QR du stock", () => {
  it("une étiquette d'article imprimée est relue et reconnue", () => {
    const { data, cote } = image(qrArticle("mo4x2k9abc"));
    expect(lireQr(jsQR(data, cote, cote).data)).toEqual({ sorte: "article", id: "mo4x2k9abc" });
  });
  it("une étiquette de localisation (accents, tirets) est relue et reconnue", () => {
    const { data, cote } = image(qrLocalisation("Tongon", "Magasin principal — Étagère B3"));
    expect(lireQr(jsQR(data, cote, cote).data)).toEqual({ sorte: "localisation", site: "Tongon", localisation: "Magasin principal — Étagère B3" });
  });
  it("un autre QR code n'est pas pris pour une étiquette LS", () => {
    expect(lireQr("https://exemple.com").sorte).toBe("inconnu");
  });
});
