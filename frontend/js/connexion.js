// Connexion.
import { api } from "./api.js";
import { account } from "./layout.js";
import { onSubmit, nextPage } from "./ui.js";
import "./password.js";

function destination(user) {
  return user.incomplete ? "mon-parcours.html" + location.search : nextPage(user.role);
}
if (account) location.replace(destination(account));
document.getElementById("other").search = location.search;   // garde la page de retour

onSubmit(document.getElementById("form"), async data => {
  location.href = destination(await api("POST", "/auth/login", data));
});
