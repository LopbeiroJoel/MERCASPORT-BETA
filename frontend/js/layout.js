// Le menu et le pied de page, écrits une seule fois pour tout le site.
import { api } from "./api.js";
import { el, showFailure } from "./ui.js";
import { t, tPosition, lang, translatePage, switchLanguage } from "./i18n.js";
import { startMagnets, slideTab, menuFrom } from "./motion.js";
import { siteLinks } from "./search.js";
import { createSearch } from "./search-box.js";

translatePage();                                       // d'abord les textes de la page, puis le menu

const page = location.pathname.split("/").pop() || "index.html";
const currentSport = page === "sport.html" ? new URLSearchParams(location.search).get("sport") : null;

function link(href, text, className) {
  const current = href.split("?")[0] === page && href.includes("favoris=") === new URLSearchParams(location.search).has("favoris");
  return el("a", { href, class: className, "aria-current": current ? "page" : null }, text);
}

let signingOut = false;
async function logout() {
  if (signingOut) return;
  signingOut = true;
  try {
    await api("POST", "/auth/logout");
    location.href = "index.html";
  } catch (error) {
    signingOut = false;
    drawNotice(error.message);
  }
}

// Le logo, la recherche, les offres et le choix de langue fonctionnent sans attendre la session.
const menuLinks = el("div", { class: "menu-links" });
const menuError = el("p", { class: "form-error", role: "alert", hidden: true });
const accountLink = el("div", { class: "header-account account-link" });
const actions = el("div", { class: "header-actions" });
const search = createSearch({ language: switchLanguage, logout });
const tabList = el("ul", {});

function drawHeader() {
  const menu = el("div", { class: "menu", id: "menu" }, menuLinks, menuError);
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
      el("div", { class: "menu-anchor" }, toggle, menu),
      actions, accountLink, languageButton,
      el("div", { class: "header-brand" },
        el("a", { href: "index.html", class: "wordmark", "aria-label": "MercaSport" },
          el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" }), el("span", {}, "MercaSport")),
        search.form)),
    el("nav", { class: "wrap tabs", "aria-label": "Sports" }, tabList));
}

// Une fois connecté, on revient où l'on était : la page de retour est écrite dans le lien (« ?retour=publier.html »).
function keepReturn(href) {
  if (["connexion.html", "inscription.html"].includes(page)) return href + location.search;
  if (["offres.html", "offre.html", "sport.html", "publier.html"].includes(page)) return `${href}?retour=${encodeURIComponent(page + location.search)}`;
  return href;
}

// Les deux groupes de liens du haut restent réservés aux offres et au compte.
// Les autres rubriques sont dans le menu et la recherche, avec les mêmes droits.
function navigation() {
  return siteLinks({ account: accountError ? undefined : account, sports, currentSport, keepReturn }, t);
}

function drawAccountLinks() {
  const links = navigation();
  const group = name => links.filter(item => item.slot === name);
  const offers = group("offers");
  actions.replaceChildren(...offers.map((item, index) => link(item.href, item.label, index === 0 ? "button" : null)));
  accountLink.replaceChildren(...group("account").map((item, index) => link(item.href, item.label, index === 0 ? "button quiet" : null)));
  menuLinks.replaceChildren(...group("menu").map(item => item.action === "logout"
    ? el("button", { type: "button", class: "link-button", onclick: logout }, item.label)
    : link(item.href, item.label)));
  search.update(links);
  if (accountError) {
    showFailure(menuError, accountError, () => location.reload());
  } else {
    menuError.hidden = true;
  }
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
export let account;
drawHeader();
drawAccountLinks();

// Les pages attendent « account » (qui est connecté, null = visiteur) et « sports ».
// Promise.all lance les demandes en même temps, au lieu de l'une après l'autre.
const [me, , site] = await Promise.all([
  api("GET", "/auth/me").catch(error => { accountError = error.message; return null; }),
  loadSports(),
  api("GET", "/site").catch(() => ({ demo: false, contact: "" })),
]);
account = me;
drawAccountLinks();
startMagnets();

// Le profil vient d’être enregistré. Un souci de réseau ne doit pas faire croire
// que la sauvegarde a échoué. La page suivante relira aussi le compte.
export async function refreshAccount() {
  const updated = await api("GET", "/auth/me").catch(() => null);
  if (!updated) return;
  account = updated;
  drawAccountLinks();
}

// Une suppression de compte reste sur la page de confirmation, avec un menu de visiteur.
export function clearAccount() {
  account = null;
  drawAccountLinks();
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

// En démo seulement, prévenir que rien n'est réel.
if (site.demo) footer.append(el("p", {}, t("Site de démonstration : les clubs et les annonces sont fictifs.")));

// Les rôles de démonstration sont partagés par les visiteurs du même aperçu.
const privacyHint = t("Les messages sont conservés. Toute personne ayant le lien peut utiliser ces comptes. Utilise uniquement des données fictives.");
if (site.previewPersistent && account) {
  const coach = account.email === "joel@mercasport.example";
  const person = account.role === "club" ? t("Club") : coach ? t("Entraîneur") : t("Joueur");
  drawNotice(el("strong", {}, t("Démo partagée"), " · ", person), " — ",
    coach ? null : el("a", { href: "messages.html" }, t("Messagerie privée")),
    coach ? null : " · ", el("a", { href: "equipes.html#groupe" }, t("Discussion de groupe")),
    ["messages.html", "equipes.html", "candidatures.html", "club.html"].includes(page) ? " " + privacyHint : null);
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
    drawNotice(t("Aucun e-mail ne part de cette démo. "), link(keepReturn("connexion.html"), t("Essayer avec un compte fictif")));
  }
}

// À appeler en haut d'une page réservée : renvoie false et redirige si besoin.
export function requireAccount(role) {
  const tab = page === "equipes.html" && /^#(effectif|invitations|calendrier|composition|groupe)$/.test(location.hash)
    ? location.hash : "";
  const query = "?retour=" + encodeURIComponent(page + location.search + tab);
  if (accountError) {
    const error = el("p", { role: "alert" });
    document.getElementById("main").replaceChildren(el("div", { class: "wrap section" }, error));
    showFailure(error, accountError, () => location.reload());
  } else if (!account) location.replace("connexion.html" + query);
  else if (account.incomplete && !["mon-parcours.html", "profil.html"].includes(page)) location.replace("mon-parcours.html" + query);
  else if (role && account.role !== role) location.replace("index.html");
  else return true;
  return false;
}
