// Vignette d'un article (pièce, matériel) : sa photo si elle existe, sinon une icône
// choisie d'après son nom puis sa catégorie (stock) ou sa famille (caisse).
import React, { useState } from "react";
import {
  CircleDot, Filter, Droplet, Droplets, Disc, Cog, Waves, Navigation, Fan, Thermometer, BatteryFull, Zap,
  Lightbulb, Megaphone, Car, Eye, Wrench, Key, Cable, Plug, Volume2, Shield, Package, Fuel, Gauge, Cylinder, Link,
} from "lucide-react";

// Premier motif trouvé (texte sans accents, minuscules) → icône
const REGLES = [
  [/\bcle\b/, Key], // avant « roue » : une clé de roue est un outil
  [/pneu|chambre a air|jante|bouchon de roue|pneumatique|roue/, CircleDot],
  [/filtr|decanteur/, Filter],
  [/graisse|lubrif|huile|bidon/, Droplet],
  [/liquide|refroidiss|antigel/, Droplets],
  [/gasoil|carburant|gazole/, Fuel],
  [/radiateur|thermostat/, Thermometer],
  [/pompe a eau|ventilat|courroie/, Fan],
  [/frein|plaquette|machoire|tambour|ferado|disque de frein/, Disc],
  [/embrayage|boite|pont|transmission|cardan|croix|differentiel|pignon|engrenage/, Cog],
  [/ressort|lame|suspension|silentbloc|amortisseur/, Waves],
  [/direction|rotule|tirant|biellette/, Navigation],
  [/verin|hydraulique|benne/, Cylinder],
  [/batterie/, BatteryFull],
  [/alternateur|demarreur|electri|fusible|relais/, Zap],
  [/cable/, Cable],
  [/prise|connecteur/, Plug],
  [/ampoule|feu|phare|clignotant|eclairage/, Lightbulb],
  [/klaxon/, Megaphone],
  [/bip|recul|alarme/, Volume2],
  [/retroviseur|pare-brise|vitre/, Eye],
  [/carrosserie|cabine|porte|capot|pare-choc/, Car],
  [/tuyau|flexible|durite/, Link],
  [/joint|garniture|spi/, Shield],
  [/capteur|compteur|jauge|manometre/, Gauge],
  [/outil|moteur|culasse|piston|injecteur|turbo/, Wrench],
];

const sansAccents = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Icône correspondant à un article (nom prioritaire, puis catégorie / famille) */
export function iconeArticle(nom, categorie) {
  for (const texte of [nom, categorie]) {
    const t = sansAccents(texte);
    if (!t) continue;
    const r = REGLES.find(([motif]) => motif.test(t));
    if (r) return r[1];
  }
  return Package;
}

const TAILLES = { sm: ["w-9 h-9", "w-4 h-4"], md: ["w-12 h-12", "w-6 h-6"], lg: ["w-14 h-14", "w-7 h-7"] };

/**
 * Vignette : photo de l'article, ou à défaut son icône.
 * Une photo qui ne se charge pas (réseau, fichier absent) est aussi remplacée par l'icône.
 * `alerte` colore l'icône en rouge (rupture de stock).
 */
export default function VignetteArticle({ photoURL, nom, categorie, taille = "md", alerte = false, onClick }) {
  const [boite, icone] = TAILLES[taille] || TAILLES.md;
  const [echec, setEchec] = useState(null);
  if (photoURL && echec !== photoURL) {
    const img = <img src={photoURL} alt="" loading="lazy" onError={() => setEchec(photoURL)}
      className={`${boite} rounded-lg object-cover border border-slate-200`} />;
    return onClick ? <button type="button" onClick={onClick} className="shrink-0">{img}</button> : <div className="shrink-0">{img}</div>;
  }
  const I = iconeArticle(nom, categorie);
  return (
    <div className={`shrink-0 ${boite} rounded-lg flex items-center justify-center ${alerte ? "bg-red-100" : "bg-ls-blue-50"}`}
      title={nom || ""}>
      <I className={`${icone} ${alerte ? "text-red-600" : "text-ls-blue-600"}`} />
    </div>
  );
}
