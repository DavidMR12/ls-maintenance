// Pneus côté Caisse : stock (dépôt et sites), réception d'un lot acheté, envois vers les
// sites et retours au dépôt. Registre UNIQUE partagé avec la Maintenance (collection `pneus`) :
// le montage, les permutations et la réforme se font dans la Maintenance.
// Écritures : uniquement par les commandes serveur (functions/caisse.js).
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft, Plus, Search, Download, Send, Undo2, Loader2, Check, X, AlertTriangle, ImagePlus, CircleDot,
} from "lucide-react";
import {
  formatF, formatDate, aujourdhui, norm, cleSerie, lireSeries, genererSeries, controlerReception, statutCaisse,
  QUALITES_PNEU, MAX_PNEUS_OPERATION,
} from "../../functions/shared/caisse/index.js";
import { messageErreur } from "../session";
import { suivrePneus, suivreJournalPneu, compresserImage, envoyerPhotoCaisse, commandeCaisse } from "./caisse-service";
import { Carte, Champ, Fenetre, classeChamp, telechargerCsv } from "./ui";

const ROLES_PNEUS = ["CAISSE", "RAF", "DG", "TECH", "OPS"];
const peutGerer = (u) => u.support || u.roles.some((r) => ROLES_PNEUS.includes(r));
const PAGE = 150;
const STATUTS = {
  stock: { label: "Au dépôt", couleur: "bg-ls-blue-100 text-ls-blue-800" },
  site: { label: "Sur site", couleur: "bg-emerald-100 text-emerald-800" },
  monte: { label: "Monté", couleur: "bg-slate-200 text-slate-700" },
  reforme: { label: "Réformé", couleur: "bg-red-100 text-red-800" },
  autre: { label: "Réparation / autre", couleur: "bg-orange-100 text-orange-800" },
};
const lieuDe = (p, st, depot) => (st === "stock" ? depot : st === "site" ? p.lieu
  : st === "monte" ? [p.immat, p.position].filter(Boolean).join(" · ") : st === "reforme" ? "Réformé" : p.location);

export default function Pneus({ config, utilisateur, toutes, onToast }) {
  const [pneus, setPneus] = useState(null);
  const [vue, setVue] = useState("liste");
  const [fiche, setFiche] = useState(null);
  const [filtre, setFiltre] = useState({ statut: "dispo", site: "", q: "", modele: "" });
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState(new Set());
  const [action, setAction] = useState(null);
  useEffect(() => suivrePneus(setPneus), []);

  const depot = config.depot;
  const gerer = peutGerer(utilisateur);
  const avecStatut = useMemo(() => (pneus || []).map((p) => ({ ...p, st: statutCaisse(p, depot) })), [pneus, depot]);
  const parCle = useMemo(() => Object.fromEntries((pneus || []).map((p) => [p.cle || cleSerie(p.serial), p])), [pneus]);
  const modeles = useMemo(() => [...new Set(avecStatut.map((p) => `${p.marque || "?"} · ${p.dimension || "?"}`))].sort(), [avecStatut]);
  const sitesPresents = useMemo(() => [...new Set(avecStatut.filter((p) => p.st === "site").map((p) => p.lieu))].sort(), [avecStatut]);
  const compte = (st) => avecStatut.filter((p) => p.st === st).length;

  const q = norm(filtre.q);
  const filtres = avecStatut.filter((p) =>
    (filtre.statut === "tous" || (filtre.statut === "dispo" ? p.st === "stock" || p.st === "site" : p.st === filtre.statut))
    && (!filtre.site || p.lieu === filtre.site)
    && (!filtre.modele || `${p.marque || "?"} · ${p.dimension || "?"}` === filtre.modele)
    && (!q || norm([p.serial, p.marque, p.dimension, p.lieu, p.immat, p.lot, p.fournisseur].join(" ")).includes(q)))
    .sort((a, b) => String(a.serial).localeCompare(String(b.serial)));
  const affiches = filtres.slice(0, page * PAGE);
  const choisis = avecStatut.filter((p) => selection.has(p.serial));
  const basculer = (s) => setSelection((x) => { const y = new Set(x); if (y.has(s)) y.delete(s); else y.add(s); return y; });
  const selectionnables = filtres.filter((p) => p.st === "stock" || p.st === "site");

  const exporter = () => telechargerCsv(`stock_pneus_${aujourdhui()}.csv`, [
    ["N° de série", "Marque", "Dimension", "État", "Prix unitaire", "Statut", "Lieu / camion", "Position", "Lot", "Fournisseur", "Facture / BL", "Date d'achat"],
    ...filtres.map((p) => [p.serial, p.marque, p.dimension, p.etat, p.pu ?? "", STATUTS[p.st].label, lieuDe(p, p.st, depot),
      p.position || "", p.lot || "", p.fournisseur || "", p.fact || "", formatDate(p.dateAchat || p.dateEntree)]),
  ]);

  if (vue === "reception") {
    return <ReceptionLot config={config} parCle={parCle} toutes={toutes} onToast={onToast} onRetour={() => setVue("liste")} />;
  }
  if (fiche) {
    const p = avecStatut.find((x) => x.serial === fiche);
    return <FichePneu p={p} depot={depot} onRetour={() => setFiche(null)} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-black text-ls-blue-700 flex items-center gap-2"><CircleDot className="w-6 h-6" /> Pneus</h2>
        {gerer && (
          <button onClick={() => setVue("reception")} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-ls-orange-500 text-white font-bold text-sm">
            <Plus className="w-4 h-4" /> Réception d’un lot
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {["stock", "site", "monte", "reforme"].map((st) => (
          <button key={st} onClick={() => { setFiltre((f) => ({ ...f, statut: f.statut === st ? "dispo" : st })); setPage(1); }}
            className={`rounded-xl p-2.5 text-left border-2 ${filtre.statut === st ? "border-ls-blue-600" : "border-transparent"} ${STATUTS[st].couleur}`}>
            <div className="text-[11px] font-bold uppercase">{STATUTS[st].label}</div>
            <div className="text-2xl font-black leading-tight">{pneus ? compte(st) : "…"}</div>
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[["dispo", "Disponibles"], ["tous", "Tous"], ["autre", "Réparation / autre"]].map(([s, l]) => (
            <button key={s} onClick={() => { setFiltre((f) => ({ ...f, statut: s })); setPage(1); }}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border-2 ${filtre.statut === s ? "bg-ls-blue-700 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" value={filtre.q} onChange={(e) => { setFiltre((f) => ({ ...f, q: e.target.value })); setPage(1); }}
            placeholder="N° de série, marque, lot, camion…" className={`${classeChamp} pl-9`} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select value={filtre.site} onChange={(e) => setFiltre((f) => ({ ...f, site: e.target.value }))} className={classeChamp} aria-label="Site">
            <option value="">Tous les lieux</option>
            <option value={depot}>{depot}</option>
            {sitesPresents.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select value={filtre.modele} onChange={(e) => setFiltre((f) => ({ ...f, modele: e.target.value }))} className={classeChamp} aria-label="Modèle">
            <option value="">Tous les modèles</option>
            {modeles.map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>
      </div>

      {gerer && selectionnables.length > 0 && (
        <div className="flex items-center gap-2 text-xs">
          <button onClick={() => setSelection(new Set(selectionnables.slice(0, MAX_PNEUS_OPERATION).map((p) => p.serial)))}
            className="px-2.5 py-1.5 rounded-lg bg-ls-blue-50 text-ls-blue-700 font-bold">Tout sélectionner{selectionnables.length > MAX_PNEUS_OPERATION ? ` (${MAX_PNEUS_OPERATION} max)` : ""}</button>
          <button onClick={() => setSelection(new Set())} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-bold">Rien</button>
          <span className="text-slate-500">{selection.size} sélectionné(s)</span>
        </div>
      )}

      {pneus === null ? (
        <div className="text-center py-10 text-slate-500"><Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />Chargement des pneus…</div>
      ) : !filtres.length ? (
        <p className="text-center py-10 text-slate-500">{pneus.length ? "Aucun pneu avec ces filtres." : "Aucun pneu enregistré. Commencez par une réception de lot."}</p>
      ) : (
        <div className="space-y-1.5">
          {affiches.map((p) => {
            const selectionnable = gerer && (p.st === "stock" || p.st === "site");
            return (
              <div key={p.serial} className="bg-white rounded-xl border-2 border-slate-200 p-2.5 flex items-center gap-2.5">
                {selectionnable
                  ? <input type="checkbox" checked={selection.has(p.serial)} onChange={() => basculer(p.serial)} className="w-5 h-5 shrink-0" aria-label={`Sélectionner ${p.serial}`} />
                  : <span className="w-5 shrink-0" />}
                <button onClick={() => setFiche(p.serial)} className="flex-1 min-w-0 text-left">
                  <div className="font-mono font-bold text-sm text-slate-900 truncate">{p.serial}</div>
                  <div className="text-xs text-slate-600 truncate">{[p.marque, p.dimension, p.etat].filter(Boolean).join(" · ")}</div>
                  <div className="text-xs text-slate-500 truncate">{lieuDe(p, p.st, depot)}{p.lot ? ` · ${p.lot}` : ""}</div>
                </button>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ${STATUTS[p.st].couleur}`}>{STATUTS[p.st].label}</span>
              </div>
            );
          })}
          {filtres.length > affiches.length && (
            <button onClick={() => setPage((x) => x + 1)} className="w-full py-2 rounded-lg bg-slate-100 text-slate-700 font-bold text-sm">
              Afficher la suite ({filtres.length - affiches.length} restant(s))
            </button>
          )}
        </div>
      )}

      <button onClick={exporter} disabled={!filtres.length}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border-2 border-slate-300 bg-white text-slate-700 font-bold text-sm disabled:opacity-50">
        <Download className="w-4 h-4" /> Exporter le stock affiché (CSV)
      </button>

      {selection.size > 0 && (
        <div className="sticky bottom-20 grid grid-cols-2 gap-2">
          <button onClick={() => setAction("transfert")} className="flex items-center justify-center gap-1.5 py-3 rounded-lg bg-ls-blue-700 text-white font-bold text-sm shadow-lg">
            <Send className="w-4 h-4" /> Envoyer vers un site ({selection.size})
          </button>
          <button onClick={() => setAction("retour")} disabled={!choisis.some((p) => p.st === "site")}
            className="flex items-center justify-center gap-1.5 py-3 rounded-lg bg-white border-2 border-slate-300 text-slate-700 font-bold text-sm shadow-lg disabled:opacity-40">
            <Undo2 className="w-4 h-4" /> Retour au dépôt
          </button>
        </div>
      )}
      {action && (
        <FenetreMouvement action={action} choisis={choisis} config={config} onToast={onToast}
          onClose={(fait) => { setAction(null); if (fait) setSelection(new Set()); }} />
      )}
    </div>
  );
}

/** Envoi vers un site ou retour au dépôt des pneus sélectionnés */
function FenetreMouvement({ action, choisis, config, onToast, onClose }) {
  const [site, setSite] = useState("");
  const [remisA, setRemisA] = useState("");
  const [convoi, setConvoi] = useState("");
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(false);
  const transfert = action === "transfert";
  const concernes = transfert ? choisis : choisis.filter((p) => p.st === "site");
  const valider = async () => {
    if (transfert && (!site || remisA.trim().length < 3)) { onToast("Indiquez le site et la personne à qui les pneus sont remis", "err"); return; }
    setEnCours(true);
    try {
      const series = concernes.map((p) => p.serial);
      const r = transfert
        ? await commandeCaisse("transfererPneus", { series, site, remisA, convoi })
        : await commandeCaisse("retournerPneusAuDepot", { series, motif });
      onToast(transfert ? `${r.nombre} pneu(s) envoyé(s) vers ${site}` : `${r.nombre} pneu(s) revenu(s) au dépôt`);
      onClose(true);
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };
  return (
    <Fenetre titre={transfert ? `Envoyer ${concernes.length} pneu(s) vers un site` : `Retour au dépôt (${concernes.length})`} onClose={() => !enCours && onClose(false)}>
      <p className="text-xs text-slate-500 font-mono break-words">{concernes.map((p) => p.serial).join(", ")}</p>
      {transfert ? (
        <>
          <Champ label="Site de destination" requis>
            <select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>
              <option value="">— choisir —</option>
              {config.sites.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Champ>
          <Champ label="Remis à" requis><input value={remisA} onChange={(e) => setRemisA(e.target.value)} placeholder="Nom de la personne qui reçoit les pneus" className={classeChamp} /></Champ>
          <Champ label="Camion de transport"><input value={convoi} onChange={(e) => setConvoi(e.target.value)} placeholder="ex. 443WWCI01" autoCapitalize="characters" className={classeChamp} /></Champ>
        </>
      ) : (
        <>
          {concernes.length < choisis.length && <p className="text-xs text-orange-700">Seuls les pneus qui sont sur un site reviennent au dépôt ; les autres sont ignorés.</p>}
          <Champ label="Motif"><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Surplus, mauvaise dimension" className={classeChamp} /></Champ>
        </>
      )}
      <div className="flex gap-2 pt-1">
        <button onClick={valider} disabled={enCours || !concernes.length}
          className="flex-1 flex items-center justify-center gap-2 py-3 rounded-lg bg-emerald-600 text-white font-black disabled:opacity-50">
          {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} Confirmer
        </button>
        <button onClick={() => onClose(false)} disabled={enCours} className="px-4 py-3 rounded-lg border-2 border-slate-300 font-bold text-slate-700">Fermer</button>
      </div>
    </Fenetre>
  );
}

/** Fiche d'un pneu et son historique (journal partagé avec la Maintenance) */
function FichePneu({ p, depot, onRetour }) {
  const [journal, setJournal] = useState(undefined);
  useEffect(() => (p ? suivreJournalPneu(p.serial, setJournal) : undefined), [p?.serial]);
  const retour = <button onClick={onRetour} className="flex items-center gap-1 text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Pneus</button>;
  if (!p) return <div className="space-y-4">{retour}<p className="text-slate-500">Pneu introuvable.</p></div>;
  const infos = [
    ["Statut", STATUTS[p.st].label], ["Lieu / camion", lieuDe(p, p.st, depot)], ["Marque", p.marque], ["Dimension", p.dimension],
    ["État", p.etat], ["Prix unitaire", p.pu ? formatF(p.pu) : "—"], ["Lot", p.lot || "—"], ["Fournisseur", p.fournisseur || "—"],
    ["Facture / BL", p.fact || "—"], ["Date d’achat", formatDate(p.dateAchat || p.dateEntree) || "—"],
  ];
  return (
    <div className="space-y-4">
      {retour}
      <h2 className="text-xl font-black text-ls-blue-700 font-mono break-all">{p.serial}</h2>
      <Carte>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          {infos.map(([k, v]) => <div key={k}><dt className="text-[11px] font-bold text-slate-500">{k}</dt><dd className="text-sm font-medium text-slate-900">{v || "—"}</dd></div>)}
        </dl>
      </Carte>
      <Carte titre="Historique">
        {journal === undefined ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !journal.length ? <p className="text-xs text-slate-500">Aucun mouvement.</p> : (
          <ul className="space-y-1.5">
            {journal.map((l) => (
              <li key={l.id} className="text-sm">
                <span className="text-[11px] font-mono text-slate-500">{formatDate(l.date)} {l.heure || ""}</span>{" "}
                <b>{l.type}</b>{l.immat ? ` · ${l.immat}` : ""}{l.position ? ` · ${l.position}` : ""}{l.obs ? ` · ${l.obs}` : ""}
                <span className="text-xs text-slate-500"> — {l.saisiPar || l.pneumaticien || "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </div>
  );
}

/** Réception d'un lot de pneus achetés : contrôles en direct, numéros de série, photos de la facture */
function ReceptionLot({ config, parCle, toutes, onToast, onRetour }) {
  const [v, setV] = useState({ date: aujourdhui(), fourn: "", fact: "", marque: "", dim: "", qual: "Neuf", pu: "", qte: "", dem: "", note: "" });
  const [texte, setTexte] = useState("");
  const [gen, setGen] = useState({ prefixe: "", debut: "", fin: "", chiffres: "" });
  const [photos, setPhotos] = useState([]);
  const [envoi, setEnvoi] = useState("");
  const fichier = useRef(null);
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const series = lireSeries(texte);
  const valeurs = { ...v, pu: Math.round(Number(v.pu) || 0), qte: parseInt(v.qte, 10) || 0, series };
  const ctl = controlerReception(valeurs, { pneus: parCle, photos: photos.length, demandes: toutes, aujourdhui: aujourdhui() });
  const demandesPneus = toutes.filter((d) => d.type === "pneu" && d.statut !== "annule").map((d) => d.num);

  const generer = () => {
    try {
      const l = genererSeries(gen);
      setTexte((t) => [t.trim(), ...l].filter(Boolean).join("\n"));
    } catch (e) { onToast(e.message, "err"); }
  };
  const ajouterPhotos = async (files) => {
    for (const f of Array.from(files || [])) {
      if (!f.type.startsWith("image/")) continue;
      try { const blob = await compresserImage(f); setPhotos((p) => [...p, { blob, url: URL.createObjectURL(blob) }]); } catch { onToast("Photo illisible", "err"); }
    }
  };
  const enregistrer = async () => {
    if (ctl.bloquant || envoi) return;
    if (series.length > MAX_PNEUS_OPERATION) { onToast(`${MAX_PNEUS_OPERATION} pneus maximum par réception`, "err"); return; }
    try {
      const refs = [];
      for (let i = 0; i < photos.length; i++) {
        setEnvoi(`Envoi de la photo ${i + 1}/${photos.length}…`);
        refs.push(await envoyerPhotoCaisse(photos[i].blob, "Facture / BL"));
      }
      setEnvoi("Enregistrement du lot…");
      const r = await commandeCaisse("receptionnerLotPneus", { v: valeurs, series, photos: refs });
      onToast(`Lot ${r.lot} enregistré : ${r.nombre} pneu(s) au dépôt`);
      onRetour();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnvoi("");
    }
  };

  return (
    <div className="space-y-4">
      <button onClick={onRetour} className="flex items-center gap-1 text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Pneus</button>
      <h2 className="text-xl font-black text-ls-blue-700">Réception d’un lot de pneus</h2>
      <Carte titre="Achat">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Champ label="Date de réception" requis><input type="date" value={v.date} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Fournisseur" requis><input value={v.fourn} onChange={(e) => set("fourn", e.target.value)} className={classeChamp} /></Champ>
          <Champ label="N° facture / bon de livraison" requis><input value={v.fact} onChange={(e) => set("fact", e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Demande de paiement liée">
            <input value={v.dem} onChange={(e) => set("dem", e.target.value.toUpperCase())} list="pneus-demandes" placeholder="ex. LS-2610-014" className={classeChamp} />
            <datalist id="pneus-demandes">{demandesPneus.map((n) => <option key={n} value={n} />)}</datalist>
          </Champ>
          <Champ label="Marque" requis>
            <input value={v.marque} onChange={(e) => set("marque", e.target.value)} list="pneus-marques" className={classeChamp} />
            <datalist id="pneus-marques">{(config.pneuMarques || []).map((m) => <option key={m} value={m} />)}</datalist>
          </Champ>
          <Champ label="Dimension" requis>
            <input value={v.dim} onChange={(e) => set("dim", e.target.value)} list="pneus-dims" placeholder="ex. 315/80 R22.5" className={classeChamp} />
            <datalist id="pneus-dims">{(config.pneuDims || []).map((m) => <option key={m} value={m} />)}</datalist>
          </Champ>
          <Champ label="État">
            <select value={v.qual} onChange={(e) => set("qual", e.target.value)} className={classeChamp}>
              {Object.keys(QUALITES_PNEU).map((q) => <option key={q}>{q}</option>)}
            </select>
          </Champ>
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Prix unitaire (F)" requis><input type="number" inputMode="numeric" min="0" value={v.pu} onChange={(e) => set("pu", e.target.value)} className={classeChamp} /></Champ>
            <Champ label="Quantité" requis><input type="number" inputMode="numeric" min="1" value={v.qte} onChange={(e) => set("qte", e.target.value)} className={classeChamp} /></Champ>
          </div>
          <Champ label="Note" className="sm:col-span-2"><input value={v.note} onChange={(e) => set("note", e.target.value)} className={classeChamp} /></Champ>
        </div>
      </Carte>

      <Carte titre={`Numéros de série (${series.length}${valeurs.qte ? ` / ${valeurs.qte}` : ""})`}>
        <textarea rows={6} value={texte} onChange={(e) => setTexte(e.target.value)} className={`${classeChamp} font-mono text-xs`}
          placeholder={"Un numéro par ligne (ou séparés par ; ou ,)\nCopier-coller depuis Excel accepté"} />
        <div className="rounded-xl border-2 border-dashed border-slate-300 p-2 space-y-1.5">
          <div className="text-xs font-bold text-slate-600">Générateur : numéros qui se suivent</div>
          <div className="grid grid-cols-4 gap-1.5">
            <input value={gen.prefixe} onChange={(e) => setGen((g) => ({ ...g, prefixe: e.target.value }))} placeholder="Préfixe" className={`${classeChamp} text-xs`} />
            <input type="number" value={gen.debut} onChange={(e) => setGen((g) => ({ ...g, debut: e.target.value }))} placeholder="Début" className={`${classeChamp} text-xs`} />
            <input type="number" value={gen.fin} onChange={(e) => setGen((g) => ({ ...g, fin: e.target.value }))} placeholder="Fin" className={`${classeChamp} text-xs`} />
            <input type="number" value={gen.chiffres} onChange={(e) => setGen((g) => ({ ...g, chiffres: e.target.value }))} placeholder="Chiffres" className={`${classeChamp} text-xs`} />
          </div>
          <button type="button" onClick={generer} className="px-3 py-1.5 rounded-lg bg-ls-blue-700 text-white font-bold text-xs">Ajouter ces numéros</button>
        </div>
        {ctl.lignes.some((l) => l.st !== "ok") && (
          <div className="flex flex-wrap gap-1">
            {ctl.lignes.filter((l) => l.st !== "ok").slice(0, 30).map((l, i) => (
              <span key={i} className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-red-100 text-red-800">{l.s} · {l.st === "existe" ? "déjà enregistré" : l.st === "doublon" ? "en double" : "trop court"}</span>
            ))}
          </div>
        )}
      </Carte>

      <Carte titre="Photos de la facture / du bon de livraison">
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p, i) => (
            <div key={p.url} className="relative aspect-square rounded-lg overflow-hidden bg-slate-100">
              <img src={p.url} alt="" className="w-full h-full object-cover" />
              <button type="button" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} aria-label="Retirer"
                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
            </div>
          ))}
          <button type="button" onClick={() => fichier.current?.click()}
            className="aspect-square rounded-lg border-2 border-dashed border-slate-300 text-slate-500 flex flex-col items-center justify-center gap-1 text-[11px] font-bold">
            <ImagePlus className="w-6 h-6" /> Ajouter
          </button>
        </div>
        <input ref={fichier} type="file" accept="image/*" multiple hidden onChange={(e) => { ajouterPhotos(e.target.files); e.target.value = ""; }} />
      </Carte>

      <Carte titre="Contrôles avant enregistrement">
        <ul className="space-y-1">
          {ctl.checks.map((c, i) => (
            <li key={i} className={`flex gap-2 items-start text-sm ${c.s === "ok" ? "text-emerald-700" : c.s === "ko" ? "text-red-700 font-bold" : "text-orange-700"}`}>
              {c.s === "ok" ? <Check className="w-4 h-4 mt-0.5 shrink-0" /> : c.s === "ko" ? <X className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />}
              <span>{c.m}</span>
            </li>
          ))}
        </ul>
        <button onClick={enregistrer} disabled={ctl.bloquant || !!envoi}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-ls-orange-500 text-white font-black disabled:opacity-40">
          {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} Enregistrer le lot
        </button>
        {envoi && <p className="text-xs text-slate-600">{envoi}</p>}
      </Carte>
    </div>
  );
}
