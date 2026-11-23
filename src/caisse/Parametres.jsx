// Paramètres de la caisse : modifiables par la DG, consultables par les autres (la RAF ajoute une personne au personnel).
import Select from "../Select";
import { EnTetePage } from "../habillage";
import React, { useEffect, useState } from "react";
import { Plus, Trash2, Save, Loader2, Lock, Users, Download, Pencil, Settings, MapPin, AlertTriangle, CreditCard, UtensilsCrossed, ShieldCheck, BellRing, Car, Disc3, Ruler, ListChecks } from "lucide-react";
import EditeurListe from "../EditeurListe";
import { ROLES, ROLE_COURT, validerConfig, norm, trierPersonnel, nomsProches, cleMotsTries, siteDuPersonnel, correspondRecherche } from "../../functions/shared/caisse/index.js";
import { messageErreur } from "../session";
import { commandeCaisse } from "./caisse-service";
import { Carte, Champ, Fenetre, classeChamp } from "./ui";
import Tableau, { Pastille } from "../Tableau";
import { confirmer } from "../Dialogues";

const ROLES_VALIDATEURS = Object.keys(ROLES).filter((r) => !["SUP", "CAISSE", "COURSIER", "N1", "HSE"].includes(r));
const copie = (c) => JSON.parse(JSON.stringify(c));
const lignes = (l) => (l || []).join("\n");
const versListe = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);

export default function Parametres({ config, utilisateurs, personnel, sitesAjoutes = [], onToast, lectureSeule, ajoutPersonne }) {
  const [c, setC] = useState(() => copie(config));
  const [modifie, setModifie] = useState(false);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => { if (!modifie) setC(copie(config)); }, [config, modifie]);

  const maj = (fn) => { setC((x) => { const y = copie(x); fn(y); return y; }); setModifie(true); };
  const { erreurs } = validerConfig(c);
  const ro = lectureSeule;

  const enregistrer = async () => {
    if (erreurs.length) { onToast(erreurs[0], "err"); return; }
    setEnCours(true);
    try {
      await commandeCaisse("enregistrerConfigCaisse", { config: c });
      setModifie(false);
      onToast("Paramètres enregistrés");
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };

  const equipe = utilisateurs.filter((u) => u.roleCaisse && u.actif !== false);

  return (
    <div className="space-y-4 min-w-0">
      <EnTetePage Icone={Settings} titre="Paramètres de la caisse" sousTitre="Types de dépenses, circuits, listes, sites et personnel" />
      {ro && (
        <div className="flex items-start gap-3 rounded-2xl bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700 shadow-sm">
          <span className="w-8 h-8 rounded-xl bg-slate-600 text-white flex items-center justify-center shrink-0"><Lock className="w-4 h-4" /></span> {ajoutPersonne === "chauffeurs"
            ? "Consultation seulement, sauf l’ajout d’un chauffeur ou conducteur d’engins : les autres paramètres sont modifiés par la Direction générale."
            : ajoutPersonne
            ? "Consultation seulement, sauf l’ajout d’une personne au personnel : les autres paramètres sont modifiés par la Direction générale."
            : "Consultation seulement : les paramètres sont modifiés par la Direction générale."}
        </div>
      )}

      {/* Hors du fieldset : la RAF, en consultation pour le reste, peut ajouter une personne */}
      <CartePersonnel personnel={personnel} sites={config.sites} onToast={onToast} lectureSeule={ro} ajoutPersonne={ajoutPersonne} />

      <fieldset disabled={ro || enCours} className="space-y-4 min-w-0">

      <Carte titre="Général">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Champ label="Frais de transfert mobile money (%)">
            <input type="number" min="0" max="10" step="0.1" value={c.fraisPct} onChange={(e) => maj((y) => { y.fraisPct = e.target.value === "" ? "" : Number(e.target.value); })} className={classeChamp} />
          </Champ>
          <Champ label="Seuil d’alerte du solde de caisse (F)">
            <input type="number" min="0" step="1000" value={c.seuilSolde ?? ""} onChange={(e) => maj((y) => { y.seuilSolde = e.target.value === "" ? "" : Number(e.target.value); })} className={classeChamp} />
          </Champ>
          <Champ label="Nom du dépôt (stock pneus)">
            <input value={c.depot} onChange={(e) => maj((y) => { y.depot = e.target.value; })} className={classeChamp} />
          </Champ>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={!!c.dgPartout} onChange={(e) => maj((y) => { y.dgPartout = e.target.checked; })} className="w-4 h-4 mt-0.5" />
          <span>La DG peut valider n’importe quelle étape du circuit</span>
        </label>
      </Carte>

      <Carte titre="Paliers de validation (selon le total)">
        {c.seuils.map((s, i) => {
          const dernier = i === c.seuils.length - 1;
          return (
            <div key={i} className="rounded-2xl border border-slate-200 border-l-[5px] border-l-ls-blue-500 bg-white shadow-sm p-3 space-y-2">
              <div className="flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-ls-blue-700 text-white text-[11px] font-black flex items-center justify-center">{i + 1}</span><span className="text-xs font-black text-ls-blue-700">Palier {i + 1}</span></div>
              <div className="grid grid-cols-2 gap-2">
                <Champ label="Nom"><input value={s.nom} onChange={(e) => maj((y) => { y.seuils[i].nom = e.target.value; })} className={classeChamp} /></Champ>
                <Champ label={dernier ? "Plafond (aucun : dernier palier)" : "Plafond (F)"}>
                  <input type="number" inputMode="numeric" value={s.max ?? ""} disabled={dernier}
                    onChange={(e) => maj((y) => { y.seuils[i].max = e.target.value === "" ? null : Number(e.target.value); })} className={classeChamp} />
                </Champ>
              </div>
              <Champ label="Validation">
                <Select value={s.mode} onChange={(e) => maj((y) => { y.seuils[i].mode = e.target.value; })} className={classeChamp}>
                  <option value="un">Un seul des rôles cochés suffit</option>
                  <option value="tous">Tous les rôles cochés, dans l’ordre</option>
                </Select>
              </Champ>
              <div className="flex flex-wrap gap-3 text-sm">
                {ROLES_VALIDATEURS.map((r) => (
                  <label key={r} className={`flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-xs font-bold ${s.roles.includes(r) ? "border-ls-blue-500 bg-ls-blue-50 text-ls-blue-800" : "border-slate-200"}`}>
                    <input type="checkbox" checked={s.roles.includes(r)} className="w-3.5 h-3.5"
                      onChange={(e) => maj((y) => { const l = y.seuils[i].roles.filter((x) => x !== r); if (e.target.checked) l.push(r); y.seuils[i].roles = ROLES_VALIDATEURS.filter((x) => l.includes(x)); })} />
                    {ROLE_COURT[r]}
                  </label>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={!!s.photo} onChange={(e) => maj((y) => { y.seuils[i].photo = e.target.checked; })} className="w-4 h-4" /> Photo du justificatif obligatoire
                </label>
                {c.seuils.length > 1 && !ro && (
                  <button type="button" onClick={() => maj((y) => { y.seuils.splice(i, 1); y.seuils[y.seuils.length - 1].max = null; })} aria-label="Supprimer le palier" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
            </div>
          );
        })}
        {!ro && (
          <button type="button" onClick={() => maj((y) => {
            const n = y.seuils.length;
            const precedent = n > 1 ? y.seuils[n - 2].max || 0 : 0;
            y.seuils[n - 1].max = precedent ? precedent * 2 : 100000;
            y.seuils.push({ nom: `Palier ${n + 1}`, max: null, mode: "tous", roles: ["RAF", "DG"], photo: true });
          })} className="flex items-center gap-1 px-3 py-2 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter un palier</button>
        )}
      </Carte>

      <Carte titre="Services">
        {c.services.map((s, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto] gap-2 items-end">
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Service"><input value={s.nom} onChange={(e) => maj((y) => { y.services[i].nom = e.target.value; })} className={classeChamp} /></Champ>
              <Champ label="Responsable">
                <Select value={s.role} onChange={(e) => maj((y) => { y.services[i].role = e.target.value; })} className={classeChamp}>
                  {ROLES_VALIDATEURS.map((r) => <option key={r} value={r}>{ROLE_COURT[r]}</option>)}
                </Select>
              </Champ>
              <label className="col-span-2 flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={!!s.prealable} onChange={(e) => maj((y) => { y.services[i].prealable = e.target.checked; })} className="w-4 h-4" />
                Accord préalable du responsable avant la validation financière
              </label>
            </div>
            {!ro && <button type="button" onClick={() => maj((y) => { y.services.splice(i, 1); })} aria-label="Supprimer le service" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><Trash2 className="w-4 h-4" /></button>}
          </div>
        ))}
        {!ro && <button type="button" onClick={() => maj((y) => { y.services.push({ nom: "", prealable: false, role: "RAF" }); })} className="flex items-center gap-1 px-3 py-2 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter un service</button>}
      </Carte>

      <Carte titre="Types de dépense">
        {c.types.map((t, i) => (
          <div key={t.k || i} className="rounded-2xl border border-slate-200 border-l-[5px] border-l-ls-orange-500 bg-white shadow-sm p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Nom"><input value={t.nom} onChange={(e) => maj((y) => { y.types[i].nom = e.target.value; if (!y.types[i].k) y.types[i].k = codeType(e.target.value, y.types); })} className={classeChamp} /></Champ>
              <Champ label="Service">
                <Select value={t.service} onChange={(e) => maj((y) => { y.types[i].service = e.target.value; })} className={classeChamp}>
                  {c.services.map((s) => <option key={s.nom}>{s.nom}</option>)}
                </Select>
              </Champ>
              <Champ label="Poste (tableau de bord)" className="col-span-2"><input value={t.poste} onChange={(e) => maj((y) => { y.types[i].poste = e.target.value; })} className={classeChamp} /></Champ>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!t.photo || t.k === "ration"} disabled={t.k === "ration"} onChange={(e) => maj((y) => { y.types[i].photo = e.target.checked; })} className="w-4 h-4" /> Photo obligatoire{t.k === "ration" ? " (imposée)" : ""}</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!t.camion} onChange={(e) => maj((y) => { y.types[i].camion = e.target.checked; })} className="w-4 h-4" /> Camion recommandé</label>
              {!ro && !["pieces", "pneu"].includes(t.k) && i !== c.types.length - 1 && (
                <button type="button" onClick={() => maj((y) => { y.types.splice(i, 1); })} aria-label="Supprimer le type" className="ml-auto p-2 rounded-xl text-slate-500 hover:bg-slate-100"><Trash2 className="w-4 h-4" /></button>
              )}
            </div>
          </div>
        ))}
        {!ro && (
          <button type="button" onClick={() => maj((y) => { y.types.splice(y.types.length - 1, 0, { k: "", nom: "", icon: "dots", service: y.services[0]?.nom || "", poste: "", photo: false, camion: false }); })}
            className="flex items-center gap-1 px-3 py-2 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter un type</button>
        )}
        <p className="text-xs text-slate-500">Le dernier type (« {c.types[c.types.length - 1]?.nom} ») sert de repli et ne peut pas être supprimé.</p>
      </Carte>

      <Carte titre="Listes">
        <p className="text-xs text-slate-500 -mt-1 flex items-center gap-1.5"><ListChecks className="w-3.5 h-3.5 text-ls-blue-500 shrink-0" />Toucher une valeur pour la modifier, la croix pour la retirer ; « + » ou Entrée pour ajouter.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            ["modes", "Modes de paiement", "", CreditCard, "ex. Mobile money (Wave)"],
            ["postesRation", "Postes des rations", "« Autre » est toujours proposé.", UtensilsCrossed, "ex. Superviseur"],
            ["postesHse", "Postes de dépense HSE", "Module HSE.", ShieldCheck, "ex. EPI"],
            ["destinatairesRepetition", "Alertes « achat répété »", "Noms des comptes prévenus (Direction technique, HSE).", BellRing, "Nom du compte"],
            ["modeles", "Modèles de véhicules", "", Car, "ex. HOWO A7 420"],
            ["pneuMarques", "Marques de pneus", "", Disc3, "ex. Michelin"],
            ["pneuDims", "Dimensions de pneus", "", Ruler, "ex. 315/80 R22.5"],
          ].map(([k, l, aide, I, ph]) => (
            <EditeurListe key={k} titre={l} aide={aide} Icone={I} valeurs={c[k]} lectureSeule={ro} placeholder={ph} idListe={k}
              suggestions={k === "destinatairesRepetition" ? [...new Set(utilisateurs.filter((u) => u.actif !== false).map((u) => u.nom).filter(Boolean))].sort() : []}
              onChange={(v) => maj((y) => { y[k] = v; })} />
          ))}
        </div>
      </Carte>

      <Carte titre="Catalogue des pièces">
        {c.catalogue.map((f, i) => (
          <details key={i} className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3">
            <summary className="font-bold text-sm cursor-pointer">{f.fam || "Nouvelle famille"} <span className="ml-1 text-[11px] font-black rounded-full bg-ls-blue-50 text-ls-blue-800 px-2 py-0.5">{f.pieces.filter(Boolean).length}</span></summary>
            <div className="space-y-2 pt-2">
              <Champ label="Famille"><input value={f.fam} onChange={(e) => maj((y) => { y.catalogue[i].fam = e.target.value; })} className={classeChamp} /></Champ>
              <EditeurListe titre="Pièces" valeurs={f.pieces} lectureSeule={ro} placeholder="ex. Filtre à huile" idListe={`cat-${i}`}
                onChange={(v) => maj((y) => { y.catalogue[i].pieces = v; })} />
              {!ro && <button type="button" onClick={() => maj((y) => { y.catalogue.splice(i, 1); })} className="flex items-center gap-1 text-xs font-bold text-red-700"><Trash2 className="w-3.5 h-3.5" /> Supprimer la famille</button>}
            </div>
          </details>
        ))}
        {!ro && <button type="button" onClick={() => maj((y) => { y.catalogue.push({ fam: "", pieces: [] }); })} className="flex items-center gap-1 px-3 py-2 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter une famille</button>}
      </Carte>

      <CarteSites sites={config.sites} ajouts={sitesAjoutes} onToast={onToast} lectureSeule={ro} />

      <Carte titre="Équipe">
        <p className="text-xs text-slate-500">L’équipe de la caisse, ce sont les comptes avec un rôle Caisse (écran Comptes de la Direction).</p>
        <ul className="space-y-1.5 [&>li]:rounded-xl [&>li]:border [&>li]:border-slate-200 [&>li]:bg-white [&>li]:px-3">
          {equipe.map((u) => (
            <li key={u.uid} className="py-2 flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2 min-w-0"><span className="w-8 h-8 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[10px] font-black flex items-center justify-center shrink-0">{String(u.nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase()}</span><span className="mot-entier font-medium">{u.nom}</span></span><span className="shrink-0 text-[11px] font-bold rounded-full bg-ls-orange-50 text-ls-orange-700 px-2.5 py-0.5">{ROLE_COURT[u.roleCaisse]}</span></li>
          ))}
        </ul>
      </Carte>

      {!ro && (
        <div className="sticky bottom-20 space-y-2">
          {modifie && erreurs.length > 0 && (
            <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-2.5 text-xs text-red-800 flex items-start gap-1.5 shadow-sm"><AlertTriangle className="w-4 h-4 shrink-0" />{erreurs.join(" ")}</div>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={enregistrer} disabled={!modifie || enCours}
              className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-lg disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
              {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />} Enregistrer les paramètres
            </button>
            {modifie && <button type="button" onClick={() => { setModifie(false); setC(copie(config)); }} className="px-4 py-3 rounded-xl border-2 border-slate-200 bg-white font-bold text-slate-700 shadow-lg">Annuler</button>}
          </div>
        </div>
      )}
      </fieldset>
    </div>
  );
}

/** Code technique d'un nouveau type, unique */
function codeType(nom, types) {
  const base = norm(nom).replace(/[^a-z0-9]+/g, "").slice(0, 12) || "type";
  let k = base;
  let n = 2;
  while (types.some((t) => t.k === k)) k = `${base}${n++}`;
  return k;
}

/** Liste du personnel proposée dans les demandes (bénéficiaire, rations) : tableau rangé, recherche, modification ligne par ligne */
function CartePersonnel({ personnel, sites, onToast, lectureSeule, ajoutPersonne }) {
  const [nouveau, setNouveau] = useState({ nom: "", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS", site: "" });
  const [ajout, setAjout] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [siteF, setSiteF] = useState("");
  const [edition, setEdition] = useState(null);
  const chauffeursSeulement = lectureSeule && ajoutPersonne === "chauffeurs";
  const toutesCategories = [...new Set([...(personnel?.personnel || []).map((p) => p.categorie), "CONDUITE POIDS LOURDS", "CONDUITE D'ENGINS"])].filter(Boolean).sort();
  const categories = chauffeursSeulement ? ["CONDUITE POIDS LOURDS", "CONDUITE D'ENGINS"] : toutesCategories;
  const [enCours, setEnCours] = useState(false);
  const liste = personnel?.personnel || [];
  const date = personnel?.modifieLe?.toDate?.();
  // Doublons à l'ajout (04/11/2026) : mêmes noms dans un autre ordre = refusé ; nom très proche = à confirmer
  const [confirme, setConfirme] = useState(false);
  const nomSaisi = nouveau.nom.trim().toUpperCase();
  const inverse = nomSaisi.length >= 3 ? liste.find((x) => x.nom !== nomSaisi && cleMotsTries(x.nom) === cleMotsTries(nomSaisi)) : null;
  const proches = nomSaisi.length >= 3 && !inverse ? nomsProches(nomSaisi, liste) : [];
  useEffect(() => setConfirme(false), [nomSaisi]);
  // Lignes en double (mêmes noms dans un autre ordre) signalées dans le tableau
  const doublons = new Set();
  const vus = new Map();
  liste.forEach((p) => { const k = cleMotsTries(p.nom); if (vus.has(k)) { doublons.add(p.nom); doublons.add(vus.get(k)); } else vus.set(k, p.nom); });
  const sitesListe = [...new Set(liste.map((p) => siteDuPersonnel(p.site) || "—"))].sort((a, b) => (a === "—") - (b === "—") || a.localeCompare(b, "fr"));
  const lignesVues = trierPersonnel(liste)
    .filter((p) => (!cat || p.categorie === cat) && (!siteF || (siteDuPersonnel(p.site) || "—") === siteF) && (!q.trim() || correspondRecherche({ libelle: p.nom, detail: [p.poste, p.categorie, siteDuPersonnel(p.site)].join(" ") }, q)));

  const charger = async () => {
    setEnCours(true);
    try { const r = await commandeCaisse("enregistrerPersonnel", {}); onToast(`Liste chargée : ${r.nombre} personne(s)`); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnCours(false);
  };
  const ajouter = async () => {
    setEnCours(true);
    try {
      const r = await commandeCaisse("ajouterPersonne", { personne: nouveau, confirmeProche: confirme });
      onToast(`${r.nom} ajouté(e) : ${r.nombre} personne(s)`);
      setNouveau((x) => ({ ...x, nom: "" }));
      setAjout(false);
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };
  const retirer = async (p) => {
    if (!(await confirmer(`Retirer ${p.nom} de la liste du personnel ? Il ne sera plus proposé dans les demandes ni attendu au pointage.`, { titre: "Retirer une personne", ok: "Retirer" }))) return;
    try { const r = await commandeCaisse("modifierPersonne", { nomAvant: p.nom, personne: null }); onToast(`${p.nom} retiré(e) : ${r.nombre} personne(s)`); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };

  return (
    <Carte titre="Personnel (bénéficiaires)">
      <p className="text-xs text-slate-500">
        Personnes proposées dans les demandes : bénéficiaire des fonds et bénéficiaires des rations. Les titulaires d’un compte
        sont ajoutés automatiquement. Les chauffeurs et conducteurs d’engins sont aussi attendus au pointage.
      </p>
      {personnel === undefined ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : (
        <div className="flex items-center gap-2 text-sm">
          <Users className="w-4 h-4 text-ls-blue-600" />
          {liste.length
            ? <span><b>{liste.length}</b> personne(s){date ? ` · mise à jour le ${date.toLocaleDateString("fr-FR")}` : ""}</span>
            : <span className="text-orange-700 font-bold">Liste pas encore chargée.</span>}
        </div>
      )}
      {!lectureSeule && !liste.length && personnel !== undefined && (
        <button type="button" disabled={enCours} onClick={charger}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm shadow-sm">
          {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Charger la liste de la paie de septembre 2026
        </button>
      )}
      {doublons.size > 0 && (
        <p className="rounded-xl bg-red-50 border border-red-300 p-2.5 text-xs text-red-800">
          <b>Doublon :</b> {[...doublons].join(" / ")} (mêmes noms dans un autre ordre). {lectureSeule ? "La Direction doit retirer une des lignes." : "Retirez une des lignes (corbeille)."}
        </p>
      )}
      {liste.length > 0 && (
        <div className="space-y-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un nom, un poste, un site…" className={`${classeChamp} w-full`} />
          <div className="flex gap-2">
            <Select value={cat} onChange={(e) => setCat(e.target.value)} className={`${classeChamp} flex-1 min-w-0`} aria-label="Catégorie" recherche>
              <option value="">Toutes les catégories</option>
              {toutesCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select value={siteF} onChange={(e) => setSiteF(e.target.value)} className={`${classeChamp} flex-1 min-w-0`} aria-label="Site" recherche>
              <option value="">Tous les sites</option>
              {sitesListe.map((x) => <option key={x} value={x}>{x === "—" ? "Sans site" : x}</option>)}
            </Select>
          </div>
          <Tableau lignes={lignesVues} cle={(p) => p.nom} vide="Aucune personne trouvée." largeurMin={560} hauteurMax={420}
            classeLigne={(p) => (doublons.has(p.nom) ? "!bg-red-50" : "")}
            colonnes={[
              { titre: `Nom (${lignesVues.length})`, rendu: (p) => <><b className="text-[13px]">{p.nom}</b>{doublons.has(p.nom) && <> <Pastille classe="bg-red-100 text-red-800">doublon</Pastille></>}</> },
              { titre: "Poste", rendu: (p) => <span className="text-xs">{p.poste || "—"}</span> },
              { titre: "Catégorie", rendu: (p) => <Pastille>{p.categorie}</Pastille> },
              { titre: "Site", rendu: (p) => <span className="text-xs">{siteDuPersonnel(p.site) || "—"}</span> },
              ...(!lectureSeule ? [{ titre: "", rendu: (p) => (
                <span className="flex gap-1 justify-end">
                  <button type="button" onClick={() => setEdition(p)} title="Modifier" className="p-1.5 rounded-xl bg-ls-blue-50 text-ls-blue-700"><Pencil className="w-4 h-4" /></button>
                  <button type="button" onClick={() => retirer(p)} title="Retirer" className="p-1.5 rounded-xl bg-red-50 text-red-700"><Trash2 className="w-4 h-4" /></button>
                </span>
              ) }] : []),
            ]} />
        </div>
      )}
      {liste.length > 0 && (!lectureSeule || ajoutPersonne) && !ajout && (
        <button type="button" onClick={() => setAjout(true)} className="w-full flex items-center justify-center gap-1.5 py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">
          <Plus className="w-4 h-4" /> {chauffeursSeulement ? "Ajouter un chauffeur ou conducteur d'engins" : "Ajouter une personne"}
        </button>
      )}
      {ajout && (
        <div className="rounded-2xl border border-slate-200 border-t-4 border-t-ls-orange-500 bg-white shadow-sm p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />{chauffeursSeulement ? "Ajouter un chauffeur ou conducteur d'engins" : "Ajouter une personne (chauffeur, nouvel employé…)"}</div>
          <input value={nouveau.nom} onChange={(e) => setNouveau((x) => ({ ...x, nom: e.target.value }))} placeholder="NOM ET PRÉNOMS" className={classeChamp} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input value={nouveau.poste} onChange={(e) => setNouveau((x) => ({ ...x, poste: e.target.value }))} placeholder="Poste" className={classeChamp} />
            <Select value={nouveau.categorie} onChange={(e) => setNouveau((x) => ({ ...x, categorie: e.target.value }))} className={classeChamp}>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </Select>
            <Select value={nouveau.site} onChange={(e) => setNouveau((x) => ({ ...x, site: e.target.value }))} className={classeChamp}>
              <option value="">Site : —</option>
              {(sites || []).map((s) => <option key={s}>{s}</option>)}
            </Select>
          </div>
          {inverse && <p className="text-xs font-bold text-red-700">{inverse.nom} est déjà dans la liste (mêmes noms dans un autre ordre) : c'est la même personne.</p>}
          {proches.length > 0 && (
            <label className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-300 p-2 text-xs text-amber-900">
              <input type="checkbox" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} className="mt-0.5" />
              <span>Nom proche de <b>{proches.map((x) => x.nom).join(", ")}</b>. Je confirme que c'est une autre personne.</span>
            </label>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={enCours || nouveau.nom.trim().length < 3 || !!inverse || (proches.length > 0 && !confirme)}
              onClick={ajouter}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">
              {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Ajouter à la liste
            </button>
            <button type="button" onClick={() => setAjout(false)} className="px-4 py-2.5 rounded-xl border-2 border-slate-200 font-bold text-sm">Annuler</button>
          </div>
        </div>
      )}
      {edition && <FenetrePersonne p={edition} categories={toutesCategories} sites={sites} onToast={onToast} onClose={() => setEdition(null)} />}
    </Carte>
  );
}

/** Modification d'une personne (Direction) : nom, poste, catégorie, site */
function FenetrePersonne({ p, categories, sites, onToast, onClose }) {
  const [v, setV] = useState({ nom: p.nom, poste: p.poste || "", categorie: p.categorie || "", site: siteDuPersonnel(p.site) });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const listeSites = [...new Set([v.site, ...(sites || [])].filter(Boolean))];
  const enregistrer = async () => {
    setEnvoi(true);
    try { await commandeCaisse("modifierPersonne", { nomAvant: p.nom, personne: v }); onToast(`✅ ${v.nom.trim().toUpperCase()} modifié(e)`); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={`Modifier ${p.nom}`} onClose={onClose}>
      <Champ label="Nom et prénoms" requis><input value={v.nom} onChange={(e) => set("nom", e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Poste"><input value={v.poste} onChange={(e) => set("poste", e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Catégorie" requis>
        <Select value={v.categorie} onChange={(e) => set("categorie", e.target.value)} className={classeChamp}>
          {[...new Set([v.categorie, ...categories].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
      </Champ>
      <Champ label="Site">
        <Select value={v.site} onChange={(e) => set("site", e.target.value)} className={classeChamp}>
          <option value="">—</option>
          {listeSites.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </Champ>
      <button type="button" disabled={envoi || v.nom.trim().length < 3} onClick={enregistrer}
        className="w-full flex items-center justify-center gap-1.5 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Enregistrer
      </button>
    </Fenetre>
  );
}

/** Sites : liste de base (tableau de bord) + sites ajoutés par l'administrateur */
function CarteSites({ sites, ajouts, onToast, lectureSeule }) {
  const [nom, setNom] = useState("");
  const [enCours, setEnCours] = useState(false);
  const agir = async (action, n) => {
    if (action === "retirer" && !(await confirmer(`Retirer le site « ${n} » de la liste ? Les saisies déjà faites gardent ce site.`, { titre: "Retirer un site", ok: "Retirer" }))) return;
    setEnCours(true);
    try {
      await commandeCaisse("modifierSites", { action, nom: n });
      onToast(action === "retirer" ? `Site « ${n} » retiré` : `Site « ${n.trim()} » ajouté`);
      if (action === "ajouter") setNom("");
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };
  return (
    <Carte titre={`Sites (${sites.length})`}>
      <p className="text-xs text-slate-500">Liste commune à la Maintenance et à la Caisse. Les sites ajoutés ici apparaissent partout.</p>
      <div className="flex flex-wrap gap-1.5">
        {sites.map((s) => {
          const ajoute = ajouts.includes(s);
          return (
            <span key={s} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${ajoute ? "border-emerald-200" : "border-slate-200"} ${ajoute ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
              <MapPin className="w-3 h-3 opacity-60" />{s}
              {ajoute && !lectureSeule && (
                <button type="button" disabled={enCours} onClick={() => agir("retirer", s)} aria-label={`Retirer ${s}`} className="px-1 font-black">×</button>
              )}
            </span>
          );
        })}
      </div>
      {!lectureSeule && (
        <div className="flex gap-2">
          <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nouveau site"
            onKeyDown={(e) => { if (e.key === "Enter" && nom.trim()) { e.preventDefault(); agir("ajouter", nom); } }} className={`${classeChamp} flex-1`} />
          <button type="button" disabled={enCours || nom.trim().length < 2} onClick={() => agir("ajouter", nom)}
            className="flex items-center gap-1 px-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm shrink-0">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Ajouter
          </button>
        </div>
      )}
    </Carte>
  );
}
