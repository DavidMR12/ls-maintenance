// =============================================================
// Demandes de paiement de la RH (demande de David du 04/11/2026) : la chargée RH crée ses demandes depuis le module RH,
// comme la Maintenance avec ses demandes d'achat. Ce sont directement des demandes de la Caisse (même formulaire, mêmes
// contrôles, même circuit, même numéro) : elles arrivent toutes seules dans la Caisse, sans double saisie.
// Service imposé (demande du SAF du 04/11/2026) : « Administration », affiché « RH / Administration » dans le tableau
// des dépenses. Même écran pour le module HSE (service HSE, poste de dépense HSE) : `tout` = la comptabilité et la
// Direction voient toutes les demandes du service, sans en créer.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Hourglass, Wallet, CheckCircle2, Banknote, ListChecks, ShieldCheck, Briefcase } from "lucide-react";
import { suivreUtilisateurs, suivreSitesAjoutes } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import { norm, correspondRecherche } from "../../functions/shared/caisse/outils.js";
import { totalDemande } from "../../functions/shared/caisse/acomptes.js";
import { etatDe } from "../../functions/shared/caisse/etat.js";
import { Tuile, Recherche } from "../hse/habillageHse";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { suivreConfigCaisse, suivrePersonnel, suivreMesDemandes, suivreDemandesService } from "../caisse/caisse-service";
import { Carte, EtiquetteEtat } from "../caisse/ui";
import Tableau from "../Tableau";
import NouvelleDemande from "../caisse/NouvelleDemande";
import DetailDemande from "../caisse/DetailDemande";

const jour = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const fcfa = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;

export default function PaiementsRH({ session, onToast, serviceImpose = "Administration", libelleService = "RH / Administration", tout = false, peutCreer = true, avant = null }) {
  const [configBase, setConfigBase] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  const [mes, setMes] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [vue, setVue] = useVuePersistante("rh-paiements", "liste", { exclure: ["detail", "nouvelle"] });
  const [detailId, setDetailId] = useState(null);
  const [modif, setModif] = useState(null);
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const maj = () => setOnline(navigator.onLine);
    window.addEventListener("online", maj); window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);
  useEffect(() => suivreConfigCaisse(setConfigBase), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => (tout ? suivreDemandesService(serviceImpose, setMes, setErreur) : suivreMesDemandes(session.uid, setMes, setErreur)), [session.uid, tout, serviceImpose]);

  const config = useMemo(() => configBase && { ...configBase, sites: tousLesSites(sitesAjoutes) }, [configBase, sitesAjoutes]);
  const profil = utilisateurs.find((x) => x.uid === session.uid);
  const utilisateur = useMemo(() => ({
    uid: session.uid, nom: session.nom, roles: session.roleCaisse ? [session.roleCaisse] : [], support: !!session.support,
    payeur: profil?.payeur === true, codeCaisse: profil?.codeCaisse === true,
  }), [session.uid, session.nom, session.roleCaisse, session.support, profil?.payeur, profil?.codeCaisse]);
  const personnes = useMemo(() => {
    const liste = (personnel?.personnel || []).map((p) => ({ nom: p.nom, categorie: p.categorie || "AUTRES", poste: p.poste || "", site: p.site || "" }));
    const connus = new Set(liste.map((p) => norm(p.nom)));
    utilisateurs.filter((u) => u.actif !== false && !connus.has(norm(u.nom)))
      .forEach((u) => liste.push({ nom: u.nom, categorie: u.categorie || "AUTRES", poste: u.poste || "", site: u.site || "" }));
    return liste.sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, utilisateurs]);

  if (!session.roleCaisse && !session.support) {
    return <Carte titre="Demandes de paiement"><p className="text-sm text-slate-700">Votre compte n'a pas encore de rôle dans la Caisse : demandez à la Direction de vous l'attribuer (écran Comptes).</p></Carte>;
  }
  if (!config || mes === null) {
    return erreur ? <p className="text-sm text-red-700">Lecture impossible : {String(erreur.message || erreur)}</p>
      : <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  }
  const contexte = { config, utilisateur, utilisateurs, personnes, toutes: mes, onToast };
  const ouvrir = (id) => { setDetailId(id); setVue("detail"); window.scrollTo(0, 0); };
  const titreListe = tout ? `Demandes ${libelleService}` : "Mes demandes de paiement";

  if (vue === "nouvelle") {
    // Le formulaire a son propre bouton de retour (un seul bouton, au libellé de la liste)
    return (<div className="space-y-3">
      <NouvelleDemande {...contexte} key={modif?.id || "nouvelle"} modif={modif} online={online} serviceImpose={serviceImpose} libelleService={libelleService} libelleRetour={titreListe}
        onAnnuler={() => (modif ? ouvrir(modif.id) : setVue("liste"))}
        onEnvoyee={(id) => { setModif(null); ouvrir(id); }} />
    </div>);
  }
  if (vue === "detail" && detailId) {
    // La fiche a son propre bouton de retour (un seul bouton, au libellé de la liste)
    return (<div className="space-y-3">
      <DetailDemande {...contexte} id={detailId} online={online} onRetour={() => setVue("liste")} libelleRetour={titreListe}
        onModifier={(d) => { setModif(d); setVue("nouvelle"); window.scrollTo(0, 0); }} />
    </div>);
  }
  const GROUPES = { attente: ["attente"], a_payer: ["a_payer", "paiement_partiel"], payees: ["paye_attente", "justifiee"] };
  const compte = (g) => mes.filter((d) => GROUPES[g].includes(etatDe(d))).length;
  const engage = mes.filter((d) => !["refuse", "annule"].includes(etatDe(d))).reduce((t, d) => t + (totalDemande(d) || 0), 0);
  const liste = [...mes]
    .filter((d) => !filtre || GROUPES[filtre].includes(etatDe(d)))
    .filter((d) => !q.trim() || correspondRecherche({ libelle: `${d.num || ""} ${d.objet || ""}`, detail: [d.benef, d.fournisseur, d.site, d.posteHse, d.typeNom, d.demandeur?.nom].join(" ") }, q))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const hse = /^hse/i.test(serviceImpose);
  return (
    <div className="space-y-3">
      {peutCreer && (
        <button onClick={() => { setModif(null); setVue("nouvelle"); }} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">
          <Plus className="w-5 h-5" /> Nouvelle demande de paiement
        </button>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile libelle="En attente" valeur={compte("attente")} sous="de validation" Icone={Hourglass} teinte="ambre" actif={filtre === "attente"} onClick={() => setFiltre(filtre === "attente" ? "" : "attente")} />
        <Tuile libelle="À payer" valeur={compte("a_payer")} sous="validées" Icone={Wallet} teinte="bleu" actif={filtre === "a_payer"} onClick={() => setFiltre(filtre === "a_payer" ? "" : "a_payer")} />
        <Tuile libelle="Payées" valeur={compte("payees")} sous="justifiées ou non" Icone={CheckCircle2} teinte="vert" actif={filtre === "payees"} onClick={() => setFiltre(filtre === "payees" ? "" : "payees")} />
        <Tuile libelle="Montant engagé" valeur={fcfa(engage)} sous="hors rejets et annulations" Icone={Banknote} teinte="orange" />
      </div>
      {avant?.(mes)}
      <Carte titre={`${titreListe} (${liste.length})`} Icone={ListChecks} classe={TEINTE.bleu}>
        <p className="text-xs text-slate-500">Elles arrivent directement dans la Caisse au service « {libelleService} » (même numéro, même circuit de validation) : rien à ressaisir.</p>
        {mes.length > 0 && <Recherche value={q} onChange={setQ} placeholder="Rechercher (n°, objet, bénéficiaire, site…)" />}
        {filtre && <button onClick={() => setFiltre("")} className="text-xs font-bold text-ls-blue-700 underline">Afficher toutes les demandes</button>}
        <Tableau lignes={liste} cle={(d) => d.id} vide="Aucune demande pour le moment." largeurMin={tout ? 640 : 520} onLigne={(d) => ouvrir(d.id)}
          colonnes={[
            { titre: "N° · date", rendu: (d) => <><b className="font-mono text-xs">{d.num || "—"}</b><div className="text-[11px] text-slate-500">{jour(d.date)}</div></> },
            { titre: hse ? "Poste HSE" : "Nature", rendu: (d) => <div className="flex items-start gap-2"><span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${hse ? TEINTE.sarcelle : TEINTE.violet}`}>{hse ? <ShieldCheck className="w-4 h-4" /> : <Briefcase className="w-4 h-4" />}</span><div className="min-w-0"><b className="font-semibold">{hse ? (d.posteHse || <i className="text-slate-400 font-normal">non précisé</i>) : (d.typeNom || d.type)}</b><div className="text-[11px] text-slate-500">{d.objet || d.benef || ""}</div></div></div> },
            ...(tout ? [{ titre: "Demandeur · site", rendu: (d) => <>{d.demandeur?.nom || "—"}<div className="text-[11px] text-slate-500">{d.site}</div></> }] : []),
            { titre: "Montant", classe: "text-right", rendu: (d) => <b>{fcfa(totalDemande(d))}</b> },
            { titre: "État", rendu: (d) => <EtiquetteEtat d={d} complet={false} /> },
          ]} />
      </Carte>
    </div>
  );
}
