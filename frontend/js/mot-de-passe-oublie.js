// Mot de passe oublié : demande un lien par e-mail.
import { api } from "./api.js";
import "./layout.js";
import { onSubmit } from "./ui.js";

const form = document.getElementById("form");
const success = form.querySelector(".form-success");

onSubmit(form, async data => {
  success.hidden = true;
  // Le serveur répond la même chose, que le compte existe ou non.
  const { message } = await api("POST", "/auth/forgot-password", data);
  success.textContent = `${message} Pense à regarder dans tes courriers indésirables.`;
  success.hidden = false;
});
