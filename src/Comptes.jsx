// =====================================================================
// COMPTES — réservé à la Direction générale (rôle Caisse « DG ») et au support.
// Création des comptes « à activer » (liste validée ou individuellement), rôles,
// activation / désactivation, réinitialisation du mot de passe.
// Tout passe par les Cloud Functions.
// =====================================================================
import React, { useEffect, useState } from "react";
import { Users, Loader2, Plus, KeyRound, Search, Check, AlertTriangle } from "lucide-react";
import {
  appeler, messageErreur, suivreUtilisateurs, LIBELLES_ROLE_MAINTENANCE, LIBELLES_ROLE_CAISSE,
} from "./session";
import comptesInitiaux from "../functions/shared/comptes-initiaux.json";

const champ = "w-full px-2 py-2 rounded-lg border-2 border-slate-200 bg-white text-sm font-medium";

/** « LE 06/10 » à partir du Timestamp d'activation */
function dateActivation(u) {
  const d = u.activeLe?.toDate?.();
  return d ? ` LE ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}` : "";
}

function SelectRole({ value, onChange, libelles, vide }) {
  return (
    <select value={value || ""} onChange={(e) => onChange(e.target.value || null)} className={champ}>
      <option value="">{vide}</option>
      {Object.entries(libelles).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}

function LigneCompte({ u, moi, onInfo, onErreur }) {
  const [m, setM] = useState(u.roleMaintenance);
  const [c, setC] = useState(u.roleCaisse);
  const [actif, setActif] = useState(u.actif !== false);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => { setM(u.roleMaintenance); setC(u.roleCaisse); setActif(u.actif !== false); }, [u]);
  const modifie = m !== u.roleMaintenance || c !== u.roleCaisse || actif !== (u.actif !== false);

  const enregistrer = async () => {
    setEnCours(true);
    try { await appeler("modifierCompte", { uid: u.uid, roleMaintenance: m, roleCaisse: c, actif }); }
    catch (e) { onErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };
  const reinitialiser = async () => {
    if (!confirm(`Réinitialiser le mot de passe de ${u.nom} ? L'ancien ne fonctionnera plus : la personne choisira un nouveau mot de passe en sélectionnant son nom.`)) return;
    setEnCours(true);
    try { await appeler("reinitialiserMotDePasse", { uid: u.uid }); onInfo(`${u.nom} choisira un nouveau mot de passe à sa prochaine connexion.`); }
    catch (e) { onErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };

  return (
    <div className={`bg-white rounded-xl p-3 border-2 ${actif ? "border-slate-200" : "border-slate-200 opacity-60"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-slate-900">
            {u.nom}{u.uid === moi ? <span className="text-xs text-emerald-700"> (vous)</span> : null}
            {u.aActiver
              ? <span className="ml-1.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">À ACTIVER</span>
              : <span className="ml-1.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">ACTIVÉ{dateActivation(u)}</span>}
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
      <div className="flex gap-2 mt-2">
        {modifie && (
          <button onClick={enregistrer} disabled={enCours}
            className="flex-1 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-1.5">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer
          </button>
        )}
        {u.uid !== moi && !u.aActiver && (
          <button onClick={reinitialiser} disabled={enCours}
            className="flex-1 py-2 rounded-lg bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5">
            <KeyRound className="w-4 h-4" /> Réinitialiser le mot de passe
          </button>
        )}
      </div>
    </div>
  );
}

function NouveauCompte({ onInfo, onErreur, onClose }) {
  const [f, setF] = useState({ nom: "", poste: "", categorie: "", roleMaintenance: "saisie", roleCaisse: null });
  const [enCours, setEnCours] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const creer = async () => {
    setEnCours(true);
    try { const r = await appeler("creerCompte", f); onInfo(`Compte de ${r.nom} créé : la personne choisira son mot de passe en sélectionnant son nom.`); onClose(); }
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
  const aActiver = (utilisateurs || []).filter((u) => u.aActiver && u.actif !== false).length;
  const visibles = (utilisateurs || []).filter((u) => !recherche || u.nom.toLowerCase().includes(recherche.toLowerCase()));

  const creerListe = async () => {
    if (!confirm(`Créer ${restants.length} compte(s) de la liste validée ? Chacun choisira son mot de passe en sélectionnant son nom.`)) return;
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

      {aActiver > 0 && (
        <div className="flex items-start gap-2 rounded-xl bg-orange-50 border-2 border-orange-200 p-3 text-sm text-orange-900">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <p>
            <b>{aActiver} compte(s) à activer.</b> Tant qu’un compte n’est pas activé, la première personne qui choisit ce nom
            définit son mot de passe. Demandez à chacun de se connecter rapidement. Si quelqu’un a pris le compte d’un autre,
            réinitialisez le mot de passe (ou désactivez le compte).
          </p>
        </div>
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
            <LigneCompte key={u.uid} u={u} moi={session.uid} onInfo={setInfo} onErreur={setErreur} />
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500 italic text-center">
        Une modification de rôle s'applique à la prochaine ouverture de l'application par la personne concernée.
      </p>

    </div>
  );
}
