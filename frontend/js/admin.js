// Espace admin : clubs à vérifier, signalements, comptes.
// Cacher cette page ne protège rien : ce sont les routes /admin du serveur qui vérifient le rôle.
import { api } from "./api.js";
import { t } from "./i18n.js";
import { requireAccount } from "./layout.js";
import {
  button, byId, disclosure, el, facts, plural, reasonTool, REASONS, removalTool, say, showFailure, since,
} from "./ui.js";

const ROLES = { player: t("Joueur"), club: t("Club"), admin: t("Admin") };

// Fait une action, puis redessine toute la page ; affiche le message si elle échoue.
async function run(action) {
  const error = byId("error");
  error.hidden = true;
  try {
    await action();
  } catch (problem) {
    say(error, problem.message);
    error.scrollIntoView({ block: "center" });
  }
  await showAll();
}
const actionButton = (text, action, style = "button quiet") => button(text, () => run(action), style);

// Une ligne de la page : ce qu'on lit à gauche, ce qu'on peut faire à droite.
const adminItem = (content, actions) => el("li", { class: "admin-item" }, el("div", {}, ...content), actions);
const actionsBox = (...content) => el("div", { class: "admin-actions" }, ...content);
const prose = text => el("p", { class: "prose" }, text);

// ----- Clubs -----

// Ce que le club a donné pour prouver qu'il existe.
function clubProofs(club) {
  // noopener noreferrer : le site ouvert ne sait pas d'où vient l'admin et ne peut pas agir sur cette page.
  const website = el("a", { href: club.website, target: "_blank", rel: "noopener noreferrer" }, club.website);
  const number = club.kind === "AFFILIATION" ? t("Numéro d’affiliation") : t("Numéro de licence");
  const list = facts([
    [t("Contact"), `${club.contact_name}, ${club.contact_role}`],
    [number, club.credential_number && club.federation_code + " · " + club.credential_number],
    [t("Site"), website],
    [t("E-mail"), el("a", { href: "mailto:" + club.email }, club.email)],
  ]);
  if (!club.verified) list.lastElementChild.append(t(" (pas confirmé)"));
  return list;
}

function clubItem(club) {
  // On renvoie le nom et le site affichés : le serveur refuse si le club les a changés entre-temps.
  const seen = { verification_id: club.verification_id, name: club.name, website: club.website };
  const answer = data => api("PATCH", "/admin/clubs/" + club.id, { ...data, ...seen });
  const refusal = () => reasonTool({
    key: club.id + "-" + (club.verification_id || "club"), name: "note",
    title: t("Refuser le club"),
    label: t("Raison du refus"),
    hint: t("Le club la lira, pour pouvoir corriger sa fiche."),
    confirm: t("Confirmer le refus"),
    async send(note) {
      await answer({ status: "rejected", note });
      await showAll();
    },
  });

  const signedUp = t("Inscrit {date}, {ads}.", { date: since(club.created_at), ads: plural(club.ads, "annonce") });
  return adminItem([
    el("h3", {}, club.name, club.sport ? " · " + t(club.sport) : null),
    el("p", {}, `${club.city}. `, signedUp),
    clubProofs(club),
    club.description ? prose(club.description) : null,
    club.status === "rejected" ? el("p", {}, t("Raison du refus : {note}", { note: club.review_note })) : null,
  ], actionsBox(
    club.status === "approved" ? null : actionButton(t("Valider le club"), () => answer({ status: "approved" }), "button"),
    club.status === "rejected" ? null : refusal()));
}

async function showClubs() {
  const status = byId("club-status").value;
  const clubs = await api("GET", "/admin/clubs?status=" + status);
  byId("clubs").replaceChildren(...clubs.map(clubItem));
  byId("clubs-info").textContent = clubs.length ? plural(clubs.length, "club")
    : status === "pending" ? t("Aucun club à vérifier.") : t("Aucun club ici.");
}

// ----- Signalements -----
// Un signalement vise une annonce ou un club.

// En bas de chacun : qui a signalé, et quand.
const reportedBy = report => el("p", {}, report.reporter
  ? t("Signalé {date} par {email}.", { date: since(report.created_at), email: report.reporter })
  : t("Signalé {date}.", { date: since(report.created_at) }));

// main : l'action propre à ce signalement (retirer l'annonce, effacer la présentation), s'il en reste une à faire.
const reportActions = (report, main) => actionsBox(
  main,
  actionButton(t("Rien à signaler, classer"), () => api("PATCH", "/admin/reports/" + report.id, { is_handled: true })),
  report.is_blocked ? null : blockButton(report.club_user_id, report.club, true));

// La présentation signalée et celle d'aujourd'hui, ou une seule si le club n'y a pas touché.
function presentation({ reported_text: before, description: now }) {
  const today = now ? t("Sa présentation aujourd’hui : {text}", { text: now })
    : before ? t("Ce club n’a plus de présentation.") : t("Ce club n’a pas de présentation.");
  if (before === null || before === now) return [prose(today)];   // null : signalement plus ancien
  return [
    prose(before ? t("Sa présentation au moment du signalement : {text}", { text: before })
      : t("Ce club n’avait pas de présentation au moment du signalement.")),
    prose(today),
  ];
}

function clubReportItem(report) {
  const { club: name, club_id, description } = report;
  const erase = () => reasonTool({
    key: report.id,
    title: t("Effacer la présentation"),
    label: t("Raison"),
    hint: t("Le club la recevra par e-mail, et il pourra écrire une autre présentation. Ne dis pas qui a fait un signalement."),
    confirm: t("Confirmer l’effacement"),
    async send(reason) {
      // Le serveur refuse si le club a changé ce texte depuis : on n'efface que ce qu'on a lu.
      await api("DELETE", `/admin/clubs/${club_id}/description`, { description, reason });
      await showAll();
    },
  });
  return adminItem([
    el("h3", {}, el("a", { href: "fiche-club.html?id=" + club_id }, name)),
    el("p", {}, t("Club signalé. Motif : {reason}.", { reason: REASONS[report.reason] })),
    report.details ? prose(report.details) : null,
    ...presentation(report),
    reportedBy(report),
  ], reportActions(report, description ? erase() : null));
}

// Le texte signalé, à déplier. Il l'est déjà si le club l'a changé : le lien du titre mène au nouveau texte.
function reportedAd({ reported_title, reported_text, title, description }) {
  if (reported_text === null) return null;             // signalement plus ancien : son texte n'a pas été gardé
  const details = disclosure(t("Texte au moment du signalement"),
    el("p", {}, el("strong", {}, reported_title)), prose(reported_text));
  details.open = reported_title !== title || reported_text !== description;
  return details;
}

function adReportItem(report) {
  const state = report.closed_by_admin ? t("Retirée par MercaSport")
    : report.is_expired ? t("Expirée après 60 jours")
    : report.is_open ? null : t("Clôturée par le club");
  return adminItem([
    el("h3", {}, el("a", { href: "offre.html?id=" + report.ad_id }, report.title)),
    el("p", {}, `${report.club}. ${REASONS[report.reason]}.`),
    state ? el("p", {}, state) : null,
    report.details ? prose(report.details) : null,
    report.edited_since ? el("p", {}, t("Le club a modifié cette annonce depuis ce signalement.")) : null,
    reportedAd(report),
    reportedBy(report),
  ], reportActions(report, report.closed_by_admin ? null : removalTool(report.ad_id, report.id, showAll)));
}

async function showReports() {
  const reports = await api("GET", "/admin/reports");
  const items = reports.map(report => (report.club_id ? clubReportItem(report) : adReportItem(report)));
  byId("reports").replaceChildren(...items);
  byId("reports-info").textContent = reports.length ? plural(reports.length, "signalement")
    : t("Aucun signalement à traiter.");
}

// ----- Comptes -----

function blockButton(id, name, block) {
  return actionButton(block ? t("Bloquer le compte") : t("Débloquer le compte"), async () => {
    // Bloquer déconnecte la personne et masque ses annonces : on demande confirmation.
    if (block && !confirm(t("Bloquer {name} ? Son compte sera déconnecté et ses annonces masquées.", { name }))) return;
    await api("PATCH", "/admin/accounts/" + id, { is_blocked: block });
  });
}

function accountItem(user) {
  const name = user.name || user.email;
  return adminItem([
    el("h3", {}, name),
    el("p", {}, `${ROLES[user.role]}, ${user.email}. `, t("Inscrit {date}.", { date: since(user.created_at) })),
    user.is_blocked ? el("p", { class: "status rejected" }, t("Compte bloqué")) : null,
  ], user.role === "admin" ? null : actionsBox(blockButton(user.id, name, !user.is_blocked)));
}

async function showAccounts() {
  const users = await api("GET", "/admin/accounts?q=" + encodeURIComponent(byId("q").value.trim()));
  byId("accounts").replaceChildren(...users.map(accountItem));
  byId("accounts-info").textContent = users.length === 30
    ? t("Les 30 premiers comptes. Précise ta recherche pour en voir d’autres.")
    : users.length ? plural(users.length, "compte") : t("Aucun compte trouvé.");
}

// ----- La page -----

// Chaque liste se charge à part : si l'une échoue, les autres s'affichent quand même.
async function load(name, show) {
  const info = byId(name + "-info");
  try {
    await show();
    info.classList.remove("form-error");
  } catch (error) {
    showFailure(info, error.message, () => load(name, show));
  }
}
const showAll = () => Promise.all([
  load("clubs", showClubs), load("reports", showReports), load("accounts", showAccounts),
]);

if (requireAccount("admin")) {
  byId("club-status").addEventListener("change", showAll);
  byId("search").addEventListener("submit", event => {
    event.preventDefault();
    showAll();
  });
  showAll();
}
