// v362 (demande de David : « vérifie les noms coupés dans les notifications ») : un texte trop long est raccourci
// à la fin d'un mot entier, suivi de « … », jamais au milieu d'un nom ou d'un mot.
export function couperAuMot(texte, max = 300) {
  const t = String(texte ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const coupe = t.slice(0, Math.max(1, max - 1));
  const espace = coupe.lastIndexOf(" ");
  // un seul mot plus long que la limite : on le garde entier plutôt que de le couper
  if (espace <= 0) return t.split(" ")[0];
  return `${coupe.slice(0, espace).replace(/[\s·,;:–-]+$/u, "")}…`;
}
