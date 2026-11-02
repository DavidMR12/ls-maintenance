// =============================================================
// Rapports d'activité (cahier V1.1, §11 à §13, IHM02) : saisie par métier, validation ligne par ligne par la RAF ou la Direction.
// Logique : functions/shared/activites/index.js ; commandes : functions/activites.js. Réseau obligatoire.
// =============================================================
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { Camera, Check, Loader2 } from "lucide-react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { compresserImage } from "../caisse/caisse-service";
import { commandePointage, envoyerPhotoPointage } from "./pointage-service";
import { CATALOGUE, STATUTS_ACTIVITE, ETATS_ACTIVITE, metierDe, peutValiderActivites, activiteDe, nettoyerActivite, controlerActivite } from "../../functions/shared/activites/index.js";

const JOURS_AFFICHES = 14;
const depuis = () => new Date(Date.now() - JOURS_AFFICHES * 86400000).toISOString().slice(0, 10);
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const VIDE = { id: null, code: "", champs: {}, statut: "terminee", resultat: "", motif: "" };

function suivre(contraintes, callback) {
  return onSnapshot(query(collection(db, "activites"), where("date", ">=", depuis()), ...contraintes),
    (s) => callback(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at)), () => callback([]));
}
const Etat = ({ etat }) => <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${ETATS_ACTIVITE[etat]?.classe || ""}`}>{ETATS_ACTIVITE[etat]?.libelle || etat}</span>;
const Details = ({ a }) => (
  <>
    <div className="text-xs text-slate-600">{Object.values(a.champs || {}).join(" · ")}</div>
    <div className="text-sm">{STATUTS_ACTIVITE[a.statut]} : {a.resultat}</div>
    {a.motif && <div className="text-xs text-amber-800">Motif : {a.motif}</div>}
    {a.preuve?.url && <a href={a.preuve.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-ls-blue-700">Voir la preuve</a>}
  </>
);

export default function MesActivites({ session, onToast }) {
  const metier = metierDe(session);
  const valideur = peutValiderActivites(session);
  return (
    <div className="space-y-4">
      {valideur && <ActivitesAValider session={session} onToast={onToast} />}
      {metier && <SaisieActivites session={session} metier={metier} onToast={onToast} />}
    </div>
  );
}

function SaisieActivites({ session, metier, onToast }) {
  const [liste, setListe] = useState(null);
  const [v, setV] = useState(VIDE);
  const [photo, setPhoto] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => suivre([where("uid", "==", session.uid)], setListe), [session.uid]);
  const a = activiteDe(metier, v.code);
  const erreur = controlerActivite(nettoyerActivite(v, metier), metier);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const preuve = photo ? await envoyerPhotoPointage(photo) : null;
      await commandePointage("enregistrerActivite", { ...v, preuve });
      onToast(v.id ? "✅ Activité corrigée" : "✅ Activité enregistrée");
      setV(VIDE); setPhoto(null);
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <>
      <Carte titre={v.id ? "Corriger l'activité" : "Ajouter une activité"}>
        <Champ label="Activité" requis>
          <Select value={v.code} onChange={(e) => setV({ ...v, code: e.target.value, champs: {} })} className={classeChamp}>
            <option value="">Choisir…</option>
            {CATALOGUE[metier].map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}
          </Select>
        </Champ>
        {a?.champs.map((c) => (
          <Champ key={c.k} label={c.label} requis={!!c.requis}>
            <input type={c.nombre ? "number" : "text"} inputMode={c.nombre ? "numeric" : undefined} value={v.champs[c.k] ?? ""} onChange={(e) => setV({ ...v, champs: { ...v.champs, [c.k]: e.target.value } })} className={classeChamp} />
          </Champ>
        ))}
        {a && (
          <>
            <Champ label="Statut" requis>
              <Select value={v.statut} onChange={(e) => setV({ ...v, statut: e.target.value })} className={classeChamp}>
                {Object.entries(STATUTS_ACTIVITE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Champ>
            {["bloquee", "annulee"].includes(v.statut) && <Champ label="Motif" requis><input value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })} className={classeChamp} /></Champ>}
            <Champ label="Résultat obtenu" requis><input value={v.resultat} onChange={(e) => setV({ ...v, resultat: e.target.value })} className={classeChamp} /></Champ>
            <label className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-dashed text-sm font-bold cursor-pointer ${photo ? "border-emerald-400 text-emerald-700 bg-emerald-50" : "border-slate-300 text-slate-600"}`}>
              <Camera className="w-4 h-4" /> {photo ? "Preuve jointe" : `Preuve (facultative) : ${a.preuve}`}
              <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setPhoto(await compresserImage(f).catch(() => null)); }} />
            </label>
            {erreur && <p className="text-xs font-bold text-red-700">{erreur}</p>}
            <button onClick={envoyer} disabled={!!erreur || envoi} className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-ls-blue-700 text-white font-black disabled:opacity-40">
              {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} Enregistrer
            </button>
          </>
        )}
      </Carte>
      <Carte titre={`Mes activités (${JOURS_AFFICHES} derniers jours)`}>
        {liste === null ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !liste.length ? <p className="text-xs text-slate-500">Aucune activité pour l'instant.</p> : liste.map((x) => (
          <div key={x.id} className="py-2 border-b border-slate-100 last:border-0">
            <div className="flex items-center justify-between gap-2"><b className="text-sm min-w-0 truncate">{jourFr(x.date)} · {x.libelle}</b><Etat etat={x.etat} /></div>
            <Details a={x} />
            {x.etat === "retournee" && <p className="text-xs font-bold text-red-700">Retournée par {x.decision?.par?.nom} : {x.decision?.motif}</p>}
            {x.etat !== "validee" && <button onClick={() => setV({ id: x.id, code: x.code, champs: x.champs || {}, statut: x.statut, resultat: x.resultat, motif: x.motif || "" })} className="text-xs font-bold text-ls-blue-700">Corriger</button>}
          </div>
        ))}
      </Carte>
    </>
  );
}

function ActivitesAValider({ session, onToast }) {
  const [liste, setListe] = useState(null);
  const [retour, setRetour] = useState(null);
  const [motif, setMotif] = useState("");
  useEffect(() => suivre([], setListe), []);
  const decider = async (x, decision, m = "") => {
    try { await commandePointage("decisionActivite", { id: x.id, decision, motif: m }); onToast(decision === "valider" ? "Activité validée" : "Activité retournée"); setRetour(null); setMotif(""); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const aTraiter = (liste || []).filter((x) => x.etat === "soumise" && x.uid !== session.uid);
  return (
    <Carte titre={`En attente de ma validation (${aTraiter.length})`}>
      {liste === null ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !aTraiter.length ? <p className="text-xs text-slate-500">Rien à valider.</p> : aTraiter.map((x) => (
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
