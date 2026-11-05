// =====================================================================
// COMPTES — Direction générale (rôle Caisse « DG »), support, et RAF (05/11/2026) hors comptes de Direction.
// Création des comptes (liste validée ou individuellement), rôles, activation /
// désactivation, mots de passe personnels. Tout passe par les Cloud Functions.
// Maintenanciers (sans rôle Caisse) : pas de mot de passe ; rôle Caisse ou administratif : mot de passe
// personnel défini ici par l'administrateur (plus de mot de passe commun depuis octobre 2026) ;
// DG : mot de passe personnel.
// =====================================================================
import Select from "./Select";
import React, { useEffect, useState } from "react";
import { Users, Loader2, Plus, KeyRound, Check } from "lucide-react";
import {
  appeler, messageErreur, suivreUtilisateurs, suivreEtatMotDePasseCaisse, LIBELLES_ROLE_MAINTENANCE, LIBELLES_ROLE_CAISSE,
} from "./session";
import comptesInitiaux from "../functions/shared/comptes-initiaux.json";

const champ = "w-full px-2 py-2 rounded-lg border-2 border-slate-200 bg-white text-sm font-medium";

const BADGES_MDP = {
  aucun: ["SANS MOT DE PASSE", "bg-slate-100 text-slate-600"],
  a_definir: ["À ACTIVER PAR LA PERSONNE", "bg-orange-100 text-orange-800"],
  personnel: ["MOT DE PASSE PERSONNEL", "bg-purple-100 text-purple-800"],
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
    if (!confirm(msg)) return;
    setEnCours(true);
    try {
      await appeler("supprimerMotDePasseCommun");
      onInfo("Mot de passe commun supprimé : il ne fonctionne plus pour personne.");
    } catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };
  return (
    <div className="rounded-xl border-2 border-orange-300 bg-orange-50 p-3 space-y-2 text-sm text-orange-900">
      <div className="font-black flex items-center gap-1.5"><KeyRound className="w-4 h-4" /> L’ancien mot de passe commun de la caisse fonctionne encore</div>
      <p>
        Donnez d’abord à chacun son mot de passe personnel (liste ci-dessous), puis supprimez le mot de passe commun.
        {restants ? <> Encore <b>{restants}</b> compte(s) à faire.</> : <> Tous les comptes ont leur mot de passe personnel.</>}
      </p>
      <button onClick={supprimer} disabled={enCours}
        className="w-full py-2 rounded-lg bg-red-600 text-white font-bold flex items-center justify-center gap-1.5">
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

function LigneCompte(props) {
  const { u, moi, direction = true } = props;
  // RAF : lecture seule sur les comptes de Direction et sur son propre compte
  if (!direction && (u.roleCaisse === "DG" || u.uid === moi)) {
    return (
      <div className="bg-white rounded-xl p-3 border-2 border-slate-200">
        <div className="font-bold text-slate-900">{u.nom}{u.uid === moi ? <span className="text-xs text-emerald-700"> (vous)</span> : null}</div>
        <div className="text-xs text-slate-500">{[LIBELLES_ROLE_MAINTENANCE[u.roleMaintenance], LIBELLES_ROLE_CAISSE[u.roleCaisse], u.actif === false ? "désactivé" : ""].filter(Boolean).join(" · ")}</div>
        <p className="text-[11px] text-slate-400 mt-1">Géré par la Direction générale.</p>
      </div>
    );
  }
  return <LigneCompteEdition {...props} />;
}

function LigneCompteEdition({ u, moi, onErreur, onInfo, direction = true }) {
  const [m, setM] = useState(u.roleMaintenance);
  const [c, setC] = useState(u.roleCaisse);
  const [actif, setActif] = useState(u.actif !== false);
  const [enCours, setEnCours] = useState(false);
  const [mdp, setMdp] = useState(null);
  useEffect(() => { setM(u.roleMaintenance); setC(u.roleCaisse); setActif(u.actif !== false); }, [u]);
  const mdpValide = mdp && mdp.length >= 8 && /[A-Za-z]/.test(mdp) && /\d/.test(mdp);
  const reinitialiser = async () => {
    if (!confirm(`Réinitialiser le mot de passe de ${u.nom} ? L'ancien ne fonctionnera plus : la personne en choisira un nouveau en touchant son nom.`)) return;
    setEnCours(true);
    try {
      await appeler("reinitialiserMotDePasse", { uid: u.uid });
      onInfo(`${u.nom} choisira un nouveau mot de passe à sa prochaine connexion.`);
    } catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };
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
  // Caisse (cahier SAF, point 11) : habilitation à payer et code individuel
  const habiliter = async (payeur) => {
    setEnCours(true);
    try { await appeler("habiliterPayeur", { uid: u.uid, payeur }); onInfo(`${u.nom} : ${payeur ? "habilité(e) à payer" : "consultation seulement"}.`); }
    catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };
  const reinitialiserCode = async () => {
    if (!confirm(`Réinitialiser le code personnel de ${u.nom} ? Il en choisira un nouveau à la prochaine ouverture (Caisse, RH ou Pointage).`)) return;
    setEnCours(true);
    try { await appeler("reinitialiserCodeCaisse", { uid: u.uid }); onInfo(`Code personnel de ${u.nom} réinitialisé.`); }
    catch (e) { onErreur(messageErreur(e)); } finally { setEnCours(false); }
  };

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
        <SelectRole value={c} onChange={setC} libelles={rolesCaisseDe(direction)} vide="Caisse : aucun" />
      </div>
      {direction && (u.roleCaisse === "CAISSE" || u.roleCaisse === "RAF") && (
        <div className="mt-2 rounded-lg bg-slate-50 p-2 space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
            <input type="checkbox" checked={u.payeur === true} disabled={enCours} onChange={(e) => habiliter(e.target.checked)} className="w-4 h-4" />
            Habilité(e) à payer et approvisionner (avec code de caisse)
          </label>
          {u.payeur === true && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={u.codeCaisse ? "text-emerald-700 font-bold" : "text-orange-700 font-bold"}>
                {u.codeCaisse ? "Code de caisse choisi" : "Code de caisse pas encore choisi"}
              </span>
              {u.codeCaisse && (
                <button onClick={reinitialiserCode} disabled={enCours} className="px-2 py-1 rounded-md bg-white border border-slate-300 font-bold text-slate-700">
                  Réinitialiser le code
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {direction && !(u.roleCaisse === "CAISSE" || u.roleCaisse === "RAF") && (u.codeCaisse || modulesSensibles(u).length > 0) && (
        <div className="mt-2 rounded-lg bg-slate-50 p-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-700">
            {modulesSensibles(u).length > 0 && <b>Accès {modulesSensibles(u).map((x) => (x === "rh" ? "RH" : "Pointage (responsable)")).join(" et ")} · </b>}
            <span className={u.codeCaisse ? "text-emerald-700 font-bold" : "text-orange-700 font-bold"}>{u.codeCaisse ? "Code personnel choisi" : "Code personnel pas encore choisi"}</span>
          </span>
          {u.codeCaisse && (
            <button onClick={reinitialiserCode} disabled={enCours} className="px-2 py-1 rounded-md bg-white border border-slate-300 font-bold text-slate-700">
              Réinitialiser le code
            </button>
          )}
        </div>
      )}
      {modifie && sorte({ ...u, roleCaisse: c }) !== sorte(u) && (
        <p className="text-xs text-ls-blue-800 mt-2">
          {sorte({ ...u, roleCaisse: c }) === "aucun" ? "Sans rôle Caisse : cette personne se connectera sans mot de passe."
            : "Avec un rôle Caisse : cette personne aura besoin d’un mot de passe personnel (bouton ci-dessous)."}
        </p>
      )}
      {u.uid !== moi && sorte(u) === "personnel" && u.roleCaisse !== "DG" && mdp === null && (
        <button onClick={reinitialiser} disabled={enCours}
          className="w-full mt-2 py-2 rounded-lg bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5">
          <KeyRound className="w-4 h-4" /> Réinitialiser le mot de passe (oubli)
        </button>
      )}
      {u.activeLe?.toDate && <p className="text-[11px] text-emerald-700 mt-1">Mot de passe choisi par la personne le {u.activeLe.toDate().toLocaleDateString("fr-FR")}</p>}
      {u.uid !== moi && (mdp === null ? (
        <button onClick={() => setMdp("")} disabled={enCours}
          className={`w-full mt-2 py-2 rounded-lg font-bold text-sm flex items-center justify-center gap-1.5 ${
            "bg-slate-50 text-slate-500"}`}>
          <KeyRound className="w-4 h-4" /> {sorte(u) === "personnel" ? "Donner un mot de passe provisoire" : "Donner un mot de passe provisoire (facultatif)"}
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
    <div className="bg-white rounded-xl p-3 border-2 border-ls-orange-200 space-y-2">
      <input value={f.nom} onChange={(e) => set("nom", e.target.value)} placeholder="NOM ET PRÉNOMS *" className={champ} />
      <div className="grid grid-cols-2 gap-2">
        <input value={f.poste} onChange={(e) => set("poste", e.target.value)} placeholder="Poste" className={champ} />
        <input value={f.categorie} onChange={(e) => set("categorie", e.target.value.toUpperCase())} placeholder="Catégorie (ex. MAINTENANCE)" className={champ} />
        <SelectRole value={f.roleMaintenance} onChange={(v) => set("roleMaintenance", v)} libelles={LIBELLES_ROLE_MAINTENANCE} vide="Maintenance : aucun" />
        <SelectRole value={f.roleCaisse} onChange={(v) => set("roleCaisse", v)} libelles={rolesCaisseDe(direction)} vide="Caisse : aucun" />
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

  const direction = session?.roleCaisse === "DG" || !!session?.support;
  if (!direction && session?.roleCaisse !== "RAF") {
    return <div className="p-4 text-slate-600">La gestion des comptes est réservée à la Direction générale et à la RAF.</div>;
  }

  const existants = new Set((utilisateurs || []).map((u) => u.nom));
  const restants = comptesInitiaux.comptes.filter((c) => !existants.has(c.nom.toUpperCase()));
  const sansMdp = (utilisateurs || []).filter((u) => u.actif !== false && sorte(u) === "a_definir");
  const visibles = (utilisateurs || []).filter((u) => !recherche || u.nom === recherche);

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

      {direction && <FinMotDePasseCommun restants={sansMdp.length} onInfo={setInfo} onErreur={setErreur} />}
      {!direction && <p className="text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-600 p-3">Vous créez et modifiez les comptes du personnel. Les comptes de la Direction, l’habilitation à payer et les codes personnels restent gérés par la Direction générale.</p>}

      {sansMdp.length > 0 && (
        <p className="text-sm rounded-xl bg-orange-50 border-2 border-orange-200 text-orange-900 p-3">
          <b>{sansMdp.length} personne(s) n’ont pas encore choisi leur mot de passe</b> :
          {" "}{sansMdp.map((u) => u.nom).join(", ")}. À leur première connexion, en touchant leur nom, l’application leur demande d’en choisir un.
          Demandez-leur de le faire rapidement : tant que ce n’est pas fait, le premier qui touche leur nom pourrait le choisir à leur place.
        </p>
      )}

      {direction && restants.length > 0 && (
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
        <NouveauCompte onInfo={setInfo} onErreur={setErreur} onClose={() => setAjout(false)} direction={direction} />
      ) : (
        <button onClick={() => setAjout(true)}
          className="w-full py-3 rounded-xl bg-ls-orange-500 hover:bg-ls-orange-600 text-white font-bold flex items-center justify-center gap-2">
          <Plus className="w-5 h-5" /> Ajouter une personne
        </button>
      )}

      <Select value={recherche} onChange={(e) => setRecherche(e.target.value)} recherche aria-label="Compte"
        className="w-full px-3 py-2.5 rounded-lg border border-slate-200 bg-white">
        <option value="">Tous les comptes</option>
        {[...(utilisateurs || [])].sort((a, b) => a.nom.localeCompare(b.nom)).map((u) => <option key={u.uid} value={u.nom}>{u.nom}</option>)}
      </Select>

      {utilisateurs === null ? (
        <Loader2 className="w-6 h-6 animate-spin text-ls-orange-500 mx-auto" />
      ) : (
        <div className="space-y-2">
          <div className="text-xs text-slate-500 font-mono uppercase">{utilisateurs.length} compte(s)</div>
          {visibles.map((u) => (
            <LigneCompte key={u.uid} u={u} moi={session.uid} onErreur={setErreur} onInfo={setInfo} direction={direction} />
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500 italic text-center">
        Une modification de rôle s'applique à la prochaine ouverture de l'application par la personne concernée.
      </p>

    </div>
  );
}
