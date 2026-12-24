import { api } from "./api.js";
import { sports } from "./layout.js";
import { lang, t, tCode } from "./i18n.js";
import { el, bib, showFailure } from "./ui.js";
import { courtDrawing } from "./courts.js";
import { showSending } from "./motion.js";

const button = (text, onclick) => el("button", { type: "button", class: "link-button", onclick }, text);
const field = (label, select) => el("div", { class: "field" }, el("label", { for: select.id }, label), select);

export async function renderLineups(container, ctx) {
  const { team, eventId, open } = ctx;
  const base = `/teams/${team.id}/events`;
  const calendar = button(t("Voir le calendrier"), () => open("calendrier"));
  const view = el("div", {}, el("p", { role: "status" }, t("Chargement…")));
  container.replaceChildren(view);
  try {
    const { events } = await api("GET", base + "?kind=MATCH");
    const matches = events.filter(event => event.kind === "MATCH" && !event.cancelled_at);
    const selected = eventId
      ? matches.find(event => String(event.id) === String(eventId))
      : matches.find(event => Date.parse(event.ends_at) >= Date.now()) || matches.at(-1);
    if (!selected) {
      const empty = team.staff ? t("Aucun match prévu. Ajoute un match au calendrier pour préparer la composition.")
        : t("Aucun match au calendrier pour le moment.");
      view.replaceChildren(el("p", {}, eventId ? t("Ce match est indisponible.") : empty), calendar);
      return;
    }

    const date = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" });
    const picker = el("select", { id: "lineup-match" }, ...matches.map(match =>
      el("option", { value: match.id, selected: match === selected }, `${date.format(new Date(match.starts_at))} / ${match.title}`)));
    const url = `${base}/${selected.id}/lineup`;
    const { formations, lineup } = await api("GET", url);
    const sheet = el("div");
    view.replaceChildren(field(t("Match"), picker), sheet);
    const editor = { dirty: false };
    picker.addEventListener("change", () => {
      if (editor.dirty && !confirm(t("Quitter cette composition sans enregistrer tes modifications ?"))) {
        picker.value = selected.id;
        return;
      }
      open("composition", picker.value);
    });
    if (!lineup && !team.staff) {
      sheet.append(el("p", {}, t("La composition de ce match n’a pas encore été partagée.")), calendar);
      return;
    }
    drawSheet(sheet, ctx, { formations, lineup, url, picker, editor });
  } catch (error) {
    const alert = el("p", { role: "alert" });
    view.replaceChildren(alert, calendar);
    showFailure(alert, error.message, () => renderLineups(container, ctx));
  }
}

function drawSheet(sheet, { team, members, open }, { formations, lineup, url, picker, editor }) {
  const sport = team.sport_code.toLowerCase();
  const positions = sports.find(item => item.code === sport)?.positions || [];
  const label = code => positions.find(pos => pos.code === code)?.label || tCode(sport, code);
  const roster = members.filter(member => member.role === "PLAYER");
  const names = new Map(roster.map(member => [String(member.membership_id), member.name]));
  let layout = formations.find(item => item.code === lineup?.formation) || formations[0];
  let revision = lineup?.revision || 0;
  const starters = lineup?.starters || Array(layout.slots.length).fill(null);
  const bench = new Set(lineup?.bench);
  const formation = el("select", { id: "lineup-formation" }, ...formations.map(option =>
    el("option", { value: option.code, selected: layout === option }, option.code)));
  const pitch = el("ul", { "aria-label": t("Titulaires") });
  const court = el("div", { class: "lineup-court", "data-sport": sport }, courtDrawing(sport, { turned: true }), pitch);
  const fields = el("div", { class: "lineup-starters" });
  const reserves = el("div", { class: "lineup-bench" });
  const notice = el("p", { class: "form-note", role: "status" },
    lineup?.published ? t("Cette composition est visible par l’équipe.") : t("Le brouillon est réservé au staff."));
  const controls = el("fieldset", { class: "plain" },
    team.staff && formations.length > 1 ? field(t("Formation"), formation) : el("p", {}, el("strong", {}, layout.code)),
    team.staff ? notice : null, el("h3", {}, t("Titulaires")), fields,
    el("h3", {}, t("Remplaçants")), reserves);
  const form = el("form", { method: "post" }, controls);
  const result = el("p", { role: "status", hidden: true });
  sheet.append(el("div", { class: "lineup-layout" }, court, form));

  function changed() {
    editor.dirty = true;
    result.hidden = true;
    notice.className = "form-note";
    notice.textContent = t("Modifications non enregistrées.");
  }

  // Le terrain et les listes présentent toujours le même ordre de postes.
  // Chaque maillot donne accès au sélecteur correspondant au clavier ou au doigt.
  function drawPlayers() {
    const previous = fields.contains(document.activeElement) ? document.activeElement.id : null;
    const selected = new Set(starters);
    pitch.replaceChildren();
    fields.replaceChildren();
    reserves.replaceChildren();
    layout.slots.forEach(({ position, side, depth }, i) => {
      const name = names.get(starters[i]);
      const title = `${i + 1}. ${label(position)}`;
      const id = "lineup-slot-" + i;
      const player = el(team.staff ? "button" : "span", team.staff ? {
        type: "button", onclick: () => document.getElementById(id)?.focus(),
        "aria-label": `${title}, ${name || t("Poste libre")}`,
      } : {}, bib(position, sport), el("span", { class: "lineup-name" }, name || t("Poste libre")));
      pitch.append(el("li", {
        class: name ? null : "empty", style: `left:${side}%;bottom:${depth}%`,
      }, player));
      if (team.staff) {
        const select = el("select", { id }, el("option", { value: "" }, t("Poste libre")),
          ...Array.from(names, ([key, text]) => el("option", {
            value: key, selected: starters[i] === key, disabled: starters[i] !== key && selected.has(key),
          }, text)));
        select.addEventListener("change", () => {
          starters[i] = select.value || null;
          bench.delete(select.value);
          changed();
          drawPlayers();
        });
        fields.append(field(title, select));
      } else {
        fields.append(el("p", {}, title, el("strong", {}, name || t("Poste libre"))));
      }
    });
    for (const [id, name] of names) {
      if (selected.has(id)) continue;
      if (team.staff) {
        const input = el("input", { type: "checkbox", checked: bench.has(id) });
        input.addEventListener("change", () => {
          if (input.checked) bench.add(id);
          else bench.delete(id);
          changed();
        });
        reserves.append(el("div", { class: "check" }, el("label", {}, input, name)));
      } else if (bench.has(id)) reserves.append(el("strong", {}, name));
    }
    if (!reserves.childElementCount) reserves.append(el("p", {}, t("Aucun remplaçant.")));
    if (previous) document.getElementById(previous)?.focus({ preventScroll: true });
  }
  drawPlayers();
  if (!team.staff) return;
  formation.addEventListener("change", () => {
    layout = formations.find(option => option.code === formation.value);
    changed();
    drawPlayers();
  });
  if (!roster.length) notice.textContent = t("Aucun joueur dans cette équipe pour le moment.");

  const draft = el("button", { type: "submit", class: "button quiet" }, t("Enregistrer le brouillon"));
  const share = el("button", { type: "submit", class: "button" }, t("Partager dans le groupe"));
  controls.append(el("div", { class: "actions" }, draft, share), result);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (controls.disabled) return;
    const publish = event.submitter === share;
    const finish = showSending(publish ? share : draft);
    controls.disabled = picker.disabled = true;
    result.hidden = true;
    try {
      const response = await api("PUT", url, { revision, formation: layout.code, starters, bench: [...bench], publish });
      revision = response.lineup.revision;
      editor.dirty = false;
      notice.textContent = publish ? t("Cette composition est visible par l’équipe.") : t("Le brouillon est réservé au staff.");
      result.className = "form-success";
      result.replaceChildren(publish ? t("Composition partagée avec l’équipe.") : t("Brouillon enregistré. Seul le staff peut le consulter."));
      if (publish) result.append(" ", button(t("Voir le groupe"), () => open("groupe")));
    } catch (error) {
      result.className = "form-error";
      result.replaceChildren(error.message);
      if (error.status === 409) result.append(" ", button(t("Recharger la composition"), () => open("composition", picker.value)));
    } finally {
      await finish();
      controls.disabled = picker.disabled = false;
      result.hidden = false;
    }
  });
}
