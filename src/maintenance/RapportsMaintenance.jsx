// =============================================================
// Maintenance V5 — lot M3 (cahier intégral V5.0, §19, §22) : historique et rapports (indicateurs par site et période,
// délais des pièces, qualité des saisies, discipline des photos, anomalies interservices, chronologie d'un matériel)
// avec exports PDF / tableur ; bloc « anomalies OPÉRATIONS » de la Direction sur le tableau de bord.
// Logique : functions/shared/maintenance/rapports.js.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Loader2, Download, AlertTriangle } from "lucide-react";
import { collection, getDocs, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure, telechargerCsv, BoutonPdf } from "../caisse/ui";
import { nouveauDocument } from "../caisse/pdf";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { ENGINS } from "../data/parc";
import { ETATS, NOMS_SYSTEMES, jourDe, cleMateriel } from "../../functions/shared/maintenance/etats.js";
import { FAMILLES_PIECES } from "../../functions/shared/maintenance/pieces.js";
import {
  ETAPES_DELAI, delaisPar, goulot, indicateursSite, qualiteSaisies, disciplinePhotos, statsAnomalies, chronologieMateriel, comparerAnomalie, NATURES_ANOMALIE,
} from "../../functions/shared/maintenance/rapports.js";
import { HORS_SITE } from "../../functions/shared/operations/index.js";
import { commandeMnt } from "./maintenance-service";

const aujourdhui = () => jourDe(Date.now());
const jourFr = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const lire = async (nom) => { try { return (await getDocs(collection(db, nom))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) { console.error(nom, e); return []; } };
const h = (x) => (x == null ? "—" : `${String(x).replace(".", ",")} h`);

// ---------------------------------------------------------------- Rapports
export function RapportsMaintenance({ session, sites, entries, journalPneus = [], onBack, onToast }) {
  const [donnees, setDonnees] = useState(null);
  const [onglet, setOnglet] = useVuePersistante("mnt-rapports", "indicateurs");
  const [site, setSite] = useState("");
  const [du, setDu] = useState(`${aujourdhui().slice(0, 8)}01`);
  const [au, setAu] = useState(aujourdhui());
  const [critere, setCritere] = useState("fournisseur");
  const [materiel, setMateriel] = useState("");
  useEffect(() => {
    Promise.all(["mnt_parc", "mnt_episodes", "mnt_historique", "mnt_journaux", "mnt_demandes", "ops_anomalies_materiel", "mnt_photos"].map(lire))
      .then(([parc, episodes, historique, journaux, demandes, anomalies, photos]) => setDonnees({ parc, episodes, historique, journaux, demandes, anomalies, suivis: Object.fromEntries(photos.map((p) => [p.id, p])) }));
  }, []);
  if (!donnees) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const filtre = { du, au, site };
  const sitesListe = site ? [site] : [...new Set([...sites, HORS_SITE].filter((s) => donnees.parc.some((m) => m.site === s) || donnees.journaux.some((j) => j.site === s)))];
  const ind = indicateursSite({ ...donnees, entries, ...filtre });
  const demandesP = donnees.demandes.filter((d) => (!site || d.site === site) && d.soumiseLe && jourDe(d.soumiseLe) >= du && jourDe(d.soumiseLe) <= au);
  const delais = delaisPar(demandesP, critere);
  const gl = goulot(demandesP);
  const photos = disciplinePhotos({ entries, suivis: donnees.suivis, ...filtre });
  const anom = statsAnomalies(donnees.anomalies, filtre);
  const chrono = materiel ? chronologieMateriel(materiel, { historique: donnees.historique, entries, demandes: donnees.demandes, journalPneus }) : [];
  const sousTitre = `${site || "Tous les sites"} · du ${jourFr(du)} au ${jourFr(au)}`;

  // Tables d'export (mêmes données que l'écran)
  const tables = {
    indicateurs: () => ({ titre: "Indicateurs de maintenance", entete: ["Indicateur", "Valeur"], lignes: [
      ["Matériels", ind.materiels], ["Disponibilité moyenne", ind.disponibilite == null ? "—" : `${ind.disponibilite} %`], ["Immobilisations", ind.immobilisations], ["Durée moyenne d'arrêt", h(ind.dureeMoyenneH)],
      ["Immobilisations > 48 h", ind.plus48], ["Pannes", ind.pannes], ["Entretiens / vidanges", ind.entretiens], ["Lavages", ind.lavages], ["Accidents / incidents", ind.accidents], ["Incidents de pneus", ind.incidentsPneus],
      ["Coût des pièces demandées", formatF(ind.coutTotal)], ["dont pannes / réparations", formatF(ind.coutPannes)], ["dont entretien préventif", formatF(ind.coutEntretiens)],
      ["dont stock, consommables, autres", formatF(ind.coutAutres)], ...ind.systemes.map(([k, n]) => [`Pannes : ${NOMS_SYSTEMES[k] || "non diagnostiquées"}`, n]), ...ind.coutsMateriel.slice(0, 15).map(([k, v]) => [`Coût ${k}`, formatF(v)])] }),
    delais: () => ({ titre: `Délais des pièces par ${critere}`, entete: ["Critère", "Demandes", "Approbation (h)", "Total jusqu'au montage (h)", ...ETAPES_DELAI.slice(1).map((e) => `${e[1]} (h)`)],
      lignes: delais.map((g) => [g.cle, g.n, g.approbationH ?? "", g.totalH ?? "", ...ETAPES_DELAI.slice(1).map((e) => g.etapesH[e[0]] ?? "")]) }),
    qualite: () => ({ titre: "Qualité des saisies", entete: ["Site", "Jours", "Journaux signés", "Jours sans saisie", "Confirmations RAS", "Corrections après signature", "Dernier journal"],
      lignes: sitesListe.map((s) => { const q = qualiteSaisies({ journaux: donnees.journaux, du, au, site: s }); return [s, q.jours, q.signes, q.sansSaisie.length, q.ras, q.corrections, jourFr(q.derniere)]; }) }),
    photos: () => ({ titre: "Discipline des justificatifs photo", entete: ["Dossiers", "Complets", "Régularisés", "Orange", "Rouges (> 168 h)", "Retard moyen de régularisation"],
      lignes: [[photos.dossiers, photos.complets, photos.regularises, photos.orange, photos.rouges, h(photos.retardMoyenH)]] }),
    anomalies: () => ({ titre: "Anomalies OPÉRATIONS / MAINTENANCE", entete: ["Date", "Site", "Matériel", "Nature", "Signalé par", "État Maintenance au signalement", "Divergence", "Résolue le", "Conclusion"],
      lignes: donnees.anomalies.filter((a) => (!site || a.site === site) && jourDe(a.at) >= du && jourDe(a.at) <= au).sort((a, b) => b.at - a.at)
        .map((a) => [formatDateHeure(a.at), a.site, a.immat, NATURES_ANOMALIE[a.nature], a.par?.nom, ETATS[a.comparaison?.etat]?.nom || "", a.comparaison?.divergence || a.comparaison?.siteDivergent ? "OUI" : "", a.resoluLe ? formatDateHeure(a.resoluLe) : "", a.resolution || ""]) }),
    chronologie: () => ({ titre: `Chronologie ${materiel}`, entete: ["Date", "Événement", "Détail", "Site", "Par"], lignes: chrono.map((x) => [formatDateHeure(x.at), x.quoi, x.detail, x.site || "", x.par || ""]) }),
  };
  const csv = () => {
    const t = tables[onglet]();
    telechargerCsv(`maintenance-${onglet}-${du}_${au}.csv`, [[`LS LOGISTIC & TRANSPORT — Maintenance — ${t.titre}`], ["Période", sousTitre], ["Généré le", formatDateHeure(Date.now())], ["Nombre de lignes", String(t.lignes.length)], [], t.entete, ...t.lignes]);
  };
  const pdf = async () => {
    const t = tables[onglet]();
    const { tableau, enregistrer } = await nouveauDocument(t.titre, `${sousTitre} · ${t.lignes.length} ligne(s)`, session?.nom, t.entete.length > 6, "MAINTENANCE");
    tableau({ head: [t.entete], body: t.lignes.length ? t.lignes.map((l) => l.map(String)) : [[{ content: "Aucune donnée.", colSpan: t.entete.length }]], styles: { fontSize: t.entete.length > 6 ? 7 : 8.5 } });
    enregistrer(`maintenance-${onglet}-${du}_${au}.pdf`);
  };
  const ONGLETS = { indicateurs: "Indicateurs", delais: "Délais pièces", qualite: "Saisies", photos: "Photos", anomalies: "Anomalies", chronologie: "Chronologie" };
  return (
    <div className="p-4 space-y-3 max-w-4xl mx-auto">
      <button onClick={onBack} className="text-sm font-bold text-ls-blue-700 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Accueil</button>
      <h2 className="text-xl font-black text-ls-blue-700">Historique & rapports</h2>
      <Carte titre="Filtres">
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={`${classeChamp} mb-2`} aria-label="Site"><option value="">Tous les sites</option>{[...sites, HORS_SITE].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" value={du} max={au} onChange={(e) => e.target.value && setDu(e.target.value)} className={classeChamp} aria-label="Du" />
          <input type="date" value={au} min={du} onChange={(e) => e.target.value && setAu(e.target.value)} className={classeChamp} aria-label="Au" />
        </div>
      </Carte>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(ONGLETS).map(([k, l]) => <button key={k} onClick={() => setOnglet(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 ${onglet === k ? "bg-ls-blue-700 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>)}
      </div>

      {onglet === "indicateurs" && (<>
        <div className="grid grid-cols-3 gap-2">
          {[["Disponibilité moyenne", ind.disponibilite == null ? "—" : `${String(ind.disponibilite).replace(".", ",")} %`], ["Immobilisations", ind.immobilisations], ["Durée moyenne d'arrêt", h(ind.dureeMoyenneH)],
            ["Pannes", ind.pannes], ["Immobilisés > 48 h", ind.plus48], ["Coût des pièces", formatF(ind.coutTotal)], ["Coût pannes / réparations", formatF(ind.coutPannes)], ["Coût entretien préventif", formatF(ind.coutEntretiens)], ["Entretiens", ind.entretiens], ["Lavages", ind.lavages], ["Accidents / pneus", `${ind.accidents} / ${ind.incidentsPneus}`]].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-white border-2 border-slate-200 p-2.5"><div className="text-lg font-black">{v}</div><div className="text-[11px] font-bold text-slate-500 leading-tight">{l}</div></div>
          ))}
        </div>
        <Carte titre="Types de panne récurrents">{ind.systemes.length ? ind.systemes.map(([k, n]) => <div key={k} className="flex justify-between text-sm py-0.5"><span>{NOMS_SYSTEMES[k] || "Diagnostic à compléter"}</span><b>{n}</b></div>) : <p className="text-sm text-slate-500">Aucune panne.</p>}</Carte>
        <Carte titre="Coûts des pièces par matériel">{ind.coutsMateriel.length ? ind.coutsMateriel.slice(0, 20).map(([k, v]) => <div key={k} className="flex justify-between text-sm py-0.5"><span>{k}</span><b>{formatF(v)}</b></div>) : <p className="text-sm text-slate-500">Aucune demande de pièces.</p>}</Carte>
        <Carte titre="Coûts des pièces par système">{ind.coutsFamille.map(([k, v]) => <div key={k} className="flex justify-between text-sm py-0.5"><span>{FAMILLES_PIECES[k] || k}</span><b>{formatF(v)}</b></div>)}</Carte>
      </>)}

      {onglet === "delais" && (<>
        <div className="flex gap-2 items-center"><span className="text-sm">Par</span>
          <Select value={critere} onChange={(e) => setCritere(e.target.value)} className={classeChamp}>{[["fournisseur", "fournisseur"], ["piece", "pièce"], ["modele", "modèle"], ["site", "site"], ["urgence", "urgence"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </div>
        {gl && <div className="rounded-xl bg-amber-50 border-2 border-amber-300 p-3 text-sm text-amber-900">Goulot d'étranglement : <b>{gl.libelle}</b> ({h(gl.moyenneH)} en moyenne sur {gl.n} demande(s)).</div>}
        <Carte titre={`${demandesP.length} demande(s) de pièces`}>
          {delais.map((g) => (
            <div key={g.cle} className="py-1.5 border-b border-slate-100 last:border-0 text-xs">
              <div className="flex justify-between"><b>{g.cle}</b><span>{g.n} demande(s) · approbation {h(g.approbationH)} · total {h(g.totalH)}</span></div>
              <div className="text-slate-500">{ETAPES_DELAI.slice(1).filter((e) => g.etapesH[e[0]] != null).map((e) => `${e[1]} ${h(g.etapesH[e[0]])}`).join(" · ")}</div>
            </div>
          ))}
          {!delais.length && <p className="text-sm text-slate-500">Aucune demande sur la période.</p>}
        </Carte>
      </>)}

      {onglet === "qualite" && (
        <Carte titre="Qualité des saisies (journaux)">
          {sitesListe.map((s) => { const q = qualiteSaisies({ journaux: donnees.journaux, du, au, site: s }); return (
            <div key={s} className="py-1.5 border-b border-slate-100 last:border-0 text-sm">
              <div className="flex justify-between"><b>{s}</b><span>{q.signes} / {q.jours} jours signés</span></div>
              <div className="text-xs text-slate-500">{q.sansSaisie.length} jour(s) sans saisie · {q.ras} RAS · {q.corrections} correction(s) après signature · dernier {jourFr(q.derniere) || "—"}</div>
            </div>
          ); })}
        </Carte>
      )}

      {onglet === "photos" && (
        <div className="grid grid-cols-3 gap-2">
          {[["Dossiers", photos.dossiers], ["Complets", photos.complets], ["Régularisés", photos.regularises], ["À compléter", photos.orange], ["Rouges (> 168 h)", photos.rouges], ["Retard moyen", h(photos.retardMoyenH)]].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-white border-2 border-slate-200 p-2.5"><div className="text-lg font-black">{v}</div><div className="text-[11px] font-bold text-slate-500">{l}</div></div>
          ))}
        </div>
      )}

      {onglet === "anomalies" && (<>
        <div className="grid grid-cols-4 gap-2">
          {[["Signalées", anom.total], ["Divergentes", anom.divergentes], ["Ouvertes", anom.ouvertes], ["Délai de résolution", h(anom.delaiMoyenH)]].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-white border-2 border-slate-200 p-2.5"><div className="text-lg font-black">{v}</div><div className="text-[11px] font-bold text-slate-500">{l}</div></div>
          ))}
        </div>
        <Carte titre="Anomalies de la période">
          {tables.anomalies().lignes.map((l, i) => <div key={i} className="text-xs py-1 border-b border-slate-100">{l[0]} · <b>{l[2]}</b> ({l[1]}) · {l[3]} · {l[4]} · Maintenance : {l[5]}{l[6] ? " · 🔴 divergence" : ""}{l[7] ? ` · résolue ${l[7]}` : " · ouverte"}</div>)}
        </Carte>
      </>)}

      {onglet === "chronologie" && (<>
        <Select value={materiel} onChange={(e) => setMateriel(e.target.value)} className={classeChamp}><option value="">Choisir un matériel…</option>{ENGINS.filter((e) => e.famille !== "ATTELAGES").map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</Select>
        <Carte titre={materiel ? `${chrono.length} événement(s)` : "Chronologie"}>
          {chrono.map((x, i) => <div key={i} className="text-xs py-1 border-b border-slate-100"><span className="text-slate-500">{formatDateHeure(x.at)}</span> · <b>{x.quoi}</b> · {x.detail}{x.site ? ` · ${x.site}` : ""}{x.par ? ` · ${x.par}` : ""}</div>)}
          {materiel && !chrono.length && <p className="text-sm text-slate-500">Aucun événement.</p>}
        </Carte>
      </>)}

      <div className="flex justify-end gap-2">
        <button onClick={csv} className="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1"><Download className="w-4 h-4" /> Tableur (CSV)</button>
        <BoutonPdf onExporter={pdf} onToast={onToast} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Vue Direction : anomalies OPÉRATIONS comparées (§19)
export function AnomaliesDG({ parc, onToast, dg = false, peutResoudre = () => false }) {
  const [note, setNote] = useState("");
  const [l, setL] = useState([]);
  const [voir, setVoir] = useState(null);
  useEffect(() => onSnapshot(collection(db, "ops_anomalies_materiel"), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([])), []);
  const maintenant = Date.now();
  const ouvertes = l.filter((a) => !a.resoluLe).sort((a, b) => b.at - a.at);
  if (!ouvertes.length) return null;
  const relancer = async (a) => { try { await commandeMnt("relancerAnomalieMateriel", { id: a.id }); onToast("✅ Responsable notifié"); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } };
  return (
    <Carte titre={`Anomalies signalées par les Opérations (${ouvertes.length})`}>
      <div className="text-[11px] space-y-0.5">
        {ouvertes.map((a) => {
          const m = parc.find((x) => x.cle === cleMateriel(a.immat));
          const c = comparerAnomalie(a, m, maintenant);
          return (
            <button key={a.id} onClick={() => setVoir({ a, m, c })} className="w-full text-left flex items-center gap-1.5 py-1 border-b border-slate-100">
              <span className="w-3">{c.niveau === "rouge" ? "🔴" : c.niveau === "a_verifier" ? "🟡" : "🟢"}</span>
              <b className="w-20 shrink-0">{a.immat}</b>
              <span className="w-20 shrink-0 truncate">{a.site}{c.siteDivergent ? ` ≠ ${m?.site}` : ""}</span>
              <span className="flex-1 truncate">{NATURES_ANOMALIE[a.nature]} · {a.par?.nom} · {formatDateHeure(a.at)}</span>
              <span className="shrink-0 font-bold">{ETATS[c.etat]?.nom}</span>
            </button>
          );
        })}
      </div>
      {voir && (
        <Fenetre titre={`${voir.a.immat} — Opérations / Maintenance`} onClose={() => setVoir(null)}>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-50 p-2"><div className="font-black text-ls-blue-800 mb-1">OPÉRATIONS</div>
              <div>{NATURES_ANOMALIE[voir.a.nature]}</div><div>Gravité : {voir.a.gravite}</div><div>{voir.a.description}</div><div className="text-slate-500 mt-1">{voir.a.par?.nom} · {formatDateHeure(voir.a.at)} · {voir.a.site}</div>
              <div className="text-slate-500">Au signalement, Maintenance : {ETATS[voir.a.maintenanceAuSignalement?.etat]?.nom || "—"}</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="font-black text-ls-blue-800 mb-1">MAINTENANCE</div>
              <div>{ETATS[voir.c.etat]?.nom}{voir.m?.motif ? ` · ${voir.m.motif}` : ""}</div><div>Depuis {formatDateHeure(voir.m?.depuis)}</div><div>Dernière confirmation : {voir.m?.confirmeLe ? formatDateHeure(voir.m.confirmeLe) : "jamais"}</div>
              <div>{voir.m?.panneActive ? "Ticket panne actif" : "Aucun ticket actif"} · site {voir.m?.site || "—"}</div></div>
          </div>
          {voir.c.divergence && <p className="text-xs text-red-700 font-bold mt-2"><AlertTriangle className="w-3.5 h-3.5 inline" /> Divergence de disponibilité entre les deux services.</p>}
          {voir.c.aVerifier && <p className="text-xs text-amber-700 mt-1">Données Maintenance anciennes ou antérieures au signalement : à vérifier.</p>}
          {dg && <button onClick={() => relancer(voir.a)} className="mt-3 w-full py-2.5 rounded-lg bg-ls-blue-700 text-white font-bold text-sm">Notifier le responsable compétent</button>}
          {dg && <p className="text-[11px] text-slate-500 mt-1">La Direction consulte le constat sans le modifier ; la résolution est faite par la Maintenance ou les Opérations.</p>}
          {peutResoudre(voir.a) && (<div className="mt-3">
            <Champ label="Vérification faite et conclusion" requis><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
            <button disabled={note.trim().length < 4} onClick={async () => { try { await commandeMnt("resoudreAnomalieMateriel", { id: voir.a.id, note }); onToast("✅ Anomalie résolue"); setVoir(null); setNote(""); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } }}
              className="w-full py-2.5 rounded-lg bg-emerald-600 disabled:bg-slate-300 text-white font-bold text-sm">Marquer résolue</button>
          </div>)}
        </Fenetre>
      )}
    </Carte>
  );
}
