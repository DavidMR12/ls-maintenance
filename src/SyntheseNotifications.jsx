// =============================================================
// Synthèse des notifications (demande de Mme SOULAMA du 21/10/2026) : toutes les notifications reçues, de tous les
// modules, avec « J'ai pris connaissance » ; la Direction générale (et le support) voit aussi celles de toute l'entreprise
// et qui en a pris connaissance ou non. Données : notifications/{id} (functions/journal-notifications.js).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { collection, onSnapshot, orderBy, query, where, limit } from "firebase/firestore";
import { X, Loader2, Check, CheckCheck, Bell } from "lucide-react";
import { db } from "./firebase";
import { appeler, messageErreur, suivreUtilisateurs } from "./session";
import Select from "./Select";

const MODULES = { maintenance: "Maintenance", caisse: "Caisse", operations: "Opérations", rh: "RH", financier: "Financier", pointage: "Pointage" };
const COULEURS = { maintenance: "bg-ls-blue-100 text-ls-blue-800", caisse: "bg-orange-100 text-orange-800", operations: "bg-slate-200 text-slate-800",
  rh: "bg-indigo-100 text-indigo-800", financier: "bg-emerald-100 text-emerald-800", pointage: "bg-teal-100 text-teal-800" };
const quand = (t) => new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const PERIODES = { 1: "Aujourd'hui (24 h)", 7: "7 derniers jours", 30: "30 derniers jours", 0: "Tout" };

export const estDirectionNotif = (s) => !!s && (s.roleCaisse === "DG" || s.support === true);

/** Abonnement : mes notifications, ou toutes (Direction) */
function useNotifications(session, toutes) {
  const [liste, setListe] = useState(null);
  useEffect(() => {
    setListe(null);
    const q = toutes ? query(collection(db, "notifications"), orderBy("at", "desc"), limit(400))
      : query(collection(db, "notifications"), where("uids", "array-contains", session.uid), orderBy("at", "desc"), limit(300));
    return onSnapshot(q, (s) => setListe(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { console.error("Notifications :", e); setListe([]); });
  }, [session.uid, toutes]);
  return liste;
}

export default function SyntheseNotifications({ session, onToast, onClose }) {
  const direction = estDirectionNotif(session);
  const [toutes, setToutes] = useState(direction);
  const [filtre, setFiltre] = useState("a_lire"); // a_lire | toutes
  const [module, setModule] = useState("");
  const [periode, setPeriode] = useState("7");
  const [ouverte, setOuverte] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [utilisateurs, setUtilisateurs] = useState([]);
  useEffect(() => (direction ? suivreUtilisateurs(setUtilisateurs) : undefined), [direction]);
  const noms = useMemo(() => new Map(utilisateurs.map((u) => [u.uid, u.nom])), [utilisateurs]);
  const liste = useNotifications(session, toutes);
  const lue = (n) => !!n.lus?.[session.uid];
  const depuis = Number(periode) ? Date.now() - Number(periode) * 86400000 : 0;
  // « À prendre en connaissance » : pour moi ; en vue entreprise, notifications dont au moins un destinataire n'a pas pris connaissance
  const nonVue = (n) => (toutes ? (n.uids || []).some((u) => !n.lus?.[u]) && !lue(n) : !lue(n));
  const visibles = (liste || []).filter((n) => n.at >= depuis && (!module || n.module === module) && (filtre === "toutes" || nonVue(n)));
  const aMoi = visibles.filter((n) => !lue(n)).map((n) => n.id);
  const prendre = async (ids) => {
    if (!ids.length) return;
    setEnvoi(true);
    try { const r = await appeler("prendreConnaissance", { ids: ids.slice(0, 200) }); onToast(`✅ Pris connaissance (${r?.n ?? ids.length})`); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const parModule = Object.fromEntries(Object.keys(MODULES).map((k) => [k, (liste || []).filter((n) => n.at >= depuis && n.module === k && nonVue(n)).length]));
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-slate-50 overflow-y-auto">
      <div className="sticky top-0 z-10 bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white px-4 py-3 flex items-center gap-3 shadow">
        <Bell className="w-6 h-6 text-ls-orange-300" />
        <div className="flex-1 min-w-0">
          <div className="font-black text-lg leading-tight">Synthèse des notifications</div>
          <div className="text-[11px] opacity-90">{toutes ? "Toute l'entreprise (Direction)" : "Mes notifications"}</div>
        </div>
        <button onClick={onClose} className="p-2 rounded-lg hover:bg-white/15" aria-label="Fermer"><X className="w-5 h-5" /></button>
      </div>
      <div className="max-w-3xl mx-auto p-4 space-y-3">
        {direction && (
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
            {[[true, "Toute l'entreprise"], [false, "Les miennes"]].map(([k, l]) => (
              <button key={String(k)} onClick={() => setToutes(k)} className={`py-2 rounded-lg font-bold text-sm ${toutes === k ? "bg-white text-ls-blue-700 shadow" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          <Select value={filtre} onChange={(e) => setFiltre(e.target.value)} recherche={false} className="w-full px-2 py-2 rounded-lg border-2 border-slate-200 bg-white text-sm font-bold" aria-label="Filtre">
            <option value="a_lire">Pas encore prises en connaissance</option><option value="toutes">Toutes</option>
          </Select>
          <Select value={module} onChange={(e) => setModule(e.target.value)} recherche={false} className="w-full px-2 py-2 rounded-lg border-2 border-slate-200 bg-white text-sm font-bold" aria-label="Module">
            <option value="">Tous les modules</option>{Object.entries(MODULES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Select value={periode} onChange={(e) => setPeriode(e.target.value)} recherche={false} className="w-full px-2 py-2 rounded-lg border-2 border-slate-200 bg-white text-sm font-bold" aria-label="Période">
            {Object.entries(PERIODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {Object.entries(MODULES).map(([k, l]) => (
            <button key={k} onClick={() => setModule(module === k ? "" : k)} className={`rounded-xl p-2 text-left border-2 ${module === k ? "border-ls-blue-700" : "border-transparent"} ${COULEURS[k]}`}>
              <div className="text-[10px] font-bold uppercase">{l}</div><div className="text-lg font-black">{parModule[k]}</div>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Chiffres : notifications de la période pas encore prises en connaissance{toutes ? " par au moins un destinataire" : ""}.</p>
        {aMoi.length > 0 && (
          <button disabled={envoi} onClick={() => prendre(aMoi)} className="w-full py-2.5 rounded-xl bg-emerald-600 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2">
            <CheckCheck className="w-4 h-4" /> J'ai pris connaissance de tout ce qui est affiché ({Math.min(aMoi.length, 200)})
          </button>
        )}
        {liste === null ? <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>
          : !visibles.length ? <div className="bg-white rounded-xl p-6 text-center border-2 border-dashed border-slate-200 text-slate-500 text-sm">Aucune notification{filtre === "a_lire" ? " en attente" : ""} sur la période.</div>
          : (
            <div className="space-y-2">
              {visibles.map((n) => {
                const dest = n.uids || [];
                const vus = dest.filter((u) => n.lus?.[u]);
                return (
                  <div key={n.id} className={`rounded-xl border-2 bg-white p-3 ${lue(n) ? "border-slate-200" : "border-ls-orange-300"}`}>
                    <div className="flex items-start gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${COULEURS[n.module] || "bg-slate-100"}`}>{MODULES[n.module] || n.module || "—"}</span>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-slate-900">{n.titre}</div>
                        <div className="text-xs text-slate-600">{n.corps}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{quand(n.at)}{n.url && n.url !== "/" ? <> · <a href={n.url} className="text-ls-blue-700 font-bold">Ouvrir</a></> : null}</div>
                      </div>
                      {lue(n) ? <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 shrink-0"><Check className="w-3.5 h-3.5" /> Vu le {quand(n.lus[session.uid])}</span>
                        : <button disabled={envoi} onClick={() => prendre([n.id])} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold shrink-0">J'ai pris connaissance</button>}
                    </div>
                    {toutes && (
                      <button onClick={() => setOuverte(ouverte === n.id ? null : n.id)} className="mt-1.5 text-[11px] font-bold text-ls-blue-700">
                        {dest.length ? `${vus.length} / ${dest.length} destinataire(s) ont pris connaissance` : "Envoyée aux téléphones abonnés"} {ouverte === n.id ? "▲" : "▼"}
                      </button>
                    )}
                    {toutes && ouverte === n.id && dest.length > 0 && (
                      <div className="mt-1 grid sm:grid-cols-2 gap-1">
                        {dest.map((u) => (
                          <div key={u} className={`text-[11px] px-2 py-1 rounded ${n.lus?.[u] ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                            {noms.get(u) || "Compte"} — {n.lus?.[u] ? `pris connaissance le ${quand(n.lus[u])}` : "pas encore"}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        <p className="text-[11px] text-slate-500">Toutes les notifications envoyées depuis le 21/10/2026 sont conservées ici, même sur un téléphone où les notifications ne sont pas activées.</p>
      </div>
    </div>,
    document.body
  );
}
