// Lot RH2 (cahier « Module RH » V2.0, §14 ; réponse de David du 17/10/2026) : le responsable des opérations ou un
// superviseur confirme le conducteur d'une panne ou d'un incident de pneu quand aucun convoi ne le prouve. Le
// conducteur déclaré au Pointage ce jour-là est proposé ; rien n'est compté dans le dossier RH avant confirmation.
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { Fenetre, classeChamp } from "../caisse/ui";
import { Champ } from "../hse/habillageHse";
import { TYPES_INCIDENT_PNEU } from "../../functions/shared/rh/tracabilite.js";
import { lancer, fmt, CarteOps as Carte } from "./ui-ops";

/** Peut confirmer : responsable des opérations, superviseurs, Direction, support */
export const peutConfirmerConducteur = (u, cfg) => !!u && (u.support === true || u.roleCaisse === "DG"
  || cfg.responsables.some((x) => x.uid === u.uid) || cfg.superviseurs.some((x) => x.uid === u.uid));

export function ConducteursIncidents({ u, cfg, onToast }) {
  const [donnees, setDonnees] = useState(null);
  const [choix, setChoix] = useState(null);
  useEffect(() => onSnapshot(doc(db, "rh_tracabilite", "incidents"), (s) => setDonnees(s.exists() ? s.data() : { liste: [] }), () => setDonnees({ liste: [] })), []);
  if (!peutConfirmerConducteur(u, cfg) || !donnees?.liste?.length) return null;
  return (
    <Carte titre={`Conducteur à confirmer (${donnees.liste.length})`}>
      <p className="text-xs text-slate-500 mb-1">Pannes et incidents de pneus sans convoi qui prouve le conducteur. Confirmez seulement si vous en êtes sûr : le nombre d'incidents n'établit jamais une faute.</p>
      {donnees.liste.map((i) => (
        <div key={i.id} className="py-2 border-b border-slate-100 last:border-0 text-sm">
          <div className="font-bold">{i.type === "pneu" ? `Pneu : ${TYPES_INCIDENT_PNEU[i.nature] || "incident"}` : "Panne"} · {i.immatAffichee} · {fmt(i.at)}</div>
          {i.description && <div className="text-xs text-slate-600">{i.description}</div>}
          <div className="flex flex-wrap gap-1.5 mt-1">
            {(i.attribution.candidats || []).map((c) => (
              <button key={c.matricule} onClick={() => lancer(onToast, "confirmerConducteurIncident", { id: i.id, matricule: c.matricule }, "Conducteur confirmé")}
                className="px-2 py-1 rounded-lg bg-ls-blue-700 text-white text-xs font-bold">Confirmer {c.nom} (déclaré au Pointage)</button>
            ))}
            <button onClick={() => setChoix({ incident: i, mode: "autre" })} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">Autre conducteur</button>
            <button onClick={() => setChoix({ incident: i, mode: "nd" })} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">Non déterminé</button>
          </div>
        </div>
      ))}
      {choix && <FenetreChoix {...choix} conducteurs={donnees.conducteurs || []} onToast={onToast} onClose={() => setChoix(null)} />}
    </Carte>
  );
}

function FenetreChoix({ incident, mode, conducteurs, onToast, onClose }) {
  const [matricule, setMatricule] = useState("");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const ok = mode === "nd" ? motif.trim().length >= 4 : !!matricule;
  return (
    <Fenetre titre={mode === "nd" ? "Conducteur non déterminé" : "Choisir le conducteur"} onClose={onClose}>
      <p className="text-xs text-slate-600 mb-2">{incident.immatAffichee} · {fmt(incident.at)}</p>
      {mode === "autre" ? (
        <Champ label="Conducteur au moment de l'incident" requis>
          <Select value={matricule} onChange={(e) => setMatricule(e.target.value)} className={classeChamp}>
            <option value="">Choisir…</option>
            {conducteurs.map((c) => <option key={c.matricule} value={c.matricule}>{c.nom} ({c.matricule}){c.conducteur ? "" : " — hors conduite"}</option>)}
          </Select>
        </Champ>
      ) : (
        <Champ label="Pourquoi le conducteur ne peut pas être déterminé" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} placeholder="Ex. camion partagé, aucune preuve" /></Champ>
      )}
      <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); if (await lancer(onToast, "confirmerConducteurIncident", mode === "nd" ? { id: incident.id, statut: "non_determine", motif } : { id: incident.id, matricule }, "Enregistré")) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-xl bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm shadow-sm">{envoi ? "Envoi…" : "Confirmer"}</button>
    </Fenetre>
  );
}
