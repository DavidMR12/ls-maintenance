// Formation du 19/10/2026 (point 4) : à la connexion, le choix du site s'affiche en premier ; les tableaux de bord
// (Opérations, Maintenance) s'ouvrent sur ce site, ou sur la vue générale (""). Chacun peut changer de site à tout moment.
// Préférence gardée sur le téléphone (localStorage) ; la question est reposée à chaque nouvelle connexion (sessionStorage).
const CLE = "ls-site-prefere";
const CLE_SESSION = "ls-site-choisi";
const lire = (stockage, cle) => { try { return stockage.getItem(cle); } catch { return null; } };
const ecrire = (stockage, cle, v) => { try { stockage.setItem(cle, v); } catch { /* stockage indisponible : sans effet */ } };
export const sitePrefere = () => lire(localStorage, CLE) || "";
export const siteDejaChoisi = () => lire(sessionStorage, CLE_SESSION) === "1";
export function choisirSitePrefere(site) {
  ecrire(localStorage, CLE, site || "");
  ecrire(sessionStorage, CLE_SESSION, "1");
}
