// Profil du joueur ou du club, et réglages du compte.
import { api } from "./api.js";
import { t, tMessage } from "./i18n.js";
import { account, sports, requireAccount, whenSportsReady, clearAccount } from "./layout.js";
import { holdToConfirm } from "./motion.js";
import { checkNewPassword } from "./password.js";
import { byId, el, linkSport, onSubmit, say } from "./ui.js";

// ----- La fiche du joueur ou du club -----

function showProfile() {
  const { profile, role } = account;
  const form = byId(role + "-form");
  const success = form.querySelector(".form-success");

  if (profile.team_sport) showTeam(form, profile);
  else if (profile.cv_sports?.length) hideSportFields(form);
  else if (role === "player") {
    const { sport_code, position_code, foot } = form.elements;
    const updateSport = linkSport(sports, { sport: sport_code, position: position_code, foot });
    sport_code.value = profile.sport_code ?? "";
    updateSport();                                     // affiche les postes de ce sport avant de choisir le sien
  }
  for (const field of form.elements) if (field.name) field.value = profile[field.name] ?? "";
  form.hidden = false;

  form.addEventListener("input", () => { success.hidden = true; });
  onSubmit(form, async data => {
    success.hidden = true;
    const saved = await api("PATCH", "/profile", data);
    // Le statut du club a changé (nouvelle vérification) : on recharge pour mettre le bandeau à jour.
    if (saved.profile.status !== profile.status) return location.reload();
    success.hidden = false;
  });
}

// L'équipe donnée à l'inscription du club : « Seniors A, Football, R2 ».
function showTeam(form, { team_name, team_sport, team_division }) {
  const sport = sports.find(item => item.code === team_sport);
  form.prepend(el("p", {}, [team_name, sport?.label, team_division].filter(Boolean).join(", ")));
}

// Le sport, le poste et la présentation d'un joueur qui a un CV se changent dans son CV.
function hideSportFields(form) {
  for (const name of ["sport_code", "position_code", "foot", "bio"]) {
    const field = form.elements[name];
    field.disabled = true;
    field.closest(".field").hidden = true;
  }
}

// ----- L'adresse e-mail et le mot de passe : les mêmes réglages pour tous les comptes -----

function showEmail() {
  const { email, verified } = account;
  byId("email-status").textContent = verified ? t("Ton adresse : {email} (confirmée).", { email })
    : t("Ton adresse : {email} (pas encore confirmée).", { email });
  const form = byId("email-form");
  const success = form.querySelector(".form-success");
  onSubmit(form, async data => {
    success.hidden = true;
    const { message } = await api("PATCH", "/auth/email", data);
    say(success, tMessage(message));
    form.reset();                                      // vide les champs, dont le mot de passe
  });
}

function showPassword() {
  const form = byId("password-form");
  const success = form.querySelector(".form-success");
  onSubmit(form, async data => {
    success.hidden = true;
    checkNewPassword(data.password);
    await api("PATCH", "/auth/password", data);
    success.hidden = false;
    form.reset();
  });
}

// ----- Les alertes par e-mail : pour les joueurs et les clubs, un admin n'en reçoit pas -----

function showAlerts() {
  const form = byId("alerts-form");
  const success = form.querySelector(".form-success");
  const failure = form.querySelector(".form-error");
  const toggle = form.elements.email_alerts;
  toggle.checked = account.email_alerts;
  byId("alerts-title").hidden = form.hidden = false;
  form.addEventListener("submit", event => event.preventDefault());
  // Un interrupteur agit tout de suite : pas de bouton « Enregistrer ».
  toggle.addEventListener("change", async () => {
    toggle.classList.add("moved");                     // l'animation ne joue qu'après un geste
    success.hidden = failure.hidden = true;
    toggle.disabled = true;
    try {
      await api("PATCH", "/auth/alerts", { email_alerts: toggle.checked });
      success.hidden = false;
    } catch (error) {
      toggle.checked = !toggle.checked;                // pas enregistré : il revient à sa place
      say(failure, error.message);
    } finally {
      toggle.disabled = false;
      toggle.focus({ preventScroll: true });
    }
  });
}

// ----- Supprimer son compte : il faut garder le bouton appuyé, puis le serveur efface tout -----

function showDeletion() {
  const form = byId("delete-form");
  holdToConfirm(form.querySelector("[type=submit]"), {
    question: t("Supprimer ton compte pour de bon ? Tes données seront effacées."),
    hint: byId("hold-hint"),
  });
  onSubmit(form, async data => {
    await api("DELETE", "/account", data);
    // On n'est plus connecté : on retire le menu du compte et on l'annonce.
    clearAccount();
    document.querySelector("main .wrap").replaceChildren(
      el("h1", {}, t("Compte supprimé")),
      el("p", {}, t("Ton compte et tes données ont été effacés. Merci d’avoir utilisé MercaSport.")),
      el("a", { class: "button", href: "index.html" }, t("Retour à l’accueil")));
  });
}

// ----- La page -----

if (requireAccount()) {
  const status = byId("status");
  if (account.incomplete) {
    status.replaceChildren(el("a", { class: "button", href: "mon-parcours.html" }, t("Terminer mon profil")));
  } else if (account.role === "player") {
    // Sans la liste des sports, un enregistrement effacerait le sport et le poste.
    whenSportsReady(status, showProfile);
  } else {
    status.hidden = true;
    if (account.role === "club") showProfile();        // un admin n'a pas de fiche
  }
  showEmail();
  showPassword();
  if (account.role !== "admin") showAlerts();
  showDeletion();
  byId("settings").hidden = false;
}
