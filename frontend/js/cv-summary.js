// L'aperçu du CV, à côté du formulaire (mon-parcours.html) : les postes sur le terrain, puis ce que le joueur a rempli.
import { placeStyle } from "./courts.js";
import { appendProject, searchFacts, seasonPeriod, stats } from "./cv.js";
import { t } from "./i18n.js";
import { bib, byId, el, facts } from "./ui.js";

// Une chasuble par poste choisi. Celles qui sont déjà là restent : rien ne bouge à chaque lettre écrite.
function showShirts(sport, main, extras) {
  const pitch = byId("pitch");
  const positions = [main, ...extras].filter(Boolean);
  for (const shirt of pitch.querySelectorAll(".bib")) {
    if (!positions.includes(shirt.dataset.position)) shirt.remove();
  }
  for (const code of positions) {
    let shirt = pitch.querySelector(`[data-position="${code}"]`);
    if (!shirt) {
      shirt = bib(code, sport.code);
      shirt.dataset.position = code;
      shirt.style = placeStyle(sport.code, code);
      pitch.append(shirt);
    }
    shirt.classList.toggle("secondary", code !== main);
  }
}

// data : les réponses du formulaire (playerData, dans cv-form.js).
export function showSummary(sport, data) {
  const { position_code: main, additional_positions: extras } = data;
  const position = code => sport.positions.find(item => item.code === code)?.label;
  showShirts(sport, main, extras);
  byId("preview-title").textContent = [data.first_name, data.last_name].filter(Boolean).join(" ") || t("Aperçu de mon CV");

  const summary = byId("summary");
  summary.replaceChildren(
    main ? el("div", { class: "preview-role" },
      bib(main, sport.code), el("strong", {}, position(main)), el("span", {}, t("Poste principal"))) : "",
    facts([
      [t("Autres postes"), extras.map(position).join(", ")],
      [t("Ville"), data.city],
      [t("Pied fort"), data.foot && t(data.foot)],
      [t("Main dominante"), data.hand && t(data.hand)],
      ...searchFacts(data),
    ]));
  appendProject(summary, data, "h3");
  if (data.bio) summary.append(el("p", { class: "prose" }, data.bio));
  for (const season of data.seasons) {
    summary.append(el("h3", {}, [seasonPeriod(season.year), season.club, season.division].filter(Boolean).join(", ")));
    const list = facts(Object.entries(season.stats).map(([key, value]) => [stats[key], value]));
    if (list.childElementCount) summary.append(list);
  }
}
