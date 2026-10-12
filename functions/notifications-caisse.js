// =============================================================
// Caisse — notification au valideur suivant (cahier SAF, point 7)
//
// À chaque écriture d'une demande de ration ou de transport du personnel qui arrive à une
// nouvelle étape, les téléphones des personnes de cette étape reçoivent une notification :
// comptes actifs ayant le rôle de l'étape (et le nom, pour une étape nominative), jetons
// `push_tokens` portant leur `uid` (enregistrés depuis l'application, Caisse ou Maintenance).
// =============================================================
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { notificationValidation, nomCle } from "./shared/caisse/index.js";

const JETON_INVALIDE = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

export const onDemandeCaisseEcrite = onDocumentWritten(
  { document: "demandes/{id}", region: "europe-west1" },
  async (event) => {
    const n = notificationValidation(event.data?.before?.data(), event.data?.after?.data(), event.params.id);
    if (!n || !n.roles.length) return;
    const db = getFirestore();
    const comptes = await db.collection("utilisateurs").where("roleCaisse", "in", n.roles.slice(0, 30)).get();
    const uids = comptes.docs
      .filter((c) => c.data().actif !== false && (!n.nom || nomCle(c.data().nom) === nomCle(n.nom)))
      .map((c) => c.id);
    if (!uids.length) return;
    const jetons = (await Promise.all(
      Array.from({ length: Math.ceil(uids.length / 30) }, (_, i) =>
        db.collection("push_tokens").where("uid", "in", uids.slice(i * 30, i * 30 + 30)).get())
    )).flatMap((s) => s.docs);
    if (!jetons.length) { console.log(`${n.tag} : aucun téléphone abonné pour ${uids.length} valideur(s)`); return; }
    const res = await getMessaging().sendEachForMulticast({
      tokens: jetons.map((d) => d.data().token),
      data: { titre: n.titre, corps: n.corps, url: "/", tag: n.tag },
      webpush: { headers: { Urgency: "high", TTL: "86400" } },
    });
    await Promise.all(res.responses.map((r, i) =>
      (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
    console.log(`${n.tag} : ${res.successCount}/${jetons.length} notification(s) envoyée(s)`);
  }
);
