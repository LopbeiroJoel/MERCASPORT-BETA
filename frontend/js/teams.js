import { api } from "./api.js";
import { el, onSubmit, showFailure } from "./ui.js";
import { lang, t } from "./i18n.js";

// Le secret n'entre jamais dans le chemin de retour, dans les paramètres ou dans une requête GET.
function readInvitation() {
  if (!location.hash.startsWith("#rejoindre=")) return null;
  const token = location.hash.slice("#rejoindre=".length);
  history.replaceState(null, "", location.pathname + location.search + "#invitations");
  return /^[a-f0-9]{64}$/.test(token) ? token : "";
}

let invitation = readInvitation();
// layout.js ferme la page à un visiteur et l'envoie se connecter : ce fichier s'arrête alors là.
// L'invitation est donc gardée dans l'onglet avant de le charger, 15 minutes au plus. L'adresse de retour ne contient jamais le secret.
const pendingKey = "invitation-equipe";
function keepInvitation(token) {
  try { sessionStorage.setItem(pendingKey, JSON.stringify({ token, until: Date.now() + 15 * 60 * 1000 })); }
  catch { /* stockage bloqué : il faudra rouvrir le lien après la connexion */ }
}
if (invitation) keepInvitation(invitation);
const { account, requireAccount, sports } = await import("./layout.js");
const space = document.getElementById("team-space");
const feedback = document.getElementById("team-feedback");
const tabs = {
  effectif: t("Effectif"), invitations: t("Invitations"), calendrier: t("Calendrier"),
  composition: t("Compositions"), groupe: t("Discussion de groupe"),
};
const tabName = (tab, team) => tab === "composition" && team.sport_code === "FOOTBALL" ? t("Convocations et compositions") : tabs[tab];
const roles = { MANAGER: t("Responsable du club"), COACH: t("Entraîneur"), PLAYER: t("Joueur") };
const date = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" });
const sportName = code => sports.find(sport => sport.code === code.toLowerCase())?.label || code;
const teamName = team => [team.club_name, team.name, sportName(team.sport_code)].join(" / ");
const expiry = item => t("Expire le {date}", { date: date.format(new Date(item.expires_at)) });
const field = (label, input) => el("div", { class: "field" }, el("label", { for: input.id }, label), input);
const heading = text => el("h3", { class: "form-title" }, text);
const row = (...content) => el("li", { class: "team-row" }, ...content);
const note = text => el("p", { class: "form-note" }, text);

function announce(message, error = false) {
  feedback.textContent = message;
  feedback.className = error ? "form-error" : "form-success";
  feedback.hidden = !message;
  if (message) feedback.scrollIntoView({ block: "nearest" });
}

function button(label, run, style = "button quiet") {
  const control = el("button", { type: "button", class: style }, label);
  control.addEventListener("click", async () => {
    control.disabled = true;
    try {
      await run();
    } catch (error) {
      announce(error.message, true);
    } finally {
      control.disabled = false;
    }
  });
  return control;
}

function form(label, submit, ...fields) {
  const element = el("form", { method: "post", class: "team-form", novalidate: true },
    el("p", { class: "form-error", role: "alert", hidden: true }),
    ...fields, el("button", { type: "submit", class: "button" }, label));
  onSubmit(element, submit);
  return element;
}

function address(teamId, tab, eventId) {
  const query = new URLSearchParams({ team: teamId });
  if (eventId) query.set("event", eventId);
  return "equipes.html?" + query + "#" + tab;
}

function navigate(teamId, tab, eventId) {
  history.pushState(null, "", address(teamId, tab, eventId));
  return load({ focusTab: true });
}

function teamPicker(teams, team, tab) {
  const picker = el("select", { id: "team-picker" },
    ...teams.map(item => el("option", { value: item.id, selected: item.id === team.id }, teamName(item))));
  picker.addEventListener("change", () => navigate(picker.value, tab));
  const top = el("div", { class: "team-picker" }, field(t("Équipe"), picker),
    el("span", { class: "form-note" }, roles[team.role]));
  const managedSports = [...new Set(teams.filter(item => item.role === "MANAGER").map(item => item.sport_code))];
  if (account.role === "club" && managedSports.length) {
    const sport = el("select", { id: "team-sport", name: "sport_code" },
      ...managedSports.map(code => el("option", { value: code, selected: code === team.sport_code }, sportName(code))));
    const create = form(t("Créer l’équipe"), async data => {
      const { id } = await api("POST", "/teams", data);
      await navigate(id, "effectif");
      announce(t("Équipe créée."));
    }, field(t("Sport"), sport),
    field(t("Nom de l’équipe"), el("input", { id: "team-name", name: "name", maxlength: 80, required: true })));
    top.append(el("details", {}, el("summary", {}, t("Créer une équipe")), create));
  }
  return top;
}

function roster(container, { team, members, open }) {
  const list = el("ul", { class: "team-list" });
  for (const member of members) {
    const item = row(el("div", {}, el("strong", {}, member.name), el("span", {}, roles[member.role])));
    if (member.mine || team.role === "MANAGER" || (team.role === "COACH" && member.role === "PLAYER")) {
      item.append(button(member.mine ? t("Quitter l’équipe") : t("Retirer"), async () => {
        const question = member.mine ? t("Quitter l’équipe {name} ?", { name: team.name })
          : t("Retirer {name} de l’équipe ?", { name: member.name });
        if (!confirm(question)) return;
        await api("DELETE", `/teams/${team.id}/members/${member.membership_id}`);
        if (member.mine) history.replaceState(null, "", "equipes.html");
        await load();
        announce(member.mine ? t("Tu as quitté l’équipe.") : t("Membre retiré de l’équipe."));
      }, "link-button"));
    }
    list.append(item);
  }
  container.append(members.length ? list : note(t("Aucun joueur ni entraîneur dans cette équipe.")));
  if (team.staff) container.append(button(t("Inviter un membre"), () => open("invitations"), "button"));
}

function responseButtons(path) {
  const actions = el("div", { class: "actions" });
  const answer = async decision => {
    for (const control of actions.children) control.disabled = true;
    try {
      await api("POST", path, { decision });
      await load();
      announce(t("Réponse enregistrée."));
    } finally {
      for (const control of actions.children) control.disabled = false;
    }
  };
  actions.append(
    button(t("Accepter"), () => answer("ACCEPT"), "button"),
    button(t("Refuser"), () => answer("DECLINE")));
  return actions;
}

function received(container, invitations) {
  if (invitation !== null) {
    if (!invitation) container.append(el("p", { class: "form-error" }, t("Invitation indisponible.")));
    else {
      const box = el("div", { role: "status" }, t("Chargement…"));
      container.append(box);
      const token = invitation;
      api("POST", "/team-invitations/preview", { token }).then(team => {
        box.replaceChildren(heading(teamName(team)),
          note(t("Envoie ta demande pour rejoindre l’équipe. Le staff devra l’accepter.")),
          button(t("Envoyer ma demande"), async () => {
            await api("POST", "/team-requests", { token });
            invitation = null;
            await load();
            announce(t("Ta demande a été envoyée. Le staff doit encore l’accepter."));
          }, "button"));
      }).catch(error => { box.textContent = error.message; });
    }
  }
  if (!invitations.length) {
    if (invitation === null) container.append(note(t("Aucune invitation en attente. Si tu as reçu un lien, ouvre-le de nouveau.")));
    return;
  }
  container.append(heading(t("Invitations reçues")), el("ul", { class: "team-list" },
    ...invitations.map(item => row(el("div", {},
      el("strong", {}, teamName(item)),
      el("span", {}, t("Invitation de {name}", { name: item.issuer }), " / ", roles[item.role]),
      el("span", {}, expiry(item))),
    responseButtons(`/team-invitations/${item.id}/answer`)))));
}

function directInvite(team) {
  const address = el("input", { type: "email", id: "invite-email", name: "email", maxlength: 254, required: true, autocomplete: "off" });
  const role = el("select", { name: "role", id: "invite-role" },
    el("option", { value: "PLAYER" }, roles.PLAYER), el("option", { value: "COACH" }, roles.COACH));
  const result = el("p", { class: "form-success", role: "status", hidden: true });
  const invite = form(t("Inviter"), async data => {
    result.hidden = true;
    await api("POST", `/teams/${team.id}/invitations`, { role: "PLAYER", ...data });
    invite.reset();
    result.textContent = t("Si ce compte peut rejoindre l’équipe, l’invitation apparaîtra dans MercaSport. Aucun e-mail ne sera envoyé.");
    result.hidden = false;
  }, field(t("Adresse e-mail"), address), team.role === "MANAGER" ? field(t("Rôle"), role) : null);
  invite.addEventListener("input", () => { result.hidden = true; });
  return el("div", {}, heading(t("Inviter un membre")), note(t("Indique l’adresse de son compte MercaSport. L’invitation restera dans l’application.")), invite, result);
}

function shareLink(url) {
  const input = el("input", { id: "invite-link", value: url, readonly: true, autocomplete: "off" });
  const status = el("p", { role: "status" });
  const copy = button(t("Copier le lien"), async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = t("Lien copié.");
    } catch {
      input.select();
      status.textContent = t("Copie le lien sélectionné.");
    }
  });
  return el("div", {}, el("div", { class: "team-form" }, field(t("Lien privé à partager"), input), copy), status);
}

function staffInvitations(container, { team, links, requests }, created) {
  const base = "/teams/" + team.id;
  if (requests.length) {
    container.append(heading(t("Demandes à traiter")), el("ul", { class: "team-list" },
      ...requests.map(request => row(el("strong", {}, request.name),
        responseButtons(`${base}/requests/${request.invitation_id}/${request.account_id}`)))));
  }
  container.append(directInvite(team), heading(t("Inviter des joueurs par lien")),
    note(t("Le lien est valable 7 jours. Copie-le maintenant et partage-le en privé. Le staff validera chaque demande.")),
    button(t("Créer un lien"), async () => {
      const { token } = await api("POST", base + "/invitations", { role: "PLAYER", link: true });
      const url = new URL("equipes.html", location.href);
      url.hash = "rejoindre=" + token;
      await load({ created: { teamId: team.id, url: url.href } });
    }));
  if (created?.teamId === team.id) container.append(shareLink(created.url));
  if (links.length) {
    container.append(heading(t("Liens actifs")), el("ul", { class: "team-list" },
      ...links.map(link => row(el("span", {}, "#" + link.id + " / ", expiry(link)), button(t("Désactiver"), async () => {
        if (!confirm(t("Désactiver ce lien d’invitation ?"))) return;
        await api("DELETE", base + "/invitations/" + link.id);
        await load();
        announce(t("Lien désactivé."));
      }, "link-button")))));
  }
}

function teamNavigation(team, selected, count, unread) {
  const nav = el("nav", { class: "team-tabs", "aria-label": t("Mon espace équipe") });
  for (const tab of Object.keys(tabs)) {
    const link = el("a", { href: address(team.id, tab), "aria-current": tab === selected ? "page" : null }, tabName(tab, team));
    if (tab === "invitations" && count) link.append(" (" + count + ")");
    if (tab === "groupe" && unread) link.append(" (" + unread + ")");
    link.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(team.id, tab);
    });
    nav.append(link);
  }
  return nav;
}

// Chaque chargement dispose de son propre conteneur. Une réponse tardive de
// l'équipe précédente ne peut pas écraser la nouvelle sélection.
async function load({ created, focusTab = false } = {}) {
  const view = el("div", {});
  const status = el("p", { role: "status" }, t("Chargement…"));
  view.append(status);
  space.replaceChildren(view);
  announce("");
  try {
    const { teams, invitations } = await api("GET", "/my/teams");
    if (!view.isConnected) return;
    if (!teams.length) {
      view.replaceChildren(note(account.role === "club"
        ? t("Tes équipes apparaîtront ici après la validation de ton club pour leur sport.")
        : t("Tu n’as pas encore d’équipe. Demande une invitation à ton club.")));
      if (account.role === "player") received(view, invitations);
      return;
    }
    const query = new URLSearchParams(location.search);
    const selected = query.has("team") ? teams.find(item => item.id === query.get("team")) : teams[0];
    if (!selected) {
      view.replaceChildren(el("p", { role: "alert", class: "form-error" }, t("Équipe indisponible.")),
        el("a", { href: "equipes.html" }, t("Mon espace équipe")));
      return;
    }
    const tab = Object.hasOwn(tabs, location.hash.slice(1)) ? location.hash.slice(1) : "effectif";
    const ctx = await api("GET", "/teams/" + selected.id);
    if (!view.isConnected) return;
    const { team } = ctx;
    ctx.eventId = selected.id === query.get("team") ? query.get("event") : null;
    ctx.open = (name, eventId) => navigate(team.id, name, eventId);
    const panel = el("div", { class: "team-panel" });
    view.replaceChildren(teamPicker(teams, team, tab),
      teamNavigation(team, tab, invitations.length + (ctx.requests?.length || 0), selected.unread),
      el("h2", {}, tabName(tab, team)), panel);
    if (focusTab) view.querySelector(".team-tabs [aria-current]").focus({ preventScroll: true });
    if (tab === "effectif") roster(panel, ctx);
    if (tab === "invitations") {
      if (account.role === "player") received(panel, invitations);
      if (team.staff) staffInvitations(panel, ctx, created);
    }
    if (tab === "calendrier") await (await import("./calendar.js")).renderCalendar(panel, ctx);
    if (tab === "composition") await (await import("./lineups.js")).renderLineups(panel, ctx);
    if (tab === "groupe") {
      panel.append(button(t("Ouvrir la discussion de groupe"), async () => {
        const { openGroup } = await import("./messages.js");
        await openGroup(ctx);
      }, "button"));
    }
  } catch (error) {
    view.replaceChildren(status);
    showFailure(status, error.message, () => load({ created, focusTab }));
  }
}

// Au retour de la connexion, on reprend l'invitation gardée. Elle ne sert qu'une fois,
// sauf si le profil reste à terminer : elle attend alors la fin du parcours.
try {
  const pending = JSON.parse(sessionStorage.getItem(pendingKey));
  sessionStorage.removeItem(pendingKey);
  if (invitation === null && pending?.until > Date.now() && location.hash === "#invitations") invitation = pending.token;
  if (invitation && account.incomplete) keepInvitation(invitation);
} catch { /* rien de gardé, ou stockage bloqué */ }

if (requireAccount()) {
  if (account.role === "admin") location.replace("index.html");
  else {
    document.addEventListener("chatclosed", () => {
      if (location.hash === "#groupe") load();
    });
    addEventListener("popstate", () => {
      const token = readInvitation();
      if (token !== null) invitation = token;
      load();
    });
    load();
  }
}
