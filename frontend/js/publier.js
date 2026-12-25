// Publier une annonce, ou modifier une des siennes (publier.html?id=12). Réservé aux clubs.
// Un seul formulaire pour les deux : un champ ajouté ici sert aux deux.
import { api } from "./api.js";
import { t } from "./i18n.js";
import { byId, el, onSubmit, linkSport, plural, say, showFailure } from "./ui.js";

const params = new URLSearchParams(location.search);
const id = params.get("id");                           // l'annonce à modifier ; vide quand on publie
const status = byId("status");
const form = byId("form");
const { sport_code, position_code, division, foot } = form.elements;

// Le bon titre tout de suite : layout.js attend la réponse du serveur, on le charge donc après.
const heading = document.querySelector("h1");
if (id) {
  heading.textContent = t("Modifier l’annonce");
  document.title = heading.textContent + ", MercaSport";
}
heading.classList.remove("waiting");

const layout = await import("./layout.js");            // « layout.sports » change si la liste des sports est redemandée
const { account } = layout;
if (account && account.role !== "club") {
  status.textContent = t("Seuls les clubs peuvent publier une annonce.");
} else if (layout.requireAccount("club")) {
  layout.whenSportsReady(status, id ? editAd : newAd);
}

// Remplit les listes, choisit le sport, et montre le formulaire. « save » envoie les réponses et renvoie l'annonce.
function showForm(available, sport, save) {
  const updateSport = linkSport(available, { sport: sport_code, position: position_code, division, foot });
  sport_code.value = sport;
  updateSport();
  status.hidden = true;
  form.hidden = false;
  onSubmit(form, async data => {
    const saved = await save(data);
    location.href = `offre.html?id=${saved.id}`;
  });
}

function newAd() {
  // Le club peut avoir plusieurs équipes. Les sports autorisés viennent du serveur.
  const allowed = account.profile.ad_sports;
  const available = layout.sports.filter(item => allowed.includes(item.code));
  if (!available.length) return say(status, t("Ton club ne peut publier dans aucun sport pour le moment."));
  const requested = params.get("sport");
  const sport = available.length === 1 ? available[0].code : allowed.includes(requested) ? requested : "";
  showForm(available, sport, data => api("POST", "/ads", data));
}

async function editAd() {
  say(status, t("Chargement de l’annonce…"));
  const refuse = message =>
    status.replaceChildren(message + " ", el("a", { href: "club.html" }, t("Retour à mes annonces")));
  let ad, myAds;
  try {
    [ad, myAds] = await Promise.all([api("GET", "/ads/" + encodeURIComponent(id)), api("GET", "/my/ads")]);
  } catch (error) {
    if ([400, 404].includes(error.status)) return refuse(t("Cette annonce n’existe pas."));
    return showFailure(status, error.message, editAd);
  }
  // /my/ads ne contient que les annonces du club : elle dit si celle-ci est à lui, et combien de joueurs ont postulé.
  const mine = myAds.find(item => item.id === ad.id);
  if (!mine) return refuse(t("Cette annonce n’existe pas dans ton club."));
  if (ad.closed_by_admin) return refuse(t("Cette annonce a été retirée par l’équipe de MercaSport."));

  // Le sport est affiché, mais bloqué : le serveur garde celui de l'annonce.
  const itsSport = layout.sports.filter(item => item.code === ad.sport_code);
  showForm(itsSport, ad.sport_code, data => api("PUT", "/ads/" + ad.id, data));
  sport_code.disabled = true;
  for (const name of ["position_code", "division", "foot", "team_kind", "title", "description"]) {
    form.elements[name].value = ad[name] ?? "";
  }
  explainEdit(ad, mine.total);
}

// Autour du formulaire, ce qui change quand on modifie une annonce au lieu d'en publier une.
function explainEdit(ad, applications) {
  const lines = [t("Le sport, la date de fin et la place dans la liste ne changent pas.")];
  if (applications) {
    lines.push(t("Tu as déjà reçu {applications}. Chaque joueur concerné verra que l’annonce a été modifiée.",
      { applications: plural(applications, "candidature") }));
  }
  byId("note").textContent = lines.join(" ");
  form.querySelector("[type=submit]").textContent = t("Enregistrer les changements");
  const cancel = byId("cancel");
  cancel.href = "offre.html?id=" + ad.id;
  cancel.hidden = false;
}
