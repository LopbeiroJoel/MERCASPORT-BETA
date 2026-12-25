// Le CV sportif : ses mots, et ce que le club en voit.
import { lang, t, tPosition } from "./i18n.js";
import { disclosure, el, facts } from "./ui.js";

// ----- Les mots du CV -----
// Le joueur et le club lisent les mêmes libellés, quelle que soit la langue du site.
// Les noms de gauche sont ceux que le serveur accepte (backend/onboarding-validation.js).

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

const availability = { now: t("Dès maintenant"), next_season: t("Saison prochaine"), discuss: t("À discuter") };

// « Lundi, mercredi et vendredi », ou « Tous les jours ».
const dayList = new Intl.ListFormat(lang);
export function availableDays(cv) {
  const selected = Object.keys(days).filter(code => cv.available_days?.includes(code));
  if (selected.length === Object.keys(days).length) return t("Tous les jours");
  return dayList.format(selected.map((code, index) =>
    (lang === "fr" && index > 0 ? days[code].toLowerCase() : days[code])));
}

// Une saison commence une année et finit la suivante : « 2025–2026 ». Sans année : le mot « Saison ».
export const seasonPeriod = year => (Number.isInteger(year) ? `${year}–${year + 1}` : t("Saison"));

// Les autres postes du joueur, par leur code. Un vieux CV n'en avait qu'un.
export const extraPositions = cv => cv.additional_positions ?? (cv.secondary_position ? [cv.secondary_position] : []);

// Ce que cherche le joueur : les mêmes lignes dans son aperçu et dans le CV reçu par le club.
export const searchFacts = cv => [
  [t("Taille (cm)"), cv.height_cm],
  [t("Niveau recherché"), cv.division],
  [t("Disponibilité"), availability[cv.availability]],
  [t("Jours disponibles"), availableDays(cv)],
  [t("Rayon de recherche (km)"), cv.radius_km],
];

// ----- Les motivations et le palmarès -----

const honourItem = ({ title, year, club }) => el("li", {},
  el("div", {}, el("strong", {}, title), club ? el("span", {}, club) : null),
  year ? el("span", {}, year) : null);

// L’aperçu joueur et le CV reçu par un club montrent les mêmes éléments, uniquement s’ils sont renseignés.
export function appendProject(container, cv, heading) {
  const goals = (cv.motivations ?? []).map(code => motivations[code]).filter(Boolean);
  if (goals.length) {
    container.append(el(heading, {}, t("Motivations")),
      el("ul", { class: "cv-goals" }, ...goals.map(goal => el("li", {}, goal))));
  }
  if (cv.honours?.length) {
    container.append(el(heading, {}, t("Palmarès")),
      el("ul", { class: "cv-honours" }, ...cv.honours.map(honourItem)));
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

// Le reste du CV, à déplier. Rien à montrer : null.
export function sportCV({ cv, sport_code }) {
  if (!cv) return null;
  const details = disclosure(t("CV sportif"));
  details.className = "prose";
  function addFacts(pairs) {
    const list = facts(pairs);
    if (list.childElementCount) details.append(list);
  }
  addFacts([
    [t("Autres postes"), extraPositions(cv).map(position => tPosition(sport_code, position)).join(", ")],
    [t("Main dominante"), cv.hand && t(cv.hand)],
    ...searchFacts(cv),
  ]);
  appendProject(details, cv, "h4");
  for (const season of cv.seasons) {
    details.append(el("h4", {}, [seasonPeriod(season.year), season.club, season.division].filter(Boolean).join(", ")));
    addFacts(Object.entries(stats).map(([key, label]) => [label, season.stats[key]]));
  }
  return details.childElementCount > 1 ? details : null;
}
