// Espace club : ses annonces et les candidatures reçues.
import { api } from "./api.js";
import { requireAccount } from "./layout.js";
import { el, bib, plural, since, STATUS } from "./ui.js";

const status = document.getElementById("status");
const list = document.getElementById("ads");
const opened = new Set();                              // les annonces dont les candidatures sont dépliées

// Fait une action, puis redessine la liste ; affiche le message si elle échoue.
async function run(action) {
  try { await action(); await showAds(); }
  catch (error) { status.textContent = error.message; status.scrollIntoView({ block: "center" }); }
}

function applicantItem(person) {
  const answer = (value, text, style) => el("button", {
    type: "button", class: style,
    onclick: () => run(() => api("PATCH", `/applications/${person.id}`, { status: value })),
  }, text);
  const details = [person.sport, person.position, person.foot && `pied fort : ${person.foot.toLowerCase()}`, person.city].filter(Boolean).join(", ") || "Profil à compléter";

  return el("li", {},
    el("h3", {}, `${person.first_name} ${person.last_name}`),
    el("p", {}, `${details}. Candidature reçue ${since(person.created_at)}.`),
    el("p", { class: "prose" }, person.message),
    person.bio ? el("p", { class: "prose" }, `Son profil : ${person.bio}`) : null,
    el("p", {}, el("a", { href: "mailto:" + person.email }, person.email), person.phone ? `, ${person.phone}` : null),
    person.status === "pending"
      ? el("div", { class: "actions" }, answer("accepted", "Accepter", "button"), answer("rejected", "Refuser", "button quiet"))
      : el("div", { class: "actions" }, el("span", { class: `status ${person.status}` }, STATUS[person.status]),
        answer("pending", "Annuler cette réponse", "link-button")));
}

async function adItem(ad) {
  const isOpened = opened.has(ad.id);
  const people = isOpened ? await api("GET", `/ads/${ad.id}/applications`) : [];
  return el("li", { class: ad.is_open ? null : "closed" },
    el("div", { class: "ad-row" },
      el("span", { class: "division" }, ad.division), bib(ad.position_code, ad.sport_code),
      el("div", {}, el("h3", {}, el("a", { href: `offre.html?id=${ad.id}` }, ad.title)),
        el("p", {}, ad.is_open ? `${ad.sport}, publiée ${since(ad.created_at)}` : `${ad.sport}, annonce clôturée`)),
      el("span", { class: "side" }, ad.pending ? `${ad.pending} à traiter` : null)),
    el("div", { class: "ad-tools" },
      ad.total
        ? el("button", {
          type: "button", class: "link-button", "aria-expanded": String(isOpened),
          onclick: () => run(() => { if (!opened.delete(ad.id)) opened.add(ad.id); }),
        }, isOpened ? "Masquer les candidatures" : `Voir ${ad.total > 1 ? "les " : "la "}${ad.total > 1 ? plural(ad.total, "candidature") : "candidature"}`)
        : el("span", {}, "Aucune candidature"),
      el("button", {
        type: "button", class: "link-button",
        onclick: () => run(() => api("PATCH", `/ads/${ad.id}`, { is_open: !ad.is_open })),
      }, ad.is_open ? "Clôturer l’annonce" : "Rouvrir l’annonce")),
    people.length ? el("ul", { class: "applicants" }, ...people.map(applicantItem)) : null);
}

async function showAds() {
  const ads = await api("GET", "/my/ads");
  const items = await Promise.all(ads.map(adItem));    // attend que toutes les lignes soient prêtes
  list.replaceChildren(...items);
  status.textContent = ads.length ? plural(ads.length, "annonce") : "Tu n’as pas encore d’annonce. Publie la première.";
}

if (requireAccount("club")) run(() => {});
