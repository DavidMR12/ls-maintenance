// =============================================================
// Alerte quand les données ne se chargent pas (demande de David du 07/11/2026, après le cas de M. N'dri à Fonondara :
// Pointage absent du portail et listes du personnel vides, sans aucun message).
// Témoin : les réglages du Pointage (lisibles par tout compte actif). Sans réponse du serveur au bout de 15 s → bandeau
// « réseau trop faible » ; refus du serveur → « déconnectez-vous puis reconnectez-vous » ; bouton Réessayer.
// =============================================================
import React, { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { WifiOff, RefreshCw, X } from "lucide-react";
import { db } from "./firebase";

export const DELAI_ALERTE_MS = 15000;

export default function AlerteChargement({ actif = true }) {
  const [etat, setEtat] = useState("attente"); // attente | ok | lent | refuse
  const [enLigne, setEnLigne] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [masque, setMasque] = useState(false);
  useEffect(() => {
    const maj = () => setEnLigne(navigator.onLine);
    window.addEventListener("online", maj); window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);
  useEffect(() => {
    if (!actif) return undefined;
    let serveur = false;
    const minuteur = setTimeout(() => { if (!serveur) setEtat((e) => (e === "refuse" ? e : "lent")); }, DELAI_ALERTE_MS);
    const arreter = onSnapshot(doc(db, "pointage_config", "config"), { includeMetadataChanges: true },
      (s) => { if (!s.metadata.fromCache) { serveur = true; setEtat("ok"); } },
      (err) => { console.error("Chargement des données :", err); setEtat(err?.code === "permission-denied" || err?.code === "unauthenticated" ? "refuse" : "lent"); });
    return () => { clearTimeout(minuteur); arreter(); };
  }, [actif]);

  if (!actif || masque || etat === "ok" || etat === "attente") return null;
  const refuse = etat === "refuse";
  return (
    <div role="alert" className="fixed top-0 inset-x-0 z-[70] px-2 pt-2 pointer-events-none">
      <div className={`pointer-events-auto max-w-3xl mx-auto rounded-xl shadow-xl border-2 p-3 text-sm flex items-start gap-2 ${refuse ? "bg-red-50 border-red-400 text-red-900" : "bg-amber-50 border-amber-400 text-amber-900"}`}>
        <WifiOff className="w-5 h-5 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="font-black">{refuse ? "Les données sont refusées par le serveur" : !enLigne ? "Pas de réseau" : "Les données ne se chargent pas"}</div>
          <p>{refuse
            ? "Déconnectez-vous puis reconnectez-vous. Si le message revient, prévenez le support."
            : `${!enLigne ? "Le téléphone n'a pas de connexion." : "Le réseau est trop faible ou coupé."} Des modules (Pointage…) et des listes (personnel, chauffeurs) peuvent manquer ou ne pas être à jour. Mettez-vous sur un meilleur réseau, puis touchez « Réessayer ».`}</p>
          <button type="button" onClick={() => window.location.reload()} className={`mt-1 px-3 py-1.5 rounded-xl text-white font-bold text-xs inline-flex items-center gap-1 ${refuse ? "bg-gradient-to-r from-red-600 to-red-500" : "bg-gradient-to-r from-amber-500 to-amber-400"}`}>
            <RefreshCw className="w-3.5 h-3.5" /> Réessayer
          </button>
        </div>
        <button type="button" onClick={() => setMasque(true)} aria-label="Fermer le message" className="p-1 opacity-70"><X className="w-4 h-4" /></button>
      </div>
    </div>
  );
}
