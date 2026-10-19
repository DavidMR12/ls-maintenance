// =============================================================
// Lot P1 — référentiel des pièces (spécification « Identification des pièces et rattachement aux tickets » du
// 19/10/2026) : recherche catalogue (filtres combinés, stock par site), fiche article (identité, références,
// caractéristiques, photos, stock, achats, journal), création contrôlée (doublons proposés), états, fusion, gabarits de
// caractéristiques par famille, choix d'une fiche depuis une ligne de demande d'achat.
// Logique : functions/shared/maintenance/articles.js ; écritures : functions/maintenance-articles.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Plus, Search, X, Camera, Trash2, Loader2, Download, Check } from "lucide-react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import Select from "../Select";
import Tableau from "../Tableau";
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
export const PastilleArticle = ({ a }) => (
  <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap" style={{ background: STATUTS_ARTICLE[a?.statut]?.couleur || "#999", color: a?.statut === "a_valider" ? "#3D2E00" : "#fff" }}>
    {STATUTS_ARTICLE[a?.statut]?.nom || "Sans fiche"}{a?.provisoire ? " · provisoire" : ""}
  </span>
);
const totalStock = (a, stock) => stockArticle(a, stock).reduce((s, x) => s + x.quantite, 0);

/** Panneau large (fiche) : plein écran sur téléphone */
function Panneau({ titre, sousTitre, onClose, actions, children }) {
  return createPortal(
    <div className="fixed inset-0 z-[55] bg-slate-900/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3 flex items-start gap-2">
          <div className="flex-1 min-w-0"><h3 className="font-black text-ls-blue-700 text-lg leading-tight">{titre}</h3>{sousTitre && <div className="text-xs text-slate-500 mt-0.5">{sousTitre}</div>}</div>
          {actions}
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
const Bloc = ({ titre, children }) => (
  <section><h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{titre}</h4>{children}</section>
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
  const [catalogue, setCatalogue] = useState([]);
  useEffect(() => onSnapshot(doc(db, "mnt_referentiels", "catalogue"), (s) => setCatalogue(s.data()?.items || []), () => {}), []);
  const valideur = peutValiderArticle(session, cfgOps);
  const createur = peutCreerArticle(session, cfgOps);
  if (articles === null) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const liste = rechercherArticles(articles, q, { famille, statuts: statut ? [statut] : null });
  const aValider = articles.filter((a) => a.statut === "a_valider").length;
  const fiche = ouverte && articles.find((a) => a.id === ouverte);
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <button onClick={onBack} className="text-sm font-bold text-ls-blue-700 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Retour</button>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-xl font-black text-ls-blue-700">Référentiel des pièces</h2>
        <div className="flex gap-1.5 flex-wrap">
          {valideur && <button onClick={() => setGab(true)} className="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-sm font-bold">Gabarits</button>}
          {createur && <button onClick={() => setEdition({})} className="px-3 py-2 rounded-lg bg-ls-blue-700 text-white text-sm font-bold flex items-center gap-1"><Plus className="w-4 h-4" /> Nouvelle fiche</button>}
        </div>
      </div>
      <p className="text-xs text-slate-500">Une fiche par pièce, avec son code LS, ses références et ses caractéristiques. Les demandes d'achat pointent sur la fiche ; une pièce introuvable crée une fiche provisoire, validée par M. Boris Anoma (ou le responsable Maintenance) avant le visa technique.</p>
      {valideur && catalogue.length > 0 && (
        <button onClick={() => lancer(onToast, "importerCatalogueArticles", {}).then((r) => r && onToast(`✅ ${r.crees} fiche(s) reprise(s) de l'ancien catalogue`))}
          className="w-full text-left rounded-xl border-2 border-dashed border-ls-blue-300 bg-ls-blue-50 px-3 py-2 text-sm text-ls-blue-900">
          <b>Reprendre l'ancien catalogue ({catalogue.length} pièce(s))</b> — une fiche par pièce encore absente, sans doublon (peut être relancé).
        </button>
      )}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code LS, référence (exacte ou partielle), désignation, marque, fournisseur…" className={`${classeChamp} pl-9`} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={famille} onChange={(e) => setFamille(e.target.value)} className={classeChamp}><option value="">Toutes les familles</option>{Object.entries(FAMILLES_PIECES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select value={statut} onChange={(e) => setStatut(e.target.value)} className={classeChamp}><option value="">Tous les états</option>{Object.entries(STATUTS_ARTICLE).map(([k, s]) => <option key={k} value={k}>{s.nom}</option>)}</Select>
      </div>
      {aValider > 0 && statut !== "a_valider" && <button onClick={() => setStatut("a_valider")} className="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">{aValider} fiche(s) à valider</button>}
      <div className="text-xs text-slate-500">{liste.length} fiche(s)</div>
      <Tableau lignes={liste.slice(0, 300)} vide={articles.length ? "Aucune fiche ne correspond." : "Aucune fiche pour l'instant."} largeurMin={640} onLigne={(a) => setOuverte(a.id)}
        colonnes={[
          { titre: "Code", rendu: (a) => <span className="font-mono text-xs">{a.code}</span> },
          { titre: "Désignation", rendu: (a) => <span className="font-bold">{a.designation}</span> },
          { titre: "Référence", rendu: (a) => <span className="font-mono text-xs">{refPrincipale(a)}{(a.references || []).length > 1 ? ` +${a.references.length - 1}` : ""}</span> },
          { titre: "Famille", rendu: (a) => FAMILLES_PIECES[a.famille] || a.famille },
          { titre: "Stock", classe: "text-right", rendu: (a) => totalStock(a, stock) || "—" },
          { titre: "État", rendu: (a) => <PastilleArticle a={a} /> },
        ]} />
      {fiche && <FicheArticle a={fiche} articles={articles} gabarits={gabarits} session={session} cfgOps={cfgOps} stock={stock} demandes={demandes} onToast={onToast} onClose={() => setOuverte(null)} onModifier={() => setEdition(fiche)} onOuvrir={setOuverte} />}
      {edition && <EditeurArticle initial={edition} articles={articles} gabarits={gabarits} session={session} cfgOps={cfgOps} onToast={onToast} onClose={(id) => { setEdition(null); if (id) setOuverte(id); }} />}
      {gab && <EditeurGabarits gabarits={gabarits} onToast={onToast} onClose={() => setGab(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Fiche article (§12)
export function FicheArticle({ a, articles = [], gabarits, session, cfgOps, stock = [], demandes = [], onToast, onClose, onModifier, onOuvrir }) {
  const [action, setAction] = useState(null);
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
    { titre: "Stock par site", tableau: { head: ["Site", "Quantité"], body: parSite.map((x) => [x.site, x.quantite]) } },
    { titre: "Achats", tableau: { head: ["Demande", "Date", "Site / matériel", "Qté", "Prix unitaire", "Fournisseur"], body: achats.slice(0, 30).map((x) => [x.demande, x.at ? new Date(x.at).toISOString().slice(0, 10) : "", `${x.site} ${x.immat}`, x.qte, x.pu, x.fournisseur]) } },
    { titre: "Journal", tableau: { head: ["Date", "Action", "Par", "Motif / changements"], body: (a.histo || []).map((h) => [new Date(h.at).toISOString().slice(0, 16).replace("T", " "), h.action, h.par?.nom, [h.motif, ...(h.changements || []).map((c) => `${c.libelle} : ${c.avant || "—"} → ${c.apres || "—"}`)].filter(Boolean).join(" · ")]) } },
  ];
  return (
    <Panneau titre={`${a.code} — ${a.designation}`} sousTitre={<span className="flex items-center gap-2 flex-wrap"><PastilleArticle a={a} />{a.creePar?.nom && <span>créée par {a.creePar.nom} le {formatDateHeure(a.creeLe)}</span>}</span>} onClose={onClose}
      actions={<button onClick={() => exporterFiche({ titre: `Fiche article ${a.code}`, sousTitre: a.designation, rubrique: "RÉFÉRENTIEL DES PIÈCES", sections, photos: (a.photos || []).map((p) => ({ url: p.url, libelle: p.libelle })), nomFichier: a.code, auteur: session.nom })}
        className="px-3 py-2 rounded-lg bg-ls-blue-700 text-white text-xs font-bold flex items-center gap-1"><Download className="w-4 h-4" /> PDF</button>}>
      {a.statut === "remplacee" && a.remplacant && <button onClick={() => onOuvrir?.(a.remplacant.id)} className="w-full text-left rounded-xl border-2 border-purple-300 bg-purple-50 p-3 text-sm text-purple-900"><b>Remplacée par {a.remplacant.code}</b> — ouvrir la fiche à jour</button>}
      {a.statut === "a_valider" && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Fiche à valider{a.provisoire ? " (provisoire, créée depuis une demande d'achat)" : ""}.</b> Une demande d'achat qui l'utilise ne peut pas recevoir le visa technique avant sa validation.
          {manques.length > 0 && <ul className="list-disc ml-5 mt-1">{manques.map((m) => <li key={m}>{m}</li>)}</ul>}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {(valideur || createur) && onModifier && <button onClick={onModifier} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold">Modifier</button>}
        {valideur && Object.entries(ACTIONS_STATUT).filter(([, x]) => x.de.includes(a.statut)).map(([k, x]) => (
          <button key={k} onClick={() => setAction(k)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${k === "valider" || k === "reactiver" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-800"}`}>{x.libelle}</button>
        ))}
        {valideur && !["remplacee"].includes(a.statut) && <button onClick={() => setAction("fusionner")} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold">Fusionner un doublon dans cette fiche</button>}
      </div>
      {(a.photos || []).length > 0 && <div className="flex flex-wrap gap-2">{a.photos.map((p, i) => <a key={i} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt="" className="w-20 h-20 object-cover rounded-lg border" /></a>)}</div>}
      {sections.map((s) => s.lignes ? (
        s.lignes.some(([, v]) => v) && <Bloc key={s.titre} titre={s.titre}>
          <dl className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
            {s.lignes.filter(([, v]) => v).map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-2 px-3 py-1.5"><dt className="text-slate-500">{k}</dt><dd className="font-medium break-words">{v}</dd></div>)}
          </dl>
        </Bloc>
      ) : (
        <Bloc key={s.titre} titre={s.titre}>
          {s.tableau.body.length ? (
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-[12px]"><thead><tr className="bg-slate-100 text-left">{s.tableau.head.map((h) => <th key={h} className="px-2 py-1.5 text-[10px] uppercase text-slate-600 whitespace-nowrap">{h}</th>)}</tr></thead>
                <tbody>{s.tableau.body.map((r, i) => <tr key={i} className={i % 2 ? "bg-slate-50/70" : ""}>{r.map((c, j) => <td key={j} className="px-2 py-1.5 border-t border-slate-100 align-top">{typeof c === "number" && s.titre === "Achats" && j === 4 ? formatF(c) : c || "—"}</td>)}</tr>)}</tbody></table>
            </div>
          ) : <p className="text-xs text-slate-500">—</p>}
        </Bloc>
      ))}
      {action && <FenetreStatut a={a} action={action} articles={articles} onToast={onToast} onClose={() => setAction(null)} />}
    </Panneau>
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
        <button onClick={() => setChoix(true)} className="w-full text-left rounded-lg border-2 border-slate-200 p-2 text-sm">
          {autre ? <><b>{autre.code}</b> — {autre.designation}</> : fusion ? "Choisir la fiche en double…" : "Choisir la fiche qui la remplace (active)…"}
        </button>
      )}
      {motifRequis && <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={envoi || (motifRequis && motif.trim().length < 4) || (besoinAutre && !autre)} onClick={go} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Confirmer"}</button>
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
      {provisoire && <p className="text-xs text-slate-600">La fiche est créée « à valider » ; la demande d'achat peut être soumise, mais M. Boris Anoma (ou le responsable Maintenance) devra la valider avant son visa.</p>}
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
        <button onClick={() => maj({ references: [...a.references, { type: "fournisseur", valeur: "", marque: "", fournisseur: "" }] })} className="text-xs font-bold text-ls-blue-700">+ Autre référence (ancienne, fournisseur, compatible)</button>
      </Bloc>
      {doublons.length > 0 && (
        <div className={`rounded-xl border-2 p-3 text-sm ${fortes.length ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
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
        <button onClick={() => maj({ libres: [...(a.libres || []), { libelle: "", valeur: "" }] })} className="text-xs font-bold text-ls-blue-700">+ Autre caractéristique</button>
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
          {(a.photos || []).map((p, i) => <span key={i} className="relative"><img src={p.url} alt="" className="w-16 h-16 object-cover rounded-lg border" /><button onClick={() => maj({ photos: a.photos.filter((_, j) => j !== i) })} className="absolute -top-1 -right-1 bg-white rounded-full text-red-600"><X className="w-4 h-4" /></button></span>)}
          <label className="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"><Camera className="w-4 h-4" /> {photoEnCours ? "Envoi…" : "Ajouter une photo"}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && ajouterPhoto(e.target.files[0])} /></label>
        </div>
      </Bloc>
      {motifRequis && <Champ label="Motif de la modification (fiche validée)" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      {manques.length > 0 && <p className="text-xs text-amber-800">Pour être validée : {manques.join(" ")}</p>}
      {pb.length > 0 && <p className="text-xs text-red-700">{pb[0]}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button disabled={envoi || pb.length > 0 || (fortes.length > 0 && !different) || (motifRequis && motif.trim().length < 4)} onClick={() => enregistrer(false)}
          className={`py-3 rounded-lg font-bold text-sm disabled:opacity-50 ${valideur ? "bg-slate-100 text-slate-800" : "bg-ls-blue-700 text-white col-span-2"}`}>{envoi ? "Envoi…" : existant ? "Enregistrer" : "Enregistrer (à valider)"}</button>
        {valideur && <button disabled={envoi || pb.length > 0 || manques.length > 0 || (fortes.length > 0 && !different) || (motifRequis && motif.trim().length < 4)} onClick={() => enregistrer(true)}
          className="py-3 rounded-lg bg-emerald-600 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1"><Check className="w-4 h-4" /> Enregistrer et valider</button>}
      </div>
    </Panneau>
  );
}

// ---------------------------------------------------------------- Choix d'une fiche (ligne de demande, remplacement)
export function ChoixArticle({ articles = [], titre = "Choisir une pièce du référentiel", stock = [], onChoisir, onClose, onIntrouvable, rechercheInitiale = "" }) {
  const [q, setQ] = useState(rechercheInitiale);
  const res = rechercherArticles(articles.filter((a) => a.statut !== "obsolete" || q), q).slice(0, 60);
  return (
    <Panneau titre={titre} onClose={onClose}>
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code LS, référence, désignation, marque…" className={`${classeChamp} pl-9`} />
      </div>
      <div className="divide-y divide-slate-100">
        {res.map((a) => {
          const st = totalStock(a, stock);
          const bloque = ["remplacee", "suspendue", "obsolete"].includes(a.statut);
          return (
            <button key={a.id} onClick={() => !bloque && onChoisir(a)} className={`w-full text-left py-2 flex gap-2 items-center ${bloque ? "opacity-60" : "hover:bg-ls-blue-50"}`}>
              {a.photos?.[0] ? <img src={a.photos[0].url} alt="" className="w-10 h-10 object-cover rounded" /> : <div className="w-10 h-10 rounded bg-slate-100" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold truncate">{a.designation}</div>
                <div className="text-[11px] text-slate-500 truncate font-mono">{a.code} · {refPrincipale(a) || "sans référence"}{(a.marques || []).length ? ` · ${a.marques.join(", ")}` : ""}</div>
                {a.statut === "remplacee" && <div className="text-[11px] text-purple-800 font-bold">Remplacée par {a.remplacant?.code} : choisir la fiche à jour</div>}
              </div>
              <div className="text-right shrink-0"><PastilleArticle a={a} />{st > 0 && <div className="text-[11px] text-emerald-700 font-bold mt-0.5">📦 {st} en stock</div>}</div>
            </button>
          );
        })}
        {!res.length && <p className="text-sm text-slate-500 py-3">Aucune fiche ne correspond.</p>}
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
        <div key={k} className="rounded-xl border border-slate-200 p-2 space-y-1.5">
          <div className="flex gap-1.5 items-center">
            <input value={x.nom} onChange={(e) => setG({ ...g, [k]: { ...x, nom: e.target.value } })} className={`${classeChamp} font-bold`} />
            <button onClick={() => { const n = { ...g }; delete n[k]; setG(n); setSupprimes([...supprimes, k]); }} className="text-red-600 p-1" title="Supprimer le gabarit"><Trash2 className="w-4 h-4" /></button>
          </div>
          {x.attributs.map((at, i) => (
            <div key={i} className="grid grid-cols-[1fr_4rem_auto_auto] gap-1 items-center text-xs">
              <input value={at.libelle} onChange={(e) => majAttr(k, i, { libelle: e.target.value })} className="border rounded px-1.5 py-1" />
              <input value={at.unite} onChange={(e) => majAttr(k, i, { unite: e.target.value })} className="border rounded px-1.5 py-1" placeholder="unité" />
              <label className="flex items-center gap-1"><input type="checkbox" checked={!!at.requis} onChange={(e) => majAttr(k, i, { requis: e.target.checked })} /> requis</label>
              <button onClick={() => setG({ ...g, [k]: { ...x, attributs: x.attributs.filter((_, j) => j !== i) } })} className="text-red-600"><X className="w-3.5 h-3.5" /></button>
            </div>
          ))}
          <button onClick={() => setG({ ...g, [k]: { ...x, attributs: [...x.attributs, { cle: `c${Date.now().toString(36)}`, libelle: "", unite: "", requis: false }] } })} className="text-xs font-bold text-ls-blue-700">+ Caractéristique</button>
        </div>
      ))}
      <button onClick={() => { const k = `g${Date.now().toString(36)}`; setG({ ...g, [k]: { nom: "Nouveau gabarit", attributs: [] } }); }} className="text-sm font-bold text-ls-blue-700">+ Nouveau gabarit</button>
      <button disabled={envoi} onClick={async () => {
        setEnvoi(true);
        const payload = { ...Object.fromEntries(supprimes.map((k) => [k, null])), ...g };
        if (await lancer(onToast, "enregistrerGabaritsArticles", { gabarits: payload }, "Gabarits enregistrés")) onClose(); else setEnvoi(false);
      }} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Enregistrer les gabarits"}</button>
    </Panneau>
  );
}
