// Module Planning — lecture (abonnements) ; écritures par commandes serveur (functions/planning.js)
import { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { appeler } from "../session";
import { fusionnerConfigPlanning, indexPlanning, clePlanning } from "../../functions/shared/planning/index.js";
import { casesParPersonne } from "../../functions/shared/planning/grille.js";
import { ENGINS, listeVivante } from "../data/parc";

export function suivrePlanning(callback) {
  return onSnapshot(collection(db, "planning"), (s) => callback(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Planning :", err); callback([]); });
}
/** Mon inscription au planning (document au nom du compte) : Planning → Pointage, 04/11/2026 */
export function suivreMonPlanning(nom, callback) {
  if (!nom) { callback(null); return () => {}; }
  return onSnapshot(doc(db, "planning", clePlanning(nom)), (s) => callback(s.exists() ? s.data() : null), () => callback(null));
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
/** Synthèse de paie arrêtée d'un mois (option B, 10/11/2026) */
export function suivreSynthesePaie(mois, callback) {
  return onSnapshot(doc(db, "planning_syntheses", mois), (s) => callback(s.exists() ? s.data() : false), () => callback(false));
}
/** RH3 — mises à pied et licenciements validés par la Direction (lisibles par le service RH, la comptabilité et la Direction ;
 *  pour les autres comptes, la lecture est refusée et la liste reste vide, sans message) */
export function suivreSanctionsPlanning(callback) {
  return onSnapshot(collection(db, "planning_sanctions"), (s) => callback(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => callback([]));
}
/** Camions et engins proposés sur une case du planning : le registre du parc, sans les motos ni les attelages */
export const FLOTTE_PLANNING = listeVivante(() => ENGINS.filter((e) => !["MOTOS", "ATTELAGES"].includes(e.famille))
  .map((e) => ({ immat: e.id, type: e.famille === "CHANTIER" ? "engin" : e.famille === "VL" ? "" : "camion" })));

const decalerMois = (mois, n) => { const [a, m] = mois.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
/** Cases du calendrier autour du mois en cours, pour les autres modules : Map clé → cases */
export function useCasesPlanning() {
  const [lignes, setLignes] = useState([]);
  useEffect(() => { const m = new Date().toISOString().slice(0, 7); return suivreLignes([decalerMois(m, -1), m, decalerMois(m, 1)], setLignes); }, []);
  return useMemo(() => casesParPersonne(lignes), [lignes]);
}

/** Planning et réglages pour les autres modules : { docs, index, cfg, pret } */
export function usePlanning() {
  const [docs, setDocs] = useState(null);
  const [cfg, setCfg] = useState(null);
  useEffect(() => suivrePlanning(setDocs), []);
  useEffect(() => suivreConfigPlanning(setCfg), []);
  const index = useMemo(() => indexPlanning(docs || []), [docs]);
  return { docs: docs || [], index, cfg: cfg || fusionnerConfigPlanning(null), pret: docs !== null && cfg !== null };
}
