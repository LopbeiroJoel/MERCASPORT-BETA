import { api } from "./api.js";
import { sports } from "./layout.js";
import { lang, t, tCode } from "./i18n.js";
import { el, bib, showFailure } from "./ui.js";
import { courtDrawing } from "./courts.js";
import { button, draftAndShare, drawConvocation, field } from "./convocations.js";
import { place } from "./placement.js";

// La composition d'un match. Au football, la convocation est au-dessus, et les titulaires sont choisis parmi les convoqués.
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
    const url = `${base}/${selected.id}`;
    const football = team.sport_code === "FOOTBALL";
    const [{ formations, lineup }, { convocation }] = await Promise.all([
      api("GET", url + "/lineup"), football ? api("GET", url + "/convocation") : {},
    ]);
    const sheet = el("div");
    view.replaceChildren(field(t("Match"), picker), sheet);
    const unsaved = new Set();                         // les parties modifiées et pas encore enregistrées
    picker.addEventListener("change", () => {
      if (unsaved.size && !confirm(t("Quitter ce match sans enregistrer tes modifications ?"))) {
        picker.value = selected.id;
        return;
      }
      open("composition", picker.value);
    });
    if (football && team.staff && !ctx.members.some(member => member.role === "PLAYER")) {
      sheet.append(el("p", {}, t("Aucun joueur dans cette équipe pour le moment.")), button(t("Inviter un membre"), () => open("invitations")));
      return;
    }
    const match = { event: selected, url, picker, unsaved, formations, lineup, convocation };
    const squad = football ? drawConvocation(sheet, ctx, match) : null;
    if (football && !team.staff && !convocation && !lineup) {
      sheet.append(calendar);                          // rien n'est encore envoyé : une phrase suffit
      return;
    }
    if (football) sheet.append(el("h3", { class: "form-title" }, t("Composition")));
    if (!lineup && !team.staff) {
      sheet.append(el("p", {}, t("La composition de ce match n’a pas encore été partagée.")), calendar);
      return;
    }
    drawSheet(sheet, ctx, match, squad);
  } catch (error) {
    const alert = el("p", { role: "alert" });
    view.replaceChildren(alert, calendar);
    showFailure(alert, error.message, () => renderLineups(container, ctx));
  }
}

// squad : la liste des convoqués (convocations.js), au football seulement.
function drawSheet(sheet, { team, members, open }, { event, url, picker, unsaved, formations, lineup }, squad) {
  const sport = team.sport_code.toLowerCase();
  const positions = sports.find(item => item.code === sport)?.positions || [];
  const label = code => positions.find(pos => pos.code === code)?.label || tCode(sport, code);
  const roster = members.filter(member => member.role === "PLAYER");
  const names = new Map(roster.map(member => [String(member.membership_id), member.name]));
  let layout = formations.find(item => item.code === lineup?.formation) || formations[0];
  let revision = lineup?.revision || 0;
  let published = Boolean(lineup?.published);
  let starters = lineup?.starters || Array(layout.slots.length).fill(null);
  // Un joueur décoché dans la convocation laisse son poste libre. Recoché, il le retrouve.
  const available = id => names.has(id) && (!squad || squad.called.has(id));
  const placed = () => starters.map(id => (available(id) ? id : null));
  let bench = lineup?.bench || [];
  const formation = el("select", { id: "lineup-formation" }, ...formations.map(option =>
    el("option", { value: option.code, selected: layout === option }, option.code)));
  const pitch = el("ul", { "aria-label": t("Titulaires") });
  const court = el("div", { class: "lineup-court", "data-sport": sport }, courtDrawing(sport, { turned: true }), pitch);
  const fields = el("div", { class: "lineup-starters" });
  const reserves = el("div", { class: "lineup-bench" });
  const notice = el("p", { class: "form-note", role: "status" });
  const warning = el("p", { class: "form-error", role: "status", hidden: true });
  // Sur le terrain de football, le nom de famille suffit : le nom entier serait coupé. Il est dans la liste.
  const short = name => (squad && name ? name.slice(name.indexOf(" ") + 1) : name);
  const heading = text => el(squad ? "h4" : "h3", {}, text);   // au football, « Composition » est déjà un h3
  const controls = el("fieldset", { class: "plain" },
    team.staff && formations.length > 1 ? field(t("Formation"), formation) : el("p", {}, el("strong", {}, layout.code)),
    team.staff ? notice : null, heading(t("Titulaires")), fields, warning, heading(t("Remplaçants")), reserves);
  const form = el("form", { method: "post" }, controls);
  let result;
  sheet.append(el("div", { class: "lineup-layout" }, court, form));

  function changed() {
    unsaved.add("composition");
    result.hidden = true;
    showNotice();
  }

  function showNotice() {
    if (unsaved.has("composition")) notice.textContent = t("Modifications non enregistrées.");
    else if (!names.size) notice.textContent = t("Aucun joueur dans cette équipe pour le moment.");
    else if (squad && !squad.called.size) notice.textContent = t("Coche d’abord des joueurs dans la convocation.");
    else if (!published) notice.textContent = t("Le brouillon est réservé au staff.");
    else if (!squad || squad.isShown()) notice.textContent = t("Cette composition est visible par l’équipe.");
    else notice.textContent = t("L’équipe verra cette version quand tu enverras la convocation.");
  }

  // Le staff est prévenu quand un titulaire a répondu « Absent », mais il décide.
  function showAbsent(selected) {
    const missing = team.staff && squad ? [...squad.absent].filter(id => selected.has(id)) : [];
    warning.hidden = !missing.length;
    warning.replaceChildren(...missing.map(id => el("span", {}, t("{name} est titulaire et a répondu « Absent ».", { name: names.get(id) }))));
  }

  // Le terrain et les listes présentent toujours le même ordre de postes.
  // Chaque maillot donne accès au sélecteur correspondant au clavier ou au doigt.
  function drawPlayers() {
    const previous = form.contains(document.activeElement) ? document.activeElement.id : null;
    const line = placed();
    const selected = new Set(line);
    const choices = Array.from(names).filter(([key]) => available(key));
    const others = choices.filter(([key]) => !selected.has(key));
    // Au football, les remplaçants sont tous les autres convoqués. Dans les autres sports, le staff les coche.
    const isReserve = ([key]) => Boolean(squad) || bench.includes(key);
    pitch.replaceChildren();
    fields.replaceChildren();
    reserves.replaceChildren();
    layout.slots.forEach(({ position, side, depth }, i) => {
      const name = names.get(line[i]);
      const title = `${i + 1}. ${label(position)}`;
      const id = "lineup-slot-" + i;
      const player = el(team.staff ? "button" : "span", team.staff ? {
        type: "button", onclick: () => document.getElementById(id)?.focus(),
        "aria-label": `${title}, ${name || t("Poste libre")}`,
      } : {}, bib(position, sport), el("span", { class: "lineup-name" }, short(name) || t("Poste libre")));
      pitch.append(el("li", {
        class: name ? null : "empty", style: `left:${side}%;bottom:${depth}%`,
      }, player));
      if (team.staff) {
        const option = ([key, text]) => el("option", { value: key, selected: line[i] === key },
          squad?.absent.has(key) ? t("{name} (absent)", { name: text }) : text);
        const group = (title, players) => (players.length ? el("optgroup", { label: title }, ...players.map(option)) : null);
        // Choisir un joueur déjà placé fait un échange : la liste montre donc qui est titulaire et qui est remplaçant.
        const select = el("select", { id }, el("option", { value: "" }, t("Poste libre")),
          ...others.filter(player => !isReserve(player)).map(option),
          group(t("Titulaires"), choices.filter(([key]) => selected.has(key))),
          group(t("Remplaçants"), others.filter(isReserve)));
        select.addEventListener("change", () => {
          ({ starters, bench } = place({ starters, bench }, i, select.value));
          changed();
          drawPlayers();
        });
        fields.append(field(title, select));
      } else {
        fields.append(el("p", {}, title, el("strong", {}, name || t("Poste libre"))));
      }
    });
    if (squad && others.length) reserves.append(el("p", {}, others.map(([, name]) => name).join(", ")));
    for (const [id, name] of squad ? [] : others) {
      if (team.staff) {
        const input = el("input", { type: "checkbox", id: "lineup-bench-" + id, checked: bench.includes(id) });
        input.addEventListener("change", () => {
          bench = input.checked ? [...bench, id] : bench.filter(other => other !== id);
          changed();
          drawPlayers();
        });
        reserves.append(el("div", { class: "check" }, el("label", {}, input, name)));
      } else if (bench.includes(id)) reserves.append(el("strong", {}, name));
    }
    if (!reserves.childElementCount) reserves.append(el("p", {}, t("Aucun remplaçant.")));
    showAbsent(selected);
    if (previous) document.getElementById(previous)?.focus({ preventScroll: true });
  }
  drawPlayers();
  if (!team.staff) return;
  formation.addEventListener("change", () => {
    layout = formations.find(option => option.code === formation.value);
    changed();
    drawPlayers();
  });
  result = draftAndShare(form, controls, {
    label: squad ? t("Partager la composition") : t("Partager dans le groupe"), picker, reload: () => open("composition", event.id),
    async save(publish) {
      if (squad && !squad.isSaved()) throw new Error(t("Enregistre d’abord la convocation de ce match."));
      const response = await api("PUT", url + "/lineup", { revision, formation: layout.code, starters: placed(), bench, publish });
      ({ revision, published } = response.lineup);
      unsaved.delete("composition");
      showNotice();
      return publish ? [t("Composition partagée avec l’équipe."), " ", button(t("Voir le groupe"), () => open("groupe"))]
        : [t("Brouillon enregistré. Seul le staff peut le consulter.")];
    },
  });
  showNotice();
  if (squad) {
    squad.redraw = () => {
      result.hidden = true;
      drawPlayers();
      showNotice();
    };
  }
}
