// Les candidatures du joueur connecté.
import { api } from "./api.js";
import { requireAccount } from "./layout.js";
import { el, bib, since, plural, STATUS } from "./ui.js";

if (requireAccount("player")) {
  const status = document.getElementById("status");
  try {
    const applications = await api("GET", "/my/applications");
    if (applications.length) status.textContent = plural(applications.length, "candidature");
    else status.replaceChildren("Tu n’as pas encore postulé. ", el("a", { href: "offres.html" }, "Voir les offres"));

    document.getElementById("applications").append(...applications.map(item => el("li", {},
      el("div", { class: "ad-row" },
        el("span", { class: "division" }, item.division),
        bib(item.position_code, item.sport_code),
        el("div", {},
          el("h3", {}, el("a", { href: `offre.html?id=${item.ad_id}` }, item.title)),
          el("p", {}, `${item.sport}, ${item.club}. Envoyée ${since(item.created_at)}.`),
          item.club_email ? el("p", {}, "Contacte le club : ", el("a", { href: "mailto:" + item.club_email }, item.club_email)) : null),
        el("span", { class: `side status ${item.status}` }, STATUS[item.status])))));
  } catch (error) {
    status.textContent = error.message;
  }
}
