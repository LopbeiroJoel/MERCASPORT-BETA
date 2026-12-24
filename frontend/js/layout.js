// Le menu et le pied de page, écrits une seule fois pour tout le site. C'est aussi ici que le site se ferme aux visiteurs.
import { api } from "./api.js";
import { el, showFailure, readMember, remember } from "./ui.js";
import { t, tPosition, lang, translatePage, switchLanguage } from "./i18n.js";
import { startMagnets, slideTab, menuFrom, unfoldSearch } from "./motion.js";

translatePage();                                       // d'abord les textes de la page, puis le menu

const page = location.pathname.split("/").pop() || "index.html";
// Deux mots sur <html> disent ce que la page montre (base.css) :
// « member » : la personne est connectée ; « open », écrit dans le HTML : la page se lit sans compte.
const root = document.documentElement;
const known = root.classList.contains("member");       // le pari de js/lang.js, avant la réponse du serveur

// Bouton « Retour » : le navigateur peut ressortir une page telle qu'elle était avant la connexion ou la déconnexion.
addEventListener("pageshow", event => {
  if (event.persisted && readMember() !== root.classList.contains("member")) location.reload();
});
const currentSport = page === "sport.html" ? new URLSearchParams(location.search).get("sport") : null;

function link(href, text, className) {
  const here = new URLSearchParams(location.search);
  const editing = page === "publier.html" && here.has("id");     // « Modifier l'annonce » n'est pas « Poster une offre »
  const current = href.split("?")[0] === page && href.includes("favoris=") === here.has("favoris") && !editing;
  return el("a", { href, class: className, "aria-current": current ? "page" : null }, text);
}

async function logout(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api("POST", "/auth/logout");
    remember(false);
    location.href = "index.html";
  } catch (error) {
    button.disabled = false;
    menuError.textContent = error.message;
    menuError.hidden = false;
  }
}

// La loupe du menu : elle mène à la page des offres, avec les mots cherchés dans l'adresse.
function drawSearch() {
  const input = el("input", { type: "search", name: "q", placeholder: t("Club, mot-clé"), "aria-label": t("Rechercher une offre"), maxlength: 100 });
  const button = el("button", { type: "submit", "aria-label": t("Rechercher une offre") }, el("img", { src: "img/loupe.svg", alt: "" }));
  const form = el("form", { class: "menu-search", role: "search", action: "offres.html" }, button, input);
  unfoldSearch(form, button, input);
  return form;
}

// Un visiteur n'a que le logo et le choix de langue : le reste porte la classe « members-only ».
const menuSports = el("ul", { class: "menu-sports" });
const menuLinks = el("div", { class: "menu-links" }, el("span", { role: "status" }, t("Chargement…")));
const menuError = el("p", { class: "form-error", role: "alert", hidden: true });
const accountLink = el("div", { class: "account-link members-only" });
const offersLink = link("offres.html", t("Voir les offres"));
const actions = el("div", { class: "header-actions members-only" }, offersLink);
const tabList = el("ul", {});

function drawHeader() {
  const menu = el("div", { class: "menu", id: "menu" },
    menuSports, menuLinks, page !== "offres.html" ? drawSearch() : null, menuError);
  const toggle = el("button", {
    type: "button", class: "button quiet menu-toggle", "aria-expanded": "false", "aria-controls": "menu",
    "aria-label": t("Menu principal"),
  }, el("span", { "aria-hidden": "true" }));
  menuFrom(toggle, menu);

  // Le bouton est écrit dans la langue proposée.
  const language = lang === "fr" ? "English" : "Français";
  const languageButton = el("button", { type: "button", class: "link-button language", onclick: switchLanguage,
    lang: lang === "fr" ? "en" : "fr", "aria-label": language },
    el("span", {}, language), el("span", { class: "short" }, lang === "fr" ? "EN" : "FR"));
  document.getElementById("site-header").replaceChildren(
    el("nav", { class: "wrap header-inner", "aria-label": t("Menu principal") },
      el("div", { class: "header-brand" },
        el("div", { class: "menu-anchor members-only" }, toggle, menu),
        el("a", { href: "index.html", class: "wordmark", "aria-label": "MercaSport" },
          el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" }), el("span", {}, "MercaSport"))),
      actions,
      el("div", { class: "header-account" }, languageButton, accountLink)),
    el("nav", { class: "wrap tabs members-only", "aria-label": "Sports" }, tabList));
}

// Une seule action principale pour chaque rôle : un joueur peut suivre ses candidatures,
// un club peut publier. L'API contrôle ces droits à chaque demande.
function drawAccountLinks(account) {
  if (accountError) {
    showFailure(menuError, accountError, () => location.reload());
    menuLinks.replaceChildren();
    return;
  }
  if (!account) return;                                // un visiteur n'a pas de menu
  const links = [];
  const sport = currentSport ? "?sport=" + encodeURIComponent(currentSport) : "";
  let primary = link("publier.html" + sport, t("Poster une offre"), "button");
  accountLink.replaceChildren(link("profil.html", t("Profil"), "button quiet"));
  if (account.incomplete) {
    // Le profil terminé, on revient où l'on était : la page est écrite dans le lien (« ?retour=offre.html?id=12 »).
    const back = ["offres.html", "offre.html", "sport.html"].includes(page) ? "?retour=" + encodeURIComponent(page + location.search) : "";
    primary = link("mon-parcours.html" + back, t("Terminer mon profil"), "button");
  } else if (account.role === "player") {
    primary = link("candidatures.html", t("Mes candidatures"), "button");
    links.push(link("mon-parcours.html", t("Mon CV sportif")));
  } else if (account.role === "admin") {
    primary = link("admin.html", t("Administration"), "button");
  } else if (account.role === "club") {
    links.push(link("club.html", t("Mes annonces")));
  }
  links.push(link("offres.html?favoris=1", t("Mes favoris")),
    el("button", { type: "button", class: "link-button", onclick: logout }, t("Se déconnecter")));
  actions.replaceChildren(primary, offersLink);
  menuLinks.replaceChildren(...links);
  menuError.hidden = true;
}

// Les sports : en onglets sous le menu, et dans le menu déroulant. Un nouveau sport dans la base apparaît ici tout seul.
function drawTabs() {
  const sportLink = (sport, ...content) => el("li", {},
    el("a", {
      href: "sport.html?sport=" + sport.code,
      "data-sport": sport.code,                        // choisit les couleurs dans base.css
      "aria-current": sport.code === currentSport ? "page" : null,
    }, ...content));
  tabList.replaceChildren(...sports.map(sport => sportLink(sport, sport.label)));
  // Dans le menu, une chasuble sur la couleur du terrain : une tuile de l'accueil, en tout petit.
  menuSports.replaceChildren(...sports.map(sport =>
    sportLink(sport, el("span", { class: "sport-mark", "aria-hidden": "true" }, el("span", { class: "bib" })), sport.label)));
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
// La liste des sports est réservée aux comptes : on ne la demande pas pour un visiteur.
const [me, , site] = await Promise.all([
  api("GET", "/auth/me").catch(error => { accountError = error.message; return null; }),
  known ? loadSports() : null,
  api("GET", "/site").catch(() => ({ demo: false, contact: "" })),
]);
export let account = me;
if (!accountError) {
  root.classList.toggle("member", Boolean(account));
  remember(Boolean(account));
}
if (account && !known) await loadSports();
drawAccountLinks(account);
startMagnets();
if (!account && !root.classList.contains("open")) await closePage();

// Le site est fermé aux visiteurs. Une page sans class="open" est fermée d'office : on ne peut pas en oublier une.
// Le serveur refuse aussi les données (requireLogin, dans backend/auth.js) : cacher une page ne suffirait pas.
function closePage() {
  if (accountError) {
    // Une panne n'est pas un refus : on ne demande pas de s'inscrire à quelqu'un qui a peut-être déjà un compte.
    const message = el("p", { role: "alert" });
    document.getElementById("main").replaceChildren(el("div", { class: "wrap section" }, message));
    showFailure(message, accountError, () => location.reload());
    root.classList.add("member");
  } else {
    // Déjà connecté ici un jour : la personne a un compte, elle va tout droit à la connexion. Sinon, à la page d'entrée.
    // Dans les deux cas, elle arrive ensuite sur la page qu'elle voulait ouvrir.
    location.replace(`${known ? "connexion" : "index"}.html?retour=${encodeURIComponent(page + location.search)}`);
  }
  return new Promise(() => {});                        // jamais finie : le script de la page, qui l'attend, ne démarre pas
}

// Le profil vient d’être enregistré. Un souci de réseau ne doit pas faire croire
// que la sauvegarde a échoué. La page suivante relira aussi le compte.
export async function refreshAccount() {
  const updated = await api("GET", "/auth/me").catch(() => null);
  if (!updated) return;
  account = updated;
  drawAccountLinks(account);
}

// Une suppression de compte reste sur la page de confirmation, avec le menu d'un visiteur.
export function clearAccount() {
  account = null;
  remember(false);
  root.classList.remove("member");
  root.classList.add("open");
  document.querySelectorAll(".notice").forEach(node => node.remove());
}

// Un bandeau en haut de chaque page, quand il reste quelque chose à faire sur le compte.
function drawNotice(...content) {
  document.getElementById("main").prepend(
    el("div", { class: "notice", role: "status" }, el("div", { class: "wrap" }, el("p", {}, ...content))));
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

if (account?.role === "club" && account.profile && account.profile.status !== "approved") drawClubNotice(account.profile);

// L'adresse de contact vient du serveur (backend/app.js) : elle n'est écrite qu'à un seul endroit.
document.querySelectorAll("[data-contact]").forEach(link => {
  link.href = "mailto:" + site.contact;
  link.textContent = site.contact;
});

// En démo seulement (« npm run demo ») : prévenir que rien n'est réel.
if (site.demo) footer.append(el("p", {}, t("Site de démonstration : les clubs et les annonces sont fictifs.")));

// À appeler en haut d'une page réservée à un rôle, ou qui a besoin d'un profil complet : renvoie false et redirige si besoin.
// Être connecté est déjà vérifié plus haut, pour toutes les pages.
export function requireAccount(role) {
  if (account.incomplete && !["mon-parcours.html", "profil.html"].includes(page)) {
    location.replace("mon-parcours.html?retour=" + encodeURIComponent(page + location.search));
  } else if (role && account.role !== role) location.replace("index.html");
  else return true;
  return false;
}
