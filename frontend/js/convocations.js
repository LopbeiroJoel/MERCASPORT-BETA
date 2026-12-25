// La convocation d'un match de football, au-dessus de la composition (lineups.js).
// Le staff coche les joueurs, donne le rendez-vous, puis envoie. Chaque joueur convoqué répond « Présent » ou « Absent ».
import { api } from "./api.js";
import { sports } from "./layout.js";
import { lang, t } from "./i18n.js";
import { el, plural } from "./ui.js";
import { showSending } from "./motion.js";

const locale = lang === "en" ? "en-GB" : "fr-FR";
const hour = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
const dayAndHour = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
const ANSWERS = {
  COMING: { text: t("Présent"), style: "status accepted" },
  NOT_COMING: { text: t("Absent"), style: "status rejected" },
  MAYBE: { text: t("Incertain") },
};

export const button = (text, onclick) => el("button", { type: "button", class: "link-button", onclick }, text);
export const field = (label, control) => el("div", { class: "field" }, el("label", { for: control.id }, label), control);
const note = (...content) => el("p", { class: "form-note" }, ...content);

// La fin d'un formulaire du staff : garder un brouillon, ou montrer à l'équipe (label : le texte de ce bouton).
// save(visible) enregistre, puis renvoie ce qu'on affiche. Si un collègue a enregistré entre-temps (409), on propose de recharger.
export function draftAndShare(form, controls, { label, picker, reload, save }) {
  const draft = el("button", { type: "submit", class: "button quiet" }, t("Enregistrer le brouillon"));
  const share = el("button", { type: "submit", class: "button" }, label);
  const actions = el("div", { class: "actions" }, draft, share);
  const result = el("p", { role: "status", hidden: true });
  controls.append(actions, result);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (controls.disabled) return;
    const pressed = event.submitter ?? draft;
    const finish = showSending(pressed);
    controls.disabled = picker.disabled = true;
    result.hidden = true;
    actions.after(result);
    for (const name of ["aria-invalid", "aria-describedby"]) form.querySelector(`[${name}]`)?.removeAttribute(name);
    let wrong;
    try {
      result.replaceChildren(...await save(pressed === share));
      result.className = "form-success";
    } catch (error) {
      result.replaceChildren(error.message);
      result.className = "form-error";
      if (error.status === 409) result.append(" ", button(t("Recharger ce match"), reload));
      wrong = error.field && form.elements[error.field];
      if (wrong) {                                     // le message va sous les champs : la liste des joueurs est longue
        result.id = wrong.id + "-error";
        wrong.setAttribute("aria-invalid", "true");
        wrong.setAttribute("aria-describedby", result.id);
        wrong.closest(".field-row").after(result);
      }
    } finally {
      await finish();
      controls.disabled = picker.disabled = false;
      result.hidden = false;
      // Un formulaire désactivé perd le clavier : on le rend au champ à corriger, sinon au bouton utilisé.
      if (wrong || document.activeElement === document.body) (wrong || pressed).focus();
    }
  });
  return result;
}

// Dessine la convocation, puis renvoie la liste des convoqués, dont la composition se sert :
// called : les joueurs cochés à l'écran. absent : ceux qui ont répondu « Absent ». redraw : fourni par la composition.
// saved : la dernière liste enregistrée. sent : l'équipe a reçu la dernière version. isShown : l'équipe a cette liste-là.
export function drawConvocation(sheet, ctx, match) {
  const { event, convocation, lineup } = match;
  const { members, team } = ctx;
  const replies = new Map(event.attendance.map(reply => [reply.account_id, reply.status]));
  // Une composition d'avant les convocations : ses joueurs sont déjà cochés, et l'équipe la voit telle quelle.
  const old = convocation ? [] : [...lineup?.starters ?? [], ...lineup?.bench ?? []].filter(Boolean);
  const called = new Set(convocation?.players ?? old);
  const list = (players = called) => [...players].sort().join();
  const squad = {
    called,
    absent: new Set(members.filter(member => replies.get(member.account_id) === "NOT_COMING").map(member => member.membership_id)),
    saved: convocation ? list() : null,
    sent: Boolean(convocation?.sent),
    isSaved: () => squad.saved === list(),
    isShown: () => list(event.called_up ?? old) === list(),
    keep(sent) { Object.assign(squad, { saved: list(), sent }); },
    redraw() {},
  };
  if (team.staff) sheet.append(...clubForm(ctx, match, squad, replies));
  else if (convocation) sheet.append(playerView(ctx, match, replies));
  else sheet.append(el("p", {}, t("La convocation de ce match n’a pas encore été envoyée.")));
  return squad;
}

// ----- L'écran du club -----
function clubForm({ members, open }, { event, url, convocation, picker, unsaved }, squad, replies) {
  const { called } = squad;
  const positions = sports.find(sport => sport.code === "football")?.positions ?? [];
  const rank = player => positions.findIndex(item => item.code === player.position) + 1 || positions.length + 1;
  const players = members.filter(member => member.role === "PLAYER").sort((a, b) => rank(a) - rank(b));   // du gardien au buteur
  let revision = convocation?.revision ?? 0;

  const time = el("input", {
    id: "convocation-time", name: "meets_at", type: "time",
    value: convocation?.meets_at && new Date(convocation.meets_at).toTimeString().slice(0, 5),
  });
  const place = el("input", { id: "convocation-place", name: "place", maxlength: 250, value: convocation?.place });
  const message = el("textarea", { id: "convocation-message", name: "message", rows: 1, maxlength: 500 }, convocation?.message);
  // On demande seulement l'heure : le rendez-vous est le même jour que le match.
  function meetsAt() {
    if (!time.value) return null;
    const date = new Date(event.starts_at);
    date.setHours(...time.value.split(":"), 0, 0);
    return date.toISOString();
  }

  // Toute la ligne coche la case.
  function row(player) {
    const id = player.membership_id;
    const reply = ANSWERS[replies.get(player.account_id)];
    const box = el("input", { type: "checkbox", checked: called.has(id) });
    const answer = el("span", { class: reply?.style });
    const show = () => { answer.textContent = reply?.text ?? (box.checked ? t("Sans réponse") : t("Non convoqué")); };
    box.addEventListener("input", () => {
      if (box.checked) called.add(id);
      else called.delete(id);
      show();
      squad.redraw();
    });
    show();
    return el("li", {}, el("label", {}, box, el("strong", {}, player.name), el("span", {}, positions[rank(player) - 1]?.label), answer));
  }

  const total = el("strong", { role: "status" });
  const warning = el("p", { class: "form-error", hidden: !convocation?.outdated },
    t("L’horaire du match a changé depuis cette convocation. Vérifie le rendez-vous, puis envoie-la."));
  const notice = el("p", { class: "form-note", role: "status" });
  const hint = note();
  const controls = el("fieldset", { class: "plain" }, warning, notice,
    el("div", { class: "field-row wide convocation-fields" },
      field(t("Heure de rendez-vous"), time), field(t("Lieu de rendez-vous"), place), field(t("Message (facultatif)"), message)),
    el("ul", { class: "convocation-list", "aria-label": t("Joueurs") }, ...players.map(row)), hint);
  const form = el("form", { method: "post", novalidate: true }, controls);

  function show() {
    total.textContent = plural(called.size, "convoqué");
    if (unsaved.has("convocation")) notice.textContent = t("Modifications non enregistrées.");
    else if (squad.sent) notice.textContent = t("L’équipe voit cette convocation.");
    else if (event.called_up) notice.textContent = t("Le brouillon est réservé au staff. L’équipe voit encore la dernière convocation envoyée.");
    else notice.textContent = t("L’équipe ne voit rien avant l’envoi.");
    if (Date.parse(event.starts_at) <= Date.now()) hint.textContent = t("Le match a commencé : aucun e-mail ne partira.");
    else if (event.called_up) hint.textContent = t("Si le rendez-vous ou le message change, tous les convoqués reçoivent un nouvel e-mail. Si tu ajoutes un joueur, lui seul est prévenu.");
    else hint.textContent = t("Chaque joueur convoqué reçoit un e-mail, sauf s’il a coupé ses alertes.");
  }

  const result = draftAndShare(form, controls, {
    label: t("Envoyer la convocation"), picker, reload: () => open("composition", event.id),
    async save(send) {
      const data = await api("PUT", url + "/convocation", {
        revision, send, players: [...called], meets_at: meetsAt(), place: place.value, message: message.value,
      });
      revision = data.convocation.revision;
      unsaved.delete("convocation");
      squad.keep(send);
      if (send) {
        event.called_up = data.convocation.players;
        warning.hidden = true;
      }
      show();
      squad.redraw();
      if (!send) return [t("Brouillon enregistré. Seul le staff peut le consulter.")];
      const names = data.to_warn.map(id => players.find(player => player.membership_id === id)?.name).filter(Boolean);
      return [
        data.sent_to ? t("Convocation envoyée à {players}.", { players: plural(data.sent_to, "joueur") })
          : t("L’équipe voit la nouvelle convocation. Aucun e-mail n’est parti."),
        names.length ? " " + t("À prévenir toi-même, le site ne l’a pas fait : {names}.", { names: names.join(", ") }) : "",
      ];
    },
  });
  form.addEventListener("input", () => {
    unsaved.add("convocation");
    result.hidden = true;
    show();
  });
  show();
  return [el("div", { class: "section-head convocation-head" }, el("h3", { class: "form-title" }, t("Convocation")), total), form];
}

// ----- L'écran du joueur -----
function playerView({ team, members }, { event, convocation }, replies) {
  const mine = members.find(member => member.mine);
  const squad = members.filter(member => convocation.players.includes(member.membership_id));
  const list = [
    el("h4", {}, squad.length > 1 ? t("Les {n} convoqués", { n: squad.length }) : plural(squad.length, "convoqué")),
    el("p", {}, squad.map(member => member.name).join(", ")),
  ];
  if (!squad.includes(mine)) {
    return el("section", { class: "convocation" }, el("h3", { class: "form-title" }, t("Tu n’es pas convoqué pour ce match")), ...list);
  }
  const facts = {
    [t("Rendez-vous")]: convocation.outdated ? t("À confirmer par le club, car l’horaire du match a changé") : hour.format(new Date(convocation.meets_at)),
    [t("Lieu de rendez-vous")]: convocation.place,
    [t("Début du match")]: dayAndHour.format(new Date(event.starts_at)),
    [t("Lieu du match")]: event.location,
    [t("Message")]: convocation.message,
  };
  return el("section", { class: "convocation" },
    el("h3", { class: "form-title" }, t("Tu es convoqué")),
    el("p", {}, el("strong", {}, event.title)),
    el("dl", { class: "facts" }, ...Object.entries(facts).filter(([, value]) => value)
      .flatMap(([name, value]) => [el("dt", {}, name), el("dd", {}, el("span", {}, value))])),
    Date.parse(event.ends_at) > Date.now() ? answer(team, event, replies.get(mine.account_id)) : null,
    ...list);
}

// « Tu seras là ? » : la même réponse que dans le calendrier, mais par oui ou par non.
function answer(team, event, current) {
  const status = el("p", { class: "form-note", role: "status" });
  const buttons = ["COMING", "NOT_COMING"].map(value =>
    el("button", { type: "button", class: "button quiet", value, onclick: () => choose(value) }, ANSWERS[value].text));
  let busy = false;
  function show(value) {
    for (const item of buttons) item.setAttribute("aria-pressed", item.value === value);
    status.className = "form-note";
    status.textContent = buttons.some(item => item.value === value)
      ? t("Réponse envoyée au club : {answer}.", { answer: ANSWERS[value].text.toLowerCase() }) : t("Le club attend ta réponse.");
  }
  async function choose(value) {
    if (busy) return;
    busy = true;
    try {
      await api("PUT", `/teams/${team.id}/events/${event.id}/attendance`, { status: value, revision: event.revision });
      show(value);
    } catch (error) {
      status.className = "form-error";
      status.textContent = error.message;
    } finally {
      busy = false;
    }
  }
  show(current);
  return el("div", {}, el("h4", { id: "convocation-question" }, t("Tu seras là ?")),
    el("div", { class: "convocation-answer", role: "group", "aria-labelledby": "convocation-question" }, ...buttons), status);
}
