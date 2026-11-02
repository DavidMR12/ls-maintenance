// =============================================================
// Remise des rations sur site (cahier V1.1, CAI-04 et CAI-05) : argent reçu, émargement signé par personne, retour du reliquat, clôture.
// Logique : functions/shared/rations/remise.js ; commandes : functions/rations.js. Réseau obligatoire.
// =============================================================
import Select from "../Select";
import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, FileDown, Loader2, PenLine } from "lucide-react";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { commandePointage } from "./pointage-service";
import Tableau from "../Tableau";
import SignaturePad, { SignatureAffichee } from "../SignaturePad";
import { exporterEmargement } from "../caisse/pdf";
import { ETATS_REMISE } from "../../functions/shared/rations/remise.js";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const quand = (ms) => new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Chiffres({ b }) {
  const cases = [["Droit validé", b.droit], ["Décaissé", b.decaisse], ["Reçu sur site", b.recu], ["Distribué", b.distribue], ["Retourné", b.retourDeclare], ["Reste à distribuer", b.resteADistribuer]];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {cases.map(([l, v]) => (
        <div key={l} className="rounded-lg bg-white border border-slate-200 px-3 py-2">
          <div className="text-[11px] font-bold text-slate-500">{l}</div>
          <div className="text-sm font-black text-slate-900">{f(v)}</div>
        </div>
      ))}
    </div>
  );
}

/** Saisie d'un montant et d'un texte (réception, retour, clôture) */
function FenetreSaisie({ titre, avecMontant = true, montant: depart = "", libelle, requis, onValider, onClose, children, pret = true }) {
  const [montant, setMontant] = useState(String(depart));
  const [texte, setTexte] = useState("");
  const [enCours, setEnCours] = useState(false);
  const valider = async () => { setEnCours(true); try { await onValider({ montant, texte }); } finally { setEnCours(false); } };
  return (
    <Fenetre titre={titre} onClose={onClose}>
      {avecMontant && <Champ label="Montant" requis><input value={montant} inputMode="numeric" onChange={(e) => setMontant(e.target.value)} className={classeChamp} /></Champ>}
      {libelle && <Champ label={libelle} requis={requis}><input value={texte} onChange={(e) => setTexte(e.target.value)} className={classeChamp} /></Champ>}
      {children}
      <button disabled={enCours || !pret || (avecMontant && !montant) || (requis && texte.trim().length < 4)} onClick={valider} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Enregistrer</button>
    </Fenetre>
  );
}

function Emargement({ lot, p, onFait, onClose, onToast }) {
  const [signature, setSignature] = useState("");
  const [enCours, setEnCours] = useState(false);
  const signer = async () => {
    setEnCours(true);
    try { await commandePointage("emargerRation", { id: lot.id, cle: p.cle, signature }); onToast(`✅ ${p.nom} : ${f(p.montant)} remis`); await onFait(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnCours(false); }
  };
  return (
    <Fenetre titre={`Émargement — ${p.nom}`} onClose={onClose}>
      <p className="text-sm text-slate-700">Remettez <b>{f(p.montant)}</b> ({p.jours} jour{p.jours > 1 ? "s" : ""} : {p.dates.map(jourFr).join(", ")}), puis faites signer la personne elle-même.</p>
      <SignaturePad value={signature} onChange={setSignature} label={`Signature de ${p.nom}`} />
      <button disabled={!signature || enCours} onClick={signer} className="w-full py-3 rounded-lg bg-ls-orange-500 disabled:bg-slate-300 text-white font-black text-sm">Confirmer la remise de {f(p.montant)}</button>
    </Fenetre>
  );
}

function FicheLot({ id, auteur, onRetour, onToast }) {
  const [lot, setLot] = useState(null);
  const [fenetre, setFenetre] = useState(null);
  const [compte, setCompte] = useState("especes");
  const [code, setCode] = useState("");
  const charger = useCallback(async () => {
    try { setLot(await commandePointage("ficheRemise", { id })); setFenetre(null); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  }, [id, onToast]);
  useEffect(() => { charger(); }, [charger]);
  const agir = async (commande, donnees, message) => {
    try { await commandePointage(commande, { id, ...donnees }); onToast(message); await charger(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  if (!lot) return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const { bilan: b, peut, remise } = lot;
  const servis = lot.personnes.filter((p) => p.emargement).length;
  const aRecevoir = Math.max(0, b.attendu - b.recu);
  const retoursAttente = remise.retours.filter((r) => !r.confirme);
  const ecart = b.ecart > 0;
  const peutCloturer = peut.cloturer && lot.blocages.length === 0;
  return (
    <div className="space-y-4">
      <button onClick={onRetour} className="flex items-center gap-1 text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Tous les lots</button>
      <div className="rounded-xl bg-ls-blue-50 border-2 border-ls-blue-200 p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div><div className="font-black text-ls-blue-900">{lot.num} · {lot.site}</div><div className="text-xs text-slate-600">Du {jourFr(lot.du)} au {jourFr(lot.au)} · {ETATS_REMISE[lot.etat]}</div></div>
          <button onClick={() => exporterEmargement(lot, { auteur })} className="shrink-0 flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold"><FileDown className="w-4 h-4" /> PDF</button>
        </div>
        <Chiffres b={b} />
        {ecart && b.recu > 0 && <p className="text-xs font-bold text-red-700">Écart : {f(b.ecart)} décaissés mais pas reçus sur site.</p>}
        {b.recu > 0 && <p className="text-xs text-slate-600">La réception ne prouve pas la distribution : seules les signatures ci-dessous comptent.</p>}
      </div>
      {peut.agir && (
        <div className="grid grid-cols-2 gap-2">
          <button disabled={aRecevoir <= 0} onClick={() => setFenetre({ k: "reception" })} className="py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Argent reçu sur site</button>
          <button disabled={b.resteADistribuer <= 0} onClick={() => setFenetre({ k: "retour" })} className="py-3 rounded-lg bg-white border-2 border-ls-blue-700 disabled:border-slate-300 disabled:text-slate-400 text-ls-blue-700 font-bold text-sm">Retourner le reliquat</button>
        </div>
      )}
      <Carte titre={`Émargement (${servis} / ${lot.personnes.length})`}>
        <ul className="divide-y divide-slate-100">
          {lot.personnes.map((p) => (
            <li key={p.cle} className="py-2 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold">{p.nom}</div>
                <div className="text-xs text-slate-600">{p.jours} jour{p.jours > 1 ? "s" : ""} · {f(p.montant)}</div>
                {p.emargement && <SignatureAffichee titre="Remis par" s={{ image: p.emargement.signature, nom: p.emargement.par?.nom, at: p.emargement.at }} />}
              </div>
              {p.emargement ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                : peut.agir && <button disabled={p.montant > b.resteADistribuer} onClick={() => setFenetre({ k: "emarger", p })} className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-lg bg-ls-orange-500 disabled:bg-slate-300 text-white text-xs font-bold"><PenLine className="w-4 h-4" /> Émarger</button>}
            </li>
          ))}
        </ul>
      </Carte>
      {remise.receptions.length > 0 && (
        <Carte titre="Réceptions sur site">
          <Tableau colonnes={[{ titre: "Date", rendu: (r) => quand(r.at) }, { titre: "Montant", rendu: (r) => f(r.montant) }, { titre: "Par", rendu: (r) => r.par?.nom }, { titre: "Note", rendu: (r) => r.note || "—" }]} lignes={remise.receptions} cle={(r) => r.id} />
        </Carte>
      )}
      {remise.retours.length > 0 && (
        <Carte titre="Retours de reliquat">
          <Tableau colonnes={[{ titre: "Date", rendu: (r) => quand(r.at) }, { titre: "Montant", rendu: (r) => f(r.montant) }, { titre: "Motif", rendu: (r) => r.motif }, { titre: "Caisse", rendu: (r) => (r.confirme ? `Reçu par ${r.confirme.par?.nom}` : "À confirmer") }]} lignes={remise.retours} cle={(r) => r.id} />
          {peut.confirmer && retoursAttente.map((r) => (
            <button key={r.id} onClick={() => setFenetre({ k: "confirmer", r })} className="w-full mt-2 py-2.5 rounded-lg bg-ls-blue-700 text-white font-bold text-sm">Confirmer le retour de {f(r.montant)}</button>
          ))}
        </Carte>
      )}
      {remise.cloture ? (
        <Carte titre="Clôture">
          <p className="text-sm">Clôturé le {quand(remise.cloture.at)} par {remise.cloture.par?.nom}{remise.cloture.motif ? ` : ${remise.cloture.motif}` : ""}.</p>
          {remise.cloture.nonRemis.length > 0 && <p className="text-sm text-slate-700 mt-1">Non remis, journées à reprendre dans un nouveau lot : {remise.cloture.nonRemis.map((p) => `${p.nom} (${f(p.montant)})`).join(", ")}.</p>}
        </Carte>
      ) : peut.cloturer && (
        <Carte titre="Clôturer le lot">
          {lot.blocages.map((x) => <p key={x} className="text-sm text-slate-700">• {x}</p>)}
          <button disabled={!peutCloturer} onClick={() => setFenetre({ k: "cloture" })} className="w-full mt-2 py-3 rounded-lg bg-ls-orange-500 disabled:bg-slate-300 text-white font-black text-sm">Clôturer</button>
        </Carte>
      )}
      {fenetre?.k === "reception" && <FenetreSaisie titre="Argent reçu sur site" montant={aRecevoir} libelle="Note" onClose={() => setFenetre(null)} onValider={({ montant, texte }) => agir("recevoirFondsRations", { montant, note: texte }, "✅ Réception enregistrée")} />}
      {fenetre?.k === "retour" && <FenetreSaisie titre="Retourner le reliquat" montant={b.resteADistribuer} libelle="Motif" requis onClose={() => setFenetre(null)} onValider={({ montant, texte }) => agir("declarerRetourRations", { montant, motif: texte }, "✅ Retour déclaré, à confirmer par la caisse")} />}
      {fenetre?.k === "emarger" && <Emargement lot={lot} p={fenetre.p} onFait={charger} onClose={() => setFenetre(null)} onToast={onToast} />}
      {fenetre?.k === "confirmer" && (
        <FenetreSaisie titre={`Confirmer le retour de ${f(fenetre.r.montant)}`} avecMontant={false} pret={!peut.codeRequis || code.length >= 4} onClose={() => setFenetre(null)}
          onValider={() => agir("confirmerRetourRations", { retour: fenetre.r.id, compte, code }, "✅ Retour confirmé et ajouté au solde")}>
          <Champ label="Compte qui reçoit l'argent" requis>
            <Select value={compte} onChange={(e) => setCompte(e.target.value)} className={classeChamp}>
              <option value="especes">Caisse (espèces)</option>
              <option value="wave">Wave</option>
            </Select>
          </Champ>
          {peut.codeRequis && <Champ label="Votre code personnel" requis><input type="password" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} className={classeChamp} /></Champ>}
        </FenetreSaisie>
      )}
      {fenetre?.k === "cloture" && (
        <FenetreSaisie titre="Clôturer le lot" avecMontant={false} libelle={ecart ? "Motif de l'écart" : null} requis={ecart} onClose={() => setFenetre(null)} onValider={({ texte }) => agir("cloturerRemiseRations", { motif: texte }, "✅ Lot clôturé")}>
          <p className="text-sm text-slate-700">{lot.personnes.length - servis > 0 ? `${lot.personnes.length - servis} personne(s) non servie(s) : leurs journées reviendront dans le calcul, pour un nouveau lot.` : "Tout le monde a émargé."}</p>
        </FenetreSaisie>
      )}
    </div>
  );
}

export default function RemiseRations({ sites, sitesPilotes, auteur, onToast }) {
  const [site, setSite] = useState(sitesPilotes?.[0] || "");
  const [lots, setLots] = useState(null);
  const [ouvert, setOuvert] = useState(null);
  useEffect(() => {
    if (!site || ouvert) return undefined;
    let actif = true;
    setLots(null);
    commandePointage("listeRemises", { site }).then((r) => { if (actif) setLots(r.lots); }).catch((e) => { if (actif) { setLots([]); onToast("❌ " + messageErreur(e), "err"); } });
    return () => { actif = false; };
  }, [site, ouvert, onToast]);
  if (ouvert) return <FicheLot id={ouvert} auteur={auteur} onRetour={() => setOuvert(null)} onToast={onToast} />;
  const colonnes = [
    { titre: "Lot", rendu: (l) => l.num }, { titre: "Période", rendu: (l) => `${jourFr(l.du)} – ${jourFr(l.au)}` }, { titre: "Personnes", rendu: (l) => l.personnes },
    { titre: "Reçu", rendu: (l) => f(l.bilan.recu) }, { titre: "Distribué", rendu: (l) => f(l.bilan.distribue) }, { titre: "État", rendu: (l) => ETATS_REMISE[l.etat] },
  ];
  return (
    <Carte titre="Remise sur site">
      <Champ label="Site" requis>
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>
          <option value="">Choisir…</option>
          {sites.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Champ>
      {site && lots === null && <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>}
      {lots?.length === 0 && <p className="text-sm text-slate-600 py-2">Aucun lot pour ce site.</p>}
      {lots?.length > 0 && <Tableau colonnes={colonnes} lignes={lots} cle={(l) => l.id} onLigne={(l) => setOuvert(l.id)} />}
    </Carte>
  );
}
