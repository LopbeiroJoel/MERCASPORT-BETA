// La fenêtre de discussion : entre un club et un joueur accepté, ou avec toute une équipe.
// Une seule fenêtre à la fois. Aucun message n'est gardé dans le navigateur.
import { api } from "./api.js";
import { locale, t } from "./i18n.js";
import { button, el, errorLine, onSubmit, showFailure } from "./ui.js";

const EVERY = 5000;                                    // les nouveaux messages sont demandés toutes les 5 secondes
const NEAR_END = 48;                                   // à moins de 48 pixels du bas, on lit les derniers messages
const dateAndHour = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });

// Le bouton « Discuter » d'une candidature acceptée.
export function chatButton(id, name, ad) {
  return el("button", {
    type: "button", class: "button chat-button", "aria-haspopup": "dialog",
    "aria-label": t("Discuter avec {name}", { name }), onclick: () => openChat(id, name, ad),
  }, el("span", { "aria-hidden": "true" }), t("Discuter"));
}

// La discussion d'une équipe. ctx : la page de l'équipe (teams.js).
export function openGroup(ctx) {
  const { team } = ctx;
  openChat(null, team.name, { sport_code: team.sport_code.toLowerCase(), title: team.club_name }, ctx);
}

// id : la candidature. ctx : l'équipe, pour une discussion de groupe. L'un des deux seulement.
function openChat(id, name, ad, ctx) {
  if (document.querySelector(".chat-dialog[open]")) return;
  const url = ctx ? `/teams/${ctx.team.id}/messages` : `/applications/${id}/messages`;

  // ----- La fenêtre -----

  const status = el("p", { role: "status" }, t("Chargement…"));
  const previous = button(t("Messages précédents"), () => read(true));
  const log = el("div", { role: "log", "aria-label": t("Discuter avec {name}", { name }) });
  const history = el("div", { class: "chat-history", tabindex: 0 }, previous, status, log);
  const quote = el("div", { class: "chat-reply", hidden: "" });
  const input = el("textarea", {
    name: "body", id: "chat-body", rows: 2, required: "", maxlength: 2000, placeholder: t("Message"),
  });
  const form = el("form", { method: "post", novalidate: "", hidden: "" },
    quote, errorLine(),
    el("label", { for: input.id, class: "visually-hidden" }, t("Message")),
    input, el("button", { class: "button", type: "submit" }, t("Envoyer")));
  // En haut de la fenêtre : « Partager le calendrier » dans une équipe, sinon « Bloquer » ou « Débloquer ».
  const action = button("", runAction);
  previous.hidden = action.hidden = true;
  const dialog = el("dialog", { class: "chat-dialog", "data-sport": ad.sport_code, "aria-labelledby": "chat-title" },
    el("header", {},
      el("div", {}, el("h2", { id: "chat-title" }, name), el("p", {}, ad.title)),
      action, button(t("Fermer"), () => dialog.close())),
    history, form);

  // ----- Où on en est -----

  let first, last;                                     // le plus ancien et le plus récent des messages affichés
  let seen;                                            // le dernier message signalé comme lu
  let replyTo = null;                                  // le message auquel on répond
  let unsent;                                          // le message dont l'envoi n'est pas confirmé
  let blockedByMe = false;
  let revoked = false;                                 // on n'a plus le droit de lire : tout est effacé
  let reading = false;                                 // une demande est en cours
  let again = false;                                   // en refaire une dès qu'elle sera finie
  let hiddenCount = 0;                                 // le nombre de fois où l'onglet a été caché
  let timer;

  // Session finie, équipe quittée, candidature retirée : on n'a plus le droit de lire, tout s'efface.
  const isRevoked = error => [401, 403, 404].includes(error.status);
  function eraseAll(message) {
    revoked = true;
    clearTimeout(timer);
    log.replaceChildren();
    for (const part of [action, form, previous]) part.remove();
    status.hidden = false;
    status.textContent = message;
  }
  function showProblem(error, retry) {
    if (isRevoked(error)) eraseAll(error.message);
    else showFailure(status, error.message, retry);
  }

  // ----- Les messages -----

  const bodies = new Map();                            // le texte de chaque message, pour citer celui auquel on répond

  function bubble(message) {
    bodies.set(message.id, message.body);
    const isLineup = message.kind === "LINEUP";
    // Un message écrit par le site (une composition, un événement partagés) mène à l'onglet concerné.
    const link = message.kind && ctx ? button(isLineup ? t("Voir la composition") : t("Voir le calendrier"), () => {
      dialog.close();
      ctx.open(isLineup ? "composition" : "calendrier", message.event_id);
    }) : null;
    const quoted = message.reply_to ? el("blockquote", { dir: "auto" },
      bodies.get(message.reply_to)?.slice(0, 100) || t("Réponse à un message précédent")) : null;
    return el("div", { class: message.mine ? "chat-message mine" : "chat-message" },
      el("small", {}, message.mine ? t("Toi") : message.author || name, " ",
        el("time", { datetime: message.created_at }, dateAndHour.format(new Date(message.created_at)))),
      quoted,
      el("p", { dir: "auto" }, isLineup ? t("Composition publiée.") : message.body),
      link, button(t("Répondre"), () => chooseReply(message), "link-button chat-respond"));
  }

  // Le message auquel on répond, au-dessus du champ. Sans message : on ne répond plus à personne.
  function chooseReply(message) {
    replyTo = message?.id || null;
    quote.hidden = !replyTo;
    quote.replaceChildren(...(replyTo ? [
      el("span", { dir: "auto" }, message.body.slice(0, 100)), button(t("Annuler"), () => chooseReply()),
    ] : []));
    input.focus();
  }

  // ----- Lire -----

  const distanceToEnd = () => history.scrollHeight - history.scrollTop - history.clientHeight;

  async function markAsRead() {
    if (seen === last || !last || revoked || document.hidden || !dialog.open || distanceToEnd() > NEAR_END) return;
    const current = last;
    seen = current;
    try {
      await api("POST", url + "/read", { id: current });
    } catch {
      if (seen === current) seen = null;               // on réessaiera
    }
  }
  history.addEventListener("scroll", markAsRead, { passive: true });

  // Ajoute les messages reçus, sans faire sauter ceux qu'on est en train de lire. Répond s'il faut descendre à la fin.
  function addMessages(messages, more, older) {
    const height = history.scrollHeight;
    const wasAtEnd = distanceToEnd() < NEAR_END;
    const bubbles = messages.map(bubble);
    if (!first || older) {
      first = messages[0]?.id ?? first;
      previous.hidden = !more;
    }
    if (older) {
      log.prepend(...bubbles);
      history.scrollTop += history.scrollHeight - height;
      return false;
    }
    if (more && last) again = true;                    // il en reste : on demande la suite aussitôt
    log.append(...bubbles);
    last = messages.at(-1)?.id ?? last;
    return bubbles.length > 0 && (wasAtEnd || messages.at(-1).mine);
  }

  // Ce qui dépend du blocage : le bouton du haut, le formulaire et la phrase d'une discussion vide.
  function showState({ blocked, blocked_by_me: byMe }) {
    blockedByMe = Boolean(byMe);
    dialog.classList.toggle("chat-blocked", Boolean(blocked));
    action.hidden = ctx ? !ctx.team.staff : Boolean(blocked) && !blockedByMe;
    action.textContent = ctx ? t("Partager le calendrier") : blockedByMe ? t("Débloquer") : t("Bloquer");
    form.hidden = Boolean(blocked);
    status.classList.remove("form-error");
    status.hidden = Boolean(last) && !blocked;
    const text = blocked ? t("Envoi désactivé pour cette discussion.") : t("Aucun message pour le moment.");
    // Réécrire la même phrase la ferait relire par les lecteurs d'écran toutes les 5 secondes.
    if (!status.hidden && status.textContent !== text) status.textContent = text;
  }

  // Demande les nouveaux messages, ou les précédents (older), puis se rappelle toute seule.
  async function read(older = false) {
    if (!dialog.open || revoked || document.hidden || reading) return;
    clearTimeout(timer);
    reading = true;
    const startedAt = hiddenCount;
    if (older) previous.disabled = true;
    const query = older ? "?before=" + first : last ? "?after=" + last : "";
    try {
      const data = await api("GET", url + query);
      // L'onglet a été caché entre-temps : les droits ont pu changer, cette réponse ne compte plus.
      if (!dialog.open || revoked || startedAt !== hiddenCount) return;
      dialog.classList.remove("checking");
      const goToEnd = addMessages(data.messages, data.has_more, older);
      showState(data);
      if (goToEnd) history.scrollTop = history.scrollHeight;
      if (!older) markAsRead();
    } catch (error) {
      if (dialog.open && !revoked) showProblem(error, () => read(older));
    } finally {
      previous.disabled = false;
      reading = false;
      if (dialog.open && !revoked && !document.hidden) timer = setTimeout(read, again ? 0 : EVERY);
      again = false;
    }
  }

  // Lit tout de suite, ou dès que la demande en cours est finie.
  function readNow() {
    if (reading) again = true;
    else read();
  }

  // ----- Écrire, bloquer, partager -----

  onSubmit(form, async ({ body }) => {
    try {
      // Si la connexion tombe après l'envoi, renvoyer la même saisie ne crée pas de doublon : elle garde son numéro.
      if (!unsent || unsent.body !== body || unsent.reply_to !== replyTo) {
        unsent = { body, reply_to: replyTo, client_id: crypto.randomUUID?.() };
      }
      const sent = unsent;
      await api("POST", url, sent);
      if (!dialog.open || revoked) return;
      unsent = null;
      if (replyTo === sent.reply_to) chooseReply();
      if (input.value === body) input.value = "";
      input.focus();
      readNow();                                       // le message envoyé arrive avec ceux des autres
    } catch (error) {
      if (!dialog.open) return;
      if (error.status === 403) read();                // on vient d'être bloqué : la lecture le montrera
      else if (isRevoked(error)) eraseAll(error.message);
      else throw error;
    }
  });

  async function runAction() {
    if (action.disabled) return;
    if (!ctx && !blockedByMe
        && !confirm(t("Bloquer les messages privés avec cette personne pour toutes les candidatures ?"))) return;
    action.disabled = true;
    try {
      if (ctx) await api("POST", `/teams/${ctx.team.id}/share-calendar`, {});
      else await api("PUT", url + "/block", { blocked: !blockedByMe });
      readNow();
    } catch (error) {
      showProblem(error, () => read());
    } finally {
      action.disabled = false;
    }
  }

  // ----- Cacher l'onglet, fermer la fenêtre -----

  // Caché, l'onglet ne montre plus rien. Au retour, on vérifie les droits avant de réafficher les messages,
  // même si une demande était en cours au départ.
  function hideOrResume() {
    if (revoked) return;
    if (!document.hidden) return readNow();
    hiddenCount += 1;
    clearTimeout(timer);
    dialog.classList.add("checking");
    status.hidden = false;
    status.textContent = t("Chargement…");
  }
  const close = () => dialog.close();
  document.addEventListener("visibilitychange", hideOrResume);
  addEventListener("pagehide", close);
  dialog.addEventListener("close", () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", hideOrResume);
    removeEventListener("pagehide", close);
    dialog.remove();
    document.dispatchEvent(new Event("chatclosed"));   // la page met à jour ses messages non lus
  });

  document.body.append(dialog);
  dialog.showModal();
  read();
}
