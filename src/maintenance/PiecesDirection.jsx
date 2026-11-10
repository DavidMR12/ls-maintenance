// =============================================================
// Lot P4 — vue Direction des pièces (spécification « Identification des pièces et rattachement aux tickets » du
// 19/10/2026, §12) : achats répétés (alertes du 3e achat, prise en charge), changements précoces (poses rapprochées,
// défaillances), immobilisations associées, coûts par matériel / site / ticket, alertes non traitées, réglages de la
// règle du 3e achat. Logique : functions/shared/maintenance/stock-pose.js, tickets.js, pieces.js.
// =============================================================
import React, { useEffect, useState } from "react";
import { ChevronLeft, Loader2, PackageSearch, Settings, SlidersHorizontal } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau } from "../habillage";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import Select from "../Select";
import Tableau from "../Tableau";
import FicheActivite from "../FicheActivite";
import { ficheDemandeAchat } from "../fiches";
import { FicheTicket } from "./Tickets";
import { messageErreur } from "../session";
import { Champ, Fenetre, classeChamp } from "../caisse/ui";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { PERIMETRES_ACHAT, fusionnerConfigAchats, ecartsOuverts, lignesARegulariser, ORIGINES, totalDemande } from "../../functions/shared/maintenance/pieces.js";
import { coutsPieces, changementsPrecoces } from "../../functions/shared/maintenance/stock-pose.js";
import { estTicket, numeroTicket, resumeTicket, dureeTicketHeures, piecesEtCoutsTicket, categorieAchat, ressembleEntretien, ORIGINES_ENTRETIEN } from "../../functions/shared/maintenance/tickets.js";
import { useDemandesPieces } from "./DemandesPieces";
import { commandeMnt } from "./maintenance-service";

const J = 86400000;
const jour = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : "");
const jourFiche = (ms) => (ms ? new Date(ms).toLocaleDateString("fr-FR") : "");
/** Fiche d'une alerte du 3e achat */
function ficheAlerte(a) {
  return {
    titre: `Achat répété — ${a.designation}`, sousTitre: `${a.rang}e achat · ${[a.immat, a.site].filter(Boolean).join(" · ")}`, rubrique: "ALERTE 3E ACHAT", nomFichier: `alerte-achat-${a.id}`,
    sections: [
      { titre: "Alerte", lignes: [["Date", jourFiche(a.at)], ["Pièce", a.designation], ["Référence", a.ref], ["Rang", `${a.rang}e achat`], ["Matériel", a.immat], ["Site", a.site],
        ["Prise en charge", a.traitee ? `${a.decision} — ${a.traiteePar?.nom || ""} le ${jourFiche(a.traiteeLe)}` : "À traiter par la Direction"]] },
      { titre: "Les achats", tableau: { head: ["Date", "Matériel", "Quantité", "Prix unitaire", "Fournisseur", "N°"], body: (a.achats || []).map((x) => [jourFiche(x.at), x.immat || "", x.quantite, formatF(x.pu), x.fournisseur || "", x.num]) } },
    ],
  };
}
/** Fiche d'un changement précoce */
function fichePrecoce(x) {
  return {
    titre: `Changement précoce — ${x.designation}`, sousTitre: `${x.immat} · pose du ${jourFiche(x.at)}`, rubrique: "CHANGEMENT PRÉCOCE", nomFichier: `precoce-${x.demande}-${x.ligne}`,
    sections: [
      { titre: "Pose", lignes: [["Pièce", x.designation], ["Matériel", x.immat], ["Posée le", jourFiche(x.at)], ["Demande", x.demande], ["Sous garantie", x.sousGarantie ? "Oui" : "Non"]] },
      { titre: "Constat", lignes: x.defaillanceSeule
        ? [["Défaillance le", x.defaillance?.date], ["Description", x.defaillance?.description], ["Retour fournisseur", x.defaillance?.retour ? "Oui" : ""], ["Réclamation", x.defaillance?.reclamation]]
        : [["Reposée après", `${x.jours} jour(s)`], ["Pose précédente", x.precedente?.datePose || jourFiche(x.precedente?.at)], ["Demande précédente", x.precedente?.demande]] },
    ],
  };
}

export function useConfigAchats() {
  const [c, setC] = useState(() => fusionnerConfigAchats(null));
  useEffect(() => onSnapshot(doc(db, "mnt_config", "achats"), (s) => setC(fusionnerConfigAchats(s.data())), () => {}), []);
  return c;
}
function useAlertesAchat() {
  const [l, setL] = useState([]);
  useEffect(() => onSnapshot(collection(db, "mnt_alertes_reachat"), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([])), []);
  return l;
}
export const accesVueDirectionPieces = (s) => !!s && (s.support || ["DG", "RAF", "TECH"].includes(s.roleCaisse) || s.roleMaintenance === "responsable");
const Bloc = ({ titre, children }) => <section className="space-y-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-4"><h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ls-blue-700"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />{titre}</h3>{children}</section>;

export function PiecesDirection({ session, entries = [], stock = [], sites = [], onBack, onToast }) {
  const demandes = useDemandesPieces();
  const alertes = useAlertesAchat();
  const cfg = useConfigAchats();
  const [periode, setPeriode] = useState(90);
  const [site, setSite] = useState("");
  const [traiter, setTraiter] = useState(null);
  const [reglages, setReglages] = useState(false);
  const [reclasser, setReclasser] = useState(null);
  const [vue, setVue] = useState(null); // fiche ouverte : { fiche } ou { ticket }
  const direction = session?.support || session?.roleCaisse === "DG";
  if (demandes === null) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const now = Date.now();
  const du = now - periode * J;
  const ds = demandes.filter((d) => !site || d.site === site);
  const es = entries.filter((e) => !site || e.site === site);
  const couts = coutsPieces(ds, es, { du, au: now });
  const precoces = changementsPrecoces(ds, { jours: cfg.joursPoseRapprochee }).filter((x) => x.at >= du);
  const tickets = es.filter(estTicket).map((t) => ({ t, r: resumeTicket(t) })).filter(({ r }) => r.at >= du);
  const aTraiter = alertes.filter((a) => !a.traitee && (!site || a.site === site)).sort((a, b) => b.at - a.at);
  const ecarts = ds.flatMap((d) => ecartsOuverts(d).map((x) => ({ d, x })));
  const incompletes = ds.filter((d) => d.incomplet && lignesARegulariser(d).length && !["annulee", "refusee", "cloturee"].includes(d.statut));
  const parTicket = new Map(entries.map((e) => [e.id, e]));
  // Entretien ≠ panne (04/11/2026) : achats encore rattachés à un ticket de panne qui semblent être de l'entretien
  const aReclasser = ds.filter((d) => (d.ticket?.id || d.lien) && !String(d.id).startsWith("pdr-") && !["annulee", "refusee"].includes(d.statut)
    && (ORIGINES_ENTRETIEN.includes(d.origine) || ressembleEntretien(d)) && (d.paiement?.at || d.soumiseLe || d.creeLe || 0) >= now - 365 * J)
    .sort((a, b) => (b.soumiseLe || b.creeLe || 0) - (a.soumiseLe || a.creeLe || 0));
  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto">
      <button onClick={onBack} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Accueil</button>
      <EnTetePage Icone={PackageSearch} titre="Pièces — vue Direction" sousTitre="Coûts, achats répétés, changements précoces et alertes"
        action={direction ? <button onClick={() => setReglages(true)} className="px-3 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 text-xs font-bold flex items-center gap-1 shrink-0"><Settings className="w-4 h-4" /> 3e achat</button> : null} />
      <p className="text-xs text-slate-500">Règle du 3e achat : {PERIMETRES_ACHAT[cfg.perimetre].toLowerCase()}, sur {cfg.mois} mois · pose rapprochée : moins de {cfg.joursPoseRapprochee} jours ou sous garantie.</p>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ls-blue-700"><SlidersHorizontal className="w-4 h-4 text-ls-orange-500" /> Période et site</div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={periode} onChange={(e) => setPeriode(Number(e.target.value))} className={classeChamp} recherche={false}>{[[30, "30 derniers jours"], [90, "3 derniers mois"], [365, "12 derniers mois"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}><option value="">Tous les sites</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
      </div>
      </div>
      <Bandeau>
        <ChiffreBandeau libelle="Coût des pièces" valeur={formatF(couts.total)} accent />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <ChiffreBandeau libelle="dont pannes / réparations" valeur={formatF(couts.parCategorie.panne)} />
          <ChiffreBandeau libelle="dont entretien préventif" valeur={formatF(couts.parCategorie.entretien)} />
          <ChiffreBandeau libelle="dont stock, consommables, autres" valeur={formatF(couts.parCategorie.autre)} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="3e achats à traiter" valeur={aTraiter.length} alerte={aTraiter.length > 0} />
          <ChiffreBandeau libelle="Changements précoces" valeur={precoces.length} alerte={precoces.length > 0} />
          <ChiffreBandeau libelle="Alertes non traitées" valeur={aTraiter.length + ecarts.length + incompletes.length} alerte={aTraiter.length + ecarts.length + incompletes.length > 0} />
        </div>
      </Bandeau>

      <Bloc titre={`Achats d'entretien rattachés à un ticket de panne — à vérifier (${aReclasser.length})`}>
        <p className="text-[11px] text-slate-500">Origine « Entretien / Préventif », ou pièces d'entretien (vidange, filtres, huile, graissage…) sur un ticket de panne. Un achat reclassé en entretien sort du coût des pannes ; rien n'est reclassé automatiquement.</p>
        <Tableau lignes={aReclasser.slice(0, 100)} cle={(d) => d.id} vide="Aucun achat d'entretien rattaché à une panne." largeurMin={680} onLigne={(d) => setVue({ fiche: ficheDemandeAchat(d) })}
          colonnes={[
            { titre: "Demande", rendu: (d) => <><b className="font-mono text-xs">{d.num || d.id}</b><div className="text-[11px] text-slate-500">{jour(d.soumiseLe || d.creeLe)}</div></> },
            { titre: "Matériel / site", rendu: (d) => [d.immat, d.site].filter(Boolean).join(" · ") },
            { titre: "Pièces", rendu: (d) => <span className="text-xs">{(d.lignes || []).map((l) => l.designation).filter(Boolean).slice(0, 3).join(", ")}{d.motif ? ` — ${d.motif}` : ""}</span> },
            { titre: "Lien actuel", rendu: (d) => <span className="text-xs">{d.ticket?.numero ? `Ticket ${d.ticket.numero}` : "Ticket"} · {ORIGINES[d.origine] || "origine ?"}{categorieAchat(d) === "entretien" ? " (déjà compté en entretien)" : ""}</span> },
            { titre: "Montant", classe: "text-right", rendu: (d) => formatF(totalDemande(d)) },
            { titre: "", rendu: (d) => <button onClick={(e) => { e.stopPropagation(); setReclasser(d); }} className="px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold whitespace-nowrap shadow-sm">Reclasser en entretien</button> },
          ]} />
      </Bloc>

      <Bloc titre={`Achats répétés — alertes du 3e achat (${aTraiter.length} à traiter)`}>
        <Tableau lignes={alertes.filter((a) => !site || a.site === site).sort((a, b) => (a.traitee ? 1 : 0) - (b.traitee ? 1 : 0) || b.at - a.at).slice(0, 100)} cle={(a) => a.id} vide="Aucune alerte de 3e achat." largeurMin={680} onLigne={(a) => setVue({ fiche: ficheAlerte(a) })}
          colonnes={[
            { titre: "Date", rendu: (a) => jour(a.at) },
            { titre: "Pièce", rendu: (a) => <b>{a.designation}{a.ref ? ` (${a.ref})` : ""}</b> },
            { titre: "Rang", rendu: (a) => `${a.rang}e` },
            { titre: "Matériel / site", rendu: (a) => [a.immat, a.site].filter(Boolean).join(" · ") },
            { titre: "Les achats", rendu: (a) => <span className="text-xs">{(a.achats || []).slice(0, 3).map((x) => `${jour(x.at)} ${x.immat || ""} ${x.quantite} × ${formatF(x.pu)} ${x.fournisseur || ""} (${x.num})`).join(" ; ")}</span> },
            { titre: "Décision", rendu: (a) => (a.traitee ? <span className="text-xs text-emerald-800 rounded-full bg-emerald-50 px-2 py-0.5">{a.decision} — {a.traiteePar?.nom}</span>
              : direction ? <button onClick={(e) => { e.stopPropagation(); setTraiter(a); }} className="px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-xs font-bold whitespace-nowrap shadow-sm">Prendre en charge</button> : <span className="text-xs text-amber-800 rounded-full bg-amber-50 px-2 py-0.5">À traiter</span>) },
          ]} />
      </Bloc>

      <Bloc titre="Changements précoces (même pièce reposée sur le même matériel, défaillances)">
        <Tableau lignes={precoces} cle={(x, i) => `${x.demande}-${x.ligne}-${x.montage}-${i}`} vide="Aucun changement précoce sur la période." largeurMin={640} onLigne={(x) => setVue({ fiche: fichePrecoce(x) })}
          colonnes={[
            { titre: "Pose", rendu: (x) => jour(x.at) },
            { titre: "Matériel", rendu: (x) => <span className="font-mono text-xs">{x.immat}</span> },
            { titre: "Pièce", rendu: (x) => x.designation },
            { titre: "Constat", rendu: (x) => (x.defaillanceSeule ? `Défaillance le ${x.defaillance.date} : ${x.defaillance.description}` : `Reposée ${x.jours} j après la pose du ${x.precedente.datePose || jour(x.precedente.at)} (${x.precedente.demande})`) },
            { titre: "Garantie", rendu: (x) => (x.sousGarantie ? <b className="text-red-700 rounded-full bg-red-50 px-2 py-0.5">Sous garantie</b> : "—") },
          ]} />
      </Bloc>

      <Bloc titre="Immobilisations associées (tickets de la période)">
        <Tableau lignes={tickets.sort((a, b) => (dureeTicketHeures(b.t) || 0) - (dureeTicketHeures(a.t) || 0)).slice(0, 50)} cle={({ t }) => t.id} vide="Aucun ticket sur la période." largeurMin={600} onLigne={({ t }) => setVue({ ticket: t })}
          colonnes={[
            { titre: "Ticket", rendu: ({ r }) => <b className="font-mono text-xs">{r.numero}</b> },
            { titre: "Matériel", rendu: ({ r }) => r.immat },
            { titre: "Site", rendu: ({ r }) => r.site },
            { titre: "Immobilisation", rendu: ({ t }) => { const h = dureeTicketHeures(t); return h == null ? "—" : `${Math.floor(h / 24)} j ${h % 24} h`; } },
            { titre: "Coût pièces", classe: "text-right", rendu: ({ t }) => formatF(piecesEtCoutsTicket(t, ds, es).total) },
          ]} />
      </Bloc>

      <div className="grid sm:grid-cols-2 gap-4">
        <Bloc titre="Coûts par matériel">
          <Tableau lignes={couts.parMateriel.slice(0, 20)} cle={(x) => x.cle} vide="—" largeurMin={280} colonnes={[{ titre: "Matériel", rendu: (x) => <span className="font-mono text-xs">{x.cle}</span> }, { titre: "Montant", classe: "text-right", rendu: (x) => formatF(x.montant) }]} />
        </Bloc>
        <Bloc titre="Coûts par site">
          <Tableau lignes={couts.parSite} cle={(x) => x.cle} vide="—" largeurMin={280} colonnes={[{ titre: "Site", rendu: (x) => x.cle }, { titre: "Montant", classe: "text-right", rendu: (x) => formatF(x.montant) }]} />
        </Bloc>
      </div>
      <Bloc titre="Coûts par ticket">
        <Tableau lignes={couts.parTicket.slice(0, 20)} cle={(x) => x.cle} vide="—" largeurMin={320} colonnes={[{ titre: "Ticket", rendu: (x) => <span className="font-mono text-xs">{parTicket.get(x.cle) ? numeroTicket(parTicket.get(x.cle)) : x.cle}</span> },
          { titre: "Matériel", rendu: (x) => parTicket.get(x.cle)?.camion || "" }, { titre: "Montant", classe: "text-right", rendu: (x) => formatF(x.montant) }]} />
      </Bloc>

      <Bloc titre={`Autres alertes non traitées (${ecarts.length + incompletes.length})`}>
        <Tableau lignes={[...ecarts.map(({ d, x }) => ({ cle: `${d.id}-${x.reception}-${x.anomalie}`, demande: d.id, type: "Écart de réception", detail: `${x.quantite} × ${d.lignes[x.ligne]?.designation} : ${x.motif}` })),
          ...incompletes.map((d) => ({ cle: `${d.id}-inc`, demande: d.id, type: "Urgence incomplète", detail: d.justificationIncomplet }))]} cle={(x) => x.cle} vide="Rien en attente." largeurMin={480} onLigne={(x) => { const d = ds.find((y) => y.id === x.demande); if (d) setVue({ fiche: ficheDemandeAchat(d) }); }}
          colonnes={[{ titre: "Demande", rendu: (x) => <span className="font-mono text-xs">{x.demande}</span> }, { titre: "Alerte", rendu: (x) => x.type }, { titre: "Détail", rendu: (x) => <span className="text-xs">{x.detail}</span> }]} />
      </Bloc>

      {vue?.fiche && <FicheActivite fiche={vue.fiche} auteur={session?.nom} onClose={() => setVue(null)} />}
      {vue?.ticket && <FicheTicket ticket={vue.ticket} entries={entries} demandes={demandes} session={session} onClose={() => setVue(null)} />}
      {traiter && <FenetreDecision alerte={traiter} onToast={onToast} onClose={() => setTraiter(null)} />}
      {reclasser && <FenetreReclasser d={reclasser} onToast={onToast} onClose={() => setReclasser(null)} />}
      {reglages && <FenetreReglages cfg={cfg} onToast={onToast} onClose={() => setReglages(false)} />}
    </div>
  );
}

/** Reclassement d'un achat en entretien préventif : le ticket de panne est retiré (tracé dans l'historique de la demande) */
function FenetreReclasser({ d, onToast, onClose }) {
  const [motif, setMotif] = useState("Entretien préventif, pas une panne");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Reclasser ${d.num || d.id} en entretien`} onClose={onClose}>
      <p className="text-xs text-slate-600">Le lien au ticket {d.ticket?.numero || ""} est retiré ; la demande devient « Sans ticket : entretien préventif » (origine Entretien). Son coût sort des pannes et passe dans l'entretien. L'ancien lien reste dans l'historique.</p>
      <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={envoi || motif.trim().length < 4} onClick={async () => {
        setEnvoi(true);
        try { await commandeMnt("lierTicketDemande", { id: d.id, ticketId: null, motifSansTicket: { code: "preventif", precision: "" }, motif }); onToast("✅ Achat reclassé en entretien"); onClose(); }
        catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
      }} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Reclasser"}</button>
    </Fenetre>
  );
}

function FenetreDecision({ alerte, onToast, onClose }) {
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`${alerte.rang}e achat : ${alerte.designation}`} onClose={onClose}>
      <ul className="text-xs list-disc ml-4">{(alerte.achats || []).slice(0, 5).map((x, i) => <li key={i}>{jour(x.at)} · {x.site} {x.immat} · {x.quantite} × {formatF(x.pu)} · {x.fournisseur} ({x.num})</li>)}</ul>
      <Champ label="Décision" requis><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} placeholder="ex. enquête sur l'usure, changer de fournisseur, surveiller" /></Champ>
      <button disabled={envoi || note.trim().length < 4} onClick={async () => {
        setEnvoi(true);
        try { await commandeMnt("traiterAlerteAchat", { id: alerte.id, note }); onToast("✅ Alerte prise en charge"); onClose(); } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
      }} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer la décision"}</button>
    </Fenetre>
  );
}
function FenetreReglages({ cfg, onToast, onClose }) {
  const [v, setV] = useState(cfg);
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre="Réglages du 3e achat" onClose={onClose}>
      <Champ label="Périmètre"><Select value={v.perimetre} onChange={(e) => setV({ ...v, perimetre: e.target.value })} className={classeChamp} recherche={false}>{Object.entries(PERIMETRES_ACHAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
      <Champ label="Période (mois)"><input type="number" min="1" max="60" value={v.mois} onChange={(e) => setV({ ...v, mois: e.target.value })} className={classeChamp} /></Champ>
      <Champ label="Pose rapprochée : moins de (jours)"><input type="number" min="7" max="1095" value={v.joursPoseRapprochee} onChange={(e) => setV({ ...v, joursPoseRapprochee: e.target.value })} className={classeChamp} /></Champ>
      <button disabled={envoi} onClick={async () => {
        setEnvoi(true);
        try { await commandeMnt("enregistrerConfigAchats", v); onToast("✅ Réglages enregistrés"); onClose(); } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
      }} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}
