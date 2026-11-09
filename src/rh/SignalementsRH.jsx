// =============================================================
// Formation du 19/10/2026 — point 18 (service RH) : signalements, demandes d'explication, maladie (descente du site)
// et courriers RH (demandes d'explication, lettres d'avertissement) comptés par personne.
// - `EmettreSignalementRH` : Opérations (responsables, coordinateur, superviseurs, dispatcheurs, Maintenance
//   responsable, Direction) : formulaire et « Mes envois » (l'émetteur ne voit que ce qu'il a émis).
// - `SignalementsRH` : onglet du module RH (gestionnaires) : reçus, courriers, compteurs.
// Logique : functions/shared/rh/signalements.js ; écritures : functions/rh-signalements.js.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Loader2, Paperclip, Plus, Flag, Mail } from "lucide-react";
import { EnTeteFiche, GrilleInfos, HistoriqueFiche, TitreSection } from "../vuesFiche";
import Select from "../Select";
import Tableau, { Pastille } from "../Tableau";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { appeler, messageErreur } from "../session";
import {
  SORTES_SIGNALEMENT, MOTIFS_SIGNALEMENT, STATUTS_SIGNALEMENT, SORTES_COURRIER, STATUTS_COURRIER, POPULATIONS,
  nettoyerSignalement, controlerSignalement, compteursCourriers, totauxParPopulation, peutSignalerRH,
} from "../../functions/shared/rh/signalements.js";
import { estChauffeur } from "../../functions/shared/operations/index.js";
import { envoyerPieceRH, suivreMesSignalements, suivreMesCourriers, suivreSignalementsRH, suivreCourriersRH } from "./rh-service";

export { peutSignalerRH };
const auj = () => new Date().toISOString().slice(0, 10);
const jour = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
const quand = (t) => (t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
async function commande(onToast, type, data, message) {
  try { const r = await appeler(type, data); onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return null; }
}
const libelleSorte = (x) => (x.sorte === "avertissement" ? SORTES_COURRIER.avertissement.libelle : SORTES_SIGNALEMENT[x.sorte]?.libelle || SORTES_COURRIER[x.sorte]?.libelle || x.sorte);
const statutDe = (x) => (x.annule ? { libelle: "Annulé", couleur: "bg-slate-200 text-slate-600" } : STATUTS_SIGNALEMENT[x.statut] || STATUTS_COURRIER[x.statut] || { libelle: x.statut, couleur: "" });

/** Liste de personnes : chauffeurs et conducteurs d'abord, recherche */
function ChoixPersonne({ personnes, value, onChange }) {
  const tri = (l) => [...l].sort((a, b) => a.nom.localeCompare(b.nom));
  const ch = tri(personnes.filter(estChauffeur)); const autres = tri(personnes.filter((p) => !estChauffeur(p)));
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={classeChamp} recherche>
      <option value="">Choisir la personne</option>
      {ch.length > 0 && <optgroup label="Chauffeurs et conducteurs d'engins">{ch.map((p) => <option key={p.cle} value={p.cle}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}</optgroup>}
      {autres.length > 0 && <optgroup label="Autre personnel">{autres.map((p) => <option key={p.cle} value={p.cle}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}</optgroup>}
    </Select>
  );
}

/** Pièces jointes (photos ou PDF) envoyées dès qu'elles sont choisies */
function PiecesJointes({ pieces, setPieces, max = 3, onToast, libelle = "Photos / pièces (facultatif)" }) {
  const [envoi, setEnvoi] = useState(false);
  const ajouter = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setEnvoi(true);
    try { const p = await envoyerPieceRH(f); setPieces((l) => [...l, p].slice(0, max)); }
    catch (err) { onToast("❌ Envoi impossible : " + (err?.message || ""), "err"); }
    setEnvoi(false);
  };
  return (
    <Champ label={libelle}>
      <div className="flex flex-wrap gap-2 items-center">
        {pieces.map((p, i) => (
          <span key={p.path} className="px-2 py-1 rounded-full bg-slate-100 text-xs flex items-center gap-1"><Paperclip className="w-3 h-3" />{p.nom || `Pièce ${i + 1}`}
            <button type="button" onClick={() => setPieces((l) => l.filter((x) => x.path !== p.path))} className="text-red-600 font-bold ml-1">×</button></span>
        ))}
        {pieces.length < max && (
          <label className="px-3 py-2 rounded-lg border-2 border-dashed border-slate-300 text-xs font-bold text-slate-600 cursor-pointer">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin inline" /> : "+ Ajouter"}
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={ajouter} disabled={envoi} />
          </label>
        )}
      </div>
    </Champ>
  );
}

// ================================================================ Opérations : émettre vers les RH
export function EmettreSignalementRH({ u, contextes, personnes, siteDefaut = "", onToast, onRetour }) {
  const [f, setF] = useState({ sorte: "signalement", cle: "", site: siteDefaut, date: auj(), motif: "", precision: "", description: "" });
  const [photos, setPhotos] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const [mesSig, setMesSig] = useState(null);
  const [mesCou, setMesCou] = useState(null);
  useEffect(() => suivreMesSignalements(u.uid, setMesSig), [u.uid]);
  useEffect(() => suivreMesCourriers(u.uid, setMesCou), [u.uid]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const erreur = controlerSignalement(nettoyerSignalement(f));
  const envoyer = async () => {
    setEnvoi(true);
    const ok = await commande(onToast, "emettreSignalementRH", { ...f, photos }, `${SORTES_SIGNALEMENT[f.sorte].libelle} envoyé(e) au service RH`);
    if (ok) { setF((x) => ({ ...x, cle: "", motif: "", precision: "", description: "" })); setPhotos([]); }
    setEnvoi(false);
  };
  const mes = [...(mesSig || []), ...(mesCou || [])].sort((a, b) => b.at - a.at);
  return (
    <div className="space-y-4">
      {onRetour && <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Accueil</button>}
      <h2 className="text-xl font-black text-ls-blue-700">Signaler au service RH</h2>
      <Carte titre="Nouveau">
        <div className="grid grid-cols-3 gap-1.5">
          {Object.entries(SORTES_SIGNALEMENT).map(([k, s]) => (
            <button key={k} type="button" onClick={() => set("sorte", k)}
              className={`py-2.5 px-1 rounded-2xl text-xs font-bold border-2 transition ${f.sorte === k ? "bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white border-ls-blue-600 shadow-md" : "bg-white text-slate-700 border-slate-200 shadow-sm"}`}>{s.icone} {s.libelle}</button>
          ))}
        </div>
        <p className="text-xs text-slate-500">{SORTES_SIGNALEMENT[f.sorte].aide}</p>
        <Champ label="Personne concernée" requis><ChoixPersonne personnes={personnes} value={f.cle} onChange={(v) => set("cle", v)} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Site" requis><Select value={f.site} onChange={(e) => set("site", e.target.value)} className={classeChamp}><option value="">Choisir</option>{contextes.map((c) => <option key={c}>{c}</option>)}</Select></Champ>
          <Champ label="Date des faits" requis><input type="date" value={f.date} max={auj()} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
        </div>
        {f.sorte !== "maladie" && (
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Motif" requis><Select value={f.motif} onChange={(e) => set("motif", e.target.value)} className={classeChamp}><option value="">Choisir</option>{MOTIFS_SIGNALEMENT.map((m) => <option key={m}>{m}</option>)}</Select></Champ>
            {f.motif === "Autre" && <Champ label="Préciser" requis><input value={f.precision} onChange={(e) => set("precision", e.target.value)} className={classeChamp} /></Champ>}
          </div>
        )}
        <Champ label={f.sorte === "maladie" ? "Situation (symptômes, descente du site…)" : f.sorte === "explication" ? "Faits reprochés / questions posées à l'agent" : "Faits constatés"} requis>
          <textarea rows={4} value={f.description} onChange={(e) => set("description", e.target.value)} className={classeChamp} />
        </Champ>
        <PiecesJointes pieces={photos} setPieces={setPhotos} onToast={onToast} />
        {erreur && f.cle && <p className="text-xs font-bold text-amber-800">{erreur}</p>}
        <button disabled={!!erreur || envoi} onClick={envoyer} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Envoyer au service RH"}</button>
        <p className="text-[11px] text-slate-500">Le service RH le reçoit tout de suite (notification). Vous voyez ci-dessous ce que vous avez envoyé et sa suite.</p>
      </Carte>
      <Carte titre={`Mes envois (${mes.length})`}>
        {mesSig === null || mesCou === null ? <Loader2 className="w-5 h-5 animate-spin text-ls-blue-700" /> : (
          <Tableau largeurMin={480} lignes={mes} vide="Rien envoyé pour le moment." colonnes={[
            { titre: "Date", rendu: (x) => jour(x.date) },
            { titre: "Type", rendu: (x) => libelleSorte(x) },
            { titre: "Personne", rendu: (x) => <b>{x.personne?.nom}</b> },
            { titre: "Site", rendu: (x) => x.site },
            { titre: "Suite RH", rendu: (x) => <Pastille classe={statutDe(x).couleur}>{statutDe(x).libelle}</Pastille> },
          ]} />
        )}
      </Carte>
    </div>
  );
}

// ================================================================ Module RH : reçus, courriers, compteurs
export function SignalementsRH({ personnes, onToast }) {
  const [onglet, setOnglet] = useVuePersistante("rh-signalements", "recus");
  const [sigs, setSigs] = useState(null);
  const [cous, setCous] = useState(null);
  useEffect(() => suivreSignalementsRH(setSigs), []);
  useEffect(() => suivreCourriersRH(setCous), []);
  const [fiche, setFiche] = useState(null); // { col, x }
  const [nouveau, setNouveau] = useState(null); // { sorte, signalement? }
  if (sigs === null || cous === null) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-700" /></div>;
  const ouverts = sigs.filter((s) => s.statut !== "clos").length;
  const attendues = cous.filter((c) => !c.annule && c.sorte === "explication" && c.statut === "emise").length;
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-black text-ls-blue-700">Signalements et courriers</h2>
      <div className="grid grid-cols-3 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["recus", `Reçus${ouverts ? ` (${ouverts})` : ""}`], ["courriers", `Courriers${attendues ? ` (${attendues})` : ""}`], ["compteurs", "Par personne"]].map(([k, l]) => (
          <button key={k} onClick={() => setOnglet(k)} className={`py-2 rounded-full font-bold text-xs sm:text-sm transition ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>{l}</button>
        ))}
      </div>
      {onglet === "recus" && <Recus sigs={sigs} onFiche={(x) => setFiche({ col: "sig", x })} />}
      {onglet === "courriers" && <Courriers cous={cous} onFiche={(x) => setFiche({ col: "cou", x })} onNouveau={(sorte) => setNouveau({ sorte })} />}
      {onglet === "compteurs" && <Compteurs cous={cous} />}
      {fiche?.col === "sig" && <FicheSignalement s={sigs.find((x) => x.id === fiche.x.id) || fiche.x} cous={cous} onToast={onToast} onClose={() => setFiche(null)}
        onCourrier={(sorte, s) => { setFiche(null); setNouveau({ sorte, signalement: s }); }} />}
      {fiche?.col === "cou" && <FicheCourrier c={cous.find((x) => x.id === fiche.x.id) || fiche.x} onToast={onToast} onClose={() => setFiche(null)} />}
      {nouveau && <NouveauCourrier {...nouveau} personnes={personnes} onToast={onToast} onClose={() => setNouveau(null)} />}
    </div>
  );
}

function Recus({ sigs, onFiche }) {
  const [sorte, setSorte] = useState("");
  const [statut, setStatut] = useState("ouverts");
  const [q, setQ] = useState("");
  const l = sigs.filter((s) => (!sorte || s.sorte === sorte) && (statut === "tous" || (statut === "ouverts" ? s.statut !== "clos" : s.statut === statut))
    && (!q || s.personne?.nom === q));
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Select value={sorte} onChange={(e) => setSorte(e.target.value)} className={classeChamp} aria-label="Type"><option value="">Tous les types</option><option value="signalement">Signalements</option><option value="maladie">Maladie</option></Select>
        <Select value={statut} onChange={(e) => setStatut(e.target.value)} className={classeChamp} aria-label="Suite"><option value="ouverts">À traiter</option>{Object.entries(STATUTS_SIGNALEMENT).map(([k, s]) => <option key={k} value={k}>{s.libelle}</option>)}<option value="tous">Tous</option></Select>
        <Select value={q} onChange={(e) => setQ(e.target.value)} className={classeChamp} recherche aria-label="Personne">
          <option value="">Toutes les personnes</option>
          {[...new Set(sigs.map((x) => x.personne?.nom).filter(Boolean))].sort().map((n) => <option key={n}>{n}</option>)}
        </Select>
      </div>
      <Tableau lignes={l} vide="Aucun signalement." onLigne={onFiche} colonnes={[
        { titre: "Reçu le", rendu: (x) => quand(x.at) },
        { titre: "Type", rendu: (x) => `${SORTES_SIGNALEMENT[x.sorte]?.icone || ""} ${libelleSorte(x)}` },
        { titre: "Personne", rendu: (x) => <><b>{x.personne?.nom}</b><div className="text-[11px] text-slate-500">{x.personne?.poste}</div></> },
        { titre: "Site", rendu: (x) => x.site },
        { titre: "Motif", rendu: (x) => (x.motif === "Autre" ? x.precision : x.motif) },
        { titre: "Émis par", rendu: (x) => x.par?.nom },
        { titre: "Suite", rendu: (x) => <Pastille classe={statutDe(x).couleur}>{statutDe(x).libelle}</Pastille> },
      ]} />
    </>
  );
}

function Courriers({ cous, onFiche, onNouveau }) {
  const [sorte, setSorte] = useState("");
  const [q, setQ] = useState("");
  const l = cous.filter((c) => (!sorte || c.sorte === sorte) && (!q || c.personne?.nom === q));
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => onNouveau("explication")} className="py-2.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md text-sm flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Demande d'explication</button>
        <button onClick={() => onNouveau("avertissement")} className="py-2.5 rounded-full bg-gradient-to-r from-red-700 to-red-500 text-white font-black shadow-md text-sm flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Lettre d'avertissement</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={sorte} onChange={(e) => setSorte(e.target.value)} className={classeChamp} aria-label="Type"><option value="">Tous les courriers</option>{Object.entries(SORTES_COURRIER).map(([k, s]) => <option key={k} value={k}>{s.libelle}</option>)}</Select>
        <Select value={q} onChange={(e) => setQ(e.target.value)} className={classeChamp} recherche aria-label="Personne">
          <option value="">Toutes les personnes</option>
          {[...new Set(cous.map((x) => x.personne?.nom).filter(Boolean))].sort().map((n) => <option key={n}>{n}</option>)}
        </Select>
      </div>
      <Tableau lignes={l} vide="Aucun courrier." onLigne={onFiche} classeLigne={(c) => (c.annule ? "opacity-50" : "")} colonnes={[
        { titre: "Date", rendu: (x) => jour(x.date) },
        { titre: "Courrier", rendu: (x) => SORTES_COURRIER[x.sorte]?.libelle },
        { titre: "Personne", rendu: (x) => <><b>{x.personne?.nom}</b><div className="text-[11px] text-slate-500">{POPULATIONS[x.personne?.population] || ""}</div></> },
        { titre: "Objet", rendu: (x) => x.objet },
        { titre: "Origine", rendu: (x) => (x.origine === "operations" ? `Opérations (${x.par?.nom})` : "RH") },
        { titre: "État", rendu: (x) => <Pastille classe={statutDe(x).couleur}>{statutDe(x).libelle}</Pastille> },
      ]} />
    </>
  );
}

function Compteurs({ cous }) {
  const [annee, setAnnee] = useState(String(new Date().getFullYear()));
  const [pop, setPop] = useState("");
  const annees = [...new Set([String(new Date().getFullYear()), ...cous.map((c) => String(c.date || "").slice(0, 4)).filter(Boolean)])].sort().reverse();
  const lignes = useMemo(() => compteursCourriers(cous, { annee }), [cous, annee]);
  const totaux = totauxParPopulation(lignes);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Select value={annee} onChange={(e) => setAnnee(e.target.value)} className={classeChamp} aria-label="Année"><option value="">Toutes les années</option>{annees.map((a) => <option key={a}>{a}</option>)}</Select>
        <Select value={pop} onChange={(e) => setPop(e.target.value)} className={classeChamp} aria-label="Population"><option value="">Tout le personnel</option>{Object.entries(POPULATIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {Object.entries(POPULATIONS).map(([k, l]) => (
          <div key={k} className="rounded-2xl bg-white border border-slate-200 shadow-sm p-2.5">
            <div className="text-[11px] font-bold uppercase text-slate-500">{l}</div>
            <div className="text-lg font-black text-red-700">{totaux[k].avertissement} <span className="text-xs font-bold text-slate-500">avertissement(s)</span></div>
            <div className="text-sm font-bold text-ls-blue-800">{totaux[k].explication} <span className="text-xs text-slate-500">demande(s) d'explication</span></div>
          </div>
        ))}
      </div>
      <Tableau largeurMin={480} lignes={lignes.filter((l) => !pop || l.population === pop)} cle={(l) => l.cle} vide="Aucun courrier sur la période." colonnes={[
        { titre: "Personne", rendu: (x) => <><b>{x.nom}</b><div className="text-[11px] text-slate-500">{x.poste}</div></> },
        { titre: "Population", rendu: (x) => POPULATIONS[x.population] },
        { titre: "Avertissements", classe: "text-right", rendu: (x) => <b className={x.avertissement ? "text-red-700" : ""}>{x.avertissement}</b> },
        { titre: "Explications", classe: "text-right", rendu: (x) => x.explication },
        { titre: "Dernier", rendu: (x) => jour(x.dernier) },
      ]} />
    </>
  );
}

// Couleur du liseré des fiches (habillage du 09/11/2026)
const COULEUR_STATUT = { recu: "#F59E0B", en_cours: "#2E78D0", clos: "#00B050", emise: "#F59E0B", repondue: "#2E78D0", remise: "#2E78D0", close: "#00B050" };
const couleurFiche = (x) => (x.annule ? "#7F7F7F" : COULEUR_STATUT[x.statut] || "#2E78D0");
const Pieces = ({ liste }) => (liste || []).length ? (
  <div className="flex flex-wrap gap-2">{liste.map((p, i) => <a key={p.path || i} href={p.url} target="_blank" rel="noreferrer" className="px-2 py-1 rounded-full bg-slate-100 text-xs font-bold text-ls-blue-700 flex items-center gap-1"><Paperclip className="w-3 h-3" />{p.nom || `Pièce ${i + 1}`}</a>)}</div>
) : null;

function FicheSignalement({ s, cous, onToast, onClose, onCourrier }) {
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const agir = async (action, message) => { setEnvoi(true); if (await commande(onToast, "traiterSignalementRH", { id: s.id, action, texte: note }, message)) setNote(""); setEnvoi(false); };
  const courrier = s.courrierId ? cous.find((c) => c.id === s.courrierId) : null;
  return (
    <Fenetre titre={`${SORTES_SIGNALEMENT[s.sorte]?.icone || ""} ${libelleSorte(s)} — ${s.personne?.nom}`} onClose={onClose}>
      <div className="space-y-3 mb-3">
        <EnTeteFiche Icone={Flag} surTitre={libelleSorte(s)} numero={`Faits du ${jour(s.date)}`} mono={false} couleur={couleurFiche(s)}
          etiquette={<Pastille classe={statutDe(s).couleur}>{statutDe(s).libelle}</Pastille>} titre={s.personne?.nom}
          meta={[s.personne?.poste, s.personne?.matricule, s.site]}>
          {s.description && <p className="text-sm whitespace-pre-wrap rounded-xl bg-slate-50 border-l-4 border-ls-blue-300 px-3 py-2 text-slate-800">{s.description}</p>}
          <Pieces liste={s.photos} />
        </EnTeteFiche>
        <GrilleInfos items={[["Motif", s.motif === "Autre" ? s.precision : s.motif], s.sorte === "maladie" && ["Descente du site", s.descente ? "Oui" : "Non"],
          ["Émis par", `${s.par?.nom || "—"} le ${quand(s.at)}`], courrier && ["Courrier établi", `${SORTES_COURRIER[courrier.sorte]?.libelle} du ${jour(courrier.date)} — ${courrier.objet}`]].filter(Boolean)} />
        {(s.traitements || []).length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3"><TitreSection compteur={s.traitements.length}>Suivi</TitreSection>
            <HistoriqueFiche lignes={s.traitements.slice().reverse().map((t) => ({ quand: quand(t.at), titre: t.action, par: t.par?.nom, note: t.texte }))} /></div>
        )}
      </div>
      {s.statut !== "clos" && (<>
        <Champ label="Note / décision"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          {s.statut === "recu" && <button disabled={envoi} onClick={() => agir("prendre", "Pris en charge")} className="py-2.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-sm font-bold text-sm">Prendre en charge</button>}
          <button disabled={envoi || note.trim().length < 4} onClick={() => agir("noter", "Note ajoutée")} className="py-2.5 rounded-full bg-slate-100 disabled:opacity-50 font-bold text-sm">Ajouter la note</button>
          <button disabled={envoi || note.trim().length < 4} onClick={() => agir("clore", "Signalement clos")} className="py-2.5 rounded-lg bg-emerald-600 disabled:bg-slate-300 text-white font-bold text-sm">Clore avec cette décision</button>
        </div>
        {s.sorte === "signalement" && !s.courrierId && (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => onCourrier("explication", s)} className="py-2.5 rounded-lg border-2 border-ls-blue-700 text-ls-blue-700 font-bold text-xs">Établir une demande d'explication</button>
            <button onClick={() => onCourrier("avertissement", s)} className="py-2.5 rounded-lg border-2 border-red-700 text-red-700 font-bold text-xs">Établir une lettre d'avertissement</button>
          </div>
        )}
        {s.sorte === "maladie" && <p className="text-[11px] text-slate-500">Le congé maladie (certificat) s'enregistre ensuite dans l'onglet Congés.</p>}
      </>)}
    </Fenetre>
  );
}

function FicheCourrier({ c, onToast, onClose }) {
  const [note, setNote] = useState("");
  const [doc, setDoc] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const agir = async (action, message) => { setEnvoi(true); if (await commande(onToast, "suivreCourrierRH", { id: c.id, action, texte: note, document: doc[0] || null }, message)) { setNote(""); setDoc([]); } setEnvoi(false); };
  return (
    <Fenetre titre={`${SORTES_COURRIER[c.sorte]?.libelle} — ${c.personne?.nom}`} onClose={onClose}>
      <div className="space-y-3 mb-3">
        <EnTeteFiche Icone={Mail} surTitre={SORTES_COURRIER[c.sorte]?.libelle} numero={`Du ${jour(c.date)}`} mono={false} couleur={couleurFiche(c)}
          etiquette={<Pastille classe={statutDe(c).couleur}>{statutDe(c).libelle}</Pastille>} titre={c.personne?.nom}
          meta={[c.personne?.poste, POPULATIONS[c.personne?.population], c.site]}>
          {c.objet && <div className="text-sm"><span className="text-slate-500">Objet : </span><b>{c.objet}</b></div>}
          {c.texte && <p className="text-sm whitespace-pre-wrap rounded-xl bg-slate-50 border-l-4 border-ls-blue-300 px-3 py-2 text-slate-800">{c.texte}</p>}
          <Pieces liste={[c.document, ...(c.photos || [])].filter(Boolean).filter((p, i, l) => l.findIndex((x) => x.path === p.path) === i)} />
          <div className="text-xs text-slate-500">Établi par {c.par?.nom} ({c.origine === "operations" ? "Opérations" : "RH"}) le {quand(c.at)}</div>
        </EnTeteFiche>
        {c.reponse && (<div className="rounded-2xl bg-ls-blue-50 border border-ls-blue-200 p-3 text-sm space-y-1"><div className="text-[11px] font-black uppercase tracking-wide text-ls-blue-800">Réponse de l'agent · {quand(c.reponse.at)}</div><div className="whitespace-pre-wrap">{c.reponse.texte}</div><Pieces liste={c.reponse.document ? [c.reponse.document] : []} /></div>)}
        {(c.histo || []).length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3"><TitreSection compteur={c.histo.length}>Suivi</TitreSection>
            <HistoriqueFiche lignes={c.histo.slice().reverse().map((h) => ({ quand: quand(h.at), titre: h.action, par: h.par?.nom, note: h.texte }))} /></div>
        )}
      </div>
      {!c.annule && (<>
        <Champ label={c.sorte === "explication" && !c.reponse ? "Réponse de l'agent / note" : "Note"}><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
        <PiecesJointes pieces={doc} setPieces={setDoc} max={1} onToast={onToast} libelle="Document (réponse écrite, courrier signé)" />
        <div className="grid grid-cols-3 gap-2">
          <button disabled={envoi || (note.trim().length < 4 && !doc.length)} onClick={() => agir("repondre", "Réponse enregistrée")} className="py-2.5 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white font-bold text-xs">Enregistrer la réponse</button>
          {c.statut !== "close" && <button disabled={envoi} onClick={() => agir("classer", "Courrier classé")} className="py-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold shadow-sm font-bold text-xs">Classer</button>}
          <button disabled={envoi || note.trim().length < 4} onClick={() => agir("annuler", "Courrier annulé")} className="py-2.5 rounded-full bg-slate-100 disabled:opacity-50 text-red-700 font-bold text-xs">Annuler (motif)</button>
        </div>
      </>)}
    </Fenetre>
  );
}

function NouveauCourrier({ sorte: sorteInit, signalement, personnes, onToast, onClose }) {
  const [f, setF] = useState({ sorte: sorteInit, cle: signalement?.personne?.cle || "", date: auj(), objet: signalement ? (signalement.motif === "Autre" ? signalement.precision : signalement.motif) : "", texte: "", site: signalement?.site || "" });
  const [doc, setDoc] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const ok = f.sorte && f.cle && f.objet.trim().length >= 4 && f.date;
  return (
    <Fenetre titre={SORTES_COURRIER[f.sorte]?.libelle || "Courrier"} onClose={onClose}>
      <div className="grid grid-cols-2 gap-1.5">
        {Object.entries(SORTES_COURRIER).map(([k, s]) => <button key={k} type="button" onClick={() => set("sorte", k)} className={`py-2 rounded-full text-xs font-bold border-2 transition ${f.sorte === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-ls-blue-600 shadow" : "bg-white border-slate-200"}`}>{s.libelle}</button>)}
      </div>
      {signalement && <p className="text-xs text-slate-600">Lié au signalement du {jour(signalement.date)} ({signalement.site}).</p>}
      <Champ label="Personne" requis><ChoixPersonne personnes={personnes} value={f.cle} onChange={(v) => set("cle", v)} /></Champ>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Date du courrier" requis><input type="date" value={f.date} max={auj()} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Site"><input value={f.site} onChange={(e) => set("site", e.target.value)} className={classeChamp} /></Champ>
      </div>
      <Champ label="Objet" requis><input value={f.objet} onChange={(e) => set("objet", e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Texte du courrier"><textarea rows={5} value={f.texte} onChange={(e) => set("texte", e.target.value)} className={classeChamp} /></Champ>
      <PiecesJointes pieces={doc} setPieces={setDoc} max={1} onToast={onToast} libelle="Courrier signé (photo ou PDF, facultatif)" />
      <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); if (await commande(onToast, "enregistrerCourrierRH", { ...f, signalementId: signalement?.id || null, document: doc[0] || null }, "Courrier enregistré")) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}
