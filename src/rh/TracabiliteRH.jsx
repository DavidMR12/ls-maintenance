// =============================================================
// Module RH V2 — lot RH2 : traçabilité d'un salarié (parcours véhicules, pannes, incidents de pneus, épisodes
// d'absence, signaux rouges trimestriels) et liste des signaux rouges du tableau RH. Données calculées par le serveur
// (rh_parcours, rh_alertes_rouges : functions/rh-tracabilite.js) ; un signal rouge = « dossier à examiner ».
// =============================================================
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, Download, Truck, Wrench, CircleDot, CalendarX, Siren, Inbox, Info, Route, CalendarRange } from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { Bandeau, ChiffreBandeau } from "../habillage";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Fenetre, Champ, classeChamp, formatDateHeure, telechargerCsv } from "../caisse/ui";
import { TYPES_INCIDENT_PNEU, INDICATEURS } from "../../functions/shared/rh/tracabilite.js";
import { commandeRH } from "./rh-service";

const jourFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const dateMs = (ms) => (ms ? jourFr(new Date(ms).toISOString()) : "—");
const ATTRIBUTION = {
  confirme: ["Confirmé", "bg-red-100 text-red-800"], a_confirmer: ["À confirmer", "bg-amber-100 text-amber-900"],
  a_attribuer: ["À attribuer", "bg-slate-100 text-slate-600"], non_determine: ["Non déterminé", "bg-slate-100 text-slate-600"],
};
const Etiquette = ({ classe, children }) => <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${classe}`}>{children}</span>;
async function lancer(onToast, type, data, message) {
  try { const r = await commandeRH(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}

// ---------------------------------------------------------------- Fiche salarié
export function TracabiliteSalarie({ matricule, onToast }) {
  const [p, setP] = useState(undefined);
  useEffect(() => onSnapshot(doc(db, "rh_parcours", matricule), (s) => setP(s.exists() ? s.data() : null), () => setP(null)), [matricule]);
  if (p === undefined) return null;
  if (!p) return <Carte titre="Traçabilité (conduite, incidents, absences)" Icone={Route} classe={TEINTE.indigo}><p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Pas encore calculée pour ce salarié (calcul toutes les 6 heures, ou « Recalculer » sur le Tableau).</p></Carte>;
  return <VueTracabilite p={p} matricule={matricule} onToast={onToast} />;
}
export function VueTracabilite({ p, matricule }) {
  const [t, setT] = useState(null);
  const [camion, setCamion] = useState("");
  const trimestres = Object.keys(p.trimestres || {}).sort().reverse();
  const tr = t || trimestres[0];
  const q = p.trimestres[tr];
  const dans = (d) => d >= q.du && d <= q.au;
  const sessions = p.sessions.filter((s) => dans(s.date) && (!camion || s.immat === camion));
  const incidents = p.incidents.filter((i) => dans(new Date(i.at).toISOString().slice(0, 10)));
  const episodes = p.episodes.filter((e) => dans(e.debut));
  const camions = [...new Set(p.sessions.filter((s) => dans(s.date)).map((s) => s.immat))];
  const exporter = () => {
    const lignes = sessions.map((s) => [jourFr(s.date), s.immatAffichee, s.trajet || "", s.mission || "", s.source === "convoi" ? `Convoi ${s.convoi}` : "Pointage", s.statut === "valide" ? "Validé" : "À confirmer"]);
    telechargerCsv(`parcours-${matricule}-${tr}.csv`, [[`Parcours véhicules — ${p.nom} (${matricule}) — ${tr}`], ["Généré le", formatDateHeure(Date.now())], ["Nombre de lignes", String(lignes.length)], [],
      ["Date", "Immatriculation", "Trajet", "Mission", "Source", "Statut"], ...lignes]);
    commandeRH("tracerExportRH", { objet: `Parcours ${matricule} ${tr}`, format: "csv", lignes: lignes.length }).catch(() => {});
  };
  return (
    <>
      <Carte titre="Vue trimestre" Icone={CalendarRange} classe={TEINTE.indigo}>
        <Select value={tr} onChange={(e) => { setT(e.target.value); setCamion(""); }} className={`${classeChamp} mb-2`} aria-label="Trimestre">
          {trimestres.map((x) => <option key={x} value={x}>{x.replace("-", " · ")} (du {jourFr(q && x === tr ? q.du : p.trimestres[x].du)} au {jourFr(p.trimestres[x].au)})</option>)}
        </Select>
        <Bandeau className="!p-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <ChiffreBandeau libelle="Camions" valeur={q.compteurs.camions} />
            <ChiffreBandeau libelle="Pannes" valeur={q.compteurs.pannes} alerte={q.signaux.some((s) => s.indicateur === "pannes")} />
            <ChiffreBandeau libelle="Pneus" valeur={q.compteurs.pneus} alerte={q.signaux.some((s) => s.indicateur === "pneus")} />
            <ChiffreBandeau libelle="Absences" valeur={q.compteurs.absences} alerte={q.signaux.some((s) => s.indicateur === "absences")} />
          </div>
        </Bandeau>
        {q.signaux.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {q.signaux.map((s) => <Etiquette key={s.indicateur} classe="bg-red-600 text-white inline-flex items-center gap-1"><Siren className="w-3 h-3" /> {s.texte}</Etiquette>)}
          </div>
        )}
        <p className="text-[11px] text-slate-500 mt-2 flex items-start gap-1"><Info className="w-3.5 h-3.5 shrink-0 text-ls-blue-500" />Un signal rouge signifie « dossier à examiner », jamais une sanction. Courriers et demandes d'explication : lot RH3.</p>
      </Carte>

      <Carte titre="Parcours véhicules" Icone={Truck} classe={TEINTE.bleu}>
        <div className="text-xs text-slate-600 mb-2 rounded-xl bg-ls-blue-50/60 border border-ls-blue-100 px-2.5 py-1.5 flex items-center gap-1.5"><Truck className="w-4 h-4 text-ls-blue-600 shrink-0" /><span>{camions.length} véhicule(s) distinct(s) · {new Set(sessions.filter((s) => s.statut === "valide").map((s) => s.date)).size} jour(s) de conduite attestés{p.sessions.length ? ` · dernier : ${[...p.sessions].sort((a, b) => b.debut - a.debut)[0].immatAffichee}` : ""}</span></div>
        <div className="flex gap-2 mb-1">
          <Select value={camion} onChange={(e) => setCamion(e.target.value)} className={classeChamp} aria-label="Camion">
            <option value="">Tous les véhicules</option>{camions.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <button onClick={exporter} disabled={!sessions.length} className="px-3 rounded-xl bg-white border-2 border-slate-200 text-ls-blue-700 disabled:opacity-40" title="Export CSV"><Download className="w-4 h-4" /></button>
        </div>
        {sessions.map((s, i) => (
          <div key={i} className="py-1.5 border-b border-slate-100 last:border-0 text-xs flex items-center gap-2">
            <span className="w-20 shrink-0 text-slate-500 tabular-nums">{jourFr(s.date)}</span>
            <b className="w-24 shrink-0 font-mono">{s.immatAffichee}</b>
            <span className="flex-1 truncate">{s.trajet || s.site || ""}{s.mission ? ` · ${s.mission}` : ""}</span>
            <Etiquette classe={s.statut === "valide" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}>{s.source === "convoi" ? "Convoi" : "Pointage ?"}</Etiquette>
          </div>
        ))}
        {!sessions.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Truck className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune conduite sur ce trimestre.</p>}
        {sessions.some((s) => s.source === "pointage") && <p className="text-[11px] text-slate-500 mt-1">« Pointage ? » : véhicule déclaré au Pointage, à confirmer (pas encore prouvé par un convoi).</p>}
        {p.anomalies?.filter((a) => dans(a.date)).map((a) => (
          <div key={a.date} className="mt-1 text-xs text-amber-800 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> {jourFr(a.date)} : {a.situation === "manquant" ? "aucun pointage" : `« ${a.situation} » au Pointage`} mais conduite prouvée par un convoi (à vérifier).</div>
        ))}
      </Carte>

      {["panne", "pneu"].map((type) => {
        const l = incidents.filter((i) => i.type === type);
        return (
          <Carte key={type} titre={type === "panne" ? `Pannes pendant ses périodes de conduite (${l.length})` : `Incidents pneumatiques (${l.length})`}>
            <div className="flex items-center gap-1.5 mb-1"><span className={`w-7 h-7 rounded-lg flex items-center justify-center text-white ${type === "panne" ? "bg-red-500" : "bg-slate-700"}`}>{type === "panne" ? <Wrench className="w-4 h-4" /> : <CircleDot className="w-4 h-4" />}</span><span className="text-[11px] text-slate-500">{type === "panne" ? "Pannes survenues pendant qu'il conduisait" : "Incidents de pneus attribués"}</span></div>
            {l.map((i) => {
              const [lib, cls] = ATTRIBUTION[i.attribution.statut] || [i.attribution.statut, "bg-slate-100"];
              return (
                <div key={i.id} className="py-1.5 border-b border-slate-100 last:border-0 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-slate-500 tabular-nums">{dateMs(i.at)}</span>
                    <b className="w-24 shrink-0 font-mono">{i.immatAffichee}</b>
                    <span className="flex-1 truncate">{type === "pneu" ? `${TYPES_INCIDENT_PNEU[i.nature] || ""} · ${i.position}` : i.description || "Panne"}</span>
                    <Etiquette classe={cls}>{lib}</Etiquette>
                  </div>
                  {type === "panne" && (i.ot || i.etat) && <div className="text-[11px] text-slate-600 pl-20">{i.ot ? `Ticket ${i.ot}` : "Ticket"}{i.etat ? ` · ${i.etat}` : ""}{i.site ? ` · ${i.site}` : ""}</div>}
                  <div className="text-[11px] text-slate-500 pl-20">{i.attribution.source === "convoi" ? `Prouvé par le convoi ${i.attribution.convoi}` : i.attribution.source === "manuel" ? `Confirmé par ${i.attribution.par?.nom || "les Opérations"}` : i.attribution.source === "declaration" ? `Chauffeur déclaré par la Maintenance${i.maintenancier ? ` (${i.maintenancier})` : ""}` : i.attribution.statut === "a_confirmer" ? "Conducteur déclaré au Pointage : à confirmer par les Opérations (non compté)" : ""}</div>
                </div>
              );
            })}
            {!l.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucun.</p>}
          </Carte>
        );
      })}

      {(p.pneumatiques || []).length > 0 && (
        <Carte Icone={CircleDot} classe={TEINTE.orange} titre={`Interventions pneumatiques (${(p.pneumatiques || []).filter((x) => dans(x.date)).length})`}>
          <p className="text-[11px] text-slate-500 mb-1">Déclaration pneumatique (formation du 19/10/2026) : chaque changement, pose, réparation ou permutation est lié au maintenancier et attribué au chauffeur concerné. Liste pour information : seul un « Incident pneu » compte dans les signaux.</p>
          {(p.pneumatiques || []).filter((x) => dans(x.date)).map((x) => (
            <div key={`${x.id}-${x.role}`} className="py-1.5 border-b border-slate-100 last:border-0 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-20 shrink-0 text-slate-500 tabular-nums">{String(x.date).split("-").reverse().join("/")}</span>
                <b className="w-24 shrink-0 font-mono">{x.immat}</b>
                <span className="flex-1 truncate">{x.type}{x.position ? ` · ${x.position}` : ""}{x.serie ? ` · n° ${x.serie}` : ""}</span>
                <Etiquette classe={x.role === "chauffeur" ? "bg-amber-100 text-amber-900" : "bg-blue-100 text-blue-800"}>{x.role === "chauffeur" ? "Chauffeur" : "Maintenancier"}</Etiquette>
              </div>
              <div className="text-[11px] text-slate-500 pl-20">{x.site}{x.role === "chauffeur" && x.maintenancier ? ` · par ${x.maintenancier}` : ""}{x.role === "maintenancier" && x.chauffeur ? ` · chauffeur ${x.chauffeur}` : ""}</div>
            </div>
          ))}
        </Carte>
      )}

      {(p.interventions || []).length > 0 && (
        <Carte Icone={Wrench} classe={TEINTE.sarcelle} titre={`Pannes prises en charge (maintenancier) (${(p.interventions || []).filter((x) => dans(new Date(x.at).toISOString().slice(0, 10))).length})`}>
          <p className="text-[11px] text-slate-500 mb-1">Trace des ordres de travail où la personne a été affectée. Ce n'est ni une sanction ni une présomption de responsabilité.</p>
          {(p.interventions || []).filter((x) => dans(new Date(x.at).toISOString().slice(0, 10))).map((x) => (
            <div key={`${x.id}-${x.nom}`} className="py-1.5 border-b border-slate-100 last:border-0 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-20 shrink-0 text-slate-500 tabular-nums">{dateMs(x.at)}</span>
                <b className="w-24 shrink-0 font-mono">{x.immat}</b>
                <span className="flex-1 truncate">{x.ot || ""} · {x.description || (x.type === "panne" ? "Panne" : "Réparation")}</span>
                <Etiquette classe={x.statut === "termine" ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"}>{x.etat}</Etiquette>
              </div>
              <div className="text-[11px] text-slate-500 pl-20">{x.site}{x.affecteLe ? ` · affecté le ${dateMs(x.affecteLe)}` : ""}{x.duree ? ` · ${Math.round(x.duree / 3600000)} h` : ""}{x.resultat ? ` · ${x.resultat}` : ""}</div>
            </div>
          ))}
        </Carte>
      )}

      <Carte titre={`Épisodes d'absence (${episodes.length})`} Icone={CalendarX} classe={TEINTE.rose}>
        {episodes.map((e) => (
          <div key={e.id} className="py-1.5 border-b border-slate-100 last:border-0 text-xs flex items-center gap-2">
            <span className="flex-1">{e.debut === e.fin ? jourFr(e.debut) : `Du ${jourFr(e.debut)} au ${jourFr(e.fin)}`} · {e.jours} jour(s)</span>
            {e.maladie && <Etiquette classe="bg-sky-100 text-sky-800">Maladie</Etiquette>}
            <Etiquette classe={e.justifie ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}>{e.justifie ? "Justifiée" : "Non justifiée"}</Etiquette>
          </div>
        ))}
        {!episodes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><CalendarX className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucun épisode d'absence sur ce trimestre.</p>}
      </Carte>
    </>
  );
}

// ---------------------------------------------------------------- Tableau RH : signaux rouges
export function SignauxRouges({ onOuvrir, onToast }) {
  const [l, setL] = useState([]);
  const [cloture, setCloture] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => onSnapshot(collection(db, "rh_alertes_rouges"), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([])), []);
  const actifs = l.filter((x) => x.statut === "active").sort((a, b) => b.at - a.at);
  const recalculer = async () => { setEnvoi(true); const r = await lancer(onToast, "recalculerTracabiliteRH", {}); if (r) onToast(`✅ Recalcul terminé : ${r.signaux || 0} nouveau(x) signal(aux), ${r.aTraiter || 0} incident(s) à confirmer`); setEnvoi(false); };
  return (
    <Carte titre={`Signaux rouges trimestriels (${actifs.length})`}>
      <p className="text-xs text-slate-500 mb-1">Dossiers à examiner : plus de 3 pannes ou plus de 3 épisodes d'absence dans le trimestre, ou un incident de pneu. Revue humaine, jamais de sanction automatique.</p>
      {actifs.map((x) => (
        <div key={x.id} className="p-2.5 my-1.5 rounded-xl border border-slate-200 border-l-[5px] border-l-red-500 bg-white text-sm flex items-start gap-2 flex-wrap">
          <button onClick={() => onOuvrir(x.matricule)} className="flex-1 min-w-[12rem] text-left">
            <div className="font-bold mot-entier">{x.nom} <span className="text-slate-500 font-normal">· {x.matricule}</span></div>
            <div className="text-xs"><b className="text-red-700 inline-flex items-center gap-1"><Siren className="w-3.5 h-3.5" />{x.texte}</b> · {INDICATEURS[x.indicateur]?.nom} · {x.trimestre}{x.acquittements ? " · pris en charge" : ""}</div>
          </button>
          <button onClick={() => lancer(onToast, "traiterSignalRH", { id: x.id }, "Pris en charge")} className="px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-xs font-bold whitespace-nowrap shadow-sm">Prendre en charge</button>
          <button onClick={() => setCloture(x)} className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-bold">Clore</button>
        </div>
      ))}
      {!actifs.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Siren className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucun signal rouge.</p>}
      <button disabled={envoi} onClick={recalculer} className="mt-2 px-3 py-1.5 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-xs font-bold text-ls-blue-700 inline-flex items-center gap-1 disabled:opacity-50"><RefreshCw className={`w-3.5 h-3.5 ${envoi ? "animate-spin" : ""}`} /> Recalculer maintenant</button>
      {cloture && <FenetreCloture signal={cloture} onToast={onToast} onClose={() => setCloture(null)} />}
    </Carte>
  );
}

// ---------------------------------------------------------------- Tableau RH : pointages à régulariser (§15)
export function PointagesARegulariser({ onOuvrir, onToast }) {
  const [liste, setListe] = useState(null);
  const [classe, setClasse] = useState(null);
  useEffect(() => onSnapshot(doc(db, "rh_regularisation", "liste"), (s) => setListe(s.data() || null), () => setListe(null)), []);
  if (!liste?.lignes?.length) return null;
  return (
    <Carte titre={`Pointages à régulariser (${liste.total})`}>
      <p className="text-xs text-slate-500 mb-1">Journée non renseignée au Pointage : ce n'est pas une absence. Si la personne était absente, saisissez l'absence ou le congé (la ligne disparaît au prochain calcul). Sinon, classez la journée.</p>
      {liste.lignes.map((l) => (
        <div key={l.id} className="p-2.5 my-1.5 rounded-xl border border-slate-200 border-l-[5px] border-l-amber-400 bg-white text-sm flex items-start gap-2">
          <button disabled={!l.matricule} onClick={() => onOuvrir(l.matricule)} className="flex-1 min-w-0 text-left">
            <div className="font-bold mot-entier">{l.nom}{l.matricule ? <span className="text-slate-500 font-normal"> · {l.matricule}</span> : ""}</div>
            <div className="text-xs text-slate-600">{jourFr(l.date)}{l.conduite ? <b className="text-amber-800"> · conduite prouvée par un convoi</b> : ""}</div>
          </button>
          <button onClick={() => setClasse(l)} className="px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-xs font-bold shadow-sm">Classer</button>
        </div>
      ))}
      {classe && <FenetreClassement ligne={classe} onToast={onToast} onClose={() => setClasse(null)} />}
    </Carte>
  );
}
function FenetreClassement({ ligne, onToast, onClose }) {
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Classer — ${ligne.nom}`} onClose={onClose}>
      <p className="text-xs text-slate-600 mb-2">Journée du {jourFr(ligne.date)}. Le Pointage n'est pas modifié.</p>
      <Champ label="Ce qui a été constaté" requis><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={note.trim().length < 4 || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "classerPointageRH", { id: ligne.id, note }, "Journée classée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Classer"}</button>
    </Fenetre>
  );
}
function FenetreCloture({ signal, onToast, onClose }) {
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Clore le signal — ${signal.nom}`} onClose={onClose}>
      <p className="text-xs text-slate-600 mb-2">{signal.texte} ({signal.trimestre}). Le signal reste dans l'historique.</p>
      <Champ label="Décision ou action réalisée" requis><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={note.trim().length < 4 || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "traiterSignalRH", { id: signal.id, clore: true, note }, "Signal clos")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Clore"}</button>
    </Fenetre>
  );
}
