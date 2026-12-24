// Le champ conserve le focus. Les flèches parcourent les options, Échap referme la liste.
import { t } from "./i18n.js";
import { el } from "./ui.js";
import { unfoldSearch } from "./motion.js";
import { searchOptions, selectedOption } from "./search.js";

// roomy : la taille d'écran où le champ est déjà ouvert, dans le menu. Ailleurs, la loupe se déroule quand on la touche.
export function createSearch(actions, roomy) {
  const title = t("Rechercher sur le site");
  const input = el("input", {
    id: "site-search", type: "text", name: "q", role: "combobox", maxlength: 100,
    placeholder: t("Rechercher"), "aria-label": title, autocomplete: "off", enterkeyhint: "search",
    "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": "site-options",
  });
  const button = el("button", { type: "submit", "aria-label": t("Rechercher") },
    el("img", { src: "img/loupe.svg", alt: "" }));
  const list = el("ul", { id: "site-options", role: "listbox", "aria-label": t("Rubriques et actions"), hidden: true });
  const form = el("form", { class: "site-search", role: "search", "aria-label": title, action: "offres.html" },
    input, button, list);

  let links = [], options = [], selected = -1;
  function show() {
    options = searchOptions(links, input.value, t);
    selected = -1;
    input.removeAttribute("aria-activedescendant");
    list.replaceChildren(...options.map((item, index) => el("li", {
      role: "option", id: "site-option-" + index, "aria-selected": "false", onclick: () => choose(item),
    }, item.label)));
    list.scrollTop = 0;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    selected = -1;
  }

  function choose(option) {
    close();
    if (option.action) actions[option.action]();
    else location.href = option.href;
  }

  input.addEventListener("focus", show);
  input.addEventListener("input", show);
  input.addEventListener("click", () => { if (list.hidden) show(); });
  input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "Escape") return close();
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    if (list.hidden) show();
    if (selected !== -1) list.children[selected].setAttribute("aria-selected", "false");
    selected = event.key === "ArrowDown" ? (selected + 1) % options.length
      : selected <= 0 ? options.length - 1 : selected - 1;
    const active = list.children[selected];
    active.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", active.id);
    active.scrollIntoView({ block: "nearest" });
  });

  // Le clic sur un choix doit arriver avant que la perte du focus ne cache la liste.
  list.addEventListener("pointerdown", event => event.preventDefault());
  form.addEventListener("focusout", event => { if (!form.contains(event.relatedTarget)) close(); });
  document.addEventListener("pointerdown", event => { if (!form.contains(event.target)) close(); });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (list.hidden) show();
    const item = selectedOption(options, input.value, selected);
    if (item) choose(item);
    else input.focus();
  });

  unfoldSearch(form, button, input, roomy);
  return {
    form,
    update(next) {
      links = next;
      if (!list.hidden) show();
    },
  };
}
