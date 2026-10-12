// Filtres de la liste des demandes par date et par montant (demande du SAF, « Ajout filtre application
// dépense », octobre 2026) : par jour, par période, par mois ; montant minimum et / ou maximum ; date de
// création de la demande, ou date de paiement (onglet « Payées »). Cumulables avec les onglets et les
// autres filtres.
import { formatF } from "./outils.js";

export const FILTRE_DATE_VIDE = { mode: "", jour: "", debut: "", fin: "", mois: "", champ: "creation", min: "", max: "" };

const debutJour = (iso) => { const [a, m, j] = iso.split("-").map(Number); return new Date(a, m - 1, j).getTime(); };

/** Plage de dates du filtre en millisecondes { de, a } (bornes incluses), ou null si aucun filtre de date complet */
export function plageDuFiltre(f) {
  if (f.mode === "jour" && f.jour) return { de: debutJour(f.jour), a: debutJour(f.jour) + 86400000 - 1 };
  if (f.mode === "periode" && f.debut && f.fin && f.debut <= f.fin) return { de: debutJour(f.debut), a: debutJour(f.fin) + 86400000 - 1 };
  if (f.mode === "mois" && /^\d{4}-\d{2}$/.test(f.mois)) {
    const [a, m] = f.mois.split("-").map(Number);
    return { de: new Date(a, m - 1, 1).getTime(), a: new Date(a, m, 1).getTime() - 1 };
  }
  return null;
}

/** Date filtrée d'une demande : création, ou paiement */
export const dateFiltree = (d, champ) => (champ === "paiement" ? d.paiement?.at ?? null : d.createdAt ?? null);

const montant = (v) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

/** Un filtre (date ou montant) est-il en cours ? */
export const filtreActif = (f) => !!plageDuFiltre(f) || montant(f.min) !== null || montant(f.max) !== null;

/** Applique le filtre de date (création ou paiement) et de montant (total de la demande) */
export function filtrerParDateEtMontant(liste, f) {
  const plage = plageDuFiltre(f);
  const min = montant(f.min);
  const max = montant(f.max);
  return liste.filter((d) => {
    if (plage) {
      const t = dateFiltree(d, f.champ);
      if (t === null || t < plage.de || t > plage.a) return false;
    }
    const total = Number(d.total) || 0;
    if (min !== null && total < min) return false;
    if (max !== null && total > max) return false;
    return true;
  });
}

/** Résumé lisible du filtre (sous-titre du PDF) */
export function resumeFiltre(f) {
  const quand = f.champ === "paiement" ? "payées" : "créées";
  const fr = (iso) => iso.split("-").reverse().join("/");
  const parties = [];
  if (plageDuFiltre(f)) {
    if (f.mode === "jour") parties.push(`${quand} le ${fr(f.jour)}`);
    if (f.mode === "periode") parties.push(`${quand} du ${fr(f.debut)} au ${fr(f.fin)}`);
    if (f.mode === "mois") parties.push(`${quand} en ${f.mois.split("-").reverse().join("/")}`);
  }
  const min = montant(f.min);
  const max = montant(f.max);
  const n = (x) => formatF(x).replace(/ F$/, "");
  if (min !== null && max !== null) parties.push(`montant de ${n(min)} à ${n(max)} F`);
  else if (min !== null) parties.push(`montant d'au moins ${n(min)} F`);
  else if (max !== null) parties.push(`montant d'au plus ${n(max)} F`);
  return parties.join(" · ");
}
