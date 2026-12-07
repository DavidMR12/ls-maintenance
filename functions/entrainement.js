// =============================================================
// Sites d'entraînement (v376, demande du 07/12/2026) : suppression automatique après la fermeture
// (vendredi 11/12/2026, 17 h, heure d'Abidjan). Supprime les demandes d'entraînement (`entrainement: true` et site
// d'entraînement), leurs fichiers (photos, proformas, reçus, justificatifs) et les compteurs ENT-AAMM ; marque la purge
// dans caisse_config/migrations.entrainement. Rien d'autre n'est touché.
// =============================================================
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestore, FieldValue, FieldPath } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { FIN_ENTRAINEMENT, PREFIXE_ENTRAINEMENT, estDemandeEntrainement, SITES_ENTRAINEMENT } from "./shared/caisse/entrainement.js";

/** Chemins de fichiers de la caisse présents dans une demande (tout champ `path` sous photos/caisse/) */
export function fichiersDe(x, out = new Set()) {
  if (Array.isArray(x)) x.forEach((y) => fichiersDe(y, out));
  else if (x && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      if (k === "path" && typeof v === "string" && v.startsWith("photos/caisse/")) out.add(v);
      else fichiersDe(v, out);
    }
  }
  return out;
}

export async function purgerEntrainement(now = Date.now()) {
  if (now < FIN_ENTRAINEMENT) return { attente: true };
  const db = getFirestore();
  const snap = await db.collection("demandes").where("entrainement", "==", true).get();
  const cibles = snap.docs.filter((d) => estDemandeEntrainement(d.data()));
  let fichiers = 0;
  for (const d of cibles) {
    for (const p of fichiersDe(d.data())) {
      try { await getStorage().bucket().file(p).delete({ ignoreNotFound: true }); fichiers++; } catch (e) { console.warn("Fichier non supprimé :", p, e.message); }
    }
    await d.ref.delete();
  }
  const compteurs = await db.collection("compteurs").where(FieldPath.documentId(), ">=", `${PREFIXE_ENTRAINEMENT}-`).where(FieldPath.documentId(), "<", `${PREFIXE_ENTRAINEMENT}.`).get();
  for (const c of compteurs.docs) await c.ref.delete();
  await db.doc("caisse_config/migrations").set({
    entrainement: { at: now, demandes: cibles.length, fichiers, compteurs: compteurs.size, sites: SITES_ENTRAINEMENT, majLe: FieldValue.serverTimestamp() },
  }, { merge: true });
  return { demandes: cibles.length, fichiers, compteurs: compteurs.size };
}

/** Toutes les heures : rien avant la fermeture ; ensuite, purge (relancée sans effet s'il ne reste rien) */
export const purgeEntrainement = onSchedule({ schedule: "every 60 minutes", region: "europe-west1", timeZone: "Africa/Abidjan" }, async () => {
  const r = await purgerEntrainement();
  if (!r.attente && (r.demandes || r.compteurs)) console.log("Purge des sites d'entraînement :", JSON.stringify(r));
});
