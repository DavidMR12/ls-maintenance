// Droit de voir le tableau des dépenses de la Maintenance (séparé de l'écran, v334)
export const voitDepensesMaintenance = (s) => !!s && (s.support === true || ["DG", "RAF", "CAISSE", "TECH"].includes(s.roleCaisse));
