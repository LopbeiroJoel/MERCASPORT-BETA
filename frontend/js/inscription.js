// Inscription d'un joueur ou d'un club.
import { api } from "./api.js";
import { account } from "./layout.js";
import { onSubmit, nextPage } from "./ui.js";

if (account) location.replace(nextPage(account.role));
document.getElementById("other").search = location.search;   // garde la page de retour

const form = document.getElementById("form");
const groups = { player: document.getElementById("player-fields"), club: document.getElementById("club-fields") };

// Montre les champs du type choisi. Un groupe « disabled » n'est ni vérifié ni envoyé.
function showFields() {
  for (const [role, group] of Object.entries(groups)) {
    group.hidden = group.disabled = form.elements.role.value !== role;
  }
}
form.querySelectorAll("[name=role]").forEach(radio => radio.addEventListener("change", showFields));
showFields();

onSubmit(form, async data => {
  const { role } = await api("POST", "/auth/register", data);
  location.href = nextPage(role);
});
