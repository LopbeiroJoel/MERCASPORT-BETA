import { lang, t, tPosition } from "./i18n.js";
import { el } from "./ui.js";

// Le joueur et le club lisent les mêmes libellés, quelle que soit la langue du site.
export const stats = {
  matches: t("Matchs"), minutes: t("Minutes"), goals: t("Buts"), assists: t("Passes décisives"),
  saves: t("Arrêts"), goals_against: t("Buts encaissés"), shots: t("Tirs"), shots_faced: t("Tirs reçus"),
  points: t("Points"), rebounds: t("Rebonds"), steals: t("Interceptions"),
  sets: t("Sets"), aces: t("Aces"), blocks: t("Contres"), receptions: t("Réceptions"), digs: t("Défenses"),
};

export const days = {
  mon: t("Lundi"), tue: t("Mardi"), wed: t("Mercredi"), thu: t("Jeudi"),
  fri: t("Vendredi"), sat: t("Samedi"), sun: t("Dimanche"),
};

export const motivations = {
  find_club: t("Trouver un club rapidement"),
  promotion: t("Monter de division"),
  playing_time: t("Retrouver du temps de jeu"),
  return: t("Reprendre après une période d’arrêt"),
  competition: t("Rejoindre un projet compétitif"),
  fun: t("Jouer pour le plaisir"),
  trials: t("Participer à des essais"),
  new_position: t("Découvrir un nouveau poste"),
};

const weekDays = Object.keys(days);
const dayList = new Intl.ListFormat(lang);
export function availableDays(cv) {
  const selected = weekDays.filter(code => cv.available_days?.includes(code));
  if (selected.length === weekDays.length) return t("Tous les jours");
  return dayList.format(selected.map((code, index) =>
    lang === "fr" && index > 0 ? days[code].toLowerCase() : days[code]));
}

// L’aperçu joueur et le CV reçu par un club montrent les mêmes éléments, uniquement s’ils sont renseignés.
export function appendProject(container, cv, heading) {
  const goals = (cv.motivations ?? []).map(code => motivations[code]).filter(Boolean);
  if (goals.length) {
    container.append(el(heading, {}, t("Motivations")),
      el("ul", { class: "cv-goals" }, ...goals.map(goal => el("li", {}, goal))));
  }
  if (cv.honours?.length) {
    const list = el("ul", { class: "cv-honours" });
    for (const { title, year, club } of cv.honours) {
      list.append(el("li", {}, el("div", {}, el("strong", {}, title), club ? el("span", {}, club) : null),
        year ? el("span", {}, year) : null));
    }
    container.append(el(heading, {}, t("Palmarès")), list);
  }
}

// ----- Ce que le club voit d'un joueur qui postule -----
// Le joueur voit exactement la même chose avant d'envoyer (offre.js) : garder ces deux fonctions communes.

// « Basket, Meneur, Colmar »
export const applicantLine = person => [
  person.sport && t(person.sport),
  person.position && tPosition(person.sport_code, person.position),
  person.foot && t("pied fort : {foot}", { foot: t(person.foot).toLowerCase() }),
  person.city,
].filter(Boolean).join(", ");

// Le reste du CV, à déplier.
export function sportCV({ cv, sport_code }) {
  if (!cv) return null;
  const availability = { now: t("Dès maintenant"), next_season: t("Saison prochaine"), discuss: t("À discuter") };
  const extras = cv.additional_positions ?? (cv.secondary_position ? [cv.secondary_position] : []);
  const details = el("details", { class: "prose" }, el("summary", {}, t("CV sportif")));
  function addFacts(pairs) {
    const list = el("dl", { class: "facts" });
    for (const [label, value] of pairs) {
      if (value || value === 0) list.append(el("dt", {}, label), el("dd", {}, value));
    }
    if (list.childElementCount) details.append(list);
  }
  addFacts([
    [t("Autres postes"), extras.map(position => tPosition(sport_code, position)).join(", ")],
    [t("Main dominante"), cv.hand && t(cv.hand)],
    [t("Taille (cm)"), cv.height_cm],
    [t("Niveau recherché"), cv.division],
    [t("Disponibilité"), availability[cv.availability]],
    [t("Jours disponibles"), availableDays(cv)],
    [t("Rayon de recherche (km)"), cv.radius_km],
  ]);
  appendProject(details, cv, "h4");
  for (const season of cv.seasons) {
    const period = season.year + "–" + (season.year + 1);
    details.append(el("h4", {}, [period, season.club, season.division].filter(Boolean).join(", ")));
    addFacts(Object.entries(stats).map(([key, label]) => [label, season.stats[key]]));
  }
  return details.childElementCount > 1 ? details : null;
}
