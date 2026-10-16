// Contenu des étiquettes QR du stock (lues par src/qr/Scanner.jsx, imprimées par src/qr/Etiquettes.jsx)
/** Contenu d'une étiquette : préfixe « LS1 » pour ne pas confondre avec d'autres QR codes */
export const qrArticle = (id) => `LS1:A:${id}`;
export const qrLocalisation = (site, localisation) => `LS1:L:${site}|${localisation}`;
export function lireQr(texte) {
  const t = String(texte || "").trim();
  let m = t.match(/^LS1:A:(.+)$/);
  if (m) return { sorte: "article", id: m[1] };
  m = t.match(/^LS1:L:([^|]*)\|(.+)$/);
  if (m) return { sorte: "localisation", site: m[1], localisation: m[2] };
  return { sorte: "inconnu", texte: t };
}
