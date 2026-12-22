// Petites fonctions partagées par plusieurs pages.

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

export const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;

// « aujourd'hui », « hier », « il y a 3 jours », puis la date.
export function since(isoDate) {
  const midnight = date => new Date(date).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(isoDate)) / 86400000);
  if (days <= 0) return "aujourd’hui";
  if (days === 1) return "hier";
  if (days < 7) return `il y a ${days} jours`;
  return "le " + new Date(isoDate).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
}

export const STATUS = { pending: "En attente", accepted: "Acceptée", rejected: "Refusée" };

export const bib = code => el("span", { class: "bib", "aria-hidden": "true" }, code);

// Une ligne de la liste d'annonces.
export function adRow(ad) {
  return el("li", {},
    el("a", { class: "ad-row", href: `offre.html?id=${ad.id}` },
      el("span", { class: "division" }, ad.division),
      bib(ad.position_code),
      el("div", {}, el("h3", {}, ad.title), el("p", {}, `${ad.club}, ${ad.city}`)),
      el("span", { class: "side" }, since(ad.created_at))));
}

// Remplit un <select> avec les postes de la base.
export function fillPositions(select, positions) {
  select.append(...positions.map(position => el("option", { value: position.code }, position.label)));
}

// Le message quand une règle du HTML n'est pas respectée.
function explain(field) {
  if (field.validity.valueMissing) return "champ à remplir.";
  if (field.validity.tooShort) return `${field.minLength} caractères minimum.`;
  return "vérifie ce que tu as écrit, par exemple nom@club.fr.";     // il reste le format de l'e-mail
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
    if (invalid) return showError(`${invalid.labels[0].textContent} : ${explain(invalid)}`, invalid);

    button.disabled = true;                            // évite un double envoi
    try {
      await send(Object.fromEntries(new FormData(form)));
    } catch (error) {
      showError(error.message, error.field && form.elements[error.field]);
    } finally {
      button.disabled = false;
    }
  });
}

// Après connexion, on revient à la page de départ. On n'accepte qu'une page
// de notre site : sinon un lien piégé pourrait envoyer ailleurs.
export function nextPage(role) {
  const wanted = new URLSearchParams(location.search).get("retour") || "";
  if (/^[a-z]+\.html(\?id=\d+)?$/.test(wanted)) return wanted;
  return role === "club" ? "club.html" : "offres.html";
}
