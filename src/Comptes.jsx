// =====================================================================
// COMPTES — réservé à la Direction générale (rôle Caisse « DG »).
// Création des comptes (liste validée ou individuellement), rôles,
// activation / désactivation, nouveau code. Tout passe par les Cloud Functions.
// =====================================================================
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Users, Loader2, Plus, KeyRound, Download, X, Search, Check } from "lucide-react";
import {
  appeler, messageErreur, suivreUtilisateurs, LIBELLES_ROLE_MAINTENANCE, LIBELLES_ROLE_CAISSE,
} from "./session";
import comptesInitiaux from "../functions/shared/comptes-initiaux.json";

const champ = "w-full px-2 py-2 rounded-lg border-2 border-slate-200 bg-white text-sm font-medium";

/** Fiche des codes à distribuer (imprimable) */
function FicheCodes({ codes, onClose }) {
  useEffect(() => {
    document.body.classList.add("ot-printing");
    return () => document.body.classList.remove("ot-printing");
  }, []);
  return createPortal(
    <div className="ot-portal fixed inset-0 bg-slate-900/80 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="ot-sheet bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
        <div className="no-print sticky top-0 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-ls-blue-700" />
          <span className="font-black text-ls-blue-700 flex-1">Codes à remettre</span>
          <button onClick={() => window.print()} className="px-3 py-2 rounded-lg bg-ls-blue-700 text-white font-bold text-sm flex items-center gap-1.5">
            <Download className="w-4 h-4" /> Imprimer
          </button>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-3">
          <p className="text-sm font-bold text-red-700 bg-red-50 rounded-lg p-3">
            Ces codes ne s'afficheront plus. Remettez à chaque personne <u>son propre code</u>, en main propre ou par message privé.
            Chacun peut ensuite le changer (menu de son nom → « Changer mon code »).
          </p>
          <table className="w-full text-sm">
            <tbody>
              {codes.map((c) => (
                <tr key={c.uid} className="border-b border-slate-100">
                  <td className="py-2 font-medium">{c.nom}</td>
                  <td className="py-2 text-right font-mono font-black text-lg tracking-widest">{c.code}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body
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

/** Compte testeur : responsable Maintenance, change lui-même son rôle Caisse (sauf DG) */
function CaseTesteur({ value, onChange }) {
  return (
    <label className="flex items-start gap-2 mt-2 text-xs text-slate-700">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 mt-0.5" />
      <span>
        <b>Testeur</b> (support technique) : responsable en Maintenance, peut changer lui-même son rôle Caisse
        pour tester chaque étape, jamais DG. Ses essais sont visibles de tous.
      </span>
    </label>
  );
}

function LigneCompte({ u, moi, onCodes, onErreur }) {
  const [m, setM] = useState(u.roleMaintenance);
  const [c, setC] = useState(u.roleCaisse);
  const [actif, setActif] = useState(u.actif !== false);
  const [testeur, setTesteur] = useState(!!u.testeur);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => { setM(u.roleMaintenance); setC(u.roleCaisse); setActif(u.actif !== false); setTesteur(!!u.testeur); }, [u]);
  const modifie = m !== u.roleMaintenance || c !== u.roleCaisse || actif !== (u.actif !== false) || testeur !== !!u.testeur;

  const enregistrer = async () => {
    setEnCours(true);
    try { await appeler("modifierCompte", { uid: u.uid, roleMaintenance: m, roleCaisse: c, actif, testeur }); }
    catch (e) { onErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };
  const nouveauCode = async () => {
    if (!confirm(`Donner un nouveau code à ${u.nom} ? L'ancien ne fonctionnera plus.`)) return;
    setEnCours(true);
    try { const r = await appeler("reinitialiserCode", { uid: u.uid }); onCodes([{ uid: u.uid, nom: u.nom, code: r.code }]); }
    catch (e) { onErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };

  return (
    <div className={`bg-white rounded-xl p-3 border-2 ${actif ? "border-slate-200" : "border-slate-200 opacity-60"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-slate-900">
            {u.nom}{u.uid === moi ? <span className="text-xs text-emerald-700"> (vous)</span> : null}
            {u.testeur && <span className="ml-1.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">TESTEUR</span>}
          </div>
          <div className="text-xs text-slate-500">{[u.poste, u.categorie, u.site].filter(Boolean).join(" · ")}</div>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 shrink-0">
          <input type="checkbox" checked={actif} onChange={(e) => setActif(e.target.checked)} className="w-4 h-4" disabled={u.uid === moi} />
          Actif
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-2">
        <SelectRole value={testeur ? "responsable" : m} onChange={setM} libelles={LIBELLES_ROLE_MAINTENANCE} vide="Maintenance : aucun" />
        <SelectRole value={c} onChange={setC} libelles={LIBELLES_ROLE_CAISSE} vide="Caisse : aucun" />
      </div>
      {u.uid !== moi && <CaseTesteur value={testeur} onChange={setTesteur} />}
      <div className="flex gap-2 mt-2">
        {modifie && (
          <button onClick={enregistrer} disabled={enCours}
            className="flex-1 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-1.5">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer
          </button>
        )}
        <button onClick={nouveauCode} disabled={enCours}
          className="flex-1 py-2 rounded-lg bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5">
          <KeyRound className="w-4 h-4" /> Nouveau code
        </button>
      </div>
    </div>
  );
}

function NouveauCompte({ onCodes, onErreur, onClose }) {
  const [f, setF] = useState({ nom: "", poste: "", categorie: "", roleMaintenance: "saisie", roleCaisse: null, testeur: false });
  const [enCours, setEnCours] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const creer = async () => {
    setEnCours(true);
    try { const r = await appeler("creerCompte", f); onCodes([r]); onClose(); }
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
      <CaseTesteur value={f.testeur} onChange={(v) => set("testeur", v)} />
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
  const [codes, setCodes] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ajout, setAjout] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [recherche, setRecherche] = useState("");

  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);

  if (session?.roleCaisse !== "DG") {
    return <div className="p-4 text-slate-600">La gestion des comptes est réservée à la Direction générale.</div>;
  }

  const existants = new Set((utilisateurs || []).map((u) => u.nom));
  const restants = comptesInitiaux.comptes.filter((c) => !existants.has(c.nom.toUpperCase()));
  const visibles = (utilisateurs || []).filter((u) => !recherche || u.nom.toLowerCase().includes(recherche.toLowerCase()));

  const creerListe = async () => {
    if (!confirm(`Créer ${restants.length} compte(s) de la liste validée ? Les codes s'afficheront une seule fois : préparez-vous à les noter ou à les imprimer.`)) return;
    setEnCours(true);
    setErreur("");
    try { const r = await appeler("creerComptesInitiaux"); setCodes(r.crees); }
    catch (e) { setErreur(messageErreur(e)); }
    finally { setEnCours(false); }
  };

  return (
    <div className="p-4 space-y-4">
      <h2 className="font-black text-2xl text-ls-blue-700 uppercase tracking-tight flex items-center gap-2">
        <Users className="w-6 h-6" /> Comptes
      </h2>

      {erreur && <p className="text-sm font-bold text-red-700 bg-red-50 rounded-lg p-3">{erreur}</p>}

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
        <NouveauCompte onCodes={setCodes} onErreur={setErreur} onClose={() => setAjout(false)} />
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
            <LigneCompte key={u.uid} u={u} moi={session.uid} onCodes={setCodes} onErreur={setErreur} />
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500 italic text-center">
        Une modification de rôle s'applique à la prochaine ouverture de l'application par la personne concernée.
      </p>

      {codes && codes.length > 0 && <FicheCodes codes={codes} onClose={() => setCodes(null)} />}
    </div>
  );
}
