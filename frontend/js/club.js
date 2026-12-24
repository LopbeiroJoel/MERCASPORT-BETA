// Espace club : ses annonces et les candidatures reçues.
import { api } from "./api.js";
import { requireAccount } from "./layout.js";
import { chatButton } from "./messages.js";
import { stats, availableDays, appendProject } from "./cv.js";
import { t, tPosition } from "./i18n.js";
import { el, bib, plural, since, longDate, STATUS, positionForReaders, showFailure } from "./ui.js";

const status = document.getElementById("status");
const list = document.getElementById("ads");
const opened = new Set();                              // les annonces dont les candidatures sont dépliées

// Fait une action, puis redessine la liste ; affiche le message si elle échoue.
async function run(action) {
  try { await action(); await showAds(); }
  catch (error) { status.textContent = error.message; status.scrollIntoView({ block: "center" }); }
}

function sportCV({ cv, sport_code }) {
  if (!cv) return null;
  const availability = { now: t("Dès maintenant"), next_season: t("Saison prochaine"), discuss: t("À discuter") };
  const extras = cv.additional_positions ?? (cv.secondary_position ? [cv.secondary_position] : []);
  const details = el("details", { class: "prose" }, el("summary", {}, t("CV sportif")));
  function addFacts(pairs) {
    const list = el("dl", { class: "facts" });
    for (const [label, value] of pairs) {
      if (value || value === 0) list.append(el("dt", {}, label), el("dd", {}, value));
    }
    if (list.childElementCount) details.append(list);
  }
  addFacts([
    [t("Autres postes"), extras.map(position => tPosition(sport_code, position)).join(", ")],
    [t("Main dominante"), cv.hand && t(cv.hand)],
    [t("Taille (cm)"), cv.height_cm],
    [t("Niveau recherché"), cv.division],
    [t("Disponibilité"), availability[cv.availability]],
    [t("Jours disponibles"), availableDays(cv)],
    [t("Rayon de recherche (km)"), cv.radius_km],
  ]);
  appendProject(details, cv, "h4");
  for (const season of cv.seasons) {
    const period = season.year + "–" + (season.year + 1);
    details.append(el("h4", {}, [period, season.club, season.division].filter(Boolean).join(", ")));
    addFacts(Object.entries(stats).map(([key, label]) => [label, season.stats[key]]));
  }
  return details.childElementCount > 1 ? details : null;
}

function applicantItem(person, ad) {
  const name = `${person.first_name} ${person.last_name}`;
  const answer = (value, text, style) => el("button", {
    type: "button", class: style,
    onclick: () => run(() => api("PATCH", `/applications/${person.id}`, { status: value })),
  }, text);
  const details = [
    person.sport && t(person.sport),
    person.position && tPosition(person.sport_code, person.position),
    person.foot && t("pied fort : {foot}", { foot: t(person.foot).toLowerCase() }),
    person.city,
  ].filter(Boolean).join(", ");

  return el("li", {},
    el("h3", {}, name),
    el("p", {}, t("{details}. Candidature reçue {date}.", { details, date: since(person.created_at) })),
    el("p", { class: "prose" }, person.message),
    person.bio ? el("p", { class: "prose" }, t("Son profil : {bio}", { bio: person.bio })) : null,
    sportCV(person),
    person.status === "pending"
      ? el("div", { class: "actions" }, answer("accepted", t("Accepter"), "button"), answer("rejected", t("Refuser"), "button quiet"))
      : el("div", { class: "actions" }, el("span", { class: `status ${person.status}` }, STATUS[person.status]),
        person.status === "accepted" && !ad.closed_by_admin ? chatButton(person.id, name, ad) : null,
        answer("pending", t("Annuler cette réponse"), "link-button")));
}

// Où en est l'annonce : « Football, Régional 2, publiée hier. Elle se ferme le 20 février. »
function describe(ad) {
  const values = { sport: t(ad.sport), division: t(ad.division_label), date: since(ad.created_at), end: longDate(ad.open_until) };
  if (ad.is_open) return t("{sport}, {division}, publiée {date}. Elle se ferme le {end}.", values);
  if (ad.closed_by_admin) return t("{sport}, {division}, annonce retirée par MercaSport", values);
  if (ad.is_expired) return t("{sport}, {division}, annonce fermée après 60 jours", values);
  return t("{sport}, {division}, annonce clôturée", values);
}

async function adItem(ad) {
  const isOpened = opened.has(ad.id);
  const people = isOpened ? await api("GET", `/ads/${ad.id}/applications`) : [];
  return el("li", { class: ad.is_open ? null : "closed" },
    el("div", { class: "ad-row" },
      el("span", { class: "division", "aria-hidden": "true" }, ad.division), bib(ad.position_code, ad.sport_code),
      el("div", {}, el("h3", {}, el("a", { href: `offre.html?id=${ad.id}` }, ad.title)),
        el("p", {}, positionForReaders(ad), describe(ad))),
      el("span", { class: "side" }, ad.pending ? t("{n} à traiter", { n: ad.pending }) : null)),
    el("div", { class: "ad-tools" },
      ad.total
        ? el("button", {
          type: "button", class: "link-button", "aria-expanded": String(isOpened),
          onclick: () => run(() => { if (!opened.delete(ad.id)) opened.add(ad.id); }),
        }, isOpened ? t("Masquer les candidatures") : ad.total > 1 ? t("Voir les {n} candidatures", { n: ad.total }) : t("Voir la candidature"))
        : el("span", {}, t("Aucune candidature")),
      ad.closed_by_admin ? null : el("button", {
        type: "button", class: "link-button",
        onclick: () => run(() => api("PATCH", `/ads/${ad.id}`, { is_open: !ad.is_open })),
      }, ad.is_open ? t("Clôturer l’annonce") : t("Rouvrir l’annonce"))),
    people.length ? el("ul", { class: "applicants" }, ...people.map(person => applicantItem(person, ad))) : null);
}

async function showAds() {
  const ads = await api("GET", "/my/ads");
  const items = await Promise.all(ads.map(adItem));    // attend que toutes les lignes soient prêtes
  list.replaceChildren(...items);
  status.classList.remove("form-error");
  status.textContent = ads.length ? plural(ads.length, "annonce") : t("Tu n’as pas encore d’annonce. Publie la première.");
}

// Le premier chargement : s'il échoue, le bouton « Réessayer » relance la demande.
async function firstLoad() {
  try { await showAds(); }
  catch (error) { showFailure(status, error.message, firstLoad); }
}

if (requireAccount("club")) firstLoad();
