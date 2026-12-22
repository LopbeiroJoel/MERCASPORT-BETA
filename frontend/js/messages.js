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

function openChat(id, name, ad) {
  const url = `/applications/${id}/messages`;
  const status = el("p", { role: "status" }, t("Chargement…"));
  const previous = el("button", {
    type: "button", class: "link-button", hidden: true, onclick: () => read(true),
  }, t("Messages précédents"));
  const log = el("div", { role: "log", "aria-label": t("Discuter avec {name}", { name }) });
  const history = el("div", { class: "chat-history", tabindex: 0 }, previous, status, log);
  const input = el("textarea", {
    name: "body", id: "chat-body", rows: 2, required: true, maxlength: 2000, placeholder: t("Message"),
  });
  const form = el("form", { method: "post", novalidate: true, hidden: true },
    el("p", { class: "form-error", role: "alert", hidden: true }),
    el("label", { for: input.id, class: "visually-hidden" }, t("Message")),
    input, el("button", { class: "button", type: "submit" }, t("Envoyer")));
  const dialog = el("dialog", { class: "chat-dialog", "data-sport": ad.sport_code, "aria-labelledby": "chat-title" },
    el("header", {},
      el("div", {}, el("h2", { id: "chat-title" }, name), el("p", {}, ad.title)),
      el("button", { type: "button", class: "link-button", onclick: () => dialog.close() }, t("Fermer"))),
    history, form);

  let timer, first, last, reading = false, refresh = false, revoked = false;
  let revision = 0;
  function unavailable(error) {
    if (![401, 403, 404].includes(error.status)) return false;
    revoked = true;
    clearTimeout(timer);
    log.replaceChildren();
    form.remove();
    previous.remove();
    status.hidden = false;
    status.textContent = error.message;
    return true;
  }

  function bubble(message) {
    return el("div", { class: message.mine ? "chat-message mine" : "chat-message" },
      el("small", {}, message.mine ? t("Toi") : name, " ",
        el("time", { datetime: message.created_at }, date.format(new Date(message.created_at)))),
      el("p", { dir: "auto" }, message.body));
  }

  async function read(older = false) {
    if (!dialog.open || revoked || document.hidden || reading) return;
    clearTimeout(timer);
    reading = true;
    const requestRevision = revision;
    if (older) previous.disabled = true;
    const query = older ? "?before=" + first : last ? "?after=" + last : "";
    try {
      const { messages, has_more: more } = await api("GET", url + query);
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
      form.hidden = false;
      status.classList.remove("form-error");
      status.hidden = Boolean(last);
      const empty = t("Aucun message pour le moment.");
      if (!last && status.textContent !== empty) status.textContent = empty;
      if (!older && nodes.length && (atEnd || messages.at(-1).mine)) history.scrollTop = history.scrollHeight;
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
      await api("POST", url, { body });
      if (!dialog.open || revoked) return;
      if (input.value === body) input.value = "";
      input.focus();
      // Relire depuis le dernier id connu inclut aussi une réponse simultanée.
      if (reading) refresh = true;
      else read();
    } catch (error) {
      if (dialog.open && !unavailable(error)) throw error;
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
  });
  document.body.append(dialog);
  dialog.showModal();
  read();
}
