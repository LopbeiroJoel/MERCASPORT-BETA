// La page d'un sport : son terrain, ses postes et ses dernières annonces.
import { account, sports } from "./layout.js";
import { courtDrawing, placeStyle, COURTS } from "./courts.js";
import { t } from "./i18n.js";
import { el, bib, plural, showLatest } from "./ui.js";
import { tiltBubble } from "./motion.js";

const wanted = new URLSearchParams(location.search).get("sport");
const sport = sports.find(item => item.code === wanted);

if (sport) showSport();
else if (sports.length) location.replace("index.html");     // sport inconnu : retour à l'accueil
else document.getElementById("court-status").textContent = t("Impossible de charger ce sport. Recharge la page.");

async function showSport() {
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
  if (account && account.role !== "club") document.getElementById("club-call").hidden = true;

  // À la souris, une bulle montre les clubs qui cherchent ce poste.
  const ads = await showLatest("/ads?sport=" + sport.code);
  tiltBubble(document.getElementById("court-players"), link => {
    const wanted = ads.filter(ad => ad.position_code === link.dataset.position);
    if (!wanted.length) return [t("Aucune offre pour le moment")];
    const lines = wanted.slice(0, 3).map(ad => `${ad.division}, ${ad.club}, ${ad.city}`);
    return wanted.length > 3 ? [...lines, t("et {n} de plus", { n: wanted.length - 3 })] : lines;
  });
}
