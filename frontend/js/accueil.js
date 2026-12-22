// Accueil : le choix du sport et les dernières annonces, tous sports confondus.
import { account, sports } from "./layout.js";
import { courtDrawing, placeStyle, COURTS } from "./courts.js";
import { t } from "./i18n.js";
import { el, bib, plural, showLatest } from "./ui.js";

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

document.getElementById("sports").append(...sports.map(sportTile));
document.getElementById("sports-status").hidden = sports.length > 0;
if (account && account.role !== "club") document.getElementById("club-call").hidden = true;
showLatest("/ads", { showSport: true });
