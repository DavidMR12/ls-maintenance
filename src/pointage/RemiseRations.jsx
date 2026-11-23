// =============================================================
// Remise des rations sur site (cahier V1.1, CAI-04 et CAI-05) : argent reçu, émargement signé par personne, retour du reliquat, clôture.
// Logique : functions/shared/rations/remise.js ; commandes : functions/rations.js.
// Sans réseau : les lots préparés avec réseau restent sur le téléphone (noms et montants, sans les signatures) ; réception et
// émargement attendent dans la file du Pointage et partent avec le code personnel. Retour, confirmation et clôture exigent le réseau.
// =============================================================
import Select from "../Select";
import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, FileDown, Loader2, PenLine, HandCoins, Undo2, WifiOff, Send, Lock, MapPin, CalendarDays, Info } from "lucide-react";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { commandePointage, envoyerPhotoPointage } from "./pointage-service";
import { compresserImage } from "../caisse/caisse-service";
import BoutonsPhoto from "./BoutonsPhoto";
import Tableau from "../Tableau";
import SignaturePad, { SignatureAffichee } from "../SignaturePad";
import { exporterEmargement } from "../caisse/pdf";
import { ETATS_REMISE, ficheAvecAttente } from "../../functions/shared/rations/remise.js";
import { erreurReseau } from "../../functions/shared/pointage/attente.js";
import { pointer, suivreAttente, synchroniserPointage } from "./attente-service";
import CorrectionsRations from "./CorrectionsRations";
import { BoutonRetour } from "../habillage";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const quand = (ms) => new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Copie locale par compte. Le stockage peut être plein ou refusé : l'écran marche alors seulement avec le réseau.
const cleLocale = (uid) => `ls-remises-${uid}`;
function lireLocal(uid) {
  try { return JSON.parse(localStorage.getItem(cleLocale(uid))) || { sites: {}, fiches: {} }; } catch { return { sites: {}, fiches: {} }; }
}
function modifierLocal(uid, faire) {
  try { const l = lireLocal(uid); faire(l); localStorage.setItem(cleLocale(uid), JSON.stringify(l)); } catch { /* copie locale facultative */ }
}
const sansSignatures = (x) => ({ ...x, remise: { ...x.remise, tentatives: x.remise.tentatives.map(({ signature, ...t }) => t) },
  personnes: x.personnes.map((p) => (p.emargement ? { ...p, emargement: { ...p.emargement, signature: null } } : p)) });

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const BOUTON = "w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";

const ecartOuReste = (b) => b.ecart > 0 || b.resteADistribuer > 0;

function Chiffres({ b }) {
  const cases = [["Droit validé", b.droit], ["Décaissé", b.decaisse], ["Reçu sur site", b.recu], ["Distribué", b.distribue], ["Retourné", b.retourDeclare], ["Reste à distribuer", b.resteADistribuer]];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {cases.map(([l, v], i) => {
        const reste = i === cases.length - 1 && v > 0;
        return (
          <div key={l} className={`rounded-2xl px-3 py-2 border min-w-0 ${reste ? "bg-ls-orange-500 border-ls-orange-300 shadow-md" : "bg-white/10 border-white/15"}`}>
            <div className="text-[10.5px] font-bold text-white/80 leading-tight">{l}</div>
            <div className="text-base font-black text-white whitespace-nowrap">{f(v)}</div>
          </div>
        );
      })}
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
      <button disabled={enCours || !pret || (avecMontant && !montant) || (requis && texte.trim().length < 4)} onClick={valider} className={BOUTON}>{enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />} Enregistrer</button>
    </Fenetre>
  );
}

function Emargement({ lot, p, session, onFait, onClose, onToast }) {
  const [signature, setSignature] = useState("");
  const [enCours, setEnCours] = useState(false);
  const signer = async () => {
    setEnCours(true);
    try {
      const { enAttente } = await pointer({ uid: session.uid, type: "emargerRation", data: { id: lot.id, cle: p.cle, signature }, assiste: true, remise: true, nomPersonne: p.nom, par: { uid: session.uid, nom: session.nom } });
      onToast(enAttente ? `📴 ${p.nom} : signature gardée sur ce téléphone` : `✅ ${p.nom} : ${f(p.aRemettre)} remis`);
      await onFait();
    }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnCours(false); }
  };
  return (
    <Fenetre titre={`Émargement — ${p.nom}`} onClose={onClose}>
      <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white p-3 flex items-center gap-3 shadow-sm">
        <span className="w-11 h-11 rounded-full bg-white/15 border border-white/20 text-sm font-black flex items-center justify-center shrink-0">{initiales(p.nom)}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-bold text-white/80">À remettre en main propre</div>
          <div className="text-xl font-black leading-tight">{f(p.aRemettre)}</div>
          <div className="text-[11px] text-white/80">{p.jours} jour{p.jours > 1 ? "s" : ""} : {p.dates.map(jourFr).join(", ")}</div>
        </div>
      </div>
      <p className="text-xs text-slate-600 flex items-start gap-1.5"><Info className="w-4 h-4 shrink-0 text-ls-blue-600" /> Remettez l'argent, puis faites signer la personne elle-même.</p>
      <SignaturePad value={signature} onChange={setSignature} label={`Signature de ${p.nom}`} />
      <button disabled={!signature || enCours} onClick={signer} className={BOUTON}>{enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <PenLine className="w-5 h-5" />} Confirmer la remise de {f(p.aRemettre)}</button>
    </Fenetre>
  );
}

function FicheLot({ id, session, enLigne, attentes, onRetour, onToast }) {
  const [fiche, setFiche] = useState(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [fenetre, setFenetre] = useState(null);
  const [compte, setCompte] = useState("especes");
  const [code, setCode] = useState("");
  const charger = useCallback(async () => {
    const locale = () => lireLocal(session.uid).fiches[id] || null;
    setFenetre(null);
    if (!navigator.onLine) { setFiche(locale()); setIntrouvable(!locale()); return; }
    try {
      const x = await commandePointage("ficheRemise", { id });
      modifierLocal(session.uid, (l) => { l.fiches[id] = sansSignatures(x); });
      setFiche(x);
    } catch (e) {
      if (erreurReseau(e)) { setFiche(locale()); setIntrouvable(!locale()); } else onToast("❌ " + messageErreur(e), "err");
    }
  }, [id, onToast, session.uid]);
  useEffect(() => { charger(); }, [charger, enLigne]);
  const agir = async (commande, donnees, message) => {
    try { await commandePointage(commande, { id, ...donnees }); onToast(message); await charger(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const recevoir = async ({ montant, texte }) => {
    try {
      const { enAttente } = await pointer({ uid: session.uid, type: "recevoirFondsRations", data: { id, montant, note: texte }, assiste: true, remise: true, nomPersonne: "Réception sur site", par: { uid: session.uid, nom: session.nom } });
      onToast(enAttente ? "📴 Réception gardée sur ce téléphone" : "✅ Réception enregistrée");
      await charger();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  if (introuvable) {
    return (
      <div className="space-y-3">
        <BoutonRetour onClick={onRetour}>Tous les lots</BoutonRetour>
        <div className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 p-5 text-center text-sm text-amber-900 space-y-2"><WifiOff className="w-8 h-8 mx-auto text-amber-500" /><div className="font-bold">Ce lot n'est pas sur ce téléphone : ouvrez-le une fois avec du réseau avant de partir.</div></div>
      </div>
    );
  }
  if (!fiche) return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const lot = ficheAvecAttente(fiche, attentes);
  const { bilan: b, peut, remise } = lot;
  const servis = lot.personnes.filter((p) => p.emargement).length;
  const aRecevoir = Math.max(0, b.attendu - b.recu);
  const retoursAttente = remise.retours.filter((r) => !r.confirme);
  const motifExige = ecartOuReste(b) || remise.tentatives.length > 0;
  const ecart = b.ecart > 0;
  const peutCloturer = peut.cloturer && lot.blocages.length === 0;
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Tous les lots</BoutonRetour>
      <section className="rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white p-4 shadow-lg space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-lg font-black leading-tight break-words">{lot.num}</div>
            <div className="flex flex-wrap gap-1.5 mt-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-bold"><MapPin className="w-3 h-3" />{lot.site}</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-bold"><CalendarDays className="w-3 h-3" />{jourFr(lot.du)} – {jourFr(lot.au)}</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-ls-orange-500 text-[11px] font-black">{ETATS_REMISE[lot.etat]}</span>
            </div>
          </div>
          <button onClick={() => exporterEmargement(lot, { auteur: session.nom })} className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white text-ls-blue-700 text-xs font-black shadow-sm"><FileDown className="w-4 h-4" /> PDF</button>
        </div>
        <Chiffres b={b} />
        {ecart && b.recu > 0 && <p className="text-xs font-bold rounded-xl bg-red-500/90 border border-red-300 px-3 py-2">Écart : {f(b.ecart)} décaissés mais pas reçus sur site.</p>}
        {b.recu > 0 && <p className="text-[11px] text-white/80">La réception ne prouve pas la distribution : seules les signatures ci-dessous comptent.</p>}
      </section>
      {peut.agir && (
        <div className="grid grid-cols-2 gap-2">
          <button disabled={aRecevoir <= 0} onClick={() => setFenetre({ k: "reception" })} className="py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><HandCoins className="w-4 h-4" /> Argent reçu sur site</button>
          <button disabled={b.resteADistribuer <= 0 || !enLigne} onClick={() => setFenetre({ k: "retour" })} className="py-3 rounded-2xl bg-white border-2 border-ls-blue-700 disabled:border-slate-300 disabled:text-slate-400 text-ls-blue-700 font-bold text-sm flex items-center justify-center gap-1.5"><Undo2 className="w-4 h-4" /> Retourner le reliquat</button>
        </div>
      )}
      <Carte titre={`Émargement (${servis} / ${lot.personnes.length})`}>
        {lot.personnes.length > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-bold text-slate-500"><span>Avancement</span><span>{Math.round((servis / lot.personnes.length) * 100)} %</span></div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400" style={{ width: `${(servis / lot.personnes.length) * 100}%` }} /></div>
          </div>
        )}
        <ul className="space-y-2">
          {lot.personnes.map((p) => (
            <li key={p.cle} className={`rounded-2xl border p-2.5 flex items-center gap-2.5 border-l-[5px] ${p.emargement ? "border-emerald-200 border-l-emerald-500 bg-emerald-50/40" : p.bloquee ? "border-red-200 border-l-red-500 bg-red-50/40" : "border-slate-200 border-l-ls-orange-500 bg-white"}`}>
              <span className={`relative w-10 h-10 rounded-full text-xs font-black flex items-center justify-center shrink-0 ${p.emargement ? "bg-emerald-600 text-white" : "bg-ls-blue-50 text-ls-blue-800"}`}>
                {initiales(p.nom)}
                {!p.emargement && p.bloquee && <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center border-2 border-white"><Lock className="w-2 h-2" /></span>}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-black text-slate-900 leading-tight break-words">{p.nom}</div>
                <div className="text-xs text-slate-600">{p.jours} jour{p.jours > 1 ? "s" : ""} · {f(p.emargement?.montant ?? p.aRemettre)}{!p.emargement && p.aRemettre !== p.montant ? ` (au lieu de ${f(p.montant)})` : ""}</div>
                {!p.emargement && p.bloquee && <div className="text-xs font-bold text-red-700">Correction en cours : remise bloquée</div>}
                {p.emargement && <SignatureAffichee titre="Remis par" s={{ image: p.emargement.signature, nom: p.emargement.par?.nom, at: p.emargement.at }} />}
                {p.emargement?.enAttente && <div className="text-xs font-bold text-amber-800">📴 Signée, à envoyer</div>}
              </div>
              {p.emargement ? <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                : peut.agir && !p.bloquee && p.aRemettre > 0 && <button disabled={p.aRemettre > b.resteADistribuer} onClick={() => setFenetre({ k: "emarger", p })} className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 text-white text-xs font-black shadow-sm"><PenLine className="w-4 h-4" /> Émarger</button>}
            </li>
          ))}
        </ul>
      </Carte>
      <FeuillesEmargement id={id} feuilles={remise.feuilles || []} peut={!!peut.feuille} enLigne={enLigne} onFait={charger} onToast={onToast} />
      {remise.receptions.length > 0 && (
        <Carte titre="Réceptions sur site">
          <Tableau colonnes={[{ titre: "Date", rendu: (r) => quand(r.at) }, { titre: "Montant", rendu: (r) => f(r.montant) }, { titre: "Par", rendu: (r) => r.par?.nom }, { titre: "Note", rendu: (r) => r.note || "—" }]} lignes={remise.receptions} cle={(r) => r.id} />
        </Carte>
      )}
      {remise.tentatives.length > 0 && (
        <Carte titre={`Faites sans réseau, non retenues (${remise.tentatives.length})`}>
          <p className="text-xs text-slate-600">Ces opérations ont eu lieu sur site mais n'entrent pas dans les chiffres. Décision de la Direction à la clôture.</p>
          {remise.tentatives.map((x) => (
            <div key={x.id} className="rounded-2xl border border-red-200 border-l-[5px] border-l-red-500 bg-red-50/40 p-2.5">
              <div className="text-sm font-bold">{x.nom} · {f(x.montant)} · {quand(x.at)}</div>
              <div className="text-xs text-red-700">{x.raison}</div>
              {x.signature && <SignatureAffichee titre="Par" s={{ image: x.signature, nom: x.par?.nom, at: x.at }} />}
            </div>
          ))}
        </Carte>
      )}
      {remise.retours.length > 0 && (
        <Carte titre="Retours de reliquat">
          <Tableau colonnes={[{ titre: "Date", rendu: (r) => quand(r.at) }, { titre: "Montant", rendu: (r) => f(r.montant) }, { titre: "Motif", rendu: (r) => r.motif }, { titre: "Caisse", rendu: (r) => (r.confirme ? `Reçu par ${r.confirme.par?.nom}` : "À confirmer") }]} lignes={remise.retours} cle={(r) => r.id} />
          {peut.confirmer && enLigne && retoursAttente.map((r) => (
            <button key={r.id} onClick={() => setFenetre({ k: "confirmer", r })} className="w-full mt-2 py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><CheckCircle2 className="w-4 h-4" /> Confirmer le retour de {f(r.montant)}</button>
          ))}
        </Carte>
      )}
      <CorrectionsRations lot={lot} enLigne={enLigne} onFait={charger} onToast={onToast} />
      {remise.cloture ? (
        <Carte titre="Clôture">
          <p className="text-sm flex items-start gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /><span>Clôturé le {quand(remise.cloture.at)} par {remise.cloture.par?.nom}{remise.cloture.motif ? ` : ${remise.cloture.motif}` : ""}.</span></p>
          {remise.cloture.nonRemis.length > 0 && <p className="text-sm text-slate-700 mt-1">Non remis, journées à reprendre dans un nouveau lot : {remise.cloture.nonRemis.map((p) => `${p.nom} (${f(p.montant)})`).join(", ")}.</p>}
        </Carte>
      ) : peut.cloturer && enLigne && (
        <Carte titre="Clôturer le lot">
          {lot.blocages.map((x) => <p key={x} className="text-sm text-amber-900 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-start gap-1.5"><Lock className="w-4 h-4 shrink-0 mt-0.5" />{x}</p>)}
          <button disabled={!peutCloturer} onClick={() => setFenetre({ k: "cloture" })} className={`${BOUTON} mt-2`}><Lock className="w-5 h-5" /> Clôturer</button>
        </Carte>
      )}
      {fenetre?.k === "reception" && <FenetreSaisie titre="Argent reçu sur site" montant={aRecevoir} libelle="Note" onClose={() => setFenetre(null)} onValider={recevoir} />}
      {fenetre?.k === "retour" && <FenetreSaisie titre="Retourner le reliquat" montant={b.resteADistribuer} libelle="Motif" requis onClose={() => setFenetre(null)} onValider={({ montant, texte }) => agir("declarerRetourRations", { montant, motif: texte }, "✅ Retour déclaré, à confirmer par la caisse")} />}
      {fenetre?.k === "emarger" && <Emargement lot={lot} p={fenetre.p} session={session} onFait={charger} onClose={() => setFenetre(null)} onToast={onToast} />}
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
        <FenetreSaisie titre="Clôturer le lot" avecMontant={false} libelle={motifExige ? "Motif de la décision" : null} requis={motifExige} onClose={() => setFenetre(null)} onValider={({ texte }) => agir("cloturerRemiseRations", { motif: texte }, "✅ Lot clôturé")}>
          <p className="text-sm text-slate-700">{lot.personnes.length - servis > 0 ? `${lot.personnes.length - servis} personne(s) non servie(s) : leurs journées reviendront dans le calcul, pour un nouveau lot.` : "Tout le monde a émargé."}</p>
        </FenetreSaisie>
      )}
    </div>
  );
}

export default function RemiseRations({ session, enLigne, sites, sitesPilotes, onToast }) {
  const [site, setSite] = useState(sitesPilotes?.[0] || "");
  const [lots, setLots] = useState(null);
  const [actualiser, setActualiser] = useState(0);
  const [ouvert, setOuvert] = useState(null);
  const [file, setFile] = useState([]);
  useEffect(() => suivreAttente(session.uid, setFile), [session.uid]);
  const attentes = file.filter((e) => e.remise);
  useEffect(() => {
    if (!site || ouvert) return undefined;
    let actif = true;
    const local = () => lireLocal(session.uid).sites[site] || [];
    if (!enLigne) { setLots(local()); return undefined; }
    setLots(null);
    commandePointage("listeRemises", { site }).then(async (r) => {
      if (!actif) return;
      setLots(r.lots);
      // Lots en cours gardés sur le téléphone, pour pouvoir émarger là où il n'y a pas de réseau
      const enCours = r.lots.filter((l) => l.etat !== "cloture" && l.bilan.decaisse > 0);
      const fiches = await Promise.all(enCours.map((l) => commandePointage("ficheRemise", { id: l.id }).catch(() => null)));
      modifierLocal(session.uid, (m) => {
        m.sites[site] = r.lots;
        const ids = new Set(Object.values(m.sites).flat().map((l) => l.id));
        Object.keys(m.fiches).forEach((id) => { if (!ids.has(id)) delete m.fiches[id]; });
        fiches.filter(Boolean).forEach((x) => { m.fiches[x.id] = sansSignatures(x); });
      });
    }).catch((e) => { if (!actif) return; setLots(local()); if (!erreurReseau(e)) onToast("❌ " + messageErreur(e), "err"); });
    return () => { actif = false; };
  }, [site, ouvert, enLigne, onToast, session.uid]);
  const envoyer = async () => {
    const r = await synchroniserPointage(session.uid, { assistes: true });
    if (!r) onToast("❌ Pas de connexion Internet.", "err");
    else if (r.erreur) onToast("❌ " + messageErreur(r.erreur), "err");
    else onToast(r.nonRetenues.length ? `⚠ Non retenu : ${r.nonRetenues[0]}` : `✅ ${r.envoyes} opération(s) envoyée(s)`, r.nonRetenues.length ? "err" : "ok");
    setActualiser((n) => n + 1);
  };
  const bandeau = (attentes.length > 0 || !enLigne) && (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-center gap-3 shadow-sm">
      <span className="w-9 h-9 rounded-xl bg-amber-400 text-white flex items-center justify-center shrink-0"><WifiOff className="w-5 h-5" /></span>
      <span className="flex-1 min-w-0">
        {!enLigne && <b className="block">Sans réseau : réception et émargement restent sur ce téléphone.</b>}
        {attentes.length > 0 && <>{attentes.length} opération(s) à envoyer{enLigne ? "" : " dès le retour du réseau, avec votre code personnel"}.</>}
      </span>
      {enLigne && attentes.length > 0 && <button onClick={envoyer} className="px-3 py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold flex items-center gap-1 shadow-sm"><Send className="w-4 h-4" /> Envoyer</button>}
    </div>
  );
  if (ouvert) return <div className="space-y-4">{bandeau}<FicheLot key={actualiser} id={ouvert} session={session} enLigne={enLigne} attentes={attentes} onRetour={() => setOuvert(null)} onToast={onToast} /></div>;
  const colonnes = [
    { titre: "Lot", rendu: (l) => `${l.num}${l.complementDe ? " (complément)" : ""}${l.corrections ? ` · ${l.corrections} correction(s) à traiter` : ""}` }, { titre: "Période", rendu: (l) => `${jourFr(l.du)} – ${jourFr(l.au)}` }, { titre: "Personnes", rendu: (l) => l.personnes },
    { titre: "Reçu", rendu: (l) => f(l.bilan.recu) }, { titre: "Distribué", rendu: (l) => f(l.bilan.distribue) }, { titre: "État", rendu: (l) => ETATS_REMISE[l.etat] },
  ];
  return (
    <div className="space-y-4">
    {bandeau}
    <Carte titre="Remise sur site">
      <Champ label="Site" requis>
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>
          <option value="">Choisir…</option>
          {sites.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Champ>
      {site && lots === null && <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>}
      {lots?.length === 0 && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500 space-y-1"><HandCoins className="w-8 h-8 mx-auto text-slate-300" /><div className="font-bold">{enLigne ? "Aucun lot pour ce site." : "Aucun lot gardé sur ce téléphone pour ce site."}</div></div>}
      {lots?.length > 0 && <Tableau colonnes={colonnes} lignes={lots} cle={(l) => l.id} onLigne={(l) => setOuvert(l.id)} />}
    </Carte>
    </div>
  );
}

/** Photo de la feuille d'émargement papier signée (demande de David du 04/11/2026) : en plus des signatures au doigt ; réseau obligatoire */
function FeuillesEmargement({ id, feuilles, peut, enLigne, onFait, onToast }) {
  const [photo, setPhoto] = useState(null);
  const [galerie, setGalerie] = useState(false);
  const [apercu, setApercu] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => () => apercu && URL.revokeObjectURL(apercu), [apercu]);
  if (!peut && !feuilles.length) return null;
  const choisir = async (file, depuisGalerie) => {
    if (!file) return;
    try { const b = await compresserImage(file); setPhoto(b); setGalerie(depuisGalerie); setApercu(URL.createObjectURL(b)); } catch { onToast("Photo illisible", "err"); }
  };
  const envoyer = async () => {
    setEnvoi(true);
    try {
      await commandePointage("joindreFeuilleEmargement", { id, photo: await envoyerPhotoPointage(photo), galerie });
      onToast("✅ Photo de la feuille enregistrée");
      setPhoto(null); setApercu(null); setGalerie(false);
      await onFait();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Carte titre={`Feuille d'émargement signée (${feuilles.length})`}>
      <p className="text-xs text-slate-600">Photo de la feuille papier signée par les personnes : elle complète les signatures au doigt, elle ne les remplace pas.</p>
      {feuilles.length > 0 && (
        <div className="flex flex-wrap gap-2 my-2">
          {feuilles.map((x) => (
            <a key={x.id} href={x.url} target="_blank" rel="noreferrer" className="block w-24">
              <img src={x.url} alt="" className="w-24 h-24 object-cover rounded-2xl bg-slate-100 border border-slate-200 shadow-sm" />
              <span className="block text-[10px] text-slate-500 leading-tight">{quand(x.at)} · {x.par?.nom}</span>
              {x.galerie && <span className="block text-[10px] font-bold text-amber-800">🖼 galerie</span>}
            </a>
          ))}
        </div>
      )}
      {peut && (enLigne ? (
        <div className="space-y-2">
          <BoutonsPhoto photo={photo} galerie={galerie} onChoix={choisir} avis="Photo de la galerie : elle sera signalée comme importée." />
          {apercu && <img src={apercu} alt="" className="w-full max-h-56 object-contain rounded-lg bg-slate-100" />}
          {photo && <button disabled={envoi} onClick={envoyer} className={BOUTON}>{envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />} {envoi ? "Envoi…" : "Enregistrer la photo de la feuille"}</button>}
        </div>
      ) : <p className="text-xs text-slate-500">Sans réseau : la photo de la feuille s'ajoute au retour du réseau.</p>)}
    </Carte>
  );
}
