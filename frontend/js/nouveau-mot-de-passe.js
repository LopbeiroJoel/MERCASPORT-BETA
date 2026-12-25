// Nouveau mot de passe, depuis le lien reçu par e-mail.
import { api } from "./api.js";
import "./layout.js";
import { t } from "./i18n.js";
import { checkNewPassword } from "./password.js";
import { isSecret, takeSecret } from "./secret-link.js";
import { byId, el, onSubmit } from "./ui.js";

const token = takeSecret();
const form = byId("form");
const help = byId("help");
const status = byId("status");

function showStatus(...content) {
  status.replaceChildren(...content);
  status.hidden = false;
  form.hidden = help.hidden = true;
}

if (isSecret(token)) {
  form.hidden = help.hidden = false;
  onSubmit(form, async data => {
    checkNewPassword(data.password);
    await api("POST", "/auth/reset-password", { token, password: data.password });
    form.reset();
    showStatus(t("Mot de passe changé. "), el("a", { href: "connexion.html" }, t("Connecte-toi")), t(" avec le nouveau."));
  });
} else {
  showStatus(t("Ce lien est incomplet : copie-le en entier depuis l’e-mail, ou "),
    el("a", { href: "mot-de-passe-oublie.html" }, t("demande un nouveau lien")), ".");
}
