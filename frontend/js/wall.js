// Le bloc « Crée ton compte ». Les annonces sont réservées aux personnes inscrites :
// il les remplace quand on n'est pas connecté. Le serveur les refuse aussi (backend/routes/ads.js).
import { accountError } from "./layout.js";
import { t } from "./i18n.js";
import { el, plural, showFailure } from "./ui.js";

// title : ce qu'on verra avec un compte. count : le nombre d'offres, si on le connaît.
// back : la page où revenir après l'inscription ou la connexion.
// tag : « h1 » quand la page n'a pas d'autre titre.
export function signUpWall(title, back, { count = 0, tag = "p" } = {}) {
  // Le serveur n'a pas pu dire qui est connecté : c'est une panne. Ne pas demander de créer un compte
  // à quelqu'un qui en a peut-être déjà un.
  if (accountError) {
    const failure = el("p", { role: "alert" });
    showFailure(failure, accountError, () => location.reload());
    return failure;
  }
  const query = "?retour=" + encodeURIComponent(back);
  return el("div", { class: "wall" },
    el(tag, { class: "wall-title" }, title),
    el("p", {}, count ? t("Il y a {offers} en ce moment. ", { offers: plural(count, "offre") }) : null,
      t("Pour lire les annonces et postuler, il faut un compte.")),
    el("div", { class: "actions" },
      el("a", { class: "button", href: "inscription.html" + query }, t("Créer un compte")),
      el("a", { class: "button quiet", href: "connexion.html" + query }, t("Se connecter"))));
}

// Le même bloc, à la place des « dernières annonces » de l'accueil et de la page d'un sport.
export function lockLatest(back, count) {
  document.getElementById("latest-status").hidden = true;
  document.querySelector(".section-head a").hidden = true;          // « Voir toutes les offres » mènerait au même blocage
  document.getElementById("latest").replaceWith(signUpWall(t("Crée ton compte pour voir les annonces"), back, { count }));
}
