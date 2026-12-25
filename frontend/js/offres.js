// Recherche d'offres. Les filtres sont dans l'adresse (offres.html?sport=football&position=BU) :
// on peut donc partager une recherche, et le bouton Retour du navigateur fonctionne.
import { api } from "./api.js";
import { readFavorites } from "./favoris.js";
import { t } from "./i18n.js";
import { sports, whenSportsReady, drawAccountLinks } from "./layout.js";
import { loadingList } from "./motion.js";
import { adRow, byId, el, linkSport, plural, showFailure } from "./ui.js";

const form = byId("filters");
const status = byId("status");
const list = byId("ads");
const pages = byId("pages");

let lastSearch;
let updateSport = () => {};                            // remplacée quand la liste des sports est là

// ----- Les filtres et l'adresse -----

const readFilters = () => new URLSearchParams(location.search);
const addressOf = filters => (filters.toString() ? "?" + filters : location.pathname);

// Remplit le formulaire avec les filtres de l'adresse.
function showFilters(filters) {
  // Le sport d'abord : il décide des postes et des divisions proposés.
  const sport = filters.get("sport");
  form.elements.sport.value = sports.some(item => item.code === sport) ? sport : "";
  updateSport();
  for (const name of ["q", "position", "division", "team", "city"]) form.elements[name].value = filters.get(name) || "";
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const filters = new URLSearchParams();
  for (const [name, value] of new FormData(form)) if (value.trim()) filters.set(name, value.trim());
  history.pushState(null, "", addressOf(filters));     // change l'adresse sans recharger
  search();
});
form.addEventListener("change", event => { if (event.target.tagName === "SELECT") form.requestSubmit(); });
window.addEventListener("popstate", search);           // boutons Retour et Suivant

// ----- Les favoris -----

// On passe des favoris aux offres sans recharger la page : le titre, l'onglet du navigateur
// et le lien souligné en haut de page suivent. À l'arrivée, js/lang.js a déjà choisi le titre.
function showTitle(onlyFavorites) {
  const root = document.documentElement;
  const changed = root.classList.contains("favorites") !== onlyFavorites;
  root.classList.toggle("favorites", onlyFavorites);
  document.title = onlyFavorites ? t("Mes favoris") + ", MercaSport" : t("Offres, MercaSport");
  if (changed) drawAccountLinks();
}

// Le lien « Mes favoris (3) », à côté du nombre d'offres.
function drawFavoritesLink(onlyFavorites) {
  const count = readFavorites().length;
  byId("favorites").replaceChildren(onlyFavorites || !count ? ""
    : el("a", { href: "offres.html?favoris=1" }, t("Mes favoris ({n})", { n: count })));
}
list.addEventListener("favorite", () => drawFavoritesLink(readFilters().has("favoris")));

// ----- La recherche -----

// Ce qu'on demande au serveur. Il ne connaît pas les favoris, qui restent dans le navigateur :
// on lui demande ces annonces par leur numéro.
function queryFor(filters) {
  const query = new URLSearchParams(filters);
  if (!filters.has("favoris")) return query;
  query.delete("favoris");
  query.set("ids", readFavorites().slice(-500).join(","));   // les 500 derniers, le maximum accepté par le serveur
  return query;
}

// « 12 offres », « 53 offres, page 2 sur 3 », ou quoi faire quand il n'y en a pas.
function summary({ total, page, pages: count }, onlyFavorites) {
  const offers = plural(total, "offre");
  if (count > 1) return t("{offers}, page {page} sur {pages}", { offers, page, pages: count });
  if (total) return offers;
  return onlyFavorites ? t("Aucun favori pour le moment. Appuie sur le cœur d’une annonce pour la garder ici.")
    : t("Aucune offre avec ces filtres. Essaie une autre division ou une autre ville.");
}

async function search() {
  const filters = readFilters();
  // Un filtre vide (« ?city= », venu par exemple de la recherche par ville de l'accueil) ne filtre rien :
  // on le retire, de l'adresse aussi.
  for (const [name, value] of [...filters]) if (!value.trim()) filters.delete(name);
  if (filters.toString() !== location.search.slice(1)) history.replaceState(null, "", addressOf(filters));
  showFilters(filters);
  byId("reset").hidden = ![...filters.keys()].some(name => name !== "page");
  const onlyFavorites = filters.has("favoris");
  showTitle(onlyFavorites);
  drawFavoritesLink(onlyFavorites);

  const current = lastSearch = {};                     // si une autre recherche part entre-temps, celle-ci est oubliée
  const show = loadingList(list);
  let result = { ads: [], total: 0, page: 1, pages: 1 }, failure;
  try {
    result = await api("GET", "/ads?" + queryFor(filters));
  } catch (error) {
    failure = error;
  }
  if (current !== lastSearch) return void show();
  show(...result.ads.map(ad => adRow(ad, { showSport: !filters.get("sport") })));
  drawPages(result, filters);
  if (failure) return showFailure(status, failure.message, search);   // « Réessayer » relance la même recherche
  status.classList.remove("form-error");
  status.textContent = summary(result, onlyFavorites);
}

// « Précédente » et « Suivante ». De simples liens : on peut ouvrir une page dans un nouvel onglet ou la partager.
function drawPages({ page, pages: count }, filters) {
  const link = (to, text, rel) => {
    const next = new URLSearchParams(filters);
    next.set("page", to);
    return el("a", { class: "button quiet", href: "offres.html?" + next, rel }, text);
  };
  pages.hidden = count < 2;
  pages.replaceChildren(
    page > 1 ? link(page - 1, t("Précédente"), "prev") : "",
    el("span", {}, t("Page {page} sur {pages}", { page, pages: count })),
    page < count ? link(page + 1, t("Suivante"), "next") : "");
}
pages.addEventListener("click", async event => {
  const target = event.target.closest("a");
  // « Ouvrir dans un nouvel onglet » marche encore.
  if (!target || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  history.pushState(null, "", target.href);            // change l'adresse sans recharger
  // On remonte au début de la liste. Le clavier et le lecteur d'écran y repartent aussi.
  status.scrollIntoView({ block: "start" });
  await search();
  status.focus({ preventScroll: true });
});

// Une panne de la liste des sports n'empêche pas de voir les annonces : la recherche part de toute façon.
whenSportsReady(byId("sports-status"), () => {
  updateSport = linkSport(sports, form.elements);
  showFilters(readFilters());
});
search();
