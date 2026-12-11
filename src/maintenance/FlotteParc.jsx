// =============================================================
// Flotte : camions et engins (v184, demande du 04/11/2026) — registre du parc consultable par tous, géré par les
// superviseurs, responsables et coordinateurs des Opérations, le responsable Maintenance, la Direction et le support :
// ajouter, modifier (dont nouvelle immatriculation), retirer avec motif, restaurer. Écritures : functions/parc-registre.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { ChevronLeft, Plus, Search, X, Truck, MapPin, Gauge, Pencil, Trash2, Undo2, LogOut } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau, BoutonRetour } from "../habillage";
import { db } from "../firebase";
import Select from "../Select";
import Tableau, { Pastille } from "../Tableau";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure } from "../caisse/ui";
import { messageErreur } from "../session";
import { REGISTRE, FAMILLES, surChangementParc } from "../data/parc";
import { peutGererParc, peutSortirDuSite, COMPTEURS } from "../../functions/shared/maintenance/registre.js";
import { correspondRecherche } from "../../functions/shared/caisse/index.js";
import { cleMateriel, ETATS } from "../../functions/shared/maintenance/etats.js";
import { suivreParc, commandeMnt } from "./maintenance-service";

const familleDe = (id) => FAMILLES.find((f) => f.id === id)?.label || id || "—";
const VIDE = { id: "", famille: "", marque: "", compteur: "km", alias: "", attelage: "" };

export function FlotteParc({ session, cfgOps, onBack, onToast }) {
  const [, setVersion] = useState(0);
  useEffect(() => surChangementParc(() => setVersion((v) => v + 1)), []);
  const [journal, setJournal] = useState([]);
  useEffect(() => onSnapshot(doc(db, "mnt_config", "parc"), (s) => setJournal(s.data()?.journal || []), () => setJournal([])), []);
  const [etats, setEtats] = useState([]);
  useEffect(() => suivreParc(setEtats), []);
  const etatDe = useMemo(() => new Map(etats.map((m) => [m.cle, m])), [etats]);
  const gere = peutGererParc(session, cfgOps);
  const sortSite = peutSortirDuSite(session, cfgOps);

  const [recherche, setRecherche] = useState("");
  const [famille, setFamille] = useState("");
  const [voir, setVoir] = useState("service");
  const [fiche, setFiche] = useState(null);
  const [edition, setEdition] = useState(null);
  const [action, setAction] = useState(null);
  const [enCours, setEnCours] = useState(false);

  const lignes = REGISTRE.filter((e) => (voir === "retires" ? e.retire : !e.retire) && (!famille || e.famille === famille)
    && (!recherche.trim() || correspondRecherche([e.id, e.marque, ...(e.alias || []), familleDe(e.famille)].join(" "), recherche)));
  const enService = REGISTRE.filter((e) => !e.retire).length;
  const retires = REGISTRE.length - enService;
  const ouverte = fiche ? REGISTRE.find((e) => e.cle === fiche) : null;

  const lancer = async (type, data, message) => {
    setEnCours(true);
    try { await commandeMnt(type, data); onToast("✅ " + message); return true; }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
    finally { setEnCours(false); }
  };
  const enregistrer = async () => {
    const { cle, motif, ...f } = edition;
    if (await lancer("enregistrerEnginParc", { cle, motif, fiche: f }, cle ? `${f.id} modifié` : `${f.id.toUpperCase()} ajouté à la flotte`)) setEdition(null);
  };
  const agir = async () => {
    if (action.type === "sortir") {
      const ok = await lancer("sortirMaterielDuSite", { immat: action.e.id, motif: action.motif }, `${action.e.id} sorti de ${action.site}`);
      if (ok) { setAction(null); setFiche(null); }
      return;
    }
    const ok = await lancer(action.type === "retirer" ? "retirerEnginParc" : "restaurerEnginParc", { cle: action.e.cle, motif: action.motif },
      action.type === "retirer" ? `${action.e.id} retiré de la flotte` : `${action.e.id} remis dans la flotte`);
    if (ok) { setAction(null); setFiche(null); }
  };

  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={Truck} titre="Flotte : camions et engins" sousTitre={gere ? "Ajouter, modifier, retirer un matériel" : "Consultation du registre du parc"} />
      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="En service" valeur={enService} accent onClick={() => setVoir("service")} />
          <ChiffreBandeau libelle="Retirés" valeur={retires} onClick={() => setVoir("retires")} />
          <ChiffreBandeau libelle="Affichés" valeur={lignes.length} />
        </div>
      </Bandeau>
      <Carte titre={`Flotte : camions et engins (${enService} en service)`}>
        <p className="text-xs text-slate-600">
          {gere ? "Ajoutez, modifiez ou retirez un camion ou un engin. Un matériel retiré garde ses saisies et son historique ; il peut être remis dans la flotte."
            : "Consultation. L'ajout, la modification et le retrait sont réservés aux superviseurs, aux responsables des opérations, au responsable Maintenance et à la Direction."}
        </p>
        {gere && (
          <button onClick={() => setEdition({ ...VIDE })} className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">
            <Plus className="w-4 h-4" /> Ajouter un camion ou un engin
          </button>
        )}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher une immatriculation, une marque…"
            aria-label="Rechercher un matériel" className={`${classeChamp} pl-9 pr-9`} />
          {recherche && <button onClick={() => setRecherche("")} aria-label="Effacer la recherche" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-4 h-4" /></button>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select value={famille} onChange={(e) => setFamille(e.target.value)} className={classeChamp} aria-label="Famille">
            <option value="">Toutes les familles</option>
            {FAMILLES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </Select>
          <Select value={voir} onChange={(e) => setVoir(e.target.value)} className={classeChamp} aria-label="Matériels affichés">
            <option value="service">En service ({enService})</option>
            <option value="retires">Retirés ({retires})</option>
          </Select>
        </div>
        <Tableau lignes={lignes} cle={(e) => e.cle} onLigne={(e) => setFiche(e.cle)} largeurMin={560} vide="Aucun matériel ne correspond."
          colonnes={[
            { titre: "Immatriculation", rendu: (e) => <span className="font-mono text-xs font-bold">{e.id}</span> },
            { titre: "Famille", rendu: (e) => familleDe(e.famille) },
            { titre: "Marque et modèle", rendu: (e) => e.marque || "—" },
            { titre: "Compteur", rendu: (e) => (e.compteur ? COMPTEURS[e.compteur] : "—") },
            { titre: "Site", rendu: (e) => etatDe.get(cleMateriel(e.id))?.site || "—" },
            { titre: "", rendu: (e) => (e.retire ? <Pastille classe="bg-slate-200 text-slate-700">Retiré</Pastille>
              : e.origine === "ajout" ? <Pastille classe="bg-emerald-100 text-emerald-800">Ajouté</Pastille> : e.modifie ? <Pastille classe="bg-amber-100 text-amber-800">Modifié</Pastille> : null) },
          ]} />
      </Carte>

      {journal.length > 0 && (
        <Carte titre="Derniers changements de la flotte">
          <ul className="space-y-1.5 text-xs border-l-2 border-ls-blue-100 ml-1.5 pl-3">
            {journal.slice(0, 15).map((j, i) => (
              <li key={i} className="relative pb-1"><span className={`absolute -left-[17px] top-1 w-2 h-2 rounded-full ${j.action === "retrait" ? "bg-red-500" : j.action === "ajout" ? "bg-emerald-500" : "bg-ls-blue-500"}`} />
                <b>{formatDateHeure(j.at)}</b> · {j.par?.nom} · {({ ajout: "ajout", modification: "modification", retrait: "retrait", restauration: "remise dans la flotte", sortie_site: "sortie du site" })[j.action] || j.action} de <b className="font-mono">{j.materiel}</b>
                {j.details?.length > 0 && <span className="block text-slate-600">{j.details.join(" · ")}</span>}
                {j.motif && <span className="block text-slate-600">Motif : {j.motif}</span>}
              </li>
            ))}
          </ul>
        </Carte>
      )}

      {ouverte && !edition && !action && (
        <Fenetre titre={ouverte.id} onClose={() => setFiche(null)}>
          <div className="space-y-1.5 text-sm">
            <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 p-3 text-white shadow-sm">
              <span className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
              <div className="min-w-0">
                <div className="font-black leading-tight mot-entier">{ouverte.marque || "—"}</div>
                <div className="flex flex-wrap gap-1 mt-0.5 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded-full bg-white/15">{familleDe(ouverte.famille)}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/15 inline-flex items-center gap-1"><Gauge className="w-3 h-3" />{ouverte.compteur ? COMPTEURS[ouverte.compteur] : "sans compteur"}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/15 inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{etatDe.get(cleMateriel(ouverte.id))?.site || "—"}</span>
                </div>
              </div>
            </div>
            {ouverte.attelage && <p><b>Attelage :</b> {ouverte.attelage}</p>}
            {(ouverte.alias || []).length > 0 && <p><b>Autres écritures :</b> {ouverte.alias.join(", ")}</p>}
            <p><b>Site (affectation des Opérations) :</b> {etatDe.get(cleMateriel(ouverte.id))?.site || "—"}</p>
            {sortSite && !ouverte.retire && etatDe.get(cleMateriel(ouverte.id))?.site && (
              <button onClick={() => setAction({ type: "sortir", e: ouverte, site: etatDe.get(cleMateriel(ouverte.id)).site, motif: "" })}
                className="mt-1 px-3 py-2 rounded-xl border-2 border-amber-300 bg-amber-50 text-amber-800 text-sm font-bold inline-flex items-center gap-1.5"><LogOut className="w-4 h-4" /> Sortir du site {etatDe.get(cleMateriel(ouverte.id)).site}</button>
            )}
            {etatDe.get(cleMateriel(ouverte.id))?.etat && <p className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2"><b>État Maintenance :</b> {ETATS[etatDe.get(cleMateriel(ouverte.id)).etat]?.nom}</p>}
            <p className="text-xs text-slate-500">{ouverte.origine === "ajout" ? `Ajouté par ${ouverte.ajoutePar?.nom || "—"}` : "Registre du parc d'origine"}</p>
            {ouverte.retire && <p className="rounded-xl bg-slate-100 border border-slate-200 p-2 text-xs">Retiré le {formatDateHeure(ouverte.retire.at)} par {ouverte.retire.par?.nom} : {ouverte.retire.motif}</p>}
          </div>
          {gere && (
            <div className="flex gap-2 flex-wrap pt-2">
              {!ouverte.retire && <button onClick={() => setEdition({ cle: ouverte.cle, id: ouverte.id, famille: ouverte.famille, marque: ouverte.marque || "", compteur: ouverte.compteur || "", alias: (ouverte.alias || []).join(", "), attelage: ouverte.attelage || "", motif: "" })}
                className="px-3 py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-sm"><Pencil className="w-4 h-4" /> Modifier</button>}
              {!ouverte.retire && <button onClick={() => setAction({ type: "retirer", e: ouverte, motif: "" })} className="px-3 py-2 rounded-xl border-2 border-red-200 bg-red-50 text-red-700 text-sm font-bold inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" /> Retirer de la flotte</button>}
              {ouverte.retire && <button onClick={() => setAction({ type: "restaurer", e: ouverte, motif: "" })} className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-sm"><Undo2 className="w-4 h-4" /> Remettre dans la flotte</button>}
            </div>
          )}
        </Fenetre>
      )}

      {edition && (
        <Fenetre titre={edition.cle ? `Modifier ${REGISTRE.find((e) => e.cle === edition.cle)?.id || ""}` : "Ajouter un camion ou un engin"} onClose={() => setEdition(null)}>
          <Champ label="Immatriculation (ou code provisoire, ex. LS-080)" requis>
            <input value={edition.id} onChange={(e) => setEdition({ ...edition, id: e.target.value.toUpperCase() })} className={classeChamp} />
          </Champ>
          {edition.cle && <p className="text-[11px] text-slate-500 -mt-1">Changer l'immatriculation garde l'ancienne comme autre écriture : les saisies passées restent rattachées.</p>}
          <Champ label="Famille" requis>
            <Select value={edition.famille} onChange={(e) => setEdition({ ...edition, famille: e.target.value })} className={classeChamp}>
              <option value="">Choisir…</option>
              {FAMILLES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </Select>
          </Champ>
          <Champ label="Marque et modèle" requis>
            <input value={edition.marque} onChange={(e) => setEdition({ ...edition, marque: e.target.value })} placeholder="ex. SINOTRUCK HOWO 8X4" className={classeChamp} />
          </Champ>
          {edition.famille !== "ATTELAGES" && (
            <Champ label="Compteur" requis>
              <Select value={edition.compteur} onChange={(e) => setEdition({ ...edition, compteur: e.target.value })} className={classeChamp}>
                <option value="">Choisir…</option>
                {Object.entries(COMPTEURS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </Select>
            </Champ>
          )}
          {edition.famille === "SEMI-REMORQUES" && (
            <Champ label="Attelage (immatriculation de la remorque)">
              <input value={edition.attelage} onChange={(e) => setEdition({ ...edition, attelage: e.target.value.toUpperCase() })} className={classeChamp} />
            </Champ>
          )}
          <Champ label="Autres écritures (plaque provisoire WW-CI…), séparées par des virgules">
            <input value={edition.alias} onChange={(e) => setEdition({ ...edition, alias: e.target.value.toUpperCase() })} className={classeChamp} />
          </Champ>
          {edition.cle && (
            <Champ label="Motif de la modification" requis>
              <input value={edition.motif} onChange={(e) => setEdition({ ...edition, motif: e.target.value })} placeholder="ex. immatriculation définitive reçue" className={classeChamp} />
            </Champ>
          )}
          <button disabled={enCours || !edition.id.trim() || !edition.famille || !edition.marque.trim() || (edition.famille !== "ATTELAGES" && !edition.compteur) || (edition.cle && edition.motif.trim().length < 4)}
            onClick={enregistrer} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">
            {enCours ? "Enregistrement…" : edition.cle ? "Enregistrer la modification" : "Ajouter à la flotte"}
          </button>
        </Fenetre>
      )}

      {action && (
        <Fenetre titre={action.type === "sortir" ? `Sortir ${action.e.id} de ${action.site}` : action.type === "retirer" ? `Retirer ${action.e.id} de la flotte` : `Remettre ${action.e.id} dans la flotte`} onClose={() => setAction(null)}>
          <p className="text-sm text-slate-700">
            {action.type === "sortir" ? `Le matériel reste dans la flotte mais passe « Non affecté » : il ne compte plus dans le parc ni dans les immobilisations de ${action.site}. Son état, ses pannes et son historique restent. Un matériel affecté à ce site dans les Opérations se sort par Opérations > Affectations (refusé ici).`
              : action.type === "retirer"
              ? "Le matériel disparaît des listes de choix (saisies, demandes, convois). Ses saisies, tickets et son historique restent consultables. Un matériel encore affecté à un site dans les Opérations ne peut pas être retiré."
              : "Le matériel revient dans les listes de choix, avec l'état « à confirmer »."}
          </p>
          <Champ label="Motif" requis>
            <input value={action.motif} onChange={(e) => setAction({ ...action, motif: e.target.value })}
              placeholder={action.type === "sortir" ? "ex. pas sur ce site, rattaché par erreur à une panne" : action.type === "retirer" ? "ex. vendu, réformé, fin de sous-traitance, saisi par erreur" : "ex. retour sur le parc"} className={classeChamp} />
          </Champ>
          <button disabled={enCours || action.motif.trim().length < 4} onClick={agir}
            className={`w-full py-3.5 rounded-xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none disabled:shadow-none ${action.type === "sortir" ? "bg-gradient-to-r from-amber-500 to-amber-400" : action.type === "retirer" ? "bg-gradient-to-r from-red-600 to-red-500" : "bg-gradient-to-r from-emerald-600 to-emerald-500"}`}>
            {enCours ? "Enregistrement…" : action.type === "sortir" ? "Sortir du site" : action.type === "retirer" ? "Retirer de la flotte" : "Remettre dans la flotte"}
          </button>
        </Fenetre>
      )}
    </div>
  );
}
