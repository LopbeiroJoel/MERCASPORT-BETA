import { api } from "./api.js";
import { t } from "./i18n.js";
import { onSubmit, nextPage } from "./ui.js";
import { drawPlay, sportOfOrigin } from "./passe.js";

// Le terrain, tout de suite : il n'a pas besoin du serveur.
const goTo = drawPlay(document.getElementById("play"), sportOfOrigin(), 1);

const form = document.getElementById("form");
const address = form.elements.email;
const submit = form.querySelector("[type=submit]");
const edit = document.getElementById("edit");
const status = document.getElementById("status");
const retour = new URLSearchParams(location.search).get("retour");
document.getElementById("other").search = location.search;

function showRequest(sent) {
  goTo(sent ? 2 : 1);                                  // le lien est parti : le ballon fait la première passe
  document.getElementById("title").textContent = sent ? t("Vérifie ta boîte mail") : t("Crée ton compte");
  document.getElementById("intro").hidden = sent;
  form.querySelector(".form-note").hidden = sent;
  document.getElementById("email-hint").textContent = sent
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
    status.textContent = resending
      ? t("Si cette adresse est disponible, tu recevras un nouveau lien valable 30 minutes.")
      : t("Si cette adresse est disponible, tu recevras un lien valable 30 minutes.");
    status.hidden = false;
  } catch (error) {
    address.readOnly = resending;
    throw error;
  } finally {
    edit.disabled = false;
  }
});

const { account } = await import("./layout.js");
if (account) {
  const incomplete = account.role !== "admin" && !account.profile;
  location.replace(incomplete ? "mon-parcours.html" + location.search : nextPage(account.role));
}
