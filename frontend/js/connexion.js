// Connexion.
import { api } from "./api.js";
import { account } from "./layout.js";
import { onSubmit, nextPage } from "./ui.js";

if (account) location.replace(nextPage(account.role));
document.getElementById("other").search = location.search;   // garde la page de retour

onSubmit(document.getElementById("form"), async data => {
  const { role } = await api("POST", "/auth/login", data);
  location.href = nextPage(role);
});
