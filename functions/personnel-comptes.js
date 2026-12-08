// =============================================================
// Liste du personnel tenue à jour à partir des comptes (v378, demande de David du 08/12/2026) : tout compte actif
// absent de caisse_config/personnel y est ajouté automatiquement (création ou modification d'un compte, et rattrapage
// toutes les heures). Rien n'est retiré ni modifié ; un nom très proche d'une personne déjà listée n'est pas ajouté
// (gardé dans `comptesAVerifier` pour la RAF). Le planning reste saisi par la RH.
// =============================================================
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { comptesVersPersonnel } from "./shared/caisse/personnel.js";

export async function synchroniserComptesPersonnel() {
  const db = getFirestore();
  const comptes = (await db.collection("utilisateurs").get()).docs.map((d) => d.data());
  const ref = db.doc("caisse_config/personnel");
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
    if (!liste.length) return { ajouts: [] }; // liste pas encore chargée : rien à compléter
    const { personnel, ajouts, proches } = comptesVersPersonnel(liste, comptes);
    const avant = JSON.stringify(s.data().comptesAVerifier || []);
    if (!ajouts.length && avant === JSON.stringify(proches)) return { ajouts };
    tx.set(ref, {
      personnel, comptesAVerifier: proches,
      ...(ajouts.length ? { modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: null, nom: "Ajout automatique (comptes de l'application)" }, derniersAjoutsComptes: ajouts } : {}),
    }, { merge: true });
    return { ajouts, proches };
  });
}

/** Compte créé ou modifié (nom, activation) : ajouté tout de suite à la liste du personnel s'il n'y est pas */
export const onCompteVersPersonnel = onDocumentWritten({ document: "utilisateurs/{uid}", region: "europe-west1" }, async (event) => {
  const apres = event.data?.after?.data();
  const avant = event.data?.before?.data();
  if (!apres || apres.actif === false || (avant && avant.nom === apres.nom && avant.actif === apres.actif)) return;
  const r = await synchroniserComptesPersonnel();
  if (r.ajouts?.length) console.log("Ajoutés à la liste du personnel :", r.ajouts.join(", "));
});

/** Rattrapage toutes les heures (comptes existants, liste remplacée par la Direction) */
export const comptesPersonnelHoraire = onSchedule({ schedule: "every 60 minutes", region: "europe-west1", timeZone: "Africa/Abidjan" }, async () => {
  const r = await synchroniserComptesPersonnel();
  if (r.ajouts?.length) console.log("Ajoutés à la liste du personnel :", r.ajouts.join(", "));
});
