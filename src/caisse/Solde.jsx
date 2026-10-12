// Solde de la caisse (RAF, Direction, caisse et support) : montant actuel, alerte sous le seuil,
// approvisionnement (RAF, Direction, ou caisse habilitée avec son code), recomptage (RAF, Direction),
// historique des mouvements. La caisse en consultation (Mme Koné) voit tout sans rien modifier.
import React, { useState } from "react";
import { ChevronLeft, Wallet, Plus, Calculator, Loader2, AlertTriangle, ArrowDownCircle, ArrowUpCircle, Scale } from "lucide-react";
import { formatF, soldeBas, montantMouvement, peutRecompterSolde, estPayeur, codeCaisseValide } from "../../functions/shared/caisse/index.js";
import { ChampCode } from "./CodeCaisse";
import { messageErreur } from "../session";
import { commandeCaisse } from "./caisse-service";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure } from "./ui";

/** Bandeau rouge affiché en haut de la Caisse quand le solde passe sous le seuil */
export function AlerteSolde({ solde, seuil, onOuvrir }) {
  if (!solde || !soldeBas(solde.montant, seuil)) return null;
  return (
    <button onClick={onOuvrir}
      className="w-full flex items-start gap-2 rounded-xl border-2 border-red-400 bg-red-600 text-white p-3 text-left shadow">
      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
      <span className="text-sm">
        <b>Solde de caisse bas : {formatF(solde.montant)}</b><br />
        En dessous du seuil d’alerte de {formatF(seuil)}. Prévoir un approvisionnement.
      </span>
    </button>
  );
}

const LIBELLES = {
  appro: { titre: "Approvisionnement", icone: ArrowUpCircle, couleur: "text-emerald-700" },
  paiement: { titre: "Paiement", icone: ArrowDownCircle, couleur: "text-red-700" },
  solde: { titre: "Solde compté", icone: Scale, couleur: "text-ls-blue-700" },
};

export default function Solde({ solde, mouvements, config, utilisateur, onToast, onRetour }) {
  const [action, setAction] = useState(null);
  const recompter = peutRecompterSolde(utilisateur);
  const approvisionner = recompter || estPayeur(utilisateur);
  const bas = solde && soldeBas(solde.montant, config.seuilSolde);
  return (
    <div className="space-y-4">
      <button onClick={onRetour} className="flex items-center gap-1 text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Demandes</button>
      <h2 className="text-xl font-black text-ls-blue-700 flex items-center gap-2"><Wallet className="w-6 h-6" /> Solde de la caisse</h2>

      <div className={`rounded-2xl p-5 border-2 ${bas ? "bg-red-50 border-red-400" : "bg-white border-slate-200"}`}>
        {solde === undefined ? <Loader2 className="w-6 h-6 animate-spin text-slate-400" /> : solde === null ? (
          <p className="text-sm text-slate-700">
            Aucun solde enregistré. Commencez par <b>« Définir le solde »</b> avec le montant réellement présent en caisse aujourd’hui :
            les paiements suivants seront déduits automatiquement.
          </p>
        ) : (
          <>
            <div className="text-xs font-bold uppercase text-slate-500">Solde actuel</div>
            <div className={`text-4xl font-black ${bas ? "text-red-700" : "text-ls-blue-800"}`}>{formatF(solde.montant)}</div>
            <div className={`text-xs mt-1 ${bas ? "text-red-700 font-bold" : "text-slate-500"}`}>
              {bas ? "Sous le seuil d’alerte" : "Seuil d’alerte"} : {formatF(config.seuilSolde)}
            </div>
          </>
        )}
      </div>

      {(approvisionner || recompter) && (
        <div className="grid grid-cols-2 gap-2">
          {approvisionner && (
            <button onClick={() => setAction("appro")} className="flex items-center justify-center gap-2 py-3 rounded-lg bg-emerald-600 text-white font-bold text-sm">
              <Plus className="w-4 h-4" /> Approvisionner
            </button>
          )}
          {recompter && (
            <button onClick={() => setAction("solde")} className="flex items-center justify-center gap-2 py-3 rounded-lg bg-white border-2 border-slate-300 text-slate-700 font-bold text-sm">
              <Calculator className="w-4 h-4" /> {solde ? "Recompter" : "Définir le solde"}
            </button>
          )}
        </div>
      )}
      {!approvisionner && <p className="text-xs font-bold text-slate-600">Consultation seulement.</p>}
      <p className="text-xs text-slate-500">
        Chaque demande marquée « payée » est déduite automatiquement, quel que soit le mode de paiement.
        « Recompter » remplace le solde par le montant réellement compté ; l’écart est conservé dans l’historique.
      </p>

      <Carte titre="Mouvements">
        {!mouvements.length ? <p className="text-xs text-slate-500">Aucun mouvement.</p> : (
          <ul className="divide-y divide-slate-100">
            {mouvements.map((m) => {
              const l = LIBELLES[m.type] || LIBELLES.solde;
              return (
                <li key={m.id} className="py-2 flex gap-2 items-start">
                  <l.icone className={`w-5 h-5 shrink-0 mt-0.5 ${l.couleur}`} />
                  <div className="flex-1 min-w-0 text-sm">
                    <div className="font-bold text-slate-900">
                      {l.titre}{m.demande ? ` · ${m.demande.num}` : ""}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatDateHeure(m.at)} · {m.par?.nom || "—"}
                      {m.demande ? ` · ${m.demande.benef || ""} · ${m.demande.mode || ""}` : ""}
                      {m.type === "solde" && m.ecart != null ? ` · écart ${m.ecart > 0 ? "+" : ""}${formatF(m.ecart)}` : ""}
                      {m.note ? ` · ${m.note}` : ""}
                    </div>
                  </div>
                  <div className={`text-sm font-black whitespace-nowrap ${l.couleur}`}>
                    {m.type === "solde" ? "= " : m.montant > 0 ? "+ " : "− "}{formatF(Math.abs(m.montant))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Carte>

      {action && <FenetreSolde action={action} avecCode={action === "appro" && !recompter} codeDefini={utilisateur.codeCaisse}
        onToast={onToast} onClose={() => setAction(null)} />}
    </div>
  );
}

function FenetreSolde({ action, avecCode, codeDefini, onToast, onClose }) {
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
      await commandeCaisse(appro ? "approvisionnerCaisse" : "definirSoldeCaisse", { montant: valeur, note, ...(avecCode ? { code } : {}) });
      onToast(appro ? `Approvisionnement de ${formatF(valeur)} enregistré` : `Solde fixé à ${formatF(valeur)}`);
      onClose();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Fenetre titre={appro ? "Approvisionner la caisse" : "Solde compté en caisse"} onClose={() => !enCours && onClose()}>
      <Champ label={appro ? "Montant ajouté (F)" : "Montant réellement présent (F)"} requis>
        <input type="text" inputMode="numeric" autoFocus
          value={montant ? new Intl.NumberFormat("fr-FR").format(Number(montant)) : ""}
          onChange={(e) => setMontant(e.target.value.replace(/\D/g, ""))} placeholder="0" className={`${classeChamp} text-lg font-black text-right`} />
      </Champ>
      <Champ label="Note">
        <input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp}
          placeholder={appro ? "ex. Retrait banque du 09/10" : "ex. Comptage de fin de mois"} />
      </Champ>
      {avecCode && (codeDefini
        ? <ChampCode label="Mon code de caisse" valeur={code} onChange={setCode} />
        : <p className="text-sm font-bold text-red-700">Choisissez d’abord votre code de caisse : Paramètres → Mon code de caisse.</p>)}
      <div className="flex gap-2 pt-1">
        <button onClick={confirmer} disabled={enCours}
          className="flex-1 flex items-center justify-center gap-2 py-3 rounded-lg bg-emerald-600 text-white font-black disabled:opacity-50">
          {enCours && <Loader2 className="w-5 h-5 animate-spin" />} Enregistrer
        </button>
        <button onClick={onClose} disabled={enCours} className="px-4 py-3 rounded-lg border-2 border-slate-300 font-bold text-slate-700">Fermer</button>
      </div>
    </Fenetre>
  );
}
