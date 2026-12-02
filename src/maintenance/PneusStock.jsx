// =============================================================
// Avenant V94 (§5, lot V94b) : Stock > Pneumatiques. Même source que le registre Pneumatiques (pas de stock parallèle) :
// pneus en stock par site, lots reçus « séries à compléter » (unités sans n° de série indisponibles), réception d'un lot,
// ajout des numéros de série, reprise contrôlée des pneus saisis comme pièces. Écritures : functions/maintenance-lots.js.
// =============================================================
import { correspondRecherche } from "../../functions/shared/caisse/outils.js";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { CircleDot, Plus, Loader2, Search, AlertTriangle, MapPin, Truck, ClipboardPaste, Scissors } from "lucide-react";
import { Bandeau, ChiffreBandeau } from "../habillage";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { lireSeries, extraireSeries, cleSerie } from "../../functions/shared/caisse/pneus.js";
import { estPneu } from "../../functions/shared/maintenance/pieces.js";
import { etatLot, peutReceptionnerLot, ORIGINES_LOT, QUALITES_LOT, MAX_LOT } from "../../functions/shared/maintenance/lots-pneus.js";
import { HORS_SITE } from "../../functions/shared/operations/index.js";
import { commandeMnt } from "./maintenance-service";
import Tableau, { Pastille } from "../Tableau";
import FicheActivite from "../FicheActivite";
import { ficheLot } from "../caisse/Pneus";
import { habillageLotPneus } from "./HabillagePneus";
import { ENGINS, getEngin, enginId, listeVivante } from "../data/parc";
import { pneuConfigs, schemaPneus, TIRE_W, TIRE_H } from "../../functions/shared/maintenance/schema-pneus.js";

/** Engins qui ont un schéma de pneus (camions, citernes, VL…) */
const ENGINS_SCHEMA = listeVivante(() => ENGINS.filter((e) => pneuConfigs(e).length));
const lignesVides = (n) => Array.from({ length: n }, () => ({ serie: "", immat: "", position: "" }));

/** Schéma du camion : positions occupées (registre), déjà choisies dans la saisie, libres (à toucher) */
function SchemaPositions({ immat, pneus, prises = [], onChoisir, onClose }) {
  const schema = useMemo(() => schemaPneus(pneuConfigs(getEngin(immat))), [immat]);
  const montes = useMemo(() => {
    const m = {};
    Object.values(pneus || {}).forEach((t) => { if (t.location === "CAMION" && enginId(t.immat) === enginId(immat)) m[t.position] = t; });
    return m;
  }, [pneus, immat]);
  return (
    <Fenetre titre={`${immat} — choisir la position`} onClose={onClose}>
      <svg viewBox={`0 0 360 ${schema.height}`} className="w-full max-w-xs mx-auto block select-none">
        {schema.blocks.map((b, i) => (
          <g key={i}>
            <rect x={150} y={b.top + (b.remorque ? 0 : 30)} width={60} height={b.bottom - b.top - (b.remorque ? 0 : 30)} rx={6} fill="#e2e8f0" />
            {!b.remorque && <><rect x={100} y={b.top} width={160} height={30} rx={8} fill="#cbd5e1" /><text x={180} y={b.top + 19} textAnchor="middle" fontSize="11" fontWeight="700" fill="#475569">AVANT</text></>}
            {b.remorque && <text x={180} y={b.top + 14} textAnchor="middle" fontSize="10" fontWeight="700" fill="#64748b">REMORQUE</text>}
          </g>
        ))}
        {schema.axles.map((y, i) => <line key={i} x1={78} x2={282} y1={y} y2={y} stroke="#94a3b8" strokeWidth="4" />)}
        {schema.tires.map((t) => {
          const occ = montes[t.code]; const prise = prises.includes(t.code); const libre = !occ && !prise;
          return (
            <g key={t.code} role="button" tabIndex={libre ? 0 : -1} aria-label={`Position ${t.code}${occ ? ` occupée (${occ.serial})` : prise ? " déjà choisie" : " libre"}`}
              onClick={() => libre && onChoisir(t.code)} onKeyDown={(e) => { if (libre && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onChoisir(t.code); } }}
              className={libre ? "cursor-pointer outline-none" : "outline-none"}>
              <rect x={t.x - TIRE_W / 2} y={t.y - TIRE_H / 2} width={TIRE_W} height={TIRE_H} rx={8} fill={occ ? "#64748b" : prise ? "#f59e0b" : "#ffffff"}
                stroke={libre ? "#16a34a" : "#1e293b"} strokeWidth={libre ? 2.5 : 1.5} strokeDasharray={libre ? "5 4" : undefined} />
              <text x={t.x} y={t.y + 3} textAnchor="middle" fontSize="9" fontWeight="800" fill={libre ? "#166534" : "#ffffff"} pointerEvents="none">{t.code}</text>
            </g>
          );
        })}
      </svg>
      <p className="text-xs text-slate-600 text-center mt-2">Touchez une position libre (pointillés verts). Gris : pneu déjà monté. Orange : déjà choisie pour un autre pneu de ce lot.</p>
    </Fenetre>
  );
}

/**
 * Une ligne par pneu reçu (demande de Léonie, 17/10/2026) : n° de série, camion affecté, position sur le schéma.
 * Sans camion : « en attente » (en stock sur le site). Coller une liste remplit les numéros dans l'ordre.
 */
function EditeurLignes({ lignes, setLignes, pneus }) {
  const [schema, setSchema] = useState(null);
  const [colle, setColle] = useState("");
  const maj = (i, c) => setLignes(lignes.map((l, j) => (j === i ? { ...l, ...c } : l)));
  const remplir = () => {
    const liste = lireSeries(colle);
    let k = 0;
    setLignes(lignes.map((l) => (!l.serie && k < liste.length ? { ...l, serie: liste[k++] } : l)));
    setColle("");
  };
  return (
    <div className="space-y-2">
      <details className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
        <summary className="font-bold text-ls-blue-700 cursor-pointer flex items-center gap-1.5"><ClipboardPaste className="w-4 h-4 text-ls-orange-500" />Coller une liste de numéros (facultatif)</summary>
        <textarea value={colle} onChange={(e) => setColle(e.target.value)} rows={3} className={`${classeChamp} mt-1`} placeholder="Un numéro par ligne : ils remplissent les lignes vides dans l'ordre" />
        <button type="button" disabled={!colle.trim()} onClick={remplir} className="mt-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold">Remplir les lignes</button>
      </details>
      <div className="grid grid-cols-[1.6rem_1fr_6.5rem_4.2rem] gap-1 text-[10.5px] font-black text-ls-blue-700 px-0.5">
        <span>#</span><span>N° de série</span><span>Camion</span><span>Position</span>
      </div>
      <div className="max-h-[50vh] overflow-y-auto space-y-1 pr-0.5">
        {lignes.map((l, i) => (
          <div key={i} className="grid grid-cols-[1.6rem_1fr_6.5rem_4.2rem] gap-1 items-center">
            <span className="w-6 h-6 rounded-full bg-slate-100 text-[10px] font-black text-slate-500 flex items-center justify-center">{i + 1}</span>
            <input value={l.serie} onChange={(e) => maj(i, { serie: e.target.value.toUpperCase() })} className="min-w-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm font-mono shadow-sm focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" placeholder="N° série" aria-label={`N° de série du pneu ${i + 1}`} />
            <Select value={l.immat} onChange={(e) => maj(i, { immat: e.target.value, position: "" })} className="min-w-0 border rounded-lg px-1 py-2 text-xs" aria-label={`Camion du pneu ${i + 1}`}>
              <option value="">En attente</option>
              {ENGINS_SCHEMA.map((e) => <option key={e.id} value={e.id}>{e.id}</option>)}
            </Select>
            <button type="button" disabled={!l.immat} onClick={() => setSchema(i)}
              className={`py-2 rounded-xl text-xs font-bold ${l.position ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-sm" : l.immat ? "bg-amber-100 text-amber-900 border border-amber-300" : "bg-slate-100 text-slate-400"}`}>
              {l.position || (l.immat ? "Choisir" : "—")}
            </button>
          </div>
        ))}
      </div>
      {schema !== null && (
        <SchemaPositions immat={lignes[schema].immat} pneus={pneus} prises={lignes.filter((x, j) => j !== schema && x.immat === lignes[schema].immat && x.position).map((x) => x.position)}
          onChoisir={(code) => { maj(schema, { position: code }); setSchema(null); }} onClose={() => setSchema(null)} />
      )}
    </div>
  );
}
const lignesSaisies = (lignes) => lignes.filter((l) => l.serie.trim()).map((l) => ({ serie: l.serie.trim(), immat: l.immat, position: l.position }));
const incompletes = (lignes) => lignes.some((l) => l.serie.trim() && l.immat && !l.position);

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
  const [lotOuvert, setLotOuvert] = useState(null); // fiche du lot (v300)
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
      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="En stock" valeur={Object.values(parSite).reduce((s, x) => s + x.stock, 0)} />
          <ChiffreBandeau libelle="Montés" valeur={montes} />
          <ChiffreBandeau libelle="Sans n° de série" valeur={reste} alerte={reste > 0} />
        </div>
      </Bandeau>
      {reste > 0 && (
        <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 text-sm text-red-900 flex items-start gap-3 shadow-sm">
          <span className="w-9 h-9 rounded-xl bg-red-500 text-white flex items-center justify-center shrink-0"><AlertTriangle className="w-5 h-5" /></span>
          <span><b>{reste} pneu(s) reçu(s) sans n° de série</b> : indisponibles pour toute sortie, transfert ou montage tant que leur numéro n'est pas saisi. Relance chaque jour à 11 h.</span>
        </div>
      )}
      {peutQuelquePart && (
        <button onClick={() => setReception(true)} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2"><Plus className="w-5 h-5" /> Réception d'un lot de pneus</button>
      )}
      <Carte titre={`Lots à compléter (${aCompleter.length})`}>
        {lots === null ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : (
          <Tableau lignes={aCompleter} cle={(l) => l.num} vide="Tous les pneus reçus ont leur numéro de série." largeurMin={640} onLigne={setLotOuvert}
            colonnes={[
              { titre: "Lot", rendu: (l) => <b className="whitespace-nowrap">{l.num}</b> },
              { titre: "Site", rendu: (l) => l.site },
              { titre: "Pneus", rendu: (l) => <span className="whitespace-nowrap">{l.dim} {l.marque}</span> },
              { titre: "Origine", rendu: (l) => <span className="text-xs">{ORIGINES_LOT[l.origine] || ""}{l.pdr ? ` ${l.pdr}` : ""}</span> },
              { titre: "Avancement", rendu: (l) => { const e = etatLot(l); return (
                <div className="min-w-[8rem]">
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((e.identifies / Math.max(1, e.recus)) * 100)}%` }} /></div>
                  <div className="text-[11px] text-slate-600 mt-0.5 whitespace-nowrap">{e.identifies} / {e.recus} · <b className="text-red-700">reste {e.reste}</b></div>
                </div>); } },
              { titre: "", rendu: (l) => (peutReceptionnerLot(session, cfgOps, l.site) ? <button onClick={(ev) => { ev.stopPropagation(); setCompleter(l); }} className="px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-xs font-bold whitespace-nowrap shadow-sm">Saisir les n°</button> : null) },
            ]} />
        )}
      </Carte>
      <Carte titre={`Pneus en stock par site (registre) · ${montes} monté(s)`}>
        <Tableau lignes={Object.entries(parSite).sort()} cle={([s]) => s} vide={`Aucun pneu en stock${site ? ` à ${site}` : ""}.`} largeurMin={320}
          colonnes={[
            { titre: "Site", rendu: ([s]) => <b className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-ls-blue-500" />{s}</b> },
            { titre: "En stock", classe: "text-right", rendu: ([, x]) => <span className="inline-block min-w-[2rem] text-center rounded-full bg-emerald-50 text-emerald-800 font-black px-2">{x.stock}</span> },
            { titre: "En réparation", classe: "text-right", rendu: ([, x]) => x.reparation || "—" },
          ]} />
        <p className="text-[11px] text-slate-500 mt-1">Montage, permutation, réforme : écran Pneumatiques (schéma du camion), toujours par n° de série et position.</p>
      </Carte>
      {recents.length > 0 && (
        <Carte titre="Derniers lots complets">
          <Tableau lignes={recents} cle={(l) => l.num} largeurMin={520} onLigne={setLotOuvert}
            colonnes={[
              { titre: "Lot", rendu: (l) => <b className="whitespace-nowrap">{l.num}</b> },
              { titre: "Site", rendu: (l) => l.site },
              { titre: "Qté", classe: "text-right", rendu: (l) => l.qte },
              { titre: "Pneus", rendu: (l) => <span className="whitespace-nowrap">{l.dim} {l.marque}</span> },
              { titre: "Fournisseur", rendu: (l) => l.fournisseur || "—" },
              { titre: "Origine", rendu: (l) => <span className="text-xs">{ORIGINES_LOT[l.origine] || ""}</span> },
            ]} />
        </Carte>
      )}
      <PneusEnAttente pneus={liste} registre={pneus} site={site} onToast={onToast} />
      {reception && <FenetreReception session={session} cfgOps={cfgOps} sites={sites} siteDefaut={site} pneus={pneus} onToast={onToast} onClose={() => setReception(false)} />}
      {lotOuvert && <FicheActivite fiche={ficheLot(lotOuvert)} habillage={habillageLotPneus(lotOuvert)} onClose={() => setLotOuvert(null)} />}
      {completer && <FenetreSeries lot={completer} pneus={pneus} onToast={onToast} onClose={() => setCompleter(null)} />}
    </div>
  );
}

function FenetreReception({ session, cfgOps, sites, siteDefaut, pneus, onToast, onClose }) {
  const [v, setV] = useState({ site: siteDefaut || "", date: new Date().toISOString().slice(0, 10), qte: "", dim: "", marque: "", qual: "Neuf", fournisseur: "", fact: "", pu: "", note: "" });
  const [lignes, setLignes] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  // La quantité ouvre autant de lignes (les lignes déjà remplies sont gardées)
  const changerQte = (q) => {
    const n = Math.min(MAX_LOT, Number(q) || 0);
    set("qte", q);
    setLignes((l) => (n > l.length ? [...l, ...lignesVides(n - l.length)] : l.slice(0, n)));
  };
  const saisies = lignesSaisies(lignes);
  const sitesPossibles = [...sites, HORS_SITE].filter((s) => peutReceptionnerLot(session, cfgOps, s));
  const ok = v.site && Number(v.qte) > 0 && Number(v.qte) <= MAX_LOT && v.dim.trim() && !incompletes(lignes);
  return (
    <Fenetre titre="Réception d'un lot de pneus" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Site" requis><Select value={v.site} onChange={(e) => set("site", e.target.value)} className={classeChamp}><option value="">Choisir…</option>{sitesPossibles.map((s) => <option key={s} value={s}>{s}</option>)}</Select></Champ>
        <Champ label="Date de réception" requis><input type="date" value={v.date} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Quantité reçue" requis><input inputMode="numeric" value={v.qte} onChange={(e) => changerQte(e.target.value.replace(/\D/g, ""))} className={classeChamp} /></Champ>
        <Champ label="Dimension" requis><input value={v.dim} onChange={(e) => set("dim", e.target.value)} className={classeChamp} placeholder="315/80 R22.5" /></Champ>
        <Champ label="Marque"><input value={v.marque} onChange={(e) => set("marque", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Qualité"><Select value={v.qual} onChange={(e) => set("qual", e.target.value)} className={classeChamp}>{QUALITES_LOT.map((q) => <option key={q}>{q}</option>)}</Select></Champ>
        <Champ label="Fournisseur"><input value={v.fournisseur} onChange={(e) => set("fournisseur", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="BL / facture"><input value={v.fact} onChange={(e) => set("fact", e.target.value)} className={classeChamp} /></Champ>
      </div>
      {lignes.length > 0 && (
        <div className="mb-2 rounded-2xl border border-slate-200 p-2.5">
          <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700 mb-2"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Les {lignes.length} pneus : {saisies.length} numéro(s) saisi(s){saisies.length < lignes.length ? ` · ${lignes.length - saisies.length} à compléter plus tard` : ""}</div>
          <EditeurLignes lignes={lignes} setLignes={setLignes} pneus={pneus} />
          {incompletes(lignes) && <p className="text-xs text-red-700 mt-1">Choisir la position sur le schéma pour chaque pneu affecté à un camion.</p>}
        </div>
      )}
      <p className="text-xs text-slate-500 mb-2">Un pneu acheté par une demande d'achat crée son lot tout seul à la réception de la demande. Ici : livraison sans demande, ou correction.</p>
      <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "receptionnerLotMaintenance", { ...v, lignes: saisies }, (x) => `Lot ${x?.num} reçu`); setEnvoi(false); if (r) onClose(); }}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer le lot"}</button>
    </Fenetre>
  );
}

function FenetreSeries({ lot, pneus, onToast, onClose }) {
  const e = etatLot(lot);
  const [lignes, setLignes] = useState(() => lignesVides(e.reste));
  const [envoi, setEnvoi] = useState(false);
  const saisies = lignesSaisies(lignes);
  return (
    <Fenetre titre={`${lot.num} — n° de série`} onClose={onClose}>
      <div className="mb-3 rounded-2xl bg-slate-50 border border-slate-200 p-3 text-sm">
        <div className="flex justify-between gap-2"><span className="font-bold">{lot.site} · {lot.dim} {lot.marque}</span><b className="text-red-700 whitespace-nowrap">reste {e.reste}</b></div>
        <div className="h-2 rounded-full bg-slate-200 overflow-hidden mt-1.5"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((e.identifies / Math.max(1, e.recus)) * 100)}%` }} /></div>
        <div className="text-[11px] text-slate-500 mt-0.5">{e.identifies} / {e.recus} identifiés</div>
      </div>
      <EditeurLignes lignes={lignes} setLignes={setLignes} pneus={pneus} />
      {incompletes(lignes) && <p className="text-xs text-red-700 mt-1">Choisir la position sur le schéma pour chaque pneu affecté à un camion.</p>}
      <button disabled={!saisies.length || incompletes(lignes) || envoi} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "completerSeriesLot", { num: lot.num, lignes: saisies }, (x) => (x?.reste ? `${saisies.length} pneu(s) identifié(s), reste ${x.reste}` : "Lot complet")); setEnvoi(false); if (r) onClose(); }}
        className="mt-2 w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : `Enregistrer ${saisies.length} pneu(s)`}</button>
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
      <button onClick={() => setOuvert(true)} className="mt-2 w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white text-xs font-bold flex items-center justify-center gap-1 shadow-sm"><CircleDot className="w-4 h-4" /> Reprendre en Pneumatiques ({Number(item.quantity) || 0})</button>
      {ouvert && (
        <Fenetre titre="Reprise vers Pneumatiques" onClose={() => setOuvert(false)}>
          <p className="text-sm text-slate-700 mb-2">L'article « {item.part} » ({item.site}) passe à 0 avec un ajustement tracé, et un lot de {Number(item.quantity) || 0} pneu(s) « séries à compléter » est créé sur {item.site}. Les numéros de série se saisissent ensuite dans Stock &gt; Pneumatiques.</p>
          <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={envoi || motif.trim().length < 4} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "reprendrePneusDuStock", { stockId: item.id, motif }, (x) => `Lot ${x?.num} créé : ${x?.quantite} pneu(s) à identifier`); setEnvoi(false); if (r) setOuvert(false); }}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Confirmer la reprise"}</button>
        </Fenetre>
      )}
    </>
  );
}

/** Pneus « en attente » (en stock) : on touche le pneu utilisé, on choisit le camion puis la position sur le schéma */
function PneusEnAttente({ pneus, registre, site, onToast }) {
  const [q, setQ] = useState("");
  const [choix, setChoix] = useState(null); // { p, immat }
  const [schema, setSchema] = useState(false);
  const liste = pneus.filter((p) => p.location === "STOCK" && (!site || p.lieu === site) && (!q || correspondRecherche({ libelle: `${p.serial} ${p.dimension} ${p.marque} ${p.lot || ""}` }, q)))
    .sort((a, b) => String(a.lieu).localeCompare(String(b.lieu)) || String(a.serial).localeCompare(String(b.serial)));
  const poser = async (position) => {
    setSchema(false);
    const r = await lancer(onToast, "poserPneuEnAttente", { serie: choix.p.serial, immat: choix.immat, position }, `${choix.p.serial} posé sur ${choix.immat} (${position})`);
    if (r) setChoix(null);
  };
  return (
    <Carte titre={`Pneus en attente de pose (${liste.length})`}>
      <div className="relative mb-2"><Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N° de série, dimension, lot" className={`${classeChamp} pl-9`} /></div>
      <Tableau lignes={liste.slice(0, 100)} cle={(p) => p.serial} vide={`Aucun pneu en attente${site ? ` à ${site}` : ""}.`} largeurMin={560} hauteurMax="55vh"
        onLigne={(p) => setChoix({ p, immat: "" })}
        colonnes={[
          { titre: "N° de série", rendu: (p) => <b className="font-mono whitespace-nowrap">{p.serial}</b> },
          { titre: "Dimension", rendu: (p) => <span className="whitespace-nowrap">{p.dimension || "—"}</span> },
          { titre: "Marque", rendu: (p) => p.marque || "—" },
          { titre: "Site", rendu: (p) => p.lieu || "—" },
          { titre: "Lot", rendu: (p) => <span className="text-xs text-slate-500 whitespace-nowrap">{p.lot || "—"}</span> },
          { titre: "", rendu: () => <Pastille classe="bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white">Poser ›</Pastille> },
        ]} />
      {liste.length > 100 && <p className="text-xs text-slate-500 mt-1">100 premiers affichés : précisez la recherche.</p>}
      {choix && !schema && (
        <Fenetre titre={`Poser ${choix.p.serial}`} onClose={() => setChoix(null)}>
          <div className="mb-3 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 p-3 text-white shadow-sm">
            <span className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><CircleDot className="w-5 h-5" /></span>
            <div className="min-w-0 text-sm"><div className="font-black font-mono">{choix.p.serial}</div><div className="text-xs text-white/80">{choix.p.dimension} {choix.p.marque} · en stock à {choix.p.lieu}</div></div>
          </div>
          <Champ label="Camion" requis>
            <Select value={choix.immat} onChange={(e) => setChoix({ ...choix, immat: e.target.value })} className={classeChamp}>
              <option value="">Choisir…</option>{ENGINS_SCHEMA.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}
            </Select>
          </Champ>
          <button disabled={!choix.immat} onClick={() => setSchema(true)} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-1.5"><Truck className="w-4 h-4" /> Choisir la position sur le schéma</button>
        </Fenetre>
      )}
      {choix && schema && <SchemaPositions immat={choix.immat} pneus={registre} onChoisir={poser} onClose={() => setSchema(false)} />}
    </Carte>
  );
}

/** Bouton de l'écran Pneumatiques : réception d'un lot (plusieurs pneus d'un coup), pour les personnes habilitées */
export function BoutonReceptionLot({ session, cfgOps, sites, pneus, onToast }) {
  const [ouvert, setOuvert] = useState(false);
  if (![...sites, HORS_SITE].some((s) => peutReceptionnerLot(session, cfgOps, s))) return null;
  return (
    <>
      <button onClick={() => setOuvert(true)} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold flex items-center justify-center gap-2 shadow-sm"><Plus className="w-5 h-5" /> Réception d'un lot (plusieurs pneus)</button>
      {ouvert && <FenetreReception session={session} cfgOps={cfgOps} sites={sites} siteDefaut="" pneus={pneus} onToast={onToast} onClose={() => setOuvert(false)} />}
    </>
  );
}

/**
 * Fiche du registre qui contient plusieurs numéros (liste collée dans « Entrée d'un seul pneu ») : séparation en un pneu
 * par numéro, sur le site choisi ; l'article « pneu » du stock pièces de ce site peut être remis à 0 dans la même opération.
 */
export function SeparerFiche({ fiche, stock = [], sites = [], onToast }) {
  const series = extraireSeries(fiche.serial);
  const siteDevine = sites.find((s) => String(fiche.lieu || "").toLowerCase().includes(s.toLowerCase())) || "";
  const [ouvert, setOuvert] = useState(false);
  const [site, setSite] = useState(siteDevine);
  const articles = stock.filter((a) => a.site === site && Number(a.quantity) > 0 && estPneu(a.part));
  const [stockId, setStockId] = useState("");
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { setStockId(articles.find((a) => Number(a.quantity) === series.length)?.id || ""); }, [site]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <button onClick={(e) => { e.stopPropagation(); setOuvert(true); }} className="mt-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-red-600 to-red-500 text-white text-[11px] font-bold whitespace-nowrap inline-flex items-center gap-1 shadow-sm"><Scissors className="w-3 h-3" />Séparer en {series.length} pneus</button>
      {ouvert && (
        <Fenetre titre={`Séparer en ${series.length} pneus`} onClose={() => setOuvert(false)}>
          <p className="text-sm text-slate-700 mb-2">Cette fiche contient <b>{series.length} numéros de série</b> dans un seul pneu. Chaque numéro devient un pneu ({fiche.etat || "NEUF"} {fiche.marque || ""}), en stock sur le site choisi ; la fiche erronée est supprimée et la correction est tracée.</p>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2 mb-2 max-h-32 overflow-y-auto font-mono text-[11px] text-slate-700">{series.join(" · ")}</div>
          {fiche.lieu && <p className="text-xs text-slate-500 mb-1">Lieu saisi : « {fiche.lieu} » (gardé dans la note du lot).</p>}
          <Champ label="Site des pneus" requis>
            <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}><option value="">Choisir…</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
          </Champ>
          {articles.length > 0 && (
            <Champ label="Article « pneu » du stock pièces à remettre à 0 (évite de compter deux fois)">
              <Select value={stockId} onChange={(e) => setStockId(e.target.value)} className={classeChamp}>
                <option value="">Aucun</option>{articles.map((a) => <option key={a.id} value={a.id}>{a.part} · {a.site} · {a.quantity}</option>)}
              </Select>
            </Champ>
          )}
          <button disabled={!site || envoi} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "separerFicheMultiple", { cle: fiche.cle || cleSerie(fiche.serial), site, stockId }, (x) => `${x?.pneus} pneus enregistrés (lot ${x?.num})`); setEnvoi(false); if (r) setOuvert(false); }}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : `Séparer en ${series.length} pneus`}</button>
        </Fenetre>
      )}
    </>
  );
}
