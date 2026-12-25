// La page d'un club : sa présentation, ses sports et ses annonces ouvertes.
// Sans numéro dans l'adresse, un club voit sa propre page : c'est le lien « Voir ma page ».
import { api } from "./api.js";
import { t } from "./i18n.js";
import { account } from "./layout.js";
import { adRow, byId, el, plural, reportTool, showFailure } from "./ui.js";

const status = byId("status");
const ownId = account.role === "club" ? account.profile?.id : null;
const id = new URLSearchParams(location.search).get("id") ?? ownId ?? "";
const path = "/clubs/" + encodeURIComponent(id);

// Ce que le club doit savoir sur sa propre page, ou l'admin sur une page que les autres ne voient pas.
function showNote(club) {
  let lines;
  if (club.is_mine) {
    lines = [
      club.is_visible ? t("Les joueurs voient cette page quand ils ouvrent le nom de ton club.")
        : t("Les joueurs ne voient pas encore cette page."), " ",
      el("a", { href: "profil.html#description" },
        club.description ? t("Modifier ma présentation") : t("Écrire ma présentation")),
    ];
  } else if (!club.is_visible) {
    lines = [t("Page invisible : ce club n’est pas validé, ou son compte est bloqué.")];
  }
  if (lines) byId("club-note").replaceChildren(el("p", { class: "club-note" }, ...lines));
}

// La couleur du terrain et la chasuble du sport, comme dans le menu.
const sportItem = sport => el("li", {},
  el("span", { class: "sport-mark", "data-sport": sport.code, "aria-hidden": "true" }, el("span", { class: "bib" })),
  el("strong", {}, t(sport.label)),
  sport.open_ads ? el("span", {}, plural(sport.open_ads, "annonce")) : null);

function showSports(sports) {
  byId("club-sports").hidden = !sports.length;
  byId("club-sports").querySelector("ul").replaceChildren(...sports.map(sportItem));
}

function showAds(ads, sports) {
  byId("ads-title").textContent = ads.length > 1 ? t("{n} annonces ouvertes", { n: ads.length })
    : ads.length ? t("1 annonce ouverte") : t("Annonces ouvertes");
  // Un seul sport : inutile de l'écrire sur chaque ligne. Le nom et la ville du club sont déjà le titre de la page.
  const rows = ads.map(ad => adRow(ad, { showSport: sports.length > 1, showClub: false }));
  byId("club-ads").querySelector("ul").replaceChildren(...rows);
  byId("no-ads").hidden = ads.length > 0;
}

// En bas de page : le club retourne à ses annonces, un joueur peut le signaler.
function showTools(club) {
  if (club.is_mine) {
    byId("back").href = "club.html";
    byId("back").textContent = t("Retour à mes annonces");
  } else if (account.role !== "admin") {
    byId("report").replaceChildren(reportTool(path + "/reports",
      t("Signaler ce club"), t("Signalement envoyé. Merci, on va regarder ce club.")));
  }
}

async function showClub() {
  try {
    const club = await api("GET", path);
    // Tant que la page est invisible, ses annonces le sont aussi : le club les retrouve dans « Mes annonces ».
    const ads = club.is_visible ? await api("GET", path + "/ads") : [];
    document.title = `${club.name}, MercaSport`;
    byId("club-name").textContent = club.name;
    byId("club-city").textContent = club.city;
    byId("club-description").textContent = club.description;
    byId("club-description").hidden = !club.description;
    showNote(club);
    showSports(club.sports);
    byId("club-ads").hidden = !club.is_visible;
    showAds(ads, club.sports);
    showTools(club);
    status.hidden = true;
    byId("club").hidden = false;
  } catch (error) {
    if ([400, 404].includes(error.status)) status.textContent = t("Ce club n’existe pas.");
    else showFailure(status, error.message, showClub);
  }
}

showClub();
