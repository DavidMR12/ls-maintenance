// =============================================================
// Lecture d'un tableur Excel (.xlsx) dans le navigateur, sans bibliothèque : un .xlsx est une archive ZIP de fichiers
// XML ; on lit la première feuille et les textes partagés (décompression « deflate-raw » du navigateur).
// Renvoie [{ en-tête: valeur }] (première ligne = en-têtes). Les dates restent des n° de série Excel (dateContrat).
// =============================================================
async function inflate(octets) {
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

/** Fichiers de l'archive ZIP : { nom: Uint8Array } (seulement ceux demandés) */
async function lireZip(buffer, voulus) {
  const v = new DataView(buffer);
  const u8 = new Uint8Array(buffer);
  // Fin du répertoire central (signature 0x06054b50), cherchée depuis la fin
  let fin = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error("Fichier illisible : ce n'est pas un tableur .xlsx.");
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const dec = new TextDecoder();
  const sortie = {};
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const methode = v.getUint16(p + 10, true);
    const taille = v.getUint32(p + 20, true);
    const lNom = v.getUint16(p + 28, true); const lExtra = v.getUint16(p + 30, true); const lCom = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nom = dec.decode(u8.subarray(p + 46, p + 46 + lNom));
    p += 46 + lNom + lExtra + lCom;
    if (!voulus.some((x) => (x instanceof RegExp ? x.test(nom) : x === nom))) continue;
    const debut = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const brut = u8.subarray(debut, debut + taille);
    sortie[nom] = methode === 0 ? brut : await inflate(brut);
  }
  return sortie;
}

const colonne = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

export async function lireXlsx(fichier) {
  if (typeof DecompressionStream === "undefined") throw new Error("Ce navigateur ne sait pas lire les fichiers .xlsx : utilisez Chrome à jour, ou enregistrez le tableur en CSV.");
  const z = await lireZip(await fichier.arrayBuffer(), ["xl/sharedStrings.xml", /^xl\/worksheets\/sheet1\.xml$/]);
  const dec = new TextDecoder();
  const xml = (s) => new DOMParser().parseFromString(dec.decode(s), "application/xml");
  const partages = z["xl/sharedStrings.xml"] ? [...xml(z["xl/sharedStrings.xml"]).getElementsByTagName("si")].map((si) => [...si.getElementsByTagName("t")].map((t) => t.textContent).join("")) : [];
  const feuille = z["xl/worksheets/sheet1.xml"];
  if (!feuille) throw new Error("Première feuille introuvable dans le tableur.");
  const lignes = [...xml(feuille).getElementsByTagName("row")].map((row) => {
    const vals = [];
    for (const c of row.getElementsByTagName("c")) {
      const t = c.getAttribute("t"); const vEl = c.getElementsByTagName("v")[0]; const isEl = c.getElementsByTagName("is")[0];
      let val = vEl ? vEl.textContent : isEl ? isEl.textContent : "";
      if (t === "s") val = partages[Number(val)] ?? "";
      vals[colonne(c.getAttribute("r") || "A")] = val;
    }
    return vals;
  });
  const entetes = (lignes[0] || []).map((x) => String(x || "").trim());
  return lignes.slice(1).filter((l) => l.some((x) => String(x ?? "").trim())).map((l) => Object.fromEntries(entetes.map((h, i) => [h, l[i] ?? ""])));
}

/** CSV (séparateur ; ou ,) → mêmes objets */
export function lireCsv(texte) {
  const lignes = String(texte).split(/\r?\n/).filter((l) => l.trim());
  if (!lignes.length) return [];
  const sep = (lignes[0].match(/;/g) || []).length >= (lignes[0].match(/,/g) || []).length ? ";" : ",";
  const decoupe = (l) => l.split(sep).map((x) => x.replace(/^"|"$/g, "").trim());
  const entetes = decoupe(lignes[0]);
  return lignes.slice(1).map((l) => { const v = decoupe(l); return Object.fromEntries(entetes.map((h, i) => [h, v[i] ?? ""])); });
}
