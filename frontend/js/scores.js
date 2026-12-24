import { api } from "./api.js";
import { t } from "./i18n.js";
import { el, onSubmit, showFailure } from "./ui.js";

const field = (label, input) => el("div", { class: "field" }, el("label", {}, label, input));
const action = (label, onclick) => el("button", { type: "button", class: "link-button", onclick }, label);
const note = message => el("p", { class: "form-note" }, message);

// Les résultats sont consultés au dépliage de la fiche du match.
// Aucune requête indépendante par match au chargement du calendrier.
export function scoreDetails(path, { team, members }) {
  const box = el("div", {});
  const summary = el("summary", {}, t("Score du match"));
  const details = el("details", {}, summary, box);
  const roster = members.filter(m => m.role === "PLAYER");
  const football = team.sport_code === "FOOTBALL";
  const sets = team.sport_code === "VOLLEY";
  const name = id => roster.find(m => m.membership_id === id)?.name;

  function draw({ revision, score }, message) {
    box.replaceChildren();
    if (message) box.append(el("p", { class: "form-success", role: "status" }, message));
    if (score) {
      const result = t("{team} {ours} – {theirs} Adversaire", { team: team.name, ours: score.team, theirs: score.opponent });
      box.append(el("p", {}, el("strong", {}, result), sets ? t(" (sets)") : null));
      if (score.goals.length) box.append(el("ul", {}, ...score.goals.map(goal => el("li", {},
        [name(goal.scorer) && t("But de {name}", { name: name(goal.scorer) }),
          name(goal.assist) && t("Passe de {name}", { name: name(goal.assist) })].filter(Boolean).join(", ")))));
    } else box.append(note(t("Aucun score renseigné.")));
    if (!team.staff) return;

    const number = (label, key) => field(label, el("input", {
      type: "number", name: key, min: 0, max: 32767, step: 1, inputmode: "numeric", required: true, value: score?.[key],
    }));
    const rows = el("div", {});
    function addGoal(goal = {}) {
      const player = key => el("select", { name: key },
        el("option", { value: "" }, t("Non renseigné")),
        ...roster.map(m => el("option", { value: m.membership_id, selected: m.membership_id === goal[key] }, m.name)));
      const row = el("fieldset", {}, el("legend", {}, t("But de l’équipe")),
        el("div", { class: "field-row" }, field(t("Auteur du but"), player("scorer")), field(t("Passeur décisif"), player("assist"))),
        action(t("Retirer cette attribution"), () => row.remove()));
      rows.append(row);
    }
    for (const goal of score?.goals ?? []) addGoal(goal);
    const form = el("form", { method: "post" },
      note(t("Seule l’équipe voit ce résultat. Les CV des joueurs restent inchangés.")),
      el("div", { class: "field-row" }, number(sets ? t("Sets de l’équipe") : t("Notre équipe"), "team"),
        number(sets ? t("Sets adverses") : t("Adversaire"), "opponent")),
      rows, football ? action(t("Ajouter un buteur ou un passeur"), () => addGoal()) : null,
      el("p", { role: "alert", class: "form-error", hidden: true }),
      el("div", { class: "actions" }, el("button", { type: "submit", class: "button" }, t("Enregistrer le score"))));
    onSubmit(form, async data => {
      const goals = [...rows.children].map(row => ({
        scorer: row.querySelector("[name=scorer]").value || null,
        assist: row.querySelector("[name=assist]").value || null,
      }));
      const updated = { team: Number(data.team), opponent: Number(data.opponent), goals };
      draw(await api("PUT", path + "/score", { revision, score: updated }), t("Score enregistré."));
    });
    box.append(form);
    if (score) {
      const clear = el("form", { method: "post" },
        el("p", { role: "alert", class: "form-error", hidden: true }),
        el("button", { type: "submit", class: "button danger" }, t("Confirmer le retrait du score")));
      onSubmit(clear, async () => {
        draw(await api("PUT", path + "/score", { revision, score: null }), t("Score retiré."));
      });
      box.append(el("details", {}, el("summary", {}, t("Retirer le score")), clear));
    }
  }

  async function load() {
    const status = el("p", { role: "status" }, t("Chargement…"));
    box.replaceChildren(status);
    try { draw(await api("GET", path + "/score")); }
    catch (error) { showFailure(status, error.message, load); }
  }
  details.addEventListener("toggle", () => { if (details.open) load(); }, { once: true });
  return details;
}
