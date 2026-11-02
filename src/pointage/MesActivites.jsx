// =============================================================
// Rapports d'activité (cahier V1.1, §11 à §14, IHM02) : saisie par métier, validation ligne par ligne par le responsable du métier,
// saisie assistée pour le personnel sans téléphone. Logique : functions/shared/activites/index.js ; commandes : functions/activites.js. Réseau obligatoire.
// =============================================================
import Select from "../Select";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, Check, Loader2 } from "lucide-react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { compresserImage, suivrePersonnel } from "../caisse/caisse-service";
import { commandePointage, envoyerPhotoPointage } from "./pointage-service";
import { CATALOGUE, METIERS, STATUTS_ACTIVITE, ETATS_ACTIVITE, metierDe, metierAssistable, peutValiderActivites, peutAssisterActivites, activiteDe, nettoyerActivite, controlerActivite } from "../../functions/shared/activites/index.js";

const JOURS_AFFICHES = 14;
const depuis = () => new Date(Date.now() - JOURS_AFFICHES * 86400000).toISOString().slice(0, 10);
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const VIDE = { id: null, code: "", champs: {}, debut: "", fin: "", statut: "terminee", resultat: "", motif: "" };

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
    {a.saisiePar && <div className="text-xs text-slate-500">Saisie par {a.saisiePar.nom}</div>}
    {a.preuve?.url && <a href={a.preuve.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-ls-blue-700">Voir la preuve</a>}
  </>
);

export default function MesActivites({ session, onToast }) {
  const metier = metierDe(session);
  const valideur = peutValiderActivites(session);
  const assistant = peutAssisterActivites(session);
  const [liste, setListe] = useState(null);
  const recharger = useCallback(() => commandePointage("listerActivites", {}).then(setListe).catch(() => setListe({ aValider: [], saisies: [] })), []);
  useEffect(() => { if (valideur || assistant) recharger(); }, [valideur, assistant, recharger]);
  return (
    <div className="space-y-4">
      {valideur && <ActivitesAValider lignes={liste?.aValider} onDecision={recharger} onToast={onToast} />}
      {metier && <MaSaisie session={session} metier={metier} onToast={onToast} />}
      {assistant && <SaisieAssistee lignes={liste?.saisies} onEnregistre={recharger} onToast={onToast} />}
      {!metier && !valideur && !assistant && <Carte titre="Mes activités"><p className="text-xs text-slate-500">Votre poste n'est pas encore rattaché à un métier : demandez à la Direction de le renseigner sur votre compte.</p></Carte>}
    </div>
  );
}

function ListeLignes({ titre, lignes, onCorriger }) {
  return (
    <Carte titre={titre}>
      {!lignes ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !lignes.length ? <p className="text-xs text-slate-500">Aucune activité pour l'instant.</p> : lignes.map((x) => (
        <div key={x.id} className="py-2 border-b border-slate-100 last:border-0">
          <div className="flex items-center justify-between gap-2"><b className="text-sm min-w-0 truncate">{jourFr(x.date)} · {x.saisiePar ? `${x.nom} · ` : ""}{x.libelle}</b><Etat etat={x.etat} /></div>
          <Details a={x} />
          {x.etat === "retournee" && <p className="text-xs font-bold text-red-700">Retournée par {x.decision?.par?.nom} : {x.decision?.motif}</p>}
          {x.etat !== "validee" && <button onClick={() => onCorriger(x)} className="text-xs font-bold text-ls-blue-700">Corriger</button>}
        </div>
      ))}
    </Carte>
  );
}

function MaSaisie({ session, metier, onToast }) {
  const [liste, setListe] = useState(null);
  const [v, setV] = useState(VIDE);
  useEffect(() => suivre([where("uid", "==", session.uid)], setListe), [session.uid]);
  return (
    <>
      <Formulaire metier={metier} v={v} setV={setV} onToast={onToast} />
      <ListeLignes titre={`Mes activités (${JOURS_AFFICHES} derniers jours)`} lignes={liste} onCorriger={(x) => setV({ ...VIDE, ...x, motif: x.motif || "" })} />
    </>
  );
}

/** Personnel sans téléphone : le responsable du terrain saisit, un autre responsable valide */
function SaisieAssistee({ lignes, onEnregistre, onToast }) {
  const [personnel, setPersonnel] = useState(undefined);
  const [nom, setNom] = useState("");
  const [v, setV] = useState(VIDE);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const personnes = useMemo(() => (personnel?.personnel || []).filter((p) => metierAssistable(metierDe(p))).sort((a, b) => a.nom.localeCompare(b.nom)), [personnel]);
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

function Formulaire({ metier, pour, v, setV, onToast, onEnregistre }) {
  const [photo, setPhoto] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const a = activiteDe(metier, v.code);
  const erreur = controlerActivite(nettoyerActivite(v, metier), metier);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const preuve = photo ? await envoyerPhotoPointage(photo) : null;
      await commandePointage("enregistrerActivite", { ...nettoyerActivite(v, metier), id: v.id, pour, preuve });
      onToast(v.id ? "✅ Activité corrigée" : "✅ Activité enregistrée");
      setV(VIDE); setPhoto(null); onEnregistre?.();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Carte titre={v.id ? "Corriger l'activité" : pour ? `Activité de ${pour}` : `Ajouter une activité · ${METIERS[metier]}`}>
      <Champ label="Activité" requis>
        <Select value={v.code} onChange={(e) => setV({ ...v, code: e.target.value, champs: {} })} className={classeChamp}>
          <option value="">Choisir…</option>
          {CATALOGUE[metier].map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}
        </Select>
      </Champ>
      {a?.note && <p className="text-xs font-bold text-amber-800">{a.note}</p>}
      {a?.champs.map((c) => (
        <Champ key={c.k} label={c.label} requis={!!c.requis}>
          {c.choix ? (
            <Select value={v.champs[c.k] ?? ""} onChange={(e) => setV({ ...v, champs: { ...v.champs, [c.k]: e.target.value } })} className={classeChamp}>
              <option value="">Choisir…</option>
              {c.choix.map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          ) : <input type="text" inputMode={c.nombre ? "decimal" : undefined} value={v.champs[c.k] ?? ""} onChange={(e) => setV({ ...v, champs: { ...v.champs, [c.k]: e.target.value } })} className={classeChamp} />}
        </Champ>
      ))}
      {a && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Début"><input type="time" value={v.debut} onChange={(e) => setV({ ...v, debut: e.target.value })} className={classeChamp} /></Champ>
            <Champ label="Fin"><input type="time" value={v.fin} onChange={(e) => setV({ ...v, fin: e.target.value })} className={classeChamp} /></Champ>
          </div>
          <Champ label="Statut" requis>
            <Select value={v.statut} onChange={(e) => setV({ ...v, statut: e.target.value })} className={classeChamp}>
              {Object.entries(STATUTS_ACTIVITE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Champ>
          {["bloquee", "annulee"].includes(v.statut) && <Champ label="Motif" requis><input value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })} className={classeChamp} /></Champ>}
          <Champ label="Résultat obtenu" requis><input value={v.resultat} onChange={(e) => setV({ ...v, resultat: e.target.value })} className={classeChamp} /></Champ>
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
