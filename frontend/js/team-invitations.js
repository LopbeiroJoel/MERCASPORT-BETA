// L'onglet « Invitations » de l'espace équipe : ce que le joueur reçoit, et ce que le staff envoie.
import { api } from "./api.js";
import { locale, t } from "./i18n.js";
import { actionButton, ROLES, sectionTitle, teamForm, teamList, teamName, teamRow } from "./team-tools.js";
import { el, field, note, say } from "./ui.js";

const dateAndHour = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
const expiry = item => t("Expire le {date}", { date: dateAndHour.format(new Date(item.expires_at)) });

// « Accepter » et « Refuser » : une seule réponse, les deux boutons se bloquent donc ensemble.
function answerButtons(path, reload) {
  const buttons = el("div", { class: "actions" });
  const lock = locked => { for (const control of buttons.children) control.disabled = locked; };
  const answer = async decision => {
    lock(true);
    try {
      await api("POST", path, { decision });
      await reload(t("Réponse enregistrée."));
    } finally {
      lock(false);
    }
  };
  buttons.append(
    actionButton(t("Accepter"), () => answer("ACCEPT"), "button"),
    actionButton(t("Refuser"), () => answer("DECLINE")));
  return buttons;
}

// ----- Le joueur -----

// Il vient d'ouvrir un lien d'invitation : il voit de quelle équipe il s'agit, puis demande à la rejoindre.
async function showLink(box, token, sports, requestSent) {
  try {
    const team = await api("POST", "/team-invitations/preview", { token });
    box.replaceChildren(sectionTitle(teamName(team, sports)),
      note(t("Envoie ta demande pour rejoindre l’équipe. Le staff devra l’accepter.")),
      actionButton(t("Envoyer ma demande"), async () => {
        await api("POST", "/team-requests", { token });
        await requestSent();
      }, "button"));
  } catch (error) {
    box.textContent = error.message;
  }
}

// link : le secret du lien ouvert par le joueur. null : il n'a pas ouvert de lien. Un texte vide : le lien est abîmé.
export function showReceived(container, { invitations, link, sports, reload, requestSent }) {
  if (link) {
    const box = el("div", { role: "status" }, t("Chargement…"));
    container.append(box);
    showLink(box, link, sports, requestSent);
  } else if (link === "") {
    container.append(el("p", { class: "form-error" }, t("Invitation indisponible.")));
  } else if (!invitations.length) {
    container.append(note(t("Aucune invitation en attente. Si tu as reçu un lien, ouvre-le de nouveau.")));
  }
  if (!invitations.length) return;
  container.append(sectionTitle(t("Invitations reçues")), teamList(invitations.map(item => teamRow(
    el("div", {},
      el("strong", {}, teamName(item, sports)),
      el("span", {}, t("Invitation de {name}", { name: item.issuer }), " / ", ROLES[item.role]),
      el("span", {}, expiry(item))),
    answerButtons(`/team-invitations/${item.id}/answer`, reload)))));
}

// ----- Le staff -----

// Inviter une personne qui a déjà un compte. Un entraîneur n'invite que des joueurs : il n'a pas la liste des rôles.
function inviteByEmail({ team }) {
  const email = el("input", {
    type: "email", id: "invite-email", name: "email", maxlength: 254, required: "", autocomplete: "off",
  });
  const role = el("select", { name: "role", id: "invite-role" },
    el("option", { value: "PLAYER" }, ROLES.PLAYER), el("option", { value: "COACH" }, ROLES.COACH));
  const result = el("p", { class: "form-success", role: "status", hidden: "" });
  const form = teamForm(t("Inviter"), async data => {
    result.hidden = true;
    await api("POST", `/teams/${team.id}/invitations`, { role: "PLAYER", ...data });
    form.reset();
    // La même réponse, que le compte existe ou non : on ne peut pas savoir qui est inscrit.
    say(result, t("Si ce compte peut rejoindre l’équipe, l’invitation apparaîtra dans MercaSport. Aucun e-mail ne sera envoyé."));
  }, field(t("Adresse e-mail"), email), team.role === "MANAGER" ? field(t("Rôle"), role) : null);
  form.addEventListener("input", () => { result.hidden = true; });
  return el("div", {}, sectionTitle(t("Inviter un membre")),
    note(t("Indique l’adresse de son compte MercaSport. L’invitation restera dans l’application.")), form, result);
}

// Le lien qu'on vient de créer. Le serveur ne garde pas son secret : on ne peut le copier que maintenant.
function newLink(url) {
  const input = el("input", { id: "invite-link", value: url, readonly: "", autocomplete: "off" });
  const status = el("p", { role: "status" });
  const copy = actionButton(t("Copier le lien"), async () => {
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

function activeLink(link, path, reload) {
  const disable = actionButton(t("Désactiver"), async () => {
    if (!confirm(t("Désactiver ce lien d’invitation ?"))) return;
    await api("DELETE", path + "/invitations/" + link.id);
    await reload(t("Lien désactivé."));
  }, "link-button");
  return teamRow(el("span", {}, "#" + link.id + " / ", expiry(link)), disable);
}

// created : l'adresse du lien que le staff vient de créer, s'il y en a un.
export function showInviting(container, page) {
  const { team, links, requests, created, reload, showCreated } = page;
  const path = "/teams/" + team.id;
  if (requests.length) {
    container.append(sectionTitle(t("Demandes à traiter")), teamList(requests.map(request => teamRow(
      el("strong", {}, request.name),
      answerButtons(`${path}/requests/${request.invitation_id}/${request.account_id}`, reload)))));
  }
  container.append(inviteByEmail(page),
    sectionTitle(t("Inviter des joueurs par lien")),
    note(t("Le lien est valable 7 jours. Copie-le maintenant et partage-le en privé. Le staff validera chaque demande.")),
    actionButton(t("Créer un lien"), async () => {
      const { token } = await api("POST", path + "/invitations", { role: "PLAYER", link: true });
      const url = new URL("equipes.html", location.href);
      url.hash = "rejoindre=" + token;
      await showCreated(url.href);
    }));
  if (created) container.append(newLink(created));
  if (links.length) {
    container.append(sectionTitle(t("Liens actifs")), teamList(links.map(link => activeLink(link, path, reload))));
  }
}
