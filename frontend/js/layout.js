// Le menu et le pied de page, écrits une seule fois pour tout le site. C'est aussi ici que le site se ferme aux visiteurs.
import { api } from "./api.js";
import { el, showFailure, readMember, remember } from "./ui.js";
import { t, tPosition, lang, translatePage, switchLanguage } from "./i18n.js";
import { startMagnets, slideTab, menuFrom } from "./motion.js";
import { siteLinks, FIXED_SPORTS } from "./search.js";
import { createSearch } from "./search-box.js";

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

// L'adresse de cette page, pour y revenir après la connexion. L'espace équipe garde aussi son onglet (« #calendrier »).
// Un lien d'invitation a un secret après le « # » : il n'est jamais recopié ici (voir js/teams.js).
const teamTab = page === "equipes.html" && /^#(effectif|invitations|calendrier|composition|groupe)$/.test(location.hash) ? location.hash : "";
const backHere = "?retour=" + encodeURIComponent(page + location.search + teamTab);

function link(href, text, className) {
  const here = new URLSearchParams(location.search);
  const editing = page === "publier.html" && here.has("id");     // « Modifier l'annonce » n'est pas « Poster une offre »
  const current = href.split("?")[0] === page && href.includes("favoris=") === here.has("favoris") && !editing;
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

// Tout le monde voit le menu, même sans compte. Pour un visiteur, un lien vers une page fermée mène à la page d'entrée (closePage).
const menuSports = el("ul", { class: "menu-sports" });
const menuLinks = el("div", { class: "menu-links" }, el("span", { role: "status" }, t("Chargement…")));
const menuError = el("p", { class: "form-error", role: "alert", hidden: true });
const accountLink = el("div", { class: "account-link" });
const actions = el("div", { class: "header-actions" }, link("offres.html", t("Voir les offres")));
const tabList = el("ul", {});
const pageLinks = el("nav", { class: "header-pages", "aria-label": t("Mes pages") });   // vide, donc caché, sauf pour un joueur ou un club
// La recherche : une loupe au bout des onglets sur ordinateur, un champ en haut du menu sur téléphone.
const small = matchMedia("(max-width: 56rem)");        // la même taille que dans base.css
const search = createSearch({ language: switchLanguage, logout }, small);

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
  const languageButton = el("button", { type: "button", class: "link-button language", onclick: switchLanguage,
    lang: other, title: language, "aria-label": language },
    el("img", { src: `img/drapeau-${other}.svg`, alt: "", width: "30", height: "20" }));
  const sportsLine = el("div", { class: "wrap header-sports" },
    el("nav", { class: "tabs", "aria-label": "Sports" }, tabList), pageLinks);
  document.getElementById("site-header").replaceChildren(
    el("nav", { class: "wrap header-inner", "aria-label": t("Menu principal") },
      el("div", { class: "header-brand" },
        el("div", { class: "menu-anchor" }, toggle, menu),
        el("a", { href: "index.html", class: "wordmark", "aria-label": "MercaSport" },
          el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" }), el("span", {}, "MercaSport"))),
      actions,
      el("div", { class: "header-account" }, languageButton, accountLink)),
    sportsLine);

  const placeSearch = () => (small.matches ? menu.prepend(search.form) : sportsLine.append(search.form));
  small.addEventListener("change", placeSearch);
  placeSearch();
}

// Une seule liste de liens (js/search.js) pour le bouton orange, le menu et la recherche, avec les droits du compte.
// Le profil terminé, on revient où l'on était : la page est écrite dans le lien (« ?retour=offre.html?id=12 »).
// Un visiteur renvoyé d'une page fermée a déjà cette adresse : « Inscription » et « Connexion » la gardent.
const wanted = new URLSearchParams(location.search).get("retour");
function keepReturn(href) {
  if (!account && wanted) return href + "?retour=" + encodeURIComponent(wanted);
  return ["offres.html", "offre.html", "sport.html"].includes(page) ? href + backHere : href;
}
// La liste du serveur, ou la liste fixe : pour un visiteur, ou si le serveur n'a pas répondu.
const menuSportList = () => (sports.length ? sports : FIXED_SPORTS.map(sport => ({ ...sport, label: t(sport.label) })));
const navigation = () => siteLinks({ account: accountError ? undefined : account, sports: menuSportList(), currentSport, keepReturn }, t);

export function drawAccountLinks() {
  const links = navigation();
  search.update(links);
  const group = name => links.filter(item => item.slot === name);
  actions.replaceChildren(...group("main").map(item => link(item.href, item.label, "button")),
    ...group("offers").map(item => link(item.href, item.label)));
  pageLinks.replaceChildren(...links.filter(item => item.bar).map(item => link(item.href, item.label)));
  // « Se déconnecter » n'est dans la liste que si on est connecté. Il est à côté de « Profil » et dans le menu.
  const signOut = links.find(item => item.action === "logout");
  const logoutButton = className => el("button", { type: "button", class: className, onclick: logout }, signOut.label);
  accountLink.replaceChildren(...group("account").map(item => link(item.href, item.label, "button quiet")),
    ...(signOut ? [logoutButton("button quiet")] : []));
  // « Inscription » est aussi dans le menu : sur un petit écran, elle ne tient pas en haut à côté de « Connexion » (base.css).
  const signUp = account === null ? group("account")[0] : null;
  menuLinks.replaceChildren(...links.filter(item => item.slot === "menu" || item === signUp)
    .map(item => item === signOut ? logoutButton("link-button") : link(item.href, item.label)));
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
  menuSports.replaceChildren(...list.map(sport =>
    sportLink(sport, el("span", { class: "sport-mark", "aria-hidden": "true" }, el("span", { class: "bib" })), sport.label)));
  slideTab(tabList);
}

const footer = el("div", { class: "wrap footer-inner" },
  el("div", {},
    el("p", { class: "wordmark" }, el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" }), "MercaSport"),
    el("p", {}, t("Le mercato du sport amateur."))),
  el("p", { class: "footer-links" },
    el("a", { href: "a-propos.html" }, t("Qui sommes-nous ?")),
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
  search.update(navigation());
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
// Qui est connecté : null pour un visiteur, undefined tant qu'on attend la réponse du serveur pour une personne déjà venue.
export let account = known ? undefined : null;
drawHeader();
if (!known) {                                          // un visiteur a son menu tout de suite, sans attendre le serveur
  drawTabs();
  drawAccountLinks();
}

// Les pages attendent « account » et « sports ».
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
    location.replace((known ? "connexion.html" : "index.html") + backHere);
  }
  return new Promise(() => {});                        // jamais finie : le script de la page, qui l'attend, ne démarre pas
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

// Un bandeau en haut de chaque page, quand il reste quelque chose à faire sur le compte.
function drawNotice(...content) {
  const notice = el("div", { class: "notice", role: "status" }, el("div", { class: "wrap" }, el("p", {}, ...content)));
  document.getElementById("main").prepend(notice);
  return notice;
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

// En démo seulement, prévenir que rien n'est réel.
if (site.demo) footer.append(el("p", {}, t("Site de démonstration : les clubs et les annonces sont fictifs.")));

// L'aperçu en ligne (backend/preview.js) : les comptes sont fictifs, et partagés par tous ceux qui ont le lien.
const privacyHint = t("Les messages sont conservés. Toute personne ayant le lien peut utiliser ces comptes. Utilise uniquement des données fictives.");
if (site.previewPersistent && account) {
  const coach = account.email === "joel@mercasport.example";
  const person = account.role === "club" ? t("Club") : coach ? t("Entraîneur") : t("Joueur");
  drawNotice(el("strong", {}, t("Démo partagée"), ", ", person, ". "),
    ...(coach ? [] : [el("a", { href: "messages.html" }, t("Messagerie privée")), ", "]),
    el("a", { href: "equipes.html#groupe" }, t("Discussion de groupe")),
    ["messages.html", "equipes.html", "candidatures.html", "club.html"].includes(page) ? ". " + privacyHint : null);
}

// L'aperçu partagé ne doit jamais demander de vrais identifiants.
if (site.preview && !account) {
  if (page === "connexion.html") {
    const form = document.getElementById("form");
    const choose = (label, user) => el("button", { type: "button", class: "button quiet", onclick: () => {
      form.elements.email.value = user + "@mercasport.example";
      form.elements.password.value = "mercasport";
      form.requestSubmit();
    } }, label);
    const hint = site.previewPersistent ? privacyHint : t("Démo partagée. Utilise uniquement des données fictives. Les essais sont temporaires.");
    form.before(el("p", {}, hint),
      ...(site.previewPersistent ? [el("p", {}, t("Pour tester le chat privé à deux, choisissez un joueur et un club sur deux appareils ou dans deux navigateurs distincts."))] : []),
      el("p", {}, choose(t("Essayer comme joueur"), "thomas"), " ",
        choose(t("Essayer comme entraîneur"), "joel"), " ", choose(t("Essayer comme club"), "reveil")));
  } else if (["inscription.html", "mot-de-passe-oublie.html"].includes(page)) {
    drawNotice(t("Aucun e-mail ne part de cette démo. "), link("connexion.html" + location.search, t("Essayer avec un compte fictif")));
  }
}

// À appeler en haut d'une page réservée à un rôle, ou qui a besoin d'un profil complet : renvoie false et redirige si besoin.
// Être connecté est déjà vérifié plus haut, pour toutes les pages.
export function requireAccount(role) {
  if (account.incomplete && !["mon-parcours.html", "profil.html"].includes(page)) {
    location.replace("mon-parcours.html" + backHere);
  } else if (role && account.role !== role) location.replace("index.html");
  else return true;
  return false;
}
