// =============================================================
// Tolérance temporaire sur les justificatifs (décision de Mme SOULAMA du 21/10/2026) : jusqu'au dimanche 25/10/2026 à
// 6 h (heure d'Abidjan = UTC), aucune demande n'est bloquée faute de pièce justificative ; à partir de cette heure, toutes
// les restrictions reviennent d'elles-mêmes (photo du devis / de la facture, photo de l'ancienne pièce ou référence,
// photo des articles achetés, blocage à 48 h, photo par ligne d'une demande d'achat, devis avant la RAF, BL à la
// réception, photo du chèque déposé, photo de la facture d'un ancien achat).
// Logique pure, importée par l'application et par les fonctions.
// =============================================================
export const FIN_TOLERANCE_JUSTIFICATIFS = Date.parse("2026-10-25T06:00:00Z");
/** Les justificatifs sont-ils exigés à cet instant ? */
export const justificatifsExiges = (maintenant = Date.now()) => maintenant >= FIN_TOLERANCE_JUSTIFICATIFS;
export const TEXTE_TOLERANCE = "Justificatifs facultatifs jusqu'au dimanche 25/10 à 6 h ; ensuite, ils redeviennent obligatoires.";
