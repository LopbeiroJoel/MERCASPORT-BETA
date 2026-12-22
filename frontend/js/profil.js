// Profil du joueur ou du club.
import { api } from "./api.js";
import { account, requireAccount } from "./layout.js";
import { onSubmit, fillPositions } from "./ui.js";

if (requireAccount()) {
  const status = document.getElementById("status");
  const form = document.getElementById(account.role + "-form");
  const success = form.querySelector(".form-success");
  try {
    if (account.role === "player") fillPositions(form.elements.position_code, await api("GET", "/positions"));
    for (const field of form.elements) if (field.name) field.value = account.profile[field.name] ?? "";
    status.hidden = true;
    form.hidden = false;
  } catch (error) {
    status.textContent = error.message;
  }

  form.addEventListener("input", () => { success.hidden = true; });
  onSubmit(form, async data => {
    success.hidden = true;
    await api("PATCH", "/profile", data);
    success.hidden = false;
  });
}
