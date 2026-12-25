// La page d'un club : sa présentation, ses sports et ses annonces ouvertes.
// Sans numéro dans l'adresse, un club voit sa propre page : c'est le lien « Voir ma page ».
import { api } from "./api.js";
import { account } from "./layout.js";
import { t } from "./i18n.js";
import { el, adRow, plural, reportTool, showFailure } from "./ui.js";

const find = id => document.getElementById(id);
const status = find("status");
const ownId = account.role === "club" ? account.profile?.id : null;
const id = new URLSearchParams(location.search).get("id") ?? ownId ?? "";

// La couleur du terrain et la chasuble du sport, comme dans le menu.
const sportItem = sport => el("li", {},
  el("span", { class: "sport-mark", "data-sport": sport.code, "aria-hidden": "true" }, el("span", { class: "bib" })),
  el("strong", {}, t(sport.label)),
  sport.open_ads ? el("span", {}, plural(sport.open_ads, "annonce")) : null);

// Ce que le club doit savoir sur sa propre page, ou l'admin sur une page que les autres ne voient pas.
function showNote(club) {
  const lines = [];
  if (club.is_mine) {
    lines.push(club.is_visible
      ? t("Les joueurs voient cette page quand ils ouvrent le nom de ton club.")
      : t("Les joueurs ne voient pas encore cette page."));
    lines.push(" ", el("a", { href: "profil.html#description" },
      club.description ? t("Modifier ma présentation") : t("Écrire ma présentation")));
  } else if (!club.is_visible) {
    lines.push(t("Page invisible : ce club n’est pas validé, ou son compte est bloqué."));
  }
  if (lines.length) find("club-note").replaceChildren(el("p", { class: "club-note" }, ...lines));
}

function showAds(ads, sports) {
  const several = sports.length > 1;                   // un seul sport : inutile de l'écrire sur chaque ligne
  find("ads-title").textContent = ads.length > 1 ? t("{n} annonces ouvertes", { n: ads.length })
    : ads.length ? t("1 annonce ouverte") : t("Annonces ouvertes");
  // Le nom et la ville du club sont déjà le titre de la page.
  find("club-ads").querySelector("ul").replaceChildren(...ads.map(ad => adRow(ad, several, false)));
  find("no-ads").hidden = ads.length > 0;
}

async function showClub() {
  try {
    const path = "/clubs/" + encodeURIComponent(id);
    const club = await api("GET", path);
    // Tant que la page est invisible, ses annonces le sont aussi : le club les retrouve dans « Mes annonces ».
    const ads = club.is_visible ? await api("GET", path + "/ads") : [];
    document.title = `${club.name}, MercaSport`;
    find("club-name").textContent = club.name;
    find("club-city").textContent = club.city;
    find("club-description").textContent = club.description;
    find("club-description").hidden = !club.description;
    showNote(club);
    find("club-sports").hidden = !club.sports.length;
    find("club-sports").querySelector("ul").replaceChildren(...club.sports.map(sportItem));
    find("club-ads").hidden = !club.is_visible;
    showAds(ads, club.sports);
    if (club.is_mine) {
      find("back").href = "club.html";
      find("back").textContent = t("Retour à mes annonces");
    } else if (account.role !== "admin") {
      find("report").replaceChildren(reportTool(path + "/reports", t("Signaler ce club"), t("Signalement envoyé. Merci, on va regarder ce club.")));
    }
    status.hidden = true;
    find("club").hidden = false;
  } catch (error) {
    if ([400, 404].includes(error.status)) status.textContent = t("Ce club n’existe pas.");
    else showFailure(status, error.message, showClub);
  }
}

showClub();
