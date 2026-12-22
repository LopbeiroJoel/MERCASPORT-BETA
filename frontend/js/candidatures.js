// Les candidatures du joueur connecté.
import { api } from "./api.js";
import { requireAccount } from "./layout.js";
import { el, since, plural, STATUS } from "./ui.js";

if (requireAccount("player")) {
  const status = document.getElementById("status");
  try {
    const applications = await api("GET", "/my/applications");
    if (applications.length) status.textContent = plural(applications.length, "candidature");
    else status.replaceChildren("Tu n’as pas encore postulé. ", el("a", { href: "offres.html" }, "Voir les offres"));

    document.getElementById("applications").append(...applications.map(item => el("li", {},
      el("div", { class: "ad-row", style: "grid-template-columns: 4.5rem 1fr auto" },
        el("span", { class: "division" }, item.division),
        el("div", {},
          el("h3", {}, el("a", { href: `offre.html?id=${item.ad_id}` }, item.title)),
          el("p", {}, `${item.club}, ${item.city}. Envoyée ${since(item.created_at)}.`),
          item.club_email ? el("p", {}, "Contacte le club : ", el("a", { href: "mailto:" + item.club_email }, item.club_email)) : null),
        el("span", { class: `status ${item.status}` }, STATUS[item.status])))));
  } catch (error) {
    status.textContent = error.message;
  }
}
