// =====================================================================
// CONNEXION — choix du nom. Maintenanciers : rien d'autre à saisir.
// Rôle Caisse ou administratif : mot de passe personnel (remis par la Direction, modifiable ensuite).
// Premier lancement (aucun compte) : la Direction générale crée son compte, ce qui
// crée aussi ceux du personnel. Accès support : 5 appuis sur le logo.
// =====================================================================
import { correspondRecherche } from "../functions/shared/caisse/outils.js";
import React, { useMemo, useRef, useState } from "react";
import { ChevronRight, ArrowLeft, Loader2, Lock, Search, ShieldCheck, Eye, EyeOff, KeyRound } from "lucide-react";
import Logo from "./Logo";
import { seConnecter, connexionSansMotDePasse, definirPremierMotDePasse, connexionSupport, appeler, messageErreur, LONGUEUR_MIN_MDP } from "./session";

const ORDRE_CATEGORIES = ["ADMINISTRATION", "DIRECTION DE SITE", "MAINTENANCE"];

function Cadre({ version, children, onLogo }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-ls-blue-700 via-ls-blue-600 to-ls-blue-800 flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-6 bg-white rounded-2xl p-6 shadow-2xl">
          <div onClick={onLogo} className="inline-block select-none"><Logo size={110} withText /></div>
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

/** Champ de mot de passe avec bouton « afficher » */
export function ChampMotDePasse({ value, onChange, autoFocus, onEnter, placeholder = "Mot de passe", nouveau = false }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input type={visible ? "text" : "password"} autoComplete={nouveau ? "new-password" : "current-password"}
        value={value} autoFocus={autoFocus} maxLength={64}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && onEnter) onEnter(); }}
        placeholder={placeholder}
        className="w-full pl-4 pr-12 py-3 rounded-xl border-2 border-slate-200 text-lg font-bold text-slate-900 focus:border-ls-blue-500 focus:outline-none" />
      <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Masquer" : "Afficher"}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500">
        {visible ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
      </button>
    </div>
  );
}

/** Choix d'un nouveau mot de passe (deux saisies identiques, 6 caractères minimum) */
function NouveauMotDePasse({ onValider, enCours, libelle }) {
  const [mdp, setMdp] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const ok = mdp.length >= LONGUEUR_MIN_MDP && mdp === confirmation;
  const valider = () => { if (ok && !enCours) onValider(mdp); };
  return (
    <div className="space-y-3">
      <ChampMotDePasse value={mdp} onChange={setMdp} autoFocus nouveau placeholder="Nouveau mot de passe" />
      <ChampMotDePasse value={confirmation} onChange={setConfirmation} onEnter={valider} nouveau placeholder="Retapez-le" />
      <p className={`text-xs ${mdp && mdp.length < LONGUEUR_MIN_MDP ? "text-red-600 font-bold" : "text-slate-500"}`}>
        Au moins {LONGUEUR_MIN_MDP} caractères (lettres et/ou chiffres). Ne le donnez à personne.
      </p>
      {confirmation && mdp !== confirmation && <p className="text-sm font-bold text-red-600">Les deux saisies sont différentes.</p>}
      <button onClick={valider} disabled={!ok || enCours}
        className="w-full py-3 rounded-xl bg-ls-orange-500 hover:bg-ls-orange-600 disabled:bg-slate-300 text-white font-black flex items-center justify-center gap-2">
        {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <KeyRound className="w-5 h-5" />} {libelle}
      </button>
    </div>
  );
}

export default function Connexion({ annuaire, version }) {
  const [choisi, setChoisi] = useState(null);
  const [mdp, setMdp] = useState("");
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [support, setSupport] = useState(false);
  const appuis = useRef([]);

  // 5 appuis sur le logo en moins de 3 secondes : accès support
  const appuiLogo = () => {
    const t = Date.now();
    appuis.current = [...appuis.current.filter((x) => t - x < 3000), t];
    if (appuis.current.length >= 5) { appuis.current = []; setSupport(true); setChoisi(null); setErreur(""); }
  };

  const groupes = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const g = {};
    (annuaire || []).filter((p) => p.actif !== false && (!q || correspondRecherche({ libelle: p.nom }, q)))
      .forEach((p) => { (g[p.categorie || "AUTRES"] ||= []).push(p); });
    return Object.entries(g).sort(([a], [b]) => {
      const ia = ORDRE_CATEGORIES.indexOf(a); const ib = ORDRE_CATEGORIES.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
  }, [annuaire, recherche]);

  if (support) return <AccesSupport version={version} onRetour={() => setSupport(false)} />;
  if (annuaire === undefined) {
    return <Cadre version={version}><div className="text-center py-6"><Loader2 className="w-6 h-6 animate-spin text-ls-orange-500 mx-auto" /></div></Cadre>;
  }
  if (annuaire === null) {
    return (
      <Cadre version={version} onLogo={appuiLogo}>
        <p className="text-slate-600 text-sm">Impossible de charger la liste du personnel. Vérifiez la connexion Internet puis rechargez la page.</p>
      </Cadre>
    );
  }
  if (annuaire.length === 0) return <PremierLancement version={version} onLogo={appuiLogo} />;

  const executer = async (action) => {
    if (enCours) return;
    setEnCours(true);
    setErreur("");
    try {
      await action();
    } catch (e) {
      setErreur(messageErreur(e));
      setMdp("");
    } finally {
      setEnCours(false);
    }
  };
  const entrer = () => mdp && executer(() => seConnecter(choisi.email, mdp));
  // Maintenancier : connexion dès qu'il touche son nom
  const choisir = (p) => {
    setErreur("");
    setMdp("");
    setChoisi(p);
    if (!p.motDePasse) executer(() => connexionSansMotDePasse(p));
  };

  if (choisi) {
    // La fiche choisie est relue dans l'annuaire (mis à jour en direct)
    const p = (annuaire || []).find((x) => x.uid === choisi.uid) || choisi;
    return (
      <Cadre version={version} onLogo={appuiLogo}>
        <button onClick={() => { setChoisi(null); setMdp(""); setErreur(""); }}
          className="flex items-center gap-1 text-ls-blue-700 font-bold text-sm mb-4">
          <ArrowLeft className="w-4 h-4" /> Changer de nom
        </button>
        <div className="text-slate-400 text-xs font-black uppercase tracking-wider">Connexion</div>
        <div className="font-black text-lg text-ls-blue-700 mb-4">{p.nom}</div>
        {p.motDePasse === "a_definir" || p.motDePasse === "commun" ? (
          <>
            <div className="text-slate-400 text-xs font-black uppercase tracking-wider -mt-2 mb-2">Première connexion</div>
            <p className="text-sm text-slate-600 mb-3">
              Choisissez votre mot de passe : il vous sera demandé à chaque connexion. Ne le donnez à personne.
              <b> Si ce n’est pas votre nom, revenez en arrière.</b>
            </p>
            <NouveauMotDePasse libelle="Créer mon mot de passe" enCours={enCours}
              onValider={(m) => executer(() => definirPremierMotDePasse(p, m))} />
          </>
        ) : !p.motDePasse ? (
          <div className="text-center py-4 text-slate-600 text-sm">
            {enCours ? <><Loader2 className="w-6 h-6 animate-spin text-ls-orange-500 mx-auto mb-2" />Connexion…</> : erreur ? (
              <button onClick={() => executer(() => connexionSansMotDePasse(p))} className="px-4 py-2 rounded-lg bg-ls-orange-500 text-white font-bold">Réessayer</button>
            ) : null}
          </div>
        ) : (
          <>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Votre mot de passe
            </label>
            <ChampMotDePasse value={mdp} onChange={setMdp} autoFocus onEnter={entrer} />
            <button onClick={entrer} disabled={!mdp || enCours}
              className="w-full mt-4 py-3 rounded-xl bg-ls-orange-500 hover:bg-ls-orange-600 disabled:bg-slate-300 text-white font-black flex items-center justify-center gap-2">
              {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lock className="w-5 h-5" />} Se connecter
            </button>
            {p.motDePasse !== "personnel" && <p className="text-xs text-slate-500 mt-3">Pas encore de mot de passe personnel ? Demandez-le à la Direction.</p>}
            {p.motDePasse === "personnel" && <p className="text-xs text-slate-500 mt-3">Mot de passe oublié ? La Direction peut vous en donner un nouveau.</p>}
          </>
        )}
        {erreur && <p className="text-sm font-bold text-red-600 mt-2">{erreur}</p>}
      </Cadre>
    );
  }

  return (
    <Cadre version={version} onLogo={appuiLogo}>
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
                <button key={p.uid} onClick={() => choisir(p)}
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

/** Accès du support technique : identifiant + mot de passe (compte absent de la liste) */
function AccesSupport({ version, onRetour }) {
  const [identifiant, setIdentifiant] = useState("");
  const [mdp, setMdp] = useState("");
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [etape, setEtape] = useState("");
  const entrer = async () => {
    if (!identifiant || !mdp || enCours) return;
    setEnCours(true);
    setErreur("");
    try {
      await connexionSupport(identifiant, mdp, setEtape);
    } catch (e) {
      setErreur(messageErreur(e));
      setMdp("");
      setEnCours(false);
      setEtape("");
    }
  };
  return (
    <Cadre version={version}>
      <button onClick={onRetour} className="flex items-center gap-1 text-ls-blue-700 font-bold text-sm mb-4"><ArrowLeft className="w-4 h-4" /> Retour</button>
      <div className="space-y-3">
        <input value={identifiant} onChange={(e) => setIdentifiant(e.target.value)} autoComplete="username" autoCapitalize="none"
          placeholder="Identifiant" className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 text-lg font-bold focus:border-ls-blue-500 focus:outline-none" />
        <ChampMotDePasse value={mdp} onChange={setMdp} onEnter={entrer} />
        <button onClick={entrer} disabled={!identifiant || !mdp || enCours}
          className="w-full py-3 rounded-xl bg-ls-blue-700 disabled:bg-slate-300 text-white font-black flex items-center justify-center gap-2">
          {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lock className="w-5 h-5" />} Se connecter
        </button>
        {enCours && etape && <p className="text-sm text-slate-600">{etape}</p>}
        {erreur && <p className="text-sm font-bold text-red-600">{erreur}</p>}
      </div>
    </Cadre>
  );
}

/** Tout premier lancement : la Direction générale choisit son mot de passe ; les comptes du personnel sont créés */
function PremierLancement({ version, onLogo }) {
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);

  const creer = async (motDePasse) => {
    setEnCours(true);
    setErreur("");
    try {
      await appeler("initialiserComptes", { motDePasse });
      // L'annuaire se met à jour tout seul : l'écran de connexion s'affiche ensuite.
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Cadre version={version} onLogo={onLogo}>
      <div className="flex items-center gap-2 text-ls-blue-700 font-black text-lg mb-2">
        <ShieldCheck className="w-6 h-6" /> Première utilisation
      </div>
      <p className="text-sm text-slate-600 mb-4">
        Aucun compte n'existe encore. Cette étape crée le compte de la <b>Directrice générale</b> avec le mot de passe
        choisi ci-dessous, puis les comptes de tout le personnel de la liste validée : chacun choisira son propre
        mot de passe en sélectionnant son nom la première fois. Cela peut prendre une minute.
      </p>
      <NouveauMotDePasse libelle="Créer le compte de la Direction" enCours={enCours} onValider={creer} />
      {erreur && <p className="text-sm font-bold text-red-600 mt-2">{erreur}</p>}
    </Cadre>
  );
}
