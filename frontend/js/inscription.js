// Inscription d'un joueur ou d'un club.
import { api } from "./api.js";
import { onSubmit, nextPage } from "./ui.js";

const form = document.getElementById("form");
const groups = { player: document.getElementById("player-fields"), club: document.getElementById("club-fields") };

// Montre les champs du type choisi. Un groupe « disabled » n'est ni vérifié ni envoyé.
function showFields() {
  for (const [role, group] of Object.entries(groups)) {
    group.hidden = group.disabled = form.elements.role.value !== role;
  }
}
form.querySelectorAll("[name=role]").forEach(radio => radio.addEventListener("change", showFields));
// On arrive de « Publier une annonce » (?retour=publier.html) : c'est un club, on coche « un club ».
// C'est fait tout de suite, sans attendre le serveur : la case ne change pas sous les yeux de la personne.
if (new URLSearchParams(location.search).get("retour") === "publier.html") form.elements.role.value = "club";
showFields();
document.getElementById("other").search = location.search;   // garde la page de retour

onSubmit(form, async data => {
  // Une case cochée arrive sous forme de texte ("true") : le serveur attend le vrai booléen true.
  const { role } = await api("POST", "/auth/register", { ...data, adult: data.adult === "true" });
  location.href = nextPage(role);
});

// Le menu, puis le compte. layout.js attend la réponse du serveur : on le charge en dernier,
// avec import(), pour que le formulaire soit prêt avant. Déjà connecté : pas besoin de s'inscrire.
const { account } = await import("./layout.js");
if (account) location.replace(nextPage(account.role));
