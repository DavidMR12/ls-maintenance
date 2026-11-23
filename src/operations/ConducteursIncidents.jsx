// Lot RH2 (cahier « Module RH » V2.0, §14 ; réponse de David du 17/10/2026) : le responsable des opérations ou un
// superviseur confirme le conducteur d'une panne ou d'un incident de pneu quand aucun convoi ne le prouve. Le
// conducteur déclaré au Pointage ce jour-là est proposé ; rien n'est compté dans le dossier RH avant confirmation.
import Select from "../Select";
import { Wrench, CircleDot, Check, UserCheck, HelpCircle } from "lucide-react";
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
    <Carte titre={`Conducteur à confirmer (${donnees.liste.length})`} Icone={UserCheck} teinte="ambre">
      <p className="text-xs text-slate-600 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">Pannes et incidents de pneus sans convoi qui prouve le conducteur. Confirmez seulement si vous en êtes sûr : le nombre d'incidents n'établit jamais une faute.</p>
      {donnees.liste.map((i) => (
        <div key={i.id} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm space-y-1">
          <div className="flex items-center gap-2.5"><span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${i.type === "pneu" ? "bg-slate-200 text-slate-700" : "bg-orange-100 text-orange-700"}`}>{i.type === "pneu" ? <CircleDot className="w-4 h-4" /> : <Wrench className="w-4 h-4" />}</span><div className="font-bold min-w-0 break-words">{i.type === "pneu" ? `Pneu : ${TYPES_INCIDENT_PNEU[i.nature] || "incident"}` : "Panne"} · {i.immatAffichee} · {fmt(i.at)}</div></div>
          {i.description && <div className="text-xs text-slate-600">{i.description}</div>}
          <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-slate-100">
            {(i.attribution.candidats || []).map((c) => (
              <button key={c.matricule} onClick={() => lancer(onToast, "confirmerConducteurIncident", { id: i.id, matricule: c.matricule }, "Conducteur confirmé")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold shadow-sm"><Check className="w-3.5 h-3.5" />Confirmer {c.nom} (déclaré au Pointage)</button>
            ))}
            <button onClick={() => setChoix({ incident: i, mode: "autre" })} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"><UserCheck className="w-3.5 h-3.5" />Autre conducteur</button>
            <button onClick={() => setChoix({ incident: i, mode: "nd" })} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"><HelpCircle className="w-3.5 h-3.5" />Non déterminé</button>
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
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md shadow-sm flex items-center justify-center gap-2"><Check className="w-4 h-4" />{envoi ? "Envoi…" : "Confirmer"}</button>
    </Fenetre>
  );
}
