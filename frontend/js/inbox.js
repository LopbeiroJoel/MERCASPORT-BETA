// La messagerie privée : la liste des discussions, une par candidature acceptée.
// La fenêtre de discussion est dans messages.js.
import { api } from "./api.js";
import { t } from "./i18n.js";
import { requireAccount } from "./layout.js";
import { chatButton } from "./messages.js";
import { byId, el, showFailure } from "./ui.js";

const EVERY = 15000;                                   // la liste se met à jour toutes les 15 secondes
const status = byId("status");
const list = byId("conversations");
let timer;
let revision = 0;                                      // la dernière demande : une réponse plus ancienne est oubliée
let shown;                                             // la liste affichée, en texte : on redessine si elle change

const conversationItem = item => el("li", { class: "inbox-row" },
  el("div", {},
    el("h2", {}, item.name),
    el("p", {}, item.title),
    item.body ? el("p", { dir: "auto" }, item.body.slice(0, 120)) : null,
    item.unread ? el("strong", {}, t("Non lus : {n}", { n: item.unread })) : null),
  chatButton(item.application_id, item.name, item));

// Redessine la liste, sans faire perdre sa place au clavier.
function draw(conversations) {
  const focused = [...list.querySelectorAll("button")].indexOf(document.activeElement);
  list.replaceChildren(...conversations.map(conversationItem));
  if (focused >= 0) list.querySelectorAll("button")[focused]?.focus({ preventScroll: true });
}

async function update() {
  clearTimeout(timer);
  const current = ++revision;
  if (document.hidden || document.querySelector(".chat-dialog[open]")) return;
  try {
    const { conversations } = await api("GET", "/my/conversations");
    if (revision !== current || document.hidden) return;
    status.hidden = conversations.length > 0;
    status.textContent = t("Une discussion s’ouvre quand une candidature est acceptée.");
    const received = JSON.stringify(conversations);
    if (received === shown) return;
    shown = received;
    draw(conversations);
  } catch (error) {
    if (current !== revision) return;
    list.replaceChildren();
    shown = undefined;
    showFailure(status, error.message, update);
  } finally {
    if (current === revision && !document.hidden) timer = setTimeout(update, EVERY);
  }
}

if (requireAccount()) {
  document.addEventListener("chatclosed", update);
  // Un onglet caché ne demande plus rien, et ne montre plus rien : la session a pu finir entre-temps.
  document.addEventListener("visibilitychange", () => {
    list.hidden = document.hidden;
    update();
  });
  update();
}
