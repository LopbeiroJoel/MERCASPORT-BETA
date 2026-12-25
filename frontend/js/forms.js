// Les formulaires : leur envoi, leurs erreurs, et ceux qui servent à plusieurs pages.
import { api } from "./api.js";
import { disclosure, el, errorLine, field, say } from "./dom.js";
import { t } from "./i18n.js";
import { showSending } from "./motion.js";

// ----- L'envoi -----

// Le message quand une règle du HTML n'est pas respectée.
function explain(control) {
  if (control.type === "checkbox" && control.validity.valueMissing) return t("coche la case.");
  if (control.validity.valueMissing) return t("champ à remplir.");
  if (control.type === "number") return control.validationMessage;
  if (control.validity.tooShort) return t("{n} caractères minimum.", { n: control.minLength });
  return t("vérifie ce que tu as écrit, par exemple nom@club.fr.");     // il reste le format de l'e-mail
}

// Une erreur à montrer sur un champ, comme celles que le serveur envoie (js/api.js). name : le nom du champ.
export const fieldError = (name, message) => Object.assign(new Error(message), { field: name });

// Branche un formulaire : vérifie, envoie, et montre l'erreur au bon endroit.
// send reçoit les réponses. S'il lance une erreur, son message s'affiche.
export function onSubmit(form, send) {
  const errorBox = form.querySelector(".form-error");
  const submit = form.querySelector("[type=submit]");

  function markInvalid(control) {
    control.setAttribute("aria-invalid", "true");
    control.focus();
  }
  function showError(message, control) {
    say(errorBox, message);
    if (control) markInvalid(control);
    else errorBox.scrollIntoView({ block: "center" });
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();                            // empêche le navigateur de recharger la page
    errorBox.hidden = true;
    form.querySelectorAll("[aria-invalid]").forEach(control => control.removeAttribute("aria-invalid"));

    // Premier contrôle, dans le navigateur, avec les règles écrites dans le HTML (required, minlength...).
    const invalid = [...form.elements].find(control => control.willValidate && !control.validity.valid);
    if (invalid) {
      // Une erreur personnalisée déjà expliquée sous le champ reste à côté de la saisie.
      if (invalid.validity.customError && invalid.hasAttribute("aria-describedby")) return markInvalid(invalid);
      return showError(t("{field} : {rule}", { field: invalid.labels[0].textContent, rule: explain(invalid) }), invalid);
    }

    submit.disabled = true;                            // évite un double envoi
    const finish = showSending(submit);                // si l'envoi dure, le bouton devient une barre
    try {
      await send(Object.fromEntries(new FormData(form)));
    } catch (error) {
      showError(error.message, error.field && form.elements[error.field]);
    } finally {
      await finish();
      submit.disabled = false;
    }
  });
}

// ----- Le choix du sport -----

// Relie le choix du sport aux listes « poste » et « division », et au champ « pied fort ».
// Renvoie la fonction de mise à jour, à appeler si on change le sport depuis le code.
export function linkSport(sports, { sport, position, division, foot }) {
  const lists = [
    { select: position, key: "positions", text: item => item.label },
    { select: division, key: "divisions", text: item => `${item.code} (${item.label})` },
  ].filter(list => list.select);
  for (const list of lists) list.first = list.select.options[0].text;   // « Tous les postes », « Choisir »...
  sport.append(...sports.map(item => el("option", { value: item.code }, item.label)));

  function update() {
    const chosen = sports.find(item => item.code === sport.value);
    for (const { select, key, text, first } of lists) {
      const items = chosen ? chosen[key] : [];
      select.replaceChildren(
        el("option", { value: "" }, chosen ? first : t("Choisis un sport")),
        ...items.map(item => el("option", { value: item.code }, text(item))));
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

// ----- Signaler, retirer -----

// Les motifs de signalement d'une annonce ou d'un club.
export const REASONS = {
  fake: t("Fausse annonce ou faux club"),
  scam: t("Demande d’argent ou arnaque"),
  abusive: t("Contenu insultant ou déplacé"),
  other: t("Autre raison"),
};

// « Signaler cette annonce », « Signaler ce club » : le même formulaire à déplier.
// url : où l'envoyer. thanks : le message qui remplace le formulaire une fois parti.
export function reportTool(url, title, thanks) {
  const reason = el("select", { id: "reason", name: "reason", required: "" },
    el("option", { value: "" }, t("Choisir")),
    ...Object.entries(REASONS).map(([code, label]) => el("option", { value: code }, label)));
  const form = el("form", { method: "post", novalidate: "" },
    errorLine(),
    field(t("Motif"), reason),
    field(t("Précisions (facultatif)"), el("textarea", { id: "details", name: "details", rows: 4, maxlength: 1000 })),
    el("button", { type: "submit", class: "button quiet" }, t("Envoyer le signalement")));
  const box = disclosure(title, form);
  onSubmit(form, async data => {
    await api("POST", url, data);
    const done = el("p", { role: "status", tabindex: "-1" }, thanks);
    box.replaceWith(done);
    done.focus();                                      // le bouton n'est plus là : le clavier repart d'ici
  });
  return box;
}

// Une décision de l'admin que le club doit comprendre : la raison est obligatoire, et le club la reçoit.
// key : un numéro, pour que chaque champ de la page ait son propre nom. send(raison) : l'action.
// name : le nom du champ, celui que le serveur donne quand il refuse la raison.
export function reasonTool({ key, title, label, hint, confirm, send, name = "reason" }) {
  const reason = el("textarea", { id: `${name}-${key}`, name, rows: 3, maxlength: 500, required: "" });
  const form = el("form", { method: "post", novalidate: "" },
    errorLine(),
    field(label, reason, hint),
    el("button", { type: "submit", class: "button" }, confirm));
  onSubmit(form, data => send(data[name]));
  return disclosure(title, form);
}

// Le même formulaire dans l'espace admin et sur la page de l'annonce. after : ce qu'on fait une fois l'annonce retirée.
export const removalTool = (adId, key, after) => reasonTool({
  key,
  title: t("Retirer l’annonce"),
  label: t("Raison du retrait"),
  hint: t("Le club la recevra par e-mail. Ne dis pas qui a fait un signalement."),
  confirm: t("Confirmer le retrait"),
  async send(reason) {
    await api("PATCH", "/admin/ads/" + adId, { is_open: false, reason });
    await after();
  },
});
