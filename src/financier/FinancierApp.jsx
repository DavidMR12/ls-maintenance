// =============================================================
// Module FINANCIER (demande du SAF du 16/10/2026) : chèques clients, chèques fournisseurs (dont les paiements de la
// Caisse par chèque ou virement, repris automatiquement), paiements CNPS et impôts, tableau de bord du solde par
// banque. Code personnel à l'ouverture. Logique : functions/shared/financier ; écritures : functions/financier.js.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import Select, { CLASSE_PANNEAU, classeLigne, PastilleChoix, TexteChoix } from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { IllustrationFinancier } from "../IllustrationsModules";
import { User, Loader2, Users, Truck, Landmark, Receipt, LayoutDashboard, PieChart, Plus, Search, Settings, Paperclip, Eye, AlertTriangle, ChevronLeft, Inbox } from "lucide-react";
import {
  CalendarCheck, CalendarClock, Hash, Building2, FileText, ArrowDownToLine, CheckCircle2, Ban, XCircle, Tag, Layers, Wallet, Pencil, History, Check,
  Banknote, Save, Upload, Bell, X,
} from "lucide-react";
import { Filter, CalendarDays, ArrowUpRight, ArrowDownRight, Scale, Hourglass, FileCheck2, ChevronRight } from "lucide-react";
import { Champ as ChampI, Bloc, Recherche } from "../hse/habillageHse";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import Logo from "../Logo";
import VerrouModule from "../VerrouModule";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp, BoutonPdf, formatDateHeure } from "../caisse/ui";
import { EnTetePage, EnTeteModule, Bandeau, ChiffreBandeau, BarreBas, ValeurAjustee, Chargement, BoutonRetour } from "../habillage";
import { EnTeteFiche, GrilleInfos, HistoriqueFiche, TitreSection } from "../vuesFiche";
import { nouveauDocument } from "../caisse/pdf";
import { formatF } from "../../functions/shared/caisse/outils.js";
import {
  CATEGORIES, STATUTS, TRANSITIONS, NATURES_CNPS, MODES, statutDe, nettoyerOperation, controlerOperation, doublonsCheque, tableauBanque,
  filtrerOperations, dateOp, tiersOp, accesFinancier, peutGererFin, banqueDe, modeBancaire, controlerSaisieAvancee, relevesAttendus, libelleMois,
} from "../../functions/shared/financier/index.js";
import { suivreConfigFin, suivreOperationsFin, suivreRelevesFin, envoyerPieceFin, lienPieceFin, commandeFin } from "./financier-service";
import { TableauDepenses } from "./Depenses";
import { PERIODES_DEPENSES } from "../../functions/shared/financier/depenses.js";

export { accesFinancier };

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const jourFr = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const debutMois = () => `${aujourdhui().slice(0, 8)}01`;
async function lancer(onToast, type, data, message) {
  try { const r = await commandeFin(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}
export function Pastille({ op, className = "" }) {
  const s = statutDe(op);
  return <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${className}`} style={{ background: s.couleur, color: s.texteNoir ? "#3D2E00" : "#fff" }}>{s.nom}</span>;
}
const ICONES = { client: Users, fournisseur: Truck, cnps: Landmark, impot: Receipt, tableau: LayoutDashboard, depenses: PieChart };
// En-tête de chaque page (habillage du 09/11/2026)
const SOUS_TITRES = {
  client: "Chèques reçus des clients : déposés, encaissés ou rejetés",
  fournisseur: "Chèques et virements aux fournisseurs, dont les paiements de la Caisse",
  cnps: "Cotisations et régularisations payées à la CNPS",
  impot: "ITS, TVA, patente et autres impôts payés",
};
const COULEURS_BARRES = ["bg-ls-blue-500", "bg-ls-orange-500", "bg-emerald-500", "bg-violet-500", "bg-sky-500", "bg-rose-500"];
const TITRES_REPARTITION = { client: "Principaux clients", fournisseur: "Principaux fournisseurs", cnps: "Répartition par nature", impot: "Répartition par impôt ou taxe" };
/** Regroupe des opérations par clé : [{ nom, total, n }] du plus grand au plus petit, les suivants réunis dans « Autres » */
function repartir(liste, cle, max = 5) {
  const m = new Map();
  for (const o of liste) { const k = cle(o) || "Non renseigné"; const x = m.get(k) || { nom: k, total: 0, n: 0 }; x.total += o.montant || 0; x.n += 1; m.set(k, x); }
  const tri = [...m.values()].sort((a, b) => b.total - a.total);
  if (tri.length <= max + 1) return tri;
  const autres = tri.slice(max).reduce((a, x) => ({ nom: `Autres (${tri.length - max})`, total: a.total + x.total, n: a.n + x.n, autres: true }), { total: 0, n: 0 });
  return [...tri.slice(0, max), autres];
}
/** Barres de répartition (touchables pour filtrer) */
function Repartition({ lignes, total, onChoisir, actif }) {
  return (
    <ul className="space-y-2">
      {lignes.map((x, i) => {
        const part = total ? Math.round((x.total / total) * 100) : 0;
        const c = COULEURS_BARRES[i % COULEURS_BARRES.length];
        const Balise = onChoisir && !x.autres ? "button" : "div";
        return (
          <li key={x.nom}>
            <Balise onClick={onChoisir && !x.autres ? () => onChoisir(x.nom) : undefined}
              className={`w-full text-left rounded-2xl border px-3 py-2 space-y-1.5 ${actif === x.nom ? "border-ls-orange-400 bg-ls-orange-50" : "border-slate-200 bg-slate-50/60"} ${Balise === "button" ? "hover:border-ls-blue-200" : ""}`}>
              <div className="flex items-center gap-2 text-sm">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${c}`} />
                <span className="flex-1 min-w-0 mot-entier font-bold text-slate-800">{x.nom}</span>
                <b className="whitespace-nowrap">{formatF(x.total)}</b>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden"><div className={`h-full rounded-full ${c}`} style={{ width: `${part}%` }} /></div>
                <span className="text-[11px] text-slate-500 whitespace-nowrap">{part} % · {x.n} op.</span>
              </div>
            </Balise>
          </li>
        );
      })}
    </ul>
  );
}
const LIBELLES_NAV = { client: "Clients", fournisseur: "Fourniss.", cnps: "CNPS", impot: "Impôts", tableau: "Banque", depenses: "Dépenses" };

export default function FinancierApp({ session, onMenu, onToast }) {
  const [cfg, setCfg] = useState(null);
  const [ops, setOps] = useState(null);
  const [ouvert, setOuvert] = useState(!!session.support || session.roleCaisse === "DG");
  const [vue, setVue] = useVuePersistante("financier", "tableau");
  const [fiche, setFiche] = useState(null);
  useEffect(() => suivreConfigFin(setCfg), []);
  useEffect(() => (ouvert ? suivreOperationsFin(setOps) : undefined), [ouvert]);
  const [releves, setReleves] = useState([]);
  useEffect(() => (ouvert ? suivreRelevesFin(setReleves) : undefined), [ouvert]);
  const u = session;
  if (!cfg || (ouvert && ops === null)) return <Chargement />;
  const opFiche = fiche && ops?.find((o) => o.id === fiche);
  const ctx = { u, cfg, ops: ops || [], releves, onToast, ouvrirFiche: setFiche };
  const relevesEnRetard = ouvert ? relevesAttendus(cfg, ops || [], releves, aujourdhui(), cfg.delaiReleve).filter((r) => r.enRetard) : [];
  const vues = ["client", "fournisseur", "cnps", "impot", "tableau", "depenses"];
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <EnTeteModule module="FINANCIER" session={session} onMenu={onMenu} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {!ouvert && <VerrouModule session={session} module="financier" titre="Financier" onOuvert={() => setOuvert(true)} onToast={onToast} />}
        {ouvert && (<>
          {relevesEnRetard.length > 0 && (
            <button onClick={() => setVue("tableau")} className="w-full text-left rounded-2xl bg-gradient-to-r from-red-600 to-red-500 text-white p-3 text-sm shadow-md">
              <div className="font-black flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Relevé bancaire manquant</div>
              <div>{relevesEnRetard.map((r) => `${r.nomBanque} : ${libelleMois(r.mois)}`).join(" · ")} — à joindre dans l'onglet Banque.</div>
            </button>
          )}
          {vue === "depenses" && <TableauDepenses {...ctx} />}
          {vue === "tableau" && <TableauBord {...ctx} onParametres={peutGererFin(u) ? () => setVue("param") : null} />}
          {CATEGORIES[vue] && <ListeOperations key={vue} categorie={vue} {...ctx} />}
          {vue === "param" && <Parametres {...ctx} onRetour={() => setVue("tableau")} />}
        </>)}
      </main>
      {opFiche && <FicheOperation op={opFiche} {...ctx} onClose={() => setFiche(null)} />}
      {ouvert && (
        <BarreBas items={vues.map((v) => ({ id: v, Icone: ICONES[v], libelle: LIBELLES_NAV[v], actif: vue === v || (v === "tableau" && vue === "param"), onClick: () => setVue(v) }))} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Listes (un onglet par catégorie)
function Periode({ du, au, setDu, setAu }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <ChampI label="Du"><input type="date" value={du} max={au} onChange={(e) => setDu(e.target.value)} className={classeChamp} /></ChampI>
      <ChampI label="Au"><input type="date" value={au} min={du} onChange={(e) => setAu(e.target.value)} className={classeChamp} /></ChampI>
    </div>
  );
}

export function ListeOperations({ categorie, u, cfg, ops, onToast, ouvrirFiche }) {
  const C = CATEGORIES[categorie];
  const [du, setDu] = useState(debutMois());
  const [au, setAu] = useState(aujourdhui());
  const [statut, setStatut] = useState("");
  const [tiers, setTiers] = useState("");
  const [creation, setCreation] = useState(false);
  const liste = filtrerOperations(ops, { categorie, du, au, statut, tiers });
  const comptees = liste.filter((o) => !["annule", "rejete"].includes(o.statut));
  const total = comptees.reduce((s, o) => s + o.montant, 0);
  const filtresTexte = `Période du ${jourFr(du)} au ${jourFr(au)}${statut ? ` · ${STATUTS[categorie][statut].nom}` : ""}${tiers ? ` · « ${tiers} »` : ""} · ${liste.length} ligne(s)`;
  const exporter = async () => {
    const { tableau, enregistrer } = await nouveauDocument(C.titre, filtresTexte, u.nom, true, "FINANCIER");
    const entete = categorie === "client" ? ["Réception", "Client", "N° chèque", "Banque émettrice", "Facture", "Dépôt", "Encaissement", "Statut", "Montant"]
      : categorie === "fournisseur" ? ["Émission", "Fournisseur", "N° / mode", "Banque", "Objet", "Débit", "Statut", "Montant"]
        : ["Paiement", "Période", "Nature", "Mode", "Référence", "Statut", "Montant"];
    const ligne = (o) => (categorie === "client" ? [jourFr(o.dateReception), o.client, o.numero, o.banqueEmettrice, o.facture, jourFr(o.dateDepot), jourFr(o.dateEncaissement), statutDe(o).nom, formatF(o.montant)]
      : categorie === "fournisseur" ? [jourFr(o.dateEmission), o.fournisseur, `${o.numero || "—"} (${MODES[o.mode] || "Chèque"})`, banqueDe(cfg, o.banque)?.nom || "", o.objet, jourFr(o.dateDebit), statutDe(o).nom, formatF(o.montant)]
        : [jourFr(o.datePaiement), o.periode, o.nature, MODES[o.mode] || "", o.reference, statutDe(o).nom, formatF(o.montant)]);
    tableau({ head: [entete], body: [...liste.map(ligne), [{ content: "Total (hors annulés et rejetés)", colSpan: entete.length - 1, styles: { fontStyle: "bold" } }, { content: formatF(total), styles: { fontStyle: "bold" } }]] });
    enregistrer(`financier-${categorie}-${du}_${au}.pdf`);
  };
  return (
    <div className="space-y-3">
      <EnTetePage Icone={ICONES[categorie]} decor={<IllustrationFinancier />} titre={C.titre} sousTitre={SOUS_TITRES[categorie]}
        action={<button onClick={() => setCreation(true)} className="px-3 py-2 rounded-xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white text-sm font-bold flex items-center gap-1 shadow-md shrink-0"><Plus className="w-4 h-4" /> Nouveau</button>} />
      <Bandeau>
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white/75">Du {jourFr(du)} au {jourFr(au)}</div>
            <ValeurAjustee className="text-2xl font-black leading-tight">{formatF(total)}</ValeurAjustee>
            <div className="text-xs text-white/80">{comptees.length} opération(s) comptée(s), hors annulées et rejetées</div>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">{React.createElement(ICONES[categorie], { className: "w-5 h-5" })}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {Object.entries(STATUTS[categorie]).map(([k, st]) => {
            const l = filtrerOperations(ops, { categorie, du, au, tiers, statut: k });
            return (
              <button key={k} onClick={() => setStatut(statut === k ? "" : k)}
                className={`text-left rounded-2xl p-2.5 border min-w-0 ${statut === k ? "bg-white text-slate-900 border-white" : "bg-white/10 border-white/15 hover:bg-white/15"}`}>
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold leading-tight"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: st.couleur }} />{st.nom}</div>
                <div className="text-lg font-black leading-tight">{l.length}</div>
                <div className={`text-[11px] whitespace-nowrap ${statut === k ? "text-slate-600" : "text-white/75"}`}>{formatF(l.reduce((x, o) => x + o.montant, 0))}</div>
              </button>
            );
          })}
        </div>
      </Bandeau>
      <Bloc Icone={Filter} titre="Filtres" teinte="indigo">
        <Recherche value={tiers} onChange={setTiers} placeholder={C.tiers ? `${C.nom}, n° de chèque, référence…` : "Nature, référence…"} />
        <Periode du={du} au={au} setDu={setDu} setAu={setAu} />
        <ChampI label="Statut" Icone={Tag} teinte="ambre">
          <Select value={statut} onChange={(e) => setStatut(e.target.value)} className={classeChamp} aria-label="Statut">
            <option value="">Tous les statuts</option>{Object.entries(STATUTS[categorie]).map(([k, s]) => <option key={k} value={k}>{s.nom}</option>)}
          </Select>
        </ChampI>
        {(statut || tiers) && <button onClick={() => { setStatut(""); setTiers(""); }} className="text-xs font-bold text-ls-blue-700 underline">Effacer les filtres</button>}
      </Bloc>
      {comptees.length > 0 && (
        <Carte titre={TITRES_REPARTITION[categorie]} Icone={PieChart} classe={TEINTE.sarcelle}>
          <Repartition lignes={repartir(comptees, tiersOp)} total={total} actif={tiers} onChoisir={(nom) => setTiers(tiers === nom ? "" : nom)} />
          {categorie !== "client" && (
            <div className="flex flex-wrap gap-1.5">
              {repartir(comptees, (o) => MODES[o.mode] || "Mode non précisé", 6).map((m) => (
                <span key={m.nom} className="px-2.5 py-1 rounded-full bg-ls-blue-50 border border-ls-blue-100 text-[11px] font-bold text-ls-blue-800">{m.nom} : {formatF(m.total)} ({m.n})</span>
              ))}
            </div>
          )}
          <p className="text-[11px] text-slate-500">Hors opérations annulées et rejetées. Touchez une ligne pour ne voir que ses opérations.</p>
        </Carte>
      )}
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-slate-600 whitespace-nowrap"><b className="text-slate-900">{liste.length}</b> ligne(s) affichée(s)</span>
        <div className="w-32 shrink-0"><BoutonPdf label="PDF" onExporter={exporter} onToast={onToast} disabled={!liste.length} /></div>
      </div>
      <Carte titre={C.titre} Icone={ICONES[categorie]} classe={TEINTE.bleu}>
        {[...new Set([...liste].sort((a, b) => dateOp(b).localeCompare(dateOp(a))).map((o) => dateOp(o).slice(0, 7)))].map((mois) => {
          const dumois = liste.filter((o) => dateOp(o).slice(0, 7) === mois).sort((a, b) => dateOp(b).localeCompare(dateOp(a)));
          const tot = dumois.filter((o) => !["annule", "rejete"].includes(o.statut)).reduce((s, o) => s + o.montant, 0);
          return (
            <div key={mois} className="space-y-2">
              <div className="flex items-center gap-2 pt-1">
                <CalendarDays className="w-4 h-4 text-violet-600 shrink-0" />
                <span className="text-xs font-black text-slate-600 capitalize">{mois ? libelleMois(mois) : "Sans date"}</span>
                <span className="flex-1 h-px bg-slate-200" />
                <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">{dumois.length} · {formatF(tot)}</span>
              </div>
              {dumois.map((o) => {
                const st = statutDe(o);
                const barre = ["annule", "rejete"].includes(o.statut);
                return (
                  <button key={o.id} onClick={() => ouvrirFiche(o.id)} style={{ borderLeftColor: st.couleur }}
                    className="w-full text-left p-3 rounded-2xl border border-slate-200 border-l-[5px] bg-white hover:bg-slate-50 hover:shadow-sm transition flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-xs font-black" style={{ background: `${st.couleur}22`, color: st.texteNoir ? "#8A6500" : st.couleur }}>
                      {C.tiers ? (tiersOp(o) || "?").trim().slice(0, 2).toUpperCase() : React.createElement(ICONES[categorie], { className: "w-5 h-5" })}
                    </span>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="font-bold text-sm text-slate-900 mot-entier leading-tight">{tiersOp(o) || "—"}{o.numero ? <span className="text-slate-500 font-normal"> · n° {o.numero}</span> : null}</div>
                      <div className="flex flex-wrap gap-1 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600"><CalendarDays className="w-3 h-3" />{jourFr(dateOp(o))}</span>
                        {o.periode && <span className="px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700">{o.periode}</span>}
                        {o.mode && categorie !== "client" && <span className="px-1.5 py-0.5 rounded-md bg-ls-blue-50 text-ls-blue-700">{MODES[o.mode]}</span>}
                        {o.banque && banqueDe(cfg, o.banque) && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-teal-50 text-teal-700"><Landmark className="w-3 h-3" />{banqueDe(cfg, o.banque).nom}</span>}
                        {o.origine && <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700">Caisse {o.origine.num}</span>}
                        {(o.pieces || []).length > 0 && <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600"><Paperclip className="w-3 h-3" />{o.pieces.length}</span>}
                      </div>
                      {(o.doublons?.length > 0 || o.aCompleter?.length > 0) && (
                        <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0" />{o.doublons?.length ? "Doublon possible " : ""}{o.aCompleter?.length ? `À compléter : ${o.aCompleter.join(", ")}` : ""}</div>
                      )}
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <div className={`text-sm font-black whitespace-nowrap ${barre ? "text-slate-400 line-through" : "text-slate-900"}`}>{formatF(o.montant)}</div>
                      <Pastille op={o} />
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
        {!liste.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune opération sur cette période.</p>}
      </Carte>
      {creation && <FenetreOperation u={u} categorie={categorie} cfg={cfg} ops={ops} onClose={() => setCreation(false)} onToast={onToast} />}
    </div>
  );
}

// ---------------------------------------------------------------- Saisie / modification
function ChoixTiers({ valeur, options, onChange, placeholder }) {
  const [ouvert, setOuvert] = useState(false);
  const q = String(valeur || "").toUpperCase();
  // v373 : plus de coupure à 30 (clients ou fournisseurs au-delà absents de la liste, sans le dire)
  const res = options.filter((o) => o.toUpperCase().includes(q));
  const existe = options.some((o) => o.toUpperCase() === q.trim());
  return (
    <div className="relative">
      <input value={valeur} placeholder={placeholder} autoComplete="off" onFocus={() => setOuvert(true)} onBlur={() => setTimeout(() => setOuvert(false), 150)}
        onChange={(e) => { onChange(e.target.value); setOuvert(true); }} className={classeChamp} />
      {ouvert && (res.length > 0 || (q.trim() && !existe)) && (
        <div className={`absolute z-30 left-0 right-0 mt-1.5 ${CLASSE_PANNEAU}`}>
          {/* v369 : même habillage que les listes Select */}
          <div className="max-h-56 overflow-y-auto p-1.5 text-sm">
            {res.map((o) => <button key={o} type="button" onMouseDown={(e) => { e.preventDefault(); onChange(o); setOuvert(false); }} className={classeLigne(o.toUpperCase() === q.trim())}>
              <PastilleChoix genre="simple" texte={o} /><TexteChoix libelle={o} detail="" pris={o.toUpperCase() === q.trim()} />
            </button>)}
          </div>
          {q.trim() && !existe && <div className="px-3.5 py-2.5 border-t border-slate-100 bg-orange-50 text-xs font-bold text-orange-600">« {valeur.trim()} » sera ajouté à la liste.</div>}
        </div>
      )}
    </div>
  );
}

function SelectBanque({ value, onChange, cfg }) {
  return (
    <Select value={value || ""} onChange={(e) => onChange(e.target.value)} className={classeChamp}>
      <option value="">Choisir la banque…</option>{cfg.banques.filter((b) => b.actif || b.id === value).map((b) => <option key={b.id} value={b.id}>{b.nom}{b.entreprise ? ` (${b.entreprise})` : ""}</option>)}
    </Select>
  );
}

function ChampsPieces({ pieces, setPieces, onToast }) {
  const [envoi, setEnvoi] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-bold text-slate-600">Pièces jointes (scan, décharge, quittance…)</div>
      {pieces.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pieces.map((p, i) => (
            <span key={p.path} className="inline-flex items-center gap-1.5 max-w-full rounded-lg bg-ls-blue-50 border border-ls-blue-100 text-ls-blue-800 text-xs font-bold pl-2 pr-1 py-1">
              <Paperclip className="w-3.5 h-3.5 shrink-0" /><span className="truncate">{p.nom}</span>
              <button type="button" aria-label={`Retirer ${p.nom}`} onClick={() => setPieces(pieces.filter((_, j) => j !== i))} className="p-0.5 rounded hover:bg-red-100 text-red-600"><X className="w-3.5 h-3.5" /></button>
            </span>
          ))}
        </div>
      )}
      <label className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-3 text-sm font-bold cursor-pointer ${envoi ? "border-slate-200 text-slate-400" : "border-ls-blue-200 text-ls-blue-700 hover:bg-ls-blue-50"}`}>
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}{envoi ? "Envoi…" : "Ajouter un fichier (PDF, JPG ou PNG)"}
        <input type="file" accept="application/pdf,image/jpeg,image/png" multiple disabled={envoi} className="sr-only" onChange={async (e) => {
          const fichiers = [...(e.target.files || [])]; e.target.value = "";
          setEnvoi(true);
          try { const l = []; for (const f of fichiers) l.push(await envoyerPieceFin(f)); setPieces([...pieces, ...l]); }
          catch (err) { onToast("❌ " + messageErreur(err), "err"); }
          setEnvoi(false);
        }} />
      </label>
    </div>
  );
}

// Habillage de la saisie (v295, demande de David du 10/11/2026) : bandeau avec le montant, champs rangés par blocs
// Liste modifiable en étiquettes (v296, demande de David du 10/11/2026) : remplace la zone de texte « un par ligne ».
// La valeur reste le texte « un élément par ligne » : rien ne change à l'enregistrement.
const sansAccents = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function EditeurListe({ valeur, onChange, Icone, teinte, placeholder, vide }) {
  const elements = valeur.split("\n").map((x) => x.trim()).filter(Boolean);
  const [saisie, setSaisie] = useState("");
  const [filtre, setFiltre] = useState("");
  const existe = saisie.trim() && elements.some((x) => sansAccents(x) === sansAccents(saisie));
  const ajouter = () => { const t = saisie.trim(); if (!t || existe) return; onChange([...elements, t].join("\n")); setSaisie(""); };
  const retirer = (i) => onChange(elements.filter((_, j) => j !== i).join("\n"));
  const recherche = elements.length > 12;
  const affiches = elements.map((x, i) => [x, i]).filter(([x]) => !filtre || sansAccents(x).includes(sansAccents(filtre)));
  return (
    <div className="space-y-2.5">
      {recherche && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder={`Rechercher parmi ${elements.length}…`} className={`${classeChamp} pl-9`} />
        </div>
      )}
      {elements.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">{vide}</p>
      ) : (
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-1.5 ${recherche ? "max-h-72 overflow-y-auto pr-1" : ""}`}>
          {affiches.map(([x, i]) => (
            <div key={i} className="group flex items-center gap-2 rounded-xl border border-slate-200 bg-white pl-1.5 pr-1 py-1.5 shadow-sm hover:border-slate-300">
              <span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${TEINTE[teinte]}`}><Icone className="w-3.5 h-3.5" /></span>
              <span className="flex-1 min-w-0 text-sm font-bold text-slate-800 mot-entier">{x}</span>
              <button type="button" onClick={() => retirer(i)} aria-label={`Retirer ${x}`} title="Retirer"
                className="shrink-0 p-1.5 rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="w-4 h-4" /></button>
            </div>
          ))}
          {affiches.length === 0 && <p className="sm:col-span-2 text-center text-xs text-slate-400 py-2">Aucun résultat</p>}
        </div>
      )}
      <div className="flex gap-2">
        <input value={saisie} onChange={(e) => setSaisie(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouter(); } }}
          placeholder={placeholder} className={`${classeChamp} flex-1 min-w-0`} />
        <button type="button" onClick={ajouter} disabled={!saisie.trim() || existe}
          className="shrink-0 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white text-sm font-bold"><Plus className="w-4 h-4" /> Ajouter</button>
      </div>
      {existe && <p className="text-[11px] font-bold text-amber-700">Déjà dans la liste.</p>}
    </div>
  );
}
function BlocSaisie({ Icone, teinte, titre, children }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700">
        <span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${TEINTE[teinte]}`}><Icone className="w-4 h-4" /></span>{titre}
      </div>
      {children}
    </div>
  );
}
function FenetreOperation({ u, categorie, cfg, ops, onClose, onToast, initial }) {
  const auj = aujourdhui();
  const defaut = categorie === "client" ? { dateReception: auj } : categorie === "fournisseur" ? { dateEmission: auj, mode: "cheque" } : { datePaiement: auj, mode: "virement" };
  const [v, setV] = useState({ ...defaut, ...(initial || {}), categorie, montant: initial?.montant ?? "" });
  const [pieces, setPieces] = useState([]);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const maj = (champs) => setV({ ...v, ...champs });
  const op = nettoyerOperation(v);
  const err = controlerOperation(op, cfg, { depuisCaisse: !!initial?.origine }) || (!initial && controlerSaisieAvancee(op, u, pieces))
    || (initial && motif.trim().length < 4 ? "Indiquer le motif de la modification." : null);
  const doublons = doublonsCheque({ ...op, id: initial?.id }, ops);
  const clients = useMemo(() => [...new Set([...cfg.clients, ...ops.filter((o) => o.categorie === "client").map((o) => o.client)])].filter(Boolean).sort(), [cfg, ops]);
  const fournisseurs = useMemo(() => [...new Set([...cfg.fournisseurs, ...ops.filter((o) => o.categorie === "fournisseur").map((o) => o.fournisseur)])].filter(Boolean).sort(), [cfg, ops]);
  const valider = async () => {
    setEnvoi(true);
    const r = initial ? await lancer(onToast, "modifierOperationFin", { ...v, id: initial.id, motif }, "Modification enregistrée")
      : await lancer(onToast, "creerOperationFin", { ...v, pieces });
    if (r) {
      if (!initial) onToast(r.doublons ? "⚠️ Enregistré — attention : même numéro de chèque déjà saisi pour cette banque." : "✅ Enregistré");
      onClose();
    } else setEnvoi(false);
  };
  const entree = (champ, label, { requis, ...props } = {}) => <Champ label={label} requis={requis}><input value={v[champ] ?? ""} onChange={(e) => maj({ [champ]: e.target.value })} className={classeChamp} {...props} /></Champ>;
  const IconeCat = ICONES[categorie] || Receipt;
  const montantSaisi = Number(String(v.montant ?? "").replace(/[\s\u00a0]/g, "").replace(",", ".")) || 0;
  const banqueChoisie = banqueDe(cfg, v.banque);
  return (
    <Fenetre titre={`${initial ? "Modifier" : "Nouveau"} — ${CATEGORIES[categorie].titre.toLowerCase()}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="rounded-2xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white px-4 py-3 flex items-center gap-3 shadow-md">
          <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><IconeCat className="w-5 h-5" /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-white/75">{initial ? "Modification" : "Nouvel enregistrement"} · {CATEGORIES[categorie].nom}</div>
            <div className="font-black leading-tight truncate">{tiersOp(op) || (categorie === "client" ? "Client à choisir" : categorie === "fournisseur" ? "Fournisseur à choisir" : "Nature à choisir")}</div>
            {(v.numero || banqueChoisie) && <div className="text-[11px] text-white/80 truncate">{[v.numero && `N° ${v.numero}`, banqueChoisie?.nom].filter(Boolean).join(" · ")}</div>}
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10.5px] font-bold text-white/75">Montant</div>
            <ValeurAjustee className="text-xl font-black leading-tight">{formatF(montantSaisi)}</ValeurAjustee>
          </div>
        </div>
        {categorie === "client" && (<>
          <BlocSaisie Icone={Users} teinte="sarcelle" titre="Client">
            <Champ label="Client" requis><ChoixTiers valeur={v.client || ""} options={clients} onChange={(x) => maj({ client: x })} placeholder="Rechercher ou saisir un client" /></Champ>
            {entree("facture", "Facture concernée")}
          </BlocSaisie>
          <BlocSaisie Icone={FileText} teinte="indigo" titre="Le chèque">
            {entree("dateReception", "Date de réception", { type: "date", requis: true })}
            <div className="grid grid-cols-2 gap-2">{entree("numero", "N° du chèque", { requis: true })}{entree("banqueEmettrice", "Banque émettrice")}</div>
          </BlocSaisie>
          {!initial && (
            <BlocSaisie Icone={ArrowDownToLine} teinte="ambre" titre="Dépôt en banque (si déjà fait)">
              <div className="grid grid-cols-2 gap-2">{entree("dateDepot", "Date de dépôt", { type: "date" })}
                {v.dateDepot ? <Champ label="Banque de dépôt" requis><SelectBanque value={v.banque} onChange={(x) => maj({ banque: x })} cfg={cfg} /></Champ> : <div />}</div>
              {!v.dateDepot && <p className="text-[11px] text-slate-500">Laissez vide si le chèque n'est pas encore déposé : il restera « Reçu ».</p>}
            </BlocSaisie>
          )}
        </>)}
        {categorie === "fournisseur" && (<>
          <BlocSaisie Icone={Truck} teinte="orange" titre="Fournisseur">
            <Champ label="Fournisseur" requis><ChoixTiers valeur={v.fournisseur || ""} options={fournisseurs} onChange={(x) => maj({ fournisseur: x })} placeholder="Rechercher ou saisir un fournisseur" /></Champ>
            {entree("objet", "Objet / facture réglée")}
          </BlocSaisie>
          <BlocSaisie Icone={FileText} teinte="indigo" titre={v.mode === "virement" ? "Le virement" : "Le chèque"}>
            {entree("dateEmission", "Date d'émission", { type: "date", requis: true })}
            <div className="grid grid-cols-2 gap-2">{entree("numero", v.mode === "virement" ? "Référence du virement" : "N° du chèque", { requis: v.mode !== "virement" && !initial?.origine })}
              <Champ label="Banque (tirée)" requis><SelectBanque value={v.banque} onChange={(x) => maj({ banque: x })} cfg={cfg} /></Champ></div>
          </BlocSaisie>
        </>)}
        {(categorie === "cnps" || categorie === "impot") && (<>
          <BlocSaisie Icone={categorie === "cnps" ? Landmark : Receipt} teinte={categorie === "cnps" ? "indigo" : "violet"} titre={categorie === "cnps" ? "Paiement CNPS" : "Impôt ou taxe"}>
            <Champ label={categorie === "cnps" ? "Nature" : "Type d'impôt / taxe"} requis>
              <Select value={v.nature || ""} onChange={(e) => maj({ nature: e.target.value })} className={classeChamp}>
                <option value="">Choisir…</option>{(categorie === "cnps" ? NATURES_CNPS : cfg.typesImpot).map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Champ>
            <div className="grid grid-cols-2 gap-2">{entree("datePaiement", "Date de paiement", { type: "date", requis: true })}{entree("periode", "Période concernée", { requis: true, placeholder: "septembre 2026" })}</div>
          </BlocSaisie>
          <BlocSaisie Icone={Wallet} teinte="violet" titre="Mode de paiement">
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Mode de paiement" requis>
                <Select value={v.mode || ""} onChange={(e) => maj({ mode: e.target.value })} className={classeChamp} disabled={initial?.mode === "especes"}>
                  <option value="">Choisir…</option>{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Champ>
              {modeBancaire(v.mode) ? <Champ label="Banque" requis><SelectBanque value={v.banque} onChange={(x) => maj({ banque: x })} cfg={cfg} /></Champ> : <div />}
            </div>
            {v.mode === "especes" && <p className="flex gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2 text-xs text-amber-900"><Banknote className="w-4 h-4 shrink-0" />Payé en espèces : le montant sera retiré du solde de la caisse en espèces.</p>}
            {entree("reference", "Référence (chèque, virement, quittance)")}
          </BlocSaisie>
        </>)}
        <BlocSaisie Icone={Banknote} teinte="vert" titre="Montant">
          <Champ label="Montant (FCFA)" requis>
            <div className="relative">
              <input value={v.montant ?? ""} onChange={(e) => maj({ montant: e.target.value })} inputMode="numeric" disabled={initial?.mode === "especes"} placeholder="0"
                className={`${classeChamp} pr-10 text-lg font-black tabular-nums`} />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-black text-slate-400">F</span>
            </div>
          </Champ>
          {montantSaisi > 0 && <p className="text-[11px] text-slate-500">Soit <b className="text-slate-800">{formatF(montantSaisi)}</b></p>}
        </BlocSaisie>
        {!initial && <BlocSaisie Icone={Paperclip} teinte="ciel" titre="Pièces jointes"><ChampsPieces pieces={pieces} setPieces={setPieces} onToast={onToast} /></BlocSaisie>}
        {initial && <BlocSaisie Icone={Pencil} teinte="ardoise" titre="Motif de la modification"><Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ></BlocSaisie>}
        {doublons.length > 0 && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 border-l-4 border-l-amber-500 text-amber-900 text-xs px-3 py-2 flex gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Même numéro de chèque déjà saisi pour cette banque ({doublons.map((d) => `${jourFr(dateOp(d))}, ${formatF(d.montant)}`).join(" ; ")}). Vérifiez avant d'enregistrer (non bloquant).</span></div>
        )}
        {err && <p className="flex gap-1.5 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-bold text-red-700"><AlertTriangle className="w-4 h-4 shrink-0" />{err}</p>}
        <button disabled={!!err || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm shadow-md disabled:shadow-none flex items-center justify-center gap-2">
          {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer"}
        </button>
      </div>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Fiche d'une opération
const LIBELLES_ACTION = { deposer: "Déposé en banque", encaisser: "Encaissé", rejeter: "Rejeté / impayé", debiter: "Débité", annuler: "Annuler" };
// Habillage de la fiche ouverte (v294, demande de David du 10/11/2026) : icônes de couleur, parcours de l'opération, encadrés
const D = (Icone, teinte) => ({ Icone, classe: TEINTE[teinte] });
const DECO_LIGNES = {
  "Réception": D(CalendarCheck, "bleu"), "Client": D(Users, "sarcelle"), "N° du chèque": D(Hash, "indigo"), "Banque émettrice": D(Building2, "violet"),
  "Facture": D(FileText, "ardoise"), "Dépôt": D(ArrowDownToLine, "ambre"), "Encaissement": D(CheckCircle2, "vert"),
  "Émission": D(CalendarClock, "ambre"), "Fournisseur": D(Truck, "sarcelle"), "Référence du virement": D(Hash, "indigo"), "Mode": D(Wallet, "violet"),
  "Banque": D(Landmark, "bleu"), "Objet": D(Tag, "ardoise"), "Débit": D(CheckCircle2, "vert"),
  "Paiement": D(CalendarCheck, "vert"), "Période": D(CalendarClock, "ciel"), "Nature": D(Layers, "indigo"), "Référence": D(Hash, "indigo"),
};
const ICONES_ACTION = { deposer: ArrowDownToLine, encaisser: CheckCircle2, rejeter: XCircle, debiter: Check, annuler: Ban };
/** Étapes de l'opération selon sa catégorie : [{ titre, date, fait, refuse }] */
function parcoursOperation(op) {
  const st = op.statut;
  if (op.categorie === "client") {
    const rejete = st === "rejete";
    return [
      { titre: "Reçu", date: op.dateReception, fait: true },
      { titre: "Déposé en banque", date: op.dateDepot, fait: !!op.dateDepot || ["depose", "encaisse"].includes(st) },
      rejete ? { titre: "Rejeté / impayé", date: op.rejet?.date, refuse: true } : { titre: "Encaissé", date: op.dateEncaissement, fait: st === "encaisse" },
    ];
  }
  if (op.categorie === "fournisseur") {
    return [
      { titre: op.mode === "virement" ? "Virement émis" : "Chèque émis", date: op.dateEmission, fait: true },
      { titre: "Débité", date: op.dateDebit, fait: st === "debite" },
    ];
  }
  return [{ titre: "Payé", date: op.datePaiement, fait: st === "paye" || !!op.datePaiement }];
}
function ParcoursOperation({ op }) {
  const etapes = parcoursOperation(op);
  const annule = op.statut === "annule";
  const enCours = etapes.findIndex((e) => !e.fait && !e.refuse);
  return (
    <ol className="flex items-start">
      {etapes.map((e, i) => {
        const couleur = e.refuse ? "bg-red-600 border-red-600 text-white" : e.fait ? "bg-emerald-600 border-emerald-600 text-white" : i === enCours && !annule ? "bg-amber-50 border-amber-400 text-amber-700" : "bg-white border-slate-300 text-slate-400";
        return (
          <li key={i} className="flex-1 min-w-0 relative flex flex-col items-center text-center">
            {i > 0 && <span aria-hidden className={`absolute top-3.5 right-1/2 w-full h-0.5 -z-0 ${e.fait || e.refuse ? "bg-emerald-300" : "bg-slate-200"}`} />}
            <span className={`relative z-10 w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-black ${couleur}`}>
              {e.refuse ? <XCircle className="w-4 h-4" /> : e.fait ? <Check className="w-4 h-4" /> : i + 1}
            </span>
            <span className={`mt-1 text-[11px] font-bold leading-tight ${e.refuse ? "text-red-700" : e.fait ? "text-slate-900" : "text-slate-500"}`}>{e.titre}</span>
            <span className="text-[10.5px] text-slate-500">{e.date ? jourFr(e.date) : e.fait || e.refuse ? "" : i === enCours && !annule ? "en attente" : ""}</span>
          </li>
        );
      })}
    </ol>
  );
}
export function FicheOperation({ op, u, cfg, ops, onToast, onClose }) {
  const [action, setAction] = useState(null);
  const [modif, setModif] = useState(false);
  const [piece, setPiece] = useState(false);
  const actions = Object.entries(TRANSITIONS[op.categorie] || {}).filter(([, t]) => t.de.includes(op.statut) && (!t.gestion || peutGererFin(u)));
  const ouvrir = async (p) => { const f = window.open("", "_blank"); try { const url = await lienPieceFin(p.path); if (f) f.location.href = url; else window.location.href = url; } catch (e) { f?.close(); onToast("❌ " + messageErreur(e), "err"); } };
  const banque = banqueDe(cfg, op.banque);
  const lignes = [
    ["Montant", formatF(op.montant)],
    ...(op.categorie === "client" ? [["Réception", jourFr(op.dateReception)], ["Client", op.client], ["N° du chèque", op.numero], ["Banque émettrice", op.banqueEmettrice], ["Facture", op.facture], ["Dépôt", op.dateDepot ? `${jourFr(op.dateDepot)} · ${banque?.nom || ""}` : "—"], ["Encaissement", jourFr(op.dateEncaissement)]] : []),
    ...(op.categorie === "fournisseur" ? [["Émission", jourFr(op.dateEmission)], ["Fournisseur", op.fournisseur], [op.mode === "virement" ? "Référence du virement" : "N° du chèque", op.numero || "—"], ["Mode", MODES[op.mode] || "Chèque"], ["Banque", banque?.nom || "—"], ["Objet", op.objet], ["Débit", jourFr(op.dateDebit)]] : []),
    ...(op.categorie === "cnps" || op.categorie === "impot" ? [["Paiement", jourFr(op.datePaiement)], ["Période", op.periode], ["Nature", op.nature], ["Mode", MODES[op.mode]], ["Banque", banque?.nom || (op.mode === "especes" ? "Caisse (espèces)" : "—")], ["Référence", op.reference]] : []),
  ].filter(([, x]) => x);
  return (
    <Fenetre titre={`${CATEGORIES[op.categorie].nom} — ${tiersOp(op)}`} Icone={Landmark} onClose={onClose}>
      {/* Habillage du 09/11/2026 : en-tête de fiche, informations en tuiles, historique en ligne de temps (mêmes données) */}
      <div className="space-y-3">
        <EnTeteFiche Icone={ICONES[op.categorie] || Receipt} surTitre={`${CATEGORIES[op.categorie].nom}${op.mode ? ` · ${MODES[op.mode] || op.mode}` : ""}`}
          numero={op.numero || op.reference || (op.categorie === "fournisseur" || op.categorie === "client" ? "N° à compléter" : "")} montant={formatF(op.montant)} couleur={statutDe(op).couleur}
          etiquette={<Pastille op={op} />} titre={tiersOp(op)}
          meta={[op.origine && `Repris de la Caisse · ${op.origine.num}`, banqueDe(cfg, op.banque)?.nom]}>
          {op.doublons?.length > 0 && <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs px-3 py-2 flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />Même numéro de chèque saisi {op.doublons.length} autre(s) fois pour cette banque.</div>}
          {op.aCompleter?.length > 0 && <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs px-3 py-2 flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" /><span>À compléter : <b>{op.aCompleter.join(", ")}</b>.</span></div>}
          {op.rejet && <div className="flex gap-2 rounded-xl bg-red-50 border border-red-200 border-l-4 border-l-red-500 text-red-900 text-sm px-3 py-2"><XCircle className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0"><b>Rejet{op.rejet.date ? ` du ${jourFr(op.rejet.date)}` : ""} :</b> {op.rejet.motif}</span></div>}
          {op.annulation && <div className="flex gap-2 rounded-xl bg-slate-100 border border-slate-200 border-l-4 border-l-slate-500 text-slate-800 text-sm px-3 py-2"><Ban className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0"><b>Annulée</b>{op.annulation.par?.nom ? ` par ${op.annulation.par.nom}` : ""} : {op.annulation.motif}</span></div>}
          <div className={`rounded-xl bg-slate-50 border border-slate-100 px-2 pt-3 pb-2 ${op.statut === "annule" ? "opacity-60" : ""}`}><ParcoursOperation op={op} /></div>
        </EnTeteFiche>
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <TitreSection Icone={FileText} classe={TEINTE.bleu}>Informations</TitreSection>
          <GrilleInfos items={lignes.filter(([l]) => l !== "Montant").map(([l, v]) => [l, v, DECO_LIGNES[l]])} />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <TitreSection compteur={(op.pieces || []).length + (op.origine?.photo ? 1 : 0)} Icone={Paperclip} classe={TEINTE.ciel}>Pièces</TitreSection>
          <div className="flex flex-wrap gap-2">
            {(op.pieces || []).map((p) => <button key={p.path} onClick={() => ouvrir(p)} className="px-3 py-2 rounded-xl bg-ls-blue-50 hover:bg-ls-blue-100 text-sm text-ls-blue-800 font-bold flex items-center gap-1.5"><Paperclip className="w-4 h-4" /> {p.nom}</button>)}
            {op.origine?.photo && <a href={op.origine.photo} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl bg-ls-blue-50 hover:bg-ls-blue-100 text-sm text-ls-blue-800 font-bold flex items-center gap-1.5"><Eye className="w-4 h-4" /> Preuve de paiement (Caisse)</a>}
            {!op.pieces?.length && !op.origine?.photo && <p className="w-full rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune pièce.</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {actions.map(([k]) => { const Ic = ICONES_ACTION[k] || Check; return <button key={k} onClick={() => setAction(k)} className={`py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-1.5 ${k === "annuler" ? "bg-white border border-slate-300 text-slate-700" : k === "rejeter" ? "bg-white border-2 border-red-200 text-red-700" : "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-sm"}`}><Ic className="w-4 h-4" />{LIBELLES_ACTION[k]}</button>; })}
          <button onClick={() => setPiece(true)} className="py-2.5 rounded-xl text-sm font-bold bg-slate-100 text-slate-700 flex items-center justify-center gap-1.5"><Paperclip className="w-4 h-4" /> Joindre une pièce</button>
          {peutGererFin(u) && op.statut !== "annule" && <button onClick={() => setModif(true)} className="py-2.5 rounded-xl text-sm font-bold bg-slate-100 text-slate-700 flex items-center justify-center gap-1.5"><Pencil className="w-4 h-4" /> Modifier</button>}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <TitreSection Icone={History} classe={TEINTE.ardoise}>Historique</TitreSection>
          <HistoriqueFiche lignes={(op.histo || []).slice().reverse().map((h) => ({ quand: formatDateHeure(h.at), titre: h.action, par: h.par?.nom, note: h.note }))} />
        </div>
      </div>
      {action && <FenetreAction op={op} action={action} cfg={cfg} onToast={onToast} onClose={() => setAction(null)} />}
      {modif && <FenetreOperation u={u} categorie={op.categorie} cfg={cfg} ops={ops} initial={op} onToast={onToast} onClose={() => setModif(false)} />}
      {piece && <FenetrePiece op={op} onToast={onToast} onClose={() => setPiece(false)} />}
    </Fenetre>
  );
}

function FenetreAction({ op, action, cfg, onToast, onClose }) {
  const t = TRANSITIONS[op.categorie][action];
  const [date, setDate] = useState(aujourdhui());
  const [banque, setBanque] = useState(op.banque || cfg.banques.find((b) => b.actif)?.id || "");
  const [motif, setMotif] = useState("");
  const [pieces, setPieces] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const avecDate = ["deposer", "encaisser", "debiter", "rejeter"].includes(action);
  const avecBanque = action === "deposer" || (action === "debiter" && !op.banque);
  const ok = (!avecDate || date) && (!avecBanque || banque) && (!t.motif || motif.trim().length >= 4) && (!t.piece || pieces.length > 0);
  return (
    <Fenetre titre={LIBELLES_ACTION[action]} onClose={onClose}>
      {avecDate && <Champ label={action === "deposer" ? "Date de dépôt" : action === "encaisser" ? "Date d'encaissement" : action === "debiter" ? "Date de débit" : "Date du rejet"} requis>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={classeChamp} /></Champ>}
      {avecBanque && <Champ label="Banque" requis><SelectBanque value={banque} onChange={setBanque} cfg={cfg} /></Champ>}
      {t.motif && <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      {t.piece && <p className="text-xs text-amber-800 mb-1">Photo du chèque déposé (ou du bordereau de dépôt) obligatoire.</p>}
      {action !== "annuler" && <ChampsPieces pieces={pieces} setPieces={(l) => setPieces(l.slice(-1))} onToast={onToast} />}
      <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "changerStatutFin", { id: op.id, action, date, banque, motif, piece: pieces[0] || null }, t.libelle)) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Confirmer"}</button>
    </Fenetre>
  );
}

function FenetrePiece({ op, onToast, onClose }) {
  const [pieces, setPieces] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre="Joindre une pièce" onClose={onClose}>
      <ChampsPieces pieces={pieces} setPieces={(l) => setPieces(l.slice(-1))} onToast={onToast} />
      <button disabled={!pieces.length || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "joindrePieceFin", { id: op.id, piece: pieces[0] }, "Pièce jointe")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Tableau de bord (solde par banque)
export function TableauBord({ u, cfg, ops, releves = [], onToast, ouvrirFiche, onParametres }) {
  const actives = cfg.banques.filter((b) => b.actif);
  const [banqueId, setBanqueId] = useState(actives[0]?.id || "");
  const [du, setDu] = useState(debutMois());
  const [au, setAu] = useState(aujourdhui());
  const [detail, setDetail] = useState(null);
  const banque = banqueDe(cfg, banqueId) || actives[0];
  const t = banque ? tableauBanque(banque, ops, { du, au, aujourdhui: aujourdhui() }) : null;
  const Tuile = ({ titre, montant, sous, liste, couleur = "bg-slate-50 border border-slate-200 text-slate-900", signe = "", Icone, fondIcone = "bg-white/70" }) => (
    <button disabled={!liste} onClick={() => liste && setDetail({ titre, liste })} className={`rounded-2xl p-3 text-left min-w-0 flex flex-col gap-1.5 ${liste ? "hover:shadow-md transition-shadow" : ""} ${couleur}`}>
      <div className="flex items-start gap-2">
        {Icone && <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${fondIcone}`}><Icone className="w-4 h-4" /></span>}
        <div className="text-[11px] font-bold opacity-80 leading-tight min-w-0 flex-1">{titre}</div>
        {liste && <ChevronRight className="w-4 h-4 opacity-50 shrink-0" />}
      </div>
      <ValeurAjustee className="text-lg font-black">{signe}{formatF(montant)}</ValeurAjustee>
      {sous && <div className="text-[10px] opacity-80 leading-tight">{sous}</div>}
    </button>
  );
  const soldes = actives.map((b) => ({ b, t: tableauBanque(b, ops, { du, au, aujourdhui: aujourdhui() }) }));
  const exporter = async () => {
    const { tableau, enregistrer } = await nouveauDocument(`Solde bancaire — ${banque.nom}`, `Période du ${jourFr(du)} au ${jourFr(au)}`, u.nom, false, "FINANCIER");
    tableau({ head: [["Rubrique", "Montant"]], body: [
      [`Solde de départ (${jourFr(t.dateDepart)})`, formatF(t.depart)], [`Solde au ${jourFr(du)} (début de période)`, formatF(t.debutPeriode)],
      ["+ Chèques clients encaissés", formatF(t.encaisses.total)], ["− Chèques fournisseurs débités", formatF(t.debites.total)],
      ["− CNPS payée par la banque", formatF(t.cnps.total)], ["− Impôts payés par la banque", formatF(t.impots.total)],
      [`Solde au ${jourFr(au)} (fin de période)`, formatF(t.finPeriode)], ["Solde actuel", formatF(t.actuel)],
      ["Chèques clients déposés non encaissés", formatF(t.deposes.total)], ["Chèques fournisseurs émis non débités", formatF(t.emis.total)], ["Solde prévisionnel", formatF(t.previsionnel)],
    ] });
    enregistrer(`solde-${banque.id}-${du}_${au}.pdf`);
  };
  return (
    <div className="space-y-3">
      <EnTetePage Icone={LayoutDashboard} decor={<IllustrationFinancier />} titre="Banque" sousTitre="Solde de chaque banque, mouvements de la période et relevés" />
      {onParametres && <button onClick={onParametres} className="w-full py-2.5 rounded-2xl bg-white border border-slate-200 shadow-sm text-slate-700 font-bold text-sm flex items-center justify-center gap-2 hover:border-ls-blue-300"><span className={`w-7 h-7 rounded-lg flex items-center justify-center ${TEINTE.ardoise}`}><Settings className="w-4 h-4" /></span> Paramètres : banques, soldes de départ, listes</button>}
      {!banque ? (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Aucune banque enregistrée. {onParametres ? "Ajoutez la banque et son solde de départ dans les Paramètres." : "La RAF ou la Direction doit l'enregistrer dans les Paramètres."}</div>
      ) : (<>
        {!t.definie && <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Solde de départ de {banque.nom} non défini : les montants ci-dessous partent de 0.</div>}
        <Bandeau>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white/75 truncate">Solde actuel — {banque.nom}</div>
              <ValeurAjustee className={`text-3xl font-black leading-tight ${t.actuel < 0 ? "text-red-200" : ""}`}>{formatF(t.actuel)}</ValeurAjustee>
              <div className="text-xs text-white/80">Départ {formatF(t.depart)} le {jourFr(t.dateDepart)}</div>
            </div>
            <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><Landmark className="w-5 h-5" /></span>
          </div>
          {(() => {
            const entrees = t.encaisses.total; const sorties = t.debites.total + t.cnps.total + t.impots.total; const max = Math.max(entrees, sorties, 1);
            return (
              <div className="rounded-2xl bg-white/10 border border-white/15 p-3 space-y-2">
                <div className="text-[10.5px] font-bold text-white/80">Mouvements de la période</div>
                {[["Entrées", entrees, "bg-emerald-400", ArrowDownRight], ["Sorties", sorties, "bg-red-400", ArrowUpRight]].map(([l, v, c, I]) => (
                  <div key={l} className="flex items-center gap-2 text-xs">
                    <I className="w-4 h-4 shrink-0" /><span className="w-14 font-bold">{l}</span>
                    <div className="flex-1 h-2.5 rounded-full bg-white/15 overflow-hidden"><div className={`h-full rounded-full ${c}`} style={{ width: `${(v / max) * 100}%` }} /></div>
                    <b className="whitespace-nowrap">{formatF(v)}</b>
                  </div>
                ))}
              </div>
            );
          })()}
          <div className="grid grid-cols-2 gap-2">
            <ChiffreBandeau libelle="Solde prévisionnel" valeur={formatF(t.previsionnel)} sous="Avec les chèques en attente" />
            <ChiffreBandeau libelle="Variation de la période" valeur={`${t.finPeriode - t.debutPeriode >= 0 ? "+ " : "− "}${formatF(Math.abs(t.finPeriode - t.debutPeriode))}`} sous={`Du ${jourFr(du)} au ${jourFr(au)}`} />
          </div>
        </Bandeau>
        {soldes.length > 1 && (
          <Carte titre="Toutes les banques" Icone={Landmark} classe={TEINTE.sarcelle}>
            <div className="grid grid-cols-2 gap-2">
              {soldes.map(({ b, t: tb }) => (
                <button key={b.id} onClick={() => setBanqueId(b.id)}
                  className={`rounded-2xl border-2 p-3 text-left min-w-0 transition ${b.id === banque.id ? "border-ls-orange-500 bg-ls-orange-50" : "border-slate-200 bg-white hover:border-ls-blue-200"}`}>
                  <div className="flex items-center gap-2"><Landmark className="w-4 h-4 text-teal-600 shrink-0" /><span className="text-xs font-black text-slate-700 mot-entier min-w-0">{b.nom}</span></div>
                  <ValeurAjustee className={`text-base font-black ${tb.actuel < 0 ? "text-red-700" : "text-slate-900"}`}>{formatF(tb.actuel)}</ValeurAjustee>
                  <div className="text-[10.5px] text-slate-500">Prévisionnel {formatF(tb.previsionnel)}</div>
                </button>
              ))}
            </div>
            <div className="rounded-2xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2 flex items-center justify-between gap-2 text-sm">
              <span className="font-bold text-ls-blue-800">Total des banques</span><b className="text-ls-blue-900 whitespace-nowrap">{formatF(soldes.reduce((s, x) => s + x.t.actuel, 0))}</b>
            </div>
          </Carte>
        )}
        <Bloc Icone={Filter} titre="Période" teinte="indigo">
          <Periode du={du} au={au} setDu={setDu} setAu={setAu} />
        </Bloc>
        <Carte titre={`Période du ${jourFr(du)} au ${jourFr(au)}`} Icone={Scale} classe={TEINTE.bleu}>
          <div className="grid grid-cols-2 gap-2">
            <Tuile titre="Solde début de période" montant={t.debutPeriode} Icone={CalendarDays} fondIcone={TEINTE.violet} />
            <Tuile titre="Solde fin de période" montant={t.finPeriode} Icone={CalendarCheck} fondIcone={TEINTE.bleu} />
            <Tuile titre="Chèques clients encaissés" montant={t.encaisses.total} signe="+ " liste={t.encaisses.operations} sous={`${t.encaisses.operations.length} chèque(s)`} couleur="bg-emerald-50 border border-emerald-200 text-emerald-900" Icone={ArrowDownToLine} fondIcone="bg-emerald-100 text-emerald-700" />
            <Tuile titre="Chèques fournisseurs débités" montant={t.debites.total} signe="− " liste={t.debites.operations} sous={`${t.debites.operations.length} opération(s)`} couleur="bg-red-50 border border-red-200 text-red-900" Icone={Truck} fondIcone="bg-red-100 text-red-700" />
            <Tuile titre="CNPS (banque)" montant={t.cnps.total} signe="− " liste={t.cnps.operations} sous={`${t.cnps.operations.length} paiement(s)`} couleur="bg-red-50 border border-red-200 text-red-900" Icone={Users} fondIcone="bg-red-100 text-red-700" />
            <Tuile titre="Impôts (banque)" montant={t.impots.total} signe="− " liste={t.impots.operations} sous={`${t.impots.operations.length} paiement(s)`} couleur="bg-red-50 border border-red-200 text-red-900" Icone={Receipt} fondIcone="bg-red-100 text-red-700" />
          </div>
        </Carte>
        <Carte titre="En attente (hors solde)" Icone={Hourglass} classe={TEINTE.ambre}>
          <div className="grid grid-cols-2 gap-2">
            <Tuile titre="Déposés non encaissés" montant={t.deposes.total} signe="+ " liste={t.deposes.operations} sous={`${t.deposes.operations.length} chèque(s)`} couleur="bg-amber-50 border border-amber-200 text-amber-900" Icone={CalendarClock} fondIcone="bg-amber-100 text-amber-700" />
            <Tuile titre="Émis non débités" montant={t.emis.total} signe="− " liste={t.emis.operations} sous={`${t.emis.operations.length} chèque(s)`} couleur="bg-amber-50 border border-amber-200 text-amber-900" Icone={FileText} fondIcone="bg-amber-100 text-amber-700" />
          </div>
        </Carte>
        <div className="flex justify-end"><BoutonPdf onExporter={exporter} onToast={onToast} /></div>
        <RelevesMensuels banque={banque} cfg={cfg} ops={ops} releves={releves} onToast={onToast} />
      </>)}
      {detail && (
        <Fenetre titre={detail.titre} onClose={() => setDetail(null)}>
          {detail.liste.map((o) => (
            <button key={o.id} onClick={() => { setDetail(null); ouvrirFiche(o.id); }} style={{ borderLeftColor: statutDe(o).couleur }} className="w-full text-left p-2.5 my-1 rounded-xl border border-slate-200 border-l-4 hover:bg-slate-50 flex items-center gap-2 text-sm">
              <div className="flex-1 min-w-0"><b className="mot-entier block">{tiersOp(o)}{o.numero ? ` · n° ${o.numero}` : ""}</b><span className="text-xs text-slate-500 inline-flex items-center gap-1"><CalendarDays className="w-3 h-3" />{jourFr(dateOp(o))}</span></div>
              <b>{formatF(o.montant)}</b><Pastille op={o} />
            </button>
          ))}
          {!detail.liste.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune opération.</p>}
        </Fenetre>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Relevés bancaires mensuels (onglet Banque)
function RelevesMensuels({ banque, cfg, ops, releves, onToast }) {
  const [joindre, setJoindre] = useState(null);
  const [pieces, setPieces] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const liste = relevesAttendus(cfg, ops, releves, aujourdhui(), cfg.delaiReleve).filter((r) => r.banque === banque.id).reverse().slice(0, 12);
  const ouvrir = async (p) => { const f = window.open("", "_blank"); try { const url = await lienPieceFin(p.path); if (f) f.location.href = url; } catch (e) { f?.close(); onToast("❌ " + messageErreur(e), "err"); } };
  return (
    <Carte titre={`Relevés mensuels — ${banque.nom}`} Icone={FileCheck2} classe={TEINTE.indigo}>
      {liste.length > 0 && (
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["Joints", liste.filter((r) => r.recu).length, "bg-emerald-50 border-emerald-200 text-emerald-800"], ["À joindre", liste.filter((r) => !r.recu && !r.enRetard).length, "bg-amber-50 border-amber-200 text-amber-800"],
            ["En retard", liste.filter((r) => !r.recu && r.enRetard).length, "bg-red-50 border-red-200 text-red-800"]].map(([l, n, c]) => (
            <div key={l} className={`rounded-2xl border p-2 ${c}`}><div className="text-[10.5px] font-bold ">{l}</div><div className="text-lg font-black">{n}</div></div>
          ))}
        </div>
      )}
      {liste.map((r) => {
        const releve = releves.find((x) => x.banque === r.banque && x.mois === r.mois);
        const etat = r.recu ? ["bg-emerald-100 text-emerald-700", CheckCircle2] : r.enRetard ? ["bg-red-100 text-red-700", AlertTriangle] : ["bg-amber-100 text-amber-700", CalendarClock];
        return (
          <div key={r.mois} className="py-2 border-b border-slate-100 last:border-0 flex items-center gap-2 text-sm">
            <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${etat[0]}`}>{React.createElement(etat[1], { className: "w-4 h-4" })}</span>
            <span className="flex-1 capitalize font-bold text-slate-800">{libelleMois(r.mois)}</span>
            {r.recu ? <button onClick={() => ouvrir(releve.piece)} className="text-xs font-bold text-emerald-700 flex items-center gap-1"><Eye className="w-3.5 h-3.5" /> Relevé joint</button>
              : <span className={`text-xs font-bold ${r.enRetard ? "text-red-700" : "text-amber-700"}`}>{r.enRetard ? "Manquant (en retard)" : `À joindre avant le ${jourFr(r.echeance)}`}</span>}
            <button onClick={() => { setJoindre(r); setPieces([]); }} className="px-2 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">{r.recu ? "Remplacer" : "Joindre"}</button>
          </div>
        );
      })}
      {!liste.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun mois terminé depuis le solde de départ.</p>}
      {joindre && (
        <Fenetre titre={`Relevé de ${libelleMois(joindre.mois)} — ${banque.nom}`} onClose={() => setJoindre(null)}>
          <ChampsPieces pieces={pieces} setPieces={(l) => setPieces(l.slice(-1))} onToast={onToast} />
          <button disabled={!pieces.length || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "deposerReleveFin", { banque: banque.id, mois: joindre.mois, piece: pieces[0] }, "Relevé enregistré")) setJoindre(null); setEnvoi(false); }}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{envoi ? "Envoi…" : "Enregistrer le relevé"}</button>
        </Fenetre>
      )}
    </Carte>
  );
}

// ---------------------------------------------------------------- Paramètres (RAF, Direction)
function Parametres({ u, cfg, onToast, onRetour }) {
  const [banques, setBanques] = useState(cfg.banques);
  const [clients, setClients] = useState(cfg.clients.join("\n"));
  const [impots, setImpots] = useState(cfg.typesImpot.join("\n"));
  const [seuils, setSeuils] = useState(cfg.seuilsDepenses);
  const [delai, setDelai] = useState(String(cfg.delaiReleve));
  const [solde, setSolde] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setBanques(cfg.banques), [cfg.banques]);
  if (!peutGererFin(u)) return null;
  const enregistrer = async () => {
    setEnvoi(true);
    await lancer(onToast, "enregistrerConfigFin", { banques, clients: clients.split("\n"), fournisseurs: cfg.fournisseurs, typesImpot: impots.split("\n"), seuilsDepenses: seuils, delaiReleve: Number(delai) }, "Paramètres enregistrés");
    setEnvoi(false);
  };
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Banque</BoutonRetour>
      <EnTetePage Icone={Settings} titre="Paramètres du Financier" sousTitre="Banques, soldes de départ, clients, impôts, seuils et relevés" />
      {/* Habillage (v295, demande de David du 10/11/2026) : cartes avec icône, une carte par banque, mêmes réglages */}
      <Carte titre={`Banques (${banques.length})`} Icone={Landmark} classe={TEINTE.bleu}>
        {banques.map((b, i) => {
          const maj = (champs) => setBanques(banques.map((x, j) => (j === i ? { ...x, ...champs } : x)));
          const active = b.actif !== false;
          const enregistree = b.id && cfg.banques.some((x) => x.id === b.id);
          return (
            <div key={b.id || i} className={`rounded-2xl border border-slate-200 border-l-4 ${active ? "border-l-ls-blue-500" : "border-l-slate-300 bg-slate-50"} p-3 space-y-2`}>
              <div className="flex items-center gap-2">
                <span aria-hidden className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${active ? TEINTE.bleu : "bg-slate-200 text-slate-500"}`}><Building2 className="w-4 h-4" /></span>
                <input value={b.nom} placeholder="Nom de la banque" aria-label="Nom de la banque" onChange={(e) => maj({ nom: e.target.value })} className={`${classeChamp} flex-1 min-w-0 font-bold`} />
                <button type="button" onClick={() => maj({ actif: !active })} aria-pressed={active}
                  className={`shrink-0 px-2.5 py-1.5 rounded-full text-xs font-black ${active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>{active ? "Active" : "Inactive"}</button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Champ label="N° de compte"><input value={b.compte || ""} placeholder="N° de compte" onChange={(e) => maj({ compte: e.target.value })} className={`${classeChamp} font-mono`} /></Champ>
                <Champ label="Entreprise titulaire"><input value={b.entreprise || ""} placeholder="Entreprise titulaire" onChange={(e) => maj({ entreprise: e.target.value })} className={classeChamp} /></Champ>
              </div>
              {enregistree ? (
                <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${b.soldeDepart != null ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
                  <Banknote className={`w-4 h-4 shrink-0 ${b.soldeDepart != null ? "text-emerald-700" : "text-amber-700"}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[10.5px] font-bold text-slate-500">Solde de départ</div>
                    <div className={`text-sm font-black ${b.soldeDepart != null ? "text-slate-900" : "text-amber-800"}`}>{b.soldeDepart != null ? `${formatF(b.soldeDepart)} au ${jourFr(b.dateDepart)}` : "Non défini"}</div>
                  </div>
                  <button onClick={() => setSolde({ banque: b.id, nom: b.nom, montant: b.soldeDepart ?? "", date: b.dateDepart || aujourdhui(), motif: "", existe: b.soldeDepart != null })}
                    className="shrink-0 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-ls-blue-700 text-xs font-bold shadow-sm">{b.soldeDepart != null ? "Modifier" : "Définir"}</button>
                </div>
              ) : <p className="text-[11px] text-slate-500">Enregistrez les paramètres pour pouvoir définir le solde de départ de cette banque.</p>}
            </div>
          );
        })}
        <button onClick={() => setBanques([...banques, { id: "", nom: "", compte: "", entreprise: "LS LOGISTIC & TRANSPORT", actif: true }])}
          className="w-full flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ls-blue-200 py-2.5 text-sm font-bold text-ls-blue-700 hover:bg-ls-blue-50"><Plus className="w-4 h-4" /> Ajouter une banque</button>
      </Carte>
      <Carte titre={`Clients (${clients.split("\n").filter((x) => x.trim()).length})`} Icone={Users} classe={TEINTE.sarcelle}>
        <p className="text-xs text-slate-500">Un client saisi dans un chèque est ajouté automatiquement. Touchez la croix pour retirer un client.</p>
        <EditeurListe valeur={clients} onChange={setClients} Icone={Building2} teinte="sarcelle" placeholder="Nom d'un nouveau client" vide="Aucun client pour l'instant." />
      </Carte>
      <Carte titre="Relevés bancaires mensuels" Icone={CalendarClock} classe={TEINTE.ambre}>
        <p className="text-xs text-slate-500">Le relevé de chaque mois doit être joint avant ce jour du mois suivant ; sinon la Direction et la comptabilité sont prévenues (rappel chaque semaine).</p>
        <div className="flex items-end gap-3">
          <Champ label="Jour limite du mois suivant (1 à 28)" className="flex-1"><input value={delai} inputMode="numeric" onChange={(e) => setDelai(e.target.value.replace(/\D/g, "").slice(0, 2))} className={`${classeChamp} text-lg font-black`} /></Champ>
          {Number(delai) >= 1 && Number(delai) <= 28 && <span className="mb-2 shrink-0 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs font-bold text-amber-900">Avant le {delai} du mois suivant</span>}
        </div>
      </Carte>
      <Carte titre="Seuils d'alerte des dépenses (par service)" Icone={Bell} classe={TEINTE.rose}>
        <p className="text-xs text-slate-500">Un service passe en rouge et la comptabilité et la Direction sont prévenues quand ses dépenses atteignent le seuil.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {Object.entries(PERIODES_DEPENSES).map(([k, x]) => (
            <div key={k} className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
              <Champ label={x.nom}>
                <div className="relative"><input value={seuils[k]} inputMode="numeric" onChange={(e) => setSeuils({ ...seuils, [k]: e.target.value.replace(/\D/g, "") })} className={`${classeChamp} pr-8 font-bold tabular-nums`} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">F</span></div>
              </Champ>
              <div className="mt-1 text-[11px] font-bold text-rose-700">{formatF(Number(seuils[k]) || 0)}</div>
            </div>
          ))}
        </div>
      </Carte>
      <Carte titre={`Types d'impôts et de taxes (${impots.split("\n").filter((x) => x.trim()).length})`} Icone={Receipt} classe={TEINTE.violet}>
        <p className="text-xs text-slate-500">Ces types sont proposés dans la saisie d'un paiement d'impôt. Touchez la croix pour en retirer un.</p>
        <EditeurListe valeur={impots} onChange={setImpots} Icone={Receipt} teinte="violet" placeholder="Nouveau type (ex. Taxe d'apprentissage)" vide="Aucun type d'impôt : ajoutez-en au moins un." />
      </Carte>
      <button disabled={envoi || banques.some((b) => !b.nom.trim())} onClick={enregistrer}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm shadow-md disabled:shadow-none flex items-center justify-center gap-2">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer les paramètres"}
      </button>
      {banques.some((b) => !b.nom.trim()) && <p className="text-xs font-bold text-red-700 text-center">Chaque banque doit avoir un nom.</p>}
      {solde && (
        <Fenetre titre={`Solde de départ — ${solde.nom}`} onClose={() => setSolde(null)}>
          <div className="space-y-3">
            <div className="flex gap-2 rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2 text-xs text-ls-blue-900"><Landmark className="w-4 h-4 shrink-0" />
              <span>Montant réellement disponible sur le compte à cette date (relevé bancaire). Les opérations antérieures n'entrent plus dans le calcul.</span></div>
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Montant (FCFA)" requis><input value={solde.montant} inputMode="numeric" onChange={(e) => setSolde({ ...solde, montant: e.target.value })} className={`${classeChamp} font-black tabular-nums`} /></Champ>
              <Champ label="À la date du" requis><input type="date" value={solde.date} onChange={(e) => setSolde({ ...solde, date: e.target.value })} className={classeChamp} /></Champ>
            </div>
            {solde.montant !== "" && <p className="text-[11px] text-slate-500">Soit <b className="text-slate-800">{formatF(Number(String(solde.montant).replace(/\s/g, "")) || 0)}</b></p>}
            {solde.existe && <Champ label="Motif du changement" requis><input value={solde.motif} onChange={(e) => setSolde({ ...solde, motif: e.target.value })} className={classeChamp} /></Champ>}
            <button disabled={envoi || solde.montant === "" || (solde.existe && solde.motif.trim().length < 4)}
              onClick={async () => { setEnvoi(true); if (await lancer(onToast, "definirSoldeBanque", { ...solde, montant: Number(String(solde.montant).replace(/\s/g, "")) }, "Solde de départ enregistré")) setSolde(null); setEnvoi(false); }}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center justify-center gap-2"><Save className="w-4 h-4" /> Enregistrer</button>
          </div>
        </Fenetre>
      )}
    </div>
  );
}
