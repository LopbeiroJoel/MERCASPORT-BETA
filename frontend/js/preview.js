// L'aperçu en ligne (backend/preview.js) : les comptes sont fictifs, et partagés par tous ceux qui ont le lien.
// Ce que les pages y ajoutent : un bandeau qui le rappelle, et des boutons pour se connecter sans mot de passe à écrire.
import { t } from "./i18n.js";
import { button, byId, el } from "./ui.js";

const PRIVACY = t("Les messages sont conservés. Toute personne ayant le lien peut utiliser ces comptes. Utilise uniquement des données fictives.");
const CHAT_PAGES = ["messages.html", "equipes.html", "candidatures.html", "club.html"];
const ACCOUNT_PAGES = ["inscription.html", "mot-de-passe-oublie.html"];

// site : la réponse de GET /site. previewPersistent : les données de l'aperçu sont gardées d'une visite à l'autre.
export function showPreview(site, { account, page, drawNotice }) {
  if (account) {
    if (site.previewPersistent) drawNotice(...sharedAccount(account, page));
  } else if (site.preview) {
    // L'aperçu partagé ne doit jamais demander de vrais identifiants.
    if (page === "connexion.html") byId("form").before(...chooseAccount(site));
    else if (ACCOUNT_PAGES.includes(page)) {
      drawNotice(t("Aucun e-mail ne part de cette démo. "),
        el("a", { href: "connexion.html" + location.search }, t("Essayer avec un compte fictif")));
    }
  }
}

// Le bandeau d'une personne connectée : qui elle est, et où tester les messages.
function sharedAccount(account, page) {
  const coach = account.email === "joel@mercasport.example";   // l'entraîneur n'a pas de messagerie privée à essayer
  const person = account.role === "club" ? t("Club") : coach ? t("Entraîneur") : t("Joueur");
  return [
    el("strong", {}, t("Démo partagée"), ", ", person, ". "),
    ...(coach ? [] : [el("a", { href: "messages.html" }, t("Messagerie privée")), ", "]),
    el("a", { href: "equipes.html#groupe" }, t("Discussion de groupe")),
    CHAT_PAGES.includes(page) ? ". " + PRIVACY : null,
  ];
}

// À la place d'un mot de passe : un bouton par compte de la démo.
function chooseAccount(site) {
  const form = byId("form");
  const choose = (label, user) => button(label, () => {
    form.elements.email.value = user + "@mercasport.example";
    form.elements.password.value = "mercasport";
    form.requestSubmit();
  }, "button quiet");
  const lines = [
    site.previewPersistent ? PRIVACY
      : t("Démo partagée. Utilise uniquement des données fictives. Les essais sont temporaires."),
    site.previewPersistent
      && t("Pour tester le chat privé à deux, choisissez un joueur et un club sur deux appareils ou dans deux navigateurs distincts."),
  ].filter(Boolean);
  return [
    ...lines.map(line => el("p", {}, line)),
    el("p", {}, choose(t("Essayer comme joueur"), "thomas"), " ",
      choose(t("Essayer comme entraîneur"), "joel"), " ", choose(t("Essayer comme club"), "reveil")),
  ];
}
