// =============================================================
// Module RH V2 — lot RH1 : dossiers salariés (cahier « Module RH » V2.0 du 16/10/2026).
// Liste des salariés (matricule, groupe, complétude), fiche (pièces par rubrique, versions, vérification, échéances,
// journal), alertes d'échéance, référentiel des pièces, et « Mon dossier » pour le salarié (mot de passe personnel).
// Logique : functions/shared/rh/dossiers.js ; écritures : functions/rh-dossiers.js.
// =============================================================
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Search, FileText, Eye, Check, X, Upload, History, Archive, ChevronLeft, AlertTriangle, User, Download } from "lucide-react";
import {
  FileSignature, ClipboardCheck, FolderOpen, GraduationCap, ShieldCheck, Briefcase, Phone, CalendarCheck, Hourglass, CircleCheck, CircleAlert, Users,
} from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import Logo from "../Logo";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure, telechargerCsv } from "../caisse/ui";
import { EnTeteFiche, HistoriqueFiche } from "../vuesFiche";
import {
  GROUPES_RH, RUBRIQUES, ECHEANCES, STATUTS_PIECE, CATEGORIES_PERMIS, ACTIONS_AUDIT, typePiece, controlerPiece, controlerSalarie, etatPiece,
  joursRestants, palierAlerte, libellePalier, completude, enVigueur, cleNom, fusionnerReferentiel,
} from "../../functions/shared/rh/dossiers.js";
import { peutParametrerRH, formatJour } from "../../functions/shared/rh/index.js";
import {
  suivreSalaries, suivreDocumentsRH, suivreAlertesRH, suivreAuditSalarie, suivreReferentielRH, suivreMaFiche, suivreMesPieces,
  envoyerFichierDossier, ouvrirPieceDossier, commandeRH,
} from "./rh-service";
import { TracabiliteSalarie, SignauxRouges, PointagesARegulariser } from "./TracabiliteRH";
import { HistoriqueSalarie } from "./HistoriqueRH";
import { nettoyerLigneContrat, controlerContrat, etatContrat, joursAvantFin, ETATS_CONTRAT, TYPES_CONTRAT, fichesProches } from "../../functions/shared/rh/contrats.js";
import { lireXlsx, lireCsv } from "./lireXlsx";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// Habillage de la fiche ouverte (v291, demande de David du 10/11/2026) : icônes de couleur par rubrique et par état
const ICONES_RUBRIQUE = { identite: [User, "bleu"], qualifications: [GraduationCap, "violet"], contrat: [Briefcase, "orange"], permis: [ShieldCheck, "sarcelle"], autres: [FolderOpen, "ardoise"] };
const BORD_ETAT = { a_verifier: "border-l-amber-400", valide: "border-l-emerald-500", rejete: "border-l-slate-300", expire: "border-l-red-500", remplace: "border-l-slate-200", archive: "border-l-slate-200" };
const PUCE_ETAT = { a_verifier: "bg-amber-100 text-amber-700", valide: "bg-emerald-100 text-emerald-700", rejete: "bg-slate-200 text-slate-600", expire: "bg-red-100 text-red-700", remplace: "bg-slate-100 text-slate-500", archive: "bg-slate-100 text-slate-500" };
const COULEUR_ETAT = {
  a_verifier: "bg-amber-100 text-amber-900", valide: "bg-emerald-100 text-emerald-800", rejete: "bg-slate-200 text-slate-700",
  expire: "bg-red-600 text-white", remplace: "bg-slate-100 text-slate-500", archive: "bg-slate-100 text-slate-500",
};
const Etiquette = ({ classe, children }) => <span className={`inline-block shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-bold ${classe}`}>{children}</span>;
async function lancer(onToast, type, data, message) {
  try { const r = await commandeRH(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}
const ouvrir = (onToast, id) => ouvrirPieceDossier(id).catch((e) => onToast("❌ " + messageErreur(e), "err"));

/** Abonnements communs des écrans de gestion (montés seulement une fois le module déverrouillé) */
export function useDossiers() {
  const [salaries, setSalaries] = useState(null);
  const [pieces, setPieces] = useState([]);
  const [referentiel, setReferentiel] = useState(fusionnerReferentiel(null));
  const [alertes, setAlertes] = useState([]);
  useEffect(() => suivreSalaries(setSalaries), []);
  useEffect(() => suivreDocumentsRH(setPieces), []);
  useEffect(() => suivreReferentielRH(setReferentiel), []);
  useEffect(() => suivreAlertesRH(setAlertes), []);
  return { salaries, pieces, referentiel, alertes };
}

// ---------------------------------------------------------------- Alertes d'échéance (tableau de bord)
export function AlertesEcheances({ dossiers, onOuvrir, onToast }) {
  const actives = dossiers.alertes.filter((a) => a.statut === "active");
  const jour = aujourdhui();
  const conformite = useMemo(() => {
    const actifs = (dossiers.salaries || []).filter((s) => s.statut !== "sorti");
    const c = actifs.map((s) => completude(s, dossiers.pieces, dossiers.referentiel, jour));
    return { total: actifs.length, complets: c.filter((x) => x.complet).length, aVerifier: dossiers.pieces.filter((p) => p.statut === "a_verifier").length };
  }, [dossiers, jour]);
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl p-3 bg-white border border-slate-200 shadow-sm"><div className="text-2xl font-black text-ls-blue-800">{conformite.total ? Math.round((conformite.complets / conformite.total) * 100) : 0} %</div><div className="text-[11px] font-bold">Dossiers complets</div><div className="text-[10px] text-slate-500">{conformite.complets} / {conformite.total}</div></div>
        <div className={`rounded-2xl p-3 shadow-sm ${conformite.aVerifier ? "bg-gradient-to-br from-amber-500 to-amber-400 text-white" : "bg-white border border-slate-200"}`}><div className="text-2xl font-black">{conformite.aVerifier}</div><div className="text-[11px] font-bold">Pièces à vérifier</div></div>
        <div className={`rounded-2xl p-3 shadow-sm ${actives.length ? "bg-gradient-to-br from-red-600 to-red-500 text-white" : "bg-white border border-slate-200"}`}><div className="text-2xl font-black">{actives.length}</div><div className="text-[11px] font-bold">Échéances à traiter</div></div>
      </div>
      <SignauxRouges onOuvrir={onOuvrir} onToast={onToast} />
      <PointagesARegulariser onOuvrir={onOuvrir} onToast={onToast} />
      {actives.length > 0 && (
        <Carte titre="Pièces arrivant à échéance">
          {actives.map((a) => (
            <div key={a.id} className="py-2 border-b border-slate-100 last:border-0 text-sm flex items-start gap-2">
              <button onClick={() => onOuvrir(a.matricule)} className="flex-1 min-w-0 text-left">
                <div className="font-bold truncate">{a.nom} <span className="text-slate-500 font-normal">· {a.matricule}</span></div>
                <div className="text-xs text-slate-600">{a.libelleType} · fin {formatJour(a.fin)} · <b className={a.palier === 0 ? "text-red-700" : "text-amber-700"}>{libellePalier(a.palier)}</b></div>
              </button>
              <button onClick={() => lancer(onToast, "acquitterAlerteRH", { id: a.id, clore: true, note: "Prise en charge" }, "Alerte close")}
                className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold whitespace-nowrap">Clore</button>
            </div>
          ))}
        </Carte>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Liste des salariés
export function Dossiers({ u, dossiers, onToast, ouvert, setOuvert, personnes }) {
  const { salaries, pieces, referentiel } = dossiers;
  const [recherche, setRecherche] = useState("");
  const [groupe, setGroupe] = useState("");
  const [filtre, setFiltre] = useState("");
  const [creation, setCreation] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [importContrats, setImportContrats] = useState(false);
  // Marquage en lot des chauffeurs communautaires (filtre « Contrat non renseigné »)
  const [choix, setChoix] = useState([]);
  const jour = aujourdhui();
  if (salaries === null) return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-ls-blue-700 animate-spin" /></div>;
  const sal = salaries.find((s) => s.matricule === ouvert);
  if (sal) return <FicheSalarie u={u} salarie={sal} pieces={pieces} referentiel={referentiel} personnes={personnes} onToast={onToast} onRetour={() => setOuvert(null)} />;

  const lignes = salaries.map((s) => ({ s, c: completude(s, pieces, referentiel, jour) }))
    .filter(({ s }) => !recherche || s.matricule === recherche)
    .filter(({ s }) => !groupe || s.groupe === groupe)
    .filter(({ s, c }) => (filtre === "incomplet" ? !c.complet && s.statut !== "sorti" : filtre === "verifier" ? c.aVerifier.length || pieces.some((p) => p.matricule === s.matricule && p.statut === "a_verifier")
      : filtre === "expire" ? c.expirees.length : filtre === "sortis" ? s.statut === "sorti"
      : filtre === "contrat_fin" ? s.statut !== "sorti" && ["alerte", "fin_proche"].includes(etatContrat(s.contrat, jour))
      : filtre === "contrat_echu" ? s.statut !== "sorti" && etatContrat(s.contrat, jour) === "echu"
      : filtre === "contrat_absent" ? s.statut !== "sorti" && !s.communautaire && etatContrat(s.contrat, jour) === "inconnu"
      : filtre === "communautaires" ? s.statut !== "sorti" && s.communautaire === true : s.statut !== "sorti"))
    .sort((a, b) => a.s.nom.localeCompare(b.s.nom));
  const initialiser = async () => {
    setEnvoi(true);
    const r = await lancer(onToast, "initialiserSalariesRH", {});
    if (r) onToast(r.crees ? `✅ ${r.crees} fiche(s) créée(s)` : "Aucune nouvelle personne dans la liste du personnel.");
    setEnvoi(false);
  };
  const exporter = () => {
    const entete = ["Matricule", "Nom", "Poste", "Groupe RH", "Pièces obligatoires", "Conformes", "Manquantes", "À vérifier", "Expirées"];
    const rows = lignes.map(({ s, c }) => [s.matricule, s.nom, s.poste, GROUPES_RH[s.groupe] || s.groupe, c.obligatoires, c.ok,
      c.manquantes.map((t) => t.libelle).join(", "), c.aVerifier.map((t) => t.libelle).join(", "), c.expirees.map((t) => t.libelle).join(", ")]);
    telechargerCsv(`conformite-dossiers-rh-${jour}.csv`, [["Conformité des dossiers RH"], ["Généré le", formatDateHeure(Date.now())], ["Nombre de lignes", String(rows.length)], [], entete, ...rows]);
    commandeRH("tracerExportRH", { objet: "Conformité des dossiers", format: "csv", lignes: rows.length }).catch(() => {});
  };
  return (
    <div className="space-y-3">
      {!salaries.length ? (
        <Carte titre="Dossiers salariés">
          <p className="text-sm text-slate-600 mb-3">Aucune fiche pour l'instant. Les fiches sont créées à partir de la liste du personnel, avec un matricule interne unique (LS-0001, LS-0002…).</p>
          <button disabled={envoi} onClick={initialiser} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Création…" : "Créer les fiches depuis la liste du personnel"}</button>
        </Carte>
      ) : (<>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0"><Select value={recherche} onChange={(e) => setRecherche(e.target.value)} className={classeChamp} recherche aria-label="Salarié">
            <option value="">Tous les salariés</option>
            {[...salaries].sort((a, b) => a.nom.localeCompare(b.nom)).map((s) => <option key={s.matricule} value={s.matricule}>{s.nom} — {s.matricule}{s.poste ? ` — ${s.poste}` : ""}</option>)}
          </Select></div>
          <button onClick={() => setCreation(true)} title="Nouvelle fiche" className="w-11 shrink-0 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white shadow-md flex items-center justify-center"><Plus className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select value={groupe} onChange={(e) => setGroupe(e.target.value)} className={classeChamp} aria-label="Groupe RH">
            <option value="">Tous les groupes</option>{Object.entries(GROUPES_RH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Select value={filtre} onChange={(e) => setFiltre(e.target.value)} className={classeChamp} aria-label="Filtre">
            <option value="">Salariés actifs</option><option value="incomplet">Dossiers incomplets</option><option value="verifier">Pièces à vérifier</option>
            <option value="expire">Pièces expirées</option><option value="contrat_fin">Contrats : fin dans 30 jours</option><option value="contrat_echu">Contrats échus</option>
            <option value="contrat_absent">Contrat non renseigné (hors communautaires)</option><option value="communautaires">Chauffeurs communautaires</option><option value="sortis">Sortis</option>
          </Select>
        </div>
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>{lignes.length} salarié(s)</span>
          <span className="flex gap-3">
            <button onClick={exporter} className="font-bold text-ls-blue-700 flex items-center gap-1"><Download className="w-3.5 h-3.5" /> CSV</button>
            <button disabled={envoi} onClick={initialiser} className="font-bold text-ls-blue-700">Ajouter les nouveaux de la liste</button>
          </span>
        </div>
        <button onClick={() => setImportContrats(true)} className="w-full py-2.5 rounded-full bg-white border-2 border-ls-blue-700 text-ls-blue-700 font-bold text-sm shadow-sm flex items-center justify-center gap-2"><Upload className="w-4 h-4" /> Importer les contrats (tableur .xlsx)</button>
        {(filtre === "contrat_absent" || filtre === "communautaires") && lignes.length > 0 && (
          <div className="rounded-2xl border border-teal-200 border-l-[5px] border-l-teal-500 bg-teal-50 p-3 space-y-2 text-sm">
            <div className="text-teal-900">{filtre === "contrat_absent"
              ? <>Cochez les <b>chauffeurs communautaires</b> (recrutés au village de l'exploitation, sans contrat) : ils sortiront de cette liste.</>
              : <>Cochez ceux qui ne sont plus communautaires (par exemple, s'ils ont signé un contrat).</>}</div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setChoix(choix.length === lignes.length ? [] : lignes.map(({ s }) => s.matricule))} className="px-3 py-1.5 rounded-full bg-white border border-teal-300 font-bold text-teal-800 text-xs">{choix.length === lignes.length ? "Tout décocher" : `Tout cocher (${lignes.length})`}</button>
              <button disabled={!choix.length || envoi} onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "marquerCommunautairesRH", { matricules: choix, valeur: filtre === "contrat_absent" }); if (r) { onToast(`✅ ${r.n} fiche(s) mise(s) à jour`); setChoix([]); } setEnvoi(false); }}
                className="px-3 py-1.5 rounded-full bg-gradient-to-r from-teal-700 to-teal-500 shadow-sm disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-xs">{filtre === "contrat_absent" ? `Marquer chauffeurs communautaires (${choix.length})` : `Retirer « communautaire » (${choix.length})`}</button>
            </div>
          </div>
        )}
        <Carte titre="Salariés">
          {lignes.map(({ s, c }) => (
            <div key={s.matricule} className="flex items-center gap-2 border-b border-slate-100 last:border-0">
            {(filtre === "contrat_absent" || filtre === "communautaires") && (
              <input type="checkbox" checked={choix.includes(s.matricule)} onChange={() => setChoix((l) => (l.includes(s.matricule) ? l.filter((x) => x !== s.matricule) : [...l, s.matricule]))} className="w-5 h-5 shrink-0" aria-label={`Choisir ${s.nom}`} />
            )}
            <button onClick={() => setOuvert(s.matricule)} className="flex-1 min-w-0 text-left py-2 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sm text-slate-900 truncate">{s.nom}</div>
                <div className="text-xs text-slate-500 truncate">{s.matricule} · {GROUPES_RH[s.groupe] || s.groupe}{s.poste ? ` · ${s.poste}` : ""}</div>
              </div>
              {c.expirees.length > 0 && <Etiquette classe="bg-red-600 text-white">Expirée</Etiquette>}
              {["alerte", "fin_proche", "echu"].includes(etatContrat(s.contrat, jour)) && <Etiquette classe={ETATS_CONTRAT[etatContrat(s.contrat, jour)].couleur}>{etatContrat(s.contrat, jour) === "echu" ? "Contrat échu" : `Fin contrat J-${joursAvantFin(s.contrat, jour)}`}</Etiquette>}
              {s.communautaire && <Etiquette classe="bg-teal-100 text-teal-800">Communautaire</Etiquette>}
              <Etiquette classe={c.complet ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}>{c.ok}/{c.obligatoires}</Etiquette>
            </button>
            </div>
          ))}
          {!lignes.length && <p className="text-sm text-slate-500">Aucun salarié.</p>}
        </Carte>
      </>)}
      {importContrats && <FenetreImportContrats salaries={salaries} onToast={onToast} onClose={() => setImportContrats(false)} />}
      {creation && <FenetreSalarie titre="Nouvelle fiche" personnes={personnes} onClose={() => setCreation(false)}
        onValider={async (v) => { const r = await lancer(onToast, "creerSalarieRH", v); if (r) { onToast(`✅ Fiche ${r.matricule} créée`); setOuvert(r.matricule); } return !!r; }} />}
    </div>
  );
}

// ---------------------------------------------------------------- Contrats (demande de Mme SOULAMA du 23/10/2026)
const jourFr = (j) => (j ? String(j).split("-").reverse().join("/") : "—");
/** Contrat de travail sur la fiche : type, dates, jours restants (notification Direction + RH à J-5), modification */
function BlocContrat({ s, onToast }) {
  const [modif, setModif] = useState(false);
  const jour = aujourdhui();
  const k = s.contrat ? s.contrat : null;
  const etat = etatContrat(k, jour);
  const j = joursAvantFin(k, jour);
  return (
    <Carte titre="Contrat de travail" Icone={FileSignature} classe={TEINTE.violet}>
      {k ? (
        <div className="text-sm space-y-2">
          <div className="flex flex-wrap items-center gap-2"><span className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-xs font-black">{TYPES_CONTRAT[k.type] || "Type non précisé"}</span><Etiquette classe={ETATS_CONTRAT[etat].couleur}>{ETATS_CONTRAT[etat].libelle}</Etiquette></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 flex gap-2"><span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${TEINTE.vert}`}><CalendarCheck className="w-4 h-4" /></span>
              <div className="min-w-0"><div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">Début</div><div className="font-bold text-slate-900">{jourFr(k.debut)}</div></div></div>
            <div className={`rounded-xl border px-3 py-2 flex gap-2 ${j != null && j < 0 ? "bg-red-50 border-red-200" : j != null && j <= 30 ? "bg-amber-50 border-amber-200" : "bg-slate-50 border-slate-100"}`}>
              <span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${j != null && j < 0 ? TEINTE.rose : TEINTE.ambre}`}><Hourglass className="w-4 h-4" /></span>
              <div className="min-w-0"><div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">Fin</div><div className="font-bold text-slate-900">{k.fin ? jourFr(k.fin) : "Sans fin"}</div>
                {k.fin && j != null && <div className={`text-[11px] font-bold ${j < 0 ? "text-red-700" : j <= 30 ? "text-amber-800" : "text-slate-500"}`}>{j >= 0 ? `dans ${j} jour${j > 1 ? "s" : ""}` : `échu depuis ${-j} jour${-j > 1 ? "s" : ""}`}</div>}</div></div>
            {k.fonction && <div className="col-span-2 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 flex gap-2"><span aria-hidden className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${TEINTE.indigo}`}><Briefcase className="w-4 h-4" /></span>
              <div className="min-w-0"><div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">Fonction au contrat</div><div className="font-bold text-slate-900 break-words">{k.fonction}</div></div></div>}
          </div>
          {k.observation && <div className="flex gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900"><AlertTriangle className="w-4 h-4 shrink-0" /><span className="min-w-0">{k.observation}</span></div>}
          <div className="text-[11px] text-slate-500">La Direction et les RH sont prévenus 5 jours avant la fin du contrat.</div>
        </div>
      ) : s.communautaire ? <p className="flex gap-2 rounded-xl bg-teal-50 border border-teal-200 px-3 py-2 text-sm text-teal-900"><Users className="w-4 h-4 shrink-0 mt-0.5" /><span><b>Chauffeur communautaire</b> : recruté au village de l'exploitation, sans contrat de travail.</span></p>
        : <p className="rounded-xl border-2 border-dashed border-slate-200 px-3 py-2 text-sm text-slate-500">Contrat non renseigné.</p>}
      <button onClick={() => setModif(true)} className="mt-2 px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">{k ? "Modifier le contrat" : "Renseigner le contrat"}</button>
      {modif && <FenetreContrat s={s} onToast={onToast} onClose={() => setModif(false)} />}
    </Carte>
  );
}
function FenetreContrat({ s, onToast, onClose }) {
  const k = s.contrat || {};
  const [v, setV] = useState({ type: k.type || "cdd", debut: k.debut || "", fin: k.fin || "", fonction: k.fonction || s.poste || "", observation: k.observation || "", motif: "" });
  const [envoi, setEnvoi] = useState(false);
  const err = controlerContrat({ ...nettoyerLigneContrat({ ...v, nom: s.nom }) });
  return (
    <Fenetre titre={`Contrat — ${s.nom}`} onClose={onClose}>
      <Champ label="Type de contrat" requis><Select value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })} recherche={false} className={classeChamp}>{Object.entries(TYPES_CONTRAT).map(([x, l]) => <option key={x} value={x}>{l}</option>)}</Select></Champ>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Date de début"><input type="date" value={v.debut} onChange={(e) => setV({ ...v, debut: e.target.value })} className={classeChamp} /></Champ>
        {v.type === "cdd" && <Champ label="Date de fin" requis><input type="date" value={v.fin} onChange={(e) => setV({ ...v, fin: e.target.value })} className={classeChamp} /></Champ>}
      </div>
      <Champ label="Fonction au contrat"><input value={v.fonction} onChange={(e) => setV({ ...v, fonction: e.target.value })} className={classeChamp} /></Champ>
      <Champ label="Observation"><input value={v.observation} onChange={(e) => setV({ ...v, observation: e.target.value })} className={classeChamp} /></Champ>
      <Champ label="Motif (renouvellement, correction…)"><input value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })} className={classeChamp} /></Champ>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <button disabled={!!err || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "enregistrerContratRH", { matricule: s.matricule, ...v, fin: v.type === "cdi" ? "" : v.fin }, "Contrat enregistré")) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}
/** Import du tableur des contrats : lecture dans le téléphone / l'ordinateur, aperçu, puis envoi au serveur */
function FenetreImportContrats({ salaries, onToast, onClose }) {
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState("");
  // Rapprochement des noms introuvables : index de ligne → "m:MATRICULE" | "creer" | "ignorer"
  const [rapproche, setRapproche] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState(null);
  const jour = aujourdhui();
  const lire = async (f) => {
    setErreur(""); setLignes(null); setResultat(null);
    try {
      const brutes = /\.csv$/i.test(f.name) ? lireCsv(await f.text()) : await lireXlsx(f);
      // Les notes du tableur (ligne sans date ni type) sont écartées
      const l = brutes.map(nettoyerLigneContrat).filter((c) => c.nom && (c.debut || c.fin || c.type));
      setLignes(l);
      // Proposition par défaut : la fiche au nom le plus proche, sinon « ne pas importer » (à choisir)
      const connusLocal = new Set((salaries || []).map((s) => cleNom(s.nom)));
      setRapproche(Object.fromEntries(l.map((c, i) => [i, c]).filter(([, c]) => !connusLocal.has(cleNom(c.nom)))
        .map(([i, c]) => { const p = fichesProches(c.nom, salaries || [])[0]; return [i, p ? `m:${p.matricule}` : "ignorer"]; })));
    } catch (e) { setErreur(e.message || "Lecture impossible."); }
  };
  const connus = new Set((salaries || []).map((s) => cleNom(s.nom)));
  const trouves = (lignes || []).filter((c) => connus.has(cleNom(c.nom)));
  const compte = (f) => (lignes || []).filter(f).length;
  const importer = async () => {
    setEnvoi(true);
    const total = { misAJour: 0, crees: 0, nonTrouves: [], ambigus: [], erreurs: [] };
    const aEnvoyer = lignes.map((c, i) => {
      const ch = rapproche[i];
      if (!ch) return c;
      if (ch === "ignorer") return null;
      return ch === "creer" ? { ...c, creer: true } : { ...c, matricule: ch.slice(2) };
    }).filter(Boolean);
    for (let i = 0; i < aEnvoyer.length; i += 100) {
      const r = await lancer(onToast, "importerContratsRH", { lignes: aEnvoyer.slice(i, i + 100) });
      if (!r) { setEnvoi(false); return; }
      total.misAJour += r.misAJour; total.crees += r.crees; total.nonTrouves.push(...r.nonTrouves); total.ambigus.push(...r.ambigus); total.erreurs.push(...r.erreurs);
    }
    setResultat(total); setEnvoi(false);
    onToast(`✅ Contrats importés : ${total.misAJour} fiche(s) mise(s) à jour${total.crees ? `, ${total.crees} créée(s)` : ""}`);
  };
  return (
    <Fenetre titre="Importer les contrats" onClose={onClose}>
      <p className="text-xs text-slate-600">Tableur avec les colonnes « Nom et prénoms », « Fonction », « Catégorie », « Date de début », « Date de fin », « Type de contrat », « Contact », « Observation » (format .xlsx ou .csv). Chaque ligne est rattachée à la fiche du même nom.</p>
      <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => e.target.files?.[0] && lire(e.target.files[0])} className="block w-full text-sm" />
      {erreur && <p className="text-sm font-bold text-red-700">{erreur}</p>}
      {lignes && !resultat && (<>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg bg-slate-50 p-2"><div className="text-lg font-black">{lignes.length}</div>lignes</div>
          <div className="rounded-lg bg-slate-50 p-2"><div className="text-lg font-black">{compte((c) => c.type === "cdd")}</div>CDD</div>
          <div className="rounded-lg bg-slate-50 p-2"><div className="text-lg font-black">{compte((c) => c.type === "cdi")}</div>CDI</div>
          <div className="rounded-lg bg-red-50 p-2"><div className="text-lg font-black text-red-700">{compte((c) => etatContrat(c, jour) === "echu")}</div>déjà échus</div>
          <div className="rounded-lg bg-amber-50 p-2"><div className="text-lg font-black text-amber-800">{compte((c) => ["alerte", "fin_proche"].includes(etatContrat(c, jour)))}</div>fin dans 30 j</div>
          <div className="rounded-lg bg-emerald-50 p-2"><div className="text-lg font-black text-emerald-800">{trouves.length}</div>fiches trouvées</div>
        </div>
        {lignes.length > trouves.length && (
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-2.5 space-y-2">
            <div className="text-sm text-amber-900"><b>{lignes.length - trouves.length} nom(s) sans fiche identique</b> : pour chacun, choisissez la fiche de la même personne (orthographe différente), « nouvelle personne » ou « ne pas importer ».</div>
            {Object.keys(rapproche).map((k) => {
              const c = lignes[k]; const props = fichesProches(c.nom, salaries || []);
              return (
                <div key={k} className="bg-white rounded-lg border border-amber-200 p-2 space-y-1">
                  <div className="text-xs"><b>{c.nom}</b> · {c.type === "cdi" ? "CDI" : "CDD"}{c.fin ? ` · fin ${jourFr(c.fin)}` : ""}</div>
                  <Select value={rapproche[k]} onChange={(e) => setRapproche((r) => ({ ...r, [k]: e.target.value }))} recherche className={classeChamp}>
                    {props.length > 0 && <optgroup label="Même personne (nom proche)">{props.map((p) => <option key={p.matricule} value={`m:${p.matricule}`}>{p.nom} ({p.matricule}) — ressemblance {Math.round(p.score * 100)} %</option>)}</optgroup>}
                    <optgroup label="Autre choix">
                      <option value="creer">Nouvelle personne : créer sa fiche</option>
                      <option value="ignorer">Ne pas importer cette ligne</option>
                    </optgroup>
                    <optgroup label="Toutes les fiches">{(salaries || []).filter((s) => !props.some((p) => p.matricule === s.matricule)).sort((a, b) => a.nom.localeCompare(b.nom)).map((s) => <option key={s.matricule} value={`m:${s.matricule}`}>{s.nom} ({s.matricule})</option>)}</optgroup>
                  </Select>
                </div>
              );
            })}
          </div>
        )}
        <div className="max-h-48 overflow-y-auto text-xs border border-slate-200 rounded-lg">
          {lignes.map((c, i) => (
            <div key={i} className={`px-2 py-1 border-b border-slate-100 ${connus.has(cleNom(c.nom)) ? "" : "bg-amber-50"}`}>
              <b>{c.nom}</b> · {TYPES_CONTRAT[c.type] ? (c.type === "cdi" ? "CDI" : "CDD") : "type ?"} · {jourFr(c.debut)} → {c.fin ? jourFr(c.fin) : "—"}{controlerContrat(c) ? <span className="text-red-700"> · {controlerContrat(c)}</span> : ""}
            </div>
          ))}
        </div>
        <button disabled={envoi || !lignes.length} onClick={importer} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Import…" : `Importer ${lignes.length - Object.values(rapproche).filter((x) => x === "ignorer").length} contrat(s)`}</button>
      </>)}
      {resultat && (
        <div className="space-y-2 text-sm">
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2"><b>{resultat.misAJour}</b> fiche(s) mise(s) à jour{resultat.crees ? `, ${resultat.crees} fiche(s) créée(s)` : ""}.</div>
          {resultat.nonTrouves.length > 0 && <div className="rounded-lg bg-amber-50 border border-amber-200 p-2"><b>Sans fiche ({resultat.nonTrouves.length})</b> : {resultat.nonTrouves.join(", ")}. Relancez l'import et choisissez la fiche ou « nouvelle personne ».</div>}
          {resultat.ambigus.length > 0 && <div className="rounded-lg bg-amber-50 border border-amber-200 p-2"><b>Homonymes ({resultat.ambigus.length})</b> : {resultat.ambigus.join(", ")} — à saisir sur la bonne fiche.</div>}
          {resultat.erreurs.length > 0 && <div className="rounded-lg bg-red-50 border border-red-200 p-2"><b>Lignes refusées</b> : {resultat.erreurs.join(" ; ")}</div>}
          <button onClick={onClose} className="w-full py-2.5 rounded-full bg-slate-100 font-bold text-sm">Fermer</button>
        </div>
      )}
    </Fenetre>
  );
}

function FenetreSalarie({ titre, initial = {}, personnes = [], onClose, onValider, modification }) {
  const [v, setV] = useState({ nom: "", poste: "", categorie: "", groupe: "chauffeurs", site: "", dateEntree: "", uid: "", statut: "actif", motif: "", ...initial });
  const [envoi, setEnvoi] = useState(false);
  const err = controlerSalarie(v);
  const comptes = personnes.filter((p) => p.uid);
  return (
    <Fenetre titre={titre} onClose={onClose}>
      <Champ label="Nom complet" requis><input value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} className={classeChamp} /></Champ>
      <Champ label="Poste"><input value={v.poste} onChange={(e) => setV({ ...v, poste: e.target.value })} className={classeChamp} /></Champ>
      <Champ label="Groupe RH" requis>
        <Select value={v.groupe} onChange={(e) => setV({ ...v, groupe: e.target.value })} className={classeChamp}>{Object.entries(GROUPES_RH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      </Champ>
      <Champ label="Date d'entrée"><input type="date" value={v.dateEntree} onChange={(e) => setV({ ...v, dateEntree: e.target.value })} className={classeChamp} /></Champ>
      <Champ label="Compte de l'application rattaché">
        <Select value={v.uid || ""} onChange={(e) => setV({ ...v, uid: e.target.value })} className={classeChamp}>
          <option value="">Aucun</option>{comptes.map((p) => <option key={p.uid} value={p.uid}>{p.nom}</option>)}
        </Select>
      </Champ>
      <label className="flex items-start gap-2 text-sm mb-2"><input type="checkbox" checked={v.communautaire === true} onChange={(e) => setV({ ...v, communautaire: e.target.checked })} className="mt-1 w-4 h-4" />
        <span><b>Chauffeur communautaire</b> (recruté au village de l'exploitation, sans contrat de travail)</span></label>
      {modification && (<>
        <Champ label="Statut">
          <Select value={v.statut} onChange={(e) => setV({ ...v, statut: e.target.value })} className={classeChamp}><option value="actif">En poste</option><option value="sorti">Sorti(e) de l'entreprise</option></Select>
        </Champ>
        <Champ label="Motif du changement"><input value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })} className={classeChamp} placeholder="Ex. promotion, changement de site…" /></Champ>
      </>)}
      {err && <p className="text-xs text-red-700 mb-2">{err}</p>}
      <button disabled={!!err || envoi} onClick={async () => { setEnvoi(true); if (await onValider(v)) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Pièce (ligne et dépôt)
function LignePiece({ p, referentiel, gestion, onToast, onNouvelleVersion, versions = [] }) {
  const jour = aujourdhui();
  const etat = etatPiece(p, jour);
  const j = joursRestants(p, jour);
  const palier = palierAlerte(p, jour, referentiel.paliers);
  const [decision, setDecision] = useState(null);
  const [voirVersions, setVoirVersions] = useState(false);
  const [numero, setNumero] = useState("");
  return (
    <div className={`rounded-xl border border-slate-200 border-l-4 ${BORD_ETAT[etat] || "border-l-slate-200"} bg-white p-2.5 text-sm space-y-1.5`}>
      <div className="flex items-start gap-2">
        <span aria-hidden className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${PUCE_ETAT[etat] || "bg-slate-100 text-slate-500"}`}>{etat === "valide" ? <CircleCheck className="w-4 h-4" /> : etat === "expire" ? <CircleAlert className="w-4 h-4" /> : <FileText className="w-4 h-4" />}</span>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-slate-900">{p.titre || p.libelleType} {p.version > 1 && <span className="text-xs text-slate-500">v{p.version}</span>}</div>
          <div className="text-xs text-slate-600">
            {p.categories?.length ? `Catégories ${p.categories.join(", ")} · ` : ""}{p.dateDocument ? `du ${formatJour(p.dateDocument)} · ` : ""}
            {p.fin ? <>fin {formatJour(p.fin)}{j != null && enVigueur(p) && palier != null ? <b className={palier != null ? (palier === 0 ? " text-red-700" : " text-amber-700") : ""}>{j < 0 ? ` (expirée depuis ${-j} j)` : ` (J-${j})`}</b> : null}</> : "sans échéance"}
            {p.numeroMasque ? <> · n° {numero || p.numeroMasque} {!numero && <button onClick={async () => { const r = await lancer(onToast, "voirNumeroRH", { id: p.id }); if (r) setNumero(r.numero || "—"); }} className="text-ls-blue-700 font-bold">voir</button>}</> : null}
          </div>
          <div className="text-[11px] text-slate-500">Déposée {formatDateHeure(p.depot?.at)} par {p.depot?.par?.nom}{p.depot?.parLeSalarie ? " (le salarié)" : ""}
            {p.verification ? ` · ${p.verification.decision === "valide" ? "validée" : "rejetée"} par ${p.verification.par?.nom}${p.verification.motif ? ` : ${p.verification.motif}` : ""}` : ""}</div>
        </div>
        <Etiquette classe={COULEUR_ETAT[etat] || "bg-slate-100"}>{STATUTS_PIECE[etat] || etat}</Etiquette>
      </div>
      <div className="flex flex-wrap gap-1.5 pl-10">
        <button onClick={() => ouvrir(onToast, p.id)} className="px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-sm text-xs font-bold flex items-center gap-1"><Eye className="w-3.5 h-3.5" /> Ouvrir</button>
        {gestion && p.statut === "a_verifier" && <>
          <button onClick={() => lancer(onToast, "verifierPieceRH", { id: p.id, decision: "valide" }, "Pièce validée")} className="px-2.5 py-1 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-sm text-xs font-bold flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Valider</button>
          <button onClick={() => setDecision("rejete")} className="px-2.5 py-1 rounded-full bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1"><X className="w-3.5 h-3.5" /> Rejeter</button>
        </>}
        {enVigueur(p) && onNouvelleVersion && <button onClick={() => onNouvelleVersion(p)} className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1"><Upload className="w-3.5 h-3.5" /> Nouvelle version</button>}
        {gestion && enVigueur(p) && <button onClick={() => setDecision("archive")} className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1"><Archive className="w-3.5 h-3.5" /> Archiver</button>}
        {versions.length > 0 && <button onClick={() => setVoirVersions(!voirVersions)} className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1"><History className="w-3.5 h-3.5" /> {versions.length} version(s) précédente(s)</button>}
      </div>
      {voirVersions && <div className="pl-3 border-l-2 border-slate-200 ml-4 space-y-1.5">{versions.map((x) => <LignePiece key={x.id} p={x} referentiel={referentiel} gestion={false} onToast={onToast} />)}</div>}
      {decision && <FenetreMotifRH titre={decision === "archive" ? "Archiver la pièce" : "Rejeter la pièce"} onClose={() => setDecision(null)}
        onValider={(motif) => lancer(onToast, decision === "archive" ? "archiverPieceRH" : "verifierPieceRH", { id: p.id, decision: "rejete", motif }, decision === "archive" ? "Pièce archivée" : "Pièce rejetée")} />}
    </div>
  );
}

function FenetreMotifRH({ titre, onClose, onValider }) {
  const [m, setM] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={titre} onClose={onClose}>
      <Champ label="Motif" requis><input value={m} onChange={(e) => setM(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={m.trim().length < 4 || envoi} onClick={async () => { setEnvoi(true); if (await onValider(m)) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Confirmer"}</button>
    </Fenetre>
  );
}

/** Dépôt d'une pièce ou d'une nouvelle version (même type) */
function FenetrePiece({ matricule, referentiel, gestion, remplace, onClose, onToast }) {
  const types = referentiel.types.filter((t) => gestion || !t.confidentiel);
  const [v, setV] = useState({ type: remplace?.type || "", titre: remplace?.titre || "", dateDocument: "", fin: "", categories: remplace?.categories || [], numero: "", emetteur: "", valider: !!gestion });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const t = typePiece(referentiel, v.type);
  const err = controlerPiece(v, referentiel) || (!fichier ? "Joindre le fichier (PDF, JPG ou PNG)." : null);
  const valider = async () => {
    setEnvoi(true);
    try {
      const f = await envoyerFichierDossier(fichier, matricule);
      const r = await lancer(onToast, "deposerPieceRH", { ...v, matricule, fichier: f, remplace: remplace?.id || null }, remplace ? "Nouvelle version enregistrée" : "Pièce enregistrée");
      if (r) { onClose(); return; }
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Fenetre titre={remplace ? `Nouvelle version — ${remplace.titre || remplace.libelleType}` : "Ajouter une pièce"} onClose={onClose}>
      <Champ label="Type de pièce" requis>
        <Select value={v.type} disabled={!!remplace} onChange={(e) => setV({ ...v, type: e.target.value, fin: "", categories: [] })} className={classeChamp}>
          <option value="">Choisir…</option>{types.map((x) => <option key={x.id} value={x.id}>{x.libelle}</option>)}
        </Select>
      </Champ>
      {t && (<>
        <Champ label={t.id === "autre" ? "Titre du document" : "Titre (facultatif)"} requis={t.id === "autre"}><input value={v.titre} onChange={(e) => setV({ ...v, titre: e.target.value })} className={classeChamp} placeholder={t.libelle} /></Champ>
        {t.categories && (
          <Champ label="Catégories" requis>
            <div className="flex flex-wrap gap-1.5">{CATEGORIES_PERMIS.map((c) => (
              <button key={c} type="button" onClick={() => setV({ ...v, categories: v.categories.includes(c) ? v.categories.filter((x) => x !== c) : [...v.categories, c] })}
                className={`px-2.5 py-1 rounded-full text-xs font-bold ${v.categories.includes(c) ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-sm" : "bg-slate-100 text-slate-700"}`}>{c}</button>
            ))}</div>
          </Champ>
        )}
        {t.numero && <Champ label="Numéro (affiché masqué)"><input value={v.numero} onChange={(e) => setV({ ...v, numero: e.target.value })} className={classeChamp} autoComplete="off" /></Champ>}
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date du document"><input type="date" value={v.dateDocument} onChange={(e) => setV({ ...v, dateDocument: e.target.value })} className={classeChamp} /></Champ>
          {t.echeance !== "aucune" && <Champ label="Fin de validité" requis={t.echeance === "obligatoire"}><input type="date" value={v.fin} onChange={(e) => setV({ ...v, fin: e.target.value })} className={classeChamp} /></Champ>}
        </div>
        <Champ label="Émetteur / organisme"><input value={v.emetteur} onChange={(e) => setV({ ...v, emetteur: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Fichier (PDF, JPG ou PNG, 10 Mo au plus)" requis>
          <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFichier(e.target.files?.[0] || null)} className="text-sm" />
        </Champ>
        {gestion && <label className="flex items-center gap-2 text-sm mb-2"><input type="checkbox" checked={v.valider} onChange={(e) => setV({ ...v, valider: e.target.checked })} /> Pièce vérifiée sur l'original : la valider tout de suite</label>}
        {!gestion && <p className="text-xs text-slate-600 mb-2">La pièce sera vérifiée par le service RH.</p>}
      </>)}
      {v.type && err && <p className="text-xs text-red-700 mb-2">{err}</p>}
      <button disabled={!!err || envoi} onClick={valider} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}

/** Pièces d'un salarié groupées par rubrique ; versions précédentes repliées sous la version en vigueur */
function PiecesParRubrique({ siennes, referentiel, gestion, onToast, onNouvelleVersion }) {
  const actuelles = siennes.filter((p) => p.statut !== "remplace");
  const versionsDe = (p) => { const l = []; let x = siennes.find((y) => y.id === p.remplace); while (x) { l.push(x); x = siennes.find((y) => y.id === x.remplace); } return l; };
  return Object.entries(RUBRIQUES).map(([r, titre]) => {
    const ps = actuelles.filter((p) => p.rubrique === r).sort((a, b) => (enVigueur(b) - enVigueur(a)) || (b.depot?.at || 0) - (a.depot?.at || 0));
    if (!ps.length) return null;
    return (
      <Carte key={r} titre={`${titre} (${ps.length})`} Icone={(ICONES_RUBRIQUE[r] || ICONES_RUBRIQUE.autres)[0]} classe={TEINTE[(ICONES_RUBRIQUE[r] || ICONES_RUBRIQUE.autres)[1]]}>
        {ps.map((p) => <LignePiece key={p.id} p={p} referentiel={referentiel} gestion={gestion} onToast={onToast} onNouvelleVersion={onNouvelleVersion} versions={versionsDe(p)} />)}
      </Carte>
    );
  });
}

// ---------------------------------------------------------------- Fiche salarié
function FicheSalarie({ u, salarie: s, pieces, referentiel, personnes, onToast, onRetour }) {
  const [depot, setDepot] = useState(null); // {} = nouvelle pièce ; pièce = nouvelle version
  const [modif, setModif] = useState(false);
  const [journal, setJournal] = useState(null);
  const jour = aujourdhui();
  const siennes = pieces.filter((p) => p.matricule === s.matricule);
  const c = completude(s, pieces, referentiel, jour);
  useEffect(() => (journal !== null ? suivreAuditSalarie(s.matricule, setJournal) : undefined), [journal !== null, s.matricule]); // eslint-disable-line react-hooks/exhaustive-deps
  const compte = personnes.find((p) => p.uid && p.uid === s.uid);
  return (
    <div className="space-y-3">
      <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Tous les salariés</button>
      {/* En-tête de la fiche (habillage du 09/11/2026) : mêmes informations qu'avant */}
      <EnTeteFiche Icone={User} surTitre={`${GROUPES_RH[s.groupe] || s.groupe || "Salarié"}${s.statut === "sorti" ? " · SORTI(E)" : ""}`} numero={s.matricule}
        montant={`${c.ok} / ${c.obligatoires}`} montantLibelle="Pièces" couleur={s.statut === "sorti" ? "#7F7F7F" : c.complet ? "#00B050" : c.manquantes.length || c.expirees.length ? "#DC2626" : "#ED7D31"}
        titre={s.nom} meta={[s.poste || "Poste non renseigné", s.dateEntree && `Entré(e) le ${formatJour(s.dateEntree)}`, `Compte : ${compte ? compte.nom : s.uid ? "rattaché" : "aucun"}`]}>
        <div className="flex flex-wrap gap-1.5">
          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold ${ETATS_CONTRAT[etatContrat(s.contrat || null, jour)]?.couleur || "bg-slate-100 text-slate-600"}`}><FileSignature className="w-3.5 h-3.5" />{s.communautaire && !s.contrat ? "Communautaire" : ETATS_CONTRAT[etatContrat(s.contrat || null, jour)]?.libelle}</span>
          {s.telephone && <a href={`tel:${s.telephone}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 text-teal-800 text-xs font-bold"><Phone className="w-3.5 h-3.5" />{s.telephone}</a>}
        </div>
        <button onClick={() => setModif(true)} className="px-3 py-2 rounded-full bg-white border border-slate-200 shadow-sm hover:bg-slate-50 text-slate-700 text-xs font-bold">Modifier la fiche</button>
      </EnTeteFiche>
      <BlocContrat s={s} onToast={onToast} />
      <Carte titre={`Pièces obligatoires : ${c.ok} / ${c.obligatoires}`} Icone={ClipboardCheck} classe={c.complet ? TEINTE.vert : TEINTE.orange}>
        <div className="flex items-center gap-3">
          <div className="flex-1 h-3 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full bg-gradient-to-r ${c.complet ? "from-emerald-500 to-emerald-400" : "from-ls-orange-600 to-ls-orange-400"}`} style={{ width: `${c.obligatoires ? Math.min(100, (c.ok / c.obligatoires) * 100) : 100}%` }} /></div>
          <span className={`text-sm font-black tabular-nums ${c.complet ? "text-emerald-700" : "text-ls-orange-700"}`}>{c.obligatoires ? Math.round(Math.min(100, (c.ok / c.obligatoires) * 100)) : 100} %</span>
        </div>
        {c.complet ? <p className="flex items-center gap-1.5 text-sm text-emerald-700 font-bold"><CircleCheck className="w-4 h-4" />Dossier complet.</p> : (
          <div className="text-sm space-y-1.5">
            {c.manquantes.length > 0 && <div className="flex gap-2 rounded-xl bg-red-50 border border-red-200 border-l-4 border-l-red-500 px-3 py-2"><CircleAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" /><span className="min-w-0"><b className="text-red-700">Manquantes ({c.manquantes.length}) :</b> {c.manquantes.map((t) => t.libelle).join(", ")}</span></div>}
            {c.aVerifier.length > 0 && <div className="flex gap-2 rounded-xl bg-amber-50 border border-amber-200 border-l-4 border-l-amber-400 px-3 py-2"><Hourglass className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" /><span className="min-w-0"><b className="text-amber-700">À vérifier ({c.aVerifier.length}) :</b> {c.aVerifier.map((t) => t.libelle).join(", ")}</span></div>}
            {c.expirees.length > 0 && <div className="flex gap-2 rounded-xl bg-red-50 border border-red-200 border-l-4 border-l-red-500 px-3 py-2"><AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" /><span className="min-w-0"><b className="text-red-700">Expirées ({c.expirees.length}) :</b> {c.expirees.map((t) => t.libelle).join(", ")}</span></div>}
          </div>
        )}
        <button onClick={() => setDepot({})} className="mt-2 w-full py-2.5 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-2"><Plus className="w-4 h-4" /> Ajouter une pièce</button>
      </Carte>
      <PiecesParRubrique siennes={siennes} referentiel={referentiel} gestion onToast={onToast} onNouvelleVersion={(p) => setDepot(p)} />
      <HistoriqueSalarie key={s.matricule} matricule={s.matricule} nom={s.nom} onToast={onToast} />
      <TracabiliteSalarie matricule={s.matricule} onToast={onToast} />
      <Carte titre="Historique de la fiche" Icone={History} classe={TEINTE.ardoise}>
        <HistoriqueFiche lignes={(s.histo || []).slice().reverse().map((h) => ({ quand: formatDateHeure(h.at), titre: h.action, par: h.par?.nom,
          note: [h.champs ? h.champs.map((k) => `${k} : ${h.avant?.[k] || "—"} → ${h.apres?.[k] || "—"}`).join(" ; ") : "", h.motif].filter(Boolean).join(" · ") }))} />
        {journal === null ? <button onClick={() => setJournal([])} className="mt-2 text-xs font-bold text-ls-blue-700">Afficher le journal d'audit (consultations, dépôts…)</button> : (
          <div className="mt-2 pt-2 border-t-2 border-slate-100">
            {journal.map((a) => <div key={a.id} className="text-xs py-1"><span className="text-slate-500">{formatDateHeure(a.at)}</span> · <b>{ACTIONS_AUDIT[a.action] || a.action}</b> · {a.par?.nom} ({a.role}){a.motif ? ` · ${a.motif}` : ""}</div>)}
            {!journal.length && <p className="text-xs text-slate-500">Aucune entrée.</p>}
          </div>
        )}
      </Carte>
      {depot && <FenetrePiece matricule={s.matricule} referentiel={referentiel} gestion remplace={depot.id ? depot : null} onClose={() => setDepot(null)} onToast={onToast} />}
      {modif && <FenetreSalarie titre="Modifier la fiche" modification initial={{ ...s, motif: "" }} personnes={personnes} onClose={() => setModif(false)}
        onValider={(v) => lancer(onToast, "modifierSalarieRH", { ...v, matricule: s.matricule }, "Fiche modifiée")} />}
    </div>
  );
}

// ---------------------------------------------------------------- Référentiel des pièces (Paramètres)
export function ReferentielPieces({ u, dossiers, onToast }) {
  const [r, setR] = useState(dossiers.referentiel);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setR(dossiers.referentiel), [dossiers.referentiel]);
  if (!peutParametrerRH(u)) return null;
  const maj = (i, champs) => setR({ ...r, types: r.types.map((t, j) => (j === i ? { ...t, ...champs } : t)) });
  return (
    <Carte titre="Pièces attendues par groupe RH">
      <p className="text-xs text-slate-600 mb-2">Pièces obligatoires de chaque groupe, échéances et confidentialité (une pièce confidentielle n'est jamais visible par le salarié).</p>
      {r.types.map((t, i) => (
        <div key={t.id} className="py-2 border-b border-slate-100 last:border-0 space-y-1.5">
          <input value={t.libelle} onChange={(e) => maj(i, { libelle: e.target.value })} className={`${classeChamp} font-bold`} />
          <div className="grid grid-cols-2 gap-2">
            <Select value={t.echeance} onChange={(e) => maj(i, { echeance: e.target.value })} className={classeChamp}>{Object.entries(ECHEANCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={t.confidentiel} onChange={(e) => maj(i, { confidentiel: e.target.checked })} /> Confidentielle</label>
          </div>
          <div className="flex flex-wrap gap-1">{Object.entries(GROUPES_RH).map(([g, l]) => (
            <button key={g} type="button" onClick={() => maj(i, { obligatoirePour: t.obligatoirePour.includes(g) ? t.obligatoirePour.filter((x) => x !== g) : [...t.obligatoirePour, g] })}
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${t.obligatoirePour.includes(g) ? "bg-ls-blue-700 text-white" : "bg-slate-100 text-slate-600"}`}>{l}</button>
          ))}</div>
        </div>
      ))}
      <button onClick={() => setR({ ...r, types: [...r.types, { id: `type_${Date.now().toString(36)}`, libelle: "Nouveau type de pièce", rubrique: "autres", echeance: "facultative", numero: false, obligatoirePour: [], confidentiel: false }] })}
        className="mt-2 text-xs font-bold text-ls-blue-700">+ Ajouter un type de pièce</button>
      <Champ label="Alertes avant échéance (jours, séparés par des virgules)" className="mt-3">
        <input value={r.paliers.join(", ")} onChange={(e) => setR({ ...r, paliers: e.target.value.split(/[,; ]+/).map(Number).filter((n) => n > 0) })} className={classeChamp} />
      </Champ>
      <button disabled={envoi} onClick={async () => { setEnvoi(true); await lancer(onToast, "enregistrerReferentielRH", r, "Référentiel enregistré"); setEnvoi(false); }}
        className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer le référentiel"}</button>
    </Carte>
  );
}

// ---------------------------------------------------------------- Mon dossier (le salarié, mot de passe personnel)
export function MonDossier({ session, onMenu, onToast }) {
  const [fiche, setFiche] = useState(null);
  const [pieces, setPieces] = useState([]);
  const [referentiel, setReferentiel] = useState(fusionnerReferentiel(null));
  const [depot, setDepot] = useState(null);
  useEffect(() => suivreMaFiche(session.uid, setFiche), [session.uid]);
  useEffect(() => suivreMesPieces(session.uid, setPieces), [session.uid]);
  useEffect(() => suivreReferentielRH(setReferentiel), []);
  const jour = aujourdhui();
  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white flex items-center justify-center shadow-md shrink-0 p-1"><Logo size={32} /></div>
            <div className="min-w-0">
              <div className="font-black text-base tracking-tight leading-tight">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
              <div className="text-ls-orange-300 text-[10px] font-mono tracking-widest leading-tight">MON DOSSIER RH</div>
            </div>
          </div>
          <button onClick={onMenu} title="Mon compte" className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ls-blue-800 hover:bg-ls-blue-900 text-sm border border-ls-blue-500 max-w-[55vw]">
            <User className="w-4 h-4 text-ls-orange-400 shrink-0" /><span className="truncate">{session.nom}</span>
          </button>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-3">
        {fiche === null ? <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-ls-blue-700 animate-spin" /></div>
          : fiche === false ? (
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> Aucun dossier n'est encore rattaché à votre compte. Adressez-vous au service RH.</div>
          ) : (<>
            <Carte titre={fiche.nom}>
              <div className="text-sm"><b>{fiche.matricule}</b> · {GROUPES_RH[fiche.groupe] || fiche.groupe}{fiche.poste ? ` · ${fiche.poste}` : ""}</div>
              {(() => { const c = completude(fiche, pieces, referentiel, jour); return !c.complet && c.obligatoires ? (
                <p className="text-xs text-amber-800 mt-1">À fournir ou à renouveler : {[...c.manquantes, ...c.expirees].map((t) => t.libelle).join(", ") || "pièces en cours de vérification"}</p>) : null; })()}
              <button onClick={() => setDepot({})} className="mt-2 w-full py-2.5 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-2"><Upload className="w-4 h-4" /> Déposer une pièce</button>
            </Carte>
            <PiecesParRubrique siennes={pieces} referentiel={referentiel} gestion={false} onToast={onToast} onNouvelleVersion={(p) => setDepot(p)} />
            {!pieces.length && <p className="text-sm text-slate-500 text-center">Aucune pièce dans votre dossier pour l'instant.</p>}
            {depot && <FenetrePiece matricule={fiche.matricule} referentiel={referentiel} gestion={false} remplace={depot.id ? depot : null} onClose={() => setDepot(null)} onToast={onToast} />}
          </>)}
      </main>
    </div>
  );
}
