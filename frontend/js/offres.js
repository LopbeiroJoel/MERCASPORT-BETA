// Recherche d'offres. Les filtres sont dans l'adresse (offres.html?sport=football&position=BU) :
// on peut donc partager une recherche, et le bouton Retour du navigateur fonctionne.
import { api } from "./api.js";
import { account, sports, whenSportsReady } from "./layout.js";
import { t } from "./i18n.js";
import { adRow, el, linkSport, plural, showFailure } from "./ui.js";
import { signUpWall } from "./wall.js";
import { loadingList } from "./motion.js";
import { readFavorites } from "./favoris.js";

const form = document.getElementById("filters");
const status = document.getElementById("status");
const list = document.getElementById("ads");
const pages = document.getElementById("pages");

let lastSearch;
let updateSport = () => {};                            // remplacée quand la liste des sports est là

// Remplit le formulaire avec les filtres de l'adresse.
function showFilters(filters) {
  // Le sport d'abord : il décide des postes et des divisions proposés.
  const sport = filters.get("sport");
  form.elements.sport.value = sports.some(item => item.code === sport) ? sport : "";
  updateSport();
  for (const name of ["q", "position", "division", "team", "city"]) form.elements[name].value = filters.get(name) || "";
}

async function search() {
  const filters = new URLSearchParams(location.search);
  // Un filtre vide (« ?city= », venu par exemple de la recherche par ville de l'accueil) ne filtre rien :
  // on le retire, de l'adresse aussi.
  for (const [name, value] of [...filters]) if (!value.trim()) filters.delete(name);
  if (filters.toString() !== location.search.slice(1)) history.replaceState(null, "", filters.toString() ? "?" + filters : location.pathname);
  showFilters(filters);
  document.getElementById("reset").hidden = ![...filters.keys()].some(name => name !== "page");
  const onlyFavorites = filters.has("favoris");
  drawFavoritesLink(onlyFavorites);

  const current = lastSearch = {};                     // si une autre recherche part entre-temps, celle-ci est oubliée
  const show = loadingList(list);
  const query = new URLSearchParams(filters);
  if (onlyFavorites) {
    // Les favoris sont dans le navigateur, pas sur le serveur : on lui demande ces annonces par leur numéro.
    query.delete("favoris");
    query.set("ids", readFavorites().slice(-500).join(","));   // les 500 derniers, le maximum accepté par le serveur
  }
  let result = { ads: [], total: 0, page: 1, pages: 1 }, message, failed = false;
  try {
    result = await api("GET", "/ads?" + query);
    message = result.pages > 1 ? t("{offers}, page {page} sur {pages}", { offers: plural(result.total, "offre"), page: result.page, pages: result.pages })
      : result.total ? plural(result.total, "offre")
      : onlyFavorites ? t("Aucun favori pour le moment. Appuie sur le cœur d’une annonce pour la garder ici.")
      : t("Aucune offre avec ces filtres. Essaie une autre division ou une autre ville.");
  } catch (error) {
    message = error.message;
    failed = true;
  }
  show(...(current === lastSearch ? result.ads.map(ad => adRow(ad, !filters.get("sport"))) : []));
  if (current !== lastSearch) return;
  drawPages(result, filters);
  if (failed) return showFailure(status, message, search);   // « Réessayer » relance la même recherche
  status.classList.remove("form-error");
  status.textContent = message;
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
  if (!target || event.metaKey || event.ctrlKey || event.shiftKey) return;   // « ouvrir dans un nouvel onglet » reste possible
  event.preventDefault();
  history.pushState(null, "", target.href);            // change l'adresse sans recharger
  // On remonte au début de la liste. Le clavier et le lecteur d'écran y repartent aussi.
  status.scrollIntoView({ block: "start" });
  await search();
  status.focus({ preventScroll: true });
});

// Le lien « Mes favoris (3) », à côté du nombre d'offres.
function drawFavoritesLink(open) {
  const count = readFavorites().length;
  document.getElementById("favorites").replaceChildren(
    open || !count ? "" : el("a", { href: "offres.html?favoris=1" }, t("Mes favoris ({n})", { n: count })));
}
list.addEventListener("favorite", () => drawFavoritesLink(new URLSearchParams(location.search).has("favoris")));

form.addEventListener("submit", event => {
  event.preventDefault();
  const filters = new URLSearchParams();
  for (const [name, value] of new FormData(form)) if (value.trim()) filters.set(name, value.trim());
  history.pushState(null, "", filters.toString() ? "?" + filters : location.pathname); // change l'adresse sans recharger
  search();
});
form.addEventListener("change", event => { if (event.target.tagName === "SELECT") form.requestSubmit(); });
window.addEventListener("popstate", search);           // boutons Retour et Suivant

// Sans compte : un bloc « Crée ton compte » à la place de la recherche. On reviendra ici, avec les mêmes filtres.
function lock() {
  const filters = new URLSearchParams(location.search);
  // Le nombre d'offres vient de la liste des sports. Elle ne connaît que le sport et le poste :
  // avec un autre filtre, on n'annonce pas de nombre.
  const known = [...filters].every(([name, value]) => !value || ["sport", "position", "page"].includes(name));
  const chosen = sports.filter(sport => !filters.get("sport") || sport.code === filters.get("sport"));
  const count = !known ? 0 : chosen.flatMap(sport => sport.positions)
    .filter(position => !filters.get("position") || position.code === filters.get("position"))
    .reduce((sum, position) => sum + position.open_ads, 0);
  document.querySelector(".result-line").hidden = true;
  list.hidden = true;
  form.replaceWith(signUpWall(t("Crée ton compte pour voir les annonces"), "offres.html" + location.search, { count }));
}

if (account) {
  form.classList.remove("waiting");
  // Une panne de la liste des sports n'empêche pas de voir les annonces : la recherche part de toute façon.
  whenSportsReady(document.getElementById("sports-status"), () => {
    updateSport = linkSport(sports, form.elements);
    showFilters(new URLSearchParams(location.search));
  });
  search();
} else {
  lock();
}
