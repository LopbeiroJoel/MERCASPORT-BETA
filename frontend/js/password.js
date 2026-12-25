// Les champs « mot de passe » de toutes les pages : le bouton « Afficher », et les règles d'un nouveau mot de passe.
import { t } from "./i18n.js";
import { validPassword } from "./password-rules.mjs";
import { button, fieldError } from "./ui.js";

// Le nom complet du bouton, pour les lecteurs d'écran : une page peut avoir trois mots de passe à écrire.
function names({ name, autocomplete }) {
  if (name === "confirm_password") {
    return [t("Afficher la confirmation du mot de passe"), t("Masquer la confirmation du mot de passe")];
  }
  if (autocomplete === "new-password") return [t("Afficher le nouveau mot de passe"), t("Masquer le nouveau mot de passe")];
  return [t("Afficher le mot de passe actuel"), t("Masquer le mot de passe actuel")];
}

// Le bouton agit uniquement sur son champ, sans remplacer la saisie ni soumettre le formulaire.
for (const input of document.querySelectorAll('input[type="password"]')) {
  const toggle = button("", () => display(input.type === "password"));
  const [show, hide] = names(input);
  toggle.setAttribute("aria-controls", input.id);
  input.closest(".field").classList.add("password-field");
  input.after(toggle);
  input.spellcheck = false;
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("autocorrect", "off");

  function display(visible) {
    input.type = visible ? "text" : "password";
    toggle.textContent = visible ? t("Masquer") : t("Afficher");
    toggle.setAttribute("aria-label", visible ? hide : show);
  }
  display(false);
  input.form.addEventListener("reset", () => display(false));
}

// La connexion et la confirmation du mot de passe actuel acceptent les anciens mots de passe.
export function checkNewPassword(value) {
  if (validPassword(value)) return;
  throw fieldError("password",
    t("Utilise 10 à 200 caractères avec au moins une majuscule, une minuscule, un chiffre et un caractère spécial. Les espaces ne comptent pas comme caractères spéciaux."));
}
