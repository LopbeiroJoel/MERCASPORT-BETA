// Le menu et le pied de page, écrits une seule fois pour tout le site.
import { api } from "./api.js";
import { el, showFailure } from "./ui.js";
import { t, tPosition, lang, translatePage, switchLanguage } from "./i18n.js";
import { startMagnets, slideTab, menuFrom, unfoldSearch } from "./motion.js";

translatePage();                                       // d'abord les textes de la page, puis le menu

const page = location.pathname.split("/").pop() || "index.html";
const currentSport = page === "sport.html" ? new URLSearchParams(location.search).get("sport") : null;

function link(href, text, className) {
  const current = href.split("?")[0] === page && href.includes("favoris=") === new URLSearchParams(location.search).has("favoris");
  return el("a", { href, class: className, "aria-current": current ? "page" : null }, text);
}

async function logout(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api("POST", "/auth/logout");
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

// Le logo, la recherche, les offres et le choix de langue fonctionnent sans attendre la session.
const menuLinks = el("div", { class: "menu-links" }, el("span", { role: "status" }, t("Chargement…")));
const menuError = el("p", { class: "form-error", role: "alert", hidden: true });
const accountLink = el("div", { class: "account-link" });
const offersLink = link("offres.html", t("Voir les offres"));
const actions = el("div", { class: "header-actions" }, offersLink);
const tabList = el("ul", {});

function drawHeader() {
  const menu = el("div", { class: "menu", id: "menu" },
    menuLinks, page !== "offres.html" ? drawSearch() : null, menuError);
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
        el("div", { class: "menu-anchor" }, toggle, menu),
        el("a", { href: "index.html", class: "wordmark", "aria-label": "MercaSport" },
          el("img", { src: "img/logo.svg", alt: "", width: "36", height: "36" }), el("span", {}, "MercaSport"))),
      actions,
      el("div", { class: "header-account" }, languageButton, accountLink)),
    el("nav", { class: "wrap tabs", "aria-label": "Sports" }, tabList));
}

// Une fois connecté, on revient où l'on était : la page de retour est écrite dans le lien (« ?retour=publier.html »).
function keepReturn(href) {
  if (["connexion.html", "inscription.html"].includes(page)) return href + location.search;
  if (["offres.html", "offre.html", "sport.html", "publier.html"].includes(page)) return `${href}?retour=${encodeURIComponent(page + location.search)}`;
  return href;
}

// Une seule action principale pour chaque rôle : un joueur peut suivre ses candidatures,
// un club peut publier. L'API contrôle ces droits à chaque demande.
function drawAccountLinks(account) {
  if (accountError) {
    showFailure(menuError, accountError, () => location.reload());
    menuLinks.replaceChildren();
    return;
  }
  const links = [];
  const sport = currentSport ? "?sport=" + encodeURIComponent(currentSport) : "";
  let primary = link("publier.html" + sport, t("Poster une offre"), "button");
  if (!account) {
    accountLink.replaceChildren(link(keepReturn("inscription.html"), t("Inscription"), "button quiet"));
    links.push(link(keepReturn("connexion.html"), t("Se connecter")));
  } else {
    accountLink.replaceChildren(link("profil.html", t("Profil"), "button quiet"));
    if (account.incomplete) {
      primary = link(keepReturn("mon-parcours.html"), t("Terminer mon profil"), "button");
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
  }
  actions.replaceChildren(primary, offersLink);
  menuLinks.replaceChildren(...links);
  menuError.hidden = true;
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
export let account = me;
drawAccountLinks(account);
startMagnets();

// Le profil vient d’être enregistré. Un souci de réseau ne doit pas faire croire
// que la sauvegarde a échoué. La page suivante relira aussi le compte.
export async function refreshAccount() {
  const updated = await api("GET", "/auth/me").catch(() => null);
  if (!updated) return;
  account = updated;
  drawAccountLinks(account);
}

// Une suppression de compte reste sur la page de confirmation, avec un menu de visiteur.
export function clearAccount() {
  account = null;
  drawAccountLinks(account);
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

// L'aperçu partagé ne doit jamais demander de vrais identifiants.
if (site.preview && !account) {
  if (page === "connexion.html") {
    const form = document.getElementById("form");
    const choose = (label, user) => el("button", { type: "button", class: "button quiet", onclick: () => {
      form.elements.email.value = user + "@mercasport.example";
      form.elements.password.value = "mercasport";
      form.requestSubmit();
    } }, label);
    form.before(el("p", {}, t("Démo partagée. Utilise uniquement des données fictives. Les essais sont temporaires.")),
      el("p", {}, choose(t("Essayer comme joueur"), "thomas"), " ", choose(t("Essayer comme club"), "reveil")));
  } else if (["inscription.html", "mot-de-passe-oublie.html"].includes(page)) {
    drawNotice(t("Aucun e-mail ne part de cette démo. "), link(keepReturn("connexion.html"), t("Essayer avec un compte fictif")));
  }
}

// À appeler en haut d'une page réservée : renvoie false et redirige si besoin.
export function requireAccount(role) {
  const query = "?retour=" + encodeURIComponent(page + location.search);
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
