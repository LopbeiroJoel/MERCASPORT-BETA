// Confirmer son adresse e-mail, depuis le lien reçu.
import { api } from "./api.js";
import { account } from "./layout.js";
import { t } from "./i18n.js";
import { el } from "./ui.js";

// Le jeton est après « # » dans l'adresse. On l'enlève de la barre d'adresse
// pour qu'il ne reste pas dans l'historique du navigateur.
const token = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
// Un autre lien collé dans le même onglet ne change que la partie après « # » : on recharge la page.
addEventListener("hashchange", () => location.reload());

const status = document.getElementById("status");
const next = document.getElementById("next");

try {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error(t("Ce lien est incomplet : copie-le en entier depuis l’e-mail."));
  const { email } = await api("POST", "/auth/verify-email", { token });
  status.textContent = t("C’est fait : {email} est confirmée.", { email });
  if (!account) next.append(el("a", { class: "button", href: "connexion.html" }, t("Se connecter")));
  else if (account.role === "club") next.append(el("a", { class: "button", href: "publier.html" }, t("Publier une annonce")));
  else next.append(el("a", { class: "button", href: "offres.html" }, t("Voir les offres")));
} catch (error) {
  status.textContent = error.message;
  next.append(account
    ? el("a", { href: "profil.html" }, t("Demander un nouveau lien depuis mon profil"))
    : el("a", { href: "connexion.html?retour=profil.html" }, t("Me connecter pour demander un nouveau lien")));
}
next.hidden = false;
