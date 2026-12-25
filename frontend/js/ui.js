// Petites fonctions partagées par plusieurs pages.
import { api } from "./api.js";
import { t, tCode, tPosition, lang } from "./i18n.js";
import { showSending, loadingList } from "./motion.js";
import { heartButton } from "./favoris.js";

// Crée un élément HTML : el("p", { class: "note" }, "Bonjour").
// Le texte est ajouté comme du texte, jamais comme du HTML : un visiteur
// ne peut donc pas glisser du code dans une annonce (attaque dite « XSS »).
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "onclick") node.addEventListener("click", value);
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
}

// plural(3, "offre") donne « 3 offres », ou « 3 openings ». En anglais, zéro est au pluriel.
export function plural(count, word) {
  const isPlural = lang === "en" ? count !== 1 : count > 1;
  return `${count} ${t(word)}${isPlural ? "s" : ""}`;
}

// Une date en toutes lettres : « 20 février », ou « 20 February ».
export const longDate = date => new Date(date).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long" });

// « aujourd'hui », « hier », « il y a 3 jours », puis la date.
export function since(isoDate) {
  const midnight = date => new Date(date).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(isoDate)) / 86400000);
  if (days <= 0) return t("aujourd’hui");
  if (days === 1) return t("hier");
  if (days < 7) return t("il y a {n} jours", { n: days });
  return t("le {date}", { date: longDate(isoDate) });
}

export const STATUS = { pending: t("En attente"), accepted: t("Acceptée"), rejected: t("Refusée") };

// Les motifs de signalement d'une annonce ou d'un club.
export const REASONS = {
  fake: t("Fausse annonce ou faux club"),
  scam: t("Demande d’argent ou arnaque"),
  abusive: t("Contenu insultant ou déplacé"),
  other: t("Autre raison"),
};

// La chasuble d'un poste. Le sport donne sa couleur.
export const bib = (code, sport) => el("span", { class: "bib", "data-sport": sport, "aria-hidden": "true" }, tCode(sport, code));

// Les listes montrent la division en entier (« Régional 3 ») à côté du sigle (R3).
// La chasuble et le sigle sont cachés aux lecteurs d'écran : ce poste écrit en entier (« Buteur, »)
// remplace la chasuble pour eux. La classe « visually-hidden » le cache à l'écran.
export const positionForReaders = ad => el("span", { class: "visually-hidden" }, `${tPosition(ad.sport_code, ad.position)}, `);

// L'équipe d'une annonce. Une annonce d'avant cette question n'a pas de réponse : on n'affiche alors rien.
export const TEAMS = { women: t("Féminine"), men: t("Masculine"), mixed: t("Mixte") };
const TEAM_LINE = { women: t("équipe féminine"), men: t("équipe masculine"), mixed: t("équipe mixte") };

// « Régional 3, équipe féminine » : le niveau de l'équipe, dans toutes les listes d'annonces.
export const teamLevel = ad => [t(ad.division_label), TEAM_LINE[ad.team_kind]].filter(Boolean).join(", ");

// Une ligne de la liste d'annonces. showSport ajoute le nom du sport, quand la liste les mélange.
// showClub = false : sur la page d'un club, son nom et sa ville sont déjà le titre.
export function adRow(ad, showSport, showClub = true) {
  return el("li", { class: "keep" },
    el("a", { class: "ad-row", href: `offre.html?id=${ad.id}` },
      el("span", { class: "division", "aria-hidden": "true" }, ad.division),
      bib(ad.position_code, ad.sport_code),
      el("div", {}, el("h3", {}, ad.title), el("p", {}, positionForReaders(ad), showClub ? `${teamLevel(ad)}, ${ad.club}, ${ad.city}` : teamLevel(ad))),
      el("div", { class: "side" }, showSport ? el("p", { class: "sport-name" }, t(ad.sport)) : null, el("p", {}, since(ad.created_at)))),
    heartButton(ad));
}

// Quand une liste ne charge pas : le message, avec le style des erreurs, et un bouton qui relance la demande.
// box : le paragraphe où écrire. retry : la fonction qui refait la demande.
export function showFailure(box, message, retry) {
  const button = el("button", {
    type: "button", class: "link-button",
    onclick: () => {
      box.classList.remove("form-error");
      box.textContent = t("Chargement…");
      retry();
    },
  }, t("Réessayer"));
  box.classList.add("form-error");
  box.replaceChildren(`${message} `, button);
  box.hidden = false;
}

// Les 6 dernières annonces, sur l'accueil et sur la page d'un sport.
// onShow est appelée après un chargement réussi (y compris après « Réessayer »).
export async function showLatest(url, { showSport = false, onShow = () => {} } = {}) {
  const status = document.getElementById("latest-status");
  const show = loadingList(document.getElementById("latest"));
  try {
    const { ads } = await api("GET", url);
    show(...ads.slice(0, 6).map(ad => adRow(ad, showSport)));
    status.textContent = t("Aucune annonce pour le moment. Reviens bientôt.");
    status.hidden = ads.length > 0;
    onShow();
  } catch (error) {
    show();
    showFailure(status, error.message, () => showLatest(url, { showSport, onShow }));
  }
}

// Relie le choix du sport aux listes « poste » et « division », et au champ « pied fort ».
// Renvoie la fonction de mise à jour, à appeler si on change le sport depuis le code.
export function linkSport(sports, { sport, position, division, foot }) {
  const lists = [
    { select: position, key: "positions", text: item => item.label },
    { select: division, key: "divisions", text: item => `${item.code} (${item.label})` },
  ].filter(list => list.select);
  lists.forEach(list => { list.first = list.select.options[0].text; });   // « Tous les postes », « Choisir »...
  sport.append(...sports.map(item => el("option", { value: item.code }, item.label)));

  function update() {
    const chosen = sports.find(item => item.code === sport.value);
    for (const { select, key, text, first } of lists) {
      select.replaceChildren(
        el("option", { value: "" }, chosen ? first : t("Choisis un sport")),
        ...(chosen ? chosen[key].map(item => el("option", { value: item.code }, text(item))) : []));
      select.disabled = !chosen;
    }
    if (foot) {                                        // le pied fort ne concerne que le football
      foot.disabled = sport.value !== "football";
      foot.closest(".field").hidden = foot.disabled;
    }
  }
  sport.addEventListener("change", update);
  update();
  return update;
}

// Le message quand une règle du HTML n'est pas respectée.
function explain(field) {
  if (field.type === "checkbox" && field.validity.valueMissing) return t("coche la case.");
  if (field.validity.valueMissing) return t("champ à remplir.");
  if (field.type === "number") return field.validationMessage;
  if (field.validity.tooShort) return t("{n} caractères minimum.", { n: field.minLength });
  return t("vérifie ce que tu as écrit, par exemple nom@club.fr.");     // il reste le format de l'e-mail
}

// Branche un formulaire : vérifie, envoie, et montre l'erreur au bon endroit.
export function onSubmit(form, send) {
  const errorBox = form.querySelector(".form-error");
  const button = form.querySelector("[type=submit]");

  function showError(message, field) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
    else errorBox.scrollIntoView({ block: "center" });
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();                            // empêche le navigateur de recharger la page
    errorBox.hidden = true;
    form.querySelectorAll("[aria-invalid]").forEach(field => field.removeAttribute("aria-invalid"));

    // Premier contrôle, dans le navigateur, avec les règles écrites dans le HTML (required, minlength...).
    const invalid = [...form.elements].find(field => field.willValidate && !field.validity.valid);
    // Une erreur personnalisée déjà expliquée sous le champ reste à côté de la saisie.
    if (invalid?.validity.customError && invalid.hasAttribute("aria-describedby")) {
      invalid.setAttribute("aria-invalid", "true");
      invalid.focus();
      return;
    }
    if (invalid) return showError(t("{field} : {rule}", { field: invalid.labels[0].textContent, rule: explain(invalid) }), invalid);

    button.disabled = true;                            // évite un double envoi
    const finish = showSending(button);                // si l'envoi dure, le bouton devient une barre
    try {
      await send(Object.fromEntries(new FormData(form)));
    } catch (error) {
      showError(error.message, error.field && form.elements[error.field]);
    } finally {
      await finish();
      button.disabled = false;
    }
  });
}

// « Signaler cette annonce », « Signaler ce club » : le même formulaire à déplier.
// url : où l'envoyer. thanks : le message qui remplace le formulaire une fois parti.
export function reportTool(url, title, thanks) {
  const form = el("form", { method: "post", novalidate: "" },
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("div", { class: "field" },
      el("label", { for: "reason" }, t("Motif")),
      el("select", { id: "reason", name: "reason", required: "" },
        el("option", { value: "" }, t("Choisir")),
        ...Object.entries(REASONS).map(([code, label]) => el("option", { value: code }, label)))),
    el("div", { class: "field" },
      el("label", { for: "details" }, t("Précisions (facultatif)")),
      el("textarea", { id: "details", name: "details", rows: 4, maxlength: 1000 })),
    el("button", { class: "button quiet", type: "submit" }, t("Envoyer le signalement")));
  const box = el("details", {}, el("summary", {}, title), form);
  onSubmit(form, async data => {
    await api("POST", url, data);
    const done = el("p", { role: "status", tabindex: "-1" }, thanks);
    box.replaceWith(done);
    done.focus();                                      // le bouton n'est plus là : le clavier et le lecteur d'écran repartent d'ici
  });
  return box;
}

// Une décision de l'admin que le club doit comprendre : la raison est obligatoire, et le club la reçoit.
// key : un numéro, pour que chaque champ de la page ait son propre nom. send(raison) : l'action.
// name : le nom du champ, celui que le serveur donne quand il refuse la raison.
export function reasonTool({ key, title, label, hint, confirm, send, name = "reason" }) {
  const id = `${name}-${key}`;
  const form = el("form", { method: "post", novalidate: "" },
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("div", { class: "field" },
      el("label", { for: id }, label),
      el("textarea", { id, name, rows: 3, maxlength: 500, required: "", "aria-describedby": id + "-hint" }),
      el("small", { id: id + "-hint" }, hint)),
    el("button", { type: "submit", class: "button" }, confirm));
  onSubmit(form, data => send(data[name]));
  return el("details", {}, el("summary", {}, title), form);
}

// Le même formulaire dans le panel et sur la page de l'annonce. after : ce qu'on fait une fois l'annonce retirée.
export const removalTool = (adId, key, after) => reasonTool({
  key,
  title: t("Retirer l’annonce"),
  label: t("Raison du retrait"),
  hint: t("Le club la recevra par e-mail. Ne dis pas qui a fait un signalement."),
  confirm: t("Confirmer le retrait"),
  send: async reason => { await api("PATCH", "/admin/ads/" + adId, { is_open: false, reason }); await after(); },
});

// On garde les filtres de la recherche. Une adresse extérieure, une page de connexion
// ou une page réservée à un autre rôle ne peut pas servir de destination.
export function nextPage(role) {
  const wanted = new URLSearchParams(location.search).get("retour") || "";
  const allowed = ["index", "offre", "offres", "sport", "profil", "fiche-club"];
  if (role === "club" || role === "player") {
    allowed.push("messages");
    // Les liens d'invitation contiennent un secret. Seuls les onglets publics
    // de l'espace équipe peuvent apparaître dans l'adresse de retour.
    if (/^equipes\.html(?:\?[^#\s]*)?(?:#(?:effectif|invitations|calendrier|composition|groupe))?$/.test(wanted)) return wanted;
  }
  if (role === "club") allowed.push("club", "publier", "mon-parcours");
  if (role === "player") allowed.push("candidatures", "mon-parcours");
  if (role === "admin") allowed.push("admin");
  const match = wanted.match(/^([a-z-]+)\.html(?:\?[^#\s]*)?$/);
  if (match && allowed.includes(match[1])) return wanted;
  return { club: "club.html", admin: "admin.html" }[role] || "offres.html";
}

// Le message commencé pour une annonce, gardé dans l'onglet jusqu'à sa fermeture. Il ne part pas au serveur.
// start : le début écrit avec le CV. Si le CV change, ce début est remplacé par le nouveau, et la suite ne bouge pas.
// keep("", message) garde un message entier, tel quel : c'est ce que fait « Retirer ma candidature ».
export function messageDraft(player, ad) {
  const key = `message-${player}-${ad}`;
  return {
    read(start) {
      try {
        const [oldStart, text] = JSON.parse(sessionStorage.getItem(key));
        return oldStart && text.startsWith(oldStart) ? start + text.slice(oldStart.length) : text;
      } catch { return start; }                        // rien de gardé, ou stockage bloqué
    },
    keep(start, text) {
      try {
        if (text === start || !text.trim()) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify([start, text]));
      } catch { /* stockage bloqué */ }
    },
  };
}

// Note dans le navigateur si on est connecté. js/lang.js le lit avant d'afficher la page suivante.
export const readMember = () => { try { return Boolean(localStorage.getItem("compte")); } catch { return false; } };
export function remember(member) {
  try {
    if (member) localStorage.setItem("compte", "1");
    else localStorage.removeItem("compte");
  } catch { /* stockage bloqué : la page attendra la réponse du serveur */ }
}

// Le compte existe déjà mais sa fiche manque encore. On conserve la destination
// demandée jusqu'à la fin du parcours, y compris si c'est le CV lui-même.
export function afterLogin({ role, incomplete }) {
  remember(true);
  const next = nextPage(role);
  if (!incomplete || next.split("?")[0] === "mon-parcours.html") return next;
  return "mon-parcours.html" + location.search;
}
