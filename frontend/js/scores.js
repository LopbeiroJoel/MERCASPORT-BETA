// Le score d'un match, dans le calendrier de l'équipe (calendar.js). Toute l'équipe le lit, le staff l'écrit.
import { api } from "./api.js";
import { t } from "./i18n.js";
import { button, disclosure, el, errorLine, field, note, onSubmit, showFailure } from "./ui.js";

// path : l'adresse du match sur le serveur.
export function scoreDetails(path, { team, members }) {
  const box = el("div", {});
  const details = disclosure(t("Score du match"), box);
  const players = members.filter(member => member.role === "PLAYER");
  const inSets = team.sport_code === "VOLLEY";         // au volley, on compte les sets gagnés

  // ----- Le résultat -----

  // « But de Léa Martin, Passe de Inès Bernard ». Un joueur non renseigné, ou parti de l'équipe, n'est pas écrit.
  function goalLine({ scorer, assist }) {
    const name = id => players.find(player => player.membership_id === id)?.name;
    return el("li", {}, [
      name(scorer) && t("But de {name}", { name: name(scorer) }),
      name(assist) && t("Passe de {name}", { name: name(assist) }),
    ].filter(Boolean).join(", "));
  }

  function result(score) {
    if (!score) return [note(t("Aucun score renseigné."))];
    const line = t("{team} {ours} – {theirs} Adversaire", { team: team.name, ours: score.team, theirs: score.opponent });
    return [
      el("p", {}, el("strong", {}, line), inSets ? t(" (sets)") : null),
      ...(score.goals.length ? [el("ul", {}, ...score.goals.map(goalLine))] : []),
    ];
  }

  // ----- L'écrire, pour le staff -----
  // save : enregistre un score, ou l'efface (null), puis redessine avec un message.

  // Un but de l'équipe : qui l'a marqué, qui a fait la passe. Les deux sont facultatifs.
  function goalFields(goal = {}) {
    const player = key => el("select", { name: key },
      el("option", { value: "" }, t("Non renseigné")),
      ...players.map(({ membership_id: id, name }) => el("option", { value: id, selected: id === goal[key] }, name)));
    const row = el("fieldset", {}, el("legend", {}, t("But de l’équipe")),
      el("div", { class: "field-row" },
        field(t("Auteur du but"), player("scorer")), field(t("Passeur décisif"), player("assist"))),
      button(t("Retirer cette attribution"), () => row.remove()));
    return row;
  }

  function scoreForm(score, save) {
    const number = (label, name) => field(label, el("input", {
      type: "number", name, min: 0, max: 32767, step: 1, inputmode: "numeric", required: "", value: score?.[name],
    }));
    const goals = el("div", {}, ...(score?.goals ?? []).map(goalFields));
    const form = el("form", { method: "post" },
      note(t("Seule l’équipe voit ce résultat. Les CV des joueurs restent inchangés.")),
      el("div", { class: "field-row" },
        number(inSets ? t("Sets de l’équipe") : t("Notre équipe"), "team"),
        number(inSets ? t("Sets adverses") : t("Adversaire"), "opponent")),
      goals,
      team.sport_code === "FOOTBALL"
        ? button(t("Ajouter un buteur ou un passeur"), () => goals.append(goalFields())) : null,
      errorLine(),
      el("div", { class: "actions" }, el("button", { type: "submit", class: "button" }, t("Enregistrer le score"))));
    const chosen = (row, name) => row.querySelector(`[name=${name}]`).value || null;
    onSubmit(form, data => save({
      team: Number(data.team), opponent: Number(data.opponent),
      goals: [...goals.children].map(row => ({ scorer: chosen(row, "scorer"), assist: chosen(row, "assist") })),
    }, t("Score enregistré.")));
    return form;
  }

  function removalForm(save) {
    const form = el("form", { method: "post" }, errorLine(),
      el("button", { type: "submit", class: "button danger" }, t("Confirmer le retrait du score")));
    onSubmit(form, () => save(null, t("Score retiré.")));
    return disclosure(t("Retirer le score"), form);
  }

  // ----- Le dessin -----

  // revision : la version du score qu'on a lue. Le serveur refuse si un collègue a enregistré entre-temps.
  function draw({ revision, score }, message) {
    const save = async (changed, done) =>
      draw(await api("PUT", path + "/score", { revision, score: changed }), done);
    box.replaceChildren();
    if (message) box.append(el("p", { class: "form-success", role: "status" }, message));
    box.append(...result(score));
    if (team.staff) box.append(scoreForm(score, save));
    if (team.staff && score) box.append(removalForm(save));
  }

  async function load() {
    const status = el("p", { role: "status" }, t("Chargement…"));
    box.replaceChildren(status);
    try {
      draw(await api("GET", path + "/score"));
    } catch (error) {
      showFailure(status, error.message, load);
    }
  }

  // Le score se demande quand on déplie la ligne : le calendrier n'envoie donc pas une requête par match.
  details.addEventListener("toggle", () => { if (details.open) load(); }, { once: true });
  return details;
}
