// Publication d'une annonce (réservé aux clubs).
import { api } from "./api.js";
import { account, requireAccount } from "./layout.js";
import { onSubmit, fillPositions } from "./ui.js";

const status = document.getElementById("status");
if (account?.role === "player") {
  status.textContent = "Seuls les clubs peuvent publier une annonce.";
} else if (requireAccount("club")) {
  const form = document.getElementById("form");
  try {
    fillPositions(form.elements.position_code, await api("GET", "/positions"));
    status.hidden = true;
    form.hidden = false;
  } catch (error) {
    status.textContent = error.message;
  }
  onSubmit(form, async data => {
    const { id } = await api("POST", "/ads", data);
    location.href = `offre.html?id=${id}`;
  });
}
