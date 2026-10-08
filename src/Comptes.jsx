// =====================================================================
// COMPTES — réservé à la Direction générale (rôle Caisse « DG ») et au support.
// Création des comptes (liste validée ou individuellement), rôles, activation /
// désactivation, mot de passe commun de la caisse. Tout passe par les Cloud Functions.
// Sans rôle Caisse : pas de mot de passe ; rôle Caisse : mot de passe commun ;
// DG : mot de passe personnel.
// =====================================================================
import React, { useEffect, useState } from "react";
import { Users, Loader2, Plus, KeyRound, Search, Check, Eye, EyeOff } from "lucide-react";
import {
  appeler, messageErreur, suivreUtilisateurs, suivreEtatMotDePasseCaisse, LIBELLES_ROLE_MAINTENANCE, LIBELLES_ROLE_CAISSE,
} from "./session";
import comptesInitiaux from "../functions/shared/comptes-initiaux.json";

const champ = "w-full px-2 py-2 rounded-lg border-2 border-slate-200 bg-white text-sm font-medium";

const BADGES_MDP = {
  aucun: ["SANS MOT DE PASSE", "bg-slate-100 text-slate-600"],
  commun: ["MOT DE PASSE CAISSE", "bg-ls-blue-100 text-ls-blue-800"],
  personnel: ["MOT DE PASSE PERSONNEL", "bg-purple-100 text-purple-800"],
};
/** Même règle que le serveur (functions/comptes.js, sorteMotDePasse) */
const estAdministratif = (u) => String(u?.categorie || "").toUpperCase() === "ADMINISTRATION";
const sorte = (u) => (u?.roleCaisse === "DG" || u?.motDePassePersonnel === true ? "personnel"
  : u?.roleCaisse || estAdministratif(u) ? "commun" : "aucun");

/** Mot de passe commun de la caisse (8 caractères minimum, lettres et chiffres) */
function MotDePasseCaisse({ onInfo, onErreur }) {
  const [etat, setEtat] = useState(undefined);
  const [ouvert, setOuvert] = useState(false);
  const [mdp, setMdp] = useState("");
  const [visible, setVisible] = useState(false);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => suivreEtatMotDePasseCaisse(setEtat), []);
  const valide = mdp.length >= 8 && /[A-Za-z]/.test(mdp) && /\d/.test(mdp);
  const date = etat?.definiLe?.toDate?.();

  const enregistrer = async () => {
    if (!valide || enCours) return;
    if (!confirm("Appliquer ce mot de passe à tous les comptes de la caisse ? L'ancien ne fonctionnera plus.")) return;
    setEnCours(true);
    try {
      const r = await appeler("definirMotDePasseCaisse", { motDePasse: mdp });
      onInfo(`Mot de passe de la caisse appliqué à ${r.comptes} compte(s). Communiquez-le en privé, jamais dans un groupe.`);
      setMdp("");
      setOuvert(false);
    } catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };

  return (
    <div className={`rounded-xl border-2 p-3 space-y-2 ${date ? "bg-white border-slate-200" : "bg-orange-50 border-orange-300"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm">
          <div className="font-black text-ls-blue-700 flex items-center gap-1.5"><KeyRound className="w-4 h-4" /> Mot de passe de la caisse</div>
          <div className="text-xs text-slate-600">
            {etat === undefined ? "…" : date ? `Défini le ${date.toLocaleDateString("fr-FR")}` : "Pas encore défini : les comptes de la caisse ne peuvent pas se connecter."}
          </div>
        </div>
        {!ouvert && <button onClick={() => setOuvert(true)} className="px-3 py-2 rounded-lg bg-ls-blue-700 text-white font-bold text-sm shrink-0">{date ? "Changer" : "Définir"}</button>}
      </div>
      {ouvert && (
        <div className="space-y-2">
          <div className="relative">
            <input type={visible ? "text" : "password"} autoComplete="new-password" value={mdp} onChange={(e) => setMdp(e.target.value)}
              placeholder="Nouveau mot de passe commun" className={`${champ} pr-10`} />
            <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Masquer" : "Afficher"}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500">{visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
          </div>
          <p className={`text-xs ${mdp && !valide ? "text-red-600 font-bold" : "text-slate-500"}`}>8 caractères minimum, avec au moins une lettre et un chiffre.</p>
          <div className="flex gap-2">
            <button onClick={() => { setOuvert(false); setMdp(""); }} className="flex-1 py-2 rounded-lg bg-white border-2 border-slate-200 font-bold text-sm">Annuler</button>
            <button onClick={enregistrer} disabled={!valide || enCours}
              className="flex-[2] py-2 rounded-lg bg-emerald-600 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5">
              {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Appliquer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SelectRole({ value, onChange, libelles, vide }) {
  return (
    <select value={value || ""} onChange={(e) => onChange(e.target.value || null)} className={champ}>
      <option value="">{vide}</option>
      {Object.entries(libelles).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}

function LigneCompte({ u, moi, onErreur, onInfo }) {
  const [m, setM] = useState(u.roleMaintenance);
  const [c, setC] = useState(u.roleCaisse);
  const [actif, setActif] = useState(u.actif !== false);
  const [enCours, setEnCours] = useState(false);
  const [mdp, setMdp] = useState(null);
  useEffect(() => { setM(u.roleMaintenance); setC(u.roleCaisse); setActif(u.actif !== false); }, [u]);
  const mdpValide = mdp && mdp.length >= 8 && /[A-Za-z]/.test(mdp) && /\d/.test(mdp);
  const definirMdp = async () => {
    if (!mdpValide) return;
    setEnCours(true);
    try {
      await appeler("definirMotDePasseCompte", { uid: u.uid, motDePasse: mdp });
      onInfo(`Mot de passe personnel de ${u.nom} enregistré. Remettez-le-lui en privé ; il pourra le changer depuis son menu.`);
      setMdp(null);
    } catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };
  const modifie = m !== u.roleMaintenance || c !== u.roleCaisse || actif !== (u.actif !== false);

  const enregistrer = async () => {
    setEnCours(true);
    try { await appeler("modifierCompte", { uid: u.uid, roleMaintenance: m, roleCaisse: c, actif }); }
    catch (e) { onErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };

  return (
    <div className={`bg-white rounded-xl p-3 border-2 ${actif ? "border-slate-200" : "border-slate-200 opacity-60"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-slate-900">
            {u.nom}{u.uid === moi ? <span className="text-xs text-emerald-700"> (vous)</span> : null}
            <span className={`ml-1.5 text-[10px] font-black px-1.5 py-0.5 rounded ${BADGES_MDP[sorte(u)][1]}`}>{BADGES_MDP[sorte(u)][0]}</span>
          </div>
          <div className="text-xs text-slate-500">{[u.poste, u.categorie, u.site].filter(Boolean).join(" · ")}</div>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 shrink-0">
          <input type="checkbox" checked={actif} onChange={(e) => setActif(e.target.checked)} className="w-4 h-4" disabled={u.uid === moi} />
          Actif
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-2">
        <SelectRole value={m} onChange={setM} libelles={LIBELLES_ROLE_MAINTENANCE} vide="Maintenance : aucun" />
        <SelectRole value={c} onChange={setC} libelles={LIBELLES_ROLE_CAISSE} vide="Caisse : aucun" />
      </div>
      {modifie && sorte({ ...u, roleCaisse: c }) !== sorte(u) && (
        <p className="text-xs text-ls-blue-800 mt-2">
          {sorte({ ...u, roleCaisse: c }) === "aucun" ? "Sans rôle Caisse : cette personne se connectera sans mot de passe."
            : "Avec un rôle Caisse : cette personne devra saisir le mot de passe de la caisse."}
        </p>
      )}
      {u.uid !== moi && (mdp === null ? (
        <button onClick={() => setMdp("")} disabled={enCours}
          className={`w-full mt-2 py-2 rounded-lg font-bold text-sm flex items-center justify-center gap-1.5 ${
            estAdministratif(u) && sorte(u) !== "personnel" ? "bg-orange-100 text-orange-900" : "bg-slate-100 text-slate-700"}`}>
          <KeyRound className="w-4 h-4" /> {sorte(u) === "personnel" ? "Nouveau mot de passe personnel" : "Définir un mot de passe personnel"}
        </button>
      ) : (
        <div className="mt-2 space-y-1.5">
          <input type="text" autoComplete="off" value={mdp} onChange={(e) => setMdp(e.target.value)} placeholder="Mot de passe personnel" className={champ} />
          <p className={`text-xs ${mdp && !mdpValide ? "text-red-600 font-bold" : "text-slate-500"}`}>8 caractères minimum, avec des lettres et des chiffres. À remettre en privé.</p>
          <div className="flex gap-2">
            <button onClick={() => setMdp(null)} className="flex-1 py-2 rounded-lg bg-white border-2 border-slate-200 font-bold text-sm">Annuler</button>
            <button onClick={definirMdp} disabled={!mdpValide || enCours}
              className="flex-[2] py-2 rounded-lg bg-emerald-600 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5">
              {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer
            </button>
          </div>
        </div>
      ))}
      {modifie && (
        <button onClick={enregistrer} disabled={enCours}
          className="w-full mt-2 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-1.5">
          {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer
        </button>
      )}
    </div>
  );
}

function NouveauCompte({ onInfo, onErreur, onClose }) {
  const [f, setF] = useState({ nom: "", poste: "", categorie: "", roleMaintenance: "saisie", roleCaisse: null });
  const [enCours, setEnCours] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const creer = async () => {
    setEnCours(true);
    try {
      const r = await appeler("creerCompte", f);
      onInfo(`Compte de ${r.nom} créé.${f.roleCaisse ? " Connexion avec le mot de passe de la caisse." : " Connexion sans mot de passe."}`);
      onClose();
    }
    catch (e) { onErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };
  return (
    <div className="bg-white rounded-xl p-3 border-2 border-ls-orange-200 space-y-2">
      <input value={f.nom} onChange={(e) => set("nom", e.target.value)} placeholder="NOM ET PRÉNOMS *" className={champ} />
      <div className="grid grid-cols-2 gap-2">
        <input value={f.poste} onChange={(e) => set("poste", e.target.value)} placeholder="Poste" className={champ} />
        <input value={f.categorie} onChange={(e) => set("categorie", e.target.value.toUpperCase())} placeholder="Catégorie (ex. MAINTENANCE)" className={champ} />
        <SelectRole value={f.roleMaintenance} onChange={(v) => set("roleMaintenance", v)} libelles={LIBELLES_ROLE_MAINTENANCE} vide="Maintenance : aucun" />
        <SelectRole value={f.roleCaisse} onChange={(v) => set("roleCaisse", v)} libelles={LIBELLES_ROLE_CAISSE} vide="Caisse : aucun" />
      </div>
      <div className="flex gap-2">
        <button onClick={onClose} className="flex-1 py-2 rounded-lg bg-white border-2 border-slate-200 font-bold text-sm">Annuler</button>
        <button onClick={creer} disabled={enCours || f.nom.trim().length < 3 || (!f.roleMaintenance && !f.roleCaisse)}
          className="flex-[2] py-2 rounded-lg bg-ls-orange-500 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5">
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

  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);

  if (session?.roleCaisse !== "DG" && !session?.support) {
    return <div className="p-4 text-slate-600">La gestion des comptes est réservée à la Direction générale.</div>;
  }

  const existants = new Set((utilisateurs || []).map((u) => u.nom));
  const restants = comptesInitiaux.comptes.filter((c) => !existants.has(c.nom.toUpperCase()));
  const adminSansMdp = (utilisateurs || []).filter((u) => u.actif !== false && estAdministratif(u) && sorte(u) !== "personnel");
  const visibles = (utilisateurs || []).filter((u) => !recherche || u.nom.toLowerCase().includes(recherche.toLowerCase()));

  const creerListe = async () => {
    if (!confirm(`Créer ${restants.length} compte(s) de la liste validée ?`)) return;
    setEnCours(true);
    setErreur("");
    try { const r = await appeler("creerComptesInitiaux"); setInfo(`${r.crees} compte(s) créé(s).`); }
    catch (e) { setErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };

  return (
    <div className="p-4 space-y-4">
      <h2 className="font-black text-2xl text-ls-blue-700 uppercase tracking-tight flex items-center gap-2">
        <Users className="w-6 h-6" /> Comptes
      </h2>

      {erreur && <p className="text-sm font-bold text-red-700 bg-red-50 rounded-lg p-3">{erreur}</p>}
      {info && <p className="text-sm font-bold text-emerald-800 bg-emerald-50 rounded-lg p-3">{info}</p>}

      <MotDePasseCaisse onInfo={setInfo} onErreur={setErreur} />

      {adminSansMdp.length > 0 && (
        <p className="text-sm rounded-xl bg-orange-50 border-2 border-orange-200 text-orange-900 p-3">
          <b>{adminSansMdp.length} membre(s) de l’administratif</b> utilisent encore le mot de passe commun de la caisse :
          {" "}{adminSansMdp.map((u) => u.nom).join(", ")}. Définissez leur mot de passe personnel (bouton orange sur leur ligne).
        </p>
      )}

      {restants.length > 0 && (
        <div className="rounded-xl bg-ls-blue-50 border-2 border-ls-blue-200 p-3 space-y-2">
          <p className="text-sm text-ls-blue-900">
            <b>{restants.length}</b> compte(s) de la liste validée (personnel de septembre 2026) ne sont pas encore créés.
          </p>
          <button onClick={creerListe} disabled={enCours}
            className="w-full py-3 rounded-xl bg-ls-blue-700 text-white font-black flex items-center justify-center gap-2">
            {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Users className="w-5 h-5" />} Créer ces comptes
          </button>
        </div>
      )}

      {ajout ? (
        <NouveauCompte onInfo={setInfo} onErreur={setErreur} onClose={() => setAjout(false)} />
      ) : (
        <button onClick={() => setAjout(true)}
          className="w-full py-3 rounded-xl bg-ls-orange-500 hover:bg-ls-orange-600 text-white font-bold flex items-center justify-center gap-2">
          <Plus className="w-5 h-5" /> Ajouter une personne
        </button>
      )}

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher…"
          className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 bg-white" />
      </div>

      {utilisateurs === null ? (
        <Loader2 className="w-6 h-6 animate-spin text-ls-orange-500 mx-auto" />
      ) : (
        <div className="space-y-2">
          <div className="text-xs text-slate-500 font-mono uppercase">{utilisateurs.length} compte(s)</div>
          {visibles.map((u) => (
            <LigneCompte key={u.uid} u={u} moi={session.uid} onErreur={setErreur} onInfo={setInfo} />
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500 italic text-center">
        Une modification de rôle s'applique à la prochaine ouverture de l'application par la personne concernée.
      </p>

    </div>
  );
}
