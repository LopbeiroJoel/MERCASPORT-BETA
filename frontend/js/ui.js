// La boîte à outils des pages. Elles prennent ici tout ce qui sert à les dessiner,
// sans avoir à savoir dans quel fichier c'est écrit.
import { api } from "./api.js";
import { button, byId, el } from "./dom.js";
import { heartButton } from "./favoris.js";
import { t, tCode, tPosition, lang, locale } from "./i18n.js";
import { loadingList } from "./motion.js";

export * from "./dom.js";                              // un élément, un bouton, un champ, une ligne d'erreur
export * from "./forms.js";                            // envoyer un formulaire, signaler, retirer
export * from "./session.js";                          // la page à ouvrir après la connexion

// ----- Les mots et les dates -----

// plural(3, "offre") donne « 3 offres », ou « 3 openings ». En anglais, zéro est au pluriel.
export function plural(count, word) {
  const isPlural = lang === "en" ? count !== 1 : count > 1;
  return `${count} ${t(word)}${isPlural ? "s" : ""}`;
}

// Une date en toutes lettres : « 20 février », ou « 20 February ».
export const longDate = date => new Date(date).toLocaleDateString(locale, { day: "numeric", month: "long" });

// « aujourd'hui », « hier », « il y a 3 jours », puis la date.
export function since(isoDate) {
  const midnight = date => new Date(date).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(isoDate)) / 86400000);
  if (days <= 0) return t("aujourd’hui");
  if (days === 1) return t("hier");
  if (days < 7) return t("il y a {n} jours", { n: days });
  return t("le {date}", { date: longDate(isoDate) });
}

// Où en est une candidature.
export const STATUS = { pending: t("En attente"), accepted: t("Acceptée"), rejected: t("Refusée") };

// ----- Les annonces -----

// La chasuble d'un poste. Le sport donne sa couleur.
export const bib = (code, sport) =>
  el("span", { class: "bib", "data-sport": sport, "aria-hidden": "true" }, tCode(sport, code));

// Les listes montrent la division en entier (« Régional 3 ») à côté du sigle (R3).
// La chasuble et le sigle sont cachés aux lecteurs d'écran : ce poste écrit en entier (« Buteur, »)
// remplace la chasuble pour eux. La classe « visually-hidden » le cache à l'écran.
export const positionForReaders = ad =>
  el("span", { class: "visually-hidden" }, `${tPosition(ad.sport_code, ad.position)}, `);

// L'équipe d'une annonce. Une annonce d'avant cette question n'a pas de réponse : on n'affiche alors rien.
export const TEAMS = { women: t("Féminine"), men: t("Masculine"), mixed: t("Mixte") };
const TEAM_LINE = { women: t("équipe féminine"), men: t("équipe masculine"), mixed: t("équipe mixte") };

// « Régional 3, équipe féminine » : le niveau de l'équipe, dans toutes les listes d'annonces.
export const teamLevel = ad => [t(ad.division_label), TEAM_LINE[ad.team_kind]].filter(Boolean).join(", ");

// Une ligne de la liste d'annonces. showSport ajoute le nom du sport, quand la liste les mélange.
// showClub: false, sur la page d'un club : son nom et sa ville sont déjà le titre.
export function adRow(ad, { showSport = false, showClub = true } = {}) {
  const team = showClub ? `${teamLevel(ad)}, ${ad.club}, ${ad.city}` : teamLevel(ad);
  return el("li", { class: "keep" },
    el("a", { class: "ad-row", href: `offre.html?id=${ad.id}` },
      el("span", { class: "division", "aria-hidden": "true" }, ad.division),
      bib(ad.position_code, ad.sport_code),
      el("div", {}, el("h3", {}, ad.title), el("p", {}, positionForReaders(ad), team)),
      el("div", { class: "side" },
        showSport ? el("p", { class: "sport-name" }, t(ad.sport)) : null,
        el("p", {}, since(ad.created_at)))),
    heartButton(ad));
}

// Les 6 dernières annonces, sur l'accueil et sur la page d'un sport.
// onShow est appelée après un chargement réussi (y compris après « Réessayer »).
export async function showLatest(url, { showSport = false, onShow = () => {} } = {}) {
  const status = byId("latest-status");
  const show = loadingList(byId("latest"));
  try {
    const { ads } = await api("GET", url);
    show(...ads.slice(0, 6).map(ad => adRow(ad, { showSport })));
    status.textContent = t("Aucune annonce pour le moment. Reviens bientôt.");
    status.hidden = ads.length > 0;
    onShow();
  } catch (error) {
    show();
    showFailure(status, error.message, () => showLatest(url, { showSport, onShow }));
  }
}

// ----- Les pannes -----

// Quand une liste ne charge pas : le message, avec le style des erreurs, et un bouton qui relance la demande.
// box : le paragraphe où écrire. retry : la fonction qui refait la demande.
export function showFailure(box, message, retry) {
  const again = button(t("Réessayer"), () => {
    box.classList.remove("form-error");
    box.textContent = t("Chargement…");
    retry();
  });
  box.classList.add("form-error");
  box.replaceChildren(`${message} `, again);
  box.hidden = false;
}
