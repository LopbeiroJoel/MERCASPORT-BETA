// Les petits morceaux de page que tous les scripts fabriquent : un élément, un bouton, un champ, un texte à déplier.
// Ce fichier n'importe rien : tous les autres peuvent s'en servir.

export const byId = id => document.getElementById(id);

// Crée un élément HTML : el("p", { class: "note" }, "Bonjour").
// Le texte est ajouté comme du texte, jamais comme du HTML : un visiteur
// ne peut donc pas glisser du code dans une annonce (attaque dite « XSS »).
// Un attribut ou un enfant vide n'est pas écrit : on peut donc donner « condition ? valeur : null ».
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "onclick") node.addEventListener("click", value);
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
}

// Un bouton. Si on ne donne pas de style, il a l'air d'un lien.
export const button = (text, onclick, style = "link-button") =>
  el("button", { type: "button", class: style, onclick }, text);

// Un champ et son nom. Un champ qui a un identifiant est désigné par son nom ; sinon, le nom l'entoure.
// hint : une aide écrite sous le champ, lue aussi par les lecteurs d'écran.
export function field(label, control, hint) {
  if (!control.id) return el("div", { class: "field" }, el("label", {}, label, control));
  const help = hint ? el("small", { id: control.id + "-hint" }, hint) : null;
  if (help) control.setAttribute("aria-describedby", help.id);
  return el("div", { class: "field" }, el("label", { for: control.id }, label), control, help);
}

// Une remarque, en petit et en gris.
export const note = (...content) => el("p", { class: "form-note" }, ...content);

// La ligne où l'erreur s'écrira. Elle est cachée en attendant.
export const errorLine = () => el("p", { class: "form-error", role: "alert", hidden: "" });

// Écrit un message dans une ligne cachée, et la montre.
export function say(line, message) {
  line.textContent = message;
  line.hidden = false;
}

// Un titre à toucher pour déplier la suite.
export const disclosure = (title, ...content) => el("details", {}, el("summary", {}, title), ...content);

// Une liste de faits : « Ville : Colmar ». Un fait vide n'est pas écrit, mais zéro en est un (« Buts : 0 »).
// list : une liste qui est déjà dans la page, à compléter.
export function facts(pairs, list = el("dl", { class: "facts" })) {
  for (const [name, value] of pairs) {
    if (value || value === 0) list.append(el("dt", {}, name), el("dd", {}, value));
  }
  return list;
}
