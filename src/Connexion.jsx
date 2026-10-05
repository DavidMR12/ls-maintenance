// =====================================================================
// CONNEXION — choix du nom puis code personnel à 6 chiffres.
// Premier lancement (aucun compte) : création du compte de la Direction générale.
// =====================================================================
import React, { useMemo, useState } from "react";
import { ChevronRight, ArrowLeft, Loader2, Lock, Search, ShieldCheck } from "lucide-react";
import Logo from "./Logo";
import { seConnecter, appeler, messageErreur } from "./session";

const ORDRE_CATEGORIES = ["ADMINISTRATION", "DIRECTION DE SITE", "MAINTENANCE"];

function Cadre({ version, children }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-ls-blue-700 via-ls-blue-600 to-ls-blue-800 flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-6 bg-white rounded-2xl p-6 shadow-2xl">
          <Logo size={110} withText />
          <p className="text-slate-500 text-sm italic mt-2">We do it better than anyone</p>
          <div className="mt-3">
            <span className="inline-block bg-fuchsia-600 text-white text-xs font-black px-3 py-1 rounded-full tracking-wider shadow">
              {version}
            </span>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-6 shadow-2xl">{children}</div>
      </div>
    </div>
  );
}

/** Champ de code à 6 chiffres (clavier numérique) */
function ChampCode({ value, onChange, autoFocus, onEnter }) {
  return (
    <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={6}
      value={value} autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      onKeyDown={(e) => { if (e.key === "Enter" && onEnter) onEnter(); }}
      placeholder="• • • • • •"
      className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 text-center text-3xl tracking-[0.5em] font-black text-slate-900 focus:border-ls-blue-500 focus:outline-none" />
  );
}

export default function Connexion({ annuaire, version }) {
  const [choisi, setChoisi] = useState(null);
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [recherche, setRecherche] = useState("");

  const groupes = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const g = {};
    (annuaire || []).filter((p) => p.actif !== false && (!q || p.nom.toLowerCase().includes(q)))
      .forEach((p) => { (g[p.categorie || "AUTRES"] ||= []).push(p); });
    return Object.entries(g).sort(([a], [b]) => {
      const ia = ORDRE_CATEGORIES.indexOf(a); const ib = ORDRE_CATEGORIES.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
  }, [annuaire, recherche]);

  if (annuaire === undefined) {
    return <Cadre version={version}><div className="text-center py-6"><Loader2 className="w-6 h-6 animate-spin text-ls-orange-500 mx-auto" /></div></Cadre>;
  }
  if (annuaire === null) {
    return (
      <Cadre version={version}>
        <p className="text-slate-600 text-sm">Impossible de charger la liste du personnel. Vérifiez la connexion Internet puis rechargez la page.</p>
      </Cadre>
    );
  }
  if (annuaire.length === 0) return <PremierLancement version={version} />;

  const entrer = async () => {
    if (code.length !== 6 || enCours) return;
    setEnCours(true);
    setErreur("");
    try {
      await seConnecter(choisi.email, code);
    } catch (e) {
      setErreur(messageErreur(e));
      setCode("");
    } finally {
      setEnCours(false);
    }
  };

  if (choisi) {
    return (
      <Cadre version={version}>
        <button onClick={() => { setChoisi(null); setCode(""); setErreur(""); }}
          className="flex items-center gap-1 text-ls-blue-700 font-bold text-sm mb-4">
          <ArrowLeft className="w-4 h-4" /> Changer de nom
        </button>
        <div className="text-slate-400 text-xs font-black uppercase tracking-wider">Connexion</div>
        <div className="font-black text-lg text-ls-blue-700 mb-4">{choisi.nom}</div>
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Votre code personnel</label>
        <ChampCode value={code} onChange={setCode} autoFocus onEnter={entrer} />
        {erreur && <p className="text-sm font-bold text-red-600 mt-2">{erreur}</p>}
        <button onClick={entrer} disabled={code.length !== 6 || enCours}
          className="w-full mt-4 py-3 rounded-xl bg-ls-orange-500 hover:bg-ls-orange-600 disabled:bg-slate-300 text-white font-black flex items-center justify-center gap-2">
          {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lock className="w-5 h-5" />} Se connecter
        </button>
        <p className="text-xs text-slate-500 mt-3">Code oublié ? Demandez-en un nouveau à la Direction générale.</p>
      </Cadre>
    );
  }

  return (
    <Cadre version={version}>
      <h2 className="text-ls-blue-700 font-black mb-1 text-xl uppercase tracking-tight">Carnet de bord</h2>
      <p className="text-slate-500 text-sm mb-4">Choisissez votre nom</p>
      <div className="relative mb-4">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="text" value={recherche} onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher un nom…"
          className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 bg-slate-50" />
      </div>
      <div className="space-y-5">
        {groupes.map(([cat, membres]) => (
          <div key={cat}>
            <h3 className="text-slate-400 text-xs font-black uppercase tracking-wider mb-2">{cat}</h3>
            <div className="space-y-2">
              {membres.map((p) => (
                <button key={p.uid} onClick={() => setChoisi(p)}
                  className="w-full text-left px-4 py-3 rounded-xl bg-slate-100 hover:bg-ls-orange-500 hover:text-white text-slate-800 font-medium transition-colors border border-slate-200 hover:border-ls-orange-600 flex items-center justify-between">
                  <span>{p.nom}</span>
                  <ChevronRight className="w-4 h-4 opacity-50" />
                </button>
              ))}
            </div>
          </div>
        ))}
        {groupes.length === 0 && <p className="text-sm text-slate-500">Aucun nom ne correspond.</p>}
      </div>
    </Cadre>
  );
}

/** Tout premier lancement : la Direction générale choisit son code */
function PremierLancement({ version }) {
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);
  const ok = code.length === 6 && code === confirmation;

  const creer = async () => {
    if (!ok || enCours) return;
    setEnCours(true);
    setErreur("");
    try {
      await appeler("initialiserComptes", { code });
      // L'annuaire se met à jour tout seul : l'écran de connexion s'affiche ensuite.
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Cadre version={version}>
      <div className="flex items-center gap-2 text-ls-blue-700 font-black text-lg mb-2">
        <ShieldCheck className="w-6 h-6" /> Première utilisation
      </div>
      <p className="text-sm text-slate-600 mb-4">
        Aucun compte n'existe encore. Cette étape crée le compte de la <b>Directrice générale</b>, qui créera ensuite
        les comptes du personnel. Choisissez un code personnel à 6 chiffres et gardez-le secret.
      </p>
      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Code à 6 chiffres</label>
      <ChampCode value={code} onChange={setCode} autoFocus />
      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 mt-3">Confirmer le code</label>
      <ChampCode value={confirmation} onChange={setConfirmation} onEnter={creer} />
      {confirmation.length === 6 && code !== confirmation && <p className="text-sm font-bold text-red-600 mt-2">Les deux codes sont différents.</p>}
      {erreur && <p className="text-sm font-bold text-red-600 mt-2">{erreur}</p>}
      <button onClick={creer} disabled={!ok || enCours}
        className="w-full mt-4 py-3 rounded-xl bg-ls-orange-500 hover:bg-ls-orange-600 disabled:bg-slate-300 text-white font-black flex items-center justify-center gap-2">
        {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />} Créer le compte de la Direction
      </button>
    </Cadre>
  );
}
