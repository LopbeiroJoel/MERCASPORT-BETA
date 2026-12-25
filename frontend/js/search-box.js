// La recherche du haut de page : un champ, et la liste des rubriques qui correspondent.
// Le champ conserve le focus. Les flèches parcourent les options, Échap referme la liste.
// Ce qu'on y trouve est dans search.js.
import { t } from "./i18n.js";
import { el } from "./ui.js";
import { unfoldSearch } from "./motion.js";
import { searchOptions, selectedOption } from "./search.js";

// actions : ce que font « Changer de langue » et « Se déconnecter », qui ne sont pas des pages.
// roomy : la taille d'écran où le champ est déjà ouvert, dans le menu. Ailleurs, on touche la loupe pour l'ouvrir.
export function createSearch(actions, roomy) {
  const title = t("Rechercher sur le site");
  const input = el("input", {
    id: "site-search", type: "text", name: "q", role: "combobox", maxlength: 100,
    placeholder: t("Rechercher"), "aria-label": title, autocomplete: "off", enterkeyhint: "search",
    "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": "site-options",
  });
  const submit = el("button", { type: "submit", "aria-label": t("Rechercher") },
    el("img", { src: "img/loupe.svg", alt: "" }));
  const list = el("ul", { id: "site-options", role: "listbox", "aria-label": t("Rubriques et actions"), hidden: true });
  const form = el("form", { class: "site-search", role: "search", "aria-label": title, action: "offres.html" },
    input, submit, list);

  let links = [];                                      // toutes les rubriques, données par layout.js
  let options = [];                                    // celles qui correspondent au texte écrit
  let selected = -1;                                   // celle que les flèches ont choisie ; -1 : aucune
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
    // Après la dernière, on revient à la première, et l'inverse.
    if (event.key === "ArrowDown") selected = (selected + 1) % options.length;
    else selected = selected <= 0 ? options.length - 1 : selected - 1;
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

  unfoldSearch(form, submit, input, roomy);
  return {
    form,
    update(next) {
      links = next;
      if (!list.hidden) show();
    },
  };
}
