import { t } from "./i18n.js";
import { el } from "./ui.js";
import { validPassword } from "./password-rules.mjs";

// Le bouton agit uniquement sur son champ, sans remplacer la saisie ni soumettre le formulaire.
for (const input of document.querySelectorAll('input[type="password"]')) {
  const button = el("button", { type: "button", class: "link-button", "aria-controls": input.id });
  input.closest(".field").classList.add("password-field");
  input.after(button);
  input.spellcheck = false;
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("autocorrect", "off");

  function display(visible) {
    input.type = visible ? "text" : "password";
    button.textContent = visible ? t("Masquer") : t("Afficher");
    let label;
    if (input.name === "confirm_password") {
      label = visible ? t("Masquer la confirmation du mot de passe") : t("Afficher la confirmation du mot de passe");
    } else if (input.autocomplete === "new-password") {
      label = visible ? t("Masquer le nouveau mot de passe") : t("Afficher le nouveau mot de passe");
    } else {
      label = visible ? t("Masquer le mot de passe actuel") : t("Afficher le mot de passe actuel");
    }
    button.setAttribute("aria-label", label);
  }

  display(false);
  button.addEventListener("click", () => display(input.type === "password"));
  input.form.addEventListener("reset", () => display(false));
}

// La connexion et la confirmation du mot de passe actuel acceptent les anciens mots de passe.
export function checkNewPassword(value) {
  if (validPassword(value)) return;
  const error = new Error(t("Utilise 10 à 200 caractères avec au moins une majuscule, une minuscule, un chiffre et un caractère spécial. Les espaces ne comptent pas comme caractères spéciaux."));
  error.field = "password";
  throw error;
}
