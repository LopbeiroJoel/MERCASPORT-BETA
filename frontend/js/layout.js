// Le menu et le pied de page, écrits une seule fois pour tout le site.
import { api } from "./api.js";
import { el } from "./ui.js";

const page = location.pathname.split("/").pop() || "index.html";
const currentSport = page === "sport.html" ? new URLSearchParams(location.search).get("sport") : null;

function link(href, text, className) {
  return el("a", { href, class: className, "aria-current": href === page ? "page" : null }, text);
}

async function logout() {
  await api("POST", "/auth/logout");
  location.href = "index.html";
}

function drawHeader(account) {
  const links = [link("offres.html", "Toutes les offres")];
  if (!account) {
    links.push(link("connexion.html", "Se connecter", "push"), link("inscription.html", "Créer un compte", "button"));
  } else {
    if (account.role === "player") links.push(link("candidatures.html", "Mes candidatures"));
    if (account.role === "club") links.push(link("club.html", "Mes annonces"));
    links.push(link("profil.html", "Mon profil"));
    links.push(el("button", { type: "button", class: "link-button push", onclick: logout }, "Se déconnecter"));
    if (account.role === "club" && page !== "club.html") links.push(link("publier.html", "Publier une annonce", "button"));
  }

  const menu = el("nav", { class: "menu", id: "menu", "aria-label": "Menu principal" }, ...links);
  const toggle = el("button", {
    type: "button", class: "button quiet menu-toggle", "aria-expanded": "false", "aria-controls": "menu",
    onclick: () => toggle.setAttribute("aria-expanded", String(menu.classList.toggle("open"))),
  }, "Menu");

  document.getElementById("site-header").replaceChildren(
    el("div", { class: "wrap header-inner" }, el("a", { href: "index.html", class: "wordmark" }, "MercaSport"), toggle, menu),
    drawTabs());
}

// Les onglets. Un nouveau sport dans la base apparaît ici tout seul.
function drawTabs() {
  return el("nav", { class: "wrap tabs", "aria-label": "Sports" },
    el("ul", {}, ...sports.map(sport => el("li", {},
      el("a", {
        href: "sport.html?sport=" + sport.code,
        "data-sport": sport.code,
        "aria-current": sport.code === currentSport ? "page" : null,
      }, sport.label)))));
}

const footer = el("div", { class: "wrap footer-inner" }, el("p", {}, "MercaSport, le mercato du sport amateur."));
document.getElementById("site-footer").append(footer);

// Les pages attendent « account » (qui est connecté, null = visiteur) et « sports ».
// Promise.all lance les demandes en même temps, au lieu de l'une après l'autre.
const [me, allSports, site] = await Promise.all([
  api("GET", "/auth/me").catch(() => null),
  api("GET", "/sports").catch(() => []),
  api("GET", "/site").catch(() => ({ demo: false })),
]);
export const account = me;
export const sports = allSports;
drawHeader(account);

// En démo seulement (« npm run demo ») : prévenir que rien n'est réel.
if (site.demo) footer.append(el("p", {}, "Site de démonstration : les clubs et les annonces sont fictifs."));

// À appeler en haut d'une page réservée : renvoie false et redirige si besoin.
export function requireAccount(role) {
  if (!account) location.replace(`connexion.html?retour=${encodeURIComponent(page)}`);
  else if (role && account.role !== role) location.replace("index.html");
  else return true;
  return false;
}
