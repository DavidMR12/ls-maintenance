// =============================================================
// Paiement partiel par acomptes et reçus de paiement (demande du SAF du 23/10/2026,
// `Downloads/Demande_David_Classement_Paiement_Partiel_Recus_23-10-2026.docx`, points 2 et 3).
// - Une demande validée peut être payée en plusieurs fois : chaque acompte = date, montant, mode, référence, reçus.
// - Montant déjà payé = somme des acomptes ; reste à payer = total − déjà payé ; un acompte ne dépasse jamais le reste.
// - Tant que le reste est > 0 : état « Paiement partiel » (rubrique « À payer ») ; à 0 : « Payée » (paiement posé).
// - Reçus de paiement (photo ou PDF, plusieurs) joints par la comptabilité (CAISSE, RAF, payeurs habilités), à la
//   demande ou à un acompte précis.
// Logique pure (aucune dépendance Firebase).
// =============================================================

const arrondi = (x) => Math.round(Number(x) || 0);
export const totalDemande = (d) => arrondi(d?.total);
export const acomptesDe = (d) => (Array.isArray(d?.acomptes) ? d.acomptes : []);
/** Montant déjà payé : somme des acomptes, ou le total si la demande a été payée en une fois */
export function montantPaye(d) {
  const a = acomptesDe(d);
  if (a.length) return a.reduce((s, x) => s + arrondi(x.montant), 0);
  return d?.paiement ? totalDemande(d) : 0;
}
export const resteAPayer = (d) => Math.max(0, totalDemande(d) - montantPaye(d));
/** Demande validée, au moins un acompte payé, pas encore soldée */
export const enPaiementPartiel = (d) => d?.statut === "valide" && !d?.paiement && acomptesDe(d).length > 0;

/** Montant saisi (« 150 000 », « 150000 F ») → nombre entier, ou 0 */
export const montantSaisi = (v) => arrondi(String(v ?? "").replace(/[^\d]/g, ""));

/** Message d'erreur pour un acompte, ou "" */
export function controlerAcompte(d, montant) {
  const m = arrondi(montant);
  if (!(m > 0)) return "Indiquez le montant de l'acompte.";
  const reste = resteAPayer(d);
  if (m > reste) return `L'acompte (${new Intl.NumberFormat("fr-FR").format(m)} F) dépasse le reste à payer (${new Intl.NumberFormat("fr-FR").format(reste)} F).`;
  return "";
}

/** Reçus de paiement d'une demande (nouveau format + anciens champs), pour l'affichage */
export function recusDe(d) {
  const l = [];
  if (d?.paiement?.photo) l.push({ id: "paiement", photo: d.paiement.photo, at: d.paiement.at, by: d.paiement.by, note: "Joint au paiement" });
  if (d?.recuPaiement?.photo && !(d.recusPaiement || []).some((r) => r.photo?.path === d.recuPaiement.photo.path)) {
    l.push({ id: "recu", photo: d.recuPaiement.photo, at: d.recuPaiement.at, by: d.recuPaiement.by, note: d.recuPaiement.note });
  }
  for (const r of d?.recusPaiement || []) l.push(r);
  return l;
}
