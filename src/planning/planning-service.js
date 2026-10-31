// Module Planning — lecture (abonnements) ; écritures par commandes serveur (functions/planning.js)
import { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfigPlanning, indexPlanning } from "../../functions/shared/planning/index.js";

export function suivrePlanning(callback) {
  return onSnapshot(collection(db, "planning"), (s) => callback(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Planning :", err); callback([]); });
}
export function suivreConfigPlanning(callback) {
  return onSnapshot(doc(db, "planning_config", "config"), (s) => callback(fusionnerConfigPlanning(s.exists() ? s.data() : null)),
    (err) => { console.error("Planning (réglages) :", err); callback(fusionnerConfigPlanning(null)); });
}
/** Lignes de la grille pour ces mois (le mois affiché et ses voisins : les séries de jours peuvent les traverser) */
export function suivreLignes(mois, callback) {
  return onSnapshot(query(collection(db, "planning_lignes"), where("mois", "in", mois)), (s) => callback(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Planning (grille) :", err); callback([]); });
}
export const commandePlanning = (type, data) => appeler(type, data);

/** Planning et réglages pour les autres modules : { docs, index, cfg, pret } */
export function usePlanning() {
  const [docs, setDocs] = useState(null);
  const [cfg, setCfg] = useState(null);
  useEffect(() => suivrePlanning(setDocs), []);
  useEffect(() => suivreConfigPlanning(setCfg), []);
  const index = useMemo(() => indexPlanning(docs || []), [docs]);
  return { docs: docs || [], index, cfg: cfg || fusionnerConfigPlanning(null), pret: docs !== null && cfg !== null };
}
