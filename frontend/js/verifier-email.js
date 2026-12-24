import { api } from "./api.js";
import { t } from "./i18n.js";
import { el, onSubmit } from "./ui.js";
import { checkNewPassword } from "./password.js";
import { PASSWORD_RULES } from "./password-rules.mjs";
import { drawPlay, sportOfOrigin } from "./passe.js";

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
let goTo;
if (registration) {
  document.getElementById("layout").className = "signup";
  document.getElementById("side").className = "signup-side";
  goTo = drawPlay(document.getElementById("play"), sportOfOrigin(), 2);
}
const { account } = await import("./layout.js");

function requestNewLink() {
  next.replaceChildren(el("a", { href: "inscription.html" + query }, t("Demander un nouveau lien")));
  next.hidden = false;
}

// Une chasuble s'allume pour chaque règle respectée, pendant la saisie.
function showRules() {
  const labels = {
    length: t("10 caractères"), upper: t("une majuscule"), lower: t("une minuscule"),
    digit: t("un chiffre"), special: t("un caractère spécial, comme ! ou ?"),
  };
  const items = Object.keys(PASSWORD_RULES).map(name => el("li", { "data-rule": name }, el("i", { class: "bib" }), labels[name]));
  document.getElementById("rules").replaceChildren(...items);
  const { password } = form.elements;
  const update = () => items.forEach(item => item.classList.toggle("ok", PASSWORD_RULES[item.dataset.rule](password.value)));
  password.addEventListener("input", update);
  form.addEventListener("reset", () => setTimeout(update));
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
  showRules();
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
  if (registration) {
    requestNewLink();
    goTo(1);                                           // il faut un nouveau lien : le ballon revient à l'e-mail
  }
  else {
    next.append(account
      ? el("a", { href: "profil.html" }, t("Demander un nouveau lien depuis mon profil"))
      : el("a", { href: "connexion.html?retour=profil.html" }, t("Me connecter pour demander un nouveau lien")));
    next.hidden = false;
  }
}
