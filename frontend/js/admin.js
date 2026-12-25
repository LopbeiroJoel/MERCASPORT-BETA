// Espace admin : clubs à vérifier, signalements, comptes.
// Cacher cette page ne protège rien : ce sont les routes /admin du serveur qui vérifient le rôle.
import { api } from "./api.js";
import { requireAccount } from "./layout.js";
import { t } from "./i18n.js";
import { el, plural, since, onSubmit, REASONS, CONFIRM_REMOVAL, showFailure } from "./ui.js";

const find = id => document.getElementById(id);
const ROLES = { player: t("Joueur"), club: t("Club"), admin: t("Admin") };

// Fait une action, puis redessine toute la page ; affiche le message si elle échoue.
async function run(action) {
  const error = find("error");
  error.hidden = true;
  try {
    await action();
  } catch (problem) {
    error.textContent = problem.message;
    error.hidden = false;
    error.scrollIntoView({ block: "center" });
  }
  await showAll();
}
const button = (text, action, style = "button quiet") =>
  el("button", { type: "button", class: style, onclick: () => run(action) }, text);

// ----- Clubs -----

function clubItem(club) {
  const fieldKey = club.id + "-" + (club.verification_id || "club");
  // On renvoie le nom et le site affichés : le serveur refuse si le club les a changés entre-temps.
  const answer = data => api("PATCH", "/admin/clubs/" + club.id, { ...data, verification_id: club.verification_id, name: club.name, website: club.website });
  const refusal = el("form", { method: "post", novalidate: "" },
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("div", { class: "field" },
      el("label", { for: "note-" + fieldKey }, t("Raison du refus")),
      el("textarea", { id: "note-" + fieldKey, name: "note", rows: 3, maxlength: 500, required: "", "aria-describedby": `note-${fieldKey}-hint` }),
      el("small", { id: `note-${fieldKey}-hint` }, t("Le club la lira, pour pouvoir corriger sa fiche."))),
    el("button", { type: "submit", class: "button" }, t("Confirmer le refus")));
  onSubmit(refusal, async data => { await answer({ status: "rejected", note: data.note }); await showAll(); });

  return el("li", { class: "admin-item" },
    el("div", {},
      el("h3", {}, club.name, club.sport ? " · " + t(club.sport) : null),
      el("p", {}, `${club.city}. `, t("Inscrit {date}, {ads}.", { date: since(club.created_at), ads: plural(club.ads, "annonce") })),
      el("dl", { class: "facts" },
        el("dt", {}, t("Contact")), el("dd", {}, `${club.contact_name}, ${club.contact_role}`),
        club.credential_number ? el("dt", {}, club.kind === "AFFILIATION" ? t("Numéro d’affiliation") : t("Numéro de licence")) : null,
        club.credential_number ? el("dd", {}, club.federation_code + " · " + club.credential_number) : null,
        el("dt", {}, t("Site")),
        // noopener noreferrer : le site ouvert ne sait pas d'où vient l'admin et ne peut pas agir sur cette page.
        el("dd", {}, el("a", { href: club.website, target: "_blank", rel: "noopener noreferrer" }, club.website)),
        el("dt", {}, t("E-mail")),
        el("dd", {}, el("a", { href: "mailto:" + club.email }, club.email), club.verified ? null : t(" (pas confirmé)"))),
      club.description ? el("p", { class: "prose" }, club.description) : null,
      club.status === "rejected" ? el("p", {}, t("Raison du refus : {note}", { note: club.review_note })) : null),
    el("div", { class: "admin-actions" },
      club.status === "approved" ? null : button(t("Valider le club"), () => answer({ status: "approved" }), "button"),
      club.status === "rejected" ? null : el("details", {}, el("summary", {}, t("Refuser le club")), refusal)));
}

async function showClubs() {
  const status = find("club-status").value;
  const clubs = await api("GET", "/admin/clubs?status=" + status);
  find("clubs").replaceChildren(...clubs.map(clubItem));
  find("clubs-info").textContent = clubs.length ? plural(clubs.length, "club")
    : status === "pending" ? t("Aucun club à vérifier.") : t("Aucun club ici.");
}

// ----- Signalements -----

// Un signalement vise une annonce ou un club. En bas de chacun : qui a signalé, et quand.
const reportedBy = report => el("p", {}, report.reporter
  ? t("Signalé {date} par {email}.", { date: since(report.created_at), email: report.reporter })
  : t("Signalé {date}.", { date: since(report.created_at) }));
const reportActions = (report, main) => el("div", { class: "admin-actions" },
  main,
  button(t("Rien à signaler, classer"), () => api("PATCH", "/admin/reports/" + report.id, { is_handled: true })),
  report.is_blocked ? null : blockButton(report.club_user_id, report.club, true));

// La présentation signalée et celle d'aujourd'hui, ou une seule si le club n'y a pas touché.
function presentation({ reported_text: before, description: now }) {
  const today = now ? t("Sa présentation aujourd’hui : {text}", { text: now })
    : before ? t("Ce club n’a plus de présentation.") : t("Ce club n’a pas de présentation.");
  if (before === null || before === now) return [el("p", { class: "prose" }, today)];   // null : signalement plus ancien
  return [
    el("p", { class: "prose" }, before
      ? t("Sa présentation au moment du signalement : {text}", { text: before })
      : t("Ce club n’avait pas de présentation au moment du signalement.")),
    el("p", { class: "prose" }, today),
  ];
}

function clubReportItem(report) {
  const { club: name, club_id, description } = report;
  // Le serveur refuse si le club a changé ce texte depuis : on n'efface que ce qu'on a lu.
  const erase = async () => {
    if (!confirm(t("Effacer la présentation de {name} ? Le club sera prévenu par e-mail, et il pourra en écrire une autre.", { name }))) return;
    await api("DELETE", `/admin/clubs/${club_id}/description`, { description });
  };
  return el("li", { class: "admin-item" },
    el("div", {},
      el("h3", {}, el("a", { href: "fiche-club.html?id=" + club_id }, name)),
      el("p", {}, t("Club signalé. Motif : {reason}.", { reason: REASONS[report.reason] })),
      report.details ? el("p", { class: "prose" }, report.details) : null,
      ...presentation(report),
      reportedBy(report)),
    reportActions(report, description ? button(t("Effacer la présentation"), erase, "button") : null));
}

// Le texte signalé, à déplier. Il l'est déjà si le club l'a changé : le lien du titre mène au nouveau texte.
function reportedAd({ reported_title, reported_text, title, description }) {
  if (reported_text === null) return null;             // signalement plus ancien : son texte n'a pas été gardé
  const changed = reported_title !== title || reported_text !== description;
  return el("details", changed ? { open: "" } : {},
    el("summary", {}, t("Texte au moment du signalement")),
    el("p", {}, el("strong", {}, reported_title)),
    el("p", { class: "prose" }, reported_text));
}

function reportItem(report) {
  if (report.club_id) return clubReportItem(report);
  const state = report.closed_by_admin ? t("Retirée par MercaSport")
    : report.is_expired ? t("Expirée après 60 jours")
    : report.is_open ? null : t("Clôturée par le club");
  return el("li", { class: "admin-item" },
    el("div", {},
      el("h3", {}, el("a", { href: "offre.html?id=" + report.ad_id }, report.title)),
      el("p", {}, `${report.club}. ${REASONS[report.reason]}.`),
      state ? el("p", {}, state) : null,
      report.details ? el("p", { class: "prose" }, report.details) : null,
      report.edited_since ? el("p", {}, t("Le club a modifié cette annonce depuis ce signalement.")) : null,
      reportedAd(report),
      reportedBy(report)),
    reportActions(report, report.closed_by_admin ? null
      : button(t("Retirer l’annonce"), async () => { if (confirm(CONFIRM_REMOVAL)) await api("PATCH", "/admin/ads/" + report.ad_id, { is_open: false }); }, "button")));
}

async function showReports() {
  const reports = await api("GET", "/admin/reports");
  find("reports").replaceChildren(...reports.map(reportItem));
  find("reports-info").textContent = reports.length ? plural(reports.length, "signalement") : t("Aucun signalement à traiter.");
}

// ----- Comptes -----

function blockButton(id, name, block) {
  return button(block ? t("Bloquer le compte") : t("Débloquer le compte"), async () => {
    // Bloquer déconnecte la personne et masque ses annonces : on demande confirmation.
    if (block && !confirm(t("Bloquer {name} ? Son compte sera déconnecté et ses annonces masquées.", { name }))) return;
    await api("PATCH", "/admin/accounts/" + id, { is_blocked: block });
  });
}

function accountItem(user) {
  const name = user.name || user.email;
  return el("li", { class: "admin-item" },
    el("div", {},
      el("h3", {}, name),
      el("p", {}, `${ROLES[user.role]}, ${user.email}. `, t("Inscrit {date}.", { date: since(user.created_at) })),
      user.is_blocked ? el("p", { class: "status rejected" }, t("Compte bloqué")) : null),
    user.role === "admin" ? null : el("div", { class: "admin-actions" }, blockButton(user.id, name, !user.is_blocked)));
}

async function showAccounts() {
  const users = await api("GET", "/admin/accounts?q=" + encodeURIComponent(find("q").value.trim()));
  find("accounts").replaceChildren(...users.map(accountItem));
  find("accounts-info").textContent = users.length === 30 ? t("Les 30 premiers comptes. Précise ta recherche pour en voir d’autres.")
    : users.length ? plural(users.length, "compte") : t("Aucun compte trouvé.");
}

async function showAll() {
  // Chaque liste se charge à part : si l'une échoue, les autres s'affichent quand même.
  const lists = { clubs: showClubs, reports: showReports, accounts: showAccounts };
  const load = (name, show) => show()
    .then(() => find(name + "-info").classList.remove("form-error"))
    .catch(error => showFailure(find(name + "-info"), error.message, () => load(name, show)));
  await Promise.all(Object.entries(lists).map(([name, show]) => load(name, show)));
}

if (requireAccount("admin")) {
  find("club-status").addEventListener("change", showAll);
  find("search").addEventListener("submit", event => { event.preventDefault(); showAll(); });
  showAll();
}
