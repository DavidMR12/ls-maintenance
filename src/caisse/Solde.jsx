// Soldes (RAF, Direction, caisse et support) : un solde par compte — Wave (le solde affiché jusqu'ici),
// caisse en espèces, banque —, alerte sous le seuil (Wave), approvisionnement (RAF, Direction, ou personne
// habilitée avec son code), recomptage (RAF, Direction), récapitulatif des mouvements cliquables (point 14).
// La caisse en consultation (Mme Koné) voit tout sans rien modifier.
import Select from "../Select";
import { EnTetePage, BoutonRetour, ChargementZone } from "../habillage";
import React, { useState } from "react";
import { ChevronLeft, Wallet, Plus, Calculator, Loader2, AlertTriangle, CalendarDays, Smartphone, Banknote, Info, Inbox } from "lucide-react";
import {
  formatF, soldeBas, montantMouvement, peutRecompterSolde, estPayeur, codeCaisseValide, COMPTES, ORDRE_COMPTES, compteDe,
} from "../../functions/shared/caisse/index.js";
import { messageErreur } from "../session";
import { commandeCaisse } from "./caisse-service";
import { ChampCode } from "./CodeCaisse";
import { LigneMouvement, FicheMouvement } from "./Operations";
import { Carte, Champ, Fenetre, classeChamp, BoutonPdf } from "./ui";
import { exporterSolde } from "./pdf";
import IconeWave from "../IconeWave";

// Le compte « banque » est tenu dans le module Financier (solde bancaire unique, décision de David du 17/10/2026)
const COMPTES_CAISSE = ORDRE_COMPTES.filter((c) => c !== "banque");

/** Bandeau rouge affiché en haut de la Caisse quand le solde Wave passe sous le seuil */
export function AlerteSolde({ solde, seuil, onOuvrir }) {
  if (!solde || !soldeBas(solde.montant, seuil)) return null;
  return (
    <button onClick={onOuvrir}
      className="w-full flex items-start gap-2 rounded-2xl border-2 border-red-400 bg-gradient-to-r from-red-600 to-red-500 text-white p-3 text-left shadow-md">
      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
      <span className="text-sm">
        <b>Solde Wave bas : {formatF(solde.montant)}</b><br />
        En dessous du seuil d’alerte de {formatF(seuil)}. Prévoir un approvisionnement.
      </span>
    </button>
  );
}

export default function Solde({ soldes, mouvements, config, utilisateur, onToast, onRetour, onOuvrirDemande, onOperations }) {
  const [action, setAction] = useState(null);
  const [compte, setCompte] = useState("wave");
  const [fiche, setFiche] = useState(null);
  const recompter = peutRecompterSolde(utilisateur);
  const approvisionner = recompter || estPayeur(utilisateur);
  const s = soldes?.[compte];
  const bas = compte === "wave" && s && soldeBas(s.montant, config.seuilSolde);
  const duCompte = mouvements.filter((m) => compteDe(m) === compte);
  const ouvrir = (m) => (m.type === "paiement" && m.demande?.id ? onOuvrirDemande(m.demande.id) : setFiche(m));

  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
      <EnTetePage Icone={Wallet} titre="Soldes" sousTitre="Wave et caisse en espèces : approvisionnement, recomptage, mouvements" />

      <div className="grid grid-cols-2 gap-2">
        {COMPTES_CAISSE.map((c) => {
          const x = soldes?.[c];
          const rouge = c === "wave" && x && soldeBas(x.montant, config.seuilSolde);
          return (
            <button key={c} onClick={() => setCompte(c)}
              className={`relative rounded-2xl p-3 text-left border-2 shadow-sm ${compte === c ? "border-ls-orange-500 ring-2 ring-ls-orange-100" : "border-slate-200"} ${rouge ? "bg-red-50" : "bg-white"}`}>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500"><span className={`w-6 h-6 rounded-lg flex items-center justify-center text-white ${c === "wave" ? "bg-sky-500" : "bg-emerald-600"}`}>{c === "wave" ? <IconeWave className="w-3.5 h-3.5" /> : <Banknote className="w-3.5 h-3.5" />}</span>{COMPTES[c].nom}</div>
              <div className={`text-sm font-black whitespace-nowrap ${rouge ? "text-red-700" : "text-ls-blue-800"}`}>
                {x === undefined ? "…" : x ? formatF(x.montant) : "—"}
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-xs text-slate-500 flex items-start gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 mt-px text-ls-blue-500" />Le solde bancaire est suivi dans le module Financier : les paiements par chèque ou par virement y sont repris automatiquement.</p>

      <div className={`rounded-3xl p-5 border shadow-lg ${bas ? "bg-red-50 border-red-300" : "bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white"}`}>
        {s === undefined ? <ChargementZone /> : !s ? (
          <p className={`text-sm ${bas ? "text-slate-700" : "text-white/90"}`}>
            Aucun solde enregistré pour le compte <b>{COMPTES[compte].nom}</b>. Commencez par <b>« Définir le solde »</b> avec le montant
            réellement disponible aujourd’hui : les paiements suivants seront déduits automatiquement.
          </p>
        ) : (
          <>
            <div className={`text-xs font-bold ${bas ? "text-slate-500" : "text-white/75"}`}>Solde {COMPTES[compte].nom}</div>
            <div className={`text-4xl font-black ${bas ? "text-red-700" : "text-white"}`}>{formatF(s.montant)}</div>
            {compte === "wave" && (
              <div className={`text-xs mt-1 inline-block rounded-full px-2.5 py-0.5 ${bas ? "text-red-700 font-bold bg-red-100" : "text-white/85 bg-white/15"}`}>
                {bas ? "Sous le seuil d’alerte" : "Seuil d’alerte"} : {formatF(config.seuilSolde)}
              </div>
            )}
          </>
        )}
      </div>

      {(approvisionner || recompter) && (
        <div className="grid grid-cols-2 gap-2">
          {approvisionner && (
            <button onClick={() => setAction("appro")} className="flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">
              <Plus className="w-4 h-4" /> Approvisionner
            </button>
          )}
          {recompter && (
            <button onClick={() => setAction("solde")} className="flex items-center justify-center gap-2 py-3.5 rounded-xl bg-white border-2 border-slate-200 shadow-sm text-slate-700 font-bold text-sm">
              <Calculator className="w-4 h-4" /> {s ? "Recompter" : "Définir le solde"}
            </button>
          )}
        </div>
      )}
      {!approvisionner && <p className="inline-block text-xs font-bold text-slate-600 rounded-full bg-slate-100 px-3 py-1">Consultation seulement.</p>}
      <p className="text-xs text-slate-500">
        Chaque paiement sort du compte de son mode de paiement : Wave, espèces (caisse), chèque ou virement (banque).
        « Recompter » remplace le solde par le montant réellement constaté ; l’écart est conservé dans l’historique.
      </p>
      {onOperations && (
        <button onClick={onOperations} className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-2xl border-2 border-ls-blue-200 bg-white shadow-sm text-ls-blue-700">
          <span className="w-10 h-10 shrink-0 rounded-xl bg-ls-blue-50 grid place-items-center"><CalendarDays className="w-5 h-5" /></span>
          <span className="min-w-0 text-left leading-tight">
            <span className="block font-bold text-sm mot-entier">Opérations journalières</span>
            <span className="block text-xs text-slate-500 mot-entier">Filtres par période, site, nature…</span>
          </span>
        </button>
      )}

      <Carte titre={`Mouvements — ${COMPTES[compte].nom}`}>
        {!duCompte.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucun mouvement.</p> : (
          <ul className="divide-y divide-slate-100">
            {duCompte.map((m) => <li key={m.id}><LigneMouvement m={m} onOuvrir={ouvrir} /></li>)}
          </ul>
        )}
      </Carte>

      <BoutonPdf label={`Exporter le récapitulatif ${COMPTES[compte].nom} (PDF)`} onToast={onToast}
        onExporter={() => exporterSolde(compte, s, duCompte, { auteur: utilisateur.nom })} />

      {action && <FenetreSolde action={action} compte={compte} avecCode={action === "appro" && !recompter} codeDefini={utilisateur.codeCaisse}
        onToast={onToast} onClose={() => setAction(null)} />}
      {fiche && <FicheMouvement m={fiche} onClose={() => setFiche(null)} />}
    </div>
  );
}

function FenetreSolde({ action, compte: compteInitial, avecCode, codeDefini, onToast, onClose }) {
  const [compte, setCompte] = useState(compteInitial);
  const [code, setCode] = useState("");
  const [montant, setMontant] = useState("");
  const [note, setNote] = useState("");
  const [enCours, setEnCours] = useState(false);
  const appro = action === "appro";
  const valeur = appro ? montantMouvement(montant) : (montant !== "" && Number(montant) >= 0 ? Math.round(Number(montant)) : null);

  const confirmer = async () => {
    if (valeur === null) { onToast("Indiquez un montant valide", "err"); return; }
    if (avecCode && !codeCaisseValide(code)) { onToast("Saisissez votre code de caisse", "err"); return; }
    setEnCours(true);
    try {
      await commandeCaisse(appro ? "approvisionnerCaisse" : "definirSoldeCaisse", { montant: valeur, note, compte, ...(avecCode ? { code } : {}) });
      onToast(appro ? `Approvisionnement ${COMPTES[compte].nom} de ${formatF(valeur)} enregistré` : `Solde ${COMPTES[compte].nom} fixé à ${formatF(valeur)}`);
      onClose();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Fenetre titre={appro ? "Approvisionner" : "Solde constaté"} onClose={() => !enCours && onClose()}>
      <Champ label="Compte" requis>
        <Select value={compte} onChange={(e) => setCompte(e.target.value)} className={classeChamp}>
          {COMPTES_CAISSE.map((c) => <option key={c} value={c}>{COMPTES[c].nom}</option>)}
        </Select>
      </Champ>
      <Champ label={appro ? "Montant ajouté (F)" : "Montant réellement disponible (F)"} requis>
        <input type="text" inputMode="numeric" autoFocus
          value={montant ? new Intl.NumberFormat("fr-FR").format(Number(montant)) : ""}
          onChange={(e) => setMontant(e.target.value.replace(/\D/g, ""))} placeholder="0" className={`${classeChamp} text-lg font-black text-right`} />
      </Champ>
      <Champ label="Note">
        <input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp}
          placeholder={appro ? "ex. Dépôt Wave du 09/10" : "ex. Comptage de fin de mois"} />
      </Champ>
      {avecCode && (codeDefini
        ? <ChampCode label="Mon code de caisse" valeur={code} onChange={setCode} />
        : <p className="text-sm font-bold text-red-700">Choisissez d’abord votre code de caisse : Paramètres → Mon code de caisse.</p>)}
      <div className="flex gap-2 pt-1">
        <button onClick={confirmer} disabled={enCours}
          className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {enCours && <Loader2 className="w-5 h-5 animate-spin" />} Enregistrer
        </button>
        <button onClick={onClose} disabled={enCours} className="px-4 py-3 rounded-xl border-2 border-slate-200 font-bold text-slate-700">Fermer</button>
      </div>
    </Fenetre>
  );
}
