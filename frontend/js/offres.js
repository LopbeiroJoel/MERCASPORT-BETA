// Recherche d'offres. Les filtres sont dans l'adresse (offres.html?sport=football&position=BU) :
// on peut donc partager une recherche, et le bouton Retour du navigateur fonctionne.
import { api } from "./api.js";
import { sports } from "./layout.js";
import { t } from "./i18n.js";
import { adRow, el, linkSport, plural, showFailure } from "./ui.js";
import { loadingList } from "./motion.js";
import { readFavorites } from "./favoris.js";

const form = document.getElementById("filters");
const status = document.getElementById("status");
const list = document.getElementById("ads");

let lastSearch;

const updateSport = linkSport(sports, form.elements);

async function search() {
  const filters = new URLSearchParams(location.search);
  // Un filtre vide (« ?city= », venu par exemple de la recherche par ville de l'accueil) ne filtre rien :
  // on le retire, de l'adresse aussi.
  for (const [name, value] of [...filters]) if (!value.trim()) filters.delete(name);
  if (filters.toString() !== location.search.slice(1)) history.replaceState(null, "", filters.toString() ? "?" + filters : location.pathname);
  // Le sport d'abord : il décide des postes et des divisions proposés.
  form.elements.sport.value = filters.get("sport") || "";
  updateSport();
  for (const name of ["q", "position", "division", "city"]) form.elements[name].value = filters.get(name) || "";
  document.getElementById("reset").hidden = !filters.toString();
  const onlyFavorites = filters.has("favoris");
  drawFavoritesLink(onlyFavorites);

  const current = lastSearch = {};                     // si une autre recherche part entre-temps, celle-ci est oubliée
  const show = loadingList(list);
  let ads = [], message, failed = false;
  try {
    ads = await api("GET", "/ads?" + filters);
    // Les favoris sont dans le navigateur, pas sur le serveur : le tri se fait donc ici.
    if (onlyFavorites) ads = ads.filter(ad => readFavorites().includes(ad.id));
    message = ads.length ? plural(ads.length, "offre")
      : onlyFavorites ? t("Aucun favori pour le moment. Appuie sur le cœur d’une annonce pour la garder ici.")
      : t("Aucune offre avec ces filtres. Essaie une autre division ou une autre ville.");
  } catch (error) {
    message = error.message;
    failed = true;
  }
  show(...(current === lastSearch ? ads.map(ad => adRow(ad, !filters.get("sport"))) : []));
  if (current !== lastSearch) return;
  if (failed) return showFailure(status, message, search);   // « Réessayer » relance la même recherche
  status.classList.remove("form-error");
  status.textContent = message;
}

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

search();
