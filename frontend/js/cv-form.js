// Le formulaire du CV (mon-parcours.html) : le joueur, ses postes, ses saisons et son palmarès.
// Les mots du CV sont dans cv.js. L'aperçu, à côté du formulaire, est dans cv-summary.js.
import { days, extraPositions, motivations, seasonPeriod, stats } from "./cv.js";
import { t } from "./i18n.js";
import { account } from "./layout.js";
import { button, byId, el, field, note } from "./ui.js";

const MOST_SEASONS = 15;                               // le nombre de saisons que le serveur accepte
const thisYear = new Date().getFullYear();
const currentSeason = new Date().getMonth() < 6 ? thisYear - 1 : thisYear;   // une saison commence en juillet
const seasons = byId("seasons");
const honours = byId("honours");
let sport;                                             // le sport du CV, donné par fillPlayer
let changed;                                           // à appeler quand une ligne arrive ou s'en va

// codes : écrit aussi le sigle, « R3 (Régional 3) ».
export function addOptions(select, options, codes = false) {
  for (const { code, label } of options) {
    select.append(el("option", { value: code }, codes ? `${code} (${label})` : label));
  }
}

// ----- Les postes -----

const selectedPositions = new Set();                   // les autres postes, dans l'ordre où le joueur les a cochés

function keepPosition({ value, checked }) {
  if (checked) selectedPositions.add(value);
  else selectedPositions.delete(value);
}

// Le poste principal n'est pas proposé une deuxième fois parmi les autres.
function updatePositions() {
  const main = byId("position_code").value;
  const choices = [...byId("additional_positions").elements];
  // Si un autre poste devient principal, le précédent prend sa place dans la sélection.
  const previous = choices.find(input => input.disabled);
  const selected = choices.find(input => input.value === main);
  if (selected?.checked && previous) previous.checked = true;
  for (const input of choices) {
    input.disabled = input.closest("label").hidden = input === selected;
    if (input === selected) input.checked = false;
    keepPosition(input);
  }
  for (const row of seasons.children) updateStatistics(row);
}

// ----- Une saison ou une distinction : une ligne qu'on peut ajouter et retirer -----

// Un identifiant propre à chaque ligne garde les noms reliés à leur champ après une suppression.
const rowCount = { season: 0, honour: 0 };
function newRow(kind, removeText, onRemove) {
  rowCount[kind] += 1;
  const id = `${kind}-${rowCount[kind]}`;
  const heading = el("h3", { id: id + "-heading" });   // son texte est écrit par showTitles
  return el("fieldset", { id, "aria-labelledby": heading.id },
    el("div", { class: "section-head" }, heading, button(removeText, onRemove)));
}

function rowField(row, key, label, input, value) {
  input.id = input.name = row.id + "-" + key;
  input.dataset.key = key;
  input.value = value ?? "";
  return field(label, input);
}

const yearInput = attributes =>
  el("input", { type: "number", min: 1900, max: thisYear + 1, inputmode: "numeric", ...attributes });

// ----- Les saisons -----

// Sans data, c'est une ligne vide que le joueur vient d'ajouter.
function addSeason(data = {}) {
  const add = byId("add-season");
  const row = newRow("season", t("Retirer cette saison"), () => {
    row.remove();
    add.hidden = false;
    add.focus();
    changed();
  });
  const start = yearInput({ required: true });
  const division = el("select", {}, el("option", { value: "" }, t("Non précisé")));
  addOptions(division, sport.divisions, true);
  row.append(
    el("div", { class: "field-row" },
      rowField(row, "year", t("Année de début"), start, data.year ?? currentSeason - seasons.childElementCount),
      rowField(row, "division", t("Niveau joué"), division, data.division)),
    rowField(row, "club", t("Nom du club"), el("input", { maxlength: 150, required: true }), data.club),
    note(t("Laisse vides les statistiques que tu ne connais pas.")),
    el("div", { class: "field-row statistics" }));
  seasons.append(row);
  updateStatistics(row, data.stats);
  add.hidden = seasons.childElementCount >= MOST_SEASONS;
  if (!data.year) {
    changed();
    start.focus();
  }
}

// Les statistiques à demander, selon le sport et le poste.
// Le serveur a la même liste (« statKeys », backend/onboarding-validation.js).
function metrics() {
  const position = byId("position_code").value;
  switch (sport.code) {
    case "football": return position === "GB"
      ? ["matches", "minutes", "saves", "goals_against"] : ["matches", "minutes", "goals", "assists"];
    case "handball": return position === "GB"
      ? ["matches", "saves", "shots_faced"] : ["matches", "goals", "shots", "assists"];
    case "volley": return position === "LI"
      ? ["matches", "sets", "receptions", "digs"] : ["matches", "sets", "aces", "blocks"];
    case "basket": return ["matches", "points", "rebounds", "assists", "steals"];
  }
}

// Un changement de poste peut modifier les compteurs. Si le joueur revient sur son
// premier choix, ses saisies sont encore disponibles, seules celles visibles sont envoyées.
function updateStatistics(row, values = {}) {
  const part = row.querySelector(".statistics");
  const keys = metrics();
  for (const input of part.querySelectorAll("input")) {
    input.disabled = input.closest(".field").hidden = !keys.includes(input.dataset.key);
  }
  for (const key of keys) {
    const existing = part.querySelector(`[data-key="${key}"]`);
    const input = () => el("input", { type: "number", min: 0, max: 99999, inputmode: "numeric" });
    part.append(existing ? existing.closest(".field") : rowField(row, key, stats[key], input(), values[key]));
  }
}

function readSeason(row) {
  const season = { stats: {} };
  for (const input of row.querySelectorAll("[data-key]:enabled")) {
    const { key } = input.dataset;
    if (key === "year") season.year = input.valueAsNumber;
    else if (key === "club" || key === "division") season[key] = input.value.trim();
    else if (input.value !== "") season.stats[key] = input.valueAsNumber;
  }
  return season;
}

// ----- Le palmarès -----

function addHonour(data = {}) {
  const row = newRow("honour", t("Retirer cette distinction"), () => {
    const next = row.nextElementSibling?.querySelector("input") ?? byId("add-honour");
    row.remove();
    next.focus();
    changed();
  });
  const title = el("input", { maxlength: 120 });
  const date = yearInput();
  const club = el("input", { maxlength: 150 });
  const error = el("small", { id: row.id + "-error", class: "honour-error" });
  title.setAttribute("aria-describedby", error.id);
  // Une ligne laissée vide ne bloque jamais l’inscription.
  row.addEventListener("input", () => {
    const partial = !title.value.trim() && (date.value || club.value.trim());
    error.textContent = partial ? t("Ajoute le titre de la distinction ou efface l’année et le club.") : "";
    title.setCustomValidity(error.textContent);
    if (!partial) title.removeAttribute("aria-invalid");
  });
  row.append(
    rowField(row, "title", t("Titre ou distinction"), title, data.title),
    el("div", { class: "field-row" },
      rowField(row, "year", t("Année (facultatif)"), date, data.year),
      rowField(row, "club", t("Club (facultatif)"), club, data.club)));
  title.after(error);
  honours.append(row);
  if (!data.title) {
    changed();
    title.focus();
  }
}

function readHonour(row) {
  const [title, date, club] = row.querySelectorAll("input");
  return { title: title.value.trim(), year: date.value ? date.valueAsNumber : null, club: club.value.trim() || null };
}

// ----- Tout le formulaire -----

const checkedValues = id => [...byId(id).querySelectorAll("input:checked")].map(input => input.value);

// Les réponses, telles que le serveur les attend (PUT /onboarding).
export function playerData() {
  const text = id => byId(id).value.trim();
  const data = {
    first_name: text("first_name"), last_name: text("last_name"), city: text("city"), adult: byId("adult").checked,
    sport_code: sport.code, position_code: byId("position_code").value, additional_positions: [...selectedPositions],
    division: byId("goal").value, availability: byId("availability").value,
    available_days: checkedValues("available_days"), motivations: checkedValues("motivations"),
    honours: [...honours.children].map(readHonour).filter(honour => honour.title),
    bio: text("bio"), seasons: [...seasons.children].map(readSeason),
  };
  const side = sport.code === "football" ? "foot" : "hand";
  data[side] = byId(side).value;
  for (const name of ["height_cm", "radius_km"]) {
    if (byId(name).value !== "") data[name] = byId(name).valueAsNumber;
  }
  return data;
}

// Les titres qui suivent la saisie : « Autres postes (2) », « 2025–2026 », « Distinction 1 ».
export function showTitles({ additional_positions: extras, motivations: goals, seasons: years }) {
  byId("positions-label").textContent = extras.length ? t("Autres postes ({n})", { n: extras.length })
    : t("Autres postes (facultatif)");
  byId("motivations-label").textContent = goals.length ? t("Mes motivations ({n})", { n: goals.length })
    : t("Mes motivations (facultatif)");
  const name = (row, title) => { row.querySelector("h3").textContent = title; };
  [...seasons.children].forEach((row, index) => name(row, seasonPeriod(years[index].year)));
  [...honours.children].forEach((row, index) => name(row, t("Distinction {n}", { n: index + 1 })));
}

// Les listes et les cases à cocher : leurs choix dépendent du sport.
function addChoices(profile) {
  addOptions(byId("position_code"), sport.positions);
  addOptions(byId("goal"), sport.divisions, true);
  const extras = extraPositions(profile);
  for (const code of extras) selectedPositions.add(code);
  for (const { code, label } of sport.positions) {
    const input = el("input", { type: "checkbox", name: "extra_position", value: code });
    input.checked = extras.includes(code);
    byId("additional_positions").append(el("label", {}, input, label));
  }
  for (const [code, label] of Object.entries(days)) {
    const input = el("input", {
      type: "checkbox", name: "available_day", value: code, checked: profile.available_days?.includes(code),
      class: "visually-hidden", "aria-label": label,
    });
    byId("available_days").append(el("label", { title: label }, input, label.slice(0, 3)));
  }
  for (const [code, label] of Object.entries(motivations)) {
    const input = el("input", {
      type: "checkbox", name: "motivation", value: code, checked: profile.motivations?.includes(code),
    });
    byId("motivations").append(el("label", {}, input, label));
  }
  byId("project-choices").open = Boolean(profile.motivations?.length);
  // Le football demande le pied fort, les autres sports la main dominante.
  const unused = byId(sport.code === "football" ? "hand" : "foot");
  unused.disabled = unused.closest(".field").hidden = true;
}

// Un CV déjà enregistré dans ce sport.
function fillSaved(profile) {
  const names = ["first_name", "last_name", "city", "position_code", "foot", "hand", "height_cm", "radius_km", "bio"];
  for (const name of names) byId(name).value = profile[name] ?? "";
  byId("goal").value = profile.division ?? "";
  byId("availability").value = profile.availability || "discuss";
  byId("adult").checked = profile.adult === true;
  for (const season of profile.seasons) addSeason(season);
  for (const honour of profile.honours ?? []) addHonour(honour);
}

// Premier CV dans ce sport : on reprend ce que la fiche du joueur contient déjà.
function fillKnown() {
  const known = ["first_name", "last_name", "city"];
  if (account.profile?.sport_code === sport.code) known.push("position_code", "foot", "bio");
  for (const name of known) byId(name).value = account.profile?.[name] ?? "";
}

// Prépare le formulaire. profile : le CV enregistré, ou null. onChange : appelée quand une ligne arrive ou s'en va.
export function fillPlayer(chosenSport, profile, onChange) {
  sport = chosenSport;
  changed = onChange;
  addChoices(profile ?? {});
  if (profile) fillSaved(profile);
  else fillKnown();
  updatePositions();
  byId("position_code").addEventListener("input", updatePositions);
  byId("additional_positions").addEventListener("input", event => keepPosition(event.target));
  byId("add-season").addEventListener("click", () => addSeason());
  byId("add-honour").addEventListener("click", () => addHonour());
}
