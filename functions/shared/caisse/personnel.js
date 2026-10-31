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

/** Ajout d'une personne (chauffeur, nouvel employé) : accessible à la RAF, qui ne modifie pas le reste de la liste */
export const peutAjouterPersonne = (u) => u.roles.includes("DG") || u.roles.includes("RAF") || !!u.support;

/** Ajoute une personne à la liste : personne d'autre n'est modifié, un nom déjà présent est refusé */
export function ajouterPersonne(liste, p) {
  const { personnel, erreurs } = validerPersonnel([p]);
  if (erreurs.length) return { personnel: liste, erreurs: [net(p?.nom) ? erreurs[0] : "Nom obligatoire."] };
  const nouveau = personnel[0];
  if (liste.some((x) => x.nom === nouveau.nom)) {
    return { personnel: liste, erreurs: [`${nouveau.nom} est déjà dans la liste. Pour un homonyme, ajoutez un chiffre (ex. ${nouveau.nom} 2).`] };
  }
  return { personnel: [...liste, nouveau], nom: nouveau.nom, erreurs: [] };
}
