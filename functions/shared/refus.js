// =============================================================
// Refus expliqués clairement (demande de David du 08/11/2026) : tout message d'erreur affiché à l'écran est mis en forme
// en « titre / pourquoi / détail par personne / que faire ». Logique pure (aucune dépendance).
// =============================================================

const sansEmoji = (t) => String(t || "").replace(/^[\s❌⚠️⚠📴⛔🚫]+/u, "").trim();
const phrases = (t) => (String(t).match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || []).map((x) => x.trim()).filter(Boolean);

/** Éléments d'une liste « NOM le JJ/MM (raison), NOM (raison) » */
function elementsListe(t) {
  if (!/\(/.test(t)) return [];
  // Parenthèses imbriquées (« pointé(e) ») : on suit la profondeur ; un élément = texte, puis (raison) de premier niveau
  const r = [];
  let quoi = ""; let pourquoi = ""; let prof = 0;
  for (const ch of t) {
    if (ch === "(") { if (prof++ === 0) continue; }
    if (ch === ")") { if (--prof === 0) { r.push({ quoi: quoi.replace(/^[\s,]+/, "").trim(), pourquoi: pourquoi.trim() }); quoi = ""; pourquoi = ""; continue; } }
    if (prof === 0) quoi += ch; else pourquoi += ch;
  }
  // Liste de personnes ou d'éléments nommés en majuscules (« KONE ALI le 08/11 ») ; sinon ce n'est pas une liste
  return prof === 0 && r.length && r.every((x) => x.pourquoi && /^[A-Z0-9][A-Z0-9'’ -]{1,}(\s|$)/.test(x.quoi)) ? r : [];
}

const CONSEILS = [
  [/connexion|réseau|internet|unavailable|network/i, "Pas de connexion", "Vérifiez le réseau (données mobiles ou Wi-Fi), puis réessayez."],
  [/code personnel/i, "Code personnel demandé", "Ouvrez le module avec votre code personnel, puis recommencez."],
  [/mot de passe/i, "Mot de passe", ""],
  [/réservé|seul un responsable|non autorisée|permission/i, "Action réservée", "Cette action est réservée à un autre rôle : demandez à la personne habilitée ou à la Direction."],
  [/pointage confirmé|pointé|pointage/i, "Pointage manquant", ""],
  [/planning/i, "Pas au planning", ""],
  [/trop ancienne|régulariser/i, "Délai dépassé", ""],
];

/**
 * Messages techniques (souvent en anglais : navigateur, Firebase) traduits en français clair (09/11/2026, « randomUUID
 * is not a function » montré à un chauffeur). Le texte d'origine reste en fin de conseil pour le support.
 */
const TECHNIQUES = [
  [/is not a function|is not defined|is not a constructor|cannot read propert|cannot set propert|undefined is not|null is not|unexpected token|syntaxerror|typeerror|referenceerror/i,
    "Téléphone à mettre à jour", "Le navigateur de ce téléphone est trop ancien pour cette partie de l'application",
    "Mettez à jour Chrome ou le navigateur depuis le Play Store, fermez puis rouvrez l'application et réessayez. Si cela continue, envoyez une capture de cet écran au support."],
  [/failed to fetch|networkerror|load failed|network request failed|err_internet|offline/i,
    "Pas de connexion", "Le téléphone n'arrive pas à joindre le serveur", "Vérifiez le réseau (données mobiles ou Wi-Fi), puis réessayez."],
  [/missing or insufficient permissions|permission[-_ ]denied/i,
    "Action réservée", "Votre compte n'a pas le droit de faire cette action", "Fermez puis rouvrez l'application. Si cela continue, demandez à la Direction de vérifier votre rôle."],
  [/quota|storage.*full|no space/i,
    "Mémoire du téléphone pleine", "Le téléphone n'a plus assez de place pour garder cette saisie", "Libérez de la place (photos, vidéos, applications), puis réessayez."],
  [/deadline|timed? ?out|timeout/i,
    "Serveur trop lent", "Le serveur n'a pas répondu à temps", "Réessayez dans un instant ; si le réseau est faible, rapprochez-vous d'une meilleure couverture."],
  [/notallowederror|permission denied by user|not allowed by the user agent/i,
    "Autorisation refusée", "Le téléphone a refusé l'accès (appareil photo, position ou fichiers)", "Autorisez l'accès dans les réglages du navigateur pour ce site, puis réessayez."],
  [/unauthenticated|auth\/|id token|token.*expired/i,
    "Connexion expirée", "Votre connexion à l'application a expiré", "Fermez puis rouvrez l'application ; reconnectez-vous si elle vous le demande."],
];
/** Message en anglais sans accent ni mot français courant : traité comme un message technique */
const estAnglais = (t) => !/[àâçéèêëîïôûùü]/i.test(t) && /\b(the|is|not|failed|error|cannot|unable|invalid|unknown|missing|of|to)\b/i.test(t)
  && !/\b(le|la|les|de|des|du|pas|est|une|un|pour|avec)\b/i.test(t);

/**
 * Message de refus mis en forme : { titre, raison, details: [{ quoi, pourquoi }], conseil }.
 * La première phrase (ou la partie avant la liste) dit pourquoi ; les phrases suivantes disent quoi faire.
 */
export function expliquerRefus(message) {
  const t = sansEmoji(message) || "L'action n'a pas pu être faite.";
  const tech = TECHNIQUES.find(([re]) => re.test(t)) && (estAnglais(t) || /error|exception/i.test(t)) ? TECHNIQUES.find(([re]) => re.test(t)) : null;
  if (tech || estAnglais(t)) {
    const [, titre, raison, conseil] = tech || [null, "Problème technique", "L'application a rencontré un problème technique", "Fermez puis rouvrez l'application et réessayez. Si cela continue, envoyez une capture de cet écran au support."];
    return { titre, raison: raison + ".", details: [], conseil: `${conseil} (Détail pour le support : ${t})` };
  }
  const regle = CONSEILS.find(([re]) => re.test(t));
  // « Introduction : liste (raisons). Suite » → liste détaillée
  const deuxPoints = t.indexOf(" : ");
  let raison = t; let details = []; let suite = [];
  if (deuxPoints > 0) {
    const reste = t.slice(deuxPoints + 3);
    const finListe = reste.search(/\)\.\s/);
    const liste = finListe >= 0 ? reste.slice(0, finListe + 1) : reste;
    const items = elementsListe(liste);
    if (items.length) {
      raison = t.slice(0, deuxPoints).trim();
      details = items;
      suite = finListe >= 0 ? phrases(reste.slice(finListe + 2)) : [];
    }
  }
  if (!details.length) {
    const p = phrases(t);
    raison = p[0] || t;
    suite = p.slice(1);
  }
  const conseil = suite.join(" ") || (regle ? regle[2] : "");
  return { titre: regle ? regle[1] : "Action refusée", raison: raison.replace(/\s*[.:]$/, "") + ".", details, conseil };
}
