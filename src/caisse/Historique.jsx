// Historique des achats de pièces et liste des fournisseurs (rapport d'évolution du 15/10/2026, point 5).
// Toutes les demandes sont lues une fois à l'ouverture (comptes qui voient toutes les demandes).
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronDown, Loader2, Search, RefreshCw, History, Inbox } from "lucide-react";
import { Bandeau, ChiffreBandeau, EnTetePage } from "../habillage";
import { formatF, formatDate, achatsDePieces, grouperAchats, listeFournisseurs, ETATS, correspondRecherche } from "../../functions/shared/caisse/index.js";
import { lireToutesLesDemandes } from "./caisse-service";
import { messageErreur } from "../session";
import { Carte, classeChamp, BoutonPdf } from "./ui";
import { exporterHistoriquePieces, exporterFournisseurs } from "./pdf";

const PERIODES = [["tout", "Depuis le début"], ["12", "12 derniers mois"], ["annee", "Cette année"], ["3", "3 derniers mois"]];
function depuis(periode) {
  const d = new Date();
  if (periode === "annee") return `${d.getFullYear()}-01-01`;
  if (periode === "12" || periode === "3") { d.setMonth(d.getMonth() - Number(periode)); return d.toISOString().slice(0, 10); }
  return "";
}

export default function Historique({ utilisateur, onOuvrir, onRetour, onToast }) {
  const [demandes, setDemandes] = useState(null);
  const [onglet, setOnglet] = useVuePersistante("caisse-historique", "pieces");
  const [periode, setPeriode] = useState("12");
  const [q, setQ] = useState("");
  const [engin, setEngin] = useState("");
  const [ouvert, setOuvert] = useState(null);
  const charger = () => {
    setDemandes(null);
    lireToutesLesDemandes().then(setDemandes).catch((e) => { onToast("❌ " + messageErreur(e), "err"); setDemandes([]); });
  };
  useEffect(charger, []);

  const debut = depuis(periode);
  const dansPeriode = useMemo(() => (demandes || []).filter((d) => !debut || String(d.date || "") >= debut), [demandes, debut]);
  const achats = useMemo(() => achatsDePieces(dansPeriode), [dansPeriode]);
  const fournisseurs = useMemo(() => listeFournisseurs(dansPeriode), [dansPeriode]);

  // Recherche : nom de la pièce ou du fournisseur ; immatriculation (pièces achetées pour cet engin)
  const piecesVues = grouperAchats(achats.filter((a) => (!engin.trim() || correspondRecherche({ libelle: a.engin }, engin))
    && (!q.trim() || correspondRecherche({ libelle: a.nom }, q))));
  const fournisseursVus = fournisseurs.filter((f) => !q.trim() || correspondRecherche({ libelle: f.nom }, q));
  const libellePeriode = PERIODES.find(([k]) => k === periode)?.[1];
  const filtres = [libellePeriode, q && `Recherche : ${q}`, onglet === "pieces" && engin && `Immatriculation : ${engin}`].filter(Boolean).join(" · ");

  return (
    <div className="space-y-4">
      <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Demandes</button>
      <EnTetePage Icone={History} titre="Historique des achats" sousTitre="Pièces achetées et fournisseurs, toutes demandes confondues" />
      <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["pieces", "Achats de pièces"], ["fournisseurs", "Fournisseurs"]].map(([k, l]) => (
          <button key={k} onClick={() => { setOnglet(k); setOuvert(null); }}
            className={`py-2 rounded-full font-bold text-sm transition ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>{l}</button>
        ))}
      </div>
      <Carte>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative sm:col-span-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className={`${classeChamp} pl-9`}
              placeholder={onglet === "pieces" ? "Pièce (ex. filtre à huile)" : "Fournisseur"} />
          </div>
          {onglet === "pieces" && (
            <input type="search" value={engin} onChange={(e) => setEngin(e.target.value)} className={classeChamp} placeholder="Immatriculation (ex. 1791)" />
          )}
          <Select value={periode} onChange={(e) => setPeriode(e.target.value)} className={classeChamp} aria-label="Période">
            {PERIODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </div>
        <p className="text-xs text-slate-500">Demandes refusées et annulées non comptées. Le montant engagé compte les demandes en attente, validées et payées.</p>
      </Carte>

      {demandes === null ? (
        <div className="text-center py-10 text-slate-500"><Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />Chargement de toutes les demandes…</div>
      ) : onglet === "pieces" ? (
        <>
          <Bandeau>
            <div className="grid grid-cols-3 gap-2">
              <ChiffreBandeau libelle="Pièces" valeur={piecesVues.length} />
              <ChiffreBandeau libelle="Achats" valeur={piecesVues.reduce((s, p) => s + p.nombre, 0)} />
              <ChiffreBandeau libelle="Montant" valeur={formatF(piecesVues.reduce((s, p) => s + p.montant, 0))} accent />
            </div>
          </Bandeau>
          {piecesVues.map((p) => (
            <div key={p.cle} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <button onClick={() => setOuvert(ouvert === p.cle ? null : p.cle)} className="w-full text-left p-3 flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-slate-900">{p.nom}</div>
                  <div className="text-xs text-slate-600">
                    Acheté <b className={p.nombre > 1 ? "text-ls-orange-700" : ""}>{p.nombre} fois</b> · {p.quantite} unité(s) · {formatF(p.montant)} · dernier achat le {formatDate(p.dernier)}
                  </div>
                  <div className="text-xs text-slate-500">PU : dernier {formatF(p.dernierPrix)} · de {formatF(p.prixMin)} à {formatF(p.prixMax)}</div>
                  {p.engins.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {p.engins.map((e) => (
                        <span key={e.engin} className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${e.n > 1 ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-700"}`}>
                          {e.engin}{e.n > 1 ? ` × ${e.n}` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <ChevronDown className={`w-4 h-4 mt-1 text-slate-400 shrink-0 transition-transform ${ouvert === p.cle ? "rotate-180" : ""}`} />
              </button>
              {ouvert === p.cle && (
                <div className="border-t border-slate-100 divide-y divide-slate-100">
                  {p.achats.map((a) => (
                    <button key={`${a.id}-${a.ligne}`} onClick={() => onOuvrir(a.id)} className="w-full text-left px-3 py-2 text-xs flex justify-between gap-2 hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="font-mono text-slate-500">{a.num}</span> · {formatDate(a.date)} · <b className="font-mono">{a.engin || "—"}</b> · {a.qte} × {formatF(a.pu)}
                        {a.fournisseur ? ` · ${a.fournisseur}` : ""}
                      </span>
                      <span className="whitespace-nowrap font-bold" style={{ color: ETATS[a.etat]?.couleur }}>{ETATS[a.etat]?.court}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {!piecesVues.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4 text-slate-400" />Aucun achat de pièce avec ces filtres.</p>}
          <BoutonPdf onToast={onToast} disabled={!piecesVues.length}
            onExporter={() => exporterHistoriquePieces(piecesVues, { filtres, auteur: utilisateur.nom })} />
        </>
      ) : (
        <>
          <Bandeau>
            <div className="grid grid-cols-3 gap-2">
              <ChiffreBandeau libelle="Fournisseurs" valeur={fournisseursVus.length} />
              <ChiffreBandeau libelle="Engagé" valeur={formatF(fournisseursVus.reduce((s, f) => s + f.engage, 0))} />
              <ChiffreBandeau libelle="Payé" valeur={formatF(fournisseursVus.reduce((s, f) => s + f.paye, 0))} accent />
            </div>
          </Bandeau>
          {fournisseursVus.map((f) => (
            <div key={f.cle} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <button onClick={() => setOuvert(ouvert === f.cle ? null : f.cle)} className="w-full text-left p-3 flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-slate-900">{f.nom}</div>
                  <div className="text-xs text-slate-600">{f.nombre} demande(s) · engagé {formatF(f.engage)} · payé <b>{formatF(f.paye)}</b> · dernière le {formatDate(f.dernier)}</div>
                  <div className="text-xs text-slate-500 truncate">{f.types.join(", ")}{f.sites.length ? ` · ${f.sites.join(", ")}` : ""}</div>
                </div>
                <ChevronDown className={`w-4 h-4 mt-1 text-slate-400 shrink-0 transition-transform ${ouvert === f.cle ? "rotate-180" : ""}`} />
              </button>
              {ouvert === f.cle && (
                <div className="border-t border-slate-100 divide-y divide-slate-100">
                  {f.demandes.map((d) => (
                    <button key={d.id} onClick={() => onOuvrir(d.id)} className="w-full text-left px-3 py-2 text-xs flex justify-between gap-2 hover:bg-slate-50">
                      <span className="min-w-0 truncate"><span className="font-mono text-slate-500">{d.num}</span> · {formatDate(d.date)} · {d.objet}</span>
                      <b className="whitespace-nowrap">{formatF(d.total)}</b>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {!fournisseursVus.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4 text-slate-400" />Aucun fournisseur avec ces filtres.</p>}
          <BoutonPdf onToast={onToast} disabled={!fournisseursVus.length}
            onExporter={() => exporterFournisseurs(fournisseursVus, { filtres, auteur: utilisateur.nom })} />
        </>
      )}
      <button onClick={charger} className="mx-auto flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-bold text-slate-600"><RefreshCw className="w-3.5 h-3.5" /> Recharger</button>
    </div>
  );
}
