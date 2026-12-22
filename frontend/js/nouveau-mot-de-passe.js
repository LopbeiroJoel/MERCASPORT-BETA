// Nouveau mot de passe, depuis le lien reçu par e-mail.
import { api } from "./api.js";
import "./layout.js";
import { t } from "./i18n.js";
import { el, onSubmit } from "./ui.js";
import { checkNewPassword } from "./password.js";

// Le jeton est après « # » dans l'adresse. On l'enlève de la barre d'adresse
// pour qu'il ne reste pas dans l'historique du navigateur.
const token = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
// Un autre lien collé dans le même onglet ne change que la partie après « # » : on recharge la page.
addEventListener("hashchange", () => location.reload());

const form = document.getElementById("form");
const help = document.getElementById("help");
const status = document.getElementById("status");

function showStatus(...content) {
  status.replaceChildren(...content);
  status.hidden = false;
  form.hidden = help.hidden = true;
}

if (!/^[a-f0-9]{64}$/.test(token)) {
  showStatus(t("Ce lien est incomplet : copie-le en entier depuis l’e-mail, ou "),
    el("a", { href: "mot-de-passe-oublie.html" }, t("demande un nouveau lien")), ".");
} else {
  form.hidden = help.hidden = false;
  onSubmit(form, async data => {
    checkNewPassword(data.password);
    await api("POST", "/auth/reset-password", { token, password: data.password });
    form.reset();
    showStatus(t("Mot de passe changé. "), el("a", { href: "connexion.html" }, t("Connecte-toi")), t(" avec le nouveau."));
  });
}
