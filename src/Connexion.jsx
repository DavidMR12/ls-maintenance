// =====================================================================
// CONNEXION — choix du nom. Maintenanciers : rien d'autre à saisir.
// Rôle Caisse ou administratif : mot de passe personnel (remis par la Direction, modifiable ensuite).
// Premier lancement (aucun compte) : la Direction générale crée son compte, ce qui
// crée aussi ceux du personnel. Accès support : 5 appuis sur le logo.
// =====================================================================
import { correspondRecherche } from "../functions/shared/caisse/outils.js";
import React, { useMemo, useRef, useState } from "react";
import { ChevronRight, ArrowLeft, Loader2, Lock, Search, ShieldCheck, Eye, EyeOff, KeyRound, UserRound } from "lucide-react";
import Logo from "./Logo";
import { seConnecter, connexionSansMotDePasse, definirPremierMotDePasse, connexionSupport, appeler, messageErreur, LONGUEUR_MIN_MDP } from "./session";
import { BoutonRetour } from "./habillage";

const ORDRE_CATEGORIES = ["ADMINISTRATION", "DIRECTION DE SITE", "MAINTENANCE"];

// Habillage du 09/11/2026 : fond à motifs, carte du logo, initiales (apparence seulement)
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const TEINTES = ["bg-ls-blue-600", "bg-ls-orange-500", "bg-emerald-600", "bg-violet-600", "bg-sky-600", "bg-rose-500", "bg-teal-600", "bg-amber-500"];
const teinte = (nom) => TEINTES[[...String(nom || "")].reduce((t, c) => t + c.charCodeAt(0), 0) % TEINTES.length];
function Avatar({ nom, grand = false }) {
  return <span className={`${grand ? "w-14 h-14 text-lg" : "w-9 h-9 text-xs"} rounded-full ${teinte(nom)} text-white font-black flex items-center justify-center shrink-0 shadow-sm`}>{initiales(nom)}</span>;
}

function Cadre({ version, children, onLogo }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-ls-blue-800 via-ls-blue-700 to-ls-blue-500 flex items-center justify-center p-4">
      <span aria-hidden className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-white/10 blur-2xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-32 -right-20 w-96 h-96 rounded-full bg-ls-orange-500/25 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute top-1/3 right-10 w-40 h-40 rounded-full bg-sky-300/15 blur-2xl" />
      <div className="relative max-w-md w-full space-y-4">
        <div className="text-center bg-white/95 backdrop-blur rounded-3xl px-6 pt-6 pb-5 shadow-2xl">
          <div onClick={onLogo} className="inline-block select-none"><Logo size={104} withText /></div>
          <p className="text-slate-500 text-sm italic mt-2">We do it better than anyone</p>
          <div className="mt-3">
            <span className="inline-block bg-fuchsia-600 text-white text-xs font-black px-3 py-1 rounded-full tracking-wider shadow">
              {version}
            </span>
          </div>
        </div>
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-2xl">{children}</div>
        <p className="text-center text-[11px] text-white/70">LS Logistique & Transport</p>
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
        className="w-full pl-4 pr-12 py-3 rounded-2xl border-2 border-slate-200 bg-slate-50 text-lg font-bold text-slate-900 focus:border-ls-blue-500 focus:bg-white focus:outline-none" />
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
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black flex items-center justify-center gap-2">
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
        <BoutonRetour onClick={() => { setChoisi(null); setMdp(""); setErreur(""); }} className="mb-4">Changer de nom</BoutonRetour>
        <div className="flex items-center gap-3 mb-5 rounded-2xl bg-gradient-to-r from-ls-blue-50 to-white border border-ls-blue-100 p-3">
          <Avatar nom={p.nom} grand />
          <div className="min-w-0">
            <div className="text-slate-400 text-[11px] font-black ">Connexion</div>
            <div className="font-black text-lg text-slate-900 leading-tight">{p.nom}</div>
          </div>
        </div>
        {p.motDePasse === "a_definir" || p.motDePasse === "commun" ? (
          <>
            <div className="text-slate-400 text-xs font-black -mt-2 mb-2">Première connexion</div>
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
              <button onClick={() => executer(() => connexionSansMotDePasse(p))} className="px-4 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold">Réessayer</button>
            ) : null}
          </div>
        ) : (
          <>
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mb-2">
              <Lock className="w-3.5 h-3.5" /> Votre mot de passe
            </label>
            <ChampMotDePasse value={mdp} onChange={setMdp} autoFocus onEnter={entrer} />
            <button onClick={entrer} disabled={!mdp || enCours}
              className="w-full mt-4 py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black flex items-center justify-center gap-2">
              {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lock className="w-5 h-5" />} Se connecter
            </button>
            {p.motDePasse !== "personnel" && <p className="text-xs text-slate-500 mt-3">Pas encore de mot de passe personnel ? Demandez-le à la Direction.</p>}
            {p.motDePasse === "personnel" && <p className="text-xs text-slate-500 mt-3">Mot de passe oublié ? La Direction peut vous en donner un nouveau.</p>}
          </>
        )}
        {erreur && <p className="text-sm font-bold text-red-700 mt-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2">{erreur}</p>}
      </Cadre>
    );
  }

  return (
    <Cadre version={version} onLogo={appuiLogo}>
      <div className="flex items-center gap-3 mb-4">
        <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shadow-md shrink-0"><UserRound className="w-5 h-5" /></span>
        <div>
          <h2 className="text-slate-900 font-black text-xl leading-tight">Carnet de bord</h2>
          <p className="text-slate-500 text-sm">Touchez votre nom pour vous connecter</p>
        </div>
      </div>
      <div className="relative mb-4">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="text" value={recherche} onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher un nom…"
          className="w-full pl-10 pr-3 py-3 rounded-2xl border-2 border-slate-200 bg-slate-50 focus:bg-white focus:border-ls-blue-500 focus:outline-none" />
      </div>
      <div className="space-y-5">
        {groupes.map(([cat, membres]) => (
          <div key={cat}>
            <h3 className="flex items-center gap-2 text-slate-500 text-[11px] font-black mb-2">
              <span aria-hidden className="w-1 h-3.5 rounded-full bg-ls-orange-500" />{cat}
              <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px]">{membres.length}</span>
            </h3>
            <div className="space-y-1.5">
              {membres.map((p) => (
                <button key={p.uid} onClick={() => choisir(p)}
                  className="group w-full text-left pl-2 pr-3 py-2 rounded-2xl bg-white hover:bg-ls-orange-50 text-slate-800 font-semibold transition-colors border border-slate-200 hover:border-ls-orange-300 hover:shadow-sm flex items-center gap-3">
                  <Avatar nom={p.nom} />
                  <span className="flex-1 min-w-0 leading-tight break-words">{p.nom}</span>
                  {p.motDePasse && <Lock className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-ls-orange-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        ))}
        {groupes.length === 0 && <p className="text-sm text-slate-500 rounded-2xl bg-slate-50 px-3 py-4 text-center">Aucun nom ne correspond.</p>}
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
      <BoutonRetour onClick={onRetour} className="mb-4">Retour</BoutonRetour>
      <div className="flex items-center gap-2 font-black text-slate-900 mb-3"><ShieldCheck className="w-5 h-5 text-ls-blue-700" /> Accès support</div>
      <div className="space-y-3">
        <input value={identifiant} onChange={(e) => setIdentifiant(e.target.value)} autoComplete="username" autoCapitalize="none"
          placeholder="Identifiant" className="w-full px-4 py-3 rounded-2xl border-2 border-slate-200 bg-slate-50 text-lg font-bold focus:border-ls-blue-500 focus:bg-white focus:outline-none" />
        <ChampMotDePasse value={mdp} onChange={setMdp} onEnter={entrer} />
        <button onClick={entrer} disabled={!identifiant || !mdp || enCours}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black flex items-center justify-center gap-2">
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
