import { api } from "./api.js";
import { t } from "./i18n.js";
import { el, onSubmit } from "./ui.js";
import { checkNewPassword } from "./password.js";

// Retirer le secret de l'historique avant de charger le compte et le menu.
const token = location.hash.slice(1);
history.replaceState(null, "", location.pathname + location.search);
addEventListener("hashchange", () => location.reload());

const params = new URLSearchParams(location.search);
const registration = params.get("inscription") === "1";
const retour = params.get("retour");
const query = retour ? "?retour=" + encodeURIComponent(retour) : "";
const form = document.getElementById("form");
const status = document.getElementById("status");
const next = document.getElementById("next");
const { account } = await import("./layout.js");

function requestNewLink() {
  next.replaceChildren(el("a", { href: "inscription.html" + query }, t("Demander un nouveau lien")));
  next.hidden = false;
}

async function choosePassword() {
  // Cette vérification laisse le lien utilisable si l'onglet est fermé avant la saisie.
  const { email } = await api("POST", "/auth/registration/check", { token });
  const title = t("Choisis ton mot de passe");
  document.getElementById("title").textContent = title;
  document.title = title + ", MercaSport";
  status.hidden = true;
  form.elements.email.value = email;
  if (retour?.split("?")[0] === "publier.html") form.elements.role.value = "club";
  form.hidden = false;

  onSubmit(form, async ({ password, confirm_password, role }) => {
    checkNewPassword(password);
    if (password !== confirm_password) {
      const error = new Error(t("Les deux mots de passe doivent être identiques."));
      error.field = "confirm_password";
      throw error;
    }
    try {
      await api("POST", "/auth/registration/finish", { token, password, role });
    } catch (error) {
      if (error.status === 400 && !error.field) requestNewLink();
      throw error;
    }
    form.reset();
    location.replace("mon-parcours.html" + query);
  });
}

async function confirmAddress() {
  const { email } = await api("POST", "/auth/verify-email", { token });
  status.textContent = t("C’est fait : {email} est confirmée.", { email });
  if (!account) next.append(el("a", { class: "button", href: "connexion.html" }, t("Se connecter")));
  else if (account.role === "club") next.append(el("a", { class: "button", href: "publier.html" }, t("Publier une annonce")));
  else next.append(el("a", { class: "button", href: "offres.html" }, t("Voir les offres")));
  next.hidden = false;
}

try {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error(t("Ce lien est incomplet : copie-le en entier depuis l’e-mail."));
  if (registration) await choosePassword();
  else await confirmAddress();
} catch (error) {
  status.textContent = error.message;
  if (registration) requestNewLink();
  else {
    next.append(account
      ? el("a", { href: "profil.html" }, t("Demander un nouveau lien depuis mon profil"))
      : el("a", { href: "connexion.html?retour=profil.html" }, t("Me connecter pour demander un nouveau lien")));
    next.hidden = false;
  }
}
