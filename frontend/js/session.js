// La connexion, vue du navigateur : quelle page ouvrir ensuite, et ce qu'on en retient pour la prochaine visite.
import { localMemory } from "./storage.js";

// Les onglets de l'espace équipe, dans l'ordre de la page. Leur nom finit l'adresse : « equipes.html#calendrier ».
export const TEAM_TABS = ["effectif", "invitations", "calendrier", "composition", "groupe"];

// Note si on est connecté. js/lang.js le lit avant d'afficher la page suivante.
export const readMember = () => Boolean(localMemory.read("compte"));
export const remember = member => localMemory.write("compte", member ? "1" : null);

// Les pages où l'on peut revenir après la connexion, et celles qui s'y ajoutent selon le rôle.
const FOR_ALL = ["index", "offre", "offres", "sport", "profil", "fiche-club"];
const BY_ROLE = {
  player: ["messages", "candidatures", "mon-parcours"],
  club: ["messages", "club", "publier", "mon-parcours"],
  admin: ["admin"],
};
// Les liens d'invitation contiennent un secret après le « # ». Seuls les onglets de l'espace équipe
// peuvent apparaître dans l'adresse de retour.
const TEAM_PAGE = new RegExp(`^equipes\\.html(\\?[^#\\s]*)?(#(${TEAM_TABS.join("|")}))?$`);

// La page demandée avant la connexion (« ?retour= »), avec les filtres de sa recherche. Une adresse extérieure,
// une page de connexion ou une page réservée à un autre rôle ne peut pas servir de destination.
export function nextPage(role) {
  const wanted = new URLSearchParams(location.search).get("retour") || "";
  if ((role === "club" || role === "player") && TEAM_PAGE.test(wanted)) return wanted;
  const page = wanted.match(/^([a-z-]+)\.html(?:\?[^#\s]*)?$/)?.[1];
  if ([...FOR_ALL, ...BY_ROLE[role] ?? []].includes(page)) return wanted;
  return { club: "club.html", admin: "admin.html" }[role] || "offres.html";
}

// Le compte existe déjà, mais sa fiche manque peut-être encore. On garde alors la page demandée
// jusqu'à la fin du parcours, y compris si c'est le CV lui-même.
export function afterLogin({ role, incomplete }) {
  remember(true);
  const next = nextPage(role);
  if (!incomplete || next.split("?")[0] === "mon-parcours.html") return next;
  return "mon-parcours.html" + location.search;
}
