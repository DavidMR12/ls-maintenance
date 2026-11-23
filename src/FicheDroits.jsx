// =============================================================
// Fiche des droits d'un employé (demande de David du 09/11/2026) : tous ses droits, expliqués, rangés par module, et
// modifiables en une fois par la RAF (tout sauf la Direction) ou la Direction. Enregistrement : commande
// enregistrerDroits (functions/comptes.js) ; logique et libellés : functions/shared/droits.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { Check, KeyRound, Loader2, ShieldCheck, History, Info, Wrench, Wallet, UserCog, LogIn, Sparkles, LayoutGrid } from "lucide-react";
import { db } from "./firebase";
import { appeler, messageErreur } from "./session";
import { Fenetre } from "./caisse/ui";
import ListeCoches from "./ListeCoches";
import {
  DROITS, MODULES_DROITS, ROLES_MAINTENANCE, ROLES_CAISSE, droitsDe, differences, refusRAF, droitsDeduits,
} from "../functions/shared/droits.js";
import { confirmer } from "./Dialogues";

const champ = "w-full px-2 py-2 rounded-xl border-2 border-slate-200 bg-white text-sm font-medium";
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();

const dateHeure = (ms) => new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Section({ titre, children, note, Icone = LayoutGrid }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 space-y-2">
      <h4 className="flex items-center gap-2 font-black text-sm text-ls-blue-800 "><span className="w-7 h-7 rounded-lg bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shrink-0"><Icone className="w-4 h-4" /></span>{titre}</h4>
      {note && <p className="text-[11px] text-slate-500">{note}</p>}
      {children}
    </section>
  );
}

/** Choix d'un rôle : une ligne par rôle, avec ce qu'il permet */
function ChoixRole({ nom, valeur, roles, onChange, lecture }) {
  return (
    <div className="space-y-1">
      {[[null, { nom: "Aucun", explication: `Pas d'accès par ce rôle.` }], ...Object.entries(roles)].map(([k, r]) => (
        <label key={k || "aucun"} className={`flex items-start gap-2 rounded-xl p-2 border-2 ${valeur === k ? "border-ls-orange-400 bg-ls-orange-50/40" : "border-slate-100"} ${lecture ? "" : "cursor-pointer"}`}>
          <input type="radio" name={nom} checked={valeur === k} disabled={lecture} onChange={() => onChange(k)} className="mt-0.5 w-4 h-4 shrink-0" />
          <span className="text-sm"><b>{r.nom}</b><span className="block text-[11px] text-slate-600">{r.explication}</span></span>
        </label>
      ))}
    </div>
  );
}

function CaseDroit({ d, valeur, onChange, sites, lecture }) {
  const actif = !!valeur;
  return (
    <div className={`rounded-xl p-2 border-2 ${actif ? "border-emerald-300 bg-emerald-50" : "border-slate-100"}`}>
      <label className={`flex items-start gap-2 ${lecture ? "" : "cursor-pointer"}`}>
        <input type="checkbox" checked={actif} disabled={lecture} className="mt-0.5 w-4 h-4 shrink-0"
          onChange={(e) => onChange(e.target.checked ? (d.sites ? { sites: [], ...(d.horsSite ? { horsSite: false } : {}) } : true) : false)} />
        <span className="text-sm"><b>{d.nom}</b><span className="block text-[11px] text-slate-600">{d.explication}</span></span>
      </label>
      {actif && d.sites && (
        <div className="mt-2 pl-6 space-y-1.5">
          {lecture ? <p className="text-xs">Sites : <b>{valeur.sites?.length ? valeur.sites.join(", ") : "aucun"}</b>{valeur.horsSite ? " · Hors site" : ""}</p> : (
            <>
              <ListeCoches options={sites.map((s) => ({ valeur: s, libelle: s }))} valeurs={valeur.sites || []} onChange={(l) => onChange({ ...valeur, sites: l })}
                vide="Choisir les sites…" unite="site(s)" rechercheTexte="Rechercher un site" className={champ} />
              {d.horsSite && (
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <input type="checkbox" checked={valeur.horsSite === true} onChange={(e) => onChange({ ...valeur, horsSite: e.target.checked })} className="w-4 h-4" /> Hors site aussi
                </label>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Mot de passe, code personnel, habilitation à payer (inchangés, déplacés ici) */
function Connexion({ u, moi, direction, sorte, onInfo, onErreur }) {
  const [mdp, setMdp] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const mdpValide = mdp && mdp.length >= 8 && /[A-Za-z]/.test(mdp) && /\d/.test(mdp);
  const faire = async (type, data, message, question) => {
    if (question && !(await confirmer(question))) return;
    setEnCours(true);
    try { await appeler(type, data); onInfo(message); return true; } catch (e) { onErreur(messageErreur(e)); return false; } finally { setEnCours(false); }
  };
  const sensibles = Array.isArray(u.motDePasseRequis) ? u.motDePasseRequis : [];
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-slate-600">
        {sorte(u) === "aucun" ? "Se connecte sans mot de passe (aucun rôle Caisse ni accès sensible)."
          : sorte(u) === "personnel" ? "Mot de passe personnel." : "Doit choisir son mot de passe à sa prochaine connexion."}
        {sensibles.length > 0 && <> Accès sensible : {sensibles.map((x) => (x === "rh" ? "RH" : "Pointage (responsable)")).join(" et ")} (mot de passe et code personnel obligatoires).</>}
        {u.activeLe?.toDate && <> Mot de passe choisi le {u.activeLe.toDate().toLocaleDateString("fr-FR")}.</>}
      </p>
      {direction && (u.roleCaisse === "CAISSE" || u.roleCaisse === "RAF") && (
        <label className="flex items-center gap-2 font-bold text-slate-700">
          <input type="checkbox" checked={u.payeur === true} disabled={enCours} className="w-4 h-4"
            onChange={(e) => faire("habiliterPayeur", { uid: u.uid, payeur: e.target.checked }, `${u.nom} : ${e.target.checked ? "habilité(e) à payer" : "consultation seulement"}.`)} />
          Habilité(e) à payer et approvisionner (avec code de caisse)
        </label>
      )}
      {direction && u.codeCaisse && (
        <button onClick={() => faire("reinitialiserCodeCaisse", { uid: u.uid }, `Code personnel de ${u.nom} réinitialisé.`, `Réinitialiser le code personnel de ${u.nom} ? Il en choisira un nouveau à la prochaine ouverture (Caisse, RH ou Pointage).`)}
          disabled={enCours} className="w-full py-2.5 rounded-xl bg-white border-2 border-slate-200 text-slate-700 font-bold">Réinitialiser le code personnel</button>
      )}
      {u.uid !== moi && sorte(u) === "personnel" && u.roleCaisse !== "DG" && mdp === null && (
        <button onClick={() => faire("reinitialiserMotDePasse", { uid: u.uid }, `${u.nom} choisira un nouveau mot de passe à sa prochaine connexion.`,
          `Réinitialiser le mot de passe de ${u.nom} ? L'ancien ne fonctionnera plus : la personne en choisira un nouveau en touchant son nom.`)}
          disabled={enCours} className="w-full py-2.5 rounded-xl bg-white border-2 border-slate-200 text-slate-700 font-bold flex items-center justify-center gap-1.5"><KeyRound className="w-4 h-4" /> Réinitialiser le mot de passe (oubli)</button>
      )}
      {u.uid !== moi && (mdp === null ? (
        <button onClick={() => setMdp("")} disabled={enCours} className="w-full py-2.5 rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/40 text-ls-blue-700 font-bold flex items-center justify-center gap-1.5">
          <KeyRound className="w-4 h-4" /> Donner un mot de passe provisoire{sorte(u) === "personnel" ? "" : " (facultatif)"}
        </button>
      ) : (
        <div className="space-y-1.5">
          <input type="text" autoComplete="off" value={mdp} onChange={(e) => setMdp(e.target.value)} placeholder="Mot de passe personnel" className={champ} />
          <p className={`text-xs ${mdp && !mdpValide ? "text-red-600 font-bold" : "text-slate-500"}`}>8 caractères minimum, avec des lettres et des chiffres. À remettre en privé.</p>
          <div className="flex gap-2">
            <button onClick={() => setMdp(null)} className="flex-1 py-2.5 rounded-xl bg-white border-2 border-slate-200 font-bold">Annuler</button>
            <button disabled={!mdpValide || enCours} onClick={async () => { if (await faire("definirMotDePasseCompte", { uid: u.uid, motDePasse: mdp }, `Mot de passe personnel de ${u.nom} enregistré. Remettez-le-lui en privé.`)) setMdp(null); }}
              className="flex-[2] py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">Enregistrer le mot de passe</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Historique({ uid }) {
  const [lignes, setLignes] = useState(null);
  useEffect(() => onSnapshot(query(collection(db, "droits_journal"), where("uid", "==", uid)),
    (s) => setLignes(s.docs.map((d) => d.data()).sort((a, b) => b.at - a.at).slice(0, 15)), () => setLignes([])), [uid]);
  if (lignes === null) return <Loader2 className="w-4 h-4 animate-spin text-slate-400" />;
  if (!lignes.length) return <p className="text-xs text-slate-500">Aucun changement enregistré par cette fiche.</p>;
  return (
    <ul className="space-y-1.5 text-xs border-l-2 border-ls-blue-100 ml-1.5 pl-3">
      {lignes.map((l, i) => (
        <li key={i} className="relative pb-1"><span className="absolute -left-[17px] top-1 w-2 h-2 rounded-full bg-ls-blue-500" />
          <b>{dateHeure(l.at)}</b> · {l.par?.nom}
          <ul className="list-disc pl-4 text-slate-700">{(l.changements || []).map((c, j) => <li key={j}>{c}</li>)}</ul>
          {l.motif && <span className="text-slate-500">Motif : {l.motif}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function FicheDroits({ u, session, configs, sites, sorte, onClose, onInfo, onErreur: erreurPage }) {
  // Erreur montrée dans la fiche elle-même (la page est cachée derrière)
  const [erreur, setErreur] = useState("");
  const onErreur = (m) => { setErreur(m); erreurPage(m); };
  const direction = session?.roleCaisse === "DG" || !!session?.support;
  const lecture = !direction && !!refusRAF({ cible: u, moi: session?.uid });
  const avant = useMemo(() => ({
    compte: { actif: u.actif !== false, roleMaintenance: u.roleMaintenance || null, roleCaisse: u.roleCaisse || null },
    droits: droitsDe(u.uid, configs),
  }), [u, configs]);
  const [compte, setCompte] = useState(avant.compte);
  const [droits, setDroits] = useState(avant.droits);
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(false);
  const voulu = { compte, droits };
  const changements = differences(avant, voulu);
  const rolesCaisse = direction ? ROLES_CAISSE : Object.fromEntries(Object.entries(ROLES_CAISSE).filter(([k]) => k !== "DG"));
  const sansRole = !compte.roleMaintenance && !compte.roleCaisse;
  const deduits = droitsDeduits({ ...u, roleCaisse: compte.roleCaisse });

  const enregistrer = async () => {
    setEnCours(true);
    setErreur("");
    try {
      const r = await appeler("enregistrerDroits", { uid: u.uid, compte, droits, motif });
      onInfo(`Droits de ${u.nom} enregistrés : ${(r.changements || changements).join(" ; ")}. Ils s'appliquent à sa prochaine ouverture de l'application.`);
      onClose();
    } catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };

  return (
    <Fenetre titre={`Droits de ${u.nom}`} onClose={onClose}>
      <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 p-3 text-white shadow-sm">
        <span className="w-12 h-12 rounded-full bg-white/15 border border-white/20 text-base font-black flex items-center justify-center shrink-0">{initiales(u.nom)}</span>
        <div className="min-w-0">
          <div className="font-black leading-tight break-words">{u.nom}</div>
          <div className="text-xs text-white/80">{[u.poste, u.categorie, u.site].filter(Boolean).join(" · ") || "Poste non renseigné"}</div>
          <span className={`inline-block mt-1 text-[10px] font-black px-2 py-0.5 rounded-full ${compte.actif ? "bg-emerald-500" : "bg-slate-500"}`}>{compte.actif ? "Compte actif" : "Compte désactivé"}</span>
        </div>
      </div>
      {erreur && <p role="alert" className="text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl p-2">{erreur}</p>}
      {lecture && <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 text-amber-900 p-2"><Info className="w-3.5 h-3.5 inline" /> {refusRAF({ cible: u, moi: session?.uid })} Consultation seulement.</p>}

      <Section titre="Compte" Icone={UserCog}>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" checked={compte.actif} disabled={lecture || u.uid === session?.uid} onChange={(e) => setCompte({ ...compte, actif: e.target.checked })} className="w-4 h-4" />
          Compte actif <span className="font-normal text-[11px] text-slate-500">(décoché : la personne ne peut plus se connecter)</span>
        </label>
      </Section>
      <Section titre="Maintenance" Icone={Wrench}>
        <ChoixRole nom="m" valeur={compte.roleMaintenance} roles={ROLES_MAINTENANCE} lecture={lecture} onChange={(v) => setCompte({ ...compte, roleMaintenance: v })} />
      </Section>
      <Section titre="Caisse et dépenses" Icone={Wallet} note="Un rôle Caisse demande un mot de passe personnel.">
        <ChoixRole nom="c" valeur={compte.roleCaisse} roles={lecture ? ROLES_CAISSE : rolesCaisse} lecture={lecture} onChange={(v) => setCompte({ ...compte, roleCaisse: v })} />
      </Section>
      {MODULES_DROITS.map((mod) => (
        <Section key={mod} titre={mod}>
          {DROITS.filter((d) => d.module === mod).map((d) => (
            <CaseDroit key={d.id} d={d} valeur={droits[d.id]} sites={sites} lecture={lecture} onChange={(v) => setDroits({ ...droits, [d.id]: v })} />
          ))}
        </Section>
      ))}
      {deduits.length > 0 && (
        <Section titre="Autres accès (automatiques)" Icone={Sparkles}>
          <ul className="text-xs text-slate-700 list-disc pl-4">{deduits.map((x) => <li key={x}>{x}</li>)}</ul>
        </Section>
      )}
      <Section titre="Connexion" Icone={LogIn}>
        <Connexion u={u} moi={session?.uid} direction={direction} sorte={sorte} onInfo={onInfo} onErreur={onErreur} />
      </Section>
      <Section titre="Historique des droits" Icone={History}>
        <Historique uid={u.uid} />
      </Section>

      {!lecture && changements.length > 0 && (
        <div className="sticky bottom-0 bg-white pt-2 space-y-2 border-t-2 border-slate-200">
          <div className="rounded-xl bg-ls-orange-50 border border-ls-orange-200 p-2.5 text-xs text-slate-800">
            <b>À enregistrer :</b>
            <ul className="list-disc pl-4">{changements.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
          {erreur && <p className="text-xs font-bold text-red-700">{erreur}</p>}
          {sansRole && <p className="text-xs font-bold text-red-700">Choisir au moins un rôle Maintenance ou Caisse.</p>}
          <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Motif (facultatif) : ex. superviseur par intérim" className={champ} />
          <button onClick={enregistrer} disabled={enCours || sansRole}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-1.5">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer les droits
          </button>
        </div>
      )}
      {!lecture && !changements.length && <p className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Cochez ou décochez : les changements s'affichent ici avant d'être enregistrés.</p>}
    </Fenetre>
  );
}
