// Les candidatures du joueur connecté.
import { api } from "./api.js";
import { requireAccount } from "./layout.js";
import { chatButton } from "./messages.js";
import { t } from "./i18n.js";
import { el, bib, since, plural, STATUS, positionForReaders, showFailure, teamLevel } from "./ui.js";

const status = document.getElementById("status");

async function showApplications() {
  try {
    const applications = await api("GET", "/my/applications");
    if (applications.length) status.textContent = plural(applications.length, "candidature");
    else status.replaceChildren(t("Tu n’as pas encore postulé. "), el("a", { href: "offres.html" }, t("Voir les offres")));

    document.getElementById("applications").replaceChildren(...applications.map(item => el("li", {},
      el("div", { class: "ad-row" },
        el("span", { class: "division", "aria-hidden": "true" }, item.division),
        bib(item.position_code, item.sport_code),
        el("div", {},
          el("h3", {}, item.is_visible ? el("a", { href: `offre.html?id=${item.ad_id}` }, item.title) : item.title),
          el("p", {}, positionForReaders(item), t("{sport}, {division}, {club}. Envoyée {date}.",
            { sport: t(item.sport), division: teamLevel(item), club: item.club, date: since(item.created_at) })),
          item.edited_since ? el("p", {}, t("Le club a modifié cette annonce depuis ta candidature.")) : null,
          item.status === "accepted" && item.is_visible ? chatButton(item.id, item.club, item) : null),
        el("span", { class: `side status ${item.status}` }, STATUS[item.status])))));
  } catch (error) {
    showFailure(status, error.message, showApplications);
  }
}

if (requireAccount("player")) showApplications();
