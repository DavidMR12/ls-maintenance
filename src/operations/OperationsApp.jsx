// =============================================================
// Module OPÉRATIONS — lots O1 à O4 (cahier des charges V5.0 du 16/10/2026) : accueil par site, pré-enregistrement des
// chauffeurs avant départ, départ / transit, arrivées à confirmer, affectations exclusives (personnel, véhicules,
// Hors site), sorties, rôles nominatifs. Logique : functions/shared/operations ; écritures : functions/operations.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  User, Loader2, LayoutDashboard, Send, Users, Settings, AlertTriangle, Truck, LogOut, ArrowRightLeft, Check, X, Plus, FileCheck2, Bell, BarChart3,
} from "lucide-react";
import Logo from "../Logo";
import { suivreUtilisateurs, suivreSitesAjoutes } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { ENGINS } from "../data/parc";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  HORS_SITE, contextesOps, personnesOps, estChauffeur, cleVehiculeOps, ETATS_PRE,
  peutEcrireSur, peutPreenregistrer, ecritPartout, peutParametrerOps, contextesEcriture, accesOps, joursDeSejour, niveauSejour,
} from "../../functions/shared/operations/index.js";
import { suivreConfigOps, suivreAffectations, suivrePreenregistrements, suivreTentatives, suivreJournalOps, suivreConvois, suivreEtatsCamions, suivreEquipesOps, suivreRapports, suivreAttestations, suivreAlertesOps, suivreTickets } from "./operations-service";
import { Rapports, Alertes, nonLues } from "./ControleOps";
import { maintenantLocal, versIso, fmt, lancer, Bouton, FenetreMotif, ChoixContexte } from "./ui-ops";
import { Convois, Camions, Equipes } from "./ExploitationOps";
import { TableauBord } from "./TableauBordOps";

export { accesOps };

const COULEUR_SEJOUR = { ok: "bg-slate-100 text-slate-700", orange: "bg-orange-100 text-orange-800", rouge: "bg-red-600 text-white", a_documenter: "bg-amber-100 text-amber-900" };

export default function OperationsApp({ session, onMenu, onToast }) {
  const [cfg, setCfg] = useState(null);
  const [affectations, setAffectations] = useState([]);
  const [pres, setPres] = useState([]);
  const [tentatives, setTentatives] = useState([]);
  const [journal, setJournal] = useState([]);
  const [personnel, setPersonnel] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [convois, setConvois] = useState([]);
  const [etats, setEtats] = useState([]);
  const [equipes, setEquipes] = useState([]);
  const [rapports, setRapports] = useState([]);
  const [attestations, setAttestations] = useState([]);
  const [alertes, setAlertes] = useState([]);
  const [tickets, setTickets] = useState([]);
  useEffect(() => suivreRapports(setRapports), []);
  useEffect(() => suivreAttestations(setAttestations), []);
  useEffect(() => suivreAlertesOps(setAlertes), []);
  useEffect(() => suivreTickets(setTickets), []);
  useEffect(() => suivreConvois(setConvois), []);
  useEffect(() => suivreEtatsCamions(setEtats), []);
  useEffect(() => suivreEquipesOps(setEquipes), []);
  useEffect(() => suivreConfigOps(setCfg), []);
  useEffect(() => suivreAffectations(setAffectations), []);
  useEffect(() => suivrePreenregistrements(setPres), []);
  useEffect(() => suivreTentatives(setTentatives), []);
  useEffect(() => suivreJournalOps(setJournal), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const u = session;
  const contextes = useMemo(() => contextesOps(tousLesSites(sitesAjoutes)), [sitesAjoutes]);
  const personnes = useMemo(() => personnesOps(personnel?.personnel || [], utilisateurs), [personnel, utilisateurs]);
  const actives = affectations.filter((a) => a.statut === "actif");
  const [vue, setVue] = useState("accueil");
  const [sousVue, setSousVue] = useState("departs");
  const [sousExpl, setSousExpl] = useState("convois");
  if (!cfg) return <div className="min-h-screen bg-ls-blue-700 flex items-center justify-center"><Loader2 className="w-6 h-6 text-ls-orange-500 animate-spin" /></div>;
  const ecriture = contextesEcriture(u, cfg, contextes);
  // Navigation : Accueil, Personnel (départs, arrivées, affectations), Exploitation (convois, camions, équipes), Rapports,
  // Alertes ; Réglages depuis l'Accueil
  const vues = ["accueil", "personnel", "exploitation", "rapports", "alertes"];
  const aLire = nonLues(alertes, u);
  const ctx = { u, cfg, contextes, personnes, actives, pres, tentatives, journal, utilisateurs, ecriture, convois, etats, equipes, rapports, attestations, alertes, tickets, onToast };
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white flex items-center justify-center shadow-md shrink-0 p-1"><Logo size={32} /></div>
            <div className="min-w-0">
              <div className="font-black text-base tracking-tight leading-tight">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
              <div className="text-ls-orange-300 text-[10px] font-mono tracking-widest leading-tight">OPÉRATIONS</div>
            </div>
          </div>
          <button onClick={onMenu} title="Mon compte" className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ls-blue-800 hover:bg-ls-blue-900 text-sm border border-ls-blue-500 max-w-[55vw]">
            <User className="w-4 h-4 text-ls-orange-400 shrink-0" /><span className="truncate">{session.nom}</span>
          </button>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {!ecriture.length && !peutPreenregistrer(u, cfg) && (
          <div className="rounded-xl border-2 border-slate-200 bg-white p-3 text-sm text-slate-600">Consultation seulement : la saisie est réservée aux rôles Opérations attribués par la Direction.</div>
        )}
        {vue === "accueil" && (
          <button onClick={() => setVue("tableau")} className="w-full py-2.5 rounded-xl bg-ls-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2"><BarChart3 className="w-4 h-4" /> Tableau de bord et exports</button>
        )}
        {vue === "tableau" && <TableauBord {...ctx} />}
        {vue === "accueil" && peutParametrerOps(u) && (
          <button onClick={() => setVue("reglages")} className="w-full py-2 rounded-xl bg-white border-2 border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2"><Settings className="w-4 h-4" /> Réglages : rôles Opérations</button>
        )}
        {vue === "accueil" && <Accueil {...ctx} />}
        {vue === "personnel" && (
          <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
            {[["departs", "Départs"], ["arrivees", "Arrivées"], ["affectations", "Affectations"]].map(([k, l]) => (
              <button key={k} onClick={() => setSousVue(k)} className={`py-2 rounded-lg font-bold text-sm ${sousVue === k ? "bg-white text-ls-blue-700 shadow" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        )}
        {vue === "personnel" && sousVue === "departs" && <Departs {...ctx} />}
        {vue === "personnel" && sousVue === "arrivees" && <Arrivees {...ctx} />}
        {vue === "personnel" && sousVue === "affectations" && <Affectations {...ctx} />}
        {vue === "exploitation" && (
          <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
            {[["convois", "Convois"], ["camions", "Camions"], ["equipes", "Équipes"]].map(([k, l]) => (
              <button key={k} onClick={() => setSousExpl(k)} className={`py-2 rounded-lg font-bold text-sm ${sousExpl === k ? "bg-white text-ls-blue-700 shadow" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        )}
        {vue === "exploitation" && sousExpl === "convois" && <Convois {...ctx} />}
        {vue === "exploitation" && sousExpl === "camions" && <Camions {...ctx} />}
        {vue === "exploitation" && sousExpl === "equipes" && <Equipes {...ctx} />}
        {vue === "rapports" && <Rapports {...ctx} />}
        {vue === "alertes" && <Alertes {...ctx} />}
        {vue === "reglages" && <Reglages {...ctx} />}
      </main>
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t-2 border-slate-200">
        <div className="max-w-3xl mx-auto grid grid-cols-5">
          {vues.map((v) => {
            const [I, l] = { accueil: [LayoutDashboard, "Accueil"], personnel: [Users, "Personnel"], exploitation: [Truck, "Exploitation"], rapports: [FileCheck2, "Rapports"], alertes: [Bell, "Alertes"] }[v];
            return (
              <button key={v} onClick={() => setVue(v)} className={`relative py-2.5 flex flex-col items-center gap-0.5 text-[11px] font-bold ${vue === v ? "text-ls-blue-700" : "text-slate-500"}`}>
                <I className="w-5 h-5" />{l}
                {v === "alertes" && aLire > 0 && <span className="absolute top-1 right-1/4 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{aLire}</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------- Accueil
function Accueil({ contextes, actives, pres, tentatives, journal, convois }) {
  const enRoute = convois.filter((c) => c.statut === "en_route");
  const aCompleter = convois.filter((c) => c.statut === "prevu" && c.aCompleter?.length);
  const parContexte = contextes.map((c) => ({
    c, personnes: actives.filter((a) => a.type === "personne" && a.contexte === c && !a.transit),
    vehicules: actives.filter((a) => a.type === "vehicule" && a.contexte === c),
    attendus: pres.filter((p) => p.destination === c),
  })).filter((x) => x.personnes.length || x.vehicules.length || x.attendus.length);
  const transit = actives.filter((a) => a.transit);
  const longs = actives.filter((a) => a.type === "personne" && !a.transit && a.contexte !== HORS_SITE)
    .map((a) => ({ a, j: joursDeSejour(a.depuis) })).filter((x) => niveauSejour(x.j) !== "ok").sort((x, y) => y.j - x.j);
  const recentes = tentatives.filter((t) => Date.now() - t.at < 7 * 86400000);
  return (
    <div className="space-y-4">
      {recentes.map((t) => (
        <div key={t.id} className="rounded-xl bg-red-600 text-white p-3 text-sm">
          <div className="font-black flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Affectation refusée — {t.nom}</div>
          <div>Déjà à {t.origine} ; tentative sur {t.demande} par {t.par?.nom} · {fmt(t.at)}</div>
        </div>
      ))}
      <div className="grid grid-cols-3 gap-2">
        <Chiffre n={actives.filter((a) => a.type === "personne" && !a.transit).length} l="Personnes affectées" />
        <Chiffre n={transit.length} l="En transit" couleur="bg-amber-500" />
        <Chiffre n={pres.length} l="Chauffeurs attendus" couleur="bg-ls-orange-500" />
      </div>
      {aCompleter.map((c) => (
        <div key={c.id} className="rounded-xl bg-amber-100 border-2 border-amber-300 text-amber-900 p-3 text-sm">
          <b>À compléter — {c.id}</b> : équipe {c.aCompleter.map((x) => (x === "hse" ? "HSE" : "Maintenance")).join(" et ")} non déclarée au départ ({c.contexte}).
        </div>
      ))}
      {enRoute.length > 0 && (
        <Carte titre={`Convois en route (${enRoute.length})`}>
          {enRoute.map((c) => <div key={c.id} className="text-sm py-1 border-b border-slate-100 last:border-0"><b>{c.id}</b> · {c.contexte} → {c.destination} · parti {fmt(c.departAt)} · {c.vehicules.length} véhicule(s)</div>)}
        </Carte>
      )}
      {longs.length > 0 && (
        <Carte titre="Séjours longs (21 jours et plus)">
          {longs.map(({ a, j }) => <LigneRessource key={a.cle} a={a} jours={j} />)}
        </Carte>
      )}
      <Carte titre="Par site">
        {parContexte.length ? parContexte.map((x) => (
          <div key={x.c} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0 text-sm">
            <b className="text-slate-900">{x.c}</b>
            <span className="text-xs text-slate-600">{x.personnes.length} personne(s) · {x.vehicules.length} véhicule(s){x.attendus.length ? ` · ${x.attendus.length} attendu(s)` : ""}</span>
          </div>
        )) : <p className="text-sm text-slate-500">Aucune affectation enregistrée pour l'instant.</p>}
      </Carte>
      <Carte titre="Dernières actions">
        {journal.slice(0, 15).map((j) => (
          <div key={j.id} className="text-xs text-slate-700 py-1 border-b border-slate-100 last:border-0">
            <span className="text-slate-500">{fmt(j.at)}</span> · <b>{j.action}</b>{j.nom ? ` · ${j.nom}` : ""}{j.contexte ? ` · ${j.contexte}` : ""} · {j.par?.nom}
          </div>
        ))}
        {!journal.length && <p className="text-sm text-slate-500">Aucune action.</p>}
      </Carte>
    </div>
  );
}
const Chiffre = ({ n, l, couleur = "bg-ls-blue-700" }) => (
  <div className={`rounded-xl p-3 text-white ${couleur}`}><div className="text-2xl font-black">{n}</div><div className="text-[11px] opacity-90 leading-tight">{l}</div></div>
);
function LigneRessource({ a, jours, actions }) {
  const niveau = a.type === "personne" && a.contexte !== HORS_SITE && !a.transit ? niveauSejour(jours) : null;
  return (
    <div className="flex items-center gap-2 py-2 border-b border-slate-100 last:border-0">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-bold text-slate-900 truncate">{a.type === "vehicule" ? <Truck className="w-3.5 h-3.5 inline -mt-0.5 mr-1" /> : null}{a.nom}</div>
        <div className="text-xs text-slate-500 truncate">{a.poste ? `${a.poste} · ` : ""}{a.contexte}{a.lieu ? ` · ${a.lieu}` : ""}{a.mission && !a.transit ? ` · ${a.mission}` : ""} · depuis {fmt(a.depuis)}</div>
      </div>
      {niveau && <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${COULEUR_SEJOUR[niveau]}`}>{jours} j</span>}
      {actions}
    </div>
  );
}

// ---------------------------------------------------------------- Départs (pré-enregistrement)
function Departs({ u, cfg, contextes, personnes, pres, actives, onToast }) {
  const [form, setForm] = useState(false);
  const [action, setAction] = useState(null); // { sorte, p }
  const peut = peutPreenregistrer(u, cfg);
  return (
    <div className="space-y-4">
      {peut && !form && <button onClick={() => setForm(true)} className="w-full py-3 rounded-xl bg-ls-orange-500 text-white font-bold flex items-center justify-center gap-2"><Plus className="w-5 h-5" /> Pré-enregistrer un chauffeur</button>}
      {form && <FormPre contextes={contextes} personnes={personnes} actives={actives} onToast={onToast} onFin={() => setForm(false)} />}
      <Carte titre={`Chauffeurs prévus et en transit (${pres.length})`}>
        {pres.length ? pres.sort((a, b) => String(a.departPrevu).localeCompare(String(b.departPrevu))).map((p) => (
          <div key={p.id} className="py-2 border-b border-slate-100 last:border-0">
            <div className="flex items-center justify-between gap-2">
              <b className="text-sm text-slate-900">{p.nom}</b>
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${p.etat === "parti" ? "bg-amber-100 text-amber-900" : "bg-ls-blue-50 text-ls-blue-800"}`}>{ETATS_PRE[p.etat]}</span>
            </div>
            <div className="text-xs text-slate-600">{p.origine || "?"} → <b>{p.destination}</b> · départ prévu {fmt(p.departPrevu)}{p.departAt ? ` · parti ${fmt(p.departAt)}` : ""}{p.vehicule ? ` · ${p.vehicule}` : ""}</div>
            <div className="text-[11px] text-slate-400">Pré-enregistré par {p.par?.nom} le {fmt(p.at)}</div>
            {p.etat === "prevu" && (peut || (p.origine && peutEcrireSur(u, cfg, p.origine))) && (
              <div className="flex flex-wrap gap-2 mt-1.5">
                <Bouton onClick={() => setAction({ sorte: "depart", p })}>Départ réel</Bouton>
                {peut && <Bouton gris onClick={() => setAction({ sorte: "destination", p })}>Changer la destination</Bouton>}
                {peut && <Bouton gris onClick={() => setAction({ sorte: "annuler", p })}>Annuler</Bouton>}
              </div>
            )}
          </div>
        )) : <p className="text-sm text-slate-500">Aucun chauffeur prévu.</p>}
      </Carte>
      {action?.sorte === "depart" && (
        <FenetreHeure titre={`Départ réel — ${action.p.nom}`} libelle="Date et heure réelles du départ" onClose={() => setAction(null)}
          onValider={(at) => lancer(onToast, "declarerDepart", { id: action.p.id, at }, "Départ enregistré — en transit")} />
      )}
      {action?.sorte === "destination" && <FenetreDestination p={action.p} contextes={contextes} onClose={() => setAction(null)} onToast={onToast} />}
      {action?.sorte === "annuler" && (
        <FenetreMotif titre={`Annuler — ${action.p.nom}`} onClose={() => setAction(null)}
          onValider={(motif) => lancer(onToast, "annulerPreenregistrement", { id: action.p.id, motif }, "Pré-enregistrement annulé")} />
      )}
    </div>
  );
}
function FormPre({ contextes, personnes, actives, onToast, onFin }) {
  const chauffeurs = personnes.filter(estChauffeur);
  const [p, setP] = useState({ cle: "", origine: "", destination: "", departPrevu: maintenantLocal(), arriveePrevue: "", vehicule: "" });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  // Provenance proposée : l'affectation actuelle du chauffeur
  const choisir = (cle) => { const a = actives.find((x) => x.cle === cle && !x.transit); setP((x) => ({ ...x, cle, origine: a?.contexte !== HORS_SITE ? a?.contexte || x.origine : x.origine })); };
  const envoyer = async () => {
    setEnvoi(true);
    if (await lancer(onToast, "creerPreenregistrement", { ...p, departPrevu: versIso(p.departPrevu), arriveePrevue: versIso(p.arriveePrevue) }, "Chauffeur pré-enregistré — le site d'accueil est prévenu")) onFin();
    setEnvoi(false);
  };
  const sites = contextes.filter((c) => c !== HORS_SITE);
  return (
    <Carte titre="Pré-enregistrement avant départ">
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Chauffeur" requis className="col-span-2">
          <select value={p.cle} onChange={(e) => choisir(e.target.value)} className={classeChamp}>
            <option value="">Choisir le chauffeur</option>
            {chauffeurs.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}
          </select>
        </Champ>
        <Champ label="Provenance"><select value={p.origine} onChange={(e) => set("origine", e.target.value)} className={classeChamp}><option value="">—</option>{sites.map((s) => <option key={s}>{s}</option>)}</select></Champ>
        <Champ label="Destination" requis><select value={p.destination} onChange={(e) => set("destination", e.target.value)} className={classeChamp}><option value="">Choisir</option>{sites.map((s) => <option key={s}>{s}</option>)}</select></Champ>
        <Champ label="Départ prévu" requis><input type="datetime-local" value={p.departPrevu} onChange={(e) => set("departPrevu", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Arrivée prévue"><input type="datetime-local" value={p.arriveePrevue} onChange={(e) => set("arriveePrevue", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Camion prévu (facultatif)" className="col-span-2">
          <select value={p.vehicule} onChange={(e) => set("vehicule", e.target.value)} className={classeChamp}><option value="">—</option>{ENGINS.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</select>
        </Champ>
      </div>
      <p className="text-xs text-slate-500">Pré-enregistré ne veut pas dire arrivé : c'est le superviseur du site d'accueil qui confirme l'arrivée réelle.</p>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onFin} className="py-3 rounded-lg bg-slate-100 font-bold text-slate-700 text-sm">Annuler</button>
        <button disabled={!p.cle || !p.destination || envoi} onClick={envoyer} className="py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
      </div>
    </Carte>
  );
}

function FenetreHeure({ titre, libelle, onClose, onValider }) {
  const [at, setAt] = useState(maintenantLocal());
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={titre} onClose={onClose}>
      <Champ label={libelle} requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={!at || envoi} onClick={async () => { setEnvoi(true); if (await onValider(versIso(at))) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Confirmer"}</button>
    </Fenetre>
  );
}
function FenetreDestination({ p, contextes, onClose, onToast }) {
  const [destination, setDestination] = useState(p.destination);
  const [motif, setMotif] = useState("");
  return (
    <Fenetre titre={`Changer la destination — ${p.nom}`} onClose={onClose}>
      <Champ label="Nouvelle destination" requis><select value={destination} onChange={(e) => setDestination(e.target.value)} className={classeChamp}>{contextes.filter((c) => c !== HORS_SITE).map((s) => <option key={s}>{s}</option>)}</select></Champ>
      <Champ label="Motif"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <p className="text-xs text-slate-500">L'ancien et le nouveau site sont prévenus.</p>
      <button disabled={destination === p.destination} onClick={async () => { if (await lancer(onToast, "modifierPreenregistrement", { id: p.id, destination, motif }, "Destination modifiée")) onClose(); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Enregistrer</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Arrivées
function Arrivees({ u, cfg, personnes, pres, ecriture, actives, onToast }) {
  const attendus = pres.filter((p) => ecriture.includes(p.destination));
  const [action, setAction] = useState(null);
  return (
    <div className="space-y-4">
      <Carte titre={`Attendus sur mes sites (${attendus.length})`}>
        {attendus.length ? attendus.map((p) => (
          <div key={p.id} className="flex items-center gap-2 py-2 border-b border-slate-100 last:border-0">
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-slate-900">{p.nom}</div>
              <div className="text-xs text-slate-600">→ {p.destination} · {ETATS_PRE[p.etat]}{p.departAt ? ` le ${fmt(p.departAt)}` : ` · départ prévu ${fmt(p.departPrevu)}`}</div>
            </div>
            <Bouton onClick={() => setAction({ sorte: "arrivee", p })}><Check className="w-3.5 h-3.5 inline -mt-0.5" /> Arrivé</Bouton>
          </div>
        )) : <p className="text-sm text-slate-500">{ecriture.length ? "Aucun chauffeur attendu sur vos sites." : "Vous n'avez pas de site attribué."}</p>}
      </Carte>
      {ecriture.length > 0 && <button onClick={() => setAction({ sorte: "sans" })} className="w-full py-2.5 rounded-xl bg-white border-2 border-slate-200 text-slate-700 font-bold text-sm">Arrivée sans pré-enregistrement…</button>}
      {action?.sorte === "arrivee" && (
        <FenetreHeure titre={`Arrivée réelle — ${action.p.nom}`} libelle={`Date et heure d'arrivée à ${action.p.destination}`} onClose={() => setAction(null)}
          onValider={(at) => lancer(onToast, "confirmerArrivee", { id: action.p.id, at }, "Arrivée confirmée — séjour démarré")} />
      )}
      {action?.sorte === "sans" && <ArriveeSans u={u} cfg={cfg} personnes={personnes} ecriture={ecriture} actives={actives} onToast={onToast} onClose={() => setAction(null)} />}
    </div>
  );
}

/** Arrivée sans pré-enregistrement : personnel non chauffeur ; chauffeur seulement en régularisation exceptionnelle */
function ArriveeSans({ u, cfg, personnes, ecriture, onToast, onClose }) {
  const [cle, setCle] = useState("");
  const [site, setSite] = useState(ecriture.find((c) => c !== HORS_SITE) || "");
  const [at, setAt] = useState(maintenantLocal());
  const [motif, setMotif] = useState("");
  const p = personnes.find((x) => x.cle === cle);
  const chauffeur = p && estChauffeur(p);
  const exception = chauffeur && ecritPartout(u, cfg);
  const valider = () => lancer(onToast, "confirmerArrivee", { cle, site, at: versIso(at), motif }, "Arrivée enregistrée");
  return (
    <Fenetre titre="Arrivée sans pré-enregistrement" onClose={onClose}>
      <Champ label="Personne" requis><select value={cle} onChange={(e) => setCle(e.target.value)} className={classeChamp}><option value="">Choisir</option>{personnes.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}</select></Champ>
      <Champ label="Site" requis><select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>{ecriture.filter((c) => c !== HORS_SITE).map((s) => <option key={s}>{s}</option>)}</select></Champ>
      <Champ label="Date et heure d'arrivée" requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      {chauffeur && !exception && <p className="text-sm font-bold text-red-700">Chauffeur non pré-enregistré : l'arrivée est refusée. Demandez le pré-enregistrement, ou une régularisation au responsable des opérations.</p>}
      {exception && <Champ label="Motif de la régularisation exceptionnelle" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={!cle || !site || (chauffeur && (!exception || motif.trim().length < 4))} onClick={async () => { if (await valider()) onClose(); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">Confirmer l'arrivée</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Affectations (personnel, véhicules, Hors site)
function Affectations({ u, cfg, contextes, personnes, actives, ecriture, onToast }) {
  const [contexte, setContexte] = useState(ecriture[0] || contextes[0]);
  const [action, setAction] = useState(null);
  const ici = actives.filter((a) => a.contexte === contexte);
  const peut = peutEcrireSur(u, cfg, contexte);
  return (
    <div className="space-y-4">
      <select value={contexte} onChange={(e) => setContexte(e.target.value)} className={classeChamp} aria-label="Site">
        {contextes.map((c) => <option key={c} value={c}>{c}{ecriture.includes(c) ? " ✎" : ""}</option>)}
      </select>
      {peut && (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setAction({ sorte: "affecter", type: "personne" })} className="py-2.5 rounded-xl bg-ls-blue-700 text-white font-bold text-sm flex items-center justify-center gap-1.5"><Users className="w-4 h-4" /> Affecter du personnel</button>
          <button onClick={() => setAction({ sorte: "affecter", type: "vehicule" })} className="py-2.5 rounded-xl bg-ls-blue-700 text-white font-bold text-sm flex items-center justify-center gap-1.5"><Truck className="w-4 h-4" /> Affecter un véhicule</button>
        </div>
      )}
      <Carte titre={`Personnel — ${contexte} (${ici.filter((a) => a.type === "personne").length})`}>
        {ici.filter((a) => a.type === "personne").map((a) => (
          <LigneRessource key={a.cle} a={a} jours={joursDeSejour(a.depuis)}
            actions={peut && <button onClick={() => setAction({ sorte: "sortie", a })} aria-label="Sortie" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"><LogOut className="w-4 h-4" /></button>} />
        ))}
        {!ici.some((a) => a.type === "personne") && <p className="text-sm text-slate-500">Personne d'affecté.</p>}
      </Carte>
      <Carte titre={`Véhicules — ${contexte} (${ici.filter((a) => a.type === "vehicule").length})`}>
        {ici.filter((a) => a.type === "vehicule").map((a) => (
          <LigneRessource key={a.cle} a={a}
            actions={peut && <button onClick={() => setAction({ sorte: "sortie", a })} aria-label="Sortie" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"><LogOut className="w-4 h-4" /></button>} />
        ))}
        {!ici.some((a) => a.type === "vehicule") && <p className="text-sm text-slate-500">Aucun véhicule.</p>}
      </Carte>
      {action?.sorte === "affecter" && <FenetreAffecter type={action.type} contexte={contexte} u={u} cfg={cfg} personnes={personnes} actives={actives} onToast={onToast} onClose={() => setAction(null)} />}
      {action?.sorte === "sortie" && <FenetreSortie a={action.a} onToast={onToast} onClose={() => setAction(null)} />}
    </div>
  );
}

/** Sortie du site : date et heure réelles, motif obligatoire ; clôt l'affectation et le séjour */
function FenetreSortie({ a, onToast, onClose }) {
  const [at, setAt] = useState(maintenantLocal());
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Sortie — ${a.nom}`} onClose={onClose}>
      <Champ label="Date et heure de sortie" requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Motif (repos, fin de mission, mutation…)" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={!at || motif.trim().length < 3 || envoi}
        onClick={async () => { setEnvoi(true); if (await lancer(onToast, "sortirRessource", { cle: a.cle, at: versIso(at), motif }, "Sortie enregistrée")) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Envoi…" : "Confirmer la sortie"}</button>
    </Fenetre>
  );
}

function FenetreAffecter({ type, contexte, u, cfg, personnes, actives, onToast, onClose }) {
  const [cle, setCle] = useState("");
  const [immat, setImmat] = useState("");
  const [at, setAt] = useState(maintenantLocal());
  const [lieu, setLieu] = useState("");
  const [mission, setMission] = useState("");
  const [motif, setMotif] = useState("");
  const hors = contexte === HORS_SITE;
  const choix = type === "personne" ? personnes.filter((p) => hors || !estChauffeur(p)) : [];
  const cleRessource = type === "personne" ? cle : immat ? cleVehiculeOps(immat) : "";
  const actuelle = actives.find((a) => a.cle === cleRessource);
  const ailleurs = actuelle && actuelle.contexte !== contexte;
  const transfertPossible = ailleurs && peutEcrireSur(u, cfg, actuelle.contexte);
  const envoyer = (transfert) => lancer(onToast, "affecterRessource", { type, cle, immat, contexte, at: versIso(at), lieu, mission, motif, transfert },
    transfert ? "Transfert enregistré" : "Affectation enregistrée");
  return (
    <Fenetre titre={`${type === "personne" ? "Affecter du personnel" : "Affecter un véhicule"} — ${contexte}`} onClose={onClose}>
      {type === "personne" ? (
        <Champ label="Personne" requis>
          <select value={cle} onChange={(e) => setCle(e.target.value)} className={classeChamp}><option value="">Choisir</option>{choix.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}</select>
          {!hors && <span className="text-[11px] font-normal text-slate-500">Les chauffeurs arrivent par le pré-enregistrement (onglet Départs).</span>}
        </Champ>
      ) : (
        <Champ label="Véhicule" requis><select value={immat} onChange={(e) => setImmat(e.target.value)} className={classeChamp}><option value="">Choisir</option>{ENGINS.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</select></Champ>
      )}
      {hors && <>
        <Champ label="Lieu réel ou itinéraire" requis><input value={lieu} onChange={(e) => setLieu(e.target.value)} placeholder="ex. Bouaké, route Abidjan → Tongon" className={classeChamp} /></Champ>
        <Champ label="Mission / activité" requis><input value={mission} onChange={(e) => setMission(e.target.value)} placeholder="ex. Dépannage, convoyage, lavage extérieur" className={classeChamp} /></Champ>
      </>}
      <Champ label="Date et heure" requis><input type="datetime-local" value={at} max={maintenantLocal()} onChange={(e) => setAt(e.target.value)} className={classeChamp} /></Champ>
      {ailleurs && (
        <div className="rounded-lg bg-red-50 border-2 border-red-200 p-2 text-sm text-red-800">
          <b>Déjà affecté(e) à {actuelle.contexte}{actuelle.lieu ? ` (${actuelle.lieu})` : ""}</b> depuis le {fmt(actuelle.depuis)}.
          {transfertPossible ? " Vous pouvez faire le transfert (sortie et nouvelle affectation ensemble)." : " Le site d'origine doit d'abord faire la sortie, sinon l'affectation sera refusée et signalée."}
        </div>
      )}
      {transfertPossible && <Champ label="Motif du transfert" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      <button disabled={!cleRessource || (transfertPossible && motif.trim().length < 4)} onClick={async () => { if (await envoyer(!!transfertPossible)) onClose(); }}
        className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2">
        {transfertPossible ? <><ArrowRightLeft className="w-4 h-4" /> Transférer</> : "Affecter"}
      </button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Réglages (Direction) : rôles nominatifs
function Reglages({ cfg, contextes, utilisateurs, onToast }) {
  const [c, setC] = useState(cfg);
  const [envoi, setEnvoi] = useState(false);
  const comptes = utilisateurs.filter((x) => x.actif !== false);
  const bascule = (role, x) => setC((v) => ({ ...v, [role]: v[role].some((y) => y.uid === x.uid) ? v[role].filter((y) => y.uid !== x.uid) : [...v[role], { uid: x.uid, nom: x.nom }] }));
  const sup = (uid) => c.superviseurs.find((s) => s.uid === uid);
  const majSup = (x, champs) => setC((v) => {
    const s = v.superviseurs.find((y) => y.uid === x.uid) || { uid: x.uid, nom: x.nom, sites: [], horsSite: false };
    const n = { ...s, ...champs };
    const reste = v.superviseurs.filter((y) => y.uid !== x.uid);
    return { ...v, superviseurs: n.sites.length || n.horsSite ? [...reste, n] : reste };
  });
  const [qui, setQui] = useState("");
  const enregistrer = async () => { setEnvoi(true); await lancer(onToast, "enregistrerConfigOps", c, "Rôles Opérations enregistrés"); setEnvoi(false); };
  const liste = (role, titre, aide) => (
    <Carte titre={`${titre} (${c[role].length})`}>
      <p className="text-xs text-slate-500">{aide}</p>
      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
        {comptes.map((x) => (
          <label key={x.uid} className="flex items-center gap-2 py-1.5 text-sm">
            <input type="checkbox" checked={c[role].some((y) => y.uid === x.uid)} onChange={() => bascule(role, x)} className="w-4 h-4" />
            <span className="flex-1">{x.nom}</span><span className="text-xs text-slate-400">{x.poste || ""}</span>
          </label>
        ))}
      </div>
    </Carte>
  );
  const choisi = comptes.find((x) => x.uid === qui);
  return (
    <div className="space-y-4">
      {liste("responsables", "Responsable des opérations", "Saisit sur tous les sites et Hors site ; seul à attester la lecture des rapports (lot O3).")}
      {liste("coordinateurs", "Coordinateur", "Saisit sur tous les sites et Hors site ; ne peut pas attester à la place du responsable.")}
      {liste("preenregistreurs", "Superviseur des départs (pré-enregistrement)", "Pré-enregistre les chauffeurs avant départ ; cela ne donne pas la saisie quotidienne des sites.")}
      {liste("maintenance", "Responsable Maintenance (tickets)", "Reçoit les alertes camion 9 jours et panne de plus de 48 h, et suit les tickets Maintenance.")}
      {liste("hse", "Responsable HSE (équipes HSE)", "Déclare les équipes HSE sur tous les sites et consulte le module ; ne saisit ni affectation ni convoi.")}
      <Carte titre={`Superviseurs de site (${c.superviseurs.length})`}>
        {c.superviseurs.map((s) => <div key={s.uid} className="text-sm py-1 border-b border-slate-100"><b>{s.nom}</b> · {s.sites.join(", ") || "—"}{s.horsSite ? " · Hors site" : ""} <button onClick={() => setQui(s.uid)} className="text-xs text-ls-blue-700 underline ml-1">modifier</button></div>)}
        <Champ label="Ajouter ou modifier un superviseur">
          <select value={qui} onChange={(e) => setQui(e.target.value)} className={classeChamp}><option value="">Choisir un compte</option>{comptes.map((x) => <option key={x.uid} value={x.uid}>{x.nom}</option>)}</select>
        </Champ>
        {choisi && (
          <div className="rounded-lg bg-slate-50 p-2 space-y-1">
            <div className="text-xs font-bold text-slate-600">Sites de {choisi.nom}</div>
            <div className="grid grid-cols-2 gap-1 max-h-48 overflow-y-auto">
              {contextes.filter((x) => x !== HORS_SITE).map((site) => (
                <label key={site} className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={!!sup(qui)?.sites.includes(site)} onChange={(e) => majSup(choisi, { sites: e.target.checked ? [...(sup(qui)?.sites || []), site] : (sup(qui)?.sites || []).filter((y) => y !== site) })} /> {site}
                </label>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs font-bold"><input type="checkbox" checked={!!sup(qui)?.horsSite} onChange={(e) => majSup(choisi, { horsSite: e.target.checked, sites: sup(qui)?.sites || [] })} /> Habilité Hors site</label>
          </div>
        )}
      </Carte>
      <button disabled={envoi} onClick={enregistrer} className="w-full py-3 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-sm">{envoi ? "Enregistrement…" : "Enregistrer les rôles"}</button>
    </div>
  );
}
