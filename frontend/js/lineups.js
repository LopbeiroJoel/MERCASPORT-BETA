// L'onglet « Compositions » de l'espace équipe : on choisit un match, puis on place les joueurs sur le terrain.
// Au football, la convocation est au-dessus (convocations.js), et les titulaires sont choisis parmi les convoqués.
import { api } from "./api.js";
import { draftAndShare, drawConvocation } from "./convocations.js";
import { courtDrawing } from "./courts.js";
import { locale, t, tCode } from "./i18n.js";
import { sports } from "./layout.js";
import { place } from "./placement.js";
import { isOver, sectionTitle } from "./team-tools.js";
import { bib, button, byId, el, field, showFailure } from "./ui.js";

const dateAndHour = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

// ----- Le match -----

// La liste des matchs. unsaved : les parties modifiées et pas encore enregistrées.
function matchPicker(matches, selected, unsaved, open) {
  const picker = el("select", { id: "lineup-match" }, ...matches.map(match => el("option",
    { value: match.id, selected: match === selected },
    `${dateAndHour.format(new Date(match.starts_at))} / ${match.title}`)));
  picker.addEventListener("change", () => {
    if (unsaved.size && !confirm(t("Quitter ce match sans enregistrer tes modifications ?"))) {
      picker.value = selected.id;
      return;
    }
    open("composition", picker.value);
  });
  return picker;
}

export async function renderLineups(container, ctx) {
  const { team, members, eventId, open } = ctx;
  const base = `/teams/${team.id}/events`;
  const football = team.sport_code === "FOOTBALL";
  const calendar = button(t("Voir le calendrier"), () => open("calendrier"));
  const view = el("div", {}, el("p", { role: "status" }, t("Chargement…")));
  container.replaceChildren(view);
  try {
    const { events } = await api("GET", base + "?kind=MATCH");
    const matches = events.filter(event => event.kind === "MATCH" && !event.cancelled_at);
    // Le match demandé dans l'adresse. Sinon le prochain, ou le dernier s'il n'y en a plus.
    const event = eventId ? matches.find(match => String(match.id) === String(eventId))
      : matches.find(match => !isOver(match)) || matches.at(-1);
    if (!event) {
      const empty = team.staff ? t("Aucun match prévu. Ajoute un match au calendrier pour préparer la composition.")
        : t("Aucun match au calendrier pour le moment.");
      view.replaceChildren(el("p", {}, eventId ? t("Ce match est indisponible.") : empty), calendar);
      return;
    }

    const url = `${base}/${event.id}`;
    const [{ formations, lineup }, { convocation }] = await Promise.all([
      api("GET", url + "/lineup"), football ? api("GET", url + "/convocation") : {},
    ]);
    const unsaved = new Set();
    const picker = matchPicker(matches, event, unsaved, open);
    const sheet = el("div");
    view.replaceChildren(field(t("Match"), picker), sheet);

    const match = { event, url, picker, unsaved, formations, lineup, convocation };
    let squad = null;                                  // la liste des convoqués, au football seulement
    if (football) {
      if (team.staff && !members.some(member => member.role === "PLAYER")) {
        sheet.append(el("p", {}, t("Aucun joueur dans cette équipe pour le moment.")),
          button(t("Inviter un membre"), () => open("invitations")));
        return;
      }
      squad = drawConvocation(sheet, ctx, match);
      if (!team.staff && !convocation && !lineup) {
        sheet.append(calendar);                        // rien n'est encore envoyé : une phrase suffit
        return;
      }
      sheet.append(sectionTitle(t("Composition")));
    }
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

// ----- La feuille de match -----

// Le terrain, la liste des titulaires et les remplaçants. Le staff peut tout changer, un joueur lit.
function drawSheet(sheet, { team, members, open }, { event, url, picker, unsaved, formations, lineup }, squad) {
  const sport = team.sport_code.toLowerCase();
  const positions = sports.find(item => item.code === sport)?.positions || [];
  const positionName = code => positions.find(item => item.code === code)?.label || tCode(sport, code);
  const names = new Map(members.filter(member => member.role === "PLAYER")
    .map(member => [String(member.membership_id), member.name]));

  let layout = formations.find(item => item.code === lineup?.formation) || formations[0];
  let starters = lineup?.starters || Array(layout.slots.length).fill(null);   // un joueur par poste, ou null
  let bench = lineup?.bench || [];
  let published = Boolean(lineup?.published);
  let revision = lineup?.revision || 0;                // le serveur refuse si un collègue a enregistré entre-temps

  // Un joueur décoché dans la convocation laisse son poste libre. Recoché, il le retrouve.
  const available = id => names.has(id) && (!squad || squad.called.has(id));
  const placed = () => starters.map(id => (available(id) ? id : null));

  // ----- Les parties de la feuille -----

  const formation = el("select", { id: "lineup-formation" }, ...formations.map(option =>
    el("option", { value: option.code, selected: layout === option }, option.code)));
  const pitch = el("ul", { "aria-label": t("Titulaires") });
  const court = el("div", { class: "lineup-court", "data-sport": sport }, courtDrawing(sport, { turned: true }), pitch);
  const fields = el("div", { class: "lineup-starters" });
  const reserves = el("div", { class: "lineup-bench" });
  const notice = el("p", { class: "form-note", role: "status" });   // qui voit cette composition
  const warning = el("p", { class: "form-error", role: "status", hidden: "" });
  const heading = text => el(squad ? "h4" : "h3", {}, text);   // au football, « Composition » est déjà un h3
  const controls = el("fieldset", { class: "plain" },
    team.staff && formations.length > 1 ? field(t("Formation"), formation) : el("p", {}, el("strong", {}, layout.code)),
    team.staff ? notice : null, heading(t("Titulaires")), fields, warning, heading(t("Remplaçants")), reserves);
  const form = el("form", { method: "post" }, controls);
  sheet.append(el("div", { class: "lineup-layout" }, court, form));

  // ----- Le dessin des joueurs -----

  const slotId = i => "lineup-slot-" + i;
  const slotTitle = i => `${i + 1}. ${positionName(layout.slots[i].position)}`;

  // Un poste sur le terrain. Pour le staff, toucher le maillot mène à la liste de ce poste.
  function shirt({ position, side, depth }, i, name) {
    // Sur le terrain de football, le nom de famille suffit : le nom entier serait coupé. Il est dans la liste.
    const short = squad && name ? name.slice(name.indexOf(" ") + 1) : name;
    const content = [bib(position, sport), el("span", { class: "lineup-name" }, short || t("Poste libre"))];
    const player = team.staff ? el("button", {
      type: "button", onclick: () => byId(slotId(i))?.focus(),
      "aria-label": `${slotTitle(i)}, ${name || t("Poste libre")}`,
    }, ...content) : el("span", {}, ...content);
    return el("li", { class: name ? null : "empty", style: `left:${side}%;bottom:${depth}%` }, player);
  }

  // Choisir qui joue à un poste. Choisir un joueur déjà placé fait un échange (placement.js) :
  // la liste montre donc qui est titulaire et qui est remplaçant.
  function slotField(i, line, free) {
    const option = ([id, name]) => el("option", { value: id, selected: line[i] === id },
      squad?.absent.has(id) ? t("{name} (absent)", { name }) : name);
    const group = (label, players) => (players.length ? el("optgroup", { label }, ...players.map(option)) : null);
    // Au football, les remplaçants sont tous les autres convoqués. Dans les autres sports, le staff les coche.
    const isReserve = ([id]) => Boolean(squad) || bench.includes(id);
    const select = el("select", { id: slotId(i) }, el("option", { value: "" }, t("Poste libre")),
      ...free.filter(player => !isReserve(player)).map(option),
      group(t("Titulaires"), [...names].filter(([id]) => line.includes(id))),
      group(t("Remplaçants"), free.filter(isReserve)));
    select.addEventListener("change", () => {
      ({ starters, bench } = place({ starters, bench }, i, select.value));
      changed();
      drawPlayers();
    });
    return field(slotTitle(i), select);
  }

  function reserveItems(free) {
    if (squad) return free.length ? [el("p", {}, free.map(([, name]) => name).join(", "))] : [];
    if (!team.staff) return free.filter(([id]) => bench.includes(id)).map(([, name]) => el("strong", {}, name));
    return free.map(([id, name]) => {
      const input = el("input", { type: "checkbox", id: "lineup-bench-" + id, checked: bench.includes(id) });
      input.addEventListener("change", () => {
        bench = input.checked ? [...bench, id] : bench.filter(other => other !== id);
        changed();
        drawPlayers();
      });
      return el("div", { class: "check" }, el("label", {}, input, name));
    });
  }

  // Le terrain et les listes présentent toujours le même ordre de postes.
  function drawPlayers() {
    const focused = form.contains(document.activeElement) ? document.activeElement.id : null;
    const line = placed();
    const free = [...names].filter(([id]) => available(id) && !line.includes(id));
    pitch.replaceChildren(...layout.slots.map((slot, i) => shirt(slot, i, names.get(line[i]))));
    fields.replaceChildren(...layout.slots.map((slot, i) => (team.staff ? slotField(i, line, free)
      : el("p", {}, slotTitle(i), el("strong", {}, names.get(line[i]) || t("Poste libre"))))));
    const items = reserveItems(free);
    reserves.replaceChildren(...(items.length ? items : [el("p", {}, t("Aucun remplaçant."))]));
    showAbsent(line);
    if (focused) byId(focused)?.focus({ preventScroll: true });
  }

  // Le staff est prévenu quand un titulaire a répondu « Absent », mais il décide.
  function showAbsent(line) {
    const missing = team.staff && squad ? [...squad.absent].filter(id => line.includes(id)) : [];
    warning.hidden = !missing.length;
    warning.replaceChildren(...missing.map(id =>
      el("span", {}, t("{name} est titulaire et a répondu « Absent ».", { name: names.get(id) }))));
  }

  drawPlayers();
  if (!team.staff) return;

  // ----- Le staff : changer, enregistrer, partager -----

  function whoSees() {
    if (unsaved.has("composition")) return t("Modifications non enregistrées.");
    if (!names.size) return t("Aucun joueur dans cette équipe pour le moment.");
    if (squad && !squad.called.size) return t("Coche d’abord des joueurs dans la convocation.");
    if (!published) return t("Le brouillon est réservé au staff.");
    if (!squad || squad.isShown()) return t("Cette composition est visible par l’équipe.");
    return t("L’équipe verra cette version quand tu enverras la convocation.");
  }
  const showNotice = () => { notice.textContent = whoSees(); };

  async function save(publish) {
    if (squad && !squad.isSaved()) throw new Error(t("Enregistre d’abord la convocation de ce match."));
    const saved = await api("PUT", url + "/lineup", {
      revision, formation: layout.code, starters: placed(), bench, publish,
    });
    ({ revision, published } = saved.lineup);
    unsaved.delete("composition");
    showNotice();
    return publish ? [t("Composition partagée avec l’équipe."), " ", button(t("Voir le groupe"), () => open("groupe"))]
      : [t("Brouillon enregistré. Seul le staff peut le consulter.")];
  }

  const result = draftAndShare(form, controls, {
    label: squad ? t("Partager la composition") : t("Partager dans le groupe"),
    picker, reload: () => open("composition", event.id), save,
  });

  // Après chaque changement du staff.
  function changed() {
    unsaved.add("composition");
    result.hidden = true;
    showNotice();
  }

  formation.addEventListener("change", () => {
    layout = formations.find(option => option.code === formation.value);
    changed();
    drawPlayers();
  });
  showNotice();
  // Cocher ou décocher un joueur dans la convocation redessine la composition.
  if (squad) {
    squad.redraw = () => {
      result.hidden = true;
      drawPlayers();
      showNotice();
    };
  }
}
