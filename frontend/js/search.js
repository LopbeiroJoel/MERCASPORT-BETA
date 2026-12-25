// Une seule liste pour le haut de page, le menu et la recherche. Les liens ne donnent
// aucun droit : chaque page réservée et chaque route vérifient encore la session.
// « slot » dit où le lien s'affiche : « main » (le bouton orange), « offers », « account », « menu ».
// « bar » : le lien est en plus dans la barre du haut, à droite des onglets des sports.
// Tous sont aussi dans la recherche.
const identity = text => text;

// Les sports du menu quand on n'est pas connecté : le serveur ne donne la vraie liste qu'aux comptes.
// Un sport ajouté dans la base s'écrit aussi ici ; un test vérifie que les deux listes sont identiques.
export const FIXED_SPORTS = [
  { code: "football", label: "Football" },
  { code: "basket", label: "Basket" },
  { code: "volley", label: "Volley" },
  { code: "handball", label: "Handball" },
];

export function siteLinks({ account, sports = [], currentSport, keepReturn = identity }, t = identity) {
  const links = [];
  function add(label, href, slot = "search", keywords = "", bar = false) {
    links.push({ label, href, slot, keywords, bar });
  }

  // L'ordre de la liste est celui du menu : « Accueil » en premier.
  add(t("Accueil"), "index.html", "menu");

  // undefined : la session est en cours de chargement ou indisponible. null : visiteur.
  // Un profil à terminer n'ouvre encore aucune rubrique : son rôle ne compte pas.
  const role = account && !account.incomplete ? account.role : null;
  const club = role === "club";                        // ses trois pages de tous les jours sont aussi dans la barre

  // Une seule action principale pour chacun : un joueur suit ses candidatures, un club publie.
  if (account?.incomplete) add(t("Terminer mon profil"), keepReturn("mon-parcours.html"), "main");
  if (role === "player") add(t("Mes candidatures"), "candidatures.html", "main", t("Retirer ma candidature"));
  if (role === "admin") add(t("Administration"), "admin.html", "main");
  if (role === "club" || account === null) {
    const sport = currentSport ? "?sport=" + encodeURIComponent(currentSport) : "";
    add(t("Poster une offre"), "publier.html" + sport, "main", t("Publier une annonce"));
  }
  add(t("Voir les offres"), "offres.html", "offers", t("Rechercher une offre"));

  if (account === null) {
    add(t("Inscription"), keepReturn("inscription.html"), "account", t("Créer un compte"));
    add(t("Connexion"), keepReturn("connexion.html"), "account", t("Se connecter"));
    add(t("Mot de passe oublié"), "mot-de-passe-oublie.html");
  }
  if (account) add(t("Profil"), "profil.html", "account", t("Mon profil"));
  if (role === "admin") {
    add(t("Vérification des clubs"), "admin.html#clubs-title");
    add(t("Signalements"), "admin.html#reports-title");
    add(t("Comptes"), "admin.html#accounts-title");
  }
  if (role === "player") add(t("Mon CV sportif"), "mon-parcours.html", "menu");
  if (role === "club") {
    add(t("Mes annonces"), "club.html", "menu", t("Voir les candidatures"), club);
    add(t("Voir ma page"), "fiche-club.html", "search", t("Présentation"));
    add(t("Vérification du club"), "profil.html#club_contact_name");
  }
  if (role === "player" || role === "club") {
    add(t("Mon espace équipe"), "equipes.html", "menu", "", club);
    add(t("Messagerie privée"), "messages.html", "menu", t("Messages privés chat conversations"), club);
    add(t("Invitations"), "equipes.html#invitations");
    add(t("Calendrier"), "equipes.html#calendrier", "search", t("Agenda matchs entraînements présences scores résultats buteurs passes FFF"));
    add(t("Compositions"), "equipes.html#composition", "search", t("Line-up tactiques titulaires remplaçants convocations"));
    add(t("Discussion de groupe"), "equipes.html#groupe", "search", t("Chat équipe messages du groupe"));
  }
  if (account) {
    add(t("Mes favoris"), "offres.html?favoris=1", "menu");
    add(t("Adresse e-mail"), "profil.html#email-form", "search", t("Changer d’adresse"));
    add(t("Changer de mot de passe"), "profil.html#password-form");
    if (account.role !== "admin") add(t("Alertes par e-mail"), "profil.html#alerts-form");
    add(t("Télécharger mes données"), "/my/data");
    add(t("Supprimer mon compte"), "profil.html#delete-form");
  }

  add(t("Qui sommes-nous ?"), "a-propos.html", "menu", t("À propos"));
  for (const sport of sports) add(sport.label, "sport.html?sport=" + encodeURIComponent(sport.code));
  add(t("Confidentialité"), "confidentialite.html");
  add(t("Mentions légales"), "mentions-legales.html");
  links.push({ label: t("Changer de langue"), action: "language" });
  if (account) links.push({ label: t("Se déconnecter"), action: "logout", slot: "menu" });
  return links;
}

const normalize = text => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function searchOptions(links, query, t = identity) {
  const text = query.trim();
  if (!text) return links;
  const words = normalize(text).split(" ").filter(Boolean);
  const matches = links.filter(({ label, keywords }) => {
    const terms = normalize(label + " " + (keywords || ""));
    return words.length && words.every(word => terms.includes(word));
  });
  // Même quand le texte correspond à une rubrique, on peut chercher ce nom dans les offres.
  matches.push({ label: t("Chercher dans les offres"), href: "offres.html?" + new URLSearchParams({ q: text }) });
  return matches;
}

// Sans choix explicite, Entrée peut ouvrir une page mais jamais lancer une action.
export function selectedOption(options, query, selected) {
  if (selected >= 0) return options[selected];
  if (!query.trim()) return;
  return options[0].href?.includes(".html") ? options[0] : options.at(-1);
}
