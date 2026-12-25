// Espace club : ses annonces et les candidatures reçues.
import { api } from "./api.js";
import { applicantLine, sportCV } from "./cv.js";
import { t } from "./i18n.js";
import { requireAccount } from "./layout.js";
import { chatButton } from "./messages.js";
import {
  bib, button, byId, el, longDate, plural, positionForReaders, showFailure, since, STATUS, teamLevel,
} from "./ui.js";

const status = byId("status");
const list = byId("ads");
const opened = new Set();                              // les annonces dont les candidatures sont dépliées

// Fait une action, puis redessine la liste ; affiche le message si elle échoue.
async function run(action) {
  try {
    await action();
    await showAds();
  } catch (error) {
    // 404 : ce qu'on voulait changer n'est plus là. Un joueur a retiré sa candidature, par exemple.
    if (error.status === 404) await showAds().catch(() => {});
    status.textContent = error.message;
    status.scrollIntoView({ block: "center" });
  }
}

// ----- Une candidature -----

// Accepter ou refuser. Une fois répondu : écrire au joueur, ou revenir en arrière.
function answerTools(person, name, ad) {
  const answer = (value, text, style) =>
    button(text, () => run(() => api("PATCH", `/applications/${person.id}`, { status: value })), style);
  if (person.status === "pending") {
    return [answer("accepted", t("Accepter"), "button"), answer("rejected", t("Refuser"), "button quiet")];
  }
  return [
    el("span", { class: `status ${person.status}` }, STATUS[person.status]),
    person.status === "accepted" && !ad.closed_by_admin ? chatButton(person.id, name, ad) : null,
    answer("pending", t("Annuler cette réponse")),
  ];
}

function applicantItem(person, ad) {
  const name = `${person.first_name} ${person.last_name}`;
  const values = { details: applicantLine(person), date: since(person.created_at) };
  return el("li", {},
    el("h3", {}, name),
    el("p", {}, t("{details}. Candidature reçue {date}.", values)),
    el("p", { class: "prose" }, person.message),
    person.bio ? el("p", { class: "prose" }, t("Son profil : {bio}", { bio: person.bio })) : null,
    sportCV(person),
    el("div", { class: "actions" }, ...answerTools(person, name, ad)));
}

// ----- Une annonce -----

// Où en est l'annonce : « Football, Régional 2, publiée hier. Elle se ferme le 20 février. »
function describe(ad) {
  const values = { sport: t(ad.sport), division: teamLevel(ad), date: since(ad.created_at), end: longDate(ad.open_until) };
  if (ad.is_open) return t("{sport}, {division}, publiée {date}. Elle se ferme le {end}.", values);
  if (ad.closed_by_admin) return t("{sport}, {division}, annonce retirée par MercaSport", values);
  if (ad.is_expired) return t("{sport}, {division}, annonce fermée après 60 jours", values);
  return t("{sport}, {division}, annonce clôturée", values);
}

// Le lien qui déplie les candidatures, ou qui les cache.
function applicantsToggle(ad) {
  if (!ad.total) return el("span", {}, t("Aucune candidature"));
  const isOpened = opened.has(ad.id);
  const text = isOpened ? t("Masquer les candidatures")
    : ad.total > 1 ? t("Voir les {n} candidatures", { n: ad.total }) : t("Voir la candidature");
  const toggle = button(text, () => run(() => { if (!opened.delete(ad.id)) opened.add(ad.id); }));
  toggle.setAttribute("aria-expanded", String(isOpened));
  return toggle;
}

function adTools(ad) {
  if (ad.closed_by_admin) return [applicantsToggle(ad)];   // le club ne peut plus y toucher
  return [
    applicantsToggle(ad),
    el("a", { href: `publier.html?id=${ad.id}` }, t("Modifier l’annonce")),
    button(ad.is_open ? t("Clôturer l’annonce") : t("Rouvrir l’annonce"),
      () => run(() => api("PATCH", `/ads/${ad.id}`, { is_open: !ad.is_open }))),
  ];
}

async function adItem(ad) {
  const people = opened.has(ad.id) ? await api("GET", `/ads/${ad.id}/applications`) : [];
  return el("li", { class: ad.is_open ? null : "closed" },
    el("div", { class: "ad-row" },
      el("span", { class: "division", "aria-hidden": "true" }, ad.division),
      bib(ad.position_code, ad.sport_code),
      el("div", {},
        el("h3", {}, el("a", { href: `offre.html?id=${ad.id}` }, ad.title)),
        el("p", {}, positionForReaders(ad), describe(ad))),
      el("span", { class: "side" }, ad.pending ? t("{n} à traiter", { n: ad.pending }) : null)),
    el("div", { class: "ad-tools" }, ...adTools(ad)),
    people.length ? el("ul", { class: "applicants" }, ...people.map(person => applicantItem(person, ad))) : null);
}

// ----- La liste -----

async function showAds() {
  const ads = await api("GET", "/my/ads");
  const items = await Promise.all(ads.map(adItem));    // attend que toutes les lignes soient prêtes
  list.replaceChildren(...items);
  status.classList.remove("form-error");
  status.textContent = ads.length ? plural(ads.length, "annonce")
    : t("Tu n’as pas encore d’annonce. Publie la première.");
}

// Le premier chargement : s'il échoue, le bouton « Réessayer » relance la demande.
async function firstLoad() {
  try { await showAds(); }
  catch (error) { showFailure(status, error.message, firstLoad); }
}

if (requireAccount("club")) firstLoad();
