// =============================================================
// Module HSE — stocks et dotations du personnel (demande du SAF du 05/11/2026). Logique : functions/shared/hse/stocks.js ;
// écriture par commandes (functions/hse-stocks.js). Deux rubriques (EPI, équipements de vie), stock par site, valeur au
// prix moyen pondéré. Le service HSE et les deux collaboratrices RH gèrent ; le service financier et la Direction
// consultent (et le service financier est prévenu de chaque sortie).
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Download, PackagePlus, PackageMinus, Undo2, ArrowLeftRight, AlertTriangle, HardHat, BedDouble, Warehouse, History, Users, LayoutDashboard, Info } from "lucide-react";
import { Bandeau, ChiffreBandeau } from "../habillage";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { appeler, suivreUtilisateurs, suivreSitesAjoutes } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { tousLesSites } from "../../functions/shared/sites.js";
import { personnesOps } from "../../functions/shared/operations/index.js";
import {
  RUBRIQUES, ARTICLES_PROPOSES, MOTIFS_SORTIE, ETATS_SORTIE, ETATS_RETOUR, SORTES, cleArticle, libelleArticle, pmp, stockFaible, resteDotation,
  filtrerMouvements, ficheSalarie, tableauDeBord, lignesExport, mouvementsValides,
} from "../../functions/shared/hse/stocks.js";
import { Carte, Champ, Fenetre, classeChamp, telechargerCsv } from "../caisse/ui";
import Tableau, { Pastille } from "../Tableau";
import FicheActivite from "../FicheActivite";
import Select from "../Select";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const debutMois = () => `${aujourdhui().slice(0, 8)}01`;
const jour = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;
const heure = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");
const COULEUR_SORTE = {
  initial: "bg-slate-100 text-slate-700", entree: "bg-emerald-100 text-emerald-800", sortie: "bg-orange-100 text-orange-800",
  retour: "bg-sky-100 text-sky-800", transfert: "bg-violet-100 text-violet-800", annulation: "bg-red-100 text-red-700",
};
const DECISION = { a_confirmer: "À confirmer", reintegre: "Réintégré", rebut: "Rebut" };

function useDonneesHse() {
  const [stocks, setStocks] = useState(null);
  const [mouvements, setMouvements] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [personnel, setPersonnel] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => onSnapshot(collection(db, "hse_stocks"), (s) => setStocks(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { setErreur(e); setStocks([]); }), []);
  useEffect(() => onSnapshot(collection(db, "hse_mouvements"), (s) => setMouvements(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { setErreur(e); setMouvements([]); }), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const personnes = useMemo(() => personnesOps(personnel?.personnel || [], utilisateurs), [personnel, utilisateurs]);
  const sites = useMemo(() => tousLesSites(sitesAjoutes), [sitesAjoutes]);
  return { stocks, mouvements, erreur, personnes, sites };
}

/** Exécute une commande avec message de réussite ou d'erreur */
function useEnvoi(onToast) {
  const [occupe, setOccupe] = useState(false);
  const envoyer = async (type, data, message) => {
    setOccupe(true);
    try { const r = await appeler(type, data); onToast?.(message); return r || true; } catch (e) { onToast?.(e.message || String(e), "err"); return null; } finally { setOccupe(false); }
  };
  return [occupe, envoyer];
}

const BoutonValider = ({ occupe, children, onClick, disabled }) => (
  <button onClick={onClick} disabled={occupe || disabled} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm disabled:opacity-50 flex items-center justify-center gap-2">
    {occupe && <Loader2 className="w-4 h-4 animate-spin" />} {children}
  </button>
);
const SelectSite = ({ value, onChange, sites, vide = "— Choisir le site —" }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value)} className={classeChamp} recherche>
    <option value="">{vide}</option>
    {sites.map((s) => <option key={s} value={s}>{s}</option>)}
  </Select>
);
const SelectPersonne = ({ value, onChange, personnes, vide = "— Choisir dans la liste du personnel —" }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value)} className={classeChamp} recherche>
    <option value="">{vide}</option>
    {personnes.map((p) => <option key={p.cle} value={p.cle}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
  </Select>
);

// ---------------------------------------------------------------- Entrée en stock (et stock initial)
function FormEntree({ rubrique, stocks, sites, onToast }) {
  const vide = { initial: false, site: "", date: aujourdhui(), article: "", designation: "", taille: "", quantite: "", prixUnitaire: "", fournisseur: "", facture: "", numDemande: "", observations: "" };
  const [f, setF] = useState(vide);
  const [occupe, envoyer] = useEnvoi(onToast);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const connus = useMemo(() => {
    const m = new Map();
    for (const s of stocks.filter((x) => x.rubrique === rubrique)) m.set(s.cle, { designation: s.designation, taille: s.taille || "" });
    for (const d of ARTICLES_PROPOSES[rubrique]) { const c = cleArticle(rubrique, d, ""); if (!m.has(c)) m.set(c, { designation: d, taille: "" }); }
    return [...m.entries()].map(([cle, a]) => ({ cle, ...a })).sort((a, b) => libelleArticle(a).localeCompare(libelleArticle(b)));
  }, [stocks, rubrique]);
  const choisir = (cle) => {
    const a = connus.find((x) => x.cle === cle);
    setF((x) => ({ ...x, article: cle, designation: a ? a.designation : "", taille: a ? a.taille : "" }));
  };
  const montant = (Number(f.quantite) || 0) * (Number(f.prixUnitaire) || 0);
  const valider = async () => {
    const r = await envoyer("enregistrerMouvementHse", { sorte: f.initial ? "initial" : "entree", rubrique, site: f.site, date: f.date, designation: f.designation, taille: f.taille,
      quantite: Number(f.quantite), prixUnitaire: Number(f.prixUnitaire), fournisseur: f.fournisseur, facture: f.facture, numDemande: f.numDemande, observations: f.observations },
    f.initial ? "Stock initial enregistré." : "Entrée en stock enregistrée.");
    if (r) setF({ ...vide, site: f.site, date: f.date, fournisseur: f.fournisseur, facture: f.facture });
  };
  return (
    <Carte titre={`Entrée en stock — ${RUBRIQUES[rubrique].court}`}>
      <label className="flex items-center gap-2 text-sm font-bold text-slate-700 rounded-xl border-2 border-slate-200 px-3 py-2">
        <input type="checkbox" checked={f.initial} onChange={(e) => set("initial", e.target.checked)} className="w-4 h-4" />
        Stock initial (inventaire de départ, sans facture)
      </label>
      <div className="grid sm:grid-cols-2 gap-3">
        <Champ label="Site" requis><SelectSite value={f.site} onChange={(v) => set("site", v)} sites={sites} /></Champ>
        <Champ label="Date d'entrée" requis><input type="date" value={f.date} max={aujourdhui()} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
      </div>
      <Champ label="Article" requis>
        <Select value={f.article} onChange={(e) => (e.target.value === "nouveau" ? setF((x) => ({ ...x, article: "nouveau", designation: "", taille: "" })) : choisir(e.target.value))} className={classeChamp} recherche>
          <option value="">— Choisir l'article —</option>
          <option value="nouveau">＋ Nouvel article</option>
          {connus.map((a) => <option key={a.cle} value={a.cle}>{libelleArticle(a)}</option>)}
        </Select>
      </Champ>
      {f.article && (
        <div className="grid sm:grid-cols-2 gap-3">
          <Champ label="Désignation" requis><input value={f.designation} onChange={(e) => set("designation", e.target.value)} disabled={f.article !== "nouveau"} placeholder={RUBRIQUES[rubrique].exemples} className={classeChamp} /></Champ>
          <Champ label={rubrique === "epi" ? "Taille ou pointure" : "Taille / dimension"}><input value={f.taille} onChange={(e) => set("taille", e.target.value)} placeholder="Ex. 42, L, 2 places" className={classeChamp} /></Champ>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Champ label="Quantité reçue" requis><input type="number" min="1" inputMode="numeric" value={f.quantite} onChange={(e) => set("quantite", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Prix d'achat unitaire (F)" requis><input type="number" min="0" inputMode="numeric" value={f.prixUnitaire} onChange={(e) => set("prixUnitaire", e.target.value)} className={classeChamp} /></Champ>
      </div>
      <p className="text-sm rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2 flex justify-between"><span>Montant total</span><b className="text-ls-blue-800">{fcfa(montant)}</b></p>
      <div className="grid sm:grid-cols-2 gap-3">
        <Champ label="Fournisseur" requis={!f.initial}><input value={f.fournisseur} onChange={(e) => set("fournisseur", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Référence facture ou bon d'achat" requis={!f.initial}><input value={f.facture} onChange={(e) => set("facture", e.target.value)} className={classeChamp} /></Champ>
      </div>
      <Champ label="N° de la demande Caisse (facultatif)"><input value={f.numDemande} onChange={(e) => set("numDemande", e.target.value)} placeholder="LS-2611-…" className={classeChamp} /></Champ>
      <Champ label="Observations"><textarea value={f.observations} onChange={(e) => set("observations", e.target.value)} rows={2} className={classeChamp} /></Champ>
      <p className="text-[11px] text-slate-500">Une entrée n'est pas un décaissement : l'achat se paie par une demande de paiement HSE dans la Caisse (onglet Demandes).</p>
      <BoutonValider occupe={occupe} onClick={valider}><PackagePlus className="w-4 h-4" /> Enregistrer l'entrée</BoutonValider>
    </Carte>
  );
}

/** Articles disponibles sur un site (rubrique) */
const disponibles = (stocks, site, rubrique) => stocks.filter((s) => s.site === site && s.rubrique === rubrique && (s.quantite || 0) > 0)
  .sort((a, b) => libelleArticle(a).localeCompare(libelleArticle(b)));
const SelectArticle = ({ value, onChange, liste }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value)} className={classeChamp} recherche>
    <option value="">{liste.length ? "— Choisir l'article —" : "— Aucun article en stock sur ce site —"}</option>
    {liste.map((s) => <option key={s.id} value={s.id}>{libelleArticle(s)} · {s.quantite} en stock</option>)}
  </Select>
);

// ---------------------------------------------------------------- Sortie / dotation
function FormSortie({ rubrique, stocks, mouvements, sites, personnes, session, onToast }) {
  const vide = { site: "", date: aujourdhui(), stock: "", quantite: "1", beneficiaire: "", motif: "", etat: "neuf", observations: "", reception: false };
  const [f, setF] = useState(vide);
  const [occupe, envoyer] = useEnvoi(onToast);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const liste = disponibles(stocks, f.site, rubrique);
  const st = stocks.find((s) => s.id === f.stock);
  const p = personnes.find((x) => x.cle === f.beneficiaire);
  const precedentes = useMemo(() => (f.beneficiaire ? ficheSalarie(mouvements, f.beneficiaire).dotations.filter((d) => !st || d.cle === st.cle) : []), [mouvements, f.beneficiaire, st]);
  const valider = async () => {
    if (!st) { onToast?.("Choisir l'article.", "err"); return; }
    const r = await envoyer("enregistrerMouvementHse", { sorte: "sortie", rubrique, site: f.site, date: f.date, designation: st.designation, taille: st.taille || "",
      quantite: Number(f.quantite), beneficiaireCle: f.beneficiaire, motif: rubrique === "epi" ? f.motif : "", etat: rubrique === "vie" ? f.etat : "",
      observations: f.observations, receptionConfirmee: f.reception }, "Sortie enregistrée : le service financier est prévenu.");
    if (r) setF({ ...vide, site: f.site, date: f.date });
  };
  return (
    <Carte titre={`${rubrique === "epi" ? "Sortie de stock / dotation" : "Sortie / attribution au personnel"} — ${RUBRIQUES[rubrique].court}`}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Champ label="Site" requis><SelectSite value={f.site} onChange={(v) => setF((x) => ({ ...x, site: v, stock: "" }))} sites={sites} /></Champ>
        <Champ label="Date" requis><input type="date" value={f.date} max={aujourdhui()} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
      </div>
      {f.site && <Champ label="Article" requis><SelectArticle value={f.stock} onChange={(v) => set("stock", v)} liste={liste} /></Champ>}
      <Champ label={`Quantité remise${st ? ` (${st.quantite} disponible${st.quantite > 1 ? "s" : ""})` : ""}`} requis>
        <input type="number" min="1" max={st?.quantite || undefined} inputMode="numeric" value={f.quantite} onChange={(e) => set("quantite", e.target.value)} className={classeChamp} />
      </Champ>
      {st && Number(f.quantite) > st.quantite && <p className="text-xs font-bold text-red-700">Impossible de sortir plus que le stock disponible du site.</p>}
      <Champ label="Bénéficiaire (chauffeur ou salarié)" requis><SelectPersonne value={f.beneficiaire} onChange={(v) => set("beneficiaire", v)} personnes={personnes} /></Champ>
      {p && <p className="text-xs text-slate-600">Fonction : <b>{p.poste || "—"}</b>{p.categorie ? ` · ${p.categorie}` : ""}. Le matricule RH est repris automatiquement.</p>}
      {precedentes.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
          <b>Dotations précédentes{st ? ` de cet article` : ""} :</b>
          {precedentes.slice(0, 5).map((d) => <div key={d.id}>{jour(d.date)} · {libelleArticle(d)} × {d.quantite} · {d.situation}{d.motif ? ` · ${MOTIFS_SORTIE[d.motif]}` : ""}</div>)}
        </div>
      )}
      {rubrique === "epi" ? (
        <Champ label="Motif" requis>
          <Select value={f.motif} onChange={(e) => set("motif", e.target.value)} className={classeChamp}>
            <option value="">— Choisir —</option>
            {Object.entries(MOTIFS_SORTIE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Champ>
      ) : (
        <Champ label="État du matériel remis" requis>
          <Select value={f.etat} onChange={(e) => set("etat", e.target.value)} className={classeChamp}>
            {Object.entries(ETATS_SORTIE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Champ>
      )}
      <Champ label="Observations"><textarea value={f.observations} onChange={(e) => set("observations", e.target.value)} rows={2} className={classeChamp} /></Champ>
      <p className="text-xs text-slate-600">Agent qui remet le matériel : <b>{session.nom}</b></p>
      <label className="flex items-center gap-2 text-sm font-bold text-slate-700 rounded-xl border-2 border-slate-200 px-3 py-2">
        <input type="checkbox" checked={f.reception} onChange={(e) => set("reception", e.target.checked)} className="w-4 h-4" />
        Le bénéficiaire confirme la réception
      </label>
      {st && Number(f.quantite) > 0 && <p className="text-xs text-slate-600">Valeur estimée : <b>{fcfa(pmp(st) * Number(f.quantite))}</b> (prix moyen du stock du site). Pas de nouveau décaissement.</p>}
      <BoutonValider occupe={occupe} onClick={valider} disabled={st && Number(f.quantite) > st.quantite}><PackageMinus className="w-4 h-4" /> Enregistrer la sortie</BoutonValider>
    </Carte>
  );
}

// ---------------------------------------------------------------- Retour de matériel
function FormRetour({ rubrique, mouvements, sites, session, onToast }) {
  const vide = { beneficiaire: "", sortieId: "", quantite: "1", etat: "", site: "", date: aujourdhui(), observations: "" };
  const [f, setF] = useState(vide);
  const [occupe, envoyer] = useEnvoi(onToast);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const enCours = useMemo(() => mouvementsValides(mouvements).filter((m) => m.sorte === "sortie" && m.rubrique === rubrique && resteDotation(m) > 0), [mouvements, rubrique]);
  const detenteurs = useMemo(() => {
    const m = new Map();
    for (const s of enCours) if (!m.has(s.beneficiaire?.cle)) m.set(s.beneficiaire?.cle, s.beneficiaire);
    return [...m.values()].filter(Boolean).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [enCours]);
  const dotations = enCours.filter((s) => s.beneficiaire?.cle === f.beneficiaire);
  const sortie = dotations.find((s) => s.id === f.sortieId);
  const valider = async () => {
    const r = await envoyer("enregistrerMouvementHse", { sorte: "retour", sortieId: f.sortieId, quantite: Number(f.quantite), etat: f.etat, site: f.site || sortie?.site, date: f.date, observations: f.observations },
      f.etat === "bon" ? "Retour enregistré : à confirmer réutilisable avant de revenir en stock." : "Retour enregistré et mis au rebut.");
    if (r) setF(vide);
  };
  return (
    <Carte titre={`Retour de matériel — ${RUBRIQUES[rubrique].court}`}>
      <Champ label="Salarié" requis><SelectPersonne value={f.beneficiaire} onChange={(v) => setF((x) => ({ ...x, beneficiaire: v, sortieId: "" }))} personnes={detenteurs} vide={detenteurs.length ? "— Choisir le salarié —" : "— Aucune dotation en cours —"} /></Champ>
      {f.beneficiaire && (
        <Champ label="Matériel restitué" requis>
          <Select value={f.sortieId} onChange={(e) => { const s = dotations.find((x) => x.id === e.target.value); setF((x) => ({ ...x, sortieId: e.target.value, site: s?.site || "" })); }} className={classeChamp} recherche>
            <option value="">— Choisir la dotation —</option>
            {dotations.map((s) => <option key={s.id} value={s.id}>{libelleArticle(s)} · remis le {jour(s.date)} à {s.site} · {resteDotation(s)} détenu(s)</option>)}
          </Select>
        </Champ>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Champ label="Quantité" requis><input type="number" min="1" max={sortie ? resteDotation(sortie) : undefined} value={f.quantite} onChange={(e) => set("quantite", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Date" requis><input type="date" value={f.date} max={aujourdhui()} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
      </div>
      <Champ label="État au retour" requis>
        <Select value={f.etat} onChange={(e) => set("etat", e.target.value)} className={classeChamp}>
          <option value="">— Choisir —</option>
          {Object.entries(ETATS_RETOUR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Champ>
      {sortie && <Champ label="Site de retour" requis><SelectSite value={f.site} onChange={(v) => set("site", v)} sites={sites} /></Champ>}
      <Champ label="Observations"><textarea value={f.observations} onChange={(e) => set("observations", e.target.value)} rows={2} className={classeChamp} /></Champ>
      <p className="text-xs text-slate-600">Agent réceptionnaire : <b>{session.nom}</b>. Le matériel ne revient dans le stock disponible qu'après confirmation qu'il est réutilisable (état « Bon ») ; usé ou endommagé, il est mis au rebut.</p>
      <BoutonValider occupe={occupe} onClick={valider}><Undo2 className="w-4 h-4" /> Enregistrer le retour</BoutonValider>
    </Carte>
  );
}

// ---------------------------------------------------------------- Transfert entre sites
function FormTransfert({ rubrique, stocks, sites, onToast }) {
  const vide = { site: "", stock: "", quantite: "", siteDestination: "", date: aujourdhui(), observations: "" };
  const [f, setF] = useState(vide);
  const [occupe, envoyer] = useEnvoi(onToast);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const st = stocks.find((s) => s.id === f.stock);
  const valider = async () => {
    if (!st) { onToast?.("Choisir l'article.", "err"); return; }
    const r = await envoyer("enregistrerMouvementHse", { sorte: "transfert", rubrique, site: f.site, siteDestination: f.siteDestination, date: f.date, designation: st.designation, taille: st.taille || "",
      quantite: Number(f.quantite), observations: f.observations }, "Transfert enregistré.");
    if (r) setF(vide);
  };
  return (
    <Carte titre={`Transfert entre sites — ${RUBRIQUES[rubrique].court}`}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Champ label="Site d'origine" requis><SelectSite value={f.site} onChange={(v) => setF((x) => ({ ...x, site: v, stock: "" }))} sites={sites} /></Champ>
        <Champ label="Site de destination" requis><SelectSite value={f.siteDestination} onChange={(v) => set("siteDestination", v)} sites={sites.filter((s) => s !== f.site)} /></Champ>
      </div>
      {f.site && <Champ label="Article" requis><SelectArticle value={f.stock} onChange={(v) => set("stock", v)} liste={disponibles(stocks, f.site, rubrique)} /></Champ>}
      <div className="grid grid-cols-2 gap-3">
        <Champ label="Quantité" requis><input type="number" min="1" max={st?.quantite || undefined} value={f.quantite} onChange={(e) => set("quantite", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Date" requis><input type="date" value={f.date} max={aujourdhui()} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
      </div>
      <Champ label="Observations"><textarea value={f.observations} onChange={(e) => set("observations", e.target.value)} rows={2} className={classeChamp} /></Champ>
      <BoutonValider occupe={occupe} onClick={valider}><ArrowLeftRight className="w-4 h-4" /> Enregistrer le transfert</BoutonValider>
    </Carte>
  );
}

// ---------------------------------------------------------------- État du stock
function EtatStock({ rubrique, stocks, mouvements, sites, gere, onToast }) {
  const [site, setSite] = useState("");
  const [seuil, setSeuil] = useState(null);
  const [occupe, envoyer] = useEnvoi(onToast);
  const liste = stocks.filter((s) => s.rubrique === rubrique && (!site || s.site === site))
    .sort((a, b) => a.site.localeCompare(b.site) || libelleArticle(a).localeCompare(libelleArticle(b)));
  const aConfirmer = mouvementsValides(mouvements).filter((m) => m.sorte === "retour" && m.rubrique === rubrique && m.decision === "a_confirmer");
  const total = liste.reduce((t, s) => t + (s.valeur || 0), 0);
  const exporter = () => telechargerCsv(`stock-${rubrique}-${aujourdhui()}.csv`, [
    ["Site", "Article", "Taille", "Stock initial", "Entrées", "Sorties", "Transferts reçus", "Transferts envoyés", "Retours réintégrés", "Rebuts", "Stock restant", "Prix moyen (F)", "Valeur (F)", "Seuil", "Alerte"],
    ...liste.map((s) => [s.site, s.designation, s.taille || "", s.initial || 0, s.entrees || 0, s.sorties || 0, s.transfertsEntrants || 0, s.transfertsSortants || 0, s.retours || 0, s.rebuts || 0,
      s.quantite || 0, pmp(s), Math.round(s.valeur || 0), s.seuil ?? "", stockFaible(s) ? "Stock faible" : ""]),
  ]);
  return (
    <div className="space-y-3">
      {aConfirmer.length > 0 && (
        <Carte titre={`Retours à confirmer (${aConfirmer.length})`}>
          {aConfirmer.map((r) => (
            <div key={r.id} className="rounded-2xl border border-sky-200 border-l-[5px] border-l-sky-500 bg-sky-50 p-3 text-sm space-y-2">
              <div><b>{libelleArticle(r)}</b> × {r.quantite} · rendu par {r.beneficiaire?.nom} le {jour(r.date)} à {r.site}{r.observations ? ` · ${r.observations}` : ""}</div>
              {gere && (
                <div className="flex gap-2">
                  <button disabled={occupe} onClick={() => envoyer("deciderRetourHse", { id: r.id, decision: "reintegre" }, "Matériel réintégré au stock.")} className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-bold shadow-sm">Réutilisable : réintégrer</button>
                  <button disabled={occupe} onClick={() => envoyer("deciderRetourHse", { id: r.id, decision: "rebut" }, "Matériel mis au rebut.")} className="flex-1 py-2.5 rounded-xl bg-white border-2 border-slate-200 text-slate-800 text-xs font-bold">Mettre au rebut</button>
                </div>
              )}
            </div>
          ))}
        </Carte>
      )}
      <Carte titre={`État du stock — ${RUBRIQUES[rubrique].court}`}>
        <div className="flex gap-2 items-end">
          <div className="flex-1"><SelectSite value={site} onChange={setSite} sites={sites} vide="Tous les sites" /></div>
          <button onClick={exporter} className="px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white shadow-sm text-sm font-bold text-ls-blue-700 flex items-center gap-1"><Download className="w-4 h-4" /> Excel</button>
        </div>
        <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white px-3 py-2.5 flex items-center justify-between gap-2 shadow-sm">
          <span className="text-[11px] font-bold uppercase text-white/80">Valeur du stock restant</span><b className="text-lg whitespace-nowrap">{fcfa(total)}</b>
        </div>
        <Tableau lignes={liste} cle={(s) => s.id} vide="Aucun article en stock : enregistrez une entrée ou le stock initial." largeurMin={760}
          onLigne={gere ? (s) => setSeuil({ id: s.id, libelle: `${libelleArticle(s)} · ${s.site}`, valeur: String(s.seuil ?? 2) }) : undefined}
          colonnes={[
            { titre: "Article · site", rendu: (s) => <><b>{libelleArticle(s)}</b><div className="text-[11px] text-slate-500">{s.site}</div></> },
            { titre: "Initial", classe: "text-right", rendu: (s) => s.initial || 0 },
            { titre: "Entrées", classe: "text-right", rendu: (s) => (s.entrees || 0) + (s.transfertsEntrants || 0) + (s.retours || 0) },
            { titre: "Sorties", classe: "text-right", rendu: (s) => (s.sorties || 0) + (s.transfertsSortants || 0) },
            { titre: "Restant", classe: "text-right", rendu: (s) => <span className={`inline-block min-w-[2rem] text-center rounded-full font-black px-2 ${stockFaible(s) ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{s.quantite || 0}</span> },
            { titre: "Prix moyen", classe: "text-right", rendu: (s) => fcfa(pmp(s)) },
            { titre: "Valeur", classe: "text-right", rendu: (s) => <b>{fcfa(s.valeur)}</b> },
            { titre: "Alerte", rendu: (s) => (stockFaible(s) ? <Pastille classe="bg-red-100 text-red-700">Stock faible (≤ {s.seuil ?? 2})</Pastille> : <span className="text-[11px] text-slate-400">seuil {s.seuil ?? 2}</span>) },
          ]} />
        <p className="text-[11px] text-slate-500">Entrées = achats + transferts reçus + retours réintégrés ; sorties = dotations + transferts envoyés.{gere ? " Touchez une ligne pour régler le seuil d'alerte." : ""}</p>
      </Carte>
      {seuil && (
        <Fenetre titre="Seuil d'alerte" onClose={() => setSeuil(null)}>
          <p className="text-sm">{seuil.libelle}</p>
          <Champ label="Alerte quand le stock restant est inférieur ou égal à"><input type="number" min="0" value={seuil.valeur} onChange={(e) => setSeuil({ ...seuil, valeur: e.target.value })} className={classeChamp} /></Champ>
          <BoutonValider occupe={occupe} onClick={async () => { if (await envoyer("reglerSeuilHse", { id: seuil.id, seuil: Number(seuil.valeur) }, "Seuil enregistré.")) setSeuil(null); }}>Enregistrer</BoutonValider>
        </Fenetre>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Détail d'un mouvement (réception, correction)
function DetailMouvement({ m, gere, onClose, onToast }) {
  const [motif, setMotif] = useState("");
  const [occupe, envoyer] = useEnvoi(onToast);
  const ligne = (l, v) => (v || v === 0 ? <div className="flex justify-between gap-3 text-sm"><span className="text-slate-500">{l}</span><span className="text-right font-bold">{v}</span></div> : null);
  return (
    <Fenetre titre={SORTES[m.sorte]} onClose={onClose}>
      {m.annule && <p className="text-xs rounded-xl bg-red-50 border border-red-200 text-red-800 p-2">Corrigé le {heure(m.annule.at)} par {m.annule.par?.nom} : {m.annule.motif}</p>}
      <div className="space-y-1 rounded-2xl border border-slate-200 bg-white p-3">
        {ligne("Date", jour(m.date))}
        {ligne("Article", libelleArticle(m))}
        {ligne("Rubrique", RUBRIQUES[m.rubrique]?.court)}
        {ligne("Site", m.siteDestination ? `${m.site} → ${m.siteDestination}` : m.site)}
        {ligne("Quantité", m.quantite)}
        {ligne("Prix unitaire", m.prixUnitaire != null ? fcfa(m.prixUnitaire) : "")}
        {ligne("Valeur", m.montant != null ? fcfa(m.montant) : "")}
        {ligne("Fournisseur", m.fournisseur)}
        {ligne("Facture / bon", m.facture)}
        {ligne("N° demande Caisse", m.numDemande)}
        {ligne("Bénéficiaire", m.beneficiaire ? `${m.beneficiaire.nom}${m.beneficiaire.matricule ? ` (${m.beneficiaire.matricule})` : ""}` : "")}
        {ligne("Fonction", m.beneficiaire?.poste)}
        {ligne("Motif", MOTIFS_SORTIE[m.motif])}
        {ligne("État", ETATS_SORTIE[m.etat] || ETATS_RETOUR[m.etat])}
        {ligne("Décision", DECISION[m.decision])}
        {m.sorte === "sortie" && ligne("Réception", m.receptionConfirmee ? `Confirmée${m.receptionLe ? ` le ${heure(m.receptionLe)}` : ""}` : "Non confirmée")}
        {m.sorte === "sortie" && ligne("Restitué", m.retourne || 0)}
        {ligne("Observations", m.observations)}
        {ligne("Enregistré par", `${m.par?.nom || "—"} · ${heure(m.at)}`)}
      </div>
      {(m.histo || []).length > 0 && (
        <div className="text-[11px] text-slate-500 border-t pt-2 space-y-0.5">
          {m.histo.map((h, i) => <div key={i}>{heure(h.at)} · {h.par?.nom} · {h.action}{h.texte ? ` : ${h.texte}` : ""}</div>)}
        </div>
      )}
      {gere && !m.annule && m.sorte === "sortie" && !m.receptionConfirmee && (
        <BoutonValider occupe={occupe} onClick={async () => { if (await envoyer("confirmerReceptionHse", { id: m.id }, "Réception confirmée.")) onClose(); }}>Le bénéficiaire confirme la réception</BoutonValider>
      )}
      {gere && !m.annule && m.sorte !== "annulation" && (
        <div className="border-t pt-3 space-y-2">
          <Champ label="Corriger ce mouvement (motif)"><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. quantité saisie par erreur" className={classeChamp} /></Champ>
          <button disabled={occupe || motif.trim().length < 4} onClick={async () => { if (await envoyer("corrigerMouvementHse", { id: m.id, motif }, "Correction enregistrée (le mouvement reste dans l'historique).")) onClose(); }}
            className="w-full py-2.5 rounded-xl border-2 border-red-200 text-red-700 font-bold text-sm disabled:opacity-50">Corriger (annule l'effet sur le stock, avec trace)</button>
        </div>
      )}
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Historique
function Historique({ rubrique, mouvements, sites, personnes, gere, onToast }) {
  const [f, setF] = useState({ du: "", au: "", site: "", sorte: "", beneficiaire: "", texte: "" });
  const [ouvert, setOuvert] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const liste = filtrerMouvements(mouvements, { ...f, rubrique });
  const m = ouvert && mouvements.find((x) => x.id === ouvert);
  return (
    <Carte titre={`Historique des mouvements — ${RUBRIQUES[rubrique].court} (${liste.length})`}>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Du"><input type="date" value={f.du} onChange={(e) => set("du", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Au"><input type="date" value={f.au} onChange={(e) => set("au", e.target.value)} className={classeChamp} /></Champ>
        <SelectSite value={f.site} onChange={(v) => set("site", v)} sites={sites} vide="Tous les sites" />
        <Select value={f.sorte} onChange={(e) => set("sorte", e.target.value)} className={classeChamp}>
          <option value="">Tous les mouvements</option>
          {Object.entries(SORTES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <div className="col-span-2"><SelectPersonne value={f.beneficiaire} onChange={(v) => set("beneficiaire", v)} personnes={personnes} vide="Tous les salariés" /></div>
        <input value={f.texte} onChange={(e) => set("texte", e.target.value)} placeholder="Rechercher (article, fournisseur, facture, agent…)" className={`${classeChamp} col-span-2`} />
      </div>
      <button onClick={() => telechargerCsv(`mouvements-hse-${rubrique}-${aujourdhui()}.csv`, lignesExport(liste))} className="w-full py-2.5 rounded-xl border-2 border-slate-200 bg-white shadow-sm text-sm font-bold text-ls-blue-700 flex items-center justify-center gap-1">
        <Download className="w-4 h-4" /> Exporter en Excel
      </button>
      <Tableau lignes={liste} cle={(x) => x.id} vide="Aucun mouvement." largeurMin={680} onLigne={(x) => setOuvert(x.id)}
        classeLigne={(x) => (x.annule ? "opacity-50 line-through" : "")}
        colonnes={[
          { titre: "Date", rendu: (x) => jour(x.date) },
          { titre: "Mouvement", rendu: (x) => <Pastille classe={COULEUR_SORTE[x.sorte]}>{SORTES[x.sorte]}</Pastille> },
          { titre: "Article · site", rendu: (x) => <>{libelleArticle(x)}<div className="text-[11px] text-slate-500">{x.siteDestination ? `${x.site} → ${x.siteDestination}` : x.site}</div></> },
          { titre: "Qté", classe: "text-right", rendu: (x) => x.quantite },
          { titre: "Valeur", classe: "text-right", rendu: (x) => (x.montant != null ? fcfa(x.montant) : "—") },
          { titre: "Bénéficiaire · agent", rendu: (x) => <>{x.beneficiaire?.nom || x.fournisseur || "—"}<div className="text-[11px] text-slate-500">{x.par?.nom}{x.decision ? ` · ${DECISION[x.decision]}` : ""}</div></> },
        ]} />
      {m && <DetailMouvement m={m} gere={gere} onClose={() => setOuvert(null)} onToast={onToast} />}
    </Carte>
  );
}

// ---------------------------------------------------------------- Dotations par salarié
function DotationsSalarie({ mouvements, personnes }) {
  const [cle, setCle] = useState("");
  const [ouverte, setOuverte] = useState(null);
  const avecDotations = useMemo(() => new Set(mouvementsValides(mouvements).filter((m) => m.sorte === "sortie").map((m) => m.beneficiaire?.cle)), [mouvements]);
  const fiche = cle ? ficheSalarie(mouvements, cle) : null;
  const p = personnes.find((x) => x.cle === cle) || fiche?.dotations[0]?.beneficiaire;
  return (
    <Carte titre="Dotations par salarié">
      <SelectPersonne value={cle} onChange={setCle} personnes={personnes.map((x) => ({ ...x, nom: avecDotations.has(x.cle) ? `${x.nom} ●` : x.nom }))} vide="— Rechercher un salarié —" />
      <p className="text-[11px] text-slate-500">● : salarié ayant déjà reçu une dotation.</p>
      {fiche && (
        <>
          <Bandeau className="!p-3">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-full bg-white/15 border border-white/20 text-sm font-black flex items-center justify-center shrink-0">{String(p?.nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>
              <div className="min-w-0"><div className="font-black leading-tight break-words">{p?.nom}</div><div className="text-xs text-white/80">{[p?.poste, fiche.dotations[0]?.beneficiaire?.matricule ? `matricule ${fiche.dotations[0].beneficiaire.matricule}` : ""].filter(Boolean).join(" · ")}</div></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ChiffreBandeau libelle="Valeur reçue" valeur={fcfa(fiche.valeurTotale)} />
              <ChiffreBandeau libelle="Valeur détenue" valeur={fcfa(fiche.valeurDetenue)} accent />
            </div>
          </Bandeau>
          <Tableau lignes={fiche.dotations} cle={(d) => d.id} vide="Aucune dotation pour ce salarié." largeurMin={560} onLigne={setOuverte}
            colonnes={[
              { titre: "Matériel", rendu: (d) => <><b>{libelleArticle(d)}</b><div className="text-[11px] text-slate-500">{jour(d.date)} · {d.site}{d.motif ? ` · ${MOTIFS_SORTIE[d.motif]}` : ""}</div></> },
              { titre: "Quantité", classe: "text-right", rendu: (d) => d.quantite },
              { titre: "Valeur", classe: "text-right", rendu: (d) => fcfa(d.montant) },
              { titre: "Situation", rendu: (d) => <Pastille classe={d.situation.startsWith("En dotation") ? "bg-sky-100 text-sky-800" : d.situation === "Restitué" ? "bg-slate-100 text-slate-600" : "bg-emerald-100 text-emerald-800"}>{d.situation}</Pastille> },
            ]} />
          {fiche.retours.length > 0 && (
            <div className="text-xs text-slate-600 space-y-0.5 rounded-xl bg-slate-50 border border-slate-200 p-2.5">
              <b>Retours :</b>
              {fiche.retours.map((r) => <div key={r.id}>{jour(r.date)} · {libelleArticle(r)} × {r.quantite} · {ETATS_RETOUR[r.etat]} · {DECISION[r.decision]}</div>)}
            </div>
          )}
          {ouverte && <FicheActivite onClose={() => setOuverte(null)} fiche={{
            titre: `Dotation — ${libelleArticle(ouverte)}`, sousTitre: `${p?.nom || ""} · ${jour(ouverte.date)}`, rubrique: "DOTATION HSE", nomFichier: `dotation-${ouverte.id}`,
            sections: [
              { titre: "Dotation", lignes: [["Matériel", libelleArticle(ouverte)], ["Date", jour(ouverte.date)], ["Site", ouverte.site], ["Motif", MOTIFS_SORTIE[ouverte.motif] || ouverte.motif],
                ["Quantité", ouverte.quantite], ["Valeur", fcfa(ouverte.montant)], ["Situation", ouverte.situation], ["Remis par", ouverte.par?.nom]] },
              { titre: "Bénéficiaire", lignes: [["Nom", ouverte.beneficiaire?.nom || p?.nom], ["Poste", ouverte.beneficiaire?.poste || p?.poste], ["Matricule", ouverte.beneficiaire?.matricule]] },
              { titre: "Retours de ce matériel", tableau: { head: ["Date", "Quantité", "État", "Décision"], body: fiche.retours.filter((r) => libelleArticle(r) === libelleArticle(ouverte)).map((r) => [jour(r.date), r.quantite, ETATS_RETOUR[r.etat], DECISION[r.decision]]) } },
              { titre: "Observations", liste: ouverte.observation ? [ouverte.observation] : [] },
            ],
          }} />}
        </>
      )}
    </Carte>
  );
}

// ---------------------------------------------------------------- Tableau de bord HSE et financier
function TableauDeBordHse({ stocks, mouvements, sites }) {
  const [f, setF] = useState({ du: debutMois(), au: aujourdhui(), site: "", rubrique: "" });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const t = tableauDeBord(stocks, mouvements, f);
  const tuile = (l, v, s, accent) => <ChiffreBandeau libelle={l} valeur={v} sous={s} accent={accent} />;
  const exporter = () => telechargerCsv(`tableau-de-bord-hse-${f.du}-${f.au}.csv`, [
    ["Bénéficiaire", "Matricule", "Fonction", "Dotations", "Quantité", "Valeur (F)"],
    ...t.beneficiaires.map((b) => [b.nom, b.matricule || "", b.poste || "", b.nombre, b.quantite, b.valeur]),
  ]);
  return (
    <div className="space-y-3">
      <Carte titre="Tableau de bord HSE et financier">
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Du"><input type="date" value={f.du} onChange={(e) => set("du", e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Au"><input type="date" value={f.au} onChange={(e) => set("au", e.target.value)} className={classeChamp} /></Champ>
          <SelectSite value={f.site} onChange={(v) => set("site", v)} sites={sites} vide="Tous les sites" />
          <Select value={f.rubrique} onChange={(e) => set("rubrique", e.target.value)} className={classeChamp}>
            <option value="">Les deux rubriques</option>
            {Object.entries(RUBRIQUES).map(([k, r]) => <option key={k} value={k}>{r.court}</option>)}
          </Select>
        </div>
      </Carte>
      <Bandeau>
        <div className="grid grid-cols-2 gap-2">
          {tuile("Valeur du stock restant", fcfa(t.valeurStock), `${t.quantiteStock} unité(s)`, true)}
          {tuile("Entrées de la période", fcfa(t.entrees.valeur), `${t.entrees.quantite} unité(s) · ${t.entrees.nombre} entrée(s)`)}
          {tuile("Matériel distribué", fcfa(t.sorties.valeur), `${t.sorties.quantite} unité(s) · ${t.sorties.nombre} sortie(s)`)}
          {tuile("Bénéficiaires", t.beneficiaires.length, `${t.alertes.length} alerte(s) de stock`)}
        </div>
      </Bandeau>
      {t.alertes.length > 0 && (
        <Carte titre={`Alertes de réapprovisionnement (${t.alertes.length})`}>
          {t.alertes.map((s) => <div key={s.id} className="flex items-center gap-2 text-sm rounded-xl border border-red-200 border-l-[5px] border-l-red-500 bg-red-50/50 px-2.5 py-2 my-1"><AlertTriangle className="w-4 h-4 text-red-600 shrink-0" /> {libelleArticle(s)} · {s.site} : <b>{s.quantite || 0}</b> restant(s) (seuil {s.seuil ?? 2})</div>)}
        </Carte>
      )}
      <Carte titre="Stocks et valeurs par matériel">
        <Tableau lignes={t.parArticle} cle={(a) => a.cle} vide="Aucun stock." largeurMin={520}
          colonnes={[
            { titre: "Matériel", rendu: (a) => <><b>{libelleArticle(a)}</b><div className="text-[11px] text-slate-500">{RUBRIQUES[a.rubrique]?.court}</div></> },
            { titre: "Par site", rendu: (a) => <span className="text-xs">{a.sites.map((s) => `${s.site} : ${s.quantite}`).join(" · ")}</span> },
            { titre: "Total", classe: "text-right", rendu: (a) => <b>{a.quantite}</b> },
            { titre: "Valeur", classe: "text-right", rendu: (a) => fcfa(a.valeur) },
          ]} />
      </Carte>
      <Carte titre={`Bénéficiaires de la période (${t.beneficiaires.length})`}>
        <button onClick={exporter} className="w-full py-2.5 rounded-xl border-2 border-slate-200 bg-white shadow-sm text-sm font-bold text-ls-blue-700 flex items-center justify-center gap-1"><Download className="w-4 h-4" /> Exporter en Excel</button>
        <Tableau lignes={t.beneficiaires} cle={(b) => b.cle} vide="Aucune sortie sur la période." largeurMin={440}
          colonnes={[
            { titre: "Bénéficiaire", rendu: (b) => <><b>{b.nom}</b><div className="text-[11px] text-slate-500">{b.poste}</div></> },
            { titre: "Dotations", classe: "text-right", rendu: (b) => b.nombre },
            { titre: "Valeur", classe: "text-right", rendu: (b) => fcfa(b.valeur) },
          ]} />
      </Carte>
      {t.repetees.length > 0 && (
        <Carte titre={`Dotations répétées (${t.repetees.length})`}>
          {t.repetees.map((g, i) => <div key={i} className="text-sm rounded-xl border border-amber-200 border-l-[5px] border-l-amber-400 bg-amber-50/50 px-2.5 py-2 my-1"><b>{g.beneficiaire.nom}</b> · {g.designation} : {g.nombre} fois ({g.dates.map(jour).join(", ")}) · {fcfa(g.valeur)}</div>)}
        </Carte>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Écran principal des stocks
const ONGLETS = [
  ["etat", "État du stock"], ["entree", "Entrée"], ["sortie", "Sortie"], ["retour", "Retour"], ["transfert", "Transfert"],
  ["historique", "Historique"], ["salaries", "Salariés"], ["bord", "Tableau de bord"],
];
const ECRITURE = ["entree", "sortie", "retour", "transfert"];
const ICONES_ONGLETS = { etat: Warehouse, entree: PackagePlus, sortie: PackageMinus, retour: Undo2, transfert: ArrowLeftRight, historique: History, salaries: Users, bord: LayoutDashboard };

export default function StocksHse({ session, gere, onToast }) {
  const d = useDonneesHse();
  const [rubrique, setRubrique] = useState("epi");
  const [onglet, setOnglet] = useVuePersistante("hse-stocks", "etat");
  if (!d.stocks || !d.mouvements) return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  if (d.erreur) return <p className="text-sm text-red-700">Lecture impossible : {String(d.erreur.message || d.erreur)}</p>;
  const onglets = ONGLETS.filter(([k]) => gere || !ECRITURE.includes(k));
  const commun = { rubrique, stocks: d.stocks, mouvements: d.mouvements, sites: d.sites, personnes: d.personnes, session, onToast, gere };
  return (
    <div className="space-y-3">
      {onglet !== "salaries" && onglet !== "bord" && (
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(RUBRIQUES).map(([k, r]) => (
            <button key={k} onClick={() => setRubrique(k)} className={`py-2.5 px-2 rounded-2xl text-sm font-black border-2 flex items-center gap-2 text-left shadow-sm ${rubrique === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-ls-blue-700" : "bg-white text-ls-blue-700 border-slate-200"}`}>
              <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${rubrique === k ? "bg-white/15" : "bg-ls-blue-50"}`}>{k === "epi" ? <HardHat className="w-4 h-4" /> : <BedDouble className="w-4 h-4" />}</span>
              <span className="leading-tight">{k === "epi" ? "A · " : "B · "}{r.libelle}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {onglets.map(([k, l]) => (
          <button key={k} onClick={() => setOnglet(k)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 shadow-sm ${onglet === k ? "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white" : "bg-white border border-slate-200 text-slate-700"}`}>{React.createElement(ICONES_ONGLETS[k], { className: "w-3.5 h-3.5" })}{l}</button>
        ))}
      </div>
      {!gere && <p className="text-[11px] text-slate-500 rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2 flex items-start gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 text-ls-blue-500" />Consultation (service financier, Direction) : les mouvements sont enregistrés par le service HSE et les RH ; chaque sortie vous est notifiée.</p>}
      {onglet === "etat" && <EtatStock {...commun} />}
      {onglet === "entree" && gere && <FormEntree key={rubrique} {...commun} />}
      {onglet === "sortie" && gere && <FormSortie key={rubrique} {...commun} />}
      {onglet === "retour" && gere && <FormRetour key={rubrique} {...commun} />}
      {onglet === "transfert" && gere && <FormTransfert key={rubrique} {...commun} />}
      {onglet === "historique" && <Historique key={rubrique} {...commun} />}
      {onglet === "salaries" && <DotationsSalarie {...commun} />}
      {onglet === "bord" && <TableauDeBordHse {...commun} />}
    </div>
  );
}
