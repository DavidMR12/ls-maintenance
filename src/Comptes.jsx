// =====================================================================
// COMPTES — Direction générale (rôle Caisse « DG »), support, et RAF (05/11/2026) hors comptes de Direction.
// Création des comptes (liste validée ou individuellement), rôles, activation /
// désactivation, mots de passe personnels. Tout passe par les Cloud Functions.
// Maintenanciers (sans rôle Caisse) : pas de mot de passe ; rôle Caisse ou administratif : mot de passe
// personnel défini ici par l'administrateur (plus de mot de passe commun depuis octobre 2026) ;
// DG : mot de passe personnel.
// =====================================================================
import Select from "./Select";
import React, { useEffect, useMemo, useState } from "react";
import { Users, Loader2, Plus, KeyRound, ShieldCheck, ChevronRight, Info, SlidersHorizontal, Inbox, CheckCircle2, AlertTriangle } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau } from "./habillage";
import {
  appeler, messageErreur, suivreUtilisateurs, suivreEtatMotDePasseCaisse, LIBELLES_ROLE_MAINTENANCE, LIBELLES_ROLE_CAISSE,
} from "./session";
import comptesInitiaux from "../functions/shared/comptes-initiaux.json";
import FicheDroits from "./FicheDroits";
import { DROITS, ROLES_MAINTENANCE, ROLES_CAISSE, droitsDe, resumeDroits } from "../functions/shared/droits.js";
import { suivreConfigOps } from "./operations/operations-service";
import { suivreConfigPointage } from "./pointage/pointage-service";
import { suivreConfigRH } from "./rh/rh-service";
import { suivreSitesAjoutes } from "./session";
import { tousLesSites } from "../functions/shared/sites.js";
import { confirmer } from "./Dialogues";

const champ = "w-full px-2 py-2 rounded-xl border-2 border-slate-200 bg-white text-sm font-medium";
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();


const BADGES_MDP = {
  aucun: ["Sans mot de passe", "bg-slate-100 text-slate-600"],
  a_definir: ["À activer par la personne", "bg-orange-100 text-orange-800"],
  personnel: ["Mot de passe personnel", "bg-purple-100 text-purple-800"],
};
/** Même règle que le serveur (functions/mot-de-passe.js, sorteMotDePasse) : rôle Caisse, administratif,
 *  ou accès à un module sensible (RH, responsables du Pointage : `motDePasseRequis`) */
const estAdministratif = (u) => String(u?.categorie || "").toUpperCase() === "ADMINISTRATION";
const modulesSensibles = (u) => (Array.isArray(u?.motDePasseRequis) ? u.motDePasseRequis : []);
const sorte = (u) => (u?.roleCaisse === "DG" || u?.motDePassePersonnel === true ? "personnel"
  : u?.roleCaisse || estAdministratif(u) || modulesSensibles(u).length ? "a_definir" : "aucun");

/**
 * Fin de l'ancien mot de passe commun de la caisse : affiché tant qu'il est actif. Les comptes sans
 * mot de passe personnel seront bloqués jusqu'à ce que l'administrateur leur en donne un.
 */
function FinMotDePasseCommun({ restants, onInfo, onErreur }) {
  const [etat, setEtat] = useState(undefined);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => suivreEtatMotDePasseCaisse(setEtat), []);
  if (!etat?.definiLe || etat?.supprimeLe) return null;
  const supprimer = async () => {
    const msg = restants
      ? `${restants} compte(s) n'ont pas encore de mot de passe personnel : ils ne pourront plus se connecter tant que vous ne leur en aurez pas donné un. Supprimer le mot de passe commun quand même ?`
      : "Supprimer définitivement le mot de passe commun de la caisse ?";
    if (!(await confirmer(msg, { titre: "Supprimer le mot de passe commun", ok: "Supprimer" }))) return;
    setEnCours(true);
    try {
      await appeler("supprimerMotDePasseCommun");
      onInfo("Mot de passe commun supprimé : il ne fonctionne plus pour personne.");
    } catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };
  return (
    <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 p-3 space-y-2 text-sm text-orange-900 shadow-sm">
      <div className="font-black flex items-center gap-1.5"><KeyRound className="w-4 h-4" /> L’ancien mot de passe commun de la caisse fonctionne encore</div>
      <p>
        Donnez d’abord à chacun son mot de passe personnel (liste ci-dessous), puis supprimez le mot de passe commun.
        {restants ? <> Encore <b>{restants}</b> compte(s) à faire.</> : <> Tous les comptes ont leur mot de passe personnel.</>}
      </p>
      <button onClick={supprimer} disabled={enCours}
        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm">
        {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Supprimer le mot de passe commun
      </button>
    </div>
  );
}

/** Rôles Caisse proposables : la RAF ne donne pas le rôle de Direction */
const rolesCaisseDe = (direction) => (direction ? LIBELLES_ROLE_CAISSE : Object.fromEntries(Object.entries(LIBELLES_ROLE_CAISSE).filter(([k]) => k !== "DG")));

function SelectRole({ value, onChange, libelles, vide }) {
  return (
    <Select value={value || ""} onChange={(e) => onChange(e.target.value || null)} className={champ}>
      <option value="">{vide}</option>
      {Object.entries(libelles).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </Select>
  );
}

/** Ligne de la liste : qui, état, résumé des droits ; la fiche s'ouvre au toucher (09/11/2026) */
function LigneCompte({ u, moi, droits, onOuvrir }) {
  const resume = resumeDroits(u, droits);
  return (
    <button onClick={onOuvrir} className={`w-full text-left bg-white rounded-2xl p-3 border border-slate-200 border-l-[5px] shadow-sm hover:border-ls-blue-300 ${u.actif === false ? "opacity-60 border-l-slate-300" : sorte(u) === "a_definir" ? "border-l-ls-orange-500" : "border-l-ls-blue-500"}`}>
      <div className="flex items-start justify-between gap-2">
        <span className="w-10 h-10 rounded-full bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white text-xs font-black flex items-center justify-center shrink-0">{initiales(u.nom)}</span>
        <div className="min-w-0 flex-1">
          <div className="font-bold text-slate-900 break-words">
            {u.nom}{u.uid === moi ? <span className="text-xs text-emerald-700"> (vous)</span> : null}
            {u.actif === false && <span className="ml-1.5 text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">DÉSACTIVÉ</span>}
            <span className={`ml-1.5 text-[10px] font-black px-2 py-0.5 rounded-full ${BADGES_MDP[sorte(u)][1]}`}>{BADGES_MDP[sorte(u)][0]}</span>
          </div>
          <div className="text-xs text-slate-500">{[u.poste, u.categorie, u.site].filter(Boolean).join(" · ")}</div>
        </div>
        <span className="shrink-0 text-xs font-bold text-ls-blue-700 flex items-center gap-0.5 rounded-full bg-ls-blue-50 pl-2 pr-1 py-1"><ShieldCheck className="w-4 h-4" /> Droits<ChevronRight className="w-3.5 h-3.5" /></span>
      </div>
      <div className="flex flex-wrap gap-1 mt-2 pl-12 min-w-0">
        {resume.length ? resume.map((r) => <span key={r} className="max-w-full min-w-0 break-words whitespace-normal text-[11px] leading-snug px-2 py-0.5 rounded-xl bg-ls-blue-50 text-ls-blue-800 font-medium">{r}</span>)
          : <span className="text-[11px] text-slate-400">Aucun droit</span>}
      </div>
    </button>
  );
}

function NouveauCompte({ onInfo, onErreur, onClose, direction = true }) {
  const [f, setF] = useState({ nom: "", poste: "", categorie: "", roleMaintenance: "saisie", roleCaisse: null });
  const [enCours, setEnCours] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const creer = async () => {
    setEnCours(true);
    try {
      const r = await appeler("creerCompte", f);
      onInfo(`Compte de ${r.nom} créé.${f.roleCaisse || estAdministratif(f) ? " Définissez maintenant son mot de passe personnel (bouton orange sur sa ligne)." : " Connexion sans mot de passe."}`);
      onClose();
    }
    catch (e) { onErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };
  return (
    <div className="bg-white rounded-2xl p-3 border border-slate-200 border-t-4 border-t-ls-orange-500 shadow-sm space-y-2">
      <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Nouvelle personne</div>
      <input value={f.nom} onChange={(e) => set("nom", e.target.value)} placeholder="NOM ET PRÉNOMS *" className={champ} />
      <div className="grid grid-cols-2 gap-2">
        <input value={f.poste} onChange={(e) => set("poste", e.target.value)} placeholder="Poste" className={champ} />
        <input value={f.categorie} onChange={(e) => set("categorie", e.target.value.toUpperCase())} placeholder="Catégorie (ex. MAINTENANCE)" className={champ} />
        <SelectRole value={f.roleMaintenance} onChange={(v) => set("roleMaintenance", v)} libelles={LIBELLES_ROLE_MAINTENANCE} vide="Maintenance : aucun" />
        <SelectRole value={f.roleCaisse} onChange={(v) => set("roleCaisse", v)} libelles={rolesCaisseDe(direction)} vide="Caisse : aucun" />
      </div>
      <div className="flex gap-2">
        <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white border-2 border-slate-200 font-bold text-sm">Annuler</button>
        <button onClick={creer} disabled={enCours || f.nom.trim().length < 3 || (!f.roleMaintenance && !f.roleCaisse)}
          className="flex-[2] py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-1.5">
          {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Créer le compte
        </button>
      </div>
    </div>
  );
}

export default function Comptes({ session }) {
  const [utilisateurs, setUtilisateurs] = useState(null);
  const [info, setInfo] = useState("");
  const [erreur, setErreur] = useState("");
  const [ajout, setAjout] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("");
  const [ouvert, setOuvert] = useState(null);
  const [ops, setOps] = useState(null);
  const [pointage, setPointage] = useState(null);
  const [rh, setRh] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);

  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivreConfigOps(setOps), []);
  useEffect(() => suivreConfigPointage(setPointage), []);
  useEffect(() => suivreConfigRH(setRh), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const configs = useMemo(() => ({ ops: ops || {}, pointage: pointage || {}, rh: rh || {} }), [ops, pointage, rh]);
  const droitsParUid = useMemo(() => new Map((utilisateurs || []).map((u) => [u.uid, droitsDe(u.uid, configs)])), [utilisateurs, configs]);

  const direction = session?.roleCaisse === "DG" || !!session?.support;
  if (!direction && session?.roleCaisse !== "RAF") {
    return <div className="p-4 text-slate-600">La gestion des comptes est réservée à la Direction générale et à la RAF.</div>;
  }

  const existants = new Set((utilisateurs || []).map((u) => u.nom));
  const restants = comptesInitiaux.comptes.filter((c) => !existants.has(c.nom.toUpperCase()));
  const sansMdp = (utilisateurs || []).filter((u) => u.actif !== false && sorte(u) === "a_definir");
  // Filtre par droit (09/11/2026) : « m:responsable », « c:RAF », un droit de module, désactivés, sans mot de passe
  const correspond = (u) => {
    if (!filtre) return true;
    const [t, v] = filtre.split(":");
    if (t === "m") return u.roleMaintenance === v;
    if (t === "c") return u.roleCaisse === v;
    if (t === "d") return !!droitsParUid.get(u.uid)?.[v];
    if (t === "inactif") return u.actif === false;
    if (t === "mdp") return u.actif !== false && sorte(u) === "a_definir";
    return true;
  };
  const visibles = (utilisateurs || []).filter((u) => (!recherche || u.nom === recherche) && correspond(u)).sort((a, b) => a.nom.localeCompare(b.nom));
  const fiche = ouvert && (utilisateurs || []).find((u) => u.uid === ouvert);

  const creerListe = async () => {
    if (!(await confirmer(`Créer ${restants.length} compte(s) de la liste validée ?`, { titre: "Créer les comptes", ok: "Créer les comptes" }))) return;
    setEnCours(true);
    setErreur("");
    try { const r = await appeler("creerComptesInitiaux"); setInfo(`${r.crees} compte(s) créé(s).`); }
    catch (e) { setErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };

  return (
    <div className="p-4 space-y-4">
      <EnTetePage Icone={Users} titre="Comptes" sousTitre="Personnes, rôles, droits et mots de passe" />
      {utilisateurs && (
        <Bandeau>
          <div className="grid grid-cols-3 gap-2">
            <ChiffreBandeau libelle="Comptes actifs" valeur={utilisateurs.filter((u) => u.actif !== false).length} onClick={() => setFiltre("")} />
            <ChiffreBandeau libelle="Sans mot de passe" valeur={sansMdp.length} accent={sansMdp.length > 0} onClick={() => setFiltre("mdp")} />
            <ChiffreBandeau libelle="Désactivés" valeur={utilisateurs.filter((u) => u.actif === false).length} onClick={() => setFiltre("inactif")} />
          </div>
        </Bandeau>
      )}

      {erreur && <p className="text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-2xl p-3 flex items-start gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{erreur}</p>}
      {info && <p className="text-sm font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-start gap-2"><CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />{info}</p>}

      {direction && <FinMotDePasseCommun restants={sansMdp.length} onInfo={setInfo} onErreur={setErreur} />}
      <p className="text-xs rounded-2xl bg-ls-blue-50/60 border border-ls-blue-100 text-slate-600 p-3 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 text-ls-blue-600" /><span>Touchez une personne pour ouvrir sa <b>fiche des droits</b> : tous ses accès (Maintenance, Caisse, Opérations, HSE, Pointage, RH), expliqués, à cocher ou décocher puis enregistrer en une fois. Chaque changement est gardé dans son historique.
        {!direction && " Les comptes de la Direction, le rôle Direction, l’habilitation à payer et les codes personnels restent gérés par la Direction générale."}</span>
      </p>

      {sansMdp.length > 0 && (
        <p className="text-sm rounded-2xl bg-orange-50 border-2 border-orange-200 text-orange-900 p-3 shadow-sm">
          <b>{sansMdp.length} personne(s) n’ont pas encore choisi leur mot de passe</b> :
          {" "}{sansMdp.map((u) => u.nom).join(", ")}. À leur première connexion, en touchant leur nom, l’application leur demande d’en choisir un.
          Demandez-leur de le faire rapidement : tant que ce n’est pas fait, le premier qui touche leur nom pourrait le choisir à leur place.
        </p>
      )}

      {direction && restants.length > 0 && (
        <div className="rounded-2xl bg-ls-blue-50 border-2 border-ls-blue-200 p-3 space-y-2 shadow-sm">
          <p className="text-sm text-ls-blue-900">
            <b>{restants.length}</b> compte(s) de la liste validée (personnel de septembre 2026) ne sont pas encore créés.
          </p>
          <button onClick={creerListe} disabled={enCours}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2 shadow-sm">
            {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Users className="w-5 h-5" />} Créer ces comptes
          </button>
        </div>
      )}

      {ajout ? (
        <NouveauCompte onInfo={setInfo} onErreur={setErreur} onClose={() => setAjout(false)} direction={direction} />
      ) : (
        <button onClick={() => setAjout(true)}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
          <Plus className="w-5 h-5" /> Ajouter une personne
        </button>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><SlidersHorizontal className="w-4 h-4 text-ls-orange-500" /> Recherche et filtre</div>
      <Select value={recherche} onChange={(e) => setRecherche(e.target.value)} recherche aria-label="Compte"
        className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white">
        <option value="">Tous les comptes</option>
        {[...(utilisateurs || [])].sort((a, b) => a.nom.localeCompare(b.nom)).map((u) => <option key={u.uid} value={u.nom}>{u.nom}</option>)}
      </Select>
      <Select value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtrer par droit" className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white">
        <option value="">Tous les droits</option>
        <option value="mdp">Mot de passe pas encore choisi</option>
        <option value="inactif">Comptes désactivés</option>
        {Object.entries(ROLES_MAINTENANCE).map(([k, r]) => <option key={`m${k}`} value={`m:${k}`}>Maintenance : {r.nom}</option>)}
        {Object.entries(ROLES_CAISSE).map(([k, r]) => <option key={`c${k}`} value={`c:${k}`}>Caisse : {r.nom}</option>)}
        {DROITS.map((d) => <option key={d.id} value={`d:${d.id}`}>{d.module} : {d.nom}</option>)}
      </Select>
      </div>

      {utilisateurs === null ? (
        <Loader2 className="w-6 h-6 animate-spin text-ls-orange-500 mx-auto" />
      ) : (
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-ls-blue-50 px-3 py-1 text-xs font-bold text-ls-blue-800"><Users className="w-3.5 h-3.5" />{visibles.length} / {utilisateurs.length} compte(s)</div>
          {visibles.map((u) => (
            <LigneCompte key={u.uid} u={u} moi={session.uid} droits={droitsParUid.get(u.uid) || {}} onOuvrir={() => { setInfo(""); setErreur(""); setOuvert(u.uid); }} />
          ))}
          {!visibles.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucun compte ne correspond.</p>}
        </div>
      )}

      {fiche && ops && pointage && rh && (
        <FicheDroits key={fiche.uid} u={fiche} session={session} configs={configs} sites={tousLesSites(sitesAjoutes)} sorte={sorte}
          onClose={() => setOuvert(null)} onInfo={(m) => { setInfo(m); setErreur(""); }} onErreur={setErreur} />
      )}

      <p className="text-xs text-slate-500 italic text-center">
        Une modification de rôle s'applique à la prochaine ouverture de l'application par la personne concernée.
      </p>

    </div>
  );
}
