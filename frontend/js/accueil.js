// La page d'entrée pour un visiteur. Pour une personne connectée : le choix du sport et les dernières annonces.
import { t } from "./i18n.js";
import { miniCourt, sportTile } from "./sport-tile.js";
import { byId, plural, showLatest } from "./ui.js";

// ----- La page d'entrée -----
// Tout de suite : elle n'a pas besoin du serveur. C'est pour cela que layout.js est chargé ensuite.
for (const tile of document.querySelectorAll("#entry-sports > li")) {
  tile.querySelector(".mini-court").append(...miniCourt(tile.dataset.sport));
}
// Arrivé ici depuis une page fermée (« ?retour=offre.html?id=12 ») :
// les deux boutons gardent l'adresse, pour y aller ensuite.
if (new URLSearchParams(location.search).has("retour")) {
  byId("entry-text").textContent = t("Pour ouvrir cette page, il faut un compte. Tu y arriveras juste après.");
  for (const link of document.querySelectorAll("#entry-links a")) link.search = location.search;
}

const layout = await import("./layout.js");            // « layout.sports » change si la liste est redemandée

// ----- L'accueil, une fois connecté -----
// Les tuiles des sports remplacent les 4 tuiles vides de index.html.
function showSports() {
  const list = byId("sports");
  list.replaceChildren(...layout.sports.map(sport => sportTile(sport, "sport.html?sport=" + sport.code,
    sport.open_ads ? plural(sport.open_ads, "offre") : t("Aucune offre pour le moment"))));
  list.removeAttribute("aria-hidden");
}

if (document.documentElement.classList.contains("member")) {
  showSports();
  // Une panne n'est pas une liste vide : on le dit, avec un bouton qui redemande les sports.
  if (layout.sportsError) layout.whenSportsReady(byId("sports-status"), showSports);
  showLatest("/ads", { showSport: true });
}
