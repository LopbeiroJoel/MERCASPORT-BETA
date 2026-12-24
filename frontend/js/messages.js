// Une seule fenêtre, créée à la demande. Aucun message en stockage local.
import { api } from "./api.js";
import { el, onSubmit, showFailure } from "./ui.js";
import { lang, t } from "./i18n.js";

const date = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", { dateStyle: "short", timeStyle: "short" });

export function chatButton(id, name, ad) {
  return el("button", {
    type: "button", class: "button chat-button", "aria-haspopup": "dialog",
    "aria-label": t("Discuter avec {name}", { name }), onclick: () => openChat(id, name, ad),
  }, el("span", { "aria-hidden": "true" }), t("Discuter"));
}

export function openGroup(ctx) {
  const { team } = ctx;
  openChat(null, team.name, { sport_code: team.sport_code.toLowerCase(), title: team.club_name }, ctx);
}

function openChat(id, name, ad, ctx) {
  if (document.querySelector(".chat-dialog[open]")) return;
  const url = ctx ? `/teams/${ctx.team.id}/messages` : `/applications/${id}/messages`;
  const status = el("p", { role: "status" }, t("Chargement…"));
  const previous = el("button", {
    type: "button", class: "link-button", hidden: true, onclick: () => read(true),
  }, t("Messages précédents"));
  const log = el("div", { role: "log", "aria-label": t("Discuter avec {name}", { name }) });
  const history = el("div", { class: "chat-history", tabindex: 0 }, previous, status, log);
  const input = el("textarea", {
    name: "body", id: "chat-body", rows: 2, required: true, maxlength: 2000, placeholder: t("Message"),
  });
  let reply = null, pending, mine = false, blocked = false, seen;
  const excerpt = el("div", { class: "chat-reply", hidden: true });
  const form = el("form", { method: "post", novalidate: true, hidden: true },
    excerpt,
    el("p", { class: "form-error", role: "alert", hidden: true }),
    el("label", { for: input.id, class: "visually-hidden" }, t("Message")),
    input, el("button", { class: "button", type: "submit" }, t("Envoyer")));
  const action = el("button", { type: "button", class: "link-button", hidden: true, onclick: toggle }, "");
  const dialog = el("dialog", { class: "chat-dialog", "data-sport": ad.sport_code, "aria-labelledby": "chat-title" },
    el("header", {},
      el("div", {}, el("h2", { id: "chat-title" }, name), el("p", {}, ad.title)),
      action, el("button", { type: "button", class: "link-button", onclick: () => dialog.close() }, t("Fermer"))),
    history, form);

  let timer, first, last, reading = false, refresh = false, revoked = false;
  let revision = 0;
  function unavailable(error) {
    if (![401, 403, 404].includes(error.status)) return false;
    revoked = true;
    action.remove();
    clearTimeout(timer);
    log.replaceChildren();
    form.remove();
    previous.remove();
    status.hidden = false;
    status.textContent = error.message;
    return true;
  }

  function chooseReply(message) {
    reply = message?.id || null;
    excerpt.hidden = !reply;
    excerpt.replaceChildren();
    if (reply) excerpt.append(el("span", { dir: "auto" }, message.body.slice(0, 100)),
      el("button", { class: "link-button", type: "button", onclick: () => chooseReply() }, t("Annuler")));
    input.focus();
  }

  async function toggle() {
    if (action.disabled) return;
    if (!ctx && !mine && !confirm(t("Bloquer les messages privés avec cette personne pour toutes les candidatures ?"))) return;
    action.disabled = true;
    try {
      if (ctx) await api("POST", "/teams/" + ctx.team.id + "/share-calendar", {});
      else await api("PUT", url + "/block", { blocked: !mine });
      if (reading) refresh = true;
      else read();
    } catch (error) {
      if (!unavailable(error)) showFailure(status, error.message, () => read());
    } finally { action.disabled = false; }
  }

  const messagesById = new Map();
  function bubble(message) {
    messagesById.set(message.id, message.body);
    const link = message.kind && ctx ? el("button", {
      type: "button", class: "link-button", onclick: () => {
        dialog.close();
        ctx.open(message.kind === "LINEUP" ? "composition" : "calendrier", message.event_id);
      },
    }, message.kind === "LINEUP" ? t("Voir la composition") : t("Voir le calendrier")) : null;
    return el("div", { class: message.mine ? "chat-message mine" : "chat-message" },
      el("small", {}, message.mine ? t("Toi") : message.author || name, " ",
        el("time", { datetime: message.created_at }, date.format(new Date(message.created_at)))),
      message.reply_to ? el("blockquote", { dir: "auto" }, messagesById.get(message.reply_to)?.slice(0, 100) || t("Réponse à un message précédent")) : null,
      el("p", { dir: "auto" }, message.kind === "LINEUP" ? t("Composition publiée.") : message.body),
      link, el("button", { type: "button", class: "link-button chat-respond", onclick: () => chooseReply(message) }, t("Répondre")));
  }

  async function markAsRead() {
    if (seen === last || !last || revoked || document.hidden || !dialog.open ||
        history.scrollHeight - history.scrollTop - history.clientHeight > 48) return;
    const current = last;
    seen = current;
    try { await api("POST", url + "/read", { id: current }); }
    catch { if (seen === current) seen = null; }
  }
  history.addEventListener("scroll", markAsRead, { passive: true });

  async function read(older = false) {
    if (!dialog.open || revoked || document.hidden || reading) return;
    clearTimeout(timer);
    reading = true;
    const requestRevision = revision;
    if (older) previous.disabled = true;
    const query = older ? "?before=" + first : last ? "?after=" + last : "";
    try {
      const data = await api("GET", url + query);
      const { messages, has_more: more } = data;
      if (!dialog.open || revoked || requestRevision !== revision) return;
      dialog.classList.remove("checking");
      const height = history.scrollHeight;
      const atEnd = height - history.scrollTop - history.clientHeight < 48;
      const nodes = messages.map(bubble);
      if (!first || older) {
        first = messages[0]?.id ?? first;
        previous.hidden = !more;
      }
      if (older) {
        log.prepend(...nodes);
        history.scrollTop += history.scrollHeight - height;
      } else {
        log.append(...nodes);
        last = messages.at(-1)?.id ?? last;
        if (more && query) refresh = true;
      }
      blocked = Boolean(data.blocked);
      mine = Boolean(data.blocked_by_me);
      dialog.classList.toggle("chat-blocked", blocked);
      action.hidden = ctx ? !ctx.team.staff : blocked && !mine;
      action.textContent = ctx ? t("Partager le calendrier") : mine ? t("Débloquer") : t("Bloquer");
      form.hidden = blocked;
      status.classList.remove("form-error");
      status.hidden = Boolean(last) && !blocked;
      const empty = blocked ? t("Envoi désactivé pour cette discussion.") : t("Aucun message pour le moment.");
      if (!status.hidden && status.textContent !== empty) status.textContent = empty;
      if (!older && nodes.length && (atEnd || messages.at(-1).mine)) history.scrollTop = history.scrollHeight;
      if (!older) markAsRead();
    } catch (error) {
      if (dialog.open && !revoked && !unavailable(error)) showFailure(status, error.message, () => read(older));
    } finally {
      previous.disabled = false;
      reading = false;
      if (dialog.open && !revoked && !document.hidden) timer = setTimeout(read, refresh ? 0 : 5000);
      refresh = false;
    }
  }

  onSubmit(form, async ({ body }) => {
    try {
      // Si la connexion tombe après l'insertion, réessayer la même saisie ne crée pas de doublon.
      if (!pending || pending.body !== body || pending.reply_to !== reply) {
        pending = { body, reply_to: reply, client_id: crypto.randomUUID?.() };
      }
      const sent = pending;
      await api("POST", url, sent);
      if (!dialog.open || revoked) return;
      pending = null;
      if (reply === sent.reply_to) chooseReply();
      if (input.value === body) input.value = "";
      input.focus();
      // Relire depuis le dernier id connu inclut aussi une réponse simultanée.
      if (reading) refresh = true;
      else read();
    } catch (error) {
      if (dialog.open && error.status === 403) read();
      else if (dialog.open && !unavailable(error)) throw error;
    }
  });

  // Après un changement d'onglet, revérifier les droits avant de réafficher
  // l'historique, y compris si une requête était en cours au départ.
  function resume() {
    if (revoked) return;
    if (document.hidden) {
      revision++;
      clearTimeout(timer);
      dialog.classList.add("checking");
      status.hidden = false;
      status.textContent = t("Chargement…");
    } else if (reading) refresh = true;
    else read();
  }
  const close = () => dialog.close();
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pagehide", close);
  dialog.addEventListener("close", () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("pagehide", close);
    dialog.remove();
    document.dispatchEvent(new Event("chatclosed"));
  });
  document.body.append(dialog);
  dialog.showModal();
  read();
}
