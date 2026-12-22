// Accueil : le choix du sport et les dernières annonces, tous sports confondus.
import { account, sports, sportsError, loadSports } from "./layout.js";
import { courtDrawing, placeStyle, COURTS } from "./courts.js";
import { t } from "./i18n.js";
import { el, bib, plural, showLatest, showFailure } from "./ui.js";
import { lockLatest } from "./wall.js";

// Un sport = un lien, avec son terrain en miniature.
function sportTile(sport) {
  // On ne garde que les postes placés dans la moitié où l'on attaque.
  const attackers = sport.positions.filter(({ code }) => COURTS[sport.code].half || COURTS[sport.code].places[code][0] > 52);
  return el("li", { "data-sport": sport.code },
    el("a", { class: "sport-tile", href: "sport.html?sport=" + sport.code },
      el("div", { class: "mini-court", "aria-hidden": "true" },
        courtDrawing(sport.code, { turned: true, attackOnly: true }),
        ...attackers.map(({ code }) => {
          const shirt = bib(code, sport.code);
          shirt.style = placeStyle(sport.code, code, { attackOnly: true });
          return shirt;
        })),
      el("h2", {}, sport.label),
      el("p", {}, sport.open_ads ? plural(sport.open_ads, "offre") : t("Aucune offre pour le moment"))));
}

// Les tuiles remplacent les 4 tuiles vides de index.html. Si la liste n'a pas pu arriver,
// on le dit, avec un bouton qui la redemande. Une liste vide, elle, n'est pas une panne.
const list = document.getElementById("sports");
const status = document.getElementById("sports-status");

function showSports() {
  list.replaceChildren(...sports.map(sportTile));
  list.removeAttribute("aria-hidden");
  if (sportsError) {
    showFailure(status, `${t("Impossible de charger les sports.")} ${sportsError}`, async () => {
      await loadSports();
      showSports();
    });
  } else {
    status.hidden = true;
  }
}
showSports();

// Le bloc « Il te manque un joueur dimanche ? » ne parle qu'aux visiteurs : un club connecté
// a déjà « Publier une annonce » dans le menu.
document.getElementById("club-call").hidden = Boolean(account);

// Les annonces sont réservées aux personnes inscrites : un visiteur n'en voit que le nombre.
if (account) showLatest("/ads", { showSport: true });
else lockLatest("index.html", sports.reduce((sum, sport) => sum + sport.open_ads, 0));
