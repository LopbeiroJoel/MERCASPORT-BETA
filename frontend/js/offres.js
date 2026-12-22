// Recherche d'offres. Les filtres sont dans l'adresse (offres.html?sport=football&position=BU) :
// on peut donc partager une recherche, et le bouton Retour du navigateur fonctionne.
import { api } from "./api.js";
import { sports } from "./layout.js";
import { t } from "./i18n.js";
import { adRow, linkSport, plural } from "./ui.js";

const form = document.getElementById("filters");
const status = document.getElementById("status");
const list = document.getElementById("ads");

const updateSport = linkSport(sports, form.elements);

async function search() {
  const filters = new URLSearchParams(location.search);
  // Le sport d'abord : il décide des postes et des divisions proposés.
  form.elements.sport.value = filters.get("sport") || "";
  updateSport();
  for (const name of ["q", "position", "division", "city"]) form.elements[name].value = filters.get(name) || "";
  document.getElementById("reset").hidden = !filters.toString();

  try {
    const ads = await api("GET", "/ads?" + filters);
    list.replaceChildren(...ads.map(ad => adRow(ad, !filters.get("sport"))));
    status.textContent = ads.length
      ? plural(ads.length, "offre")
      : t("Aucune offre avec ces filtres. Essaie une autre division ou une autre ville.");
  } catch (error) {
    list.replaceChildren();
    status.textContent = error.message;
  }
}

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
