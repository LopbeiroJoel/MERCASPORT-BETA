// Connexion.
import { api } from "./api.js";
import { onSubmit, afterLogin } from "./ui.js";
import "./password.js";

document.getElementById("other").search = location.search;   // garde la page de retour

// Le formulaire est branché tout de suite, avant d'attendre le serveur : sinon, envoyé trop tôt,
// le navigateur l'enverrait lui-même. (method="post" dans le HTML garde de toute façon l'e-mail
// et le mot de passe hors de l'adresse de la page.)
onSubmit(document.getElementById("form"), async data => {
  location.href = afterLogin(await api("POST", "/auth/login", data));
});

// Le menu, puis le compte. layout.js attend la réponse du serveur : on le charge en dernier,
// avec import(). Déjà connecté : pas besoin de se connecter.
const { account } = await import("./layout.js");
if (account) location.replace(afterLogin(account));
