// La page d'entrée pour un visiteur. Pour une personne connectée : le choix du sport et les dernières annonces.
import { courtDrawing, placeStyle, COURTS } from "./courts.js";
import { t } from "./i18n.js";
import { el, bib, plural, showLatest, showFailure } from "./ui.js";

// Le terrain d'un sport en miniature, avec les chasubles des postes placés dans la moitié où l'on attaque.
function miniCourt(sport) {
  const { half, places } = COURTS[sport];
  return [
    courtDrawing(sport, { turned: true, attackOnly: true }),
    ...Object.keys(places).filter(code => half || places[code][0] > 52).map(code => {
      const shirt = bib(code, sport);
      shirt.style = placeStyle(sport, code, { attackOnly: true });
      return shirt;
    }),
  ];
}

// ----- La page d'entrée -----
// Tout de suite : elle n'a pas besoin du serveur. C'est pour cela que layout.js est chargé ensuite.
for (const tile of document.querySelectorAll("#entry-sports > li")) {
  tile.querySelector(".mini-court").append(...miniCourt(tile.dataset.sport));
}
// Arrivé ici depuis une page fermée (« ?retour=offre.html?id=12 ») : les deux boutons gardent l'adresse, pour y aller ensuite.
if (new URLSearchParams(location.search).has("retour")) {
  document.getElementById("entry-text").textContent = t("Pour ouvrir cette page, il faut un compte. Tu y arriveras juste après.");
  for (const button of document.querySelectorAll("#entry-links a")) button.search = location.search;
}

const layout = await import("./layout.js");            // « layout.sports » change si la liste est redemandée

// ----- L'accueil, une fois connecté -----
// Un sport = un lien, avec son terrain.
function sportTile(sport) {
  return el("li", { "data-sport": sport.code },
    el("a", { class: "sport-tile", href: "sport.html?sport=" + sport.code },
      el("div", { class: "mini-court", "aria-hidden": "true" }, ...miniCourt(sport.code)),
      el("h2", {}, sport.label),
      el("p", {}, sport.open_ads ? plural(sport.open_ads, "offre") : t("Aucune offre pour le moment"))));
}

// Les tuiles remplacent les 4 tuiles vides de index.html. Si la liste n'a pas pu arriver,
// on le dit, avec un bouton qui la redemande. Une liste vide, elle, n'est pas une panne.
function showSports() {
  const list = document.getElementById("sports");
  const status = document.getElementById("sports-status");
  list.replaceChildren(...layout.sports.map(sportTile));
  list.removeAttribute("aria-hidden");
  if (!layout.sportsError) return void (status.hidden = true);
  showFailure(status, `${t("Impossible de charger les sports.")} ${layout.sportsError}`, async () => {
    await layout.loadSports();
    showSports();
  });
}

if (document.documentElement.classList.contains("member")) {
  showSports();
  showLatest("/ads", { showSport: true });
}
