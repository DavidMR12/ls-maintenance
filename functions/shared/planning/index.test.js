
import { nettoyerInscription as nettoyerBacheur, rubriqueDe as rubriqueBacheur, POSTES_PLANNING as POSTES_B } from "./index.js";
import { describe as decrireB, it as casB, expect as attendreB } from "vitest";
decrireB("poste Bâcheur (v384)", () => {
  casB("est un poste du terrain accepté à l'inscription", () => {
    attendreB(POSTES_B.bacheur).toBe("Bâcheur");
    attendreB(nettoyerBacheur({ nom: "x", poste: "bacheur" }).poste).toBe("bacheur");
    attendreB(rubriqueBacheur("bacheur")).toBe("terrain");
  });
});
