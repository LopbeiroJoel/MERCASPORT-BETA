// Mot de passe oublié : demande un lien par e-mail.
import { api } from "./api.js";
import { t, tMessage } from "./i18n.js";
import { byId, onSubmit, say } from "./ui.js";

const form = byId("form");
const success = form.querySelector(".form-success");

// Branché tout de suite, avant d'attendre le serveur (voir connexion.js).
onSubmit(form, async data => {
  success.hidden = true;
  // Le serveur répond la même chose, que le compte existe ou non.
  const { message } = await api("POST", "/auth/forgot-password", data);
  say(success, t("{message} Pense à regarder dans tes courriers indésirables.", { message: tMessage(message) }));
});

// Le menu et le pied de page, ensuite : layout.js attend la réponse du serveur.
await import("./layout.js");
