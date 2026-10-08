// Liste du personnel (choix des bénéficiaires dans la Caisse) : nettoyage et vérification.
// Stockée dans caisse_config/personnel (lisible par les membres de la caisse uniquement).

const net = (s, max = 80) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Nettoie une liste saisie : noms en majuscules, sans doublon, vides retirés.
 * @returns {{ personnel: Array<{nom, poste, categorie, site}>, erreurs: string[] }}
 */
export function validerPersonnel(liste) {
  const erreurs = [];
  if (!Array.isArray(liste)) return { personnel: [], erreurs: ["Liste du personnel invalide."] };
  const vus = new Set();
  const personnel = [];
  for (const p of liste) {
    const nom = net(p?.nom).toUpperCase();
    if (!nom) continue;
    if (nom.length < 3) { erreurs.push(`Nom trop court : « ${nom} ».`); continue; }
    if (vus.has(nom)) { erreurs.push(`Nom en double : ${nom}.`); continue; }
    vus.add(nom);
    personnel.push({ nom, poste: net(p.poste), categorie: net(p.categorie, 40).toUpperCase() || "AUTRES", site: net(p.site, 40) });
  }
  if (!personnel.length) erreurs.push("La liste du personnel est vide.");
  if (personnel.length > 2000) erreurs.push("Liste trop longue (2 000 personnes au maximum).");
  return { personnel, erreurs };
}
