// L'onglet « Calendrier » de l'espace équipe : les matchs, les entraînements, et qui sera là.
// Le score d'un match est dans scores.js ; sa convocation et sa composition sont dans lineups.js.
import { api } from "./api.js";
import { locale, t } from "./i18n.js";
import { scoreDetails } from "./scores.js";
import { hasStarted, isOver, sectionTitle } from "./team-tools.js";
import { button, disclosure, el, errorLine, field, note, onSubmit, say, showFailure } from "./ui.js";

const KINDS = { MATCH: t("Match"), TRAINING: t("Entraînement"), OTHER: t("Autre") };
const ANSWERS = { COMING: t("Présent"), MAYBE: t("Incertain"), NOT_COMING: t("Absent") };
const dates = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
const when = event => dates.formatRange(new Date(event.starts_at), new Date(event.ends_at));

// Un formulaire du calendrier : les champs, l'erreur, puis le bouton.
const form = (submitText, ...fields) => el("form", { method: "post" }, ...fields, errorLine(),
  el("button", { type: "submit", class: "button" }, submitText));

// Une saison peut contenir des centaines de fiches : ce qui est à déplier n'est fabriqué qu'à l'ouverture.
function lazyDetails(title, build) {
  const details = disclosure(title);
  details.addEventListener("toggle", () => details.append(build()), { once: true });
  return details;
}

// Toutes les fonctions de ce fichier reçoivent « page » : l'équipe et ses membres (team, members), open() pour changer
// d'onglet, base pour l'adresse du calendrier sur le serveur, et reload(message, numéro) pour le redemander.

// ----- Créer ou modifier un événement -----

// La date du serveur, telle qu'un champ « datetime-local » l'attend : à l'heure de l'appareil, été comme hiver.
function localDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

// L'inverse : la date du champ, pour le serveur. previous : celle d'avant, gardée telle quelle si on n'y a pas touché.
function serverDate(text, previous) {
  if (previous && text === localDate(previous)) return previous;
  // Une heure qui n'existe pas (la nuit du passage à l'heure d'été) ne se relit pas comme on l'a écrite.
  if (localDate(text) !== text) throw new Error(t("Vérifie la date, l’heure et le fuseau horaire."));
  return new Date(text).toISOString();
}

// event : l'événement à modifier. Sans lui, le formulaire en crée un.
function eventForm({ base, reload }, event) {
  const dateField = (name, label) => field(label,
    el("input", { name, type: "datetime-local", required: "", value: localDate(event?.[name]) }));
  const kinds = Object.entries(KINDS).map(([value, name]) => el("option", { value }, name));
  const edit = form(event ? t("Enregistrer") : t("Ajouter au calendrier"),
    event ? null : field(t("Type d’événement"), el("select", { name: "kind" }, ...kinds)),
    field(t("Titre"), el("input", { name: "title", value: event?.title, required: "", maxlength: 120 })),
    note(t("Heure locale de ton appareil ({zone}).", { zone: dates.resolvedOptions().timeZone })),
    el("div", { class: "field-row" }, dateField("starts_at", t("Début")), dateField("ends_at", t("Fin"))),
    event ? note(t("Si l’horaire change, les membres devront confirmer à nouveau leur présence.")) : null,
    event?.called_up ? note(t("La convocation est déjà envoyée : renvoie-la si l’horaire change.")) : null,
    field(t("Lieu"), el("input", { name: "location", value: event?.location, maxlength: 250 })),
    field(t("Consignes"), el("textarea", { name: "notes", rows: 3, maxlength: 1500 }, event?.notes)));
  onSubmit(edit, async data => {
    for (const name of ["starts_at", "ends_at"]) data[name] = serverDate(data[name], event?.[name]);
    const saved = event
      ? await api("PATCH", `${base}/${event.id}`, { ...data, revision: event.revision })
      : await api("POST", base, data);
    await reload(t("Événement enregistré."), saved.event.id);
  });
  return edit;
}

// ----- Importer des matchs -----
// En deux temps : le serveur relit le tableau et montre ce qu'il a compris, puis le staff confirme.

const EXAMPLE = "date;debut;fin;titre;lieu\n2027-09-11;18:00;20:00;Colmar - Mulhouse;Stade A";
// Le modèle à télécharger. \uFEFF et \r\n : sans eux, Excel abîme les accents et les lignes.
const TEMPLATE = "data:text/csv;charset=utf-8," + encodeURIComponent("\uFEFF" + EXAMPLE.replace("\n", "\r\n"));

async function sendTable(base, csv, confirm) {
  try {
    return await api("POST", base + "/import", { csv, confirm });
  } catch (error) {
    if (!error.field?.startsWith("csv_")) throw error; // « csv_3 » : le serveur n'a pas compris la ligne 3
    throw new Error(t("Vérifie la ligne {n} du calendrier.", { n: error.field.slice(4) }));
  }
}

const importedMatch = item => el("li", {}, el("p", { class: "prose" },
  [item.title, when(item), item.location, item.duplicate && t("Doublon ignoré")].filter(Boolean).join(", ")));

function importTool({ base, reload }) {
  const file = el("input", { type: "file", accept: ".csv,text/csv" });
  const table = el("textarea", { name: "csv", required: "", rows: 5, placeholder: EXAMPLE });
  const preview = el("div", { role: "status" });
  const edit = form(t("Vérifier les matchs"),
    note(t("Jusqu’à 100 matchs par fichier CSV en UTF-8. Utilise le format AAAA-MM-JJ et les heures de Paris.")),
    el("pre", { class: "prose" }, EXAMPLE),
    el("a", { download: "mercasport-matchs.csv", href: TEMPLATE }, t("Télécharger le modèle CSV")),
    field(t("Ouvrir un fichier CSV"), file), field(t("Ou coller le tableau ici"), table), preview);
  const submit = edit.querySelector("[type=submit]");

  let checked;                                         // le tableau que le serveur a relu : c'est lui qu'on confirme
  function reset() {
    checked = null;
    preview.replaceChildren();
    submit.textContent = t("Vérifier les matchs");
  }
  table.addEventListener("input", reset);
  file.addEventListener("change", async () => {
    const source = file.files[0];
    if (!source) return;
    reset();
    table.value = "";
    try {
      if (source.size > 20000) throw new Error();
      const text = await source.text();
      if (source === file.files[0]) table.value = text;   // sinon, un autre fichier a été choisi entre-temps
    } catch {
      preview.textContent = t("Fichier illisible ou trop volumineux. Limite de 20 ko.");
    }
  });

  onSubmit(edit, async ({ csv }) => {
    const confirm = checked === csv;
    const result = await sendTable(base, csv, confirm);
    if (confirm) return reload(t("Matchs ajoutés au calendrier : {n}.", { n: result.created }));
    if (csv !== table.value.replace(/\r\n/g, "\n")) return;   // le tableau a changé pendant la vérification
    preview.replaceChildren(el("ul", { class: "ad-list" }, ...result.events.map(importedMatch)));
    const count = result.events.filter(item => !item.duplicate).length;
    if (count) {
      checked = csv;
      submit.textContent = t("Confirmer l’import ({n})", { n: count });
    } else preview.append(note(t("Tous ces matchs figurent déjà dans le calendrier.")));
  });
  return disclosure(t("Importer des matchs"), edit);
}

// ----- La page de l'équipe sur le site de la fédération -----

function fffTool({ team, reload }, url) {
  const edit = form(t("Enregistrer"),
    note(t("Ce lien ouvre la page officielle de l’équipe. Les matchs ne sont pas synchronisés automatiquement.")),
    field(t("Lien FFF"),
      el("input", { type: "url", name: "url", value: url, placeholder: "https://www.fff.fr/", maxlength: 1024 })));
  onSubmit(edit, async data => {
    await api("PUT", `/teams/${team.id}/calendar/fff`, data);
    await reload(t("Lien FFF mis à jour."));
  });
  return disclosure(t("Gérer le lien FFF"), edit);
}

// ----- Les présences -----

// Qui est attendu, et ce que chacun a répondu.
function attendance(event, { members }) {
  const roster = members.filter(member => member.membership_id);
  const replies = new Map(event.attendance.map(reply => [reply.account_id, reply.status]));
  // Une fois la convocation envoyée, seuls les joueurs convoqués sont attendus, et ils répondent par oui ou par non.
  const answersCall = member => event.called_up && member.role === "PLAYER";
  const isExpected = member => !answersCall(member) || event.called_up.includes(member.membership_id);
  return { roster, answersCall, isExpected, replyOf: member => replies.get(member.account_id) };
}

function attendanceList({ roster, isExpected, replyOf }) {
  const expected = roster.filter(isExpected);
  const coming = expected.filter(member => replyOf(member) === "COMING");
  const answer = member => (isExpected(member) ? ANSWERS[replyOf(member)] ?? t("Sans réponse") : t("Non convoqué"));
  const line = member => el("li", {}, t("{name} : {answer}", { name: member.name, answer: answer(member) }));
  return lazyDetails(t("Présences ({n}/{total})", { n: coming.length, total: expected.length }),
    () => el("ul", {}, ...roster.map(line)));
}

// « Ma présence ». null si on n'est pas dans l'équipe, ou si l'événement est fini.
function myAttendance(event, { base, team, reload }, { roster, answersCall, isExpected, replyOf }) {
  const mine = roster.find(member => member.membership_id === team.membership_id);
  if (!mine) return null;
  if (!isExpected(mine)) return el("p", {}, t("Tu n’es pas convoqué pour ce match."));
  if (isOver(event)) return null;
  const choices = Object.entries(ANSWERS).filter(([value]) => value !== "MAYBE" || !answersCall(mine));
  const select = el("select", { name: "status", required: "" },
    el("option", { value: "" }, t("Choisir")),
    ...choices.map(([value, label]) => el("option", { value, selected: value === replyOf(mine) }, label)));
  const reply = form(t("Enregistrer"), field(t("Ma présence"), select));
  onSubmit(reply, async data => {
    await api("PUT", `${base}/${event.id}/attendance`, { ...data, revision: event.revision });
    await reload(t("Réponse enregistrée."), event.id);
  });
  return reply;
}

// ----- Un événement -----

function eventItem(event, page) {
  const { base, team, open, reload } = page;
  const path = `${base}/${event.id}`;
  const error = errorLine();
  // done : la suite, une fois que le serveur a répondu.
  const action = (text, suffix, done, style) => button(text, async ({ currentTarget: pressed }) => {
    pressed.disabled = true;
    try {
      await api("POST", path + suffix, { revision: event.revision });
      await done();
    } catch (problem) {
      say(error, problem.message);
    } finally {
      pressed.disabled = false;
    }
  }, style);

  const details = el("div", {}, el("h3", {}, event.title),
    el("p", {}, KINDS[event.kind], ", ", when(event)),
    event.cancelled_at ? el("p", { class: "status rejected" }, t("Événement annulé")) : null,
    event.location ? el("p", {}, event.location) : null,
    event.notes ? el("p", { class: "prose" }, event.notes) : null);
  const actions = el("div", { class: "admin-actions" });

  if (!event.cancelled_at) {
    const presence = attendance(event, page);
    const mine = myAttendance(event, page, presence);
    details.append(attendanceList(presence));
    if (mine) actions.append(mine);
    if (event.kind === "MATCH") {
      actions.append(button(team.sport_code === "FOOTBALL" ? t("Convocation et composition") : t("Composition"),
        () => open("composition", event.id)));
      if (hasStarted(event)) details.append(scoreDetails(path, page));
    }
    if (team.staff) {
      details.append(lazyDetails(t("Modifier l’événement"), () => eventForm(page, event)));
      actions.append(disclosure(t("Annuler l’événement"), note(t("L’annulation sera visible par toute l’équipe.")),
        action(t("Confirmer l’annulation"), "/cancel", () => reload(null, event.id), "button danger")));
    }
  }
  if (team.staff) actions.append(action(t("Partager dans le groupe"), "/share", () => open("groupe")));
  actions.append(error);
  return el("li", { class: "admin-item", tabindex: "-1" }, details, actions);
}

// ----- La liste -----

// Au-dessus de la liste : exporter le calendrier, et pour le staff, l'écrire.
function links({ base }, events, url) {
  return el("div", { class: "actions" },
    events.length ? el("a", { class: "button quiet", href: base + ".ics", download: "mercasport.ics" },
      t("Exporter l’agenda (.ics)")) : null,
    url ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, t("Voir la page FFF")) : null);
}

function staffTools(page, url) {
  if (!page.team.staff) return el("div", {});
  return el("div", {}, disclosure(t("Créer un événement"), eventForm(page)), importTool(page),
    page.team.sport_code === "FOOTBALL" ? fffTool(page, url) : null);
}

// message : ce qui vient d'être fait. selected : le numéro de l'événement à montrer.
function draw(root, { events, fff_url: url }, page, message, selected) {
  const rows = new Map(events.map(event => [event, eventItem(event, page)]));
  const list = some => el("ul", { class: "ad-list" }, ...some.map(event => rows.get(event)));
  const upcoming = events.filter(event => !isOver(event));
  const past = events.filter(isOver).reverse();       // le plus récent d'abord
  const chosen = events.find(event => event.id === String(selected));
  const row = rows.get(chosen);

  const tools = staffTools(page, url);
  root.replaceChildren(links(page, events, url), tools, sectionTitle(t("À venir")), list(upcoming));
  if (!upcoming.length) root.append(note(t("Aucun événement à venir.")));
  if (past.length) {
    const archive = disclosure(t("Événements passés"), list(past));
    archive.open = past.includes(chosen);
    root.append(archive);
  }

  if (message) (row?.firstElementChild ?? tools).prepend(el("p", { role: "status", class: "form-success" }, message));
  if (selected && !row) tools.append(note(t("Événement introuvable.")));
  if (row) {
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  }
}

export async function renderCalendar(container, { team, members, open, eventId }) {
  const base = `/teams/${team.id}/events`;
  const root = el("section", {}, note(t("Chargement…")));
  container.replaceChildren(root);

  async function reload(message, selected) {
    let calendar;
    try {
      calendar = await api("GET", base);
    } catch (error) {
      const box = el("p", { role: "alert" });
      root.replaceChildren(box);
      return showFailure(box, error.message, () => reload(message, selected));
    }
    if (root.parentNode !== container) return;         // on a changé d'onglet pendant la demande
    draw(root, calendar, { team, members, open, base, reload }, message, selected);
  }
  await reload(null, eventId);
}
