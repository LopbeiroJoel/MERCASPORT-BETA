// Connexion.
import { api } from "./api.js";
import { onSubmit, nextPage } from "./ui.js";
import "./password.js";

function destination(user) {
  return user.incomplete ? "mon-parcours.html" + location.search : nextPage(user.role);
}
document.getElementById("other").search = location.search;   // garde la page de retour

// Le formulaire est branché tout de suite, avant d'attendre le serveur : sinon, envoyé trop tôt,
// le navigateur l'enverrait lui-même. (method="post" dans le HTML garde de toute façon l'e-mail
// et le mot de passe hors de l'adresse de la page.)
onSubmit(document.getElementById("form"), async data => {
  location.href = destination(await api("POST", "/auth/login", data));
});

// Le menu, puis le compte. layout.js attend la réponse du serveur : on le charge en dernier,
// avec import(). Déjà connecté : pas besoin de se connecter.
const { account } = await import("./layout.js");
if (account) location.replace(destination(account));
