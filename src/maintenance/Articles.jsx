// =============================================================
// Lot P1 — référentiel des pièces (spécification « Identification des pièces et rattachement aux tickets » du
// 19/10/2026) : recherche catalogue (filtres combinés, stock par site), fiche article (identité, références,
// caractéristiques, photos, stock, achats, journal), création contrôlée (doublons proposés), états, fusion, gabarits de
// caractéristiques par famille, choix d'une fiche depuis une ligne de demande d'achat.
// Logique : functions/shared/maintenance/articles.js ; écritures : functions/maintenance-articles.js.
// =============================================================
import { correspondRecherche } from "../../functions/shared/caisse/outils.js";
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Plus, Search, X, Camera, Trash2, Loader2, Download, Check, BookOpen, Cpu, Layers, SlidersHorizontal, Link2, GitCompare, Package, Inbox, AlertTriangle, Pencil } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau, BoutonRetour, ChargementZone } from "../habillage";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import Select from "../Select";
import Tableau from "../Tableau";
import { TableauFiche, PanneauFiche, BoutonEnTete, CarteFiche } from "../vuesFiche";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { Hash, Tag, History, ShoppingCart, Wrench, ArrowLeftRight, Boxes, ShieldAlert, Factory, Banknote, Truck } from "lucide-react";
import { messageErreur } from "../session";
import { Champ, Fenetre, classeChamp, formatDateHeure } from "../caisse/ui";
import { compresserImage, envoyerPhotoCaisse } from "../caisse/caisse-service";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { SYSTEMES } from "../../functions/shared/maintenance/etats.js";
import { FAMILLES_PIECES, UNITES } from "../../functions/shared/maintenance/pieces.js";
import {
  STATUTS_ARTICLE, ACTIONS_STATUT, ORIGINES_ARTICLE, CRITICITES, TYPES_REFERENCE, nettoyerArticle, controlerArticle, manquesValidation, doublonsArticle,
  rechercherArticles, refPrincipale, stockArticle, achatsArticle, peutValiderArticle, peutCreerArticle, fusionnerGabarits, gabaritPropose,
} from "../../functions/shared/maintenance/articles.js";
import { commandeMnt } from "./maintenance-service";
import { exporterFiche } from "../FicheActivite";
import { ENGINS, getEngin, listeVivante } from "../data/parc";
import fichesEngins from "../data/fiches-engins-initial.json";
import {
  STATUTS_COMPAT, NIVEAUX_COMPAT, RELATIONS, STATUTS_EQUIV, materielDe, modeleDe, libelleCompat, compatibiliteEtendue, articlesCompatibles, niveauConfirme,
  controlerCompatibilite, nettoyerCompatibilite,
} from "../../functions/shared/maintenance/compatibilites.js";
import { poses as posesDemandes } from "../../functions/shared/maintenance/stock-pose.js";
import { norm } from "../../functions/shared/maintenance/pieces.js";
import { demanderTexte } from "../Dialogues";
/** Lot P4 : transferts de stock signés (mnt_mouvements) */
function useMouvements() {
  const [l, setL] = useState([]);
  useEffect(() => onSnapshot(collection(db, "mnt_mouvements"), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([])), []);
  return l;
}

async function lancer(onToast, type, data, message) {
  try { const r = await commandeMnt(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}
export function useArticles() {
  const [l, setL] = useState(null);
  useEffect(() => onSnapshot(collection(db, "mnt_articles"), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([])), []);
  return l;
}
export function useGabarits() {
  const [g, setG] = useState(() => fusionnerGabarits(null));
  const [brut, setBrut] = useState(null);
  useEffect(() => onSnapshot(doc(db, "mnt_config", "articles"), (s) => { setBrut(s.data() || {}); setG(fusionnerGabarits(s.data())); }, () => {}), []);
  return { gabarits: g, config: brut };
}
// ---------------------------------------------------------------- Lot P2 : matériels et compatibilité
export function useMateriels() {
  const [m, setM] = useState({});
  useEffect(() => onSnapshot(collection(db, "mnt_materiels"), (s) => setM(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))), () => setM({})), []);
  return m;
}
/** Matériel d'une immatriculation : registre du parc + fiche technique (version, n° de série) */
export const materielPour = (immat, materiels = {}) => {
  const e = getEngin(immat);
  return immat ? materielDe({ id: e?.id || immat, marque: e?.marque || "", famille: e?.famille || "" }, materiels[String(e?.id || immat).toUpperCase().replace(/\//g, "_")] || {}) : null;
};
const MATERIELS_PARC = listeVivante(() => ENGINS.filter((e) => e.famille !== "ATTELAGES"));
export const MODELES = listeVivante(() => [...new Set(ENGINS.filter((e) => e.famille !== "ATTELAGES").map((e) => modeleDe(e.marque)).filter(Boolean))].sort());
export const PastilleCompat = ({ c }) => !c ? null : (
  <span title={c.raison} className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap" style={{ background: NIVEAUX_COMPAT[c.niveau]?.couleur || "#999", color: ["a_confirmer"].includes(c.niveau) ? "#3D2E00" : "#fff" }}>
    {NIVEAUX_COMPAT[c.niveau]?.nom || c.niveau}
  </span>
);
const PastilleStatutCompat = ({ s }) => <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap" style={{ background: STATUTS_COMPAT[s]?.couleur, color: s === "a_confirmer" ? "#3D2E00" : "#fff" }}>{STATUTS_COMPAT[s]?.nom}</span>;

export const PastilleArticle = ({ a }) => (
  <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap" style={{ background: STATUTS_ARTICLE[a?.statut]?.couleur || "#999", color: a?.statut === "a_valider" ? "#3D2E00" : "#fff" }}>
    {STATUTS_ARTICLE[a?.statut]?.nom || "Sans fiche"}{a?.provisoire ? " · provisoire" : ""}
  </span>
);
const totalStock = (a, stock) => stockArticle(a, stock).reduce((s, x) => s + x.quantite, 0);

/** Panneau large (fiche) : plein écran sur téléphone */
function Panneau({ titre, sousTitre, onClose, actions, children }) {
  return createPortal(
    <div className="fixed inset-0 z-[55] bg-slate-900/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white px-4 py-3 flex items-center gap-2 shadow-md rounded-t-3xl">
          <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><BookOpen className="w-5 h-5" /></span>
          <div className="flex-1 min-w-0"><h3 className="font-black text-base leading-tight mot-entier">{titre}</h3>{sousTitre && <p className="text-[11px] text-white/80">{sousTitre}</p>}</div>
          {actions}
          <button onClick={onClose} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 shrink-0" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
const Bloc = ({ titre, children }) => (
  <section><h4 className="flex items-center gap-2 text-[11px] font-black text-ls-blue-700 mb-1.5"><span aria-hidden className="w-1 h-3.5 rounded-full bg-ls-orange-500 shrink-0" />{titre}</h4>{children}</section>
);

// ---------------------------------------------------------------- Écran « Référentiel des pièces »
export function Referentiel({ session, cfgOps, stock = [], demandes = [], onBack, onToast }) {
  const articles = useArticles();
  const { gabarits } = useGabarits();
  const [q, setQ] = useState("");
  const [famille, setFamille] = useState("");
  const [statut, setStatut] = useState("");
  const [ouverte, setOuverte] = useState(null);
  const [edition, setEdition] = useState(null);
  const [gab, setGab] = useState(false);
  const [mats, setMats] = useState(false);
  const materiels = useMateriels();
  const [catalogue, setCatalogue] = useState([]);
  useEffect(() => onSnapshot(doc(db, "mnt_referentiels", "catalogue"), (s) => setCatalogue(s.data()?.items || []), () => {}), []);
  const valideur = peutValiderArticle(session, cfgOps);
  const createur = peutCreerArticle(session, cfgOps);
  if (articles === null) return <ChargementZone />;
  const liste = rechercherArticles(articles, q, { famille, statuts: statut ? [statut] : null });
  const aValider = articles.filter((a) => a.statut === "a_valider").length;
  const fiche = ouverte && articles.find((a) => a.id === ouverte);
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <BoutonRetour onClick={onBack}>Retour</BoutonRetour>
      <EnTetePage Icone={BookOpen} titre="Référentiel des pièces" sousTitre="Une fiche par pièce : code LS, références, caractéristiques" />
      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Fiches" valeur={articles.length} onClick={() => setStatut("")} />
          <ChiffreBandeau libelle="Actives" valeur={articles.filter((a) => a.statut === "active").length} onClick={() => setStatut("active")} />
          <ChiffreBandeau libelle="À valider" valeur={aValider} accent={aValider > 0} onClick={() => setStatut("a_valider")} />
        </div>
      </Bandeau>
      <div className="flex gap-1.5 flex-wrap">
        <button onClick={() => setMats(true)} className="px-3 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 text-xs font-bold flex items-center gap-1"><Cpu className="w-4 h-4 text-ls-blue-600" /> Matériels (versions)</button>
        {valideur && <button onClick={() => setGab(true)} className="px-3 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 text-xs font-bold flex items-center gap-1"><Layers className="w-4 h-4 text-ls-blue-600" /> Gabarits</button>}
      </div>
      {createur && <button onClick={() => setEdition({})} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2"><Plus className="w-5 h-5" /> Nouvelle fiche</button>}
      <p className="text-xs text-slate-500">Une fiche par pièce, avec son code LS, ses références et ses caractéristiques. Les demandes d'achat pointent sur la fiche ; une pièce introuvable crée une fiche provisoire, validée par M. Boris Anoma avant le visa technique.</p>
      {valideur && catalogue.length > 0 && (
        <button onClick={() => lancer(onToast, "importerCatalogueArticles", {}).then((r) => r && onToast(`✅ ${r.crees} fiche(s) reprise(s) de l'ancien catalogue`))}
          className="w-full text-left rounded-2xl border-2 border-dashed border-ls-blue-300 bg-ls-blue-50 px-3 py-2.5 text-sm text-ls-blue-900">
          <b>Reprendre l'ancien catalogue ({catalogue.length} pièce(s))</b> — une fiche par pièce encore absente, sans doublon (peut être relancé).
        </button>
      )}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><SlidersHorizontal className="w-4 h-4 text-ls-orange-500" /> Recherche</div>
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code LS, référence (exacte ou partielle), désignation, marque, fournisseur…" className={`${classeChamp} pl-9`} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={famille} onChange={(e) => setFamille(e.target.value)} className={classeChamp}><option value="">Toutes les familles</option>{Object.entries(FAMILLES_PIECES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select value={statut} onChange={(e) => setStatut(e.target.value)} className={classeChamp}><option value="">Tous les états</option>{Object.entries(STATUTS_ARTICLE).map(([k, s]) => <option key={k} value={k}>{s.nom}</option>)}</Select>
      </div>
      </div>
      {aValider > 0 && statut !== "a_valider" && <button onClick={() => setStatut("a_valider")} className="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1 shadow-sm"><AlertTriangle className="w-3.5 h-3.5" />{aValider} fiche(s) à valider</button>}
      <div className="inline-flex items-center gap-1.5 rounded-full bg-ls-blue-50 px-3 py-1 text-xs font-bold text-ls-blue-800"><Package className="w-3.5 h-3.5" />{liste.length} fiche(s)</div>
      <Tableau lignes={liste.slice(0, 300)} vide={articles.length ? "Aucune fiche ne correspond." : "Aucune fiche pour l'instant."} largeurMin={640} onLigne={(a) => setOuverte(a.id)}
        colonnes={[
          { titre: "Code", rendu: (a) => <span className="font-mono text-xs font-bold text-ls-blue-700 whitespace-nowrap">{a.code}</span> },
          { titre: "Désignation", rendu: (a) => <span className="font-bold">{a.designation}</span> },
          { titre: "Référence", rendu: (a) => <span className="font-mono text-xs">{refPrincipale(a)}{(a.references || []).length > 1 ? ` +${a.references.length - 1}` : ""}</span> },
          { titre: "Famille", rendu: (a) => FAMILLES_PIECES[a.famille] || a.famille },
          { titre: "Stock", classe: "text-right", rendu: (a) => totalStock(a, stock) ? <span className="inline-block min-w-[2rem] text-center rounded-full bg-emerald-50 text-emerald-800 font-black px-2">{totalStock(a, stock)}</span> : "—" },
          { titre: "État", rendu: (a) => <PastilleArticle a={a} /> },
        ]} />
      {fiche && <FicheArticle a={fiche} articles={articles} gabarits={gabarits} materiels={materiels} session={session} cfgOps={cfgOps} stock={stock} demandes={demandes} onToast={onToast} onClose={() => setOuverte(null)} onModifier={() => setEdition(fiche)} onOuvrir={setOuverte} />}
      {edition && <EditeurArticle initial={edition} articles={articles} gabarits={gabarits} session={session} cfgOps={cfgOps} onToast={onToast} onClose={(id) => { setEdition(null); if (id) setOuverte(id); }} />}
      {gab && <EditeurGabarits gabarits={gabarits} onToast={onToast} onClose={() => setGab(false)} />}
      {mats && <EditeurMateriels materiels={materiels} valideur={valideur} onToast={onToast} onClose={() => setMats(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Fiche article (§12)
// Habillage de la fiche (v299, demande de David du 10/11/2026) : en-tête avec chiffres clés, cartes à icône, références et stock en étiquettes
const DA = (Icone, teinte) => ({ Icone, classe: TEINTE[teinte] });
const DECO_ART = {
  "Identité": DA(BookOpen, "bleu"), "Références": DA(Hash, "indigo"), "Classification": DA(Tag, "ardoise"), "Stock par site": DA(Boxes, "vert"), "Achats": DA(ShoppingCart, "violet"),
  "Poses (garantie, défaillances)": DA(Wrench, "sarcelle"), "Transferts entre sites": DA(ArrowLeftRight, "ciel"), "Journal": DA(History, "ardoise"),
};
const decoArt = (t) => DECO_ART[t] || (t.startsWith("Caractéristiques") ? DA(SlidersHorizontal, "orange") : {});
// Repris dans l'en-tête : pas répétés dans « Identité »
const EN_TETE_ART = new Set(["Code LS", "Désignation", "Désignation détaillée", "Famille", "Sous-système", "Unité", "État", "Marques / modèles"]);
const COULEURS_REF = { constructeur: "bg-indigo-100 text-indigo-800", ancienne: "bg-slate-200 text-slate-700", fournisseur: "bg-teal-100 text-teal-800", compatible: "bg-amber-100 text-amber-900" };
function ChiffreArt({ Icone, teinte, libelle, valeur, detail }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 flex items-start gap-2 min-w-0">
      <span aria-hidden className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${TEINTE[teinte]}`}><Icone className="w-4 h-4" /></span>
      <div className="min-w-0"><div className="text-[10px] font-bold text-slate-500 leading-tight">{libelle}</div>
        <div className="text-base font-black text-slate-900 leading-tight mot-entier">{valeur}</div>{detail && <div className="text-[10.5px] text-slate-500 leading-tight">{detail}</div>}</div>
    </div>
  );
}
export function FicheArticle({ a, articles = [], gabarits, materiels = {}, session, cfgOps, stock = [], demandes = [], onToast, onClose, onModifier, onOuvrir }) {
  const [action, setAction] = useState(null);
  const [compatEdit, setCompatEdit] = useState(null);
  const [equivEdit, setEquivEdit] = useState(false);
  const [retrait, setRetrait] = useState(null);
  const [test, setTest] = useState("");
  const creer = peutCreerArticle(session, cfgOps);
  const compats = (a.compatibilites || []).filter((e) => !e.archivee);
  const equivs = a.equivalences || [];
  const mTest = test ? materielPour(test, materiels) : null;
  const cTest = mTest ? compatibiliteEtendue(a, mTest, articles) : null;
  const mouvements = useMouvements().filter((m) => m.articleId === a.id || (m.ref && (a.refsNorm || []).includes(norm(m.ref))) || norm(m.part) === norm(a.designation)).sort((x, y) => y.at - x.at);
  const refsA = new Set(a.refsNorm || []);
  const posesA = posesDemandes(demandes).filter((p) => p.articleId === a.id || (p.ref && refsA.has(norm(p.ref))));
  const valideur = peutValiderArticle(session, cfgOps);
  const createur = a.creePar?.uid === session.uid && ["brouillon", "a_valider"].includes(a.statut);
  const manques = manquesValidation(a, gabarits);
  const parSite = stockArticle(a, stock);
  const achats = achatsArticle(a, demandes);
  const g = gabarits[a.gabarit];
  const sections = [
    { titre: "Identité", lignes: [["Code LS", a.code], ["Désignation", a.designation], ["Désignation détaillée", a.designationDetaillee], ["Famille", FAMILLES_PIECES[a.famille]], ["Sous-système", a.sousSysteme],
      ["Organe / catégorie", a.organe], ["Unité", a.unite], ["État", STATUTS_ARTICLE[a.statut]?.nom], ["Marques / modèles", (a.marques || []).join(", ")]] },
    { titre: "Références", tableau: { head: ["Référence", "Type", "Marque", "Fournisseur"], body: (a.references || []).map((r) => [r.valeur, TYPES_REFERENCE[r.type], r.marque, r.fournisseur]) } },
    { titre: `Caractéristiques${g ? ` — ${g.nom}` : ""}`, lignes: [...(g?.attributs || []).map((x) => [`${x.libelle}${x.unite ? ` (${x.unite})` : ""}`, a.attributs?.[x.cle]]), ...(a.libres || []).map((x) => [x.libelle, x.valeur])] },
    { titre: "Classification", lignes: [["Origine", ORIGINES_ARTICLE[a.origine]], ["Criticité", CRITICITES[a.criticite]], ["Conditions de stockage", a.stockage]] },
    { titre: "Compatibilités", tableau: { head: ["Portée", "Version / n° de série", "Position", "Statut", "Source", "Par"], body: compats.map((e) => [e.portee === "materiel" ? `Matériel ${e.immat}` : e.modele,
      [e.version, e.serieDe || e.serieA ? `n° ${e.serieDe || "…"} à ${e.serieA || "…"}` : ""].filter(Boolean).join(" · "), e.position, STATUTS_COMPAT[e.statut]?.nom, e.source, e.par?.nom]) } },
    { titre: "Équivalences", tableau: { head: ["Pièce", "Relation", "Conditions", "Statut", "Source"], body: equivs.map((q) => [`${q.code} ${q.designation || ""}`, RELATIONS[q.relation], q.conditions, STATUTS_EQUIV[q.statut], q.source]) } },
    { titre: "Stock par site", tableau: { head: ["Site", "Quantité"], body: parSite.map((x) => [x.site, x.quantite]) } },
    { titre: "Achats", tableau: { head: ["Demande", "Date", "Site / matériel", "Qté", "Prix unitaire", "Fournisseur"], body: achats.slice(0, 30).map((x) => [x.demande, x.at ? new Date(x.at).toISOString().slice(0, 10) : "", `${x.site} ${x.immat}`, x.qte, x.pu, x.fournisseur]) } },
    { titre: "Poses (garantie, défaillances)", tableau: { head: ["Date", "Matériel", "Qté", "N° série", "Garantie jusqu'au", "Défaillance", "Demande"], body: posesA.slice(0, 40).map((p) => [p.datePose, p.immat, p.qte, p.serie,
      p.garantieFin ? new Date(p.garantieFin).toISOString().slice(0, 10) : "", p.defaillance ? `${p.defaillance.date} : ${p.defaillance.description}` : "", p.demande]) } },
    { titre: "Transferts entre sites", tableau: { head: ["Date", "De", "Vers", "Qté", "Motif", "Par"], body: mouvements.slice(0, 40).map((m) => [new Date(m.at).toISOString().slice(0, 10), m.de, m.vers, m.quantite, m.motif, m.par?.nom]) } },
    { titre: "Journal", tableau: { head: ["Date", "Action", "Par", "Motif / changements"], body: (a.histo || []).map((h) => [new Date(h.at).toISOString().slice(0, 16).replace("T", " "), h.action, h.par?.nom, [h.motif, ...(h.changements || []).map((c) => `${c.libelle} : ${c.avant || "—"} → ${c.apres || "—"}`)].filter(Boolean).join(" · ")]) } },
  ];
  return (
    <PanneauFiche titre={`${a.code} — ${a.designation}`} sousTitre={a.creePar?.nom ? `Créée par ${a.creePar.nom} le ${formatDateHeure(a.creeLe)}` : "Référentiel des pièces"} Icone={BookOpen} onClose={onClose} z="z-[55]"
      actions={<BoutonEnTete onClick={() => exporterFiche({ titre: `Fiche article ${a.code}`, sousTitre: a.designation, rubrique: "RÉFÉRENTIEL DES PIÈCES", sections, photos: (a.photos || []).map((p) => ({ url: p.url, libelle: p.libelle })), nomFichier: a.code, auteur: session.nom })}><Download className="w-4 h-4" /> PDF</BoutonEnTete>}>
      {(() => {
        const total = parSite.reduce((n, x) => n + (Number(x.quantite) || 0), 0);
        const dernier = achats.slice().sort((x, y) => (y.at || 0) - (x.at || 0))[0];
        const confirmees = compats.filter((e) => STATUTS_COMPAT[e.statut]?.confirmee).length;
        const critique = a.criticite === "critique";
        return (
          <section className="rounded-3xl overflow-hidden shadow-lg bg-white border border-slate-200 border-t-[6px]" style={{ borderTopColor: STATUTS_ARTICLE[a.statut]?.couleur || "#999" }}>
            <div className="bg-gradient-to-br from-indigo-700 via-ls-blue-700 to-ls-blue-500 text-white px-4 py-4 flex items-center gap-3">
              <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 shadow-inner"><Package className="w-6 h-6" /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-black text-white/75 truncate">{FAMILLES_PIECES[a.famille] || "Famille à préciser"}{a.sousSysteme ? ` · ${a.sousSysteme}` : ""}</div>
                <div className="font-mono font-black text-base sm:text-lg leading-tight break-all">{a.code}</div>
              </div>
              {critique && <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500 text-white text-[11px] font-black"><ShieldAlert className="w-3.5 h-3.5" />Critique</span>}
            </div>
            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2"><PastilleArticle a={a} /></div>
              <div>
                <h2 className="text-lg font-black text-slate-900 leading-snug mot-entier">{a.designation}</h2>
                {a.designationDetaillee && <p className="text-sm text-slate-600 mot-entier">{a.designationDetaillee}</p>}
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                {refPrincipale(a) && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 font-mono"><Hash className="w-3.5 h-3.5" />{refPrincipale(a)}{(a.references || []).length > 1 ? ` +${a.references.length - 1}` : ""}</span>}
                {a.unite && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-700"><Package className="w-3.5 h-3.5" />{a.unite}</span>}
                {ORIGINES_ARTICLE[a.origine] && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800"><Factory className="w-3.5 h-3.5" />{ORIGINES_ARTICLE[a.origine]}</span>}
                {(a.marques || []).length > 0 && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 text-teal-800"><Truck className="w-3.5 h-3.5" />{a.marques.join(", ")}</span>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <ChiffreArt Icone={Boxes} teinte="vert" libelle="En stock" valeur={total} detail={parSite.length ? `${parSite.length} site(s)` : "aucun site"} />
                <ChiffreArt Icone={ShoppingCart} teinte="violet" libelle="Achats" valeur={achats.length} detail={dernier?.fournisseur || ""} />
                <ChiffreArt Icone={Banknote} teinte="ambre" libelle="Dernier prix" valeur={dernier?.pu ? formatF(Number(dernier.pu)) : "—"} detail={dernier?.at ? new Date(dernier.at).toISOString().slice(0, 10).split("-").reverse().join("/") : ""} />
                <ChiffreArt Icone={Link2} teinte="bleu" libelle="Compatibilités" valeur={compats.length} detail={`dont ${confirmees} confirmée(s)`} />
              </div>
              {(a.photos || []).length > 0 && <div className="flex gap-2 overflow-x-auto pb-1">{a.photos.map((p, i) => <a key={i} href={p.url} target="_blank" rel="noreferrer" className="shrink-0"><img src={p.url} alt={p.libelle || ""} className="w-20 h-20 object-cover rounded-xl ring-1 ring-slate-200 shadow-sm" /></a>)}</div>}
            </div>
          </section>
        );
      })()}
      {a.statut === "remplacee" && a.remplacant && <button onClick={() => onOuvrir?.(a.remplacant.id)} className="w-full text-left rounded-2xl border-2 border-purple-300 bg-purple-50 p-3 text-sm text-purple-900 shadow-sm"><b>Remplacée par {a.remplacant.code}</b> — ouvrir la fiche à jour</button>}
      {a.statut === "a_valider" && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 shadow-sm">
          <b className="inline-flex items-center gap-1"><AlertTriangle className="w-4 h-4 text-amber-500" />Fiche à valider{a.provisoire ? " (provisoire, créée depuis une demande d'achat)" : ""}.</b> Une demande d'achat qui l'utilise ne peut pas recevoir le visa technique avant sa validation.
          {manques.length > 0 && <ul className="list-disc ml-5 mt-1">{manques.map((m) => <li key={m}>{m}</li>)}</ul>}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 empty:hidden">
        {(valideur || createur) && onModifier && <button onClick={onModifier} className="px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold inline-flex items-center gap-1 shadow-sm"><Pencil className="w-3.5 h-3.5" />Modifier</button>}
        {valideur && Object.entries(ACTIONS_STATUT).filter(([, x]) => x.de.includes(a.statut)).map(([k, x]) => (
          <button key={k} onClick={() => setAction(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold shadow-sm ${k === "valider" || k === "reactiver" ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white" : "bg-white border border-slate-200 text-slate-800"}`}>{x.libelle}</button>
        ))}
        {valideur && !["remplacee"].includes(a.statut) && <button onClick={() => setAction("fusionner")} className="px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-slate-800 text-xs font-bold inline-flex items-center gap-1"><GitCompare className="w-3.5 h-3.5" />Fusionner un doublon dans cette fiche</button>}
      </div>
      <CarteFiche titre="Compatibilités" compteur={compats.length || null} Icone={Link2} classe={TEINTE.bleu}>
        <div className="space-y-1">
          {compats.map((e) => (
            <div key={e.id} className="rounded-xl border border-slate-200 border-l-4 border-l-ls-blue-500 bg-white px-2.5 py-2 text-xs flex items-start gap-2">
              <div className="flex-1 min-w-0"><div className="font-bold">{libelleCompat(e)}</div><div className="text-slate-500">{e.source || "sans source"} · {e.par?.nom}{e.at ? ` · ${new Date(e.at).toISOString().slice(0, 10)}` : ""}{e.preuve?.url ? <> · <a href={e.preuve.url} target="_blank" rel="noreferrer" className="underline">preuve</a></> : null}</div></div>
              <PastilleStatutCompat s={e.statut} />
              {(valideur || (e.par?.uid === session.uid && e.statut === "a_confirmer")) && <button onClick={() => setCompatEdit(e)} className="text-ls-blue-700 font-bold">modifier</button>}
              {valideur && <button onClick={() => setRetrait(e)} className="text-slate-500">retirer</button>}
            </div>
          ))}
          {!compats.length && <p className="text-xs text-slate-500 rounded-xl border-2 border-dashed border-slate-200 p-3 text-center flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune compatibilité enregistrée : la pièce ne sera proposée d'office pour aucun matériel.</p>}
        </div>
        {creer && <button onClick={() => setCompatEdit({})} className="mt-1.5 px-3 py-1.5 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-xs font-bold text-ls-blue-700 inline-flex items-center gap-1"><Link2 className="w-3.5 h-3.5" /> Ajouter une compatibilité</button>}
        <div className="mt-2 flex items-center gap-2 flex-wrap text-xs rounded-xl bg-slate-50 border border-slate-200 p-2">
          <span className="text-slate-500">Tester un matériel :</span>
          <div className="w-44"><Select value={test} onChange={(e) => setTest(e.target.value)} className={classeChamp}><option value="">Choisir…</option>{MATERIELS_PARC.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</Select></div>
          {cTest && <><PastilleCompat c={cTest} /><span className="text-slate-600">{cTest.raison}</span></>}
        </div>
      </CarteFiche>
      <CarteFiche titre="Équivalences" compteur={equivs.length || null} Icone={GitCompare} classe={TEINTE.orange}>
        {equivs.map((q) => (
          <div key={q.articleId} className="rounded-xl border border-slate-200 border-l-4 border-l-ls-orange-500 bg-white px-2.5 py-2 text-xs flex items-start gap-2 mb-1">
            <button onClick={() => onOuvrir?.(q.articleId)} className="flex-1 min-w-0 text-left"><b className="font-mono text-ls-blue-700 underline">{q.code}</b> {q.designation} — {RELATIONS[q.relation]}{q.conditions ? ` : ${q.conditions}` : ""}<div className="text-slate-500">{q.source} · proposée par {q.proposePar?.nom}{q.validePar ? ` · décidée par ${q.validePar.nom}` : ""}{q.motifDecision ? ` (${q.motifDecision})` : ""}</div></button>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${q.statut === "validee" ? "bg-emerald-600 text-white" : q.statut === "rejetee" ? "bg-slate-400 text-white" : "bg-amber-300 text-amber-950"}`}>{STATUTS_EQUIV[q.statut]}</span>
            {valideur && q.statut === "a_valider" && <>
              <button onClick={() => lancer(onToast, "deciderEquivalence", { articleId: a.id, autreId: q.articleId, decision: "valider" }, "Équivalence validée")} className="text-emerald-700 font-bold">valider</button>
              <button onClick={async () => { const m = (await demanderTexte("Motif du rejet de cette équivalence.", { titre: "Rejeter l'équivalence", ok: "Rejeter", danger: true })); if (m) lancer(onToast, "deciderEquivalence", { articleId: a.id, autreId: q.articleId, decision: "rejeter", motif: m }, "Équivalence rejetée"); }} className="text-red-700 font-bold">rejeter</button>
            </>}
          </div>
        ))}
        {!equivs.length && <p className="text-xs text-slate-500 rounded-xl border-2 border-dashed border-slate-200 p-3 text-center flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucune équivalence. Une équivalence non validée n'est jamais proposée comme compatible.</p>}
        {creer && <button onClick={() => setEquivEdit(true)} className="mt-1.5 px-3 py-1.5 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-xs font-bold text-ls-blue-700 inline-flex items-center gap-1"><GitCompare className="w-3.5 h-3.5" /> Proposer une pièce équivalente</button>}
      </CarteFiche>
      {sections.filter((s) => !["Compatibilités", "Équivalences"].includes(s.titre)).map((s) => {
        const deco = decoArt(s.titre);
        const vide = <p className="text-xs text-slate-400 rounded-xl border-2 border-dashed border-slate-200 p-3 text-center flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Rien pour l'instant.</p>;
        if (s.lignes) {
          const l = s.lignes.filter(([k, v]) => v && !(s.titre === "Identité" && EN_TETE_ART.has(k)));
          return l.length ? (
            <CarteFiche key={s.titre} titre={s.titre} {...deco}>
              <dl className="rounded-xl border border-slate-100 divide-y divide-slate-100 text-sm overflow-hidden">
                {l.map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-2 px-3 py-2 even:bg-slate-50/60"><dt className="text-slate-500 text-xs font-bold">{k}</dt><dd className="font-bold text-slate-800 mot-entier">{v}</dd></div>)}
              </dl>
            </CarteFiche>
          ) : null;
        }
        if (s.titre === "Références") return (
          <CarteFiche key={s.titre} titre={s.titre} compteur={(a.references || []).length || null} {...deco}>
            {(a.references || []).length ? <div className="space-y-1.5">{a.references.map((x, k) => (
              <div key={k} className="flex items-center gap-2 flex-wrap rounded-xl border border-slate-200 px-2.5 py-2">
                <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-black ${COULEURS_REF[x.type] || "bg-slate-100 text-slate-700"}`}>{TYPES_REFERENCE[x.type] || x.type}</span>
                <span className="font-mono font-black text-sm text-slate-900 break-all">{x.valeur}</span>
                {(x.marque || x.fournisseur) && <span className="ml-auto text-xs text-slate-500">{[x.marque, x.fournisseur].filter(Boolean).join(" · ")}</span>}
              </div>
            ))}</div> : vide}
          </CarteFiche>
        );
        if (s.titre === "Stock par site") return (
          <CarteFiche key={s.titre} titre={s.titre} compteur={parSite.length || null} {...deco}>
            {parSite.length ? <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{parSite.map((x) => (
              <div key={x.site} className={`rounded-xl border px-3 py-2 ${x.quantite > 0 ? "bg-emerald-50 border-emerald-100" : "bg-slate-50 border-slate-100"}`}>
                <div className="text-[11px] font-bold text-slate-600 truncate">{x.site}</div>
                <div className={`text-xl font-black leading-tight ${x.quantite > 0 ? "text-emerald-800" : "text-slate-400"}`}>{x.quantite}</div>
              </div>
            ))}</div> : <p className="text-xs text-slate-400 rounded-xl border-2 border-dashed border-slate-200 p-3 text-center">Pas en stock.</p>}
          </CarteFiche>
        );
        return (
          <CarteFiche key={s.titre} titre={s.titre} compteur={s.tableau.body.length || null} {...deco}>
            {s.tableau.body.length ? (
              <TableauFiche head={s.tableau.head} body={s.tableau.body} classe="text-[12px] bg-white"
                cellule={(c, i, j) => (typeof c === "number" && s.titre === "Achats" && j === 4 ? formatF(c) : c || "—")} />
            ) : vide}
          </CarteFiche>
        );
      })}
      {action && <FenetreStatut a={a} action={action} articles={articles} onToast={onToast} onClose={() => setAction(null)} />}
      {compatEdit && <EditeurCompat a={a} initial={compatEdit} valideur={valideur} materiels={materiels} onToast={onToast} onClose={() => setCompatEdit(null)} />}
      {equivEdit && <FenetreEquivalence a={a} articles={articles} valideur={valideur} onToast={onToast} onClose={() => setEquivEdit(false)} />}
      {retrait && <Fenetre titre="Retirer la compatibilité" onClose={() => setRetrait(null)}>
        <p className="text-sm">{libelleCompat(retrait)}</p>
        <RetraitCompat onConfirmer={async (motif) => { if (await lancer(onToast, "archiverCompatibilite", { articleId: a.id, entreeId: retrait.id, motif }, "Compatibilité retirée (gardée dans le journal)")) setRetrait(null); }} />
      </Fenetre>}
    </PanneauFiche>
  );
}

function FenetreStatut({ a, action, articles, onToast, onClose }) {
  const [motif, setMotif] = useState("");
  const [autre, setAutre] = useState(null);
  const [choix, setChoix] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const fusion = action === "fusionner";
  const x = ACTIONS_STATUT[action];
  const besoinAutre = fusion || action === "remplacer";
  const motifRequis = fusion || x?.motif;
  const go = async () => {
    setEnvoi(true);
    const ok = fusion ? await lancer(onToast, "fusionnerArticles", { garde: a.id, absorbee: autre.id, motif }, `${autre.code} fusionnée dans ${a.code}`)
      : await lancer(onToast, "changerStatutArticle", { id: a.id, action, motif, remplacant: autre?.id }, `${x.libelle} : fait`);
    setEnvoi(false);
    if (ok) onClose();
  };
  return (
    <Fenetre titre={fusion ? "Fusionner un doublon" : x.libelle} onClose={onClose}>
      {fusion && <p className="text-xs text-slate-600">La fiche choisie passe « Remplacée » ; ses références sont gardées ici (les références constructeur deviennent « anciennes »). Comparez bien les deux pièces avant.</p>}
      {besoinAutre && (
        <button onClick={() => setChoix(true)} className="w-full text-left rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/40 p-2.5 text-sm">
          {autre ? <><b>{autre.code}</b> — {autre.designation}</> : fusion ? "Choisir la fiche en double…" : "Choisir la fiche qui la remplace (active)…"}
        </button>
      )}
      {motifRequis && <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={envoi || (motifRequis && motif.trim().length < 4) || (besoinAutre && !autre)} onClick={go} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Confirmer"}</button>
      {choix && <ChoixArticle articles={articles.filter((b) => b.id !== a.id && (fusion ? b.statut !== "remplacee" : b.statut === "active"))} titre={fusion ? "Fiche en double" : "Fiche de remplacement"} onClose={() => setChoix(false)} onChoisir={(b) => { setAutre(b); setChoix(false); }} />}
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Création / modification (§4, §6, §7)
const vide = { designation: "", designationDetaillee: "", famille: "", sousSysteme: "", organe: "", unite: "pièce", references: [{ type: "constructeur", valeur: "", marque: "", fournisseur: "" }],
  gabarit: "", attributs: {}, libres: [], origine: "", criticite: "normale", stockage: "", marques: [], photos: [] };
export function EditeurArticle({ initial, articles = [], gabarits, session, cfgOps, provisoire = false, onToast, onClose }) {
  const existant = !!initial?.id;
  const [a, setA] = useState({ ...vide, ...initial, references: initial?.references?.length ? initial.references : vide.references, marquesTexte: (initial?.marques || []).join(", ") });
  const [motif, setMotif] = useState("");
  const [different, setDifferent] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [photoEnCours, setPhotoEnCours] = useState(false);
  const maj = (c) => setA((x) => ({ ...x, ...c }));
  const valideur = peutValiderArticle(session, cfgOps);
  const propre = nettoyerArticle({ ...a, marques: a.marquesTexte.split(",") }, gabarits);
  const pb = controlerArticle(propre);
  const doublons = useMemo(() => doublonsArticle({ ...propre, id: initial?.id }, articles).slice(0, 5), [JSON.stringify(propre.references), propre.designation, propre.famille]); // eslint-disable-line react-hooks/exhaustive-deps
  const fortes = doublons.filter((d) => d.force === "forte");
  const manques = manquesValidation(propre, gabarits);
  const g = gabarits[a.gabarit];
  const motifRequis = existant && !["brouillon", "a_valider"].includes(initial.statut);
  const enregistrer = async (valider) => {
    setEnvoi(true);
    const v = { ...a, marques: a.marquesTexte.split(",") };
    const r = existant
      ? await lancer(onToast, "modifierArticle", { id: initial.id, v, motif, confirmeDifferente: different }, "Fiche enregistrée")
      : await lancer(onToast, "creerArticle", { v, confirmeDifferente: different, provisoire, valider }, null);
    if (r && existant && valider && initial.statut !== "active") await lancer(onToast, "changerStatutArticle", { id: initial.id, action: "valider" }, "Fiche validée");
    if (r && !existant) onToast(`✅ Fiche ${r.code} créée${valider && !manques.length ? " et validée" : " (à valider)"}`);
    setEnvoi(false);
    if (r) onClose(existant ? initial.id : r.id, r);
  };
  const ajouterPhoto = async (file) => {
    setPhotoEnCours(true);
    try { const p = await envoyerPhotoCaisse(await compresserImage(file), "Pièce"); maj({ photos: [...(a.photos || []), p] }); } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setPhotoEnCours(false);
  };
  const majRef = (i, c) => maj({ references: a.references.map((r, j) => (j === i ? { ...r, ...c } : r)) });
  return (
    <Panneau titre={existant ? `Modifier ${initial.code}` : provisoire ? "Pièce introuvable : fiche provisoire" : "Nouvelle fiche article"} onClose={() => onClose(null)}>
      {provisoire && <p className="text-xs text-slate-600">La fiche est créée « à valider » ; la demande d'achat peut être soumise, mais M. Boris Anoma devra la valider avant son visa.</p>}
      <Bloc titre="Identité">
        <Champ label="Désignation courte" requis><input value={a.designation} onChange={(e) => maj({ designation: e.target.value, ...(!a.gabarit ? { gabarit: gabaritPropose(a.famille, e.target.value) } : {}) })} className={classeChamp} placeholder="ex. Filtre à huile moteur" /></Champ>
        <Champ label="Désignation détaillée"><textarea value={a.designationDetaillee} onChange={(e) => maj({ designationDetaillee: e.target.value })} rows={2} className={classeChamp} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Famille" requis><Select value={a.famille} onChange={(e) => maj({ famille: e.target.value, sousSysteme: "", ...(!a.gabarit ? { gabarit: gabaritPropose(e.target.value, a.designation) } : {}) })} className={classeChamp}><option value="">Choisir…</option>{Object.entries(FAMILLES_PIECES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
          <Champ label="Sous-système"><input list="art-ss" value={a.sousSysteme} onChange={(e) => maj({ sousSysteme: e.target.value })} className={classeChamp} /><datalist id="art-ss">{(SYSTEMES[a.famille] || []).map((x) => <option key={x} value={x} />)}</datalist></Champ>
          <Champ label="Organe / catégorie"><input value={a.organe} onChange={(e) => maj({ organe: e.target.value })} className={classeChamp} placeholder="ex. Radiateur, flexible…" /></Champ>
          <Champ label="Unité de gestion"><Select value={a.unite} onChange={(e) => maj({ unite: e.target.value })} className={classeChamp}>{UNITES.map((u) => <option key={u} value={u}>{u}</option>)}</Select></Champ>
        </div>
        <Champ label="Marques / modèles concernés (séparés par des virgules)"><input value={a.marquesTexte} onChange={(e) => maj({ marquesTexte: e.target.value })} className={classeChamp} placeholder="ex. SINOTRUCK HOWO, CAT 333" /></Champ>
      </Bloc>
      <Bloc titre="Références">
        {a.references.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_8rem_auto] gap-1.5 mb-1.5 items-center">
            <input value={r.valeur} onChange={(e) => majRef(i, { valeur: e.target.value })} className={classeChamp} placeholder="Référence (telle qu'écrite)" />
            <Select value={r.type} onChange={(e) => majRef(i, { type: e.target.value })} className={classeChamp} recherche={false}>{Object.entries(TYPES_REFERENCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <button onClick={() => maj({ references: a.references.filter((_, j) => j !== i) })} className="text-red-600 p-1"><Trash2 className="w-4 h-4" /></button>
            {(r.type === "fournisseur" || r.type === "constructeur") && <input value={r.type === "fournisseur" ? r.fournisseur || "" : r.marque || ""} onChange={(e) => majRef(i, r.type === "fournisseur" ? { fournisseur: e.target.value } : { marque: e.target.value })} className={`${classeChamp} col-span-2 text-xs`} placeholder={r.type === "fournisseur" ? "Fournisseur" : "Marque du constructeur"} />}
          </div>
        ))}
        <button onClick={() => maj({ references: [...a.references, { type: "fournisseur", valeur: "", marque: "", fournisseur: "" }] })} className="px-3 py-1.5 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-xs font-bold text-ls-blue-700">+ Autre référence (ancienne, fournisseur, compatible)</button>
      </Bloc>
      {doublons.length > 0 && (
        <div className={`rounded-2xl border-2 p-3 text-sm shadow-sm ${fortes.length ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
          <b>{fortes.length ? "Cette référence existe déjà :" : "Fiches proches à comparer :"}</b>
          {doublons.map((d) => <div key={d.article.id}>• {d.article.code} — {d.article.designation} ({d.raison}, {STATUTS_ARTICLE[d.article.statut]?.nom})</div>)}
          {fortes.length > 0 && <label className="flex items-center gap-2 mt-1 font-bold"><input type="checkbox" checked={different} onChange={(e) => setDifferent(e.target.checked)} /> Pièce différente (homonyme technique) : créer quand même</label>}
        </div>
      )}
      <Bloc titre="Caractéristiques">
        <Champ label="Gabarit"><Select value={a.gabarit} onChange={(e) => maj({ gabarit: e.target.value })} className={classeChamp}><option value="">Aucun</option>{Object.entries(gabarits).map(([k, x]) => <option key={k} value={k}>{x.nom}</option>)}</Select></Champ>
        {g && <div className="grid grid-cols-2 gap-2">{g.attributs.map((x) => (
          <Champ key={x.cle} label={`${x.libelle}${x.unite ? ` (${x.unite})` : ""}`} requis={x.requis && a.criticite === "critique"}>
            <input value={a.attributs?.[x.cle] || ""} onChange={(e) => maj({ attributs: { ...a.attributs, [x.cle]: e.target.value } })} className={classeChamp} />
          </Champ>
        ))}</div>}
        {(a.libres || []).map((x, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 mb-1.5">
            <input value={x.libelle} onChange={(e) => maj({ libres: a.libres.map((y, j) => (j === i ? { ...y, libelle: e.target.value } : y)) })} className={classeChamp} placeholder="Caractéristique" />
            <input value={x.valeur} onChange={(e) => maj({ libres: a.libres.map((y, j) => (j === i ? { ...y, valeur: e.target.value } : y)) })} className={classeChamp} placeholder="Valeur et unité" />
            <button onClick={() => maj({ libres: a.libres.filter((_, j) => j !== i) })} className="text-red-600 p-1"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
        <button onClick={() => maj({ libres: [...(a.libres || []), { libelle: "", valeur: "" }] })} className="px-3 py-1.5 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-xs font-bold text-ls-blue-700">+ Autre caractéristique</button>
      </Bloc>
      <Bloc titre="Classification">
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Origine"><Select value={a.origine} onChange={(e) => maj({ origine: e.target.value })} className={classeChamp}><option value="">À préciser</option>{Object.entries(ORIGINES_ARTICLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
          <Champ label="Criticité"><Select value={a.criticite} onChange={(e) => maj({ criticite: e.target.value })} className={classeChamp} recherche={false}>{Object.entries(CRITICITES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
        </div>
        <Champ label="Conditions de stockage"><input value={a.stockage} onChange={(e) => maj({ stockage: e.target.value })} className={classeChamp} /></Champ>
      </Bloc>
      <Bloc titre="Photos (face, référence, raccord, emballage)">
        <div className="flex flex-wrap items-center gap-2">
          {(a.photos || []).map((p, i) => <span key={i} className="relative"><img src={p.url} alt="" className="w-16 h-16 object-cover rounded-xl border-2 border-white shadow-md" /><button onClick={() => maj({ photos: a.photos.filter((_, j) => j !== i) })} className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-gradient-to-r from-red-600 to-red-500 rounded-full text-white flex items-center justify-center shadow"><X className="w-3.5 h-3.5" /></button></span>)}
          <label className="w-16 h-16 rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/40 text-ls-blue-700 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer text-center leading-tight"><Camera className="w-5 h-5" /> {photoEnCours ? "Envoi…" : "Ajouter"}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && ajouterPhoto(e.target.files[0])} /></label>
        </div>
      </Bloc>
      {motifRequis && <Champ label="Motif de la modification (fiche validée)" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      {manques.length > 0 && <p className="text-xs text-amber-800">Pour être validée : {manques.join(" ")}</p>}
      {pb.length > 0 && <p className="text-xs text-red-700">{pb[0]}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button disabled={envoi || pb.length > 0 || (fortes.length > 0 && !different) || (motifRequis && motif.trim().length < 4)} onClick={() => enregistrer(false)}
          className={`py-3.5 rounded-xl font-bold text-sm disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none ${valideur ? "bg-white border-2 border-slate-200 text-slate-800" : "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md col-span-2"}`}>{envoi ? "Envoi…" : existant ? "Enregistrer" : "Enregistrer (à valider)"}</button>
        {valideur && <button disabled={envoi || pb.length > 0 || manques.length > 0 || (fortes.length > 0 && !different) || (motifRequis && motif.trim().length < 4)} onClick={() => enregistrer(true)}
          className="py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm shadow-md flex items-center justify-center gap-1"><Check className="w-4 h-4" /> Enregistrer et valider</button>}
      </div>
    </Panneau>
  );
}

// ---------------------------------------------------------------- Choix d'une fiche (ligne de demande, remplacement)
export function ChoixArticle({ articles = [], titre = "Choisir une pièce du référentiel", stock = [], materiel = null, onChoisir, onClose, onIntrouvable, rechercheInitiale = "" }) {
  const [q, setQ] = useState(rechercheInitiale);
  // §3 : depuis un matériel, seules les pièces compatibles confirmées d'abord ; recherche élargie avec avertissement
  const compatibles = materiel ? articlesCompatibles(articles, materiel) : null;
  const [elargi, setElargi] = useState(!materiel || !compatibles.length);
  const base = compatibles && !elargi ? compatibles : articles;
  const res = rechercherArticles(base.filter((a) => a.statut !== "obsolete" || q), q).slice(0, 60);
  return (
    <Panneau titre={titre} onClose={onClose}>
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code LS, référence, désignation, marque…" className={`${classeChamp} pl-9`} />
      </div>
      {materiel && (
        <div className={`rounded-xl p-2.5 text-xs flex items-center gap-2 flex-wrap ${elargi ? "bg-amber-50 border border-amber-300 text-amber-900" : "bg-emerald-50 border border-emerald-300 text-emerald-900"}`}>
          {elargi ? <span><b>Recherche élargie</b> : toutes les pièces. Une pièce non confirmée pour {materiel.modele || materiel.id} devra être confirmée par M. Boris Anoma avant son visa.</span>
            : <span>Pièces compatibles avec <b>{materiel.id}</b> ({materiel.modele}{materiel.version ? ` · ${materiel.version}` : ""}) : {compatibles.length}</span>}
          <button onClick={() => setElargi(!elargi)} className="ml-auto underline font-bold">{elargi ? (compatibles.length ? "Compatibles seulement" : "") : "Recherche élargie"}</button>
        </div>
      )}
      <div className="divide-y divide-slate-100">
        {res.map((a) => {
          const st = totalStock(a, stock);
          const c = materiel ? compatibiliteEtendue(a, materiel, articles) : null;
          const bloque = ["remplacee", "suspendue", "obsolete"].includes(a.statut) || c?.niveau === "incompatible";
          return (
            <button key={a.id} onClick={() => !bloque && onChoisir(a)} className={`w-full text-left py-2 px-1 rounded-xl flex gap-2 items-center ${bloque ? "opacity-60" : "hover:bg-ls-blue-50"}`}>
              {a.photos?.[0] ? <img src={a.photos[0].url} alt="" className="w-11 h-11 object-cover rounded-xl shadow-sm" /> : <div className="w-11 h-11 rounded-xl bg-ls-blue-50 text-ls-blue-400 flex items-center justify-center"><Package className="w-5 h-5" /></div>}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold truncate">{a.designation}</div>
                <div className="text-[11px] text-slate-500 truncate font-mono">{a.code} · {refPrincipale(a) || "sans référence"}{(a.marques || []).length ? ` · ${a.marques.join(", ")}` : ""}</div>
                {a.statut === "remplacee" && <div className="text-[11px] text-purple-800 font-bold">Remplacée par {a.remplacant?.code} : choisir la fiche à jour</div>}
              </div>
              <div className="text-right shrink-0 space-y-0.5"><PastilleArticle a={a} />{c && <div><PastilleCompat c={c} /></div>}{st > 0 && <div className="text-[11px] text-emerald-700 font-bold">📦 {st} en stock</div>}</div>
            </button>
          );
        })}
        {!res.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 my-2 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune fiche ne correspond.</p>}
      </div>
      {onIntrouvable && <button onClick={() => onIntrouvable(q)} className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-300 text-slate-700 font-bold text-sm">Pièce introuvable : créer une fiche provisoire</button>}
    </Panneau>
  );
}

// ---------------------------------------------------------------- Gabarits de caractéristiques (§6)
function EditeurGabarits({ gabarits, onToast, onClose }) {
  const [g, setG] = useState(() => JSON.parse(JSON.stringify(gabarits)));
  const [supprimes, setSupprimes] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const majAttr = (k, i, c) => setG({ ...g, [k]: { ...g[k], attributs: g[k].attributs.map((x, j) => (j === i ? { ...x, ...c } : x)) } });
  return (
    <Panneau titre="Gabarits de caractéristiques" onClose={onClose}>
      <p className="text-xs text-slate-600">Caractéristiques proposées selon la famille de pièce. « Requis » : à renseigner pour valider une pièce critique.</p>
      {Object.entries(g).map(([k, x]) => (
        <div key={k} className="rounded-2xl border border-slate-200 border-l-4 border-l-ls-blue-500 bg-white shadow-sm p-2.5 space-y-1.5">
          <div className="flex gap-1.5 items-center">
            <input value={x.nom} onChange={(e) => setG({ ...g, [k]: { ...x, nom: e.target.value } })} className={`${classeChamp} font-bold`} />
            <button onClick={() => { const n = { ...g }; delete n[k]; setG(n); setSupprimes([...supprimes, k]); }} className="text-red-600 p-1" title="Supprimer le gabarit"><Trash2 className="w-4 h-4" /></button>
          </div>
          {x.attributs.map((at, i) => (
            <div key={i} className="grid grid-cols-[1fr_4rem_auto_auto] gap-1 items-center text-xs">
              <input value={at.libelle} onChange={(e) => majAttr(k, i, { libelle: e.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm shadow-sm focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
              <input value={at.unite} onChange={(e) => majAttr(k, i, { unite: e.target.value })} className="border rounded px-1.5 py-1" placeholder="unité" />
              <label className="flex items-center gap-1"><input type="checkbox" checked={!!at.requis} onChange={(e) => majAttr(k, i, { requis: e.target.checked })} /> requis</label>
              <button onClick={() => setG({ ...g, [k]: { ...x, attributs: x.attributs.filter((_, j) => j !== i) } })} className="text-red-600"><X className="w-3.5 h-3.5" /></button>
            </div>
          ))}
          <button onClick={() => setG({ ...g, [k]: { ...x, attributs: [...x.attributs, { cle: `c${Date.now().toString(36)}`, libelle: "", unite: "", requis: false }] } })} className="text-xs font-bold text-ls-blue-700">+ Caractéristique</button>
        </div>
      ))}
      <button onClick={() => { const k = `g${Date.now().toString(36)}`; setG({ ...g, [k]: { nom: "Nouveau gabarit", attributs: [] } }); }} className="w-full py-2.5 rounded-xl border-2 border-dashed border-ls-blue-200 text-sm font-bold text-ls-blue-700">+ Nouveau gabarit</button>
      <button disabled={envoi} onClick={async () => {
        setEnvoi(true);
        const payload = { ...Object.fromEntries(supprimes.map((k) => [k, null])), ...g };
        if (await lancer(onToast, "enregistrerGabaritsArticles", { gabarits: payload }, "Gabarits enregistrés")) onClose(); else setEnvoi(false);
      }} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer les gabarits"}</button>
    </Panneau>
  );
}

// ---------------------------------------------------------------- Lot P2 : saisie d'une compatibilité
function RetraitCompat({ onConfirmer }) {
  const [motif, setMotif] = useState("");
  return <>
    <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
    <button disabled={motif.trim().length < 4} onClick={() => onConfirmer(motif)} className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-1.5"><Trash2 className="w-4 h-4" /> Retirer</button>
  </>;
}
export function EditeurCompat({ a, initial = {}, valideur, materiels = {}, onToast, onClose }) {
  const [e, setE] = useState({ portee: "modele", immat: "", modele: "", version: "", serieDe: "", serieA: "", position: "", statut: valideur ? "validee_ls" : "a_confirmer", source: "", preuve: null, ...initial });
  const [envoi, setEnvoi] = useState(false);
  const maj = (c) => setE((x) => ({ ...x, ...c }));
  const propre = nettoyerCompatibilite(e);
  const pb = controlerCompatibilite(propre);
  const versions = [...new Set(MATERIELS_PARC.filter((m) => modeleDe(m.marque) === e.modele).map((m) => materiels[m.id]?.version).filter(Boolean))];
  const preuve = async (f) => { try { maj({ preuve: { ...(await envoyerPhotoCaisse(await compresserImage(f), "Preuve de compatibilité")), nom: f.name } }); } catch (er) { onToast("❌ " + messageErreur(er), "err"); } };
  return (
    <Fenetre titre={initial.id ? "Modifier la compatibilité" : `Compatibilité de ${a.code}`} onClose={onClose}>
      <div className="flex gap-1.5">
        {[["modele", "Un modèle"], ["materiel", "Un matériel précis"]].map(([k, l]) => <button key={k} onClick={() => maj({ portee: k })} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border-2 ${e.portee === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white shadow-sm" : "border-slate-200 bg-white"}`}>{l}</button>)}
      </div>
      {e.portee === "modele" ? <>
        <Champ label="Modèle" requis><Select value={e.modele} onChange={(x) => maj({ modele: x.target.value })} className={classeChamp}><option value="">Choisir…</option>{MODELES.map((m) => <option key={m} value={m}>{m}</option>)}</Select></Champ>
        <Champ label="Version / motorisation (facultatif : limite la règle à cette version)"><input list="compat-versions" value={e.version} onChange={(x) => maj({ version: x.target.value })} className={classeChamp} /><datalist id="compat-versions">{versions.map((v) => <option key={v} value={v} />)}</datalist></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="N° de série de"><input value={e.serieDe} onChange={(x) => maj({ serieDe: x.target.value })} className={classeChamp} /></Champ>
          <Champ label="à"><input value={e.serieA} onChange={(x) => maj({ serieA: x.target.value })} className={classeChamp} /></Champ>
        </div>
      </> : <Champ label="Matériel" requis><Select value={e.immat} onChange={(x) => maj({ immat: x.target.value })} className={classeChamp}><option value="">Choisir…</option>{MATERIELS_PARC.map((m) => <option key={m.id} value={m.id}>{m.id} — {m.marque}</option>)}</Select></Champ>}
      <Champ label="Position de montage"><input value={e.position} onChange={(x) => maj({ position: x.target.value })} className={classeChamp} placeholder="ex. Essieu avant, gauche ; circuit de levage" /></Champ>
      <Champ label="Statut"><Select value={e.statut} onChange={(x) => maj({ statut: x.target.value })} className={classeChamp} recherche={false}>{Object.entries(STATUTS_COMPAT).filter(([k]) => valideur || k === "a_confirmer").map(([k, x]) => <option key={k} value={k}>{x.nom}</option>)}</Select></Champ>
      <Champ label="Source / preuve" requis={STATUTS_COMPAT[e.statut]?.confirmee}><input value={e.source} onChange={(x) => maj({ source: x.target.value })} className={classeChamp} placeholder="ex. Catalogue constructeur p. 42, essai sur 1791LR01, notice" /></Champ>
      <label className="inline-flex px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"><Camera className="w-4 h-4 mr-1" /> {e.preuve ? "Preuve jointe ✓" : "Photo de la preuve (facultatif)"}<input type="file" accept="image/*" className="hidden" onChange={(x) => x.target.files?.[0] && preuve(x.target.files[0])} /></label>
      {!valideur && <p className="text-xs text-slate-500">Votre proposition reste « à confirmer » jusqu'à la validation de M. Boris Anoma.</p>}
      {pb.length > 0 && <p className="text-xs text-red-700">{pb[0]}</p>}
      <button disabled={envoi || pb.length > 0} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "enregistrerCompatibilite", { articleId: a.id, entree: e }, "Compatibilité enregistrée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}

function FenetreEquivalence({ a, articles, valideur, onToast, onClose }) {
  const [autre, setAutre] = useState(null);
  const [choix, setChoix] = useState(false);
  const [q, setQ] = useState({ relation: "interchangeable", conditions: "", source: "" });
  const [valider, setValider] = useState(valideur);
  const [envoi, setEnvoi] = useState(false);
  const ok = autre && q.source.trim().length >= 3 && (q.relation !== "sous_conditions" || q.conditions.trim().length >= 4);
  return (
    <Fenetre titre={`Pièce équivalente à ${a.code}`} onClose={onClose}>
      <button onClick={() => setChoix(true)} className="w-full text-left rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/40 p-2.5 text-sm">{autre ? <><b>{autre.code}</b> — {autre.designation}</> : "Choisir la pièce équivalente…"}</button>
      <Champ label="Relation"><Select value={q.relation} onChange={(e) => setQ({ ...q, relation: e.target.value })} className={classeChamp} recherche={false}>{Object.entries(RELATIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
      {q.relation === "sous_conditions" && <Champ label="Conditions d'utilisation" requis><input value={q.conditions} onChange={(e) => setQ({ ...q, conditions: e.target.value })} className={classeChamp} placeholder="ex. avec ressorts neufs, adapter le raccord" /></Champ>}
      <Champ label="Source / preuve" requis><input value={q.source} onChange={(e) => setQ({ ...q, source: e.target.value })} className={classeChamp} placeholder="ex. table de correspondance fournisseur, essai" /></Champ>
      {valideur ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={valider} onChange={(e) => setValider(e.target.checked)} /> Valider directement (validation technique)</label>
        : <p className="text-xs text-slate-500">L'équivalence reste « à valider » : elle ne sert à aucun achat avant la validation technique.</p>}
      <button disabled={envoi || !ok} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "proposerEquivalence", { articleId: a.id, autreId: autre.id, equivalence: q, valider }, "Équivalence enregistrée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
      {choix && <ChoixArticle articles={articles.filter((b) => b.id !== a.id && !["remplacee", "obsolete"].includes(b.statut))} titre="Pièce équivalente" onClose={() => setChoix(false)} onChoisir={(b) => { setAutre(b); setChoix(false); }} />}
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Lot P2 : fiche technique des matériels
function EditeurMateriels({ materiels, valideur, onToast, onClose }) {
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const lignes = MATERIELS_PARC.filter((e) => !q || correspondRecherche({ libelle: `${e.id} ${e.marque}` }, q));
  const cle = (e) => String(e.id).toUpperCase().replace(/\//g, "_");
  return (
    <Panneau titre="Matériels : version et n° de série" onClose={onClose}>
      <p className="text-xs text-slate-600">Une compatibilité limitée à une version ou à des n° de série ne s'applique qu'aux matériels dont la version / le n° est renseigné ici (deux versions proches ne reçoivent pas automatiquement les mêmes pièces).</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Immatriculation, modèle…" className={classeChamp} />
      <Tableau lignes={lignes} cle={(e) => e.id} largeurMin={560} onLigne={valideur ? (e) => setEdit({ id: e.id, marque: e.marque, ...(materiels[cle(e)] || {}), vin: fichesEngins.fiches?.[e.id]?.vin || "" }) : undefined}
        colonnes={[
          { titre: "Matériel", rendu: (e) => <b className="font-mono text-xs">{e.id}</b> },
          { titre: "Modèle", rendu: (e) => modeleDe(e.marque) },
          { titre: "Version / motorisation", rendu: (e) => [materiels[cle(e)]?.version, materiels[cle(e)]?.motorisation].filter(Boolean).join(" · ") || <span className="text-slate-400">—</span> },
          { titre: "N° de série", rendu: (e) => <span className="font-mono text-xs">{materiels[cle(e)]?.serie || <span className="text-slate-400">{fichesEngins.fiches?.[e.id]?.vin ? `VIN ${fichesEngins.fiches[e.id].vin} (à confirmer)` : "—"}</span>}</span> },
        ]} />
      {edit && <Fenetre titre={`${edit.id} — ${edit.marque}`} Icone={Truck} onClose={() => setEdit(null)}>
        <Champ label="Version / motorisation"><input value={edit.version || ""} onChange={(e) => setEdit({ ...edit, version: e.target.value })} className={classeChamp} placeholder="ex. WD615.47, 371 HP" /></Champ>
        <Champ label="Motorisation (précision)"><input value={edit.motorisation || ""} onChange={(e) => setEdit({ ...edit, motorisation: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="N° de série (châssis)"><input value={edit.serie || ""} onChange={(e) => setEdit({ ...edit, serie: e.target.value })} className={classeChamp} placeholder={edit.vin} />{!edit.serie && edit.vin && <button onClick={() => setEdit({ ...edit, serie: edit.vin })} className="text-xs font-bold text-ls-blue-700 mt-1">Reprendre le VIN de la fiche engin : {edit.vin}</button>}</Champ>
        <button onClick={async () => { if (await lancer(onToast, "enregistrerMateriel", { id: edit.id, version: edit.version, motorisation: edit.motorisation, serie: edit.serie }, "Fiche technique enregistrée")) setEdit(null); }}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Enregistrer</button>
      </Fenetre>}
    </Panneau>
  );
}
