// La page du lien reçu par e-mail. Elle sert deux fois :
// - pendant l'inscription (« ?inscription=1 »), on y choisit son mot de passe ;
// - ensuite, elle confirme l'adresse d'un compte qui existe déjà.
import { api } from "./api.js";
import { t } from "./i18n.js";
import { drawPlay, sportOfOrigin } from "./passe.js";
import { checkNewPassword } from "./password.js";
import { PASSWORD_RULES } from "./password-rules.mjs";
import { isSecret, takeSecret } from "./secret-link.js";
import { byId, el, fieldError, onSubmit } from "./ui.js";

const token = takeSecret();                            // avant de charger le compte et le menu
const params = new URLSearchParams(location.search);
const registration = params.get("inscription") === "1";
const retour = params.get("retour");
const query = retour ? "?retour=" + encodeURIComponent(retour) : "";
const form = byId("form");
const status = byId("status");
const next = byId("next");                             // la suite : un bouton ou un lien, sous le message
let goTo;
if (registration) {
  byId("layout").className = "signup";
  byId("side").className = "signup-side";
  goTo = drawPlay(byId("play"), sportOfOrigin(), 2);
}
const { account } = await import("./layout.js");

function showNext(href, text, style) {
  next.replaceChildren(el("a", { href, class: style }, text));
  next.hidden = false;
}
const requestNewLink = () => showNext("inscription.html" + query, t("Demander un nouveau lien"));

// ----- Pendant l'inscription : le mot de passe -----

// Une chasuble s'allume pour chaque règle respectée, pendant la saisie.
function showRules() {
  const labels = {
    length: t("10 caractères"), upper: t("une majuscule"), lower: t("une minuscule"),
    digit: t("un chiffre"), special: t("un caractère spécial, comme ! ou ?"),
  };
  const items = Object.keys(PASSWORD_RULES).map(rule =>
    el("li", { "data-rule": rule }, el("i", { class: "bib" }), labels[rule]));
  byId("rules").replaceChildren(...items);
  const { password } = form.elements;
  function update() {
    for (const item of items) item.classList.toggle("ok", PASSWORD_RULES[item.dataset.rule](password.value));
  }
  password.addEventListener("input", update);
  form.addEventListener("reset", () => setTimeout(update));
}

async function choosePassword() {
  // Cette vérification laisse le lien utilisable si l'onglet est fermé avant la saisie.
  const { email } = await api("POST", "/auth/registration/check", { token });
  const title = t("Choisis ton mot de passe");
  byId("title").textContent = title;
  document.title = title + ", MercaSport";
  status.hidden = true;
  form.elements.email.value = email;
  if (retour?.split("?")[0] === "publier.html") form.elements.role.value = "club";
  showRules();
  form.hidden = false;

  onSubmit(form, async ({ password, confirm_password, role }) => {
    checkNewPassword(password);
    if (password !== confirm_password) {
      throw fieldError("confirm_password", t("Les deux mots de passe doivent être identiques."));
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

// ----- Pour un compte qui existe : l'adresse est confirmée -----

async function confirmAddress() {
  const { email } = await api("POST", "/auth/verify-email", { token });
  status.textContent = t("C’est fait : {email} est confirmée.", { email });
  if (!account) showNext("connexion.html", t("Se connecter"), "button");
  else if (account.role === "club") showNext("publier.html", t("Publier une annonce"), "button");
  else showNext("offres.html", t("Voir les offres"), "button");
}

try {
  if (!isSecret(token)) throw new Error(t("Ce lien est incomplet : copie-le en entier depuis l’e-mail."));
  await (registration ? choosePassword() : confirmAddress());
} catch (error) {
  status.textContent = error.message;
  if (registration) {
    requestNewLink();
    goTo(1);                                           // il faut un nouveau lien : le ballon revient à l'e-mail
  } else if (account) showNext("profil.html", t("Demander un nouveau lien depuis mon profil"));
  else showNext("connexion.html?retour=profil.html", t("Me connecter pour demander un nouveau lien"));
}
