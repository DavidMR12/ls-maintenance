// =============================================================
// Formation du 19/10/2026 (point 1) : suppression d'une saisie erronée, réservée à la Direction générale (et au
// support technique). La saisie est copiée dans `suppressions/{id}` (collection, id, contenu, qui, quand, motif)
// avant d'être supprimée : rien n'est perdu, tout est historisé.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";

const db = () => getFirestore();
class ErreurSuppression extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurSuppression(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** Collections dont la Direction peut supprimer une saisie */
export const COLLECTIONS_SUPPRIMABLES = { entries: "Saisie Maintenance" };

async function supprimerSaisie(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  if (!(t.c === "DG" || t.t === true)) refus("Suppression réservée à la Direction générale.", "permission-denied");
  const collection = texte(request.data?.collection, 40);
  if (!COLLECTIONS_SUPPRIMABLES[collection]) refus("Type de saisie non supprimable.", "invalid-argument");
  const id = texte(request.data?.id, 120);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de la suppression.");
  const ref = db().doc(`${collection}/${id}`);
  const trace = db().collection("suppressions").doc();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Saisie introuvable (déjà supprimée ?).", "not-found");
    tx.set(trace, { collection, libelle: COLLECTIONS_SUPPRIMABLES[collection], docId: id, donnees: s.data(), motif, par: { uid: request.auth.uid, nom: request.auth.nom || "" }, at: Date.now() });
    tx.delete(ref);
  });
  return { ok: true, trace: trace.id };
}

export const COMMANDES_SUPPRESSION = { supprimerSaisie };
