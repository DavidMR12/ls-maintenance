// =============================================================
// Écran gardé au rafraîchissement (demande de David du 09/11/2026) : en actualisant la page dans un navigateur, on
// reste sur l'écran où l'on était (onglet d'un module, sous-onglet). Gardé pour l'onglet du navigateur seulement
// (sessionStorage) ; effacé à la déconnexion. Les écrans qui dépendent d'une fiche ouverte (détail, nouvelle saisie)
// sont listés dans `exclure` : on revient alors à l'écran de départ.
// =============================================================
import { useEffect, useState } from "react";

const PREFIXE = "ls-vue-";

export function lireVue(cle) {
  try { const s = sessionStorage.getItem(PREFIXE + cle); return s === null ? undefined : JSON.parse(s); } catch { return undefined; }
}

export function useVuePersistante(cle, initial, { exclure = [], impose = null } = {}) {
  const [v, setV] = useState(() => {
    // Écran demandé par un lien (notification) : passe avant l'écran gardé
    if (impose !== null && impose !== undefined) return impose;
    const lu = lireVue(cle);
    if (lu !== undefined && lu !== null && !exclure.includes(lu)) return lu;
    return typeof initial === "function" ? initial() : initial;
  });
  useEffect(() => {
    try {
      if (v === undefined || v === null || exclure.includes(v)) sessionStorage.removeItem(PREFIXE + cle);
      else sessionStorage.setItem(PREFIXE + cle, JSON.stringify(v));
    } catch { /* stockage interdit */ }
  }, [cle, v]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV];
}

/** À la déconnexion : la personne suivante repart de l'accueil */
export function oublierVues() {
  try { Object.keys(sessionStorage).filter((k) => k.startsWith(PREFIXE)).forEach((k) => sessionStorage.removeItem(k)); } catch { /* rien */ }
}
