// Module Opérations — lot O3 : rapports journaliers par site (versions, empreinte) et attestation personnelle de
// lecture du responsable des opérations (LCT-001) ; boîte d'alertes (AFF, SEJ, CAM, PAN) et tickets Maintenance.
import Select from "../Select";
import React, { useMemo, useState } from "react";
import { FileCheck2, AlertTriangle, Check, Eye } from "lucide-react";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import {
  contenuRapport, etatLecture, LIBELLES_LECTURE, contextesActifs, estResponsableOps, peutEcrireSur, ecritPartout, peutTraiterTicket,
  REGLES, STATUTS_TICKET, ETATS_CAMION, SERVICES_EQUIPE, jourLocal,
} from "../../functions/shared/operations/index.js";
import { aujourdhuiLocal, fmt, lancer, Bouton, FenetreMotif, ChoixContexte } from "./ui-ops";
import { ConducteursIncidents } from "./ConducteursIncidents";
import { corrigerTexte } from "../correction.js";

const COULEUR_LECTURE = { lu: "bg-emerald-100 text-emerald-800", a_lire: "bg-amber-100 text-amber-900", a_relire: "bg-orange-200 text-orange-900", non_soumis: "bg-slate-200 text-slate-700" };
const Etiquette = ({ classe, children }) => <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${classe}`}>{children}</span>;
const dateFr = (d) => String(d).split("-").reverse().join("/");

// ---------------------------------------------------------------- Rapports
export function Rapports({ u, cfg, contextes, ecriture, actives, convois, equipes, etats, alertes, rapports, attestations, onToast }) {
  const [contexte, setContexte] = useState(ecriture[0] || contextes[0]);
  const [date, setDate] = useState(aujourdhuiLocal());
  const [observations, setObservations] = useState("");
  const [neant, setNeant] = useState(false);
  const [motifNeant, setMotifNeant] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const responsable = estResponsableOps(u, cfg);
  const rapport = rapports.find((r) => r.contexte === contexte && r.date === date) || null;
  const lecture = etatLecture(rapport, attestations);
  const peut = peutEcrireSur(u, cfg, contexte);
  const apercu = useMemo(() => contenuRapport({ contexte, date, convois, affectations: actives, equipes, etats, alertes, observations, neant, motifNeant }),
    [contexte, date, convois, actives, equipes, etats, alertes, observations, neant, motifNeant]);

  // Lectures à effectuer : rapports soumis non attestés (version courante), et sites actifs sans rapport (hier, aujourd'hui)
  const aLire = rapports.map((r) => ({ r, e: etatLecture(r, attestations) })).filter((x) => x.e !== "lu").sort((a, b) => a.r.soumisAt - b.r.soumisAt);
  const jours = [jourLocal(Date.now() - 86400000), jourLocal(Date.now())];
  const nonSoumis = jours.flatMap((j) => contextesActifs(j, { affectations: actives, convois }).filter((c) => !rapports.some((r) => r.contexte === c && r.date === j)).map((c) => ({ c, j })));
  const ouvrir = (c, j) => { setContexte(c); setDate(j); window.scrollTo(0, 0); };
  const soumettre = async () => {
    setEnvoi(true);
    // Correction orthographique automatique (LanguageTool) des observations et du motif « néant »
    const [obs, motif] = await Promise.all([corrigerTexte(observations), corrigerTexte(motifNeant)]);
    if (await lancer(onToast, "soumettreRapport", { contexte, date, observations: obs, neant, motifNeant: motif }, `Rapport soumis — version ${(rapport?.version || 0) + 1}`)) { setObservations(""); setNeant(false); setMotifNeant(""); }
    setEnvoi(false);
  };
  return (
    <div className="space-y-4">
      <Carte titre={`Lectures à effectuer (${aLire.length})`}>
        {aLire.map(({ r, e }) => (
          <button key={r.id} onClick={() => ouvrir(r.contexte, r.date)} className="w-full text-left flex items-center gap-2 py-1.5 border-b border-slate-100 last:border-0 text-sm">
            <span className="flex-1"><b>{r.contexte}</b> · {dateFr(r.date)} · v{r.version} · {r.soumisPar?.nom} · soumis {fmt(r.soumisAt)}</span>
            <Etiquette classe={COULEUR_LECTURE[e]}>{LIBELLES_LECTURE[e]}</Etiquette>
          </button>
        ))}
        {nonSoumis.map(({ c, j }) => (
          <button key={`${c}${j}`} onClick={() => ouvrir(c, j)} className="w-full text-left flex items-center gap-2 py-1.5 border-b border-slate-100 last:border-0 text-sm">
            <span className="flex-1"><b>{c}</b> · {dateFr(j)}</span><Etiquette classe={COULEUR_LECTURE.non_soumis}>Non soumis</Etiquette>
          </button>
        ))}
        {!aLire.length && !nonSoumis.length && <p className="text-sm text-slate-500">Rien à lire.</p>}
      </Carte>

      <div className="grid grid-cols-2 gap-2">
        <ChoixContexte value={contexte} onChange={setContexte} contextes={contextes} ecriture={ecriture} />
        <input type="date" value={date} max={aujourdhuiLocal()} onChange={(e) => setDate(e.target.value)} className={classeChamp} aria-label="Date" />
      </div>

      {rapport && (
        <Carte titre={`Rapport ${contexte} — ${dateFr(date)} · version ${rapport.version}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Etiquette classe={COULEUR_LECTURE[lecture]}>{LIBELLES_LECTURE[lecture]}</Etiquette>
            Soumis par {rapport.soumisPar?.nom} le {fmt(rapport.soumisAt)} · empreinte {rapport.hash.slice(0, 10)}…
          </div>
          <RenduContenu contenu={rapport.contenu} />
          {responsable && lecture !== "lu" && (
            <button onClick={() => lancer(onToast, "attesterLecture", { id: rapport.id, version: rapport.version }, `Lecture attestée — ${contexte}, version ${rapport.version}`)}
              className="w-full py-3 rounded-lg bg-emerald-600 text-white font-black text-sm flex items-center justify-center gap-2">
              <FileCheck2 className="w-5 h-5" /> J'AI LU ET PRIS CONNAISSANCE (version {rapport.version})
            </button>
          )}
          {!responsable && lecture !== "lu" && <p className="text-xs text-slate-500">L'attestation de lecture est personnelle au responsable des opérations.</p>}
          <Historique rapport={rapport} attestations={attestations} />
        </Carte>
      )}
      {!rapport && <p className="text-sm text-slate-500">Aucun rapport soumis pour {contexte} le {dateFr(date)}.</p>}

      {peut && (
        <Carte titre={rapport ? `Soumettre une nouvelle version (${rapport.version + 1})` : "Soumettre le rapport"}>
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={neant} onChange={(e) => setNeant(e.target.checked)} className="w-4 h-4" /> Aucune activité (NÉANT)</label>
          {neant && <Champ label="Motif" requis><input value={motifNeant} onChange={(e) => setMotifNeant(e.target.value)} className={classeChamp} /></Champ>}
          <Champ label="Observations, incidents"><textarea rows={3} value={observations} onChange={(e) => setObservations(e.target.value)} className={classeChamp} /></Champ>
          <details className="rounded-lg bg-slate-50 p-2 text-sm"><summary className="font-bold cursor-pointer"><Eye className="w-4 h-4 inline -mt-0.5" /> Aperçu du contenu</summary><RenduContenu contenu={apercu} /></details>
          <p className="text-xs text-slate-500">Le rapport photographie la journée au moment de l'envoi. Une correction crée une nouvelle version, qui devra être relue et attestée.</p>
          <button disabled={envoi || (neant && motifNeant.trim().length < 4)} onClick={soumettre}
            className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Soumettre"}</button>
        </Carte>
      )}
    </div>
  );
}

function RenduContenu({ contenu: c }) {
  if (!c) return null;
  if (c.neant) return <div className="text-sm text-slate-700 py-1"><b>AUCUNE ACTIVITÉ / NÉANT</b> — {c.motifNeant}{c.observations ? <div className="text-xs text-slate-500">{c.observations}</div> : null}</div>;
  const Bloc = ({ titre, children, vide }) => (
    <div className="py-1"><div className="text-[11px] font-black uppercase text-ls-blue-700">{titre}</div>{children}{vide && <div className="text-xs text-slate-400">—</div>}</div>
  );
  return (
    <div className="text-xs text-slate-700 divide-y divide-slate-100">
      <Bloc titre={`Convois (${c.convois.length})`} vide={!c.convois.length}>
        {c.convois.map((x) => <div key={x.id}>{x.id} · {x.statut} · {x.mission} → {x.destination} · {x.vehicules.map((v) => `${v.immat} (${v.conducteur}${v.bl ? `, BL ${v.bl}` : ""})`).join(", ")}</div>)}
      </Bloc>
      <Bloc titre={`Personnel présent (${c.personnel.length})`} vide={!c.personnel.length}>
        <div>{c.personnel.map((p) => p.nom).join(", ")}</div>
      </Bloc>
      <Bloc titre={`Véhicules (${c.vehicules.length})`} vide={!c.vehicules.length}><div>{c.vehicules.join(", ")}</div></Bloc>
      <Bloc titre="Équipes Maintenance / HSE" vide={!c.equipes.length}>
        {c.equipes.map((e, i) => <div key={i}>{SERVICES_EQUIPE[e.service]} {e.rotation} · chef {e.chef || "—"} · {e.membres.join(", ")}</div>)}
      </Bloc>
      <Bloc titre="Camions (créneaux)" vide={!c.camions.length}>
        {c.camions.map((e, i) => <div key={i}>{e.immat} · {ETATS_CAMION[e.etat]} · {fmt(e.debut)} → {e.fin ? fmt(e.fin) : "…"}{e.motif ? ` · ${e.motif}` : ""}</div>)}
      </Bloc>
      <Bloc titre="Alertes actives" vide={!c.alertes.length}>{c.alertes.map((a, i) => <div key={i}>{a.titre}</div>)}</Bloc>
      {c.observations && <Bloc titre="Observations"><div>{c.observations}</div></Bloc>}
    </div>
  );
}

function Historique({ rapport, attestations }) {
  const siennes = attestations.filter((a) => a.rapport === rapport.id);
  return (
    <details className="text-xs text-slate-600">
      <summary className="cursor-pointer font-bold">Versions et preuves de lecture</summary>
      {rapport.versions.map((v) => {
        const a = siennes.find((x) => x.version === v.version);
        return <div key={v.version} className="py-0.5">v{v.version} · soumise par {v.par?.nom} le {fmt(v.at)} · {a ? <b className="text-emerald-700">attestée par {a.par?.nom} le {fmt(a.at)}</b> : "non attestée"}</div>;
      })}
    </details>
  );
}

// ---------------------------------------------------------------- Boîte d'alertes et tickets
const COULEUR_NIVEAU = { rouge: "border-red-500 bg-red-50", orange: "border-orange-400 bg-orange-50" };
export const nonLues = (alertes, u) => alertes.filter((a) => a.statut === "active" && !a.lus?.[u.uid]).length;

export function Alertes({ u, cfg, alertes, tickets, onToast }) {
  const [filtre, setFiltre] = useState("actives");
  const [resoudre, setResoudre] = useState(null);
  const [ticket, setTicket] = useState(null);
  const liste = alertes.filter((a) => filtre === "toutes" || a.statut === "active").sort((a, b) => (a.statut === "active" ? 0 : 1) - (b.statut === "active" ? 0 : 1) || b.at - a.at);
  const traite = peutTraiterTicket(u, cfg);
  return (
    <div className="space-y-4">
      <ConducteursIncidents u={u} cfg={cfg} onToast={onToast} />
      <div className="flex gap-2">
        {[["actives", "Actives"], ["toutes", "Toutes (résolues comprises)"]].map(([k, l]) => (
          <button key={k} onClick={() => setFiltre(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 ${filtre === k ? "bg-ls-blue-700 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
        ))}
      </div>
      {liste.map((a) => {
        const lu = !!a.lus?.[u.uid];
        const peutResoudre = a.statut === "active" && (ecritPartout(u, cfg) || (["CAM-001", "PAN-001"].includes(a.regle) && traite) || (a.contexte && peutEcrireSur(u, cfg, a.contexte)));
        const t = tickets.find((x) => x.id === a.ticket);
        return (
          <div key={a.id} className={`rounded-xl border-2 p-3 space-y-1 ${a.statut === "active" ? COULEUR_NIVEAU[a.niveau] || "border-slate-200 bg-white" : "border-slate-200 bg-white opacity-70"}`}>
            <div className="flex items-start justify-between gap-2">
              <b className="text-sm text-slate-900">{a.titre}</b>
              {!lu && a.statut === "active" && <span className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0 mt-1" title="Non lue" />}
            </div>
            <div className="text-xs text-slate-700">{a.corps}</div>
            <div className="text-[11px] text-slate-500">{REGLES[a.regle] || a.regle} · {a.contexte || "—"} · {fmt(a.at)}{a.statut === "resolue" ? ` · résolue : ${a.resolution?.motif || ""}` : ""}</div>
            {t && <div className="text-[11px] font-bold text-slate-700">Ticket Maintenance : {STATUTS_TICKET[t.statut]}{t.cloture ? ` — ${t.cloture.note}` : ""}</div>}
            <div className="flex flex-wrap gap-2 pt-1">
              {!lu && a.statut === "active" && <Bouton gris onClick={() => lancer(onToast, "accuserAlerte", { id: a.id }, "Alerte marquée comme lue")}><Check className="w-3.5 h-3.5 inline -mt-0.5" /> J'ai pris connaissance</Bouton>}
              {peutResoudre && <Bouton onClick={() => setResoudre(a)}>Résoudre</Bouton>}
              {t && traite && t.statut !== "cloture" && <Bouton onClick={() => setTicket(t)}>Suivre le ticket</Bouton>}
            </div>
          </div>
        );
      })}
      {!liste.length && <p className="text-center text-sm text-slate-500 py-6"><AlertTriangle className="w-5 h-5 inline -mt-0.5" /> Aucune alerte.</p>}
      {resoudre && <FenetreMotif titre={`Résoudre — ${resoudre.titre}`} libelle="Justification (cause disparue, action menée…)" onClose={() => setResoudre(null)}
        onValider={(motif) => lancer(onToast, "resoudreAlerte", { id: resoudre.id, motif }, "Alerte résolue")} />}
      {ticket && <FenetreTicket t={ticket} onToast={onToast} onClose={() => setTicket(null)} />}
    </div>
  );
}

function FenetreTicket({ t, onToast, onClose }) {
  const [statut, setStatut] = useState(t.statut === "a_traiter" ? "pris_en_charge" : t.statut);
  const [note, setNote] = useState("");
  return (
    <FenetreMotifLibre titre={`Ticket — ${t.titre}`} onClose={onClose}>
      <Champ label="Nouveau statut"><Select value={statut} onChange={(e) => setStatut(e.target.value)} className={classeChamp}>{Object.entries(STATUTS_TICKET).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
      <Champ label={statut === "cloture" ? "Motif et action réalisée (obligatoire)" : "Note"}><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={statut === "cloture" && note.trim().length < 4} onClick={async () => { if (await lancer(onToast, "majTicket", { id: t.id, statut, note }, "Ticket mis à jour")) onClose(); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Enregistrer</button>
      {(t.histo || []).map((h, i) => <div key={i} className="text-[11px] text-slate-500">{fmt(h.at)} · {h.action}{h.note ? ` · ${h.note}` : ""} · {h.par?.nom}</div>)}
    </FenetreMotifLibre>
  );
}
const FenetreMotifLibre = ({ titre, onClose, children }) => <Fenetre titre={titre} onClose={onClose}>{children}</Fenetre>;
