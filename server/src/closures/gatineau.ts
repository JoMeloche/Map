import type { ClosureSource } from "./types.ts";

/**
 * Gatineau shows street closures on its own map, but no public feed was found. It is listed as switched
 * off so that the apps say its streets are missing, instead of leaving them looking open.
 */
export const gatineau: ClosureSource = {
  id: "gatineau",
  name: "Ville de Gatineau",
  attribution: "Ville de Gatineau",
  url: "https://www.gatineau.ca/portail/default.aspx?p=guichet_municipal%2Ftravaux_projets_majeurs_fermetures_rues_fermetures_sentiers",
  enabled: false,
  load: async () => [],
};
