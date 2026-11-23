// =============================================================
// Module HSE — formations (RH5, décision de David du 10/11/2026), sans FDFP. Logique : functions/shared/hse/formations.js ;
// écriture par commandes (functions/hse-formations.js). Enregistrées par le service HSE (ANKRA KOMET YVES EMMANUEL…) et
// les RH habilitées : thème, date, site, formateur, participants de la liste du personnel avec leur présence et un
// résultat facultatif (acquis / à revoir). RAF, comptabilité et Direction consultent.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Download, Plus, GraduationCap, Users, Filter, CheckCircle2, XCircle, RotateCcw, Award, UserCheck, MessageSquareText, MapPin, CalendarDays, Presentation } from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { appeler, suivreUtilisateurs, suivreSitesAjoutes } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { tousLesSites } from "../../functions/shared/sites.js";
import { personnesOps } from "../../functions/shared/operations/index.js";
import {
  THEMES_PROPOSES, RESULTATS, nettoyerFormation, controlerFormation, filtrerFormations, syntheseFormations, formationsDe, lignesExportFormations,
} from "../../functions/shared/hse/formations.js";
import { Carte, Fenetre, classeChamp, telechargerCsv } from "../caisse/ui";
import { Champ, Bloc, ChoixBoutons, CartePersonne, Recherche, Tuile, initiales } from "./habillageHse";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { Bandeau, ChargementZone } from "../habillage";
import Tableau, { Pastille } from "../Tableau";
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import FicheActivite from "../FicheActivite";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const jour = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const heure = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");
const AUTRE = "__autre";
const COULEUR_RESULTAT = { acquis: "bg-emerald-100 text-emerald-800", a_revoir: "bg-orange-100 text-orange-800" };

function useDonnees() {
  const [formations, setFormations] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [personnel, setPersonnel] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => onSnapshot(collection(db, "hse_formations"), (s) => setFormations(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { setErreur(e); setFormations([]); }), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const personnes = useMemo(() => personnesOps(personnel?.personnel || [], utilisateurs), [personnel, utilisateurs]);
  const sites = useMemo(() => tousLesSites(sitesAjoutes), [sitesAjoutes]);
  return { formations, erreur, personnes, sites };
}

/** Tuile de chiffre du bandeau : même taille que ses voisines, contenu centré */
const Chiffre = ({ libelle, valeur }) => (
  <div className="rounded-2xl p-3 border bg-white/10 border-white/15 text-center min-w-0">
    <div className="text-[10.5px] font-bold text-white/80 leading-tight">{libelle}</div>
    <div className="text-xl font-black leading-tight font-chiffres tabular-nums">{valeur}</div>
  </div>
);

/** Fiche d'une formation (fiche d'activité commune, rapport PDF) */
function ficheFormation(f) {
  return {
    titre: `Formation HSE — ${f.theme}`,
    sousTitre: `${jour(f.date)} · ${f.site}${f.annulee ? " · ANNULÉE" : ""}`,
    rubrique: "FORMATION HSE",
    nomFichier: `formation-hse-${f.date}`,
    sections: [
      { titre: "Formation", lignes: [["Thème", f.theme], ["Date", jour(f.date)], ["Site", f.site], ["Formateur", f.formateur], ["Durée", f.duree],
        ["Participants", `${(f.participants || []).filter((p) => p.present).length} présent(s) sur ${(f.participants || []).length}`],
        ["Enregistrée par", `${f.par?.nom || ""} le ${heure(f.at)}`], ["Annulée", f.annulee ? `${f.annulee.par?.nom} : ${f.annulee.motif}` : ""]] },
      { titre: "Participants", tableau: { head: ["Nom", "Matricule", "Poste", "Présence", "Résultat"],
        body: (f.participants || []).map((p) => [p.nom, p.matricule || "", p.poste || "", p.present ? "Présent" : "Absent", RESULTATS[p.resultat] || ""]) } },
      { titre: "Observations", liste: f.observations ? [f.observations] : [] },
      { titre: "Historique", tableau: { head: ["Date", "Action", "Par", "Note"], body: (f.histo || []).map((h) => [heure(h.at), h.action, h.par?.nom, h.note || ""]) } },
    ],
  };
}

/** Saisie ou correction d'une formation */
function EditeurFormation({ initial, personnes, sites, onFermer, onToast }) {
  const theme0 = initial?.theme || "";
  const [v, setV] = useState(() => ({
    theme: theme0, autre: !!theme0 && !THEMES_PROPOSES.includes(theme0), date: initial?.date || aujourdhui(), site: initial?.site || "",
    formateur: initial?.formateur || "", duree: initial?.duree || "", observations: initial?.observations || "",
    participants: (initial?.participants || []).map((p) => ({ cle: p.cle, present: p.present !== false, resultat: p.resultat || "" })), motif: "",
  }));
  const [occupe, setOccupe] = useState(false);
  const set = (k, x) => setV((a) => ({ ...a, [k]: x }));
  const nomDe = useMemo(() => new Map([...personnes.map((p) => [p.cle, p]), ...(initial?.participants || []).filter((p) => !personnes.some((x) => x.cle === p.cle)).map((p) => [p.cle, p])]), [personnes, initial]);
  const options = useMemo(() => personnes.map((p) => ({ valeur: p.cle, libelle: `${p.nom}${p.poste ? ` — ${p.poste}` : ""}` })), [personnes]);
  const cocher = (cles) => setV((a) => ({ ...a, participants: cles.map((cle) => a.participants.find((p) => p.cle === cle) || { cle, present: true, resultat: "" }) }));
  const majP = (cle, c) => setV((a) => ({ ...a, participants: a.participants.map((p) => (p.cle === cle ? { ...p, ...c, ...(c.present === false ? { resultat: "" } : {}) } : p)) }));
  const saisie = nettoyerFormation(v);
  const erreur = controlerFormation(saisie, { aujourdhui: aujourdhui(), sites }) || (initial && v.motif.trim().length < 4 ? "Indiquer le motif de la modification." : null);
  const enregistrer = async () => {
    setOccupe(true);
    try {
      if (initial) await appeler("modifierFormationHse", { ...saisie, id: initial.id, motif: v.motif });
      else await appeler("enregistrerFormationHse", saisie);
      onToast?.(initial ? "✅ Formation modifiée" : "✅ Formation enregistrée");
      onFermer();
    } catch (e) { onToast?.(e.message || String(e), "err"); } finally { setOccupe(false); }
  };
  return (
    <Fenetre titre={initial ? "Modifier la formation" : "Nouvelle formation HSE"} onClose={onFermer}>
      <div className="rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white p-3.5 shadow-lg flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><GraduationCap className="w-6 h-6" /></span>
        <div className="min-w-0">
          <div className="font-black leading-tight break-words">{v.theme || "Thème à choisir"}</div>
          <div className="text-xs text-white/80 break-words">{[jour(v.date), v.site, v.duree].filter((x) => x && x !== "—").join(" · ") || "Date, site, durée"}</div>
          <div className="text-xs text-white/80">{v.participants.filter((p) => p.present).length} présent(s) sur {v.participants.length} participant(s)</div>
        </div>
      </div>
      <Bloc Icone={Presentation} titre="La formation" teinte="indigo" className="!p-3">
      <Champ label="Thème" requis>
        <Select value={v.autre ? AUTRE : v.theme} onChange={(e) => (e.target.value === AUTRE ? setV((a) => ({ ...a, autre: true, theme: "" })) : setV((a) => ({ ...a, autre: false, theme: e.target.value })))} className={classeChamp} recherche>
          <option value="">— Choisir le thème —</option>
          {THEMES_PROPOSES.map((t) => <option key={t} value={t}>{t}</option>)}
          <option value={AUTRE}>Autre (à préciser)</option>
        </Select>
        {v.autre && <input value={v.theme} onChange={(e) => set("theme", e.target.value)} placeholder="Thème de la formation" className={`${classeChamp} mt-1`} />}
      </Champ>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Date" requis><input type="date" max={aujourdhui()} value={v.date} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
        <Champ label="Durée"><input value={v.duree} onChange={(e) => set("duree", e.target.value)} placeholder="ex. 4 h, 2 jours" className={classeChamp} /></Champ>
      </div>
      <Champ label="Site" requis>
        <Select value={v.site} onChange={(e) => set("site", e.target.value)} className={classeChamp} recherche>
          <option value="">— Choisir le site —</option>
          {sites.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </Champ>
      <Champ label="Formateur (nom ou organisme)" requis Icone={UserCheck} teinte="vert"><input value={v.formateur} onChange={(e) => set("formateur", e.target.value)} placeholder="ex. ANKRA KOMET YVES EMMANUEL, cabinet…" className={classeChamp} /></Champ>
      </Bloc>
      <Bloc Icone={Users} titre={`Participants (${v.participants.length})`} teinte="rose" className="!p-3">
        <ListeCoches options={options} valeurs={v.participants.map((p) => p.cle)} onChange={cocher} vide="Rechercher et cocher dans la liste du personnel…" className={classeChamp} />
        {v.participants.length > 0 && (
          <ul className="space-y-2">
            {v.participants.map((p) => {
              const n = nomDe.get(p.cle);
              return (
                <li key={p.cle} className={`rounded-2xl border-2 p-2.5 space-y-2 ${p.present ? "border-emerald-200 bg-emerald-50/40" : "border-red-200 bg-red-50/40"}`}>
                  <div className="flex items-center gap-2.5">
                    <span className={`w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${p.present ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>{initiales(n?.nom || p.cle)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-800 leading-tight break-words">{n?.nom || p.cle}</div>
                      <div className="text-[11px] text-slate-500 break-words">{n?.poste || "Fonction non renseignée"}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 rounded-xl overflow-hidden border-2 border-slate-200 text-xs font-bold">
                    <button type="button" onClick={() => majP(p.cle, { present: true })} className={`py-2 flex items-center justify-center gap-1 ${p.present ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white" : "bg-white text-slate-600"}`}><CheckCircle2 className="w-4 h-4" />Présent</button>
                    <button type="button" onClick={() => majP(p.cle, { present: false })} className={`py-2 flex items-center justify-center gap-1 ${!p.present ? "bg-gradient-to-r from-red-600 to-red-500 text-white" : "bg-white text-slate-600"}`}><XCircle className="w-4 h-4" />Absent</button>
                  </div>
                  {p.present && (
                    <ChoixBoutons value={p.resultat} onChange={(r) => majP(p.cle, { resultat: p.resultat === r ? "" : r })} couleur="vert"
                      options={Object.entries(RESULTATS).map(([k, l]) => [k, l, k === "acquis" ? Award : RotateCcw])} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {v.participants.length > 0 && <p className="text-[11px] text-slate-500">Résultat facultatif : touchez de nouveau un résultat pour l'effacer.</p>}
      </Bloc>
      <Bloc Icone={MessageSquareText} titre="Observations" teinte="ardoise" className="!p-3">
        <textarea value={v.observations} onChange={(e) => set("observations", e.target.value)} rows={2} className={classeChamp} placeholder="Facultatif" />
        {initial && <Champ label="Motif de la modification" requis><input value={v.motif} onChange={(e) => set("motif", e.target.value)} className={classeChamp} /></Champ>}
      </Bloc>
      {erreur && <p className="text-xs font-bold text-red-700 rounded-xl bg-red-50 border border-red-200 px-3 py-2">{erreur}</p>}
      <button onClick={enregistrer} disabled={occupe || !!erreur} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-2">
        {occupe && <Loader2 className="w-4 h-4 animate-spin" />} {initial ? "Enregistrer la modification" : "Enregistrer la formation"}
      </button>
    </Fenetre>
  );
}

function FenetreAnnulation({ formation, onFermer, onToast }) {
  const [motif, setMotif] = useState("");
  const [occupe, setOccupe] = useState(false);
  const annuler = async () => {
    setOccupe(true);
    try { await appeler("annulerFormationHse", { id: formation.id, motif }); onToast?.("Formation annulée"); onFermer(); }
    catch (e) { onToast?.(e.message || String(e), "err"); } finally { setOccupe(false); }
  };
  return (
    <Fenetre titre="Annuler la formation" onClose={onFermer}>
      <div className="rounded-2xl bg-red-50 border border-red-200 p-3 flex items-start gap-2 text-sm text-red-900"><XCircle className="w-5 h-5 shrink-0" /><span>« {formation.theme} » du {jour(formation.date)} restera visible, barrée, avec le motif. Elle ne comptera plus dans les chiffres.</span></div>
      <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. saisie en double" className={classeChamp} /></Champ>
      <button onClick={annuler} disabled={occupe || motif.trim().length < 4} className="w-full py-3.5 bg-gradient-to-r from-red-600 to-red-500 rounded-2xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">{occupe ? "Annulation…" : "Annuler la formation"}</button>
    </Fenetre>
  );
}

export default function FormationsHse({ session, gere, onToast }) {
  const { formations, erreur, personnes, sites } = useDonnees();
  const [onglet, setOnglet] = useState("liste");
  const [f, setF] = useState({ du: `${aujourdhui().slice(0, 4)}-01-01`, au: aujourdhui(), site: "", q: "" });
  const [edition, setEdition] = useState(null); // null | "nouvelle" | formation
  const [ouverte, setOuverte] = useState(null);
  const [annulation, setAnnulation] = useState(null);
  const [personne, setPersonne] = useState("");
  const liste = useMemo(() => filtrerFormations(formations || [], f), [formations, f]);
  const s = syntheseFormations(liste);
  const fiche = ouverte ? (formations || []).find((x) => x.id === ouverte) : null;
  const historique = useMemo(() => (personne ? formationsDe(formations || [], personne) : []), [formations, personne]);
  if (formations === null) return <ChargementZone />;
  return (
    <div className="space-y-4">
      {erreur && <Carte titre="Lecture impossible"><p className="text-sm text-red-700">{erreur.message}</p></Carte>}
      <Bandeau>
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><GraduationCap className="w-6 h-6" /></span>
          <div className="min-w-0">
            <div className="font-black leading-tight">Formations de la période</div>
            <div className="text-xs font-bold text-white/80">Du {jour(f.du)} au {jour(f.au)}{f.site ? ` · ${f.site}` : " · tous les sites"}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Chiffre libelle="Formations" valeur={s.formations} />
          <Chiffre libelle="Participants présents" valeur={s.presents} />
          <Chiffre libelle="Acquis" valeur={s.acquis} />
          <Chiffre libelle="À revoir" valeur={s.aRevoir} />
        </div>
      </Bandeau>
      <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["liste", "Formations", GraduationCap], ["personne", "Par personne", Users]].map(([k, l, I]) => (
          <button key={k} onClick={() => setOnglet(k)} className={`py-2 rounded-full text-sm font-bold flex items-center justify-center gap-1.5 transition ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}><I className="w-4 h-4" /> {l}</button>
        ))}
      </div>
      {onglet === "liste" ? (
        <>
          {gere && <button onClick={() => setEdition("nouvelle")} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md flex items-center justify-center gap-2"><Plus className="w-5 h-5" /> Nouvelle formation</button>}
          <Bloc Icone={Filter} titre="Filtres" teinte="indigo">
            <Recherche value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Rechercher (thème, formateur, participant)" />
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Du"><input type="date" value={f.du} onChange={(e) => setF({ ...f, du: e.target.value })} className={classeChamp} /></Champ>
              <Champ label="Au"><input type="date" value={f.au} onChange={(e) => setF({ ...f, au: e.target.value })} className={classeChamp} /></Champ>
            </div>
            <Champ label="Site">
              <Select value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} className={classeChamp} recherche>
                <option value="">Tous les sites</option>
                {sites.map((x) => <option key={x} value={x}>{x}</option>)}
              </Select>
            </Champ>
            <button onClick={() => telechargerCsv(`formations-hse-${f.du}-${f.au}.csv`, lignesExportFormations(liste))} disabled={!s.formations}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Download className="w-4 h-4" /> Exporter (Excel)</button>
          </Bloc>
          <Tableau lignes={liste} cle={(x) => x.id} vide={gere ? "Aucune formation sur cette période : « Nouvelle formation » pour en enregistrer une." : "Aucune formation sur cette période."}
            largeurMin={640} onLigne={(x) => setOuverte(x.id)} classeLigne={(x) => (x.annulee ? "opacity-50 line-through" : "")}
            colonnes={[
              { titre: "Date", rendu: (x) => jour(x.date) },
              { titre: "Thème", rendu: (x) => <div className="flex items-center gap-2"><span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${TEINTE.indigo}`}><GraduationCap className="w-4 h-4" /></span><b className="min-w-0">{x.theme}</b></div> },
              { titre: "Site", rendu: (x) => <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-slate-400" />{x.site}</span> },
              { titre: "Formateur", rendu: (x) => x.formateur },
              { titre: "Présents", classe: "text-right", rendu: (x) => `${(x.participants || []).filter((p) => p.present).length} / ${(x.participants || []).length}` },
              { titre: "Résultats", rendu: (x) => {
                const a = (x.participants || []).filter((p) => p.resultat === "acquis").length; const r = (x.participants || []).filter((p) => p.resultat === "a_revoir").length;
                return a || r ? <span className="flex gap-1 whitespace-nowrap">{a > 0 && <Pastille classe={COULEUR_RESULTAT.acquis}>{a} acquis</Pastille>}{r > 0 && <Pastille classe={COULEUR_RESULTAT.a_revoir}>{r} à revoir</Pastille>}</span> : "—";
              } },
            ]} />
        </>
      ) : (
        <>
          <Carte titre="Formations d'une personne" Icone={Users} classe={TEINTE.rose}>
            <Select value={personne} onChange={(e) => setPersonne(e.target.value)} className={classeChamp} recherche>
              <option value="">— Choisir dans la liste du personnel —</option>
              {personnes.map((p) => <option key={p.cle} value={p.cle}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
            </Select>
            {personne && (() => {
              const p = personnes.find((x) => x.cle === personne);
              return (
                <>
                  <CartePersonne nom={p?.nom || personne} fonction={p?.poste} infos={p?.site} />
                  <div className="grid grid-cols-3 gap-2">
                    <Tuile libelle="Formations" valeur={historique.length} Icone={GraduationCap} teinte="indigo" />
                    <Tuile libelle="Présent" valeur={historique.filter((x) => x.present).length} Icone={CheckCircle2} teinte="vert" />
                    <Tuile libelle="Acquis" valeur={historique.filter((x) => x.resultat === "acquis").length} Icone={Award} teinte="ambre" />
                  </div>
                </>
              );
            })()}
          </Carte>
          {personne && (
            <Tableau lignes={historique} cle={(x) => x.id} vide="Aucune formation enregistrée pour cette personne." largeurMin={560} onLigne={(x) => setOuverte(x.id)}
              colonnes={[
                { titre: "Date", rendu: (x) => jour(x.date) },
                { titre: "Thème", rendu: (x) => <b>{x.theme}</b> },
                { titre: "Site", rendu: (x) => x.site },
                { titre: "Présence", rendu: (x) => <Pastille classe={x.present ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}>{x.present ? "Présent" : "Absent"}</Pastille> },
                { titre: "Résultat", rendu: (x) => (x.resultat ? <Pastille classe={COULEUR_RESULTAT[x.resultat]}>{RESULTATS[x.resultat]}</Pastille> : "—") },
              ]} />
          )}
        </>
      )}
      {fiche && (
        <FicheActivite fiche={ficheFormation(fiche)} auteur={session?.nom} onClose={() => setOuverte(null)}
          pied={gere && !fiche.annulee ? (
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => { setOuverte(null); setEdition(fiche); }} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm">Modifier</button>
              <button onClick={() => { setOuverte(null); setAnnulation(fiche); }} className="py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black text-sm">Annuler</button>
            </div>
          ) : null} />
      )}
      {edition && <EditeurFormation initial={edition === "nouvelle" ? null : edition} personnes={personnes} sites={sites} onFermer={() => setEdition(null)} onToast={onToast} />}
      {annulation && <FenetreAnnulation formation={annulation} onFermer={() => setAnnulation(null)} onToast={onToast} />}
    </div>
  );
}
