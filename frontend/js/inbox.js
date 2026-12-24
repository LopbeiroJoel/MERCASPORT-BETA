import { requireAccount } from "./layout.js";
import { api } from "./api.js";
import { el, showFailure } from "./ui.js";
import { chatButton } from "./messages.js";
import { t } from "./i18n.js";

const status = document.getElementById("status");
const list = document.getElementById("conversations");
let timer, revision = 0, signature;

async function update() {
  clearTimeout(timer);
  const current = ++revision;
  if (document.hidden || document.querySelector(".chat-dialog[open]")) return;
  try {
    const { conversations } = await api("GET", "/my/conversations");
    if (revision !== current || document.hidden) return;
    status.hidden = conversations.length > 0;
    status.textContent = t("Une discussion s’ouvre quand une candidature est acceptée.");
    const next = JSON.stringify(conversations);
    if (signature === next) return;
    signature = next;
    const index = [...list.querySelectorAll("button")].indexOf(document.activeElement);
    list.replaceChildren(...conversations.map(item => el("li", { class: "inbox-row" },
      el("div", {}, el("h2", {}, item.name), el("p", {}, item.title),
        item.body ? el("p", { dir: "auto" }, item.body.slice(0, 120)) : null,
        item.unread ? el("strong", {}, t("Non lus : {n}", { n: item.unread })) : null),
      chatButton(item.application_id, item.name, item))));
    if (index >= 0) list.querySelectorAll("button")[index]?.focus({ preventScroll: true });
  } catch (error) {
    if (current !== revision) return;
    list.replaceChildren();
    signature = undefined;
    showFailure(status, error.message, update);
  } finally {
    if (current === revision && !document.hidden) timer = setTimeout(update, 15000);
  }
}

if (requireAccount()) {
  document.addEventListener("chatclosed", update);
  document.addEventListener("visibilitychange", () => {
    list.hidden = document.hidden;
    update();
  });
  update();
}
