// Le début de l'inscription : une adresse e-mail, et le serveur envoie un lien pour la confirmer.
// La suite est sur verifier-email.html (le mot de passe), puis sur mon-parcours.html (le CV ou la fiche du club).
import { api } from "./api.js";
import { t } from "./i18n.js";
import { drawPlay, sportOfOrigin } from "./passe.js";
import { afterLogin, byId, onSubmit, say } from "./ui.js";

// Le terrain, tout de suite : il n'a pas besoin du serveur.
const goTo = drawPlay(byId("play"), sportOfOrigin(), 1);

const form = byId("form");
const address = form.elements.email;
const submit = form.querySelector("[type=submit]");
const edit = byId("edit");                             // « Changer d'adresse », une fois le lien envoyé
const status = byId("status");
const retour = new URLSearchParams(location.search).get("retour");
byId("other").search = location.search;

// Le même formulaire, avant et après l'envoi du lien.
function showRequest(sent) {
  goTo(sent ? 2 : 1);                                  // le lien est parti : le ballon fait la première passe
  byId("title").textContent = sent ? t("Vérifie ta boîte mail") : t("Crée ton compte");
  byId("intro").hidden = sent;
  form.querySelector(".form-note").hidden = sent;
  byId("email-hint").textContent = sent
    ? t("Pense à vérifier tes courriers indésirables. Seul le dernier lien fonctionne.")
    : t("Le lien de confirmation est valable 30 minutes.");
  edit.hidden = !sent;
  address.readOnly = sent;
  submit.textContent = sent ? t("Renvoyer le lien") : t("Recevoir le lien");
}

edit.addEventListener("click", () => {
  status.hidden = true;
  form.querySelector(".form-error").hidden = true;
  showRequest(false);
  address.focus();
  address.select();
});

onSubmit(form, async ({ email }) => {
  const resending = address.readOnly;
  status.hidden = true;
  address.readOnly = edit.disabled = true;
  try {
    await api("POST", "/auth/register", { email, ...(retour && { retour }) });
    showRequest(true);
    // Le même message protège les adresses déjà inscrites.
    say(status, resending ? t("Si cette adresse est disponible, tu recevras un nouveau lien valable 30 minutes.")
      : t("Si cette adresse est disponible, tu recevras un lien valable 30 minutes."));
  } catch (error) {
    address.readOnly = resending;
    throw error;
  } finally {
    edit.disabled = false;
  }
});

// Le menu, puis le compte (voir connexion.js). Déjà connecté : pas besoin de s'inscrire.
const { account } = await import("./layout.js");
if (account) location.replace(afterLogin(account));
