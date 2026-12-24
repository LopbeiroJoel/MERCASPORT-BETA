import { api } from "./api.js";
import { account, requireAccount, refreshAccount, sports, sportsError, loadSports } from "./layout.js";
import { COURTS, courtDrawing, placeStyle } from "./courts.js";
import { stats, days, motivations, availableDays, appendProject } from "./cv.js";
import { t } from "./i18n.js";
import { el, bib, nextPage, onSubmit, showFailure } from "./ui.js";
import { drawPlay } from "./passe.js";

const byId = id => document.getElementById(id);
const form = byId("form");
const seasons = byId("seasons");
const honours = byId("honours");
const status = byId("status");
const params = new URLSearchParams(location.search);
const player = account?.role === "player";
const signingUp = Boolean(account?.incomplete);         // la première fois : c'est la fin de l'inscription
const year = new Date().getFullYear();
const currentSeason = new Date().getMonth() < 6 ? year - 1 : year;
const limit = 15;
let sport;
let seasonCount = 0;
let honourCount = 0;
const selectedPositions = new Set();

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

function pathFor(code) {
  const query = new URLSearchParams(params);
  if (code) query.set("sport", code);
  else query.delete("sport");
  return "mon-parcours.html" + (query.size ? "?" + query : "");
}

function sportChoice(item, saved) {
  const pitch = el("div", { class: "mini-court", "aria-hidden": "true" },
    courtDrawing(item.code, { turned: true, attackOnly: true }));
  const court = COURTS[item.code];
  for (const { code } of item.positions) {
    if (!court.half && court.places[code][0] <= 52) continue;
    const shirt = bib(code, item.code);
    shirt.style = placeStyle(item.code, code, { attackOnly: true });
    pitch.append(shirt);
  }
  const link = el("a", { class: "sport-tile", href: pathFor(item.code) }, pitch, el("h2", {}, item.label));
  if (saved) link.append(el("p", {}, t("Modifier mon CV")));
  return el("li", { "data-sport": item.code }, link);
}

function addOptions(select, options, codes = false) {
  for (const { code, label } of options) {
    select.append(el("option", { value: code }, codes ? code + " (" + label + ")" : label));
  }
}

// Un identifiant propre à chaque ligne garde les labels reliés à leur champ après une suppression.
function rowField(row, key, label, input, value) {
  input.id = input.name = row.id + "-" + key;
  input.dataset.key = key;
  input.value = value ?? "";
  return el("div", { class: "field" }, el("label", { for: input.id }, label), input);
}

function addSeason(data = {}) {
  const row = el("fieldset", { id: "season-" + ++seasonCount });
  const heading = el("h3", { id: row.id + "-title" });
  row.setAttribute("aria-labelledby", heading.id);
  const remove = el("button", {
    type: "button", class: "link-button",
    onclick: () => {
      row.remove();
      byId("add-season").hidden = false;
      byId("add-season").focus();
      updateSummary();
    },
  }, t("Retirer cette saison"));
  const division = el("select", {}, el("option", { value: "" }, t("Non précisé")));
  addOptions(division, sport.divisions, true);
  const start = el("input", { type: "number", min: 1900, max: year + 1, inputmode: "numeric", required: true });
  row.append(
    el("div", { class: "section-head" }, heading, remove),
    el("div", { class: "field-row" },
      rowField(row, "year", t("Année de début"), start, data.year ?? currentSeason - seasons.childElementCount),
      rowField(row, "division", t("Niveau joué"), division, data.division)),
    rowField(row, "club", t("Nom du club"), el("input", { maxlength: 150, required: true }), data.club),
    el("p", { class: "form-note" }, t("Laisse vides les statistiques que tu ne connais pas.")),
    el("div", { class: "field-row statistics" }));
  seasons.append(row);
  updateStatistics(row, data.stats);
  byId("add-season").hidden = seasons.childElementCount >= limit;
  if (!data.year) {
    updateSummary();
    start.focus();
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
    const existing = part.querySelector('[data-key="' + key + '"]');
    if (existing) part.append(existing.closest(".field"));
    else part.append(rowField(row, key, stats[key],
      el("input", { type: "number", min: 0, max: 99999, inputmode: "numeric" }), values[key]));
  }
}

function readSeasons() {
  return [...seasons.children].map(row => {
    const entry = { stats: {} };
    for (const input of row.querySelectorAll("[data-key]:enabled")) {
      const key = input.dataset.key;
      if (key === "year") entry.year = input.valueAsNumber;
      else if (key === "club" || key === "division") entry[key] = input.value.trim();
      else if (input.value !== "") entry.stats[key] = input.valueAsNumber;
    }
    return entry;
  });
}

function addHonour(data = {}) {
  const row = el("fieldset", { id: "honour-" + ++honourCount });
  const heading = el("h3", { id: row.id + "-heading" });
  row.setAttribute("aria-labelledby", heading.id);
  const title = el("input", { maxlength: 120 });
  const date = el("input", { type: "number", min: 1900, max: year + 1, inputmode: "numeric" });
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
  const add = byId("add-honour");
  const remove = el("button", {
    type: "button", class: "link-button",
    onclick: () => {
      const next = row.nextElementSibling?.querySelector("input") ?? add;
      row.remove();
      next.focus();
      updateSummary();
    },
  }, t("Retirer cette distinction"));
  row.append(
    el("div", { class: "section-head" }, heading, remove),
    rowField(row, "title", t("Titre ou distinction"), title, data.title),
    el("div", { class: "field-row" },
      rowField(row, "year", t("Année (facultatif)"), date, data.year),
      rowField(row, "club", t("Club (facultatif)"), club, data.club)));
  title.after(error);
  honours.append(row);
  if (!data.title) {
    updateSummary();
    title.focus();
  }
}

function readHonours() {
  const entries = [];
  for (const [index, row] of [...honours.children].entries()) {
    row.querySelector("h3").textContent = t("Distinction {n}", { n: index + 1 });
    const [title, date, club] = row.querySelectorAll("input");
    if (title.value.trim()) entries.push({
      title: title.value.trim(), year: date.value ? date.valueAsNumber : null, club: club.value.trim() || null,
    });
  }
  return entries;
}

function selectedCodes(id) {
  return [...byId(id).querySelectorAll("input:checked")].map(input => input.value);
}

function playerData() {
  const data = {
    first_name: byId("first_name").value.trim(), last_name: byId("last_name").value.trim(),
    city: byId("city").value.trim(), adult: byId("adult").checked,
    sport_code: sport.code, position_code: byId("position_code").value,
    additional_positions: [...selectedPositions],
    division: byId("goal").value, availability: byId("availability").value,
    available_days: selectedCodes("available_days"), motivations: selectedCodes("motivations"),
    honours: readHonours(),
    bio: byId("bio").value.trim(), seasons: readSeasons(),
  };
  const side = sport.code === "football" ? "foot" : "hand";
  data[side] = byId(side).value;
  for (const key of ["height_cm", "radius_km"]) {
    if (byId(key).value !== "") data[key] = byId(key).valueAsNumber;
  }
  return data;
}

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
    if (input.checked) selectedPositions.add(input.value);
    else selectedPositions.delete(input.value);
  }
  for (const row of seasons.children) updateStatistics(row);
}

function facts(pairs) {
  const list = el("dl", { class: "facts" });
  for (const [label, value] of pairs) {
    if (value || value === 0) list.append(el("dt", {}, label), el("dd", {}, value));
  }
  return list;
}

function updateSummary() {
  const summary = byId("summary");
  const pitch = byId("pitch");
  if (!player) {
    const numberLabel = byId("credential_kind").value === "AFFILIATION" ? t("Numéro d’affiliation") : t("Numéro de licence");
    byId("credential-label").textContent = numberLabel;
    const team = byId("team_name").value.trim();
    const division = byId("division").value;
    byId("preview-title").textContent = byId("name").value.trim() || t("Aperçu du club");
    summary.replaceChildren(
      team || division ? el("div", { class: "preview-role" },
        el("strong", {}, team || t("Nom de l’équipe")), el("span", {}, division)) : "",
      facts([[t("Ville"), byId("club_city").value]]),
      el("p", { class: "form-note" }, t("MercaSport vérifie le club et ton rôle avant de publier les annonces.")));
    return;
  }
  const data = playerData();
  const position = key => sport.positions.find(item => item.code === key)?.label;
  const extras = data.additional_positions;
  byId("positions-label").textContent = extras.length
    ? t("Autres postes ({n})", { n: extras.length }) : t("Autres postes (facultatif)");
  byId("motivations-label").textContent = data.motivations.length
    ? t("Mes motivations ({n})", { n: data.motivations.length }) : t("Mes motivations (facultatif)");
  // Ne pas reconstruire le terrain à chaque lettre saisie dans le formulaire.
  const positions = [data.position_code, ...extras].filter(Boolean);
  for (const shirt of pitch.querySelectorAll(".bib")) {
    if (!positions.includes(shirt.dataset.position)) shirt.remove();
  }
  for (const code of positions) {
    let shirt = pitch.querySelector('[data-position="' + code + '"]');
    if (!shirt) {
      shirt = bib(code, sport.code);
      shirt.dataset.position = code;
      shirt.style = placeStyle(sport.code, code);
      pitch.append(shirt);
    }
    shirt.classList.toggle("secondary", code !== data.position_code);
  }
  const title = [data.first_name, data.last_name].filter(Boolean).join(" ");
  byId("preview-title").textContent = title || t("Aperçu de mon CV");
  const foot = sport.code === "football";
  const side = byId(foot ? "foot" : "hand");
  summary.replaceChildren(
    data.position_code ? el("div", { class: "preview-role" },
      bib(data.position_code, sport.code), el("strong", {}, position(data.position_code)),
      el("span", {}, t("Poste principal"))) : "",
    facts([
      [t("Autres postes"), extras.map(position).join(", ")],
      [t("Ville"), data.city],
      [foot ? t("Pied fort") : t("Main dominante"), side.value && side.selectedOptions[0].text],
      [t("Taille (cm)"), data.height_cm], [t("Niveau recherché"), data.division],
      [t("Disponibilité"), byId("availability").selectedOptions[0]?.text],
      [t("Jours disponibles"), availableDays(data)],
      [t("Rayon de recherche (km)"), data.radius_km],
    ]));
  appendProject(summary, data, "h3");
  if (data.bio) summary.append(el("p", { class: "prose" }, data.bio));
  data.seasons.forEach((entry, index) => {
    const period = Number.isInteger(entry.year) ? entry.year + "–" + (entry.year + 1) : t("Saison");
    seasons.children[index].querySelector("h3").textContent = period;
    const heading = [period, entry.club, entry.division].filter(Boolean).join(", ");
    summary.append(el("h3", {}, heading));
    const pairs = Object.entries(entry.stats).map(([key, value]) => [stats[key], value]);
    if (pairs.length) summary.append(facts(pairs));
  });
}

function fillPlayer(profile) {
  addOptions(byId("position_code"), sport.positions);
  const extras = profile?.additional_positions ?? (profile?.secondary_position ? [profile.secondary_position] : []);
  extras.forEach(code => selectedPositions.add(code));
  for (const { code, label } of sport.positions) {
    const input = el("input", { type: "checkbox", name: "extra_position", value: code });
    input.checked = extras.includes(code);
    byId("additional_positions").append(el("label", {}, input, label));
  }
  addOptions(byId("goal"), sport.divisions, true);
  for (const [code, label] of Object.entries(days)) {
    const input = el("input", { type: "checkbox", name: "available_day", value: code,
      class: "visually-hidden", "aria-label": label, checked: profile?.available_days?.includes(code) });
    byId("available_days").append(el("label", { title: label }, input, label.slice(0, 3)));
  }
  for (const [code, label] of Object.entries(motivations)) {
    const input = el("input", { type: "checkbox", name: "motivation", value: code,
      checked: profile?.motivations?.includes(code) });
    byId("motivations").append(el("label", {}, input, label));
  }
  byId("project-choices").open = Boolean(profile?.motivations?.length);
  const unused = byId(sport.code === "football" ? "hand" : "foot");
  unused.disabled = unused.closest(".field").hidden = true;
  // Premier CV dans ce sport : on reprend ce que la fiche du joueur contient déjà.
  const known = ["first_name", "last_name", "city"];
  if (account.profile?.sport_code === sport.code) known.push("position_code", "foot", "bio");
  for (const name of known) byId(name).value = account.profile?.[name] ?? "";
  if (profile) {
    for (const name of ["first_name", "last_name", "city", "position_code",
      "foot", "hand", "height_cm", "radius_km", "bio"]) byId(name).value = profile[name] ?? "";
    byId("goal").value = profile.division ?? "";
    byId("availability").value = profile.availability || "discuss";
    byId("adult").checked = profile.adult === true;
    for (const season of profile.seasons) addSeason(season);
    for (const entry of profile.honours ?? []) addHonour(entry);
  }
  updatePositions();
  byId("position_code").addEventListener("input", updatePositions);
  byId("additional_positions").addEventListener("input", event => {
    const choice = event.target;
    if (choice.checked) selectedPositions.add(choice.value);
    else selectedPositions.delete(choice.value);
  });
  document.querySelector(".pitch-link").addEventListener("click", () => {
    document.querySelector(".back-to-form").href = "#position_code";
  });
  byId("view-preview").addEventListener("click", () => {
    document.querySelector(".back-to-form").href = "#form";
  });
  byId("add-season").addEventListener("click", () => addSeason());
  byId("add-honour").addEventListener("click", () => addHonour());
}

function finish(saved) {
  byId("editor").hidden = true;
  byId("done").hidden = false;
  byId("done-title").textContent = player ? t("Ton CV est enregistré") : t("Ta demande a été envoyée");
  byId("message").textContent = player
    ? t("Tu peux maintenant postuler aux offres de {sport}.", { sport: sport.label.toLowerCase() })
    : t("MercaSport vérifie le club et ton rôle avant de publier les annonces.");
  byId("more").hidden = !player || saved.sports.length >= sports.length;
  byId("more").href = pathFor();
  if (params.get("retour")) {
    byId("continue").href = nextPage(account.role);
    byId("continue").textContent = t("Continuer");
  }
  if (signingUp) {
    byId("done").className = "signup";
    byId("done-side").className = "signup-side";
    byId("message").className = "signup-lead";
    const goTo = drawPlay(byId("play"), sport.code, 3);
    // Deux images d'attente : le terrain s'affiche d'abord, puis le tir part.
    requestAnimationFrame(() => requestAnimationFrame(() => goTo(4)));
  }
  scrollTo({ top: 0 });
  byId("done-title").focus({ preventScroll: true });
}

function edit(profile) {
  byId("editor-title").textContent = player ? t("Mon CV sportif") : t("Inscrire mon club");
  byId("change-sport").href = pathFor();
  byId("sport-hero").dataset.sport = sport.code;
  byId("sport-label").textContent = sport.label;
  byId("pitch").style.setProperty("--ratio", COURTS[sport.code].size.join(" / "));
  byId("pitch").append(courtDrawing(sport.code));
  const fields = byId(account.role + "-fields");
  fields.hidden = fields.disabled = false;
  if (player) fillPlayer(profile);
  else addOptions(byId("division"), sport.divisions, true);
  byId("save").textContent = player ? t("Enregistrer mon CV") : t("Envoyer ma demande");
  form.addEventListener("input", updateSummary);
  updateSummary();
  onSubmit(form, async ({ club_city, ...club }) => {
    const body = player ? playerData() : { ...club, city: club_city, sport_code: sport.code };
    const saved = await api("PUT", "/onboarding", body);
    form.reset();
    finish(saved);
    await refreshAccount();
  });
  byId("intro").hidden = true;
  byId("editor").hidden = false;
}

async function start() {
  if (sportsError) {
    showFailure(status, sportsError, async () => { await loadSports(); start(); });
    return;
  }
  sport = sports.find(item => item.code === params.get("sport"));
  try {
    const result = await api("GET", "/onboarding" + (sport ? "?sport=" + sport.code : ""));
    if (!player && result.profile) return location.replace("profil.html");
    if (sport) return edit(result.profile);
    byId("page-title").textContent = player ? t("Quel sport pratiques-tu ?") : t("Dans quel sport recrutes-tu ?");
    status.textContent = player ? t("Choisis un sport pour compléter ton CV.") : t("Choisis le sport de ton équipe.");
    byId("sports").replaceChildren(...sports.map(item => sportChoice(item, result.sports.includes(item.code))));
    byId("sports").hidden = false;
  } catch (error) {
    showFailure(status, error.message, start);
  }
}

if (requireAccount()) {
  if (account.role === "admin") location.replace("profil.html");
  else start();
}
