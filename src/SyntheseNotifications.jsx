// =============================================================
// Synthèse des notifications (demande de Mme SOULAMA du 21/10/2026) : toutes les notifications reçues, de tous les
// modules, avec « J'ai pris connaissance » ; la Direction générale (et le support) voit aussi celles de toute l'entreprise
// et qui en a pris connaissance ou non. Données : notifications/{id} (functions/journal-notifications.js).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { collection, onSnapshot, orderBy, query, where, limit } from "firebase/firestore";
import { X, Loader2, Check, CheckCheck, Bell, Wrench, Wallet, Truck, Users, Landmark, CalendarCheck, Clock, ExternalLink, ChevronDown, ChevronUp, Inbox, SlidersHorizontal } from "lucide-react";
import { db } from "./firebase";
import { appeler, messageErreur, suivreUtilisateurs } from "./session";
import Select from "./Select";
import { ChargementZone } from "./habillage";

const MODULES = { maintenance: "Maintenance", caisse: "Caisse", operations: "Opérations", rh: "RH", financier: "Financier", pointage: "Pointage" };
const COULEURS = { maintenance: "bg-ls-blue-100 text-ls-blue-800", caisse: "bg-orange-100 text-orange-800", operations: "bg-slate-200 text-slate-800",
  rh: "bg-indigo-100 text-indigo-800", financier: "bg-emerald-100 text-emerald-800", pointage: "bg-teal-100 text-teal-800" };
// Habillage du 09/11/2026 : icône et teinte de chaque module (apparence seulement)
const ICONES = { maintenance: Wrench, caisse: Wallet, operations: Truck, rh: Users, financier: Landmark, pointage: CalendarCheck };
const TEINTES = { maintenance: "from-ls-blue-600 to-ls-blue-500", caisse: "from-ls-orange-500 to-ls-orange-400", operations: "from-slate-600 to-slate-500",
  rh: "from-indigo-600 to-indigo-500", financier: "from-emerald-600 to-emerald-500", pointage: "from-teal-600 to-teal-500" };
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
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
      <div className="sticky top-0 z-10 bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white px-4 py-3 flex items-center gap-3 shadow-lg">
        <span className="w-10 h-10 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><Bell className="w-5 h-5 text-ls-orange-300" /></span>
        <div className="flex-1 min-w-0">
          <div className="font-black text-lg leading-tight">Synthèse des notifications</div>
          <div className="text-[11px] opacity-90">{toutes ? "Toute l'entreprise (Direction)" : "Mes notifications"}</div>
        </div>
        {liste && <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-black whitespace-nowrap">{aMoi.length} à lire</span>}
        <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/15" aria-label="Fermer"><X className="w-5 h-5" /></button>
      </div>
      <div className="max-w-3xl mx-auto p-4 space-y-3">
        {direction && (
          <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-2xl">
            {[[true, "Toute l'entreprise"], [false, "Les miennes"]].map(([k, l]) => (
              <button key={String(k)} onClick={() => setToutes(k)} className={`py-2 rounded-xl font-bold text-sm transition-colors ${toutes === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        )}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><SlidersHorizontal className="w-4 h-4 text-ls-orange-500" /> Filtres</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Select value={filtre} onChange={(e) => setFiltre(e.target.value)} recherche={false} className="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-bold" aria-label="Filtre">
            <option value="a_lire">Pas encore prises en connaissance</option><option value="toutes">Toutes</option>
          </Select>
          <Select value={module} onChange={(e) => setModule(e.target.value)} recherche={false} className="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-bold" aria-label="Module">
            <option value="">Tous les modules</option>{Object.entries(MODULES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Select value={periode} onChange={(e) => setPeriode(e.target.value)} recherche={false} className="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-bold" aria-label="Période">
            {Object.entries(PERIODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </div>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {Object.entries(MODULES).map(([k, l]) => (
            <button key={k} onClick={() => setModule(module === k ? "" : k)}
              className={`relative rounded-2xl p-2 text-left border-2 bg-white shadow-sm transition-colors ${module === k ? "border-ls-orange-500 ring-2 ring-ls-orange-100" : "border-slate-200"}`}>
              {module === k && <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-ls-orange-500 text-white flex items-center justify-center shadow"><Check className="w-3 h-3" /></span>}
              <span className={`w-7 h-7 rounded-xl bg-gradient-to-br ${TEINTES[k]} text-white flex items-center justify-center mb-1`}>{React.createElement(ICONES[k], { className: "w-4 h-4" })}</span>
              <div className="text-[10px] font-bold text-slate-500 leading-tight">{l}</div>
              <div className={`text-lg font-black leading-tight ${parModule[k] ? "text-slate-900" : "text-slate-300"}`}>{parModule[k]}</div>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Chiffres : notifications de la période pas encore prises en connaissance{toutes ? " par au moins un destinataire" : ""}.</p>
        {aMoi.length > 0 && (
          <button disabled={envoi} onClick={() => prendre(aMoi)} className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md">
            <CheckCheck className="w-4 h-4" /> J'ai pris connaissance de tout ce qui est affiché ({Math.min(aMoi.length, 200)})
          </button>
        )}
        {liste === null ? <ChargementZone />
          : !visibles.length ? <div className="bg-white rounded-2xl p-8 text-center border-2 border-dashed border-slate-200 text-slate-500 text-sm space-y-2"><Inbox className="w-10 h-10 mx-auto text-slate-300" /><div className="font-bold">Aucune notification{filtre === "a_lire" ? " en attente" : ""} sur la période.</div></div>
          : (
            <div className="space-y-2">
              {visibles.map((n) => {
                const dest = n.uids || [];
                const vus = dest.filter((u) => n.lus?.[u]);
                const Ic = ICONES[n.module] || Bell;
                return (
                  <div key={n.id} className={`rounded-2xl border bg-white p-3 shadow-sm border-l-[5px] ${lue(n) ? "border-slate-200 border-l-slate-300" : "border-ls-orange-200 border-l-ls-orange-500"}`}>
                    <div className="flex items-start gap-3">
                      <span className={`relative w-10 h-10 rounded-2xl bg-gradient-to-br ${TEINTES[n.module] || "from-slate-500 to-slate-400"} text-white flex items-center justify-center shrink-0 shadow-sm`}>
                        <Ic className="w-5 h-5" />
                        {!lue(n) && <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-ls-orange-500 border-2 border-white" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${COULEURS[n.module] || "bg-slate-100"}`}>{MODULES[n.module] || n.module || "—"}</span>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" />{quand(n.at)}</span>
                        </div>
                        <div className="font-black text-sm text-slate-900 mt-0.5 break-words">{n.titre}</div>
                        <div className="text-xs text-slate-600 break-words">{n.corps}</div>
                        <div className="flex items-center gap-2 flex-wrap mt-2">
                          {n.url && n.url !== "/" && <a href={n.url} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-ls-blue-50 text-ls-blue-700 text-[11px] font-bold"><ExternalLink className="w-3 h-3" /> Ouvrir</a>}
                          {lue(n) ? <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold"><Check className="w-3.5 h-3.5" /> Vu le {quand(n.lus[session.uid])}</span>
                            : <button disabled={envoi} onClick={() => prendre([n.id])} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-[11px] font-bold shadow-sm"><Check className="w-3.5 h-3.5" /> J'ai pris connaissance</button>}
                        </div>
                      </div>
                    </div>
                    {toutes && (
                      <button onClick={() => setOuverte(ouverte === n.id ? null : n.id)} className="mt-2 w-full text-left rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 space-y-1.5">
                        <span className="flex items-center justify-between gap-2 text-[11px] font-bold text-ls-blue-700">
                          <span>{dest.length ? `${vus.length} / ${dest.length} destinataire(s) ont pris connaissance` : "Envoyée aux téléphones abonnés"}</span>
                          {ouverte === n.id ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                        </span>
                        {dest.length > 0 && <span className="block h-1.5 rounded-full bg-slate-200 overflow-hidden"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((vus.length / dest.length) * 100)}%` }} /></span>}
                      </button>
                    )}
                    {toutes && ouverte === n.id && dest.length > 0 && (
                      <div className="mt-1 grid sm:grid-cols-2 gap-1">
                        {dest.map((u) => (
                          <div key={u} className={`text-[11px] px-2 py-1.5 rounded-xl flex items-center gap-2 ${n.lus?.[u] ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                            <span className={`w-6 h-6 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 text-white ${n.lus?.[u] ? "bg-emerald-600" : "bg-amber-500"}`}>{initiales(noms.get(u) || "Compte")}</span>
                            <span className="min-w-0"><b className="block leading-tight break-words">{noms.get(u) || "Compte"}</b>{n.lus?.[u] ? `pris connaissance le ${quand(n.lus[u])}` : "pas encore"}</span>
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
