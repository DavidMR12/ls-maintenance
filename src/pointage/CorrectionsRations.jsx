// =============================================================
// Corrections après paiement d'un lot de rations (cahier V1.1, COR-01) : proposition, décision de la Finance, complément ou remboursement.
// Le lot et le paiement d'origine ne changent jamais. Logique : functions/shared/rations/ajustements.js. Réseau obligatoire.
// =============================================================
import Select from "../Select";
import React, { useState } from "react";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { compresserImage } from "../caisse/caisse-service";
import { commandePointage, envoyerPhotoPointage } from "./pointage-service";
import { ETATS_AJUSTEMENT, VALEURS, montantActuel, montantDeValeur } from "../../functions/shared/rations/ajustements.js";
import { estMobileMoney } from "../../functions/shared/caisse/index.js";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;

function Proposer({ lot, onFait, onClose, onToast }) {
  const [ligne, setLigne] = useState("");
  const [valeur, setValeur] = useState("");
  const [motif, setMotif] = useState("");
  const [preuve, setPreuve] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const l = lot.lignes.find((x) => `${x.date}_${x.cle}` === ligne);
  const avant = l ? montantActuel(l, lot.ajustements) : 0;
  const apres = l && valeur ? montantDeValeur(valeur, l.date, lot.baremes) : null;
  const envoyer = async () => {
    setEnCours(true);
    try {
      const photo = preuve ? await envoyerPhotoPointage(await compresserImage(preuve)) : null;
      await commandePointage("proposerCorrectionRation", { id: lot.id, date: l.date, cle: l.cle, valeur, motif, preuve: photo });
      onToast("✅ Correction envoyée à la Finance");
      await onFait();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnCours(false); }
  };
  return (
    <Fenetre titre="Proposer une correction" onClose={onClose}>
      <Champ label="Journée" requis>
        <Select recherche value={ligne} onChange={(e) => setLigne(e.target.value)} className={classeChamp}>
          <option value="">Choisir…</option>
          {lot.lignes.map((x) => <option key={`${x.date}_${x.cle}`} value={`${x.date}_${x.cle}`}>{x.nom} · {jourFr(x.date)} · {f(montantActuel(x, lot.ajustements))}</option>)}
        </Select>
      </Champ>
      {l && (
        <Champ label="Nouveau montant" requis>
          <Select value={valeur} onChange={(e) => setValeur(e.target.value)} className={classeChamp}>
            <option value="">Choisir…</option>
            {Object.entries(VALEURS).map(([k, t]) => <option key={k} value={k}>{t} : {f(montantDeValeur(k, l.date, lot.baremes))}</option>)}
          </Select>
        </Champ>
      )}
      {apres !== null && <p className="text-sm text-slate-700">{f(avant)} → {f(apres)} : {apres > avant ? `complément de ${f(apres - avant)}` : apres < avant ? `${f(avant - apres)} à rembourser` : "aucun changement"}.</p>}
      <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Preuve (photo)"><input type="file" accept="image/*" onChange={(e) => setPreuve(e.target.files?.[0] || null)} className={classeChamp} /></Champ>
      <button disabled={enCours || !l || !valeur || apres === avant || motif.trim().length < 4} onClick={envoyer} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Envoyer à la Finance</button>
    </Fenetre>
  );
}

function Decider({ a, modes, onAction, onClose }) {
  const [motif, setMotif] = useState("");
  const [mode, setMode] = useState("");
  const [wave, setWave] = useState("");
  const complement = a.ecart > 0;
  return (
    <Fenetre titre={`Correction — ${a.nom}`} onClose={onClose}>
      <p className="text-sm text-slate-700">Journée du {jourFr(a.date)} : {f(a.avant)} → {f(a.apres)}. {a.motif}</p>
      {complement && (
        <>
          <Champ label="Mode de paiement du complément" requis>
            <Select value={mode} onChange={(e) => setMode(e.target.value)} className={classeChamp}>
              <option value="">Choisir…</option>
              {modes.map((m) => <option key={m}>{m}</option>)}
            </Select>
          </Champ>
          {estMobileMoney(mode) && <Champ label="Numéro Wave du responsable" requis><input value={wave} inputMode="numeric" onChange={(e) => setWave(e.target.value)} className={classeChamp} /></Champ>}
        </>
      )}
      <Champ label="Note (obligatoire pour refuser)"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <div className="grid grid-cols-2 gap-2">
        <button disabled={motif.trim().length < 4} onClick={() => onAction("decider", { decision: "refuser", motif })} className="py-3 rounded-full bg-white border-2 border-red-300 disabled:border-slate-200 disabled:text-slate-400 text-red-700 font-bold text-sm">Refuser</button>
        <button disabled={complement && !mode} onClick={() => onAction("decider", { decision: "valider", motif, mode, wave })} className="py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Valider</button>
      </div>
    </Fenetre>
  );
}

function Rembourser({ a, codeRequis, direction, onAction, onClose }) {
  const [compte, setCompte] = useState("especes");
  const [code, setCode] = useState("");
  const [motif, setMotif] = useState("");
  return (
    <Fenetre titre={`Remboursement — ${a.nom}`} onClose={onClose}>
      <p className="text-sm text-slate-700">À recevoir : <b>{f(-a.ecart)}</b>. Rien n'est retenu d'office sur le salaire ou sur un autre lot.</p>
      <Champ label="Compte qui reçoit l'argent" requis>
        <Select value={compte} onChange={(e) => setCompte(e.target.value)} className={classeChamp}>
          <option value="especes">Caisse (espèces)</option>
          <option value="wave">Wave</option>
        </Select>
      </Champ>
      {codeRequis && <Champ label="Votre code personnel" requis><input type="password" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={codeRequis && code.length < 4} onClick={() => onAction("rembourser", { compte, code })} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Argent reçu</button>
      {direction && (
        <>
          <Champ label="Motif de l'abandon"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={motif.trim().length < 4} onClick={() => onAction("abandonner", { motif })} className="w-full py-2.5 rounded-full bg-white border-2 border-red-300 disabled:border-slate-200 disabled:text-slate-400 text-red-700 font-bold text-sm">Abandonner le remboursement</button>
        </>
      )}
    </Fenetre>
  );
}

export default function CorrectionsRations({ lot, enLigne, onFait, onToast }) {
  const [fenetre, setFenetre] = useState(null);
  const { peut } = lot;
  const action = async (a, sorte, donnees) => {
    try { await commandePointage("traiterCorrectionRation", { id: a.id, sorte, ...donnees }); onToast("✅ Correction enregistrée"); setFenetre(null); await onFait(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  if (!lot.ajustements.length && !(peut.corriger && enLigne)) return null;
  return (
    <Carte titre="Corrections après paiement">
      <p className="text-xs text-slate-600">Le lot et le paiement d'origine ne changent pas : chaque correction s'y ajoute.</p>
      {lot.ajustements.map((a) => (
        <div key={a.id} className="py-2 border-t border-slate-100">
          <div className="text-sm font-bold">{a.nom} · {jourFr(a.date)} · {f(a.avant)} → {f(a.apres)}</div>
          <div className="text-xs text-slate-600">{a.rejete ? "Complément rejeté en Caisse : rien n'est changé" : ETATS_AJUSTEMENT[a.etat]} · {a.motif} · par {a.demandeur?.nom}</div>
          {a.complementNum && <div className="text-xs text-slate-600">Lot de complément {a.complementNum}, à suivre dans la liste des lots.</div>}
          {a.preuve?.url && <a href={a.preuve.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-ls-blue-700">Voir la preuve</a>}
          {enLigne && a.etat === "proposee" && peut.decider && a.demandeur?.uid !== peut.uid && <button onClick={() => setFenetre({ k: "decider", a })} className="block mt-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold shadow-sm">Décider</button>}
          {enLigne && a.etat === "a_rembourser" && peut.confirmer && <button onClick={() => setFenetre({ k: "rembourser", a })} className="block mt-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold shadow-sm">Remboursement</button>}
        </div>
      ))}
      {peut.corriger && enLigne && <button onClick={() => setFenetre({ k: "proposer" })} className="w-full mt-2 py-2.5 rounded-full bg-white border-2 border-ls-blue-700 text-ls-blue-700 font-bold text-sm">Proposer une correction</button>}
      {fenetre?.k === "proposer" && <Proposer lot={lot} onFait={async () => { setFenetre(null); await onFait(); }} onClose={() => setFenetre(null)} onToast={onToast} />}
      {fenetre?.k === "decider" && <Decider a={fenetre.a} modes={lot.modes} onAction={(s, d) => action(fenetre.a, s, d)} onClose={() => setFenetre(null)} />}
      {fenetre?.k === "rembourser" && <Rembourser a={fenetre.a} codeRequis={peut.codeRequis} direction={peut.direction} onAction={(s, d) => action(fenetre.a, s, d)} onClose={() => setFenetre(null)} />}
    </Carte>
  );
}
