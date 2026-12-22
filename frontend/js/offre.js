// Détail d'une offre et candidature.
import { api } from "./api.js";
import { account } from "./layout.js";
import { t, tPosition } from "./i18n.js";
import { el, since, onSubmit, STATUS, REASONS } from "./ui.js";
import { heartButton } from "./favoris.js";

const id = new URLSearchParams(location.search).get("id");
const status = document.getElementById("status");
const apply = document.getElementById("apply");

function showStatus(value) {
  apply.replaceChildren(
    el("h2", {}, t("Ta candidature")),
    el("p", { class: `status ${value}`, role: "status" }, STATUS[value]),
    el("p", {}, value === "pending" ? t("Le club a reçu ton message et ton profil.") : null),
    el("a", { href: "candidatures.html" }, t("Voir mes candidatures")));
}

function showForm() {
  const form = el("form", { novalidate: "" },
    el("h2", {}, t("Postuler")),
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("div", { class: "field" },
      el("label", { for: "message" }, t("Message au club")),
      el("textarea", { id: "message", name: "message", rows: 6, minlength: 20, maxlength: 2000, required: "", "aria-describedby": "message-hint" }),
      el("small", { id: "message-hint" }, t("Ton niveau, tes disponibilités. Le club verra aussi ton profil, ton e-mail et ton téléphone."))),
    el("button", { class: "button", type: "submit" }, t("Envoyer ma candidature")));
  onSubmit(form, async data => {
    const created = await api("POST", `/ads/${id}/applications`, data);
    showStatus(created.status);
  });
  apply.replaceChildren(form);
}

// Pour un admin : retirer l'annonce, ou la rétablir.
function showAdminTools(ad) {
  const error = el("p", { class: "form-error", role: "alert", hidden: "" });
  const button = el("button", {
    type: "button", class: "button",
    onclick: async () => {
      try {
        await api("PATCH", "/admin/ads/" + ad.id, { is_open: !ad.is_open });
        location.reload();
      } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
      }
    },
  }, ad.is_open ? t("Retirer l’annonce") : t("Rétablir l’annonce"));
  apply.replaceChildren(
    ad.is_visible ? "" : el("p", {}, t("Annonce invisible : ce club n’est pas validé, ou son compte est bloqué.")),
    error, button);
}

// Signaler l'annonce à un admin.
function showReport(ad) {
  const report = document.getElementById("report");
  if (!account) {
    const back = `?retour=${encodeURIComponent(`offre.html?id=${ad.id}`)}`;
    return report.append(el("a", { href: "connexion.html" + back }, t("Se connecter pour signaler cette annonce")));
  }
  const form = el("form", { novalidate: "" },
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("div", { class: "field" },
      el("label", { for: "reason" }, t("Motif")),
      el("select", { id: "reason", name: "reason", required: "" },
        el("option", { value: "" }, t("Choisir")),
        ...Object.entries(REASONS).map(([code, label]) => el("option", { value: code }, label)))),
    el("div", { class: "field" },
      el("label", { for: "details" }, t("Précisions (facultatif)")),
      el("textarea", { id: "details", name: "details", rows: 4, maxlength: 1000 })),
    el("button", { class: "button quiet", type: "submit" }, t("Envoyer le signalement")));
  onSubmit(form, async data => {
    await api("POST", `/ads/${ad.id}/reports`, data);
    report.replaceChildren(el("p", { role: "status" }, t("Signalement envoyé. Merci, on va regarder cette annonce.")));
  });
  report.append(el("details", {}, el("summary", {}, t("Signaler cette annonce")), form));
}

// Le bloc de droite dépend de la personne qui regarde.
function showApply(ad) {
  if (account?.incomplete) {
    const href = "mon-parcours.html?retour=" + encodeURIComponent("offre.html?id=" + ad.id);
    return apply.replaceChildren(el("a", { class: "button", href }, t("Terminer mon profil")));
  }
  if (account?.role === "admin") return showAdminTools(ad);
  if (ad.my_application) return showStatus(ad.my_application);
  if (ad.closed_by_admin) return apply.replaceChildren(el("p", {}, t("Cette annonce a été retirée par l’équipe de MercaSport.")));
  if (!ad.is_open) return apply.replaceChildren(el("p", {}, t("Le club a clôturé cette annonce : elle n’accepte plus de candidature.")));
  if (account?.role === "player") {
    const saved = account.profile.cv_sports;
    if (saved?.length && !saved.includes(ad.sport_code)) {
      const href = "mon-parcours.html?sport=" + ad.sport_code + "&retour=" + encodeURIComponent("offre.html?id=" + ad.id);
      return apply.replaceChildren(el("a", { class: "button", href }, t("Complète ton CV dans ce sport pour postuler.")));
    }
    return showForm();
  }
  if (account?.role === "club") {
    return apply.replaceChildren(account.profile.id === ad.club_id
      ? el("a", { class: "button", href: "club.html" }, ad.is_visible ? t("Voir les candidatures") : t("Retour à mes annonces"))
      : el("p", {}, t("Seuls les joueurs peuvent postuler.")));
  }
  const back = `?retour=${encodeURIComponent(`offre.html?id=${ad.id}`)}`;
  apply.replaceChildren(
    el("h2", {}, t("Ce poste t’intéresse ?")),
    el("p", {}, t("Il faut un compte joueur pour écrire au club.")),
    el("div", { class: "actions" },
      el("a", { class: "button", href: "inscription.html" + back }, t("Créer un compte")),
      el("a", { class: "button quiet", href: "connexion.html" + back }, t("Se connecter"))));
}

try {
  const ad = await api("GET", "/ads/" + encodeURIComponent(id));
  document.title = `${ad.title}, MercaSport`;
  document.getElementById("ad-title").textContent = ad.title;
  document.getElementById("ad-club").textContent = `${ad.club}, ${ad.city}`;
  document.getElementById("ad-club").after(heartButton(ad, { label: true }));
  document.getElementById("ad-description").textContent = ad.description;
  const facts = [
    [t("Sport"), t(ad.sport)],
    [t("Poste"), tPosition(ad.sport_code, ad.position)],
    [t("Division"), `${ad.division} (${t(ad.division_label)})`],
  ];
  if (ad.sport_code === "football") facts.push([t("Pied fort"), t(ad.foot || "Peu importe")]);
  facts.push([t("Publiée"), since(ad.created_at)]);
  document.getElementById("ad-facts").append(
    ...facts.flatMap(([name, value]) => [el("dt", {}, name), el("dd", {}, value)]));
  showApply(ad);
  const isMine = account?.role === "club" && account.profile.id === ad.club_id;
  if (!isMine && account?.role !== "admin") showReport(ad);
  status.hidden = true;
  document.getElementById("ad").hidden = false;
} catch (error) {
  status.textContent = error.status === 400 ? t("Cette annonce n’existe pas.") : error.message;
}
