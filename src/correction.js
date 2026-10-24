// Correction orthographique automatique avant l'enregistrement (LanguageTool, service public gratuit).
// Jamais bloquante : sans réseau, en cas d'erreur ou après 3 s, le texte est enregistré tel quel.
import { appliquerCorrections, aCorriger, URL_LANGUAGETOOL } from "../functions/shared/orthographe.js";

const DELAI_MS = 3000;
const cache = new Map(); // même texte corrigé une seule fois (saisies groupées, nouvel essai)

/** Texte corrigé, ou le texte d'origine si rien n'est à corriger ou si le service ne répond pas */
export async function corrigerTexte(texte) {
  const t = String(texte ?? "");
  if (!aCorriger(t) || (typeof navigator !== "undefined" && navigator.onLine === false)) return t;
  if (cache.has(t)) return cache.get(t);
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const minuterie = setTimeout(() => ctrl?.abort(), DELAI_MS);
  try {
    const rep = await fetch(URL_LANGUAGETOOL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ text: t, language: "fr" }).toString(),
      signal: ctrl?.signal,
    });
    if (!rep.ok) return t;
    const { matches } = await rep.json();
    const res = appliquerCorrections(t, matches).texte;
    cache.set(t, res);
    return res;
  } catch {
    return t;
  } finally {
    clearTimeout(minuterie);
  }
}

/**
 * Corrige les champs texte d'un objet. Le texte d'origine est gardé dans `{champ}_original` quand il change.
 * Ex. : await corrigerChamps(entry, ["description"])
 */
export async function corrigerChamps(obj, champs) {
  const res = { ...obj };
  await Promise.all(champs.map(async (c) => {
    if (typeof res[c] !== "string" || !res[c].trim()) return;
    const corrige = await corrigerTexte(res[c]);
    if (corrige !== res[c]) { res[`${c}_original`] = res[c]; res[c] = corrige; }
  }));
  return res;
}
