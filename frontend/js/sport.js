// La page d'un sport : son terrain, ses postes et ses dernières annonces.
import { api } from "./api.js";
import { courtDrawing, placeStyle, COURTS } from "./courts.js";
import { t } from "./i18n.js";
import { sports, whenSportsReady } from "./layout.js";
import { tiltBubble } from "./motion.js";
import { bib, byId, el, plural, showLatest, teamLevel } from "./ui.js";

// Une panne n'est pas un sport inconnu : dans le premier cas, whenSportsReady le dit, avec un bouton qui redemande la liste.
whenSportsReady(byId("court-status"), () => {
  const wanted = new URLSearchParams(location.search).get("sport");
  const sport = sports.find(item => item.code === wanted);
  if (sport) showSport(sport);
  else location.replace("index.html");
}, t("Impossible de charger ce sport."));

function showSport(sport) {
  document.title = `${sport.label}, MercaSport`;
  drawCourt(sport);
  byId("latest-title").textContent = t("Les dernières annonces de {sport}", { sport: sport.label.toLowerCase() });
  byId("all-ads").href = "offres.html?sport=" + sport.code;
  showLatest("/ads?sport=" + sport.code, { onShow: () => showBubble(sport) });
}

// Le terrain, avec un lien par poste vers ses annonces.
function drawCourt({ code: sport, positions }) {
  const { half, size: [width, height] } = COURTS[sport];
  const hero = byId("sport-hero");
  hero.dataset.sport = sport;                          // choisit les couleurs dans base.css
  hero.classList.toggle("half", Boolean(half));

  // Deux dessins : le CSS montre l'horizontal sur ordinateur, le vertical sur téléphone.
  const court = byId("court");
  court.style.setProperty("--ratio", `${width} / ${height}`);
  court.prepend(courtDrawing(sport), courtDrawing(sport, { turned: true }));

  byId("court-players").append(...positions.map(({ code, label, open_ads }) =>
    el("li", { style: placeStyle(sport, code), class: open_ads ? null : "empty" },
      el("a", { href: `offres.html?sport=${sport}&position=${code}`, "data-position": code },
        bib(code, sport),
        el("span", { class: "label" }, label),
        el("span", {}, open_ads ? plural(open_ads, "offre") : t("aucune offre"))))));
}

// À la souris, une bulle montre les clubs qui cherchent ce poste. Le serveur envoie les 3 dernières annonces
// de chaque poste ; le nombre total est déjà dans la liste des sports.
// La bulle est un plus : si ses annonces n'arrivent pas, le terrain marche sans elle.
async function showBubble(sport) {
  const ads = await api("GET", "/ads/by-position?sport=" + sport.code).catch(() => null);
  if (!ads) return;
  tiltBubble(byId("court-players"), link => {
    const { code, open_ads: total } = sport.positions.find(position => position.code === link.dataset.position);
    const lines = ads.filter(ad => ad.position_code === code).map(ad => `${teamLevel(ad)}, ${ad.club}, ${ad.city}`);
    if (!lines.length) return [t("Aucune offre pour le moment")];
    return total > lines.length ? [...lines, t("et {n} de plus", { n: total - lines.length })] : lines;
  });
}
