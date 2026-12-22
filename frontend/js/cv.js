import { lang, t } from "./i18n.js";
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
