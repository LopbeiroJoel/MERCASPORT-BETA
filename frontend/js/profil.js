// Profil du joueur ou du club.
import { api } from "./api.js";
import { account, sports, requireAccount, whenSportsReady } from "./layout.js";
import { t, tMessage } from "./i18n.js";
import { el, onSubmit, linkSport } from "./ui.js";
import { holdToConfirm } from "./motion.js";
import { checkNewPassword } from "./password.js";

if (requireAccount()) {
  const status = document.getElementById("status");
  // La fiche d'un joueur attend la liste des sports : enregistrée sans elle, elle perdrait son sport et son poste.
  if (account.incomplete) {
    status.hidden = true;
    status.after(el("a", { class: "button", href: "mon-parcours.html" }, t("Terminer mon profil")));
  } else if (account.role === "player") {
    whenSportsReady(status, showProfile);
  } else {
    status.hidden = true;
    if (account.role === "club") showProfile();          // un admin n'a pas de fiche
  }

  function showProfile() {
    const form = document.getElementById(account.role + "-form");
    const success = form.querySelector(".form-success");

    if (account.profile.team_sport) {
      const { team_name, team_sport, team_division } = account.profile;
      const sport = sports.find(item => item.code === team_sport);
      form.prepend(el("p", {}, [team_name, sport?.label, team_division].filter(Boolean).join(", ")));
    } else if (account.profile.cv_sports?.length) {
      for (const name of ["sport_code", "position_code", "foot", "bio"]) {
        const field = form.elements[name];
        field.disabled = true;
        field.closest(".field").hidden = true;
      }
    } else if (account.role === "player") {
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
    checkNewPassword(data.password);
    await api("PATCH", "/auth/password", data);
    passwordSuccess.hidden = false;
    passwordForm.reset();
  });

  // Les alertes par e-mail : pour les joueurs et les clubs (un admin n'en reçoit pas).
  if (account.role !== "admin") {
    const alertsForm = document.getElementById("alerts-form");
    const alertsSuccess = alertsForm.querySelector(".form-success");
    const alertsError = alertsForm.querySelector(".form-error");
    const alertsSwitch = alertsForm.elements.email_alerts;
    alertsSwitch.checked = account.email_alerts;
    document.getElementById("alerts-title").hidden = alertsForm.hidden = false;
    alertsForm.addEventListener("submit", event => event.preventDefault());
    // Un interrupteur agit tout de suite : pas de bouton « Enregistrer ».
    alertsSwitch.addEventListener("change", async () => {
      alertsSwitch.classList.add("moved");               // l'animation ne joue qu'après un geste
      alertsSuccess.hidden = alertsError.hidden = true;
      alertsSwitch.disabled = true;
      try {
        await api("PATCH", "/auth/alerts", { email_alerts: alertsSwitch.checked });
        alertsSuccess.hidden = false;
      } catch (error) {
        alertsSwitch.checked = !alertsSwitch.checked;    // pas enregistré : il revient à sa place
        alertsError.textContent = error.message;
        alertsError.hidden = false;
      } finally {
        alertsSwitch.disabled = false;
        alertsSwitch.focus({ preventScroll: true });
      }
    });
  }

  // Supprimer son compte : il faut garder le bouton appuyé, puis le serveur efface tout.
  const deleteForm = document.getElementById("delete-form");
  holdToConfirm(deleteForm.querySelector("[type=submit]"), {
    question: t("Supprimer ton compte pour de bon ? Tes données seront effacées."),
    hint: document.getElementById("hold-hint"),
  });
  onSubmit(deleteForm, async data => {
    await api("DELETE", "/account", data);
    // On n'est plus connecté : on retire le menu du compte et on l'annonce.
    document.querySelectorAll("#menu, .menu-toggle, .notice").forEach(node => node.remove());
    document.querySelector("main .wrap").replaceChildren(
      el("h1", {}, t("Compte supprimé")),
      el("p", {}, t("Ton compte et tes données ont été effacés. Merci d’avoir utilisé MercaSport.")),
      el("a", { class: "button", href: "index.html" }, t("Retour à l’accueil")));
  });
}
