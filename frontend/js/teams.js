// Mon espace équipe : on choisit une équipe, puis un onglet. Ce fichier dessine le cadre de la page et l'effectif.
// Les autres onglets sont dans team-invitations.js, calendar.js, lineups.js et messages.js.
import { api } from "./api.js";
import { t } from "./i18n.js";
import { keepInvitation, readInvitation, takeInvitation } from "./secret-link.js";
import { showInviting, showReceived } from "./team-invitations.js";
import { actionButton, announce, ROLES, sportName, teamForm, teamList, teamName, teamRow } from "./team-tools.js";
import { byId, disclosure, el, field, note, showFailure, TEAM_TABS } from "./ui.js";

// layout.js envoie un visiteur se connecter, et ce fichier s'arrête alors là. Le secret d'un lien d'invitation est donc
// retiré de l'adresse et mis de côté avant de charger layout.js. L'adresse de retour ne le contient jamais.
// Pour que cet ordre tienne, aucun des fichiers importés plus haut ne charge layout.js.
let link = readInvitation();
if (link) keepInvitation(link);
const { account, requireAccount, sports } = await import("./layout.js");

const space = byId("team-space");

// ----- Les onglets -----

// Le calendrier, les compositions et la discussion se chargent à l'ouverture de leur onglet.
const TABS = {
  effectif: { name: t("Effectif"), show: showRoster },
  invitations: {
    name: t("Invitations"),
    show(panel, page) {
      if (account.role === "player") showReceived(panel, page.received);
      if (page.team.staff) showInviting(panel, page);
    },
  },
  calendrier: {
    name: t("Calendrier"),
    show: async (panel, page) => (await import("./calendar.js")).renderCalendar(panel, page),
  },
  composition: {
    name: t("Compositions"),
    show: async (panel, page) => (await import("./lineups.js")).renderLineups(panel, page),
  },
  groupe: {
    name: t("Discussion de groupe"),
    show(panel, page) {
      panel.append(actionButton(t("Ouvrir la discussion de groupe"),
        async () => (await import("./messages.js")).openGroup(page), "button"));
    },
  },
};
const nameOf = (tab, team) =>
  (tab === "composition" && team.sport_code === "FOOTBALL" ? t("Convocations et compositions") : TABS[tab].name);

// L'adresse d'un onglet : « equipes.html?team=3&event=12#calendrier ».
function addressOf(teamId, tab, eventId) {
  const query = new URLSearchParams({ team: teamId });
  if (eventId) query.set("event", eventId);
  return "equipes.html?" + query + "#" + tab;
}

function navigate(teamId, tab, eventId) {
  history.pushState(null, "", addressOf(teamId, tab, eventId));
  return load({ focusTab: true });
}

// counts : ce qui attend dans chaque onglet, écrit entre parenthèses après son nom.
function tabLinks(team, selected, counts) {
  const links = TEAM_TABS.map(tab => {
    const link = el("a", { href: addressOf(team.id, tab), "aria-current": tab === selected ? "page" : null },
      nameOf(tab, team), counts[tab] ? ` (${counts[tab]})` : null);
    link.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(team.id, tab);
    });
    return link;
  });
  return el("nav", { class: "team-tabs", "aria-label": t("Mon espace équipe") }, ...links);
}

// ----- Le choix de l'équipe -----

function teamPicker(teams, team, tab) {
  const picker = el("select", { id: "team-picker" },
    ...teams.map(item => el("option", { value: item.id, selected: item.id === team.id }, teamName(item, sports))));
  picker.addEventListener("change", () => navigate(picker.value, tab));
  return el("div", { class: "team-picker" }, field(t("Équipe"), picker),
    el("span", { class: "form-note" }, ROLES[team.role]), newTeam(teams, team));
}

// « Créer une équipe », pour un club : dans les sports où il en a déjà une. null pour les autres comptes.
function newTeam(teams, team) {
  const codes = new Set(teams.filter(item => item.role === "MANAGER").map(item => item.sport_code));
  if (account.role !== "club" || !codes.size) return null;
  const sport = el("select", { id: "team-sport", name: "sport_code" },
    ...[...codes].map(code => el("option", { value: code, selected: code === team.sport_code }, sportName(code, sports))));
  const name = el("input", { id: "team-name", name: "name", maxlength: 80, required: "" });
  const form = teamForm(t("Créer l’équipe"), async data => {
    const { id } = await api("POST", "/teams", data);
    await navigate(id, "effectif");
    announce(t("Équipe créée."));
  }, field(t("Sport"), sport), field(t("Nom de l’équipe"), name));
  return disclosure(t("Créer une équipe"), form);
}

// ----- L'effectif -----

async function remove(member, team) {
  const question = member.mine ? t("Quitter l’équipe {name} ?", { name: team.name })
    : t("Retirer {name} de l’équipe ?", { name: member.name });
  if (!confirm(question)) return;
  await api("DELETE", `/teams/${team.id}/members/${member.membership_id}`);
  if (member.mine) history.replaceState(null, "", "equipes.html");
  await reload(member.mine ? t("Tu as quitté l’équipe.") : t("Membre retiré de l’équipe."));
}

function showRoster(panel, { team, members, open }) {
  // Chacun peut partir. Le club retire qui il veut, un entraîneur retire seulement un joueur.
  const canRemove = member => member.mine || team.role === "MANAGER" || (team.role === "COACH" && member.role === "PLAYER");
  const rows = members.map(member => teamRow(
    el("div", {}, el("strong", {}, member.name), el("span", {}, ROLES[member.role])),
    canRemove(member) ? actionButton(member.mine ? t("Quitter l’équipe") : t("Retirer"),
      () => remove(member, team), "link-button") : null));
  panel.append(rows.length ? teamList(rows) : note(t("Aucun joueur ni entraîneur dans cette équipe.")));
  if (team.staff) panel.append(actionButton(t("Inviter un membre"), () => open("invitations"), "button"));
}

// ----- La page -----

// Redessine la page, puis dit ce qui vient d'être fait.
async function reload(message) {
  await load();
  announce(message);
}

// La demande du joueur est partie : son lien a servi.
function requestSent() {
  link = null;
  return reload(t("Ta demande a été envoyée. Le staff doit encore l’accepter."));
}

// Dessine l'équipe et l'onglet écrits dans l'adresse. created : le lien d'invitation que le staff vient de créer.
// Chaque chargement a son propre conteneur : une réponse tardive de l'équipe d'avant n'écrase pas la nouvelle.
async function load({ created, focusTab = false } = {}) {
  const status = el("p", { role: "status" }, t("Chargement…"));
  const view = el("div", {}, status);
  space.replaceChildren(view);
  announce("");
  try {
    const { teams, invitations } = await api("GET", "/my/teams");
    if (!view.isConnected) return;
    const received = { invitations, link, sports, reload, requestSent };
    if (!teams.length) return showNoTeam(view, received);

    const query = new URLSearchParams(location.search);
    const wanted = query.get("team");
    const chosen = query.has("team") ? teams.find(item => item.id === wanted) : teams[0];
    if (!chosen) return showUnavailable(view);
    const details = await api("GET", "/teams/" + chosen.id);
    if (!view.isConnected) return;

    const { team, requests } = details;
    const hash = location.hash.slice(1);
    const tab = TEAM_TABS.includes(hash) ? hash : "effectif";
    const counts = { invitations: invitations.length + (requests?.length ?? 0), groupe: chosen.unread };
    const panel = el("div", { class: "team-panel" });
    view.replaceChildren(teamPicker(teams, team, tab), tabLinks(team, tab, counts), el("h2", {}, nameOf(tab, team)), panel);
    if (focusTab) view.querySelector(".team-tabs [aria-current]").focus({ preventScroll: true });
    await TABS[tab].show(panel, {
      ...details, received, reload,
      eventId: chosen.id === wanted ? query.get("event") : null,
      open: (name, eventId) => navigate(team.id, name, eventId),
      created: created?.teamId === team.id ? created.url : null,
      showCreated: url => load({ created: { teamId: team.id, url } }),
    });
  } catch (error) {
    view.replaceChildren(status);
    showFailure(status, error.message, () => load({ created, focusTab }));
  }
}

function showNoTeam(view, received) {
  view.replaceChildren(note(account.role === "club"
    ? t("Tes équipes apparaîtront ici après la validation de ton club pour leur sport.")
    : t("Tu n’as pas encore d’équipe. Demande une invitation à ton club.")));
  if (account.role === "player") showReceived(view, received);
}

function showUnavailable(view) {
  view.replaceChildren(el("p", { role: "alert", class: "form-error" }, t("Équipe indisponible.")),
    el("a", { href: "equipes.html" }, t("Mon espace équipe")));
}

// Au retour de la connexion, on reprend l'invitation mise de côté.
// Si le profil reste à terminer, elle attend encore : le joueur reviendra ici ensuite.
const kept = takeInvitation();
link ??= kept;
if (link && account?.incomplete) keepInvitation(link);

if (requireAccount()) {
  if (account.role === "admin") location.replace("index.html");
  else {
    // Fermer la discussion remet à jour le nombre de messages non lus.
    document.addEventListener("chatclosed", () => {
      if (location.hash === "#groupe") load();
    });
    // « Précédent », ou un autre lien d'invitation collé dans le même onglet.
    addEventListener("popstate", () => {
      link = readInvitation() ?? link;
      load();
    });
    load();
  }
}
