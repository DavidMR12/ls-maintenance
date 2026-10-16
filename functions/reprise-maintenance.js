// =============================================================
// Caisse — reprise automatique des achats du module Maintenance (réponse du SAF, 14/10/2026)
//
// onEntreeMaintenanceEcrite : à chaque écriture d'une saisie `entries/{id}` qui est (ou était) un achat,
//   la demande `demandes/mnt-{id}` est créée ou mise à jour dans une transaction (numéro LS-AAMM-NNN
//   attribué à la création), selon shared/caisse/reprise-maintenance.js.
// onDemandeRepriseEcrite : l'état de la demande (à payer, payée…) est recopié dans la saisie (`caisse`),
//   pour que la Maintenance voie où en est le paiement sans accès à la Caisse.
// Les deux fonctions n'écrivent que si quelque chose change : pas de boucle.
// =============================================================
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import {
  fusionnerConfig, cleCompteur, formaterNumero, avecEtat, nomCle, decalerJours, JOURS_REPETITION, msDe,
  estAchatMaintenance, synchroniserDemande, idDemandeMaintenance, estRepriseMaintenance, resumePourMaintenance, stable,
} from "./shared/caisse/index.js";

const REGION = "europe-west1";

/** Compte de l'auteur de la saisie (pour qu'il retrouve sa demande dans la Caisse) */
async function uidDuNom(db, nom) {
  if (!nom) return null;
  const snap = await db.collection("utilisateurs").get();
  const c = snap.docs.find((x) => x.data().actif !== false && nomCle(x.data().nom) === nomCle(nom));
  return c ? c.id : null;
}

/** Recopie le résumé de la demande dans la saisie, s'il a changé */
async function recopierDansSaisie(db, idSaisie, idDemande, d) {
  const ref = db.doc(`entries/${idSaisie}`);
  const snap = await ref.get();
  if (!snap.exists) return;
  const resume = resumePourMaintenance(idDemande, d);
  if (stable(snap.data().caisse) === stable(resume)) return;
  await ref.update({ caisse: resume });
}

export const onEntreeMaintenanceEcrite = onDocumentWritten(
  { document: "entries/{id}", region: REGION },
  async (event) => {
    const idSaisie = event.params.id;
    const avant = event.data?.before?.exists ? event.data.before.data() : null;
    const e = event.data?.after?.exists ? event.data.after.data() : null;
    if (!estAchatMaintenance(e) && !estAchatMaintenance(avant)) return;
    const db = getFirestore();
    const configSnap = await db.doc("caisse_config/config").get();
    const config = fusionnerConfig(configSnap.exists ? configSnap.data() : null);
    const demandeurUid = e ? await uidDuNom(db, String(e.maintenancier || "").split(" (")[0]) : null;
    const idDemande = idDemandeMaintenance(idSaisie);
    // Demandes des 90 jours précédents : achat répété pour le même engin (signalé, motif de la saisie)
    const jour = e ? new Date(msDe(e.ts) || Date.now()).toISOString().slice(0, 10) : null;
    const autres = jour
      ? (await db.collection("demandes").where("date", ">=", decalerJours(jour, -JOURS_REPETITION)).get()).docs.map((x) => ({ id: x.id, ...x.data() }))
      : [];
    const ref = db.doc(`demandes/${idDemande}`);
    const ecrite = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const now = Date.now();
      const r = synchroniserDemande(e, snap.exists ? snap.data() : null, { idSaisie, config, now, demandeurUid, autres });
      if (!r) return snap.exists ? snap.data() : null;
      const d = r.demande;
      if (r.creer) {
        const refCompteur = db.doc(`compteurs/${cleCompteur("LS", d.mois)}`);
        const c = await tx.get(refCompteur);
        const n = ((c.exists && c.data().n) || 0) + 1;
        d.num = formaterNumero("LS", d.mois, n);
        tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
      }
      const finale = avecEtat(d);
      tx.set(ref, finale);
      console.log(`Reprise Maintenance ${idSaisie} → ${finale.num} (${finale.etat})`);
      return finale;
    });
    if (ecrite && e) await recopierDansSaisie(db, idSaisie, idDemande, ecrite);
  }
);

export const onDemandeRepriseEcrite = onDocumentWritten(
  { document: "demandes/{id}", region: REGION },
  async (event) => {
    const d = event.data?.after?.exists ? event.data.after.data() : null;
    if (!d || !estRepriseMaintenance(d) || !d.origine?.id) return;
    await recopierDansSaisie(getFirestore(), d.origine.id, event.params.id, d);
  }
);
