// =============================================================
// Module Caisse : demandes de dépenses, circuit de validation, paiement, reçu.
// Règles métier : functions/shared/caisse/ (mêmes fonctions que le serveur).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, Clock, Download, Plus, ListChecks, Settings, CircleDot, User, Banknote,
  Check, Receipt, Camera, Loader2, WifiOff, Wallet,
} from "lucide-react";
import Logo from "../Logo";
import { suivreUtilisateurs, suivreSitesAjoutes } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  STATUTS, formatF, formatDate, aujourdhui, moisDe, decalerMois, libelleMois, norm, typeDe, peutVoirSolde, soldeBas,
  etapeCourante, peutValider, peutPayer,
} from "../../functions/shared/caisse/index.js";
import { suivreConfigCaisse, suivreDemandesDuMois, suivreDemandesEnAttente, suivrePersonnel, suivreSolde, suivreMouvements } from "./caisse-service";
import { IconeType, BadgeStatut, COULEURS_STATUT, PointStatut, nomsDesRoles, classeChamp, telechargerCsv, formatDateHeure } from "./ui";
import NouvelleDemande from "./NouvelleDemande";
import DetailDemande from "./DetailDemande";
import Parametres from "./Parametres";
import Solde, { AlerteSolde } from "./Solde";

export default function CaisseApp({ session, onMenu, onToast }) {
  const [configBase, setConfigBase] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const config = useMemo(() => configBase && { ...configBase, sites: tousLesSites(sitesAjoutes) }, [configBase, sitesAjoutes]);
  const [mois, setMois] = useState(moisDe(aujourdhui()));
  const [duMois, setDuMois] = useState(null);
  const [enAttente, setEnAttente] = useState([]);
  const [erreurLecture, setErreurLecture] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  const [vue, setVue] = useState("liste");
  const [detailId, setDetailId] = useState(null);
  const [modif, setModif] = useState(null);
  const [filtre, setFiltre] = useState({ statut: "tous", site: "", q: "" });
  const [online, setOnline] = useState(navigator.onLine);

  const utilisateur = useMemo(() => ({
    uid: session.uid, nom: session.nom, roles: session.roleCaisse ? [session.roleCaisse] : [], support: !!session.support,
  }), [session.uid, session.nom, session.roleCaisse, session.support]);

  // Solde de la caisse : RAF et DG (et support) uniquement — les règles Firestore refusent les autres
  const voitSolde = peutVoirSolde(utilisateur);
  const [solde, setSolde] = useState(undefined);
  const [mouvements, setMouvements] = useState([]);
  useEffect(() => (voitSolde ? suivreSolde(setSolde) : undefined), [voitSolde]);
  useEffect(() => (voitSolde ? suivreMouvements(setMouvements) : undefined), [voitSolde]);

  useEffect(() => suivreConfigCaisse(setConfigBase), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);

  // Personnes proposées dans les listes : personnel de la paie + comptes absents de cette liste
  const personnes = useMemo(() => {
    const liste = (personnel?.personnel || []).map((p) => ({ nom: p.nom, categorie: p.categorie || "AUTRES", poste: p.poste || "", site: p.site || "" }));
    const connus = new Set(liste.map((p) => norm(p.nom)));
    utilisateurs.filter((u) => u.actif !== false && !connus.has(norm(u.nom)))
      .forEach((u) => liste.push({ nom: u.nom, categorie: u.categorie || "AUTRES", poste: u.poste || "", site: u.site || "" }));
    return liste.sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, utilisateurs]);
  useEffect(() => suivreDemandesEnAttente(setEnAttente, setErreurLecture), []);
  useEffect(() => {
    setDuMois(null);
    return suivreDemandesDuMois(mois, setDuMois, setErreurLecture);
  }, [mois]);
  useEffect(() => {
    const maj = () => setOnline(navigator.onLine);
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  // Toutes les demandes chargées (mois affiché + en attente de tous les mois)
  const toutes = useMemo(() => {
    const m = new Map();
    enAttente.forEach((d) => m.set(d.id, d));
    (duMois || []).forEach((d) => m.set(d.id, d));
    return [...m.values()];
  }, [duMois, enAttente]);

  const ouvrir = (id) => { setDetailId(id); setVue("detail"); window.scrollTo(0, 0); };
  const aller = (v) => { setVue(v); if (v !== "nouvelle") setModif(null); window.scrollTo(0, 0); };

  if (!config) {
    return (
      <div className="min-h-screen bg-ls-blue-700 flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-ls-orange-500 animate-spin" />
      </div>
    );
  }

  const estDG = utilisateur.roles.includes("DG");
  const contexte = { config, utilisateur, utilisateurs, personnes, toutes, onToast };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white flex items-center justify-center shadow-md shrink-0 p-1">
              <Logo size={32} />
            </div>
            <div className="min-w-0">
              <div className="font-black text-base tracking-tight leading-tight">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
              <div className="text-ls-orange-300 text-[10px] font-mono tracking-widest leading-tight">CAISSE · DÉPENSES</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {voitSolde && solde && (
              <button onClick={() => aller("solde")} title="Solde de la caisse"
                className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-black border ${
                  soldeBas(solde.montant, config.seuilSolde) ? "bg-red-600 border-red-400 text-white" : "bg-ls-blue-800 border-ls-blue-500 text-ls-orange-200"}`}>
                <Wallet className="w-4 h-4" /> <span className="hidden sm:inline">{formatF(solde.montant)}</span>
              </button>
            )}
            {voitSolde && solde === null && (
              <button onClick={() => aller("solde")} title="Solde de la caisse"
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-black border bg-ls-blue-800 border-ls-blue-500 text-ls-orange-200">
                <Wallet className="w-4 h-4" />
              </button>
            )}
            {!online && (
              <span className="flex items-center gap-1 px-2 py-1 rounded-md bg-ls-orange-700/40 text-ls-orange-100 text-xs font-bold">
                <WifiOff className="w-3 h-3" /> Hors-ligne
              </span>
            )}
            <button onClick={onMenu} title="Mon compte"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ls-blue-800 hover:bg-ls-blue-900 text-sm border border-ls-blue-500 max-w-[45vw]">
              <User className="w-4 h-4 text-ls-orange-400 shrink-0" />
              <span className="truncate">{session.nom}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {voitSolde && vue !== "solde" && <AlerteSolde solde={solde} seuil={config.seuilSolde} onOuvrir={() => aller("solde")} />}
        {erreurLecture && (
          <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800">
            Lecture des demandes impossible ({erreurLecture.code || "erreur"}). Vérifiez votre connexion ou demandez à la Direction de vérifier votre rôle Caisse.
          </div>
        )}
        {vue === "liste" && (
          <ListeDemandes {...contexte} mois={mois} setMois={setMois} duMois={duMois} filtre={filtre} setFiltre={setFiltre}
            onOuvrir={ouvrir} onNouvelle={() => aller("nouvelle")} />
        )}
        {vue === "nouvelle" && (
          <NouvelleDemande {...contexte} key={modif?.id || "nouvelle"} modif={modif} online={online}
            onAnnuler={() => (modif ? ouvrir(modif.id) : aller("liste"))}
            onEnvoyee={(id) => { setModif(null); ouvrir(id); }} />
        )}
        {vue === "detail" && detailId && (
          <DetailDemande {...contexte} id={detailId} online={online}
            onRetour={() => aller("liste")}
            onModifier={(d) => { setModif(d); setVue("nouvelle"); window.scrollTo(0, 0); }} />
        )}
        {vue === "solde" && voitSolde && (
          <Solde solde={solde} mouvements={mouvements} config={config} onToast={onToast} onRetour={() => aller("liste")} />
        )}
        {vue === "pneus" && (
          <div className="bg-white rounded-2xl border-2 border-slate-200 p-6 text-center space-y-2">
            <CircleDot className="w-10 h-10 text-ls-orange-500 mx-auto" />
            <h2 className="font-black text-ls-blue-700">Pneus</h2>
            <p className="text-sm text-slate-600">Réception des lots et envois vers les sites : prochaine étape du module Caisse.</p>
          </div>
        )}
        {vue === "param" && <Parametres {...contexte} personnel={personnel} sitesAjoutes={sitesAjoutes} lectureSeule={!estDG && !session.support} />}
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t-2 border-slate-200">
        <div className="max-w-3xl mx-auto grid grid-cols-4">
          <BoutonNav actif={vue === "liste" || vue === "detail"} onClick={() => aller("liste")} icone={ListChecks} label="Demandes" />
          <button onClick={() => { setModif(null); aller("nouvelle"); }}
            className="flex flex-col items-center justify-center py-1.5">
            <span className={`w-11 h-11 -mt-5 rounded-full flex items-center justify-center shadow-lg border-4 border-white ${vue === "nouvelle" ? "bg-ls-orange-600" : "bg-ls-orange-500"}`}>
              <Plus className="w-6 h-6 text-white" />
            </span>
            <span className={`text-[11px] font-bold ${vue === "nouvelle" ? "text-ls-orange-600" : "text-slate-500"}`}>Nouvelle</span>
          </button>
          <BoutonNav actif={vue === "pneus"} onClick={() => aller("pneus")} icone={CircleDot} label="Pneus" />
          <BoutonNav actif={vue === "param"} onClick={() => aller("param")} icone={Settings} label="Paramètres" />
        </div>
      </nav>
    </div>
  );
}

function BoutonNav({ actif, onClick, icone: I, label }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] ${actif ? "text-ls-blue-700" : "text-slate-500"}`}>
      <I className="w-5 h-5" />
      <span className="text-[11px] font-bold">{label}</span>
    </button>
  );
}

/** Carte d'une demande dans les listes */
function CarteDemande({ d, config, utilisateurs, onOuvrir }) {
  const t = typeDe(d.type, config);
  const e = etapeCourante(d);
  return (
    <button onClick={() => onOuvrir(d.id)}
      className={`w-full text-left bg-white rounded-xl border-2 border-slate-200 border-l-4 ${COULEURS_STATUT[d.statut]?.bord || ""} p-3 flex gap-3 hover:border-ls-blue-300`}>
      <div className="w-9 h-9 rounded-lg bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0">
        <IconeType nom={t.icon} />
      </div>
      <div className="flex-1 min-w-0 space-y-0.5">
        <div className="text-[11px] font-mono text-slate-500 truncate">{d.num} · {formatDate(d.date)} · {d.typeNom || t.nom}</div>
        <div className="font-bold text-slate-900 text-sm leading-snug">{d.objet}</div>
        <div className="text-xs text-slate-600 truncate">{d.site} · {d.benef}{d.camion ? ` · ${d.camion}` : ""}</div>
        {e && (
          <div className="text-xs text-orange-700 flex items-start gap-1">
            <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0" /> <span>{e.label} — {nomsDesRoles(e, utilisateurs)}</span>
          </div>
        )}
        {d.statut === "refuse" && d.refus && <div className="text-xs text-red-700">Motif : {d.refus.motif}</div>}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {d.statut === "valide" && (d.paiement
            ? <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700"><Check className="w-3 h-3" /> Payé</span>
            : <span className="inline-flex items-center gap-1 text-[11px] font-bold text-ls-blue-700"><Banknote className="w-3 h-3" /> À payer</span>)}
          {d.recu && <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700"><Receipt className="w-3 h-3" /> Reçu</span>}
          {d.photos?.length > 0 && <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Camera className="w-3 h-3" /> {d.photos.length}</span>}
        </div>
      </div>
      <div className="text-right shrink-0 space-y-1">
        <div className="font-black text-sm text-slate-900 whitespace-nowrap">{formatF(d.total)}</div>
        <BadgeStatut statut={d.statut} />
      </div>
    </button>
  );
}

function ListeDemandes({ config, utilisateur, utilisateurs, toutes, mois, setMois, duMois, filtre, setFiltre, onOuvrir, onNouvelle }) {
  const liste = duMois || [];
  const somme = (s) => liste.filter((d) => d.statut === s).reduce((a, d) => a + (d.total || 0), 0);
  const nombre = (s) => liste.filter((d) => d.statut === s).length;
  const paye = liste.filter((d) => d.statut === "valide" && d.paiement).reduce((a, d) => a + (d.total || 0), 0);
  const aPayer = toutes.filter((d) => peutPayer(d, utilisateur)).length;
  const aValider = toutes.filter((d) => peutValider(d, utilisateur, config)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  let items = filtre.statut === "tous"
    ? toutes.filter((d) => d.mois === mois || d.statut === "attente")
    : toutes.filter((d) => d.statut === filtre.statut && (filtre.statut === "attente" || d.mois === mois));
  if (filtre.site) items = items.filter((d) => (d.sites || [d.site]).includes(filtre.site));
  if (filtre.q) {
    const q = norm(filtre.q);
    items = items.filter((d) => norm([d.num, d.objet, d.benef, d.site, d.camion, d.typeNom, d.demandeur?.nom, d.executantNom, ...(d.beneficiaires || [])].join(" ")).includes(q));
  }
  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const filtrer = (statut) => setFiltre((f) => ({ ...f, statut: f.statut === statut && statut !== "tous" ? "tous" : statut }));

  const exporter = () => {
    const signataire = (x) => x?.by?.nom || "";
    const lignes = [["N°", "Date", "Statut", "Nature", "Service", "Site", "Poste (tableau de bord)", "Libellé / Motif", "Camion",
      "Bénéficiaire", "N° Wave", "Montant (FCFA)", "Frais transfert (FCFA)", "Total (FCFA)", "Mode paiement", "Référence paiement",
      "Justificatif (photo)", "Payeur", "Validé par", "Palier", "Demandeur", "Date paiement", "Fournisseur", "Modèle véhicule", "Cause", "Observations", "Bénéficiaires rations"]];
    [...liste].sort((a, b) => (a.num || "").localeCompare(b.num || "")).forEach((d) => lignes.push([
      d.num, formatDate(d.date), STATUTS[d.statut], d.typeNom, d.service, d.site, d.poste || "", d.objet, d.camion || "",
      d.benef, d.wave || (d.groupe || []).map((p) => `${p.nom} : ${p.wave || "—"} (${p.montant})`).join(" | "), d.montant, d.frais, d.total, d.paiement ? d.paiement.mode : d.mode, d.paiement ? d.paiement.ref : "",
      d.recu || d.photos?.length ? "Oui" : "Non", signataire(d.paiement),
      (d.circuit || []).filter((s) => s.fait).map((s) => signataire(s.fait)).join(" + "), d.palier || "", d.demandeur?.nom || "",
      d.paiement ? formatDateHeure(d.paiement.at) : "", d.fournisseur || "", d.modele || "", d.cause || "",
      (d.obs || "") + (d.refus ? ` | Refus : ${d.refus.motif}` : ""),
      (d.beneficiaires || []).join(" + "),
    ]));
    telechargerCsv(`caisse_LS_${mois}.csv`, lignes);
  };

  const Tuile = ({ statut, label }) => (
    <button onClick={() => filtrer(statut)}
      className={`rounded-xl p-2.5 text-left border-2 ${filtre.statut === statut ? "border-ls-blue-600 ring-2 ring-ls-blue-200" : "border-transparent"} ${COULEURS_STATUT[statut].bandeau}`}>
      <div className="text-[11px] font-bold uppercase">{label}</div>
      <div className="text-2xl font-black leading-tight">{nombre(statut)}</div>
      <div className="text-[11px] font-bold whitespace-nowrap">{formatF(somme(statut))}</div>
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-white rounded-xl border-2 border-slate-200 p-1.5">
        <button onClick={() => setMois(decalerMois(mois, -1))} aria-label="Mois précédent" className="p-2 rounded-lg hover:bg-slate-100"><ChevronLeft className="w-5 h-5" /></button>
        <div className="font-black text-ls-blue-700 capitalize">{libelleMois(mois)}</div>
        <button onClick={() => setMois(decalerMois(mois, 1))} aria-label="Mois suivant" className="p-2 rounded-lg hover:bg-slate-100"><ChevronRight className="w-5 h-5" /></button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Tuile statut="attente" label="En attente" />
        <Tuile statut="valide" label="Validées" />
        <Tuile statut="refuse" label="Refusées" />
      </div>
      <p className="text-xs text-slate-600">
        Payé ce mois : <b>{formatF(paye)}</b> sur {formatF(somme("valide"))} validés
        {aPayer > 0 && <> · <b className="text-ls-blue-700">{aPayer} à payer</b></>}
      </p>

      {aValider.length > 0 && (
        <div className="rounded-2xl border-2 border-ls-orange-300 bg-ls-orange-50 p-3 space-y-2">
          <div className="flex items-center gap-2 font-black text-ls-orange-800 text-sm"><Clock className="w-4 h-4" /> À valider par vous ({aValider.length})</div>
          {aValider.slice(0, 6).map((d) => <CarteDemande key={d.id} d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />)}
          {aValider.length > 6 && <p className="text-xs text-ls-orange-800">… et {aValider.length - 6} autre(s) plus bas.</p>}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[["tous", "Toutes"], ["attente", "Attente"], ["valide", "Validées"], ["refuse", "Refusées"], ["annule", "Annulées"]].map(([s, l]) => (
            <button key={s} onClick={() => setFiltre((f) => ({ ...f, statut: s }))}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border-2 ${filtre.statut === s ? "bg-ls-blue-700 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>
              {s !== "tous" && <PointStatut statut={s} />} {l}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input type="search" value={filtre.q} onChange={(e) => setFiltre((f) => ({ ...f, q: e.target.value }))}
            placeholder="Rechercher (n°, objet, bénéficiaire, camion…)" className={classeChamp} />
          <select value={filtre.site} onChange={(e) => setFiltre((f) => ({ ...f, site: e.target.value }))} className={classeChamp} aria-label="Site">
            <option value="">Tous les sites</option>
            {config.sites.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {duMois === null ? (
        <div className="text-center py-10 text-slate-500"><Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />Chargement des demandes…</div>
      ) : !items.length ? (
        <div className="text-center py-10 text-slate-500 space-y-2">
          <p><b>Aucune demande</b> pour {libelleMois(mois)}{filtre.statut !== "tous" || filtre.site || filtre.q ? " avec ces filtres" : ""}.</p>
          <button onClick={onNouvelle} className="px-4 py-2 rounded-lg bg-ls-orange-500 text-white font-bold text-sm">+ Nouvelle demande</button>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((d) => <CarteDemande key={d.id} d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />)}
        </div>
      )}

      <button onClick={exporter} disabled={!liste.length}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border-2 border-slate-300 bg-white text-slate-700 font-bold text-sm disabled:opacity-50">
        <Download className="w-4 h-4" /> Exporter le mois (CSV)
      </button>
    </div>
  );
}
