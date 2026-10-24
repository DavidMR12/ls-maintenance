// =============================================================
// Correction orthographique automatique avant l'enregistrement (demande de David du 24/10/2026 : service LanguageTool,
// gratuit ; tickets de panne / incident, demandes d'achat, fermeture des tâches).
// Logique pure : applique les suggestions renvoyées par LanguageTool (`matches`) à un texte, en laissant intacts le
// jargon du terrain : immatriculations, références de pièces et codes (mots avec chiffres), sigles (mots en
// MAJUSCULES), noms propres (mot commençant par une majuscule hors début de phrase), adresses et numéros.
// =============================================================

/** Catégories LanguageTool appliquées (les autres — style, redondances, ponctuation fine — sont ignorées) */
const CATEGORIES_APPLIQUEES = new Set(["TYPOS", "CASING", "CAT_TYPOGRAPHIE", "CAT_GRAMMAIRE", "GRAMMAR",
  "CAT_HOMONYMES_PARONYMES", "CONFUSED_WORDS", "CAT_ELISION"]);
const TYPES_APPLIQUES = new Set(["misspelling", "grammar"]);
/** Suggestion qui ne change que des espaces (espaces fines avant « : », « ; »…) : ignorée */
const queDesEspaces = (a, b) => a.replace(/\s/g, "") === String(b).replace(/\s/g, "");

/** Vocabulaire du terrain inconnu du dictionnaire (jamais « corrigé ») */
export const LEXIQUE = ["pneumaticien", "maintenancier", "maintenanciers", "horametre", "horamètre", "adblue", "decanteur",
  "décanteur", "niveleuse", "chargeuse", "porte-char", "benne", "sinotruk", "sinotruck", "howo", "shacman", "tongon",
  "tengrela", "tengréla", "soubre", "soubré", "dispatcheur", "graissage", "reniflard", "cardan", "durite", "durites",
  "goujon", "goujons", "silentbloc", "silentblocs", "alternateur", "démarreur", "injecteur", "injecteurs", "vidange", "proforma"];
const LEXIQUE_NORM = new Set(LEXIQUE.map((m) => m.toLowerCase()));

/** Distance d'édition (Levenshtein) */
function distance(a, b) {
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    for (let j = 1; j <= b.length; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cour;
  }
  return prec[b.length];
}
/** Faute de frappe : on ne remplace que par un mot proche (sinon le mot est sans doute du jargon) */
const suggestionProche = (avant, apres) => distance(avant.toLowerCase(), String(apres).toLowerCase()) <= Math.max(2, Math.round(avant.length * 0.25));

/** Le mot visé doit-il rester tel quel ? */
export function motProtege(mot, texte, offset) {
  const m = String(mot || "");
  if (!m.trim()) return false;
  if (LEXIQUE_NORM.has(m.trim().toLowerCase())) return true;
  if (/\d/.test(m)) return true; // 1791LR01, WG9100443050, 12.00R20, 3e
  if (/^[A-ZÀ-Ý0-9\-./]{2,}$/.test(m.replace(/\s+/g, ""))) return true; // HOWO, CAT, OT, PDR, AdBlue en majuscules
  if (/[@/\\_]/.test(m)) return true; // adresses, chemins, codes
  // Nom propre : majuscule initiale qui n'est pas en début de phrase
  if (/^[A-ZÀ-Ý]/.test(m)) {
    const avant = String(texte).slice(0, offset).trimEnd();
    if (avant && !/[.!?:\n]$/.test(avant)) return true;
  }
  return false;
}

/**
 * Applique les corrections : première suggestion de chaque erreur d'orthographe / grammaire, de la fin vers le début.
 * Renvoie { texte, corrections: [{ avant, apres, regle }] }.
 */
export function appliquerCorrections(texte, matches = []) {
  const t = String(texte ?? "");
  const retenues = (Array.isArray(matches) ? matches : [])
    .filter((m) => Number.isInteger(m?.offset) && Number.isInteger(m?.length) && m.length > 0 && m.offset + m.length <= t.length)
    .filter((m) => m.replacements?.[0]?.value != null)
    .filter((m) => TYPES_APPLIQUES.has(m.rule?.issueType) || CATEGORIES_APPLIQUEES.has(m.rule?.category?.id))
    .filter((m) => m.rule?.issueType !== "misspelling" || suggestionProche(t.slice(m.offset, m.offset + m.length), m.replacements[0].value))
    .filter((m) => !queDesEspaces(t.slice(m.offset, m.offset + m.length), m.replacements[0].value))
    .filter((m) => !motProtege(t.slice(m.offset, m.offset + m.length), t, m.offset))
    .sort((a, b) => b.offset - a.offset);
  let res = t; let fin = Infinity; const corrections = [];
  for (const m of retenues) {
    if (m.offset + m.length > fin) continue; // chevauchement : on garde la plus à droite
    const avant = res.slice(m.offset, m.offset + m.length);
    const apres = m.replacements[0].value;
    if (avant === apres) continue;
    res = res.slice(0, m.offset) + apres + res.slice(m.offset + m.length);
    fin = m.offset;
    corrections.unshift({ avant, apres, regle: m.rule?.id || "" });
  }
  return { texte: res, corrections };
}

export const URL_LANGUAGETOOL = "https://api.languagetool.org/v2/check";
/** Textes trop courts ou trop longs : pas d'appel (le service public limite la taille) */
export const aCorriger = (t) => { const s = String(t ?? "").trim(); return s.length >= 4 && s.length <= 5000 && /[a-zà-ÿ]{3}/i.test(s); };
