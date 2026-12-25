// Le menu et le pied de page, écrits une seule fois pour tout le site.
// C'est aussi ici que le site se ferme aux visiteurs. Toutes les pages chargent ce fichier.
// Il attend la réponse du serveur : après lui, « account » et « sports » sont prêts.
import { api } from "./api.js";
import { button, byId, el, errorLine, readMember, remember, showFailure, TEAM_TABS } from "./ui.js";
import { t, tPosition, lang, translatePage, switchLanguage } from "./i18n.js";
import { startMagnets, slideTab, menuFrom } from "./motion.js";
import { showPreview } from "./preview.js";
import { siteLinks, FIXED_SPORTS } from "./search.js";
import { createSearch } from "./search-box.js";

translatePage();                                       // d'abord les textes de la page, puis le menu

// ----- La page ouverte, et la personne qui la regarde -----

const page = location.pathname.split("/").pop() || "index.html";
const query = new URLSearchParams(location.search);
const currentSport = page === "sport.html" ? query.get("sport") : null;

// Deux mots sur <html> disent ce que la page montre (base.css) :
// « member » : la personne est connectée ; « open », écrit dans le HTML : la page se lit sans compte.
const root = document.documentElement;
const known = root.classList.contains("member");       // le pari de js/lang.js, avant la réponse du serveur

// « let » : ces valeurs changent, et les pages qui les importent voient la nouvelle.
// Qui est connecté : null pour un visiteur, undefined pour une personne déjà venue, tant que le serveur n'a pas répondu.
export let account = known ? undefined : null;
// Le message, si le serveur n'a pas pu dire qui est connecté. Sinon, « account » vide veut bien dire « visiteur ».
export let accountError = null;
export let sports = [];
export let sportsError = null;                         // le message, si la liste des sports n'a pas pu arriver

// Bouton « Retour » : le navigateur peut ressortir une page telle qu'elle était avant la connexion ou la déconnexion.
addEventListener("pageshow", event => {
  if (event.persisted && readMember() !== root.classList.contains("member")) location.reload();
});

// L'adresse de cette page, pour y revenir après la connexion. L'espace équipe garde aussi son onglet (« #calendrier »).
// Un lien d'invitation a un secret après le « # » : il n'est jamais recopié ici (voir js/teams.js).
const teamTab = page === "equipes.html" && TEAM_TABS.includes(location.hash.slice(1)) ? location.hash : "";
const backHere = "?retour=" + encodeURIComponent(page + location.search + teamTab);

// ----- Le haut de page -----

function link(href, text, className) {
  const editing = page === "publier.html" && query.has("id");   // « Modifier l'annonce » n'est pas « Poster une offre »
  // Relu à chaque dessin : sur offres.html, on passe des favoris aux offres sans recharger la page.
  const favorites = new URLSearchParams(location.search).has("favoris");
  const current = href.split("?")[0] === page && href.includes("favoris=") === favorites && !editing;
  return el("a", { href, class: className, "aria-current": current ? "page" : null }, text);
}

let signingOut = false, logoutFailure;
async function logout() {
  if (signingOut) return;
  signingOut = true;
  logoutFailure?.remove();
  try {
    await api("POST", "/auth/logout");
    remember(false);
    location.href = "index.html";
  } catch (error) {
    signingOut = false;
    logoutFailure = drawNotice(error.message);
  }
}

// Les parties du haut de page qui dépendent du compte ou des sports : elles se remplissent quand on les connaît.
// Tout le monde voit le menu, même sans compte. Un visiteur qui ouvre une page fermée arrive sur l'entrée (closePage).
const menuSports = el("ul", { class: "menu-sports" });
const menuLinks = el("div", { class: "menu-links" }, el("span", { role: "status" }, t("Chargement…")));
const menuError = errorLine();
const accountLink = el("div", { class: "account-link" });
const actions = el("div", { class: "header-actions" }, link("offres.html", t("Voir les offres")));
const tabList = el("ul");
// Vide, donc caché, sauf pour un joueur ou un club.
const pageLinks = el("nav", { class: "header-pages", "aria-label": t("Mes pages") });
// La recherche : une loupe au bout des onglets sur ordinateur, un champ en haut du menu sur téléphone.
const small = matchMedia("(max-width: 56rem)");        // la même taille que dans base.css
const search = createSearch({ language: switchLanguage, logout }, small);

const logo = () => el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" });

function drawHeader() {
  const menu = el("div", { class: "menu", id: "menu" }, menuSports, menuLinks, menuError);
  const toggle = el("button", {
    type: "button", class: "button quiet menu-toggle", "aria-expanded": "false", "aria-controls": "menu",
    "aria-label": t("Menu principal"),
  }, el("span", { "aria-hidden": "true" }));
  menuFrom(toggle, menu);

  // Le drapeau est celui de la langue proposée. Son nom s'affiche au survol, et les lecteurs d'écran le lisent.
  const other = lang === "fr" ? "en" : "fr";
  const language = lang === "fr" ? "English" : "Français";
  const languageButton = el("button", {
    type: "button", class: "link-button language", onclick: switchLanguage,
    lang: other, title: language, "aria-label": language,
  }, el("img", { src: `img/drapeau-${other}.svg`, alt: "", width: "30", height: "20" }));

  const mainLine = el("nav", { class: "wrap header-inner", "aria-label": t("Menu principal") },
    el("div", { class: "header-brand" },
      el("div", { class: "menu-anchor" }, toggle, menu),
      el("a", { href: "index.html", class: "wordmark", "aria-label": "MercaSport" }, logo(), el("span", {}, "MercaSport"))),
    actions,
    el("div", { class: "header-account" }, languageButton, accountLink));
  const sportsLine = el("div", { class: "wrap header-sports" },
    el("nav", { class: "tabs", "aria-label": "Sports" }, tabList), pageLinks);
  byId("site-header").replaceChildren(mainLine, sportsLine);

  const placeSearch = () => (small.matches ? menu.prepend(search.form) : sportsLine.append(search.form));
  small.addEventListener("change", placeSearch);
  placeSearch();
}

// Une seule liste de liens (js/search.js) pour le bouton orange, le menu et la recherche, avec les droits du compte.
const navigation = () => siteLinks({
  account: accountError ? undefined : account, sports: menuSportList(), currentSport, keepReturn,
}, t);

// La liste du serveur, ou la liste fixe : pour un visiteur, ou si le serveur n'a pas répondu.
const menuSportList = () => (sports.length ? sports : FIXED_SPORTS.map(sport => ({ ...sport, label: t(sport.label) })));

// Le profil terminé, on revient où l'on était : la page est écrite dans le lien (« ?retour=offre.html?id=12 »).
// Un visiteur renvoyé d'une page fermée a déjà cette adresse : « Inscription » et « Connexion » la gardent.
const wanted = query.get("retour");
function keepReturn(href) {
  if (!account && wanted) return href + "?retour=" + encodeURIComponent(wanted);
  return ["offres.html", "offre.html", "sport.html"].includes(page) ? href + backHere : href;
}

// Les liens qui dépendent du compte : le bouton orange, les pages du joueur ou du club, « Profil » et le menu.
export function drawAccountLinks() {
  const links = navigation();
  search.update(links);
  const group = name => links.filter(item => item.slot === name);
  actions.replaceChildren(...group("main").map(item => link(item.href, item.label, "button")),
    ...group("offers").map(item => link(item.href, item.label)));
  pageLinks.replaceChildren(...links.filter(item => item.bar).map(item => link(item.href, item.label)));
  // « Se déconnecter » n'est dans la liste que si on est connecté. Il est à côté de « Profil » et dans le menu.
  const signOut = links.find(item => item.action === "logout");
  const logoutButton = style => button(signOut.label, logout, style);
  accountLink.replaceChildren(...group("account").map(item => link(item.href, item.label, "button quiet")),
    ...(signOut ? [logoutButton("button quiet")] : []));
  // « Inscription » est aussi dans le menu : sur un petit écran, elle ne tient pas en haut, à côté de « Connexion ».
  const signUp = account === null ? group("account")[0] : null;
  menuLinks.replaceChildren(...links.filter(item => item.slot === "menu" || item === signUp)
    .map(item => (item === signOut ? logoutButton("link-button") : link(item.href, item.label))));
  if (accountError) showFailure(menuError, accountError, () => location.reload());
  else menuError.hidden = true;
}

// Les sports : en onglets sous le menu, et dans le menu déroulant.
function drawTabs() {
  const sportLink = (sport, ...content) => el("li", {},
    el("a", {
      href: "sport.html?sport=" + sport.code,
      "data-sport": sport.code,                        // choisit les couleurs dans base.css
      "aria-current": sport.code === currentSport ? "page" : null,
    }, ...content));
  const list = menuSportList();
  tabList.replaceChildren(...list.map(sport => sportLink(sport, sport.label)));
  // Dans le menu, une chasuble sur la couleur du terrain : une tuile de l'accueil, en tout petit.
  const mark = () => el("span", { class: "sport-mark", "aria-hidden": "true" }, el("span", { class: "bib" }));
  menuSports.replaceChildren(...list.map(sport => sportLink(sport, mark(), sport.label)));
  slideTab(tabList);
}

// Un bandeau en haut de la page, quand il reste quelque chose à faire sur le compte.
function drawNotice(...content) {
  const notice = el("div", { class: "notice", role: "status" }, el("div", { class: "wrap" }, el("p", {}, ...content)));
  byId("main").prepend(notice);
  return notice;
}

// ----- La liste des sports -----

// Les noms des sports, postes et divisions viennent de la base : on les traduit ici, une fois pour toutes les pages.
const translateSports = list => list.map(sport => ({
  ...sport,
  label: t(sport.label),
  positions: sport.positions.map(position => ({ ...position, label: tPosition(sport.code, position.label) })),
  divisions: sport.divisions.map(division => ({ ...division, label: t(division.label) })),
}));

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
  search.update(navigation());
}

// Pour les pages qui ont besoin des sports (offres, publier, profil...) : lance « start » quand ils sont là.
// En cas de panne, l'explique dans « box », avec un bouton qui redemande la liste. Un choix vide n'aiderait personne.
export function whenSportsReady(box, start, message = t("Impossible de charger les sports.")) {
  if (!sportsError) {
    box.hidden = true;
    return start();
  }
  showFailure(box, `${message} ${sportsError}`, async () => {
    await loadSports();
    whenSportsReady(box, start, message);
  });
}

// ----- Le compte -----

// Le site est fermé aux visiteurs. Une page sans class="open" est fermée d'office : on ne peut pas en oublier une.
// Le serveur refuse aussi les données (requireLogin, dans backend/auth.js) : cacher une page ne suffirait pas.
function closePage() {
  if (accountError) {
    // Une panne n'est pas un refus : on ne demande pas de s'inscrire à quelqu'un qui a peut-être déjà un compte.
    const message = el("p", { role: "alert" });
    byId("main").replaceChildren(el("div", { class: "wrap section" }, message));
    showFailure(message, accountError, () => location.reload());
    root.classList.add("member");
  } else {
    // Déjà connecté ici un jour : la personne a un compte, elle va droit à la connexion. Sinon, à la page d'entrée.
    // Dans les deux cas, elle arrive ensuite sur la page qu'elle voulait ouvrir.
    location.replace((known ? "connexion.html" : "index.html") + backHere);
  }
  // Une promesse jamais finie : le script de la page, qui l'attend, ne démarre pas.
  return new Promise(() => {});
}

// À appeler en haut d'une page réservée à un rôle, ou qui a besoin d'un profil complet.
// Renvoie false, et ouvre une autre page, si la personne n'a rien à faire ici.
// Être connecté est déjà vérifié plus bas, pour toutes les pages.
export function requireAccount(role) {
  if (account.incomplete && !["mon-parcours.html", "profil.html"].includes(page)) {
    location.replace("mon-parcours.html" + backHere);
    return false;
  }
  if (role && account.role !== role) {
    location.replace("index.html");
    return false;
  }
  return true;
}

// Le profil vient d’être enregistré. Un souci de réseau ne doit pas faire croire
// que la sauvegarde a échoué. La page suivante relira aussi le compte.
export async function refreshAccount() {
  const updated = await api("GET", "/auth/me").catch(() => null);
  if (!updated) return;
  account = updated;
  drawAccountLinks();
}

// Une suppression de compte reste sur la page de confirmation, avec le menu d'un visiteur.
export function clearAccount() {
  account = null;
  remember(false);
  root.classList.remove("member");
  root.classList.add("open");
  drawAccountLinks();
  document.querySelectorAll(".notice").forEach(node => node.remove());
}

// Tant que le club n'est pas validé par un admin : ses annonces sont invisibles, il doit le savoir.
function drawClubNotice({ status, review_note }) {
  if (status === "pending") {
    drawNotice(t("On vérifie ton club. Tu peux déjà préparer tes annonces : elles seront visibles dès qu’il sera validé."));
  } else if (status !== "approved") {
    drawNotice(t("Ton club n’a pas été validé. Raison : {note} ", { note: review_note }),
      el("a", { href: "profil.html" }, t("Corrige sa fiche pour demander une nouvelle vérification")));
  }
}

// ----- Le pied de page -----

const footer = el("div", { class: "wrap footer-inner" },
  el("div", {},
    el("p", { class: "wordmark" }, logo(), "MercaSport"),
    el("p", {}, t("Le mercato du sport amateur."))),
  el("p", { class: "footer-links" },
    el("a", { href: "a-propos.html" }, t("Qui sommes-nous ?")),
    el("a", { href: "confidentialite.html" }, t("Confidentialité")),
    el("a", { href: "mentions-legales.html" }, t("Mentions légales"))));
byId("site-footer").append(footer);

// ----- Le démarrage -----

drawHeader();
if (!known) {                                          // un visiteur a son menu tout de suite, sans attendre le serveur
  drawTabs();
  drawAccountLinks();
}

// Promise.all lance les demandes en même temps, au lieu de l'une après l'autre.
// La liste des sports est réservée aux comptes : on ne la demande pas pour un visiteur.
const [me, , site] = await Promise.all([
  api("GET", "/auth/me").catch(error => { accountError = error.message; return null; }),
  known ? loadSports() : null,
  api("GET", "/site").catch(() => ({ demo: false, contact: "" })),
]);
account = me;
if (!accountError) {
  root.classList.toggle("member", Boolean(account));
  remember(Boolean(account));
}
if (account && !known) await loadSports();
drawAccountLinks();
startMagnets();
if (!account && !root.classList.contains("open")) await closePage();

if (account?.role === "club" && account.profile) drawClubNotice(account.profile);

// L'adresse de contact vient du serveur (backend/mail.js) : elle n'est écrite qu'à un seul endroit.
for (const contact of document.querySelectorAll("[data-contact]")) {
  contact.href = "mailto:" + site.contact;
  contact.textContent = site.contact;
}

// En démo seulement, prévenir que rien n'est réel.
if (site.demo) footer.append(el("p", {}, t("Site de démonstration : les clubs et les annonces sont fictifs.")));
showPreview(site, { account, page, drawNotice });
