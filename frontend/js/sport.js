// La page d'un sport : son terrain, ses postes et ses dernières annonces.
import { account, sports, sportsError, loadSports } from "./layout.js";
import { courtDrawing, placeStyle, COURTS } from "./courts.js";
import { t } from "./i18n.js";
import { api } from "./api.js";
import { el, bib, plural, showLatest, showFailure, teamLevel } from "./ui.js";
import { lockLatest } from "./wall.js";
import { tiltBubble } from "./motion.js";

const wanted = new URLSearchParams(location.search).get("sport");

// Une panne n'est pas un sport inconnu : dans le premier cas, on le dit, avec un bouton qui redemande la liste.
function start() {
  const sport = sports.find(item => item.code === wanted);
  if (sport) return showSport(sport);
  if (!sportsError) return location.replace("index.html");   // sport inconnu : retour à l'accueil
  showFailure(document.getElementById("court-status"), `${t("Impossible de charger ce sport.")} ${sportsError}`, async () => {
    await loadSports();
    start();
  });
}
start();

function showSport(sport) {
  document.title = `${sport.label}, MercaSport`;
  const hero = document.getElementById("sport-hero");
  hero.dataset.sport = sport.code;                          // choisit les couleurs dans base.css
  hero.classList.toggle("half", Boolean(COURTS[sport.code].half));

  // Deux dessins : le CSS montre l'horizontal sur ordinateur, le vertical sur téléphone.
  const [width, height] = COURTS[sport.code].size;
  const court = document.getElementById("court");
  court.style.setProperty("--ratio", `${width} / ${height}`);
  court.prepend(courtDrawing(sport.code), courtDrawing(sport.code, { turned: true }));

  document.getElementById("court-players").append(...sport.positions.map(({ code, label, open_ads }) =>
    el("li", { style: placeStyle(sport.code, code), class: open_ads ? null : "empty" },
      el("a", { href: `offres.html?sport=${sport.code}&position=${code}`, "data-position": code },
        bib(code, sport.code),
        el("span", { class: "label" }, label),
        el("span", {}, open_ads ? plural(open_ads, "offre") : t("aucune offre"))))));

  const name = sport.label.toLowerCase();
  document.getElementById("latest-title").textContent = t("Les dernières annonces de {sport}", { sport: name });
  document.getElementById("all-ads").href = "offres.html?sport=" + sport.code;
  document.getElementById("publish-link").href = "publier.html?sport=" + sport.code;
  document.getElementById("court-status").hidden = true;
  // Ce bloc ne parle qu'aux visiteurs : un club connecté a déjà « Publier une annonce » dans le menu.
  document.getElementById("club-call").hidden = Boolean(account);

  // Les annonces sont réservées aux personnes inscrites : un visiteur voit seulement combien il y en a à chaque poste.
  if (account) showLatest("/ads?sport=" + sport.code, { onShow: () => showBubble(sport) });
  else lockLatest("sport.html?sport=" + sport.code, sport.open_ads);
}

// À la souris, une bulle montre les clubs qui cherchent ce poste. Le serveur envoie les 3 dernières annonces
// de chaque poste ; le nombre total est déjà dans la liste des sports.
// La bulle est un plus : si ses annonces n'arrivent pas, le terrain marche sans elle.
async function showBubble(sport) {
  const ads = await api("GET", "/ads/by-position?sport=" + sport.code).catch(() => null);
  if (!ads) return;
  tiltBubble(document.getElementById("court-players"), link => {
    const { code, open_ads: total } = sport.positions.find(position => position.code === link.dataset.position);
    const lines = ads.filter(ad => ad.position_code === code).map(ad => `${teamLevel(ad)}, ${ad.club}, ${ad.city}`);
    if (!lines.length) return [t("Aucune offre pour le moment")];
    return total > lines.length ? [...lines, t("et {n} de plus", { n: total - lines.length })] : lines;
  });
}
