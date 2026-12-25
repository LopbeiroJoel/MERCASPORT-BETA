// Ce que les onglets de l'espace équipe ont en commun.
// Ce fichier ne charge pas layout.js (teams.js dit pourquoi) : on lui donne donc la liste des sports.
import { t } from "./i18n.js";
import { button, byId, el, errorLine, onSubmit } from "./ui.js";

export const ROLES = { MANAGER: t("Responsable du club"), COACH: t("Entraîneur"), PLAYER: t("Joueur") };

// « FC Nord / Seniors A / Football »
export const sportName = (code, sports) => sports.find(sport => sport.code === code.toLowerCase())?.label || code;
export const teamName = (team, sports) => [team.club_name, team.name, sportName(team.sport_code, sports)].join(" / ");

// Un événement du calendrier : a-t-il commencé, est-il fini ?
export const hasStarted = event => Date.parse(event.starts_at) <= Date.now();
export const isOver = event => Date.parse(event.ends_at) < Date.now();

// Le message en haut de la page, après une action. Un texte vide le cache.
export function announce(message, isError = false) {
  const line = byId("team-feedback");
  line.textContent = message;
  line.className = isError ? "form-error" : "form-success";
  line.hidden = !message;
  if (message) line.scrollIntoView({ block: "nearest" });
}

// Un bouton qui se bloque le temps de l'action. Si elle échoue, l'erreur s'affiche en haut de la page.
export function actionButton(text, run, style = "button quiet") {
  const control = button(text, async () => {
    control.disabled = true;
    try {
      await run();
    } catch (error) {
      announce(error.message, true);
    } finally {
      control.disabled = false;
    }
  }, style);
  return control;
}

// Un formulaire en une ligne : l'erreur, les champs, puis le bouton.
export function teamForm(submitText, send, ...fields) {
  const form = el("form", { method: "post", class: "team-form", novalidate: "" },
    errorLine(), ...fields, el("button", { type: "submit", class: "button" }, submitText));
  onSubmit(form, send);
  return form;
}

export const teamList = rows => el("ul", { class: "team-list" }, ...rows);
export const teamRow = (...content) => el("li", { class: "team-row" }, ...content);
export const sectionTitle = text => el("h3", { class: "form-title" }, text);
