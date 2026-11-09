// =============================================================
// Rapports d'activité (cahier V1.1, §11 à §14, IHM02) : saisie par métier, validation ligne par ligne par le responsable du métier,
// saisie assistée pour le personnel sans téléphone. Logique : functions/shared/activites/index.js ; commandes : functions/activites.js. Réseau obligatoire.
// =============================================================
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Camera, Check, Loader2, Play, Star, X } from "lucide-react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { compresserImage, suivrePersonnel } from "../caisse/caisse-service";
import { commandePointage, envoyerPhotoPointage } from "./pointage-service";
import { CATALOGUE, METIERS, STATUTS_ACTIVITE, ETATS_ACTIVITE, metierDe, metiersValides, metiersAssistes, peutValiderActivites, peutAssisterActivites, activiteDe, nettoyerActivite, controlerActivite } from "../../functions/shared/activites/index.js";
import { ETATS_TACHE, tacheEnRetard, tacheOuverte, nettoyerTache, controlerTache } from "../../functions/shared/activites/taches.js";

const JOURS_AFFICHES = 14;
const depuis = () => new Date(Date.now() - JOURS_AFFICHES * 86400000).toISOString().slice(0, 10);
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const VIDE = { id: null, code: "", champs: {}, debut: "", fin: "", statut: "terminee", resultat: "", motif: "", participants: [] };

function suivre(contraintes, callback) {
  return onSnapshot(query(collection(db, "activites"), where("date", ">=", depuis()), ...contraintes),
    (s) => callback(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at)), () => callback([]));
}
const Etat = ({ etat }) => <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${ETATS_ACTIVITE[etat]?.classe || ""}`}>{ETATS_ACTIVITE[etat]?.libelle || etat}</span>;
const Details = ({ a }) => (
  <>
    <div className="text-xs text-slate-600">{[a.debut && a.fin ? `${a.debut} – ${a.fin}` : a.debut, ...Object.values(a.champs || {})].filter(Boolean).join(" · ")}</div>
    <div className="text-sm">{STATUTS_ACTIVITE[a.statut]} : {a.resultat}</div>
    {a.motif && <div className="text-xs text-amber-800">Motif : {a.motif}</div>}
    {a.application && <div className="text-xs font-bold text-emerald-700">Issu de l'application : {a.application}</div>}
    {a.communeDe && <div className="text-xs font-bold text-slate-600">Activité commune saisie par {a.auteurCommune?.nom}</div>}
    {a.participants?.length > 0 && <div className="text-xs font-bold text-slate-600">Activité commune, avec : {a.participants.map((p) => p.nom).join(", ")}</div>}
    {(a.contestations || []).map((c) => <div key={c.at} className="text-xs font-bold text-red-700">Contestée par {c.nom} : {c.motif}</div>)}
    {a.tacheTitre && <div className="text-xs font-bold text-ls-blue-700">Tâche affectée : {a.tacheTitre}</div>}
    {a.saisiePar && <div className="text-xs text-slate-500">Saisie par {a.saisiePar.nom}</div>}
    {a.preuve?.url && <a href={a.preuve.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-ls-blue-700">Voir la preuve</a>}
  </>
);

export default function MesActivites({ session, onToast }) {
  const metier = metierDe(session);
  const valideur = peutValiderActivites(session);
  const assistant = peutAssisterActivites(session);
  const [liste, setListe] = useState(null);
  const [taches, setTaches] = useState(null);
  const [rapportPour, setRapportPour] = useState(null);
  const rechargerTaches = useCallback(() => commandePointage("listerTaches", {}).then(setTaches).catch(() => setTaches({ miennes: [], affectees: [], aujourdhui: "" })), []);
  const recharger = useCallback(() => {
    rechargerTaches();
    if (valideur || assistant) commandePointage("listerActivites", {}).then(setListe).catch(() => setListe({ aValider: [], saisies: [] }));
  }, [valideur, assistant, rechargerTaches]);
  useEffect(() => { recharger(); }, [recharger]);
  return (
    <div className="space-y-4">
      {valideur && <ActivitesAValider lignes={liste?.aValider} onDecision={recharger} onToast={onToast} />}
      {valideur && <AffecterTache session={session} taches={taches} onChange={recharger} onRapport={setRapportPour} onToast={onToast} />}
      {metier && <MaSaisie session={session} metier={metier} taches={taches} onChange={recharger} onToast={onToast} />}
      {assistant && <SaisieAssistee session={session} lignes={liste?.saisies} initial={rapportPour} onEnregistre={recharger} onToast={onToast} />}
      {!metier && !valideur && !assistant && <Carte titre="Mes activités"><p className="text-xs text-slate-500">Votre poste n'est pas encore rattaché à un métier : demandez à la Direction de le renseigner sur votre compte.</p></Carte>}
    </div>
  );
}

function ListeLignes({ titre, lignes, onCorriger, onContester }) {
  const [contestee, setContestee] = useState(null);
  const [motif, setMotif] = useState("");
  return (
    <Carte titre={titre}>
      {!lignes ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !lignes.length ? <p className="text-xs text-slate-500">Aucune activité pour l'instant.</p> : lignes.map((x) => (
        <div key={x.id} className="py-2 border-b border-slate-100 last:border-0">
          <div className="flex items-center justify-between gap-2"><b className="text-sm min-w-0 truncate">{jourFr(x.date)} · {x.saisiePar ? `${x.nom} · ` : ""}{x.libelle}</b><Etat etat={x.etat} /></div>
          <Details a={x} />
          {x.etat === "retournee" && <p className="text-xs font-bold text-red-700">Retournée par {x.decision?.par?.nom} : {x.decision?.motif}</p>}
          {x.etat !== "validee" && x.etat !== "contestee" && !x.communeDe && <button onClick={() => onCorriger(x)} className="text-xs font-bold text-ls-blue-700">Corriger</button>}
          {x.etat === "soumise" && x.communeDe && onContester && <button onClick={() => setContestee(x)} className="text-xs font-bold text-red-700">Je n'y ai pas participé</button>}
        </div>
      ))}
      {contestee && (
        <Fenetre titre="Je n'y ai pas participé" onClose={() => setContestee(null)}>
          <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={motif.trim().length < 4} onClick={async () => { await onContester(contestee, motif); setContestee(null); setMotif(""); }} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Confirmer</button>
        </Fenetre>
      )}
    </Carte>
  );
}

/** Ligne de rapport préremplie : « Autre » avec le titre de la tâche, l'employé peut choisir une activité plus précise */
const ligneDeTache = (metier, t) => {
  const autre = CATALOGUE[metier][CATALOGUE[metier].length - 1];
  return { ...VIDE, tache: t.id, tacheTitre: t.titre, code: autre.code, champs: { objet: t.titre } };
};

/** ACT-02, ACT-07 : opérations du jour, favoris, dernière journée. Rien n'est enregistré sans l'envoi du formulaire. */
function AidesSaisie({ aides, setV, onChange, onToast }) {
  const [veille, setVeille] = useState(false);
  if (!aides) return null;
  const { suggestions, favoris, veille: jour } = aides;
  if (!suggestions.length && !favoris.length && !jour.brouillons.length) return null;
  const retirer = async (f) => {
    try { await commandePointage("retirerFavori", { id: f.id }); onChange(); } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const reprendre = (b) => setV({ ...VIDE, code: b.code, champs: b.champs || {} });
  return (
    <Carte titre="Préparer mon rapport">
      {suggestions.length > 0 && (
        <>
          <p className="text-xs font-bold text-slate-600">Fait aujourd'hui dans l'application : à compléter</p>
          {suggestions.map((s) => (
            <button key={s.source} onClick={() => setV({ ...VIDE, code: s.code, source: s.source, application: s.application, debut: s.debut, champs: s.verrou, verrouCles: Object.keys(s.verrou), resultat: s.resultat })} className="block w-full text-left py-1.5 text-sm text-ls-blue-700 font-bold border-b border-slate-100 last:border-0">
              {s.debut && `${s.debut} · `}{s.application}
            </button>
          ))}
        </>
      )}
      {favoris.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {favoris.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg bg-amber-50 text-xs font-bold text-amber-900">
              <button onClick={() => reprendre(f)} className="inline-flex items-center gap-1"><Star className="w-3 h-3" /> {f.nom}</button>
              <button onClick={() => retirer(f)} aria-label="Retirer ce favori"><X className="w-3.5 h-3.5" /></button>
            </span>
          ))}
        </div>
      )}
      {jour.brouillons.length > 0 && (
        <>
          <button onClick={() => setVeille(!veille)} className="text-xs font-bold text-ls-blue-700">Reprendre la journée du {jourFr(jour.date)} ({jour.brouillons.length})</button>
          {veille && jour.brouillons.map((b) => <button key={b.nom} onClick={() => reprendre(b)} className="block w-full text-left py-1 text-sm text-slate-700">{b.nom}</button>)}
          {veille && <p className="text-xs text-slate-500">Brouillons à confirmer un par un : heures, résultats et pièces ne sont pas repris.</p>}
        </>
      )}
    </Carte>
  );
}

function LigneTache({ t, aujourdhui, personne, action, children }) {
  const retard = tacheEnRetard(t, aujourdhui);
  return (
    <div className="py-2 border-b border-slate-100 last:border-0">
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm min-w-0 truncate">{t.titre}</b>
        {action || <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${ETATS_TACHE[t.etat]?.classe || ""}`}>{ETATS_TACHE[t.etat]?.libelle || t.etat}</span>}
      </div>
      <div className={`text-xs ${retard ? "font-bold text-red-700" : "text-slate-600"}`}>{personne} · échéance {jourFr(t.echeance)}{t.echeanceInitiale ? ` (au départ : ${jourFr(t.echeanceInitiale)})` : ""}{retard ? " · en retard" : ""}</div>
      {t.consigne && <div className="text-xs text-slate-600">{t.consigne}</div>}
      {t.blocage && <div className="text-xs font-bold text-red-700">Blocage : {t.blocage}</div>}
      {children}
    </div>
  );
}

/** Boutons de la personne, ou du responsable pour une personne sans compte */
function ActionsTache({ t, onAgir, onBloquer, onRapport }) {
  const cl = "inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold";
  return (
    <div className="flex flex-wrap gap-2 mt-1">
      {["affectee", "bloquee"].includes(t.etat) && <button onClick={() => onAgir(t, "prendre")} className={`${cl} bg-ls-blue-700 text-white`}><Check className="w-3.5 h-3.5" /> {t.etat === "bloquee" ? "Reprendre" : "Je prends en charge"}</button>}
      {["affectee", "prise"].includes(t.etat) && <button onClick={() => onBloquer(t)} className={`${cl} bg-slate-100 text-slate-700`}><AlertTriangle className="w-3.5 h-3.5" /> Signaler un blocage</button>}
      {t.etat === "prise" && <button onClick={() => onRapport(t)} className={`${cl} bg-emerald-600 text-white`}><Play className="w-3.5 h-3.5" /> Faire le rapport</button>}
    </div>
  );
}

function useActionsTache(onChange, onToast) {
  const [fenetre, setFenetre] = useState(null);
  const [motif, setMotif] = useState("");
  const agir = async (t, action, m = "") => {
    try { await commandePointage("agirTache", { id: t.id, action, motif: m }); setFenetre(null); setMotif(""); onChange(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const dialogue = fenetre && (fenetre.action === "valider" ? (
    <Fenetre titre="Valider la tâche" onClose={() => setFenetre(null)}>
      <p className="text-sm"><b>{fenetre.t.titre}</b> · {fenetre.t.nom}</p>
      <p className="text-xs text-slate-600">La tâche sera close comme validée ({ETATS_TACHE[fenetre.t.etat]?.libelle?.toLowerCase()} jusqu'ici). La personne et le responsable sont prévenus.</p>
      <Champ label="Commentaire (facultatif)"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <button onClick={() => agir(fenetre.t, "valider", motif)} className="w-full py-3 rounded-lg bg-emerald-600 text-white font-bold text-sm">Valider</button>
    </Fenetre>
  ) : (
    <Fenetre titre={fenetre.action === "annuler" ? "Annuler la tâche" : "Signaler un blocage"} onClose={() => setFenetre(null)}>
      <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={motif.trim().length < 4} onClick={() => agir(fenetre.t, fenetre.action, motif)} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Confirmer</button>
    </Fenetre>
  ));
  return { agir, demander: (t, action) => setFenetre({ t, action }), dialogue };
}

function MaSaisie({ session, metier, taches, onChange, onToast }) {
  const [liste, setListe] = useState(null);
  const [v, setV] = useState(VIDE);
  const { agir, demander, dialogue } = useActionsTache(onChange, onToast);
  const [aides, setAides] = useState(null);
  const rechargerAides = useCallback(() => commandePointage("aidesActivites", {}).then(setAides).catch(() => setAides(null)), []);
  useEffect(() => { rechargerAides(); }, [rechargerAides]);
  useEffect(() => suivre([where("uid", "==", session.uid)], setListe), [session.uid]);
  const ouvertes = (taches?.miennes || []).filter(tacheOuverte);
  const contester = async (x, motif) => {
    try { await commandePointage("contesterParticipation", { id: x.id, motif }); onToast("Participation retirée"); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  return (
    <>
      {ouvertes.length > 0 && (
        <Carte titre={`Mes tâches affectées (${ouvertes.length})`}>
          {ouvertes.map((t) => (
            <LigneTache key={t.id} t={t} aujourdhui={taches.aujourdhui} personne={`Par ${t.par?.nom}`}>
              <ActionsTache t={t} onAgir={agir} onBloquer={(x) => demander(x, "bloquer")} onRapport={(x) => setV(ligneDeTache(metier, x))} />
            </LigneTache>
          ))}
          {dialogue}
        </Carte>
      )}
      <AidesSaisie aides={aides} setV={setV} onChange={rechargerAides} onToast={onToast} />
      <Formulaire metier={metier} v={v} setV={setV} vehicule={aides?.vehicule} onFavori={rechargerAides} onToast={onToast} onEnregistre={() => { onChange(); rechargerAides(); }} />
      <ListeLignes titre={`Mes activités (${JOURS_AFFICHES} derniers jours)`} lignes={liste} onContester={contester} onCorriger={(x) => setV({ ...VIDE, ...x, motif: x.motif || "" })} />
    </>
  );
}

/** Personnel sans téléphone : le responsable du terrain saisit, un autre responsable valide */
function SaisieAssistee({ session, lignes, initial, onEnregistre, onToast }) {
  const [personnel, setPersonnel] = useState(undefined);
  const [nom, setNom] = useState("");
  const [v, setV] = useState(VIDE);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => { if (initial) { setNom(initial.nom); setV(ligneDeTache(initial.metier, initial)); } }, [initial]);
  const personnes = useMemo(() => {
    const metiers = metiersAssistes(session);
    return (personnel?.personnel || []).filter((p) => metiers.includes(metierDe(p))).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, session.uid]);
  const personne = personnes.find((p) => p.nom === nom);
  const corriger = (x) => { setNom(x.nom); setV({ ...VIDE, ...x, motif: x.motif || "" }); };
  return (
    <>
      <Carte titre="Saisir pour une personne sans téléphone">
        <Champ label="Personne" requis>
          <Select recherche value={nom} onChange={(e) => { setNom(e.target.value); setV(VIDE); }} className={classeChamp}>
            <option value="">Choisir…</option>
            {personnes.map((p) => <option key={p.nom} value={p.nom}>{p.nom} · {METIERS[metierDe(p)]}</option>)}
          </Select>
        </Champ>
        <p className="text-xs text-slate-500">Un autre responsable validera cette saisie.</p>
      </Carte>
      {(personne || v.id) && <Formulaire metier={v.metier || metierDe(personne)} pour={nom} v={v} setV={setV} onToast={onToast} onEnregistre={onEnregistre} />}
      <ListeLignes titre={`Mes saisies pour d'autres (${JOURS_AFFICHES} derniers jours)`} lignes={lignes} onCorriger={corriger} />
    </>
  );
}

/** ACT-03 : le responsable affecte une tâche à une personne de ses métiers et suit ce qu'il a affecté */
function AffecterTache({ session, taches, onChange, onRapport, onToast }) {
  const [personnel, setPersonnel] = useState(undefined);
  const [v, setV] = useState({ pour: "", titre: "", consigne: "", echeance: "" });
  const [envoi, setEnvoi] = useState(false);
  const { agir, demander, dialogue } = useActionsTache(onChange, onToast);
  const [report, setReport] = useState(null);
  const changerEcheance = async () => {
    try { await commandePointage("modifierEcheanceTache", { id: report.t.id, echeance: report.echeance, motif: report.motif }); onToast("✅ Échéance modifiée"); setReport(null); onChange(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const personnes = useMemo(() => {
    const metiers = metiersValides(session);
    return (personnel?.personnel || []).filter((p) => metiers.includes(metierDe(p)) && p.nom !== session.nom).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, session.uid]);
  const erreur = !v.pour ? "Choisir la personne." : controlerTache(nettoyerTache(v), taches?.aujourdhui || "");
  const envoyer = async () => {
    setEnvoi(true);
    try { await commandePointage("affecterTache", v); onToast("✅ Tâche affectée"); setV({ pour: "", titre: "", consigne: "", echeance: "" }); onChange(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const affectees = taches?.affectees || [];
  // Valider (Direction, 04/11/2026) : avant, pendant et après l'échéance, tant que la tâche est ouverte
  // Le bouton Valider prend la place de l'état (« À confirmer »…) en haut à droite de la tâche (Direction, 04/11/2026)
  const valider = (t) => tacheOuverte(t) ? <button onClick={() => demander(t, "valider")} className="inline-flex shrink-0 items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"><Check className="w-3.5 h-3.5" /> Valider</button> : null;
  const boutons = (t) => tacheOuverte(t) && t.etat !== "realisee" && (
    <div className="flex flex-wrap items-center gap-3 mt-1">
      {<>
      <button onClick={() => setReport({ t, echeance: t.echeance, motif: "" })} className="text-xs font-bold text-ls-blue-700">Modifier l'échéance</button>
      <button onClick={() => demander(t, "annuler")} className="text-xs font-bold text-slate-500">Annuler la tâche</button>
      </>}
    </div>
  );
  return (
    <>
      <Carte titre="Affecter une tâche">
        <Champ label="Personne" requis>
          <Select recherche value={v.pour} onChange={(e) => setV({ ...v, pour: e.target.value })} className={classeChamp}>
            <option value="">Choisir…</option>
            {personnes.map((p) => <option key={p.nom} value={p.nom}>{p.nom} · {METIERS[metierDe(p)]}</option>)}
          </Select>
        </Champ>
        <Champ label="Tâche" requis><input value={v.titre} onChange={(e) => setV({ ...v, titre: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Consigne"><input value={v.consigne} onChange={(e) => setV({ ...v, consigne: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Échéance" requis><input type="date" value={v.echeance} onChange={(e) => setV({ ...v, echeance: e.target.value })} className={classeChamp} /></Champ>
        {erreur && <p className="text-xs font-bold text-red-700">{erreur}</p>}
        <button onClick={envoyer} disabled={!!erreur || envoi} className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-ls-blue-700 text-white font-black disabled:opacity-40">
          {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} Affecter
        </button>
      </Carte>
      {affectees.length > 0 && (
        <Carte titre={`Tâches que j'ai affectées (${affectees.length})`}>
          {affectees.map((t) => (
            <LigneTache key={t.id} t={t} aujourdhui={taches.aujourdhui} action={valider(t)} personne={t.sansCompte ? `${t.nom} (sans téléphone)` : t.nom}>
              {t.sansCompte && tacheOuverte(t) && <ActionsTache t={t} onAgir={agir} onBloquer={(x) => demander(x, "bloquer")} onRapport={onRapport} />}
              {boutons(t)}
            </LigneTache>
          ))}
        </Carte>
      )}
      {taches?.toutes?.length > 0 && (
        <Carte titre={`Tâches des autres responsables (${taches.toutes.length})`}>
          {taches.toutes.map((t) => <LigneTache key={t.id} t={t} aujourdhui={taches.aujourdhui} action={valider(t)} personne={`${t.nom} · par ${t.par?.nom}`}>{boutons(t)}</LigneTache>)}
        </Carte>
      )}
      {dialogue}
      {report && (
        <Fenetre titre="Modifier l'échéance" onClose={() => setReport(null)}>
          <Champ label="Nouvelle échéance" requis><input type="date" value={report.echeance} onChange={(e) => setReport({ ...report, echeance: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Motif" requis><input value={report.motif} onChange={(e) => setReport({ ...report, motif: e.target.value })} className={classeChamp} /></Champ>
          <button disabled={report.motif.trim().length < 4 || report.echeance === report.t.echeance} onClick={changerEcheance} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Enregistrer</button>
        </Fenetre>
      )}
    </>
  );
}

function Formulaire({ metier, pour, v, setV, vehicule, onFavori, onToast, onEnregistre }) {
  const [photo, setPhoto] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const a = activiteDe(metier, v.code);
  const erreur = controlerActivite(nettoyerActivite(v, metier), metier);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const preuve = photo ? await envoyerPhotoPointage(photo) : null;
      await commandePointage("enregistrerActivite", { ...nettoyerActivite(v, metier), id: v.id, pour, preuve, tache: v.tache, source: v.source, participants: v.id ? undefined : v.participants });
      onToast(v.id ? "✅ Activité corrigée" : "✅ Activité enregistrée");
      setV(VIDE); setPhoto(null); onEnregistre?.();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const figee = !!v.source;
  const [personnel, setPersonnel] = useState(undefined);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const autres = useMemo(() => (personnel?.personnel || []).map((p) => ({ valeur: p.nom, libelle: `${p.nom}${p.poste ? ` — ${p.poste}` : ""}` })).sort((x, y) => x.valeur.localeCompare(y.valeur)), [personnel]);
  const choisir = (code) => {
    const c = activiteDe(metier, code);
    const k = vehicule && !pour ? c?.champs.find((x) => ["camion", "engin"].includes(x.k))?.k : null;
    setV({ ...v, code, champs: k ? { [k]: vehicule } : {} });
  };
  const garderFavori = async () => {
    try { await commandePointage("enregistrerFavori", { code: v.code, champs: nettoyerActivite(v, metier).champs }); onToast("⭐ Favori ajouté"); onFavori?.(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  return (
    <Carte titre={v.id ? "Corriger l'activité" : pour ? `Activité de ${pour}` : `Ajouter une activité · ${METIERS[metier]}`}>
      <Champ label="Activité" requis>
        <Select value={v.code} disabled={figee} onChange={(e) => choisir(e.target.value)} className={classeChamp}>
          <option value="">Choisir…</option>
          {CATALOGUE[metier].map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}
        </Select>
      </Champ>
      {v.tacheTitre && <p className="text-xs font-bold text-ls-blue-700">Tâche affectée : {v.tacheTitre}</p>}
      {v.application && <p className="text-xs font-bold text-emerald-700">Issu de l'application : {v.application}. Ce fait ne se modifie pas ; complétez le reste.</p>}
      {a?.note && <p className="text-xs font-bold text-amber-800">{a.note}</p>}
      {a?.champs.map((c) => (
        <Champ key={c.k} label={c.label} requis={!!c.requis}>
          {c.choix ? (
            <Select value={v.champs[c.k] ?? ""} onChange={(e) => setV({ ...v, champs: { ...v.champs, [c.k]: e.target.value } })} className={classeChamp}>
              <option value="">Choisir…</option>
              {c.choix.map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          ) : <input type="text" inputMode={c.nombre ? "decimal" : undefined} value={v.champs[c.k] ?? ""} readOnly={figee && (v.verrouCles || Object.keys(v.verrou || {})).includes(c.k)} onChange={(e) => setV({ ...v, champs: { ...v.champs, [c.k]: e.target.value } })} className={classeChamp} />}
        </Champ>
      ))}
      {a && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Début"><input type="time" readOnly={figee} value={v.debut} onChange={(e) => setV({ ...v, debut: e.target.value })} className={classeChamp} /></Champ>
            <Champ label="Fin"><input type="time" value={v.fin} onChange={(e) => setV({ ...v, fin: e.target.value })} className={classeChamp} /></Champ>
          </div>
          <Champ label="Statut" requis>
            <Select value={v.statut} disabled={figee} onChange={(e) => setV({ ...v, statut: e.target.value })} className={classeChamp}>
              {Object.entries(STATUTS_ACTIVITE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Champ>
          {["bloquee", "annulee"].includes(v.statut) && <Champ label="Motif" requis><input value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })} className={classeChamp} /></Champ>}
          <Champ label="Résultat obtenu" requis><input value={v.resultat} onChange={(e) => setV({ ...v, resultat: e.target.value })} className={classeChamp} /></Champ>
          {!pour && !v.id && autres.length > 0 && (
            <Champ label="Activité commune : autres participants">
              <ListeCoches options={autres} valeurs={v.participants || []} onChange={(participants) => setV({ ...v, participants })} vide="Personne d'autre" className={classeChamp} />
            </Champ>
          )}
          {a.preuve && (
            <label className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-dashed text-sm font-bold cursor-pointer ${photo ? "border-emerald-400 text-emerald-700 bg-emerald-50" : "border-slate-300 text-slate-600"}`}>
              <Camera className="w-4 h-4" /> {photo ? "Preuve jointe" : `Preuve (facultative) : ${a.preuve}`}
              <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setPhoto(await compresserImage(f).catch(() => null)); }} />
            </label>
          )}
          {erreur && <p className="text-xs font-bold text-red-700">{erreur}</p>}
          <button onClick={envoyer} disabled={!!erreur || envoi} className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-ls-blue-700 text-white font-black disabled:opacity-40">
            {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} Enregistrer
          </button>
          {onFavori && !figee && !v.tache && <button onClick={garderFavori} className="w-full flex items-center justify-center gap-1 text-xs font-bold text-amber-800"><Star className="w-3.5 h-3.5" /> Garder cette activité en favori</button>}
        </>
      )}
    </Carte>
  );
}

function ActivitesAValider({ lignes, onDecision, onToast }) {
  const [retour, setRetour] = useState(null);
  const [motif, setMotif] = useState("");
  const decider = async (x, decision, m = "") => {
    try { await commandePointage("decisionActivite", { id: x.id, decision, motif: m }); onToast(decision === "valider" ? "Activité validée" : "Activité retournée"); setRetour(null); setMotif(""); onDecision(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  return (
    <Carte titre={`En attente de ma validation (${lignes?.length || 0})`}>
      {!lignes ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !lignes.length ? <p className="text-xs text-slate-500">Rien à valider.</p> : lignes.map((x) => (
        <div key={x.id} className="py-2 border-b border-slate-100 last:border-0">
          <div className="text-sm font-bold">{x.nom} · {jourFr(x.date)} · {x.libelle}</div>
          <Details a={x} />
          <div className="flex gap-2 mt-1">
            <button onClick={() => decider(x, "valider")} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Valider</button>
            <button onClick={() => setRetour(x)} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">Retourner</button>
          </div>
        </div>
      ))}
      {retour && (
        <Fenetre titre={`Retourner — ${retour.nom}`} onClose={() => setRetour(null)}>
          <Champ label="Motif du retour" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={motif.trim().length < 4} onClick={() => decider(retour, "retourner", motif)} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Retourner</button>
        </Fenetre>
      )}
    </Carte>
  );
}
