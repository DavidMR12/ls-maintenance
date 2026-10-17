// =============================================================
// Avenant V94 (§5, lot V94b) : Stock > Pneumatiques. Même source que le registre Pneumatiques (pas de stock parallèle) :
// pneus en stock par site, lots reçus « séries à compléter » (unités sans n° de série indisponibles), réception d'un lot,
// ajout des numéros de série, reprise contrôlée des pneus saisis comme pièces. Écritures : functions/maintenance-lots.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { CircleDot, Plus, Loader2 } from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { lireSeries } from "../../functions/shared/caisse/pneus.js";
import { etatLot, peutReceptionnerLot, ORIGINES_LOT, QUALITES_LOT, MAX_LOT } from "../../functions/shared/maintenance/lots-pneus.js";
import { HORS_SITE } from "../../functions/shared/operations/index.js";
import { commandeMnt } from "./maintenance-service";

async function lancer(onToast, type, data, message) {
  try { const r = await commandeMnt(type, data); if (message) onToast("✅ " + (typeof message === "function" ? message(r) : message)); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}
export function useLotsPneus() {
  const [l, setL] = useState(null);
  useEffect(() => onSnapshot(collection(db, "lots_pneus"), (s) => setL(s.docs.map((d) => ({ num: d.id, ...d.data() }))), () => setL([])), []);
  return l;
}

export function OngletPneumatiques({ session, cfgOps, sites, pneus, site, onToast }) {
  const lots = useLotsPneus();
  const [reception, setReception] = useState(false);
  const [completer, setCompleter] = useState(null);
  const liste = useMemo(() => Object.values(pneus || {}), [pneus]);
  const duSite = (s) => !site || s === site;
  const parSite = useMemo(() => {
    const m = {};
    for (const p of liste) {
      const s = p.location === "CAMION" ? null : p.lieu || "?";
      if (!s || !duSite(s)) continue;
      const x = (m[s] ||= { stock: 0, reparation: 0 });
      if (p.location === "STOCK") x.stock++; else if (["REPARATION", "RECHAPAGE"].includes(p.location)) x.reparation++;
    }
    return m;
  }, [liste, site]); // eslint-disable-line react-hooks/exhaustive-deps
  const montes = liste.filter((p) => p.location === "CAMION").length;
  const aCompleter = (lots || []).filter((l) => etatLot(l).statut === "series_a_completer" && duSite(l.site)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const recents = (lots || []).filter((l) => etatLot(l).statut === "complet" && duSite(l.site)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 10);
  const reste = aCompleter.reduce((s, l) => s + etatLot(l).reste, 0);
  const peutQuelquePart = [...sites, HORS_SITE].some((s) => peutReceptionnerLot(session, cfgOps, s));
  return (
    <div className="space-y-3">
      {reste > 0 && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <b>🛞 {reste} pneu(s) reçu(s) sans n° de série</b> : indisponibles pour toute sortie, transfert ou montage tant que leur numéro n'est pas saisi. Relance chaque jour à 11 h.
        </div>
      )}
      {peutQuelquePart && (
        <button onClick={() => setReception(true)} className="w-full py-3 rounded-xl bg-ls-orange-500 text-white font-bold flex items-center justify-center gap-2"><Plus className="w-5 h-5" /> Réception d'un lot de pneus</button>
      )}
      <Carte titre={`Lots à compléter (${aCompleter.length})`}>
        {lots === null ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : aCompleter.map((l) => {
          const e = etatLot(l);
          return (
            <div key={l.num} className="py-2 border-b border-slate-100 last:border-0">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><b>{l.num}</b> <span className="text-xs text-slate-500">{l.site} · {l.dim} {l.marque} · {ORIGINES_LOT[l.origine] || ""}{l.pdr ? ` ${l.pdr}` : ""}</span></span>
                {peutReceptionnerLot(session, cfgOps, l.site) && <button onClick={() => setCompleter(l)} className="px-2.5 py-1 rounded-lg bg-ls-blue-700 text-white text-xs font-bold whitespace-nowrap">Saisir les n°</button>}
              </div>
              <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((e.identifies / Math.max(1, e.recus)) * 100)}%` }} /></div>
              <div className="text-[11px] text-slate-600 mt-0.5">{e.recus} reçus · {e.identifies} identifiés · <b className="text-red-700">{e.reste} à compléter</b></div>
            </div>
          );
        })}
        {lots !== null && !aCompleter.length && <p className="text-sm text-slate-500">Tous les pneus reçus ont leur numéro de série.</p>}
      </Carte>
      <Carte titre={`Pneus en stock par site (registre) · ${montes} monté(s)`}>
        {Object.entries(parSite).sort().map(([s, x]) => (
          <div key={s} className="flex justify-between py-1 border-b border-slate-100 last:border-0 text-sm"><b>{s}</b><span className="text-xs text-slate-600">{x.stock} en stock{x.reparation ? ` · ${x.reparation} en réparation` : ""}</span></div>
        ))}
        {!Object.keys(parSite).length && <p className="text-sm text-slate-500">Aucun pneu en stock{site ? ` à ${site}` : ""}.</p>}
        <p className="text-[11px] text-slate-500 mt-1">Montage, permutation, réforme : écran Pneumatiques (schéma du camion), toujours par n° de série et position.</p>
      </Carte>
      {recents.length > 0 && (
        <Carte titre="Derniers lots complets">
          {recents.map((l) => <div key={l.num} className="text-xs py-1 border-b border-slate-100 last:border-0"><b>{l.num}</b> · {l.site} · {l.qte} × {l.dim} {l.marque}{l.fournisseur ? ` · ${l.fournisseur}` : ""}</div>)}
        </Carte>
      )}
      {reception && <FenetreReception session={session} cfgOps={cfgOps} sites={sites} siteDefaut={site} onToast={onToast} onClose={() => setReception(false)} />}
      {completer && <FenetreSeries lot={completer} onToast={onToast} onClose={() => setCompleter(null)} />}
    </div>
  );
}

function FenetreReception({ session, cfgOps, sites, siteDefaut, onToast, onClose }) {
  const [v, setV] = useState({ site: siteDefaut || "", date: new Date().toISOString().slice(0, 10), qte: "", dim: "", marque: "", qual: "Neuf", fournisseur: "", fact: "", pu: "", note: "", series: "" });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const series = lireSeries(v.series);
  const sitesPossibles = [...sites, HORS_SITE].filter((s) => peutReceptionnerLot(session, cfgOps, s));
  const ok = v.site && Number(v.qte) > 0 && Number(v.qte) <= MAX_LOT && v.dim.trim() && series.length <= Number(v.qte);
  return (
    <Fenetre titre="Réception d'un lot de pneus" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Site" requis><select value={v.site} onChange={(e) => set("site", e.target.value)} className={classeChamp}><option value="">Choisir…</option>{sitesPossibles.map((s) => <option key={s} value={s}>{s}</option>)}</select></Champ>
        <Champ label="Date de réception" requis><input type="date" value={v.date} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Quantité reçue" requis><input inputMode="numeric" value={v.qte} onChange={(e) => set("qte", e.target.value.replace(/\D/g, ""))} className={classeChamp} /></Champ>
        <Champ label="Dimension" requis><input value={v.dim} onChange={(e) => set("dim", e.target.value)} className={classeChamp} placeholder="315/80 R22.5" /></Champ>
        <Champ label="Marque"><input value={v.marque} onChange={(e) => set("marque", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Qualité"><select value={v.qual} onChange={(e) => set("qual", e.target.value)} className={classeChamp}>{QUALITES_LOT.map((q) => <option key={q}>{q}</option>)}</select></Champ>
        <Champ label="Fournisseur"><input value={v.fournisseur} onChange={(e) => set("fournisseur", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="BL / facture"><input value={v.fact} onChange={(e) => set("fact", e.target.value)} className={classeChamp} /></Champ>
      </div>
      <Champ label={`N° de série déjà lus (facultatif : ${series.length} / ${v.qte || 0})`}>
        <textarea value={v.series} onChange={(e) => set("series", e.target.value)} rows={4} className={classeChamp} placeholder="Un numéro par ligne ; les autres se saisissent plus tard" />
      </Champ>
      {series.length > Number(v.qte || 0) && <p className="text-xs text-red-700 mb-2">Plus de numéros que de pneus reçus.</p>}
      <p className="text-xs text-slate-500 mb-2">Un pneu acheté par une demande d'achat crée son lot tout seul à la réception de la demande. Ici : livraison sans demande, ou correction.</p>
      <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "receptionnerLotMaintenance", { ...v, series }, (x) => `Lot ${x?.num} reçu`); setEnvoi(false); if (r) onClose(); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Enregistrer le lot"}</button>
    </Fenetre>
  );
}

function FenetreSeries({ lot, onToast, onClose }) {
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const e = etatLot(lot);
  const series = lireSeries(texte);
  return (
    <Fenetre titre={`${lot.num} — n° de série`} onClose={onClose}>
      <p className="text-sm text-slate-700 mb-2">{lot.site} · {lot.dim} {lot.marque} · {e.identifies} / {e.recus} identifiés · <b>reste {e.reste}</b></p>
      <Champ label={`Numéros de série (${series.length} saisi(s))`}><textarea value={texte} onChange={(x) => setTexte(x.target.value)} rows={8} className={classeChamp} placeholder="Un numéro par ligne (ou séparés par ; ou ,)" autoFocus /></Champ>
      {series.length > e.reste && <p className="text-xs text-red-700 mb-2">Il ne reste que {e.reste} pneu(s) à identifier.</p>}
      <button disabled={!series.length || series.length > e.reste || envoi} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "completerSeriesLot", { num: lot.num, series }, (x) => (x?.reste ? `${series.length} pneu(s) identifié(s), reste ${x.reste}` : "Lot complet")); setEnvoi(false); if (r) onClose(); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Enregistrer les numéros"}</button>
    </Fenetre>
  );
}

/** Article du stock pièces qui contient des pneus : reprise contrôlée vers un lot « séries à compléter » */
export function ReprisePneus({ item, onToast }) {
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState("Pneus saisis comme pièce : transférés dans Pneumatiques");
  const [envoi, setEnvoi] = useState(false);
  return (
    <>
      <button onClick={() => setOuvert(true)} className="mt-2 w-full py-2 rounded-lg bg-red-600 text-white text-xs font-bold flex items-center justify-center gap-1"><CircleDot className="w-4 h-4" /> Reprendre en Pneumatiques ({Number(item.quantity) || 0})</button>
      {ouvert && (
        <Fenetre titre="Reprise vers Pneumatiques" onClose={() => setOuvert(false)}>
          <p className="text-sm text-slate-700 mb-2">L'article « {item.part} » ({item.site}) passe à 0 avec un ajustement tracé, et un lot de {Number(item.quantity) || 0} pneu(s) « séries à compléter » est créé sur {item.site}. Les numéros de série se saisissent ensuite dans Stock &gt; Pneumatiques.</p>
          <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={envoi || motif.trim().length < 4} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "reprendrePneusDuStock", { stockId: item.id, motif }, (x) => `Lot ${x?.num} créé : ${x?.quantite} pneu(s) à identifier`); setEnvoi(false); if (r) setOuvert(false); }}
            className="w-full py-3 rounded-lg bg-red-600 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Confirmer la reprise"}</button>
        </Fenetre>
      )}
    </>
  );
}
