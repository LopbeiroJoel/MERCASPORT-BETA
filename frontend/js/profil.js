// Profil du joueur ou du club.
import { api } from "./api.js";
import { account, sports, requireAccount } from "./layout.js";
import { onSubmit, linkSport } from "./ui.js";

if (requireAccount()) {
  const form = document.getElementById(account.role + "-form");
  const success = form.querySelector(".form-success");

  if (account.role === "player") {
    const { sport_code, position_code, foot } = form.elements;
    const updateSport = linkSport(sports, { sport: sport_code, position: position_code, foot });
    sport_code.value = account.profile.sport_code ?? "";
    updateSport();                                     // affiche les postes de ce sport avant de choisir le sien
  }
  for (const field of form.elements) if (field.name) field.value = account.profile[field.name] ?? "";
  document.getElementById("status").hidden = true;
  form.hidden = false;

  form.addEventListener("input", () => { success.hidden = true; });
  onSubmit(form, async data => {
    success.hidden = true;
    await api("PATCH", "/profile", data);
    success.hidden = false;
  });
}
