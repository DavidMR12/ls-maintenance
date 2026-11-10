// Blocage des opérations pendant une sanction validée (décision de David du 10/11/2026, v269) — voir shared/rh/sanctions.js
import { getFirestore } from "firebase-admin/firestore";
import { bloquesParSanction, texteBlocageSanction } from "./shared/rh/sanctions.js";

/** Mises à pied et licenciements validés (copie minimale tenue par deciderSanctionRH / annulerSanctionRH) */
export async function lireSanctions() {
  return (await getFirestore().collection("planning_sanctions").get()).docs.map((d) => d.data());
}
/** Refuse l'opération si une des personnes est sous sanction à la date indiquée ; entrees : [{ nom, date }] */
export async function bloquerSiSanction(entrees, sanctions = null) {
  const l = (entrees || []).filter((e) => e?.nom && e?.date);
  if (!l.length) return;
  const b = bloquesParSanction(sanctions || (await lireSanctions()), l);
  if (b.length) throw Object.assign(new Error(texteBlocageSanction(b)), { code: "failed-precondition" });
}
