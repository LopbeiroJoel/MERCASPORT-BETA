// Profil du joueur ou du club.
import { api } from "./api.js";
import { account, sports, requireAccount } from "./layout.js";
import { t, tMessage } from "./i18n.js";
import { onSubmit, linkSport } from "./ui.js";

if (requireAccount()) {
  document.getElementById("status").hidden = true;
  if (account.role !== "admin") {                        // un admin n'a pas de fiche
    const form = document.getElementById(account.role + "-form");
    const success = form.querySelector(".form-success");

    if (account.role === "player") {
      const { sport_code, position_code, foot } = form.elements;
      const updateSport = linkSport(sports, { sport: sport_code, position: position_code, foot });
      sport_code.value = account.profile.sport_code ?? "";
      updateSport();                                     // affiche les postes de ce sport avant de choisir le sien
    }
    for (const field of form.elements) if (field.name) field.value = account.profile[field.name] ?? "";
    form.hidden = false;

    form.addEventListener("input", () => { success.hidden = true; });
    onSubmit(form, async data => {
      success.hidden = true;
      const { profile } = await api("PATCH", "/profile", data);
      // Le statut du club a changé (nouvelle vérification) : on recharge pour mettre le bandeau à jour.
      if (profile.status !== account.profile.status) return location.reload();
      success.hidden = false;
    });
  }

  // Adresse e-mail et mot de passe : les mêmes pour tous les comptes.
  document.getElementById("email-status").textContent = account.verified
    ? t("Ton adresse : {email} (confirmée).", { email: account.email })
    : t("Ton adresse : {email} (pas encore confirmée).", { email: account.email });
  document.getElementById("settings").hidden = false;

  const emailForm = document.getElementById("email-form");
  const emailSuccess = emailForm.querySelector(".form-success");
  onSubmit(emailForm, async data => {
    emailSuccess.hidden = true;
    emailSuccess.textContent = tMessage((await api("PATCH", "/auth/email", data)).message);
    emailSuccess.hidden = false;
    emailForm.reset();                                 // vide les champs, dont le mot de passe
  });

  const passwordForm = document.getElementById("password-form");
  const passwordSuccess = passwordForm.querySelector(".form-success");
  onSubmit(passwordForm, async data => {
    passwordSuccess.hidden = true;
    await api("PATCH", "/auth/password", data);
    passwordSuccess.hidden = false;
    passwordForm.reset();
  });
}
