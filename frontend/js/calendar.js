import { api } from "./api.js";
import { t, lang } from "./i18n.js";
import { el, onSubmit, showFailure } from "./ui.js";
import { scoreDetails } from "./scores.js";

const kinds = { MATCH: t("Match"), TRAINING: t("Entraînement"), OTHER: t("Autre") };
const answers = { COMING: t("Présent"), MAYBE: t("Incertain"), NOT_COMING: t("Absent") };
const dates = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeStyle: "short" });
const when = event => dates.formatRange(new Date(event.starts_at), new Date(event.ends_at));
const note = message => el("p", { class: "form-note" }, message);
const field = (label, control) => el("div", { class: "field" }, el("label", {}, label, control));
const disclosure = (title, ...content) => el("details", {}, el("summary", {}, title), ...content);
const button = (label, onclick, style = "link-button") => el("button", { type: "button", class: style, onclick }, label);

// Une saison peut contenir des centaines de fiches. Ne créer les champs
// d'édition et les listes de membres qu'à l'ouverture du détail concerné.
function lazyDetails(title, build) {
  const details = disclosure(title);
  details.addEventListener("toggle", () => details.append(build()), { once: true });
  return details;
}

function form(label, ...fields) {
  return el("form", { method: "post" }, ...fields,
    el("p", { class: "form-error", role: "alert", hidden: true }),
    el("button", { type: "submit", class: "button" }, label));
}

// Les horaires manuels suivent le fuseau de l'appareil, y compris au changement d'heure.
function localDate(value) {
  if (!value) return "";
  const d = new Date(value);
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function editor(base, reload, event) {
  const dateField = (name, label) => field(label, el("input", {
    name, type: "datetime-local", required: true, value: localDate(event?.[name]),
  }));
  const edit = form(event ? t("Enregistrer") : t("Ajouter au calendrier"),
    event ? null : field(t("Type d’événement"), el("select", { name: "kind" },
      ...Object.entries(kinds).map(([value, name]) => el("option", { value }, name)))),
    field(t("Titre"), el("input", { name: "title", value: event?.title, required: true, maxlength: 120 })),
    note(t("Heure locale de ton appareil ({zone}).", { zone: dates.resolvedOptions().timeZone })),
    el("div", { class: "field-row" }, dateField("starts_at", t("Début")), dateField("ends_at", t("Fin"))),
    event ? note(t("Si l’horaire change, les membres devront confirmer à nouveau leur présence.")) : null,
    event?.called_up ? note(t("La convocation est déjà envoyée : renvoie-la si l’horaire change.")) : null,
    field(t("Lieu"), el("input", { name: "location", value: event?.location, maxlength: 250 })),
    field(t("Consignes"), el("textarea", { name: "notes", rows: 3, maxlength: 1500 }, event?.notes)));
  onSubmit(edit, async data => {
    for (const key of ["starts_at", "ends_at"]) {
      if (event && data[key] === localDate(event[key])) {
        data[key] = event[key];
        continue;
      }
      if (localDate(data[key]) !== data[key]) throw new Error(t("Vérifie la date, l’heure et le fuseau horaire."));
      data[key] = new Date(data[key]).toISOString();
    }
    const result = event
      ? await api("PATCH", `${base}/${event.id}`, { ...data, revision: event.revision })
      : await api("POST", base, data);
    await reload(t("Événement enregistré."), result.event.id);
  });
  return edit;
}

function importer(base, reload) {
  const example = "date;debut;fin;titre;lieu\n2027-09-11;18:00;20:00;Colmar - Mulhouse;Stade A";
  const file = el("input", { type: "file", accept: ".csv,text/csv" });
  const input = el("textarea", { name: "csv", required: true, rows: 5, placeholder: example });
  const preview = el("div", { role: "status" });
  const edit = form(t("Vérifier les matchs"),
    note(t("Jusqu’à 100 matchs par fichier CSV en UTF-8. Utilise le format AAAA-MM-JJ et les heures de Paris.")),
    el("pre", { class: "prose" }, example),
    el("a", { download: "mercasport-matchs.csv", href: "data:text/csv;charset=utf-8," + encodeURIComponent("\uFEFF" + example.replace("\n", "\r\n")) }, t("Télécharger le modèle CSV")),
    field(t("Ouvrir un fichier CSV"), file), field(t("Ou coller le tableau ici"), input), preview);
  const submit = edit.querySelector("[type=submit]");
  let checked;
  function reset() {
    checked = null;
    preview.replaceChildren();
    submit.textContent = t("Vérifier les matchs");
  }
  input.addEventListener("input", reset);
  file.addEventListener("change", async () => {
    const source = file.files[0];
    if (!source) return;
    reset();
    input.value = "";
    try {
      if (source.size > 20000) throw new Error();
      const contents = await source.text();
      if (source === file.files[0]) input.value = contents;
    } catch { preview.textContent = t("Fichier illisible ou trop volumineux. Limite de 20 ko."); }
  });
  onSubmit(edit, async ({ csv }) => {
    const confirm = checked === csv;
    let result;
    try { result = await api("POST", base + "/import", { csv, confirm }); }
    catch (error) {
      if (error.field?.startsWith("csv_")) throw new Error(t("Vérifie la ligne {n} du calendrier.", { n: error.field.slice(4) }));
      throw error;
    }
    if (confirm) return reload(t("Matchs ajoutés au calendrier : {n}.", { n: result.created }));
    if (csv !== input.value.replace(/\r\n/g, "\n")) return;
    const count = result.events.filter(item => !item.duplicate).length;
    preview.replaceChildren(el("ul", { class: "ad-list" }, ...result.events.map(item =>
      el("li", {}, el("p", { class: "prose" }, [item.title, when(item), item.location,
        item.duplicate ? t("Doublon ignoré") : ""].filter(Boolean).join(", "))))));
    if (count) {
      checked = csv;
      submit.textContent = t("Confirmer l’import ({n})", { n: count });
    } else preview.append(note(t("Tous ces matchs figurent déjà dans le calendrier.")));
  });
  return disclosure(t("Importer des matchs"), edit);
}

function linkEditor(team, url, reload) {
  const edit = form(t("Enregistrer"),
    note(t("Ce lien ouvre la page officielle de l’équipe. Les matchs ne sont pas synchronisés automatiquement.")),
    field(t("Lien FFF"), el("input", { type: "url", name: "url", value: url, placeholder: "https://www.fff.fr/", maxlength: 1024 })));
  onSubmit(edit, async data => {
    await api("PUT", `/teams/${team.id}/calendar/fff`, data);
    await reload(t("Lien FFF mis à jour."));
  });
  return disclosure(t("Gérer le lien FFF"), edit);
}

function eventRow(event, ctx, base, reload) {
  const { team, members } = ctx;
  const path = `${base}/${event.id}`;
  const details = el("div", {}, el("h3", {}, event.title),
    el("p", {}, kinds[event.kind], ", ", when(event)),
    event.cancelled_at ? el("p", { class: "status rejected" }, t("Événement annulé")) : null,
    event.location ? el("p", {}, event.location) : null,
    event.notes ? el("p", { class: "prose" }, event.notes) : null);
  const actions = el("div", { class: "admin-actions" });
  const error = el("p", { role: "alert", class: "form-error", hidden: true });
  const row = el("li", { class: "admin-item", tabindex: "-1" }, details, actions);
  function action(label, suffix, message, style = "link-button") {
    return button(label, async e => {
      const target = e.currentTarget;
      target.disabled = true;
      try {
        await api("POST", path + suffix, { revision: event.revision });
        if (suffix === "/share") ctx.open("groupe");
        else await reload(message, event.id);
      } catch (issue) { error.textContent = issue.message; error.hidden = false; }
      finally { target.disabled = false; }
    }, style);
  }
  if (!event.cancelled_at) {
    const roster = members.filter(member => member.membership_id);
    const lookup = new Map(event.attendance.map(reply => [reply.account_id, reply.status]));
    const mine = roster.find(m => m.membership_id === team.membership_id);
    // Une fois la convocation envoyée, seuls les joueurs convoqués sont attendus, et ils répondent par oui ou par non.
    const answersCall = member => event.called_up && member.role === "PLAYER";
    const expected = roster.filter(member => !answersCall(member) || event.called_up.includes(member.membership_id));
    const count = expected.filter(member => lookup.get(member.account_id) === "COMING").length;
    const status = member => expected.includes(member) ? answers[lookup.get(member.account_id)] ?? t("Sans réponse") : t("Non convoqué");
    details.append(lazyDetails(t("Présences ({n}/{total})", { n: count, total: expected.length }),
      () => el("ul", {}, ...roster.map(member => el("li", {}, t("{name} : {answer}", { name: member.name, answer: status(member) }))))));
    if (mine && !expected.includes(mine)) actions.append(el("p", {}, t("Tu n’es pas convoqué pour ce match.")));
    else if (mine && Date.parse(event.ends_at) > Date.now()) {
      const choices = Object.entries(answers).filter(([value]) => value !== "MAYBE" || !answersCall(mine));
      const select = el("select", { name: "status", required: true },
        el("option", { value: "" }, t("Choisir")),
        ...choices.map(([value, label]) => el("option", { value, selected: value === lookup.get(mine.account_id) }, label)));
      const reply = form(t("Enregistrer"), field(t("Ma présence"), select));
      onSubmit(reply, async data => {
        await api("PUT", path + "/attendance", { ...data, revision: event.revision });
        await reload(t("Réponse enregistrée."), event.id);
      });
      actions.append(reply);
    }
    if (event.kind === "MATCH") {
      actions.append(button(team.sport_code === "FOOTBALL" ? t("Convocation et composition") : t("Composition"),
        () => ctx.open("composition", event.id)));
      if (Date.parse(event.starts_at) <= Date.now()) details.append(scoreDetails(path, ctx));
    }
    if (team.staff) {
      details.append(lazyDetails(t("Modifier l’événement"), () => editor(base, reload, event)));
      actions.append(disclosure(t("Annuler l’événement"), note(t("L’annulation sera visible par toute l’équipe.")),
        action(t("Confirmer l’annulation"), "/cancel", null, "button danger")));
    }
  }
  if (team.staff) actions.append(action(t("Partager dans le groupe"), "/share"));
  actions.append(error);
  return row;
}

export async function renderCalendar(container, ctx) {
  const { team } = ctx;
  const base = `/teams/${team.id}/events`;
  const root = el("section", {}, note(t("Chargement…")));
  container.replaceChildren(root);

  async function reload(message, selected) {
    let data;
    try { data = await api("GET", base); }
    catch (error) {
      const box = el("p", { role: "alert" });
      root.replaceChildren(box);
      showFailure(box, error.message, () => reload(message, selected));
      return;
    }
    if (root.parentNode !== container) return;
    const { events, fff_url } = data;
    const links = el("div", { class: "actions" });
    if (events.length) links.append(el("a", { class: "button quiet", href: base + ".ics", download: "mercasport.ics" }, t("Exporter l’agenda (.ics)")));
    if (fff_url) links.append(el("a", { href: fff_url, target: "_blank", rel: "noopener noreferrer" }, t("Voir la page FFF")));
    const tools = el("div", {});
    if (team.staff) {
      tools.append(disclosure(t("Créer un événement"), editor(base, reload)), importer(base, reload));
      if (team.sport_code === "FOOTBALL") tools.append(linkEditor(team, fff_url, reload));
    }
    root.replaceChildren(links, tools);
    const upcoming = el("ul", { class: "ad-list" });
    const past = el("ul", { class: "ad-list" });
    let focus;
    const now = Date.now();
    for (const event of events) {
      const row = eventRow(event, ctx, base, reload);
      if (event.id === String(selected)) focus = row;
      if (Date.parse(event.ends_at) >= now) upcoming.append(row);
      else past.prepend(row);
    }
    root.append(el("h3", { class: "form-title" }, t("À venir")), upcoming);
    if (!upcoming.childElementCount) root.append(note(t("Aucun événement à venir.")));
    if (past.childElementCount) {
      const archive = disclosure(t("Événements passés"), past);
      if (focus && past.contains(focus)) archive.open = true;
      root.append(archive);
    }
    const status = el("p", { role: "status", class: "form-success" }, message);
    if (message) (focus?.firstElementChild || tools).prepend(status);
    if (selected && !focus) tools.append(note(t("Événement introuvable.")));
    if (focus) { focus.focus({ preventScroll: true }); focus.scrollIntoView({ block: "nearest" }); }
  }
  await reload(null, ctx.eventId);
}
