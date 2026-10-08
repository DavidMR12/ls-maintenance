// Paiement groupé (« par masse ») : une demande qui paie plusieurs personnes d'un coup,
// chacune avec son numéro Wave et son montant (transport du personnel, salaires, heures
// supplémentaires, repas, avances, santé). Les lignes de la demande sont générées à partir
// de cette liste, côté application comme côté serveur.

export const TYPES_GROUPES = ["transport", "salaire", "heures_sup", "repas", "avance", "sante"];
export const peutEtreGroupe = (k) => TYPES_GROUPES.includes(k);

/** Numéro mobile money valide : 10 chiffres, ou 13 chiffres commençant par 225 */
export function waveValide(w) {
  const ch = String(w || "").replace(/\D/g, "");
  return ch.length === 10 || (ch.length === 13 && ch.startsWith("225"));
}

/** Liste nettoyée : [{ nom, wave, montant }] (lignes vides retirées, 500 au maximum) */
export function nettoyerGroupe(liste) {
  if (!Array.isArray(liste)) return [];
  return liste
    .map((p) => ({
      nom: String(p?.nom || "").replace(/\s+/g, " ").trim().slice(0, 80),
      wave: String(p?.wave || "").replace(/[^\d+]/g, "").slice(0, 16),
      montant: Math.max(0, Math.round(Number(String(p?.montant ?? "").replace(/[\s ]/g, "")) || 0)),
    }))
    .filter((p) => p.nom || p.montant || p.wave)
    .slice(0, 500);
}

/** Une ligne de montant par personne : « Transport personnel — KONE ALI » */
export const lignesDuGroupe = (groupe, typeNom) =>
  groupe.map((p) => ({ lib: `${typeNom} — ${p.nom || "?"}`, mt: p.montant }));

/** Libellé du bénéficiaire d'un paiement groupé */
export const libelleGroupe = (groupe) => `Paiement groupé — ${groupe.length} personne(s)`;

/**
 * Saisie rapide : une personne par ligne, « nom ; numéro ; montant » (séparateurs ; ou tabulation,
 * comme un copier-coller depuis Excel). Un numéro seul est accepté (nom à compléter ensuite).
 */
export function lireSaisieRapide(texte) {
  return String(texte || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const morceaux = l.split(/[;\t]/).map((x) => x.trim());
    if (morceaux.length === 1 && /^[\d\s+]+$/.test(morceaux[0])) return { nom: "", wave: morceaux[0], montant: "" };
    const [nom = "", wave = "", montant = ""] = morceaux;
    return { nom, wave, montant };
  });
}
