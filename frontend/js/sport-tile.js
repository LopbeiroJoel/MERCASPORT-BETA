// La tuile d'un sport : son terrain en miniature, avec les chasubles des postes.
import { COURTS, courtDrawing, placeStyle } from "./courts.js";
import { bib, el } from "./ui.js";

// Le terrain et ses chasubles. On ne montre que la moitié où l'on attaque, et les postes qui s'y trouvent.
export function miniCourt(sport) {
  const { half, places } = COURTS[sport];
  const shown = Object.keys(places).filter(code => half || places[code][0] > 52);
  return [
    courtDrawing(sport, { turned: true, attackOnly: true }),
    ...shown.map(code => {
      const shirt = bib(code, sport);
      shirt.style = placeStyle(sport, code, { attackOnly: true });
      return shirt;
    }),
  ];
}

// href : la page du sport, ou le CV du joueur dans ce sport. text : une ligne sous le nom du sport. Elle peut manquer.
export const sportTile = (sport, href, text) => el("li", { "data-sport": sport.code },
  el("a", { class: "sport-tile", href },
    el("div", { class: "mini-court", "aria-hidden": "true" }, ...miniCourt(sport.code)),
    el("h2", {}, sport.label),
    text ? el("p", {}, text) : null));
