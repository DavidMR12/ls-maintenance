// =============================================================
// Avenant V94 (§2, T01) : « Déclarer une panne / un problème » (Pointage, accueil des Opérations). La panne est créée
// dans la Maintenance, registre unique des pannes (commande declarerPanneTerrain) : un seul ticket et un seul OT.
// =============================================================
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { Camera } from "lucide-react";
import { appeler, messageErreur } from "../session";
import { Champ, Fenetre, classeChamp } from "../caisse/ui";
import { compresserImage, suivrePersonnel } from "../caisse/caisse-service";
import { personnesOps, estChauffeur } from "../../functions/shared/operations/index.js";
import { envoyerPhotoPointage } from "../pointage/pointage-service";
import { ENGINS, FAMILLES, getEngin, listeVivante } from "../data/parc";
import { GRAVITES } from "../../functions/shared/maintenance/etats.js";
import { corrigerTexte } from "../correction.js";

const OPTIONS_ENGINS = listeVivante(() => FAMILLES.map((f) => ({ famille: f.label, engins: ENGINS.filter((e) => e.famille === f.id && e.compteur) })).filter((g) => g.engins.length));

/** Déclaration d'une panne ou d'un problème par le conducteur : ticket unique de la Maintenance (responsable prévenu) */
export function FenetrePanne({ vehicule, site, chauffeurDefaut = "", onToast, onClose }) {
  const [v, setV] = useState({ immat: vehicule, description: "", gravite: "moyenne", compteur: "", horsSite: false, lieu: "", chauffeur: chauffeurDefaut });
  // SAF, 29/10/2026 : chauffeur présent sur le camion obligatoire, choisi dans la liste des chauffeurs (saisie libre si la liste n'est pas lisible)
  const [personnel, setPersonnel] = useState(null);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const chauffeurs = useMemo(() => personnesOps(personnel?.personnel || [], []).filter(estChauffeur).map((p) => p.nom).sort(), [personnel]);
  const [photo, setPhoto] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const unite = getEngin(v.immat)?.compteur === "h" ? "h" : "km";
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const refPhoto = photo ? await envoyerPhotoPointage(await compresserImage(photo)) : null;
      const description = await corrigerTexte(v.description);
      const r = await appeler("declarerPanneTerrain", { ...v, description, unite, site, photo: refPhoto });
      onToast(r?.existant ? "✅ Signalement ajouté à la panne déjà ouverte" : "✅ Panne déclarée : la Maintenance est prévenue");
      onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Fenetre titre="Déclarer une panne / un problème" onClose={onClose}>
      <Champ label="Camion / engin" requis>
        <Select value={v.immat} onChange={(e) => setV({ ...v, immat: e.target.value })} className={classeChamp}>
          <option value="">Choisir…</option>
          {OPTIONS_ENGINS.map((g) => (
            <optgroup key={g.famille} label={g.famille}>{g.engins.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</optgroup>
          ))}
        </Select>
      </Champ>
      {/* Formation du 19/10/2026 (point 7) : panne en cours de trajet, hors des sites (ex. entre Abidjan et Bouaké) */}
      <label className="flex items-center gap-2 text-sm mb-1"><input type="checkbox" checked={v.horsSite} onChange={(e) => setV({ ...v, horsSite: e.target.checked })} /> Hors site / autre (panne en cours de trajet)</label>
      {v.horsSite && <Champ label="Lieu (ville, axe)" requis><input value={v.lieu} onChange={(e) => setV({ ...v, lieu: e.target.value })} className={classeChamp} placeholder="ex. entre Abidjan et Bouaké, Toumodi" /></Champ>}
      <Champ label="Chauffeur présent sur le camion" requis>
        {chauffeurs.length ? (
          <Select value={v.chauffeur} onChange={(e) => setV({ ...v, chauffeur: e.target.value })} className={classeChamp} recherche>
            <option value="">— Choisir le chauffeur —</option>
            {[...new Set([v.chauffeur, ...chauffeurs].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        ) : <input value={v.chauffeur} onChange={(e) => setV({ ...v, chauffeur: e.target.value.toUpperCase() })} className={classeChamp} placeholder="Nom du chauffeur" />}
      </Champ>
      <Champ label="Ce qui se passe" requis><textarea value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} rows={3} className={classeChamp} placeholder="Bruit, fuite, voyant allumé, ne démarre pas…" /></Champ>
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Gravité"><Select value={v.gravite} onChange={(e) => setV({ ...v, gravite: e.target.value })} className={classeChamp}>{Object.entries(GRAVITES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
        <Champ label={unite === "h" ? "Horamètre (h)" : "Kilométrage (km)"}><input type="number" inputMode="numeric" min="0" value={v.compteur} onChange={(e) => setV({ ...v, compteur: e.target.value })} className={classeChamp} /></Champ>
      </div>
      <label className="mb-3 inline-flex px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer items-center gap-1">
        <Camera className="w-4 h-4" /> {photo ? "Photo prise ✓" : "Photo (facultative)"}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
      </label>
      <p className="text-xs text-slate-500 mb-2">La panne est enregistrée dans la Maintenance (un seul ticket par panne). Le responsable Maintenance affecte un maintenancier.</p>
      <button disabled={envoi || !v.immat || v.chauffeur.trim().length < 3 || v.description.trim().length < 5 || (v.horsSite && v.lieu.trim().length < 2)} onClick={envoyer} className="w-full py-3.5 bg-gradient-to-r from-red-600 to-red-500 rounded-2xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">{envoi ? "Envoi…" : "Déclarer"}</button>
    </Fenetre>
  );
}
