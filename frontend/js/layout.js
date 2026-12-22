// Le menu et le pied de page, écrits une seule fois pour tout le site.
import { api } from "./api.js";
import { el, showFailure } from "./ui.js";
import { t, tMessage, tPosition, lang, translatePage, switchLanguage } from "./i18n.js";
import { startMagnets, slideTab, menuFrom, unfoldSearch } from "./motion.js";

translatePage();                                       // d'abord les textes de la page, puis le menu

const page = location.pathname.split("/").pop() || "index.html";
const currentSport = page === "sport.html" ? new URLSearchParams(location.search).get("sport") : null;

function link(href, text, className) {
  return el("a", { href, class: className, "aria-current": href.split("?")[0] === page ? "page" : null }, text);
}

async function logout() {
  await api("POST", "/auth/logout");
  location.href = "index.html";
}

// La loupe du menu : elle mène à la page des offres, avec les mots cherchés dans l'adresse.
function drawSearch() {
  const input = el("input", { type: "search", name: "q", placeholder: t("Club, mot-clé"), "aria-label": t("Rechercher une offre"), maxlength: 100 });
  const button = el("button", { type: "submit", "aria-label": t("Rechercher une offre") }, el("img", { src: "img/loupe.svg", alt: "" }));
  const form = el("form", { class: "menu-search", role: "search", action: "offres.html" }, button, input);
  unfoldSearch(form, button, input);
  return form;
}

// Le menu est dessiné en deux fois. D'abord, sans attendre le serveur : le logo, les liens fixes
// et le bouton de langue. Puis, quand on sait qui est connecté : les liens du compte et les onglets.
// Les places sont prévues dès le départ : rien ne bouge quand ils arrivent, et un visiteur déjà
// connecté ne voit jamais « Se connecter ».
const accountStart = el("span", { hidden: true });       // repère : les liens du compte se placent ici
// Le bouton est écrit dans l'autre langue, pour être compris de ceux qui en ont besoin.
const languageButton = el("button", { type: "button", class: "link-button push", lang: lang === "fr" ? "en" : "fr", onclick: switchLanguage },
  lang === "fr" ? "English" : "Français");
const tabList = el("ul", {});

function drawHeader() {
  const links = [link("offres.html", t("Toutes les offres"))];
  if (page !== "offres.html") links.push(drawSearch());  // la page des offres a déjà sa recherche
  const menu = el("nav", { class: "menu", id: "menu", "aria-label": t("Menu principal") }, ...links, accountStart, languageButton);
  const toggle = el("button", {
    type: "button", class: "button quiet menu-toggle", "aria-expanded": "false", "aria-controls": "menu",
  }, "Menu");
  menuFrom(toggle, menu);

  document.getElementById("site-header").replaceChildren(
    el("div", { class: "wrap header-inner" },
      // alt vide : le nom est écrit juste à côté, un lecteur d'écran ne le dit donc qu'une fois.
      el("a", { href: "index.html", class: "wordmark" }, el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" }), "MercaSport"),
      toggle, menu),
    el("nav", { class: "wrap tabs", "aria-label": "Sports" }, tabList));
}

// Une fois connecté, on revient où l'on était : la page de retour est écrite dans le lien (« ?retour=publier.html »).
function keepReturn(href) {
  if (["connexion.html", "inscription.html"].includes(page)) return href + location.search;
  if (["offres.html", "offre.html", "sport.html"].includes(page)) return `${href}?retour=${encodeURIComponent(page + location.search)}`;
  return href;
}

// Les liens du compte. Ceux de gauche se placent après la recherche ; ceux de droite avant le
// bouton de langue, qui reste au bout du menu.
function drawAccountLinks(account) {
  const left = [], right = [];
  if (!account) {
    right.push(link(keepReturn("connexion.html"), t("Se connecter")), link(keepReturn("inscription.html"), t("Créer un compte"), "button"));
  } else {
    if (account.role === "player") left.push(link("candidatures.html", t("Mes candidatures")));
    if (account.role === "club") left.push(link("club.html", t("Mes annonces")));
    if (account.role === "admin") left.push(link("admin.html", t("Administration")));
    left.push(link("profil.html", t("Mon profil")));
    right.push(el("button", { type: "button", class: "link-button", onclick: logout }, t("Se déconnecter")));
    if (account.role === "club" && page !== "club.html") right.push(link("publier.html", t("Publier une annonce"), "button"));
  }
  accountStart.after(...left);
  languageButton.before(...right);
  // « push » colle le groupe de droite au bord : il passe au premier lien de ce groupe.
  languageButton.classList.remove("push");
  right[0].classList.add("push");
}

// Les onglets. Un nouveau sport dans la base apparaît ici tout seul.
function drawTabs() {
  tabList.replaceChildren(...sports.map(sport => el("li", {},
    el("a", {
      href: "sport.html?sport=" + sport.code,
      "data-sport": sport.code,
      "aria-current": sport.code === currentSport ? "page" : null,
    }, sport.label))));
  if (sports.length) slideTab(tabList);
}

drawHeader();

const footer = el("div", { class: "wrap footer-inner" },
  el("div", {},
    el("p", { class: "wordmark" }, el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" }), "MercaSport"),
    el("p", {}, t("Le mercato du sport amateur."))),
  el("p", { class: "footer-links" },
    el("a", { href: "confidentialite.html" }, t("Confidentialité")),
    el("a", { href: "mentions-legales.html" }, t("Mentions légales"))));
document.getElementById("site-footer").append(footer);

// Les noms des sports, postes et divisions viennent de la base : on les traduit ici, une fois pour toutes les pages.
const translateSports = list => list.map(sport => ({
  ...sport,
  label: t(sport.label),
  positions: sport.positions.map(position => ({ ...position, label: tPosition(sport.code, position.label) })),
  divisions: sport.divisions.map(division => ({ ...division, label: t(division.label) })),
}));

// « let » : loadSports peut les remplacer, et les pages qui les importent voient la nouvelle valeur.
export let sports = [];
export let sportsError = null;                         // le message, si la liste des sports n'a pas pu arriver

// Demande la liste des sports, puis dessine les onglets. Une page peut la rappeler (bouton « Réessayer »).
// Une panne n'est pas une liste vide : dans ce cas, sportsError contient le message à afficher.
export async function loadSports() {
  try {
    sports = translateSports(await api("GET", "/sports"));
    sportsError = null;
  } catch (error) {
    sports = [];
    sportsError = error.message;
  }
  drawTabs();
  return sports;
}

// Pour les pages qui ont une liste de sports (offres, publier, profil) : lance « start » quand les sports sont là.
// En cas de panne, l'explique dans « box », avec un bouton qui redemande la liste. Un choix vide n'aiderait personne.
export function whenSportsReady(box, start) {
  if (!sportsError) {
    box.hidden = true;
    return start();
  }
  showFailure(box, `${t("Impossible de charger les sports.")} ${sportsError}`, async () => {
    await loadSports();
    whenSportsReady(box, start);
  });
}

// Le message, si le serveur n'a pas pu dire qui est connecté. Sinon, « account » vide veut bien dire « visiteur ».
export let accountError = null;

// Les pages attendent « account » (qui est connecté, null = visiteur) et « sports ».
// Promise.all lance les demandes en même temps, au lieu de l'une après l'autre.
const [me, , site] = await Promise.all([
  api("GET", "/auth/me").catch(error => { accountError = error.message; return null; }),
  loadSports(),
  api("GET", "/site").catch(() => ({ demo: false, contact: "" })),
]);
export const account = me;
drawAccountLinks(account);
startMagnets();

// Un bandeau en haut de chaque page, quand il reste quelque chose à faire sur le compte.
function drawNotice(...content) {
  document.getElementById("main").prepend(
    el("div", { class: "notice", role: "status" }, el("div", { class: "wrap" }, el("p", {}, ...content))));
}

// Tant que l'adresse e-mail n'est pas confirmée.
function drawEmailNotice() {
  const text = el("span", {}, account.role === "club"
    ? t("Confirme ton adresse e-mail pour pouvoir publier une annonce : ouvre le lien envoyé à {email}. ", { email: account.email })
    : t("Confirme ton adresse e-mail pour pouvoir postuler : ouvre le lien envoyé à {email}. ", { email: account.email }));
  const resend = el("button", {
    type: "button", class: "link-button",
    onclick: async () => {
      resend.disabled = true;
      try {
        text.textContent = tMessage((await api("POST", "/auth/send-verification")).message);
      } catch (error) {
        text.textContent = error.message;
      }
      resend.remove();
    },
  }, t("Renvoyer le lien"));
  drawNotice(text, resend);
}

// Tant que le club n'est pas validé par un admin : ses annonces sont invisibles, il doit le savoir.
function drawClubNotice({ status, review_note }) {
  if (status === "pending") {
    drawNotice(t("On vérifie ton club. Tu peux déjà préparer tes annonces : elles seront visibles dès qu’il sera validé."));
  } else {
    drawNotice(t("Ton club n’a pas été validé. Raison : {note} ", { note: review_note }),
      el("a", { href: "profil.html" }, t("Corrige sa fiche pour demander une nouvelle vérification")));
  }
}

if (account && !account.verified && page !== "verifier-email.html") drawEmailNotice();
else if (account?.role === "club" && account.profile.status !== "approved") drawClubNotice(account.profile);

// L'adresse de contact vient du serveur (backend/app.js) : elle n'est écrite qu'à un seul endroit.
document.querySelectorAll("[data-contact]").forEach(link => {
  link.href = "mailto:" + site.contact;
  link.textContent = site.contact;
});

// En démo seulement (« npm run demo ») : prévenir que rien n'est réel.
if (site.demo) footer.append(el("p", {}, t("Site de démonstration : les clubs et les annonces sont fictifs.")));

// À appeler en haut d'une page réservée : renvoie false et redirige si besoin.
export function requireAccount(role) {
  if (!account) location.replace(`connexion.html?retour=${encodeURIComponent(page)}`);
  else if (role && account.role !== role) location.replace("index.html");
  else return true;
  return false;
}
