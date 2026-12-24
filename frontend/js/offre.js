// Détail d'une offre et candidature.
import { api } from "./api.js";
import { account, sports } from "./layout.js";
import { lang, t, tPosition } from "./i18n.js";
import { el, bib, since, onSubmit, STATUS, REASONS, TEAMS } from "./ui.js";
import { applicantLine, availableDays, sportCV } from "./cv.js";
import { heartButton } from "./favoris.js";
import { signUpWall } from "./wall.js";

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

// Le joueur tel que le club le verra : la même forme que GET /ads/:id/applications.
async function myCandidate(ad) {
  const { profile: cv } = await api("GET", "/onboarding?sport=" + ad.sport_code);
  const { profile } = account;
  const positions = sports.find(sport => sport.code === ad.sport_code)?.positions ?? [];
  const label = code => positions.find(position => position.code === code)?.label;
  const person = { sport: ad.sport, sport_code: ad.sport_code, first_name: profile.first_name, last_name: profile.last_name, city: profile.city };
  if (cv) {
    const extras = cv.additional_positions ?? [];
    return {
      ...person, position_code: cv.position_code, position: label(cv.position_code), foot: cv.foot, bio: cv.bio,
      fits: [cv.position_code, ...extras].includes(ad.position_code),
      cv: { ...cv, additional_positions: extras.map(label) },
    };
  }
  // Un compte d'avant les CV : le club voit sa fiche, si elle est dans le même sport.
  if (profile.sport_code !== ad.sport_code) return person;
  return { ...person, position_code: profile.position_code, position: label(profile.position_code), foot: profile.foot, bio: profile.bio };
}

// Le début du message, écrit avec le CV. Le joueur le change comme il veut.
function firstWords(person, ad) {
  const position = person.fits ? tPosition(ad.sport_code, ad.position) : person.position;
  const days = person.cv ? availableDays(person.cv) : "";
  return [
    t("Bonjour, je m’appelle {name}.", { name: person.first_name }),
    // « à Le Havre » se dit « au Havre », et « à Les Sables » « aux Sables ».
    person.city && t("J’habite à {city}.", { city: person.city }).replace(/ à Le /, " au ").replace(/ à Les /, " aux "),
    position && t("Mon poste : {position}.", { position: position.toLowerCase() }),
    days && t("Mes jours disponibles : {days}.", { days: lang === "fr" ? days.toLowerCase() : days }),
    t("Votre annonce m’intéresse."),
  ].filter(Boolean).join(" ");
}

function showCandidate(person, ad) {
  const href = `mon-parcours.html?sport=${ad.sport_code}&retour=${encodeURIComponent("offre.html?id=" + ad.id)}`;
  return el("section", { class: "candidate", "aria-labelledby": "candidate-title" },
    el("h3", { id: "candidate-title" }, t("Ce que le club recevra")),
    el("div", { class: "candidate-name" },
      person.position_code ? bib(person.position_code, ad.sport_code) : null,
      el("p", {}, el("strong", {}, `${person.first_name} ${person.last_name}`), el("span", {}, applicantLine(person)))),
    person.bio ? el("p", { class: "prose" }, person.bio) : null,
    sportCV(person),
    el("a", { href }, person.cv ? t("Modifier mon CV") : t("Compléter mon CV")));
}

// Un message commencé reste là si le joueur va corriger son CV, jusqu'à la fermeture de l'onglet.
// On garde aussi le début écrit avec l'ancien CV : au retour, il est remplacé par le nouveau, et la suite ne bouge pas.
const draftKey = `message-${account?.profile?.id}-${id}`;
function readDraft(start) {
  try {
    const [oldStart, text] = JSON.parse(sessionStorage.getItem(draftKey));
    return text.startsWith(oldStart) ? start + text.slice(oldStart.length) : text;
  } catch { return start; }                            // rien de gardé, ou stockage bloqué
}
function keepDraft(start, text) {
  try {
    if (text === start || !text.trim()) sessionStorage.removeItem(draftKey);
    else sessionStorage.setItem(draftKey, JSON.stringify([start, text]));
  } catch { /* stockage bloqué */ }
}

async function showForm(ad) {
  apply.replaceChildren(el("p", { role: "status" }, t("Chargement de ton CV…")));
  // Sans réponse du serveur, on peut quand même postuler : le message est seulement à écrire en entier.
  const person = await myCandidate(ad).catch(() => null);
  const start = person ? firstWords(person, ad) : "";
  const message = el("textarea", { id: "message", name: "message", rows: 7, minlength: 20, maxlength: 2000, required: "", "aria-describedby": "message-hint" });
  message.value = readDraft(start);
  message.addEventListener("input", () => keepDraft(start, message.value));
  const form = el("form", { method: "post", novalidate: "" },
    el("h2", {}, t("Postuler")),
    person ? showCandidate(person, ad) : null,
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("div", { class: "field" },
      el("label", { for: "message" }, t("Message au club")),
      message,
      el("small", { id: "message-hint" }, person
        ? t("Ce début vient de ton CV : change-le comme tu veux. Si le club accepte ta candidature, vous pourrez discuter en privé.")
        : t("Indique ton niveau et tes disponibilités. Si le club accepte ta candidature, vous pourrez discuter en privé."))),
    el("button", { class: "button", type: "submit" }, t("Envoyer ma candidature")));
  onSubmit(form, async data => {
    const created = await api("POST", `/ads/${id}/applications`, data);
    keepDraft(start, start);                           // parti : plus rien à garder
    showStatus(created.status);
  });
  apply.replaceChildren(form);
}

// Pour un admin : retirer l'annonce, ou la rétablir.
function showAdminTools(ad) {
  const error = el("p", { class: "form-error", role: "alert", hidden: "" });
  // Une annonce clôturée par le club, ou trop vieille, peut encore être retirée : le club ne pourra plus la rouvrir.
  const button = el("button", {
    type: "button", class: "button",
    onclick: async () => {
      try {
        await api("PATCH", "/admin/ads/" + ad.id, { is_open: ad.closed_by_admin });
        location.reload();
      } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
      }
    },
  }, ad.closed_by_admin ? t("Rétablir l’annonce") : t("Retirer l’annonce"));
  apply.replaceChildren(
    ad.is_visible ? "" : el("p", {}, t("Annonce invisible : ce club n’est pas validé, ou son compte est bloqué.")),
    error, button);
}

// Signaler l'annonce à un admin.
function showReport(ad) {
  const report = document.getElementById("report");
  const form = el("form", { method: "post", novalidate: "" },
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

const isMine = ad => account.role === "club" && account.profile?.id === ad.club_id;

// Pour le club qui a publié l'annonce, ouverte ou non.
function showMyAd(ad, closed) {
  apply.replaceChildren(
    closed ? el("p", {}, closed) : "",
    el("div", { class: "actions" },
      el("a", { class: "button", href: "club.html" }, ad.is_visible ? t("Voir les candidatures") : t("Retour à mes annonces")),
      ad.closed_by_admin ? null : el("a", { href: "publier.html?id=" + ad.id }, t("Modifier l’annonce"))));
}

// Le bloc de droite dépend de la personne qui regarde.
function showApply(ad) {
  if (account.role === "admin") return showAdminTools(ad);
  if (ad.my_application) return showStatus(ad.my_application);
  const closed = ad.closed_by_admin ? t("Cette annonce a été retirée par l’équipe de MercaSport.")
    : ad.is_expired ? t("Cette annonce a été fermée après 60 jours : elle n’accepte plus de candidature.")
    : ad.is_open ? null : t("Le club a clôturé cette annonce : elle n’accepte plus de candidature.");
  if (isMine(ad)) return showMyAd(ad, closed);
  if (closed) return apply.replaceChildren(el("p", {}, closed));
  if (account.role === "player") {
    const saved = account.profile?.cv_sports;
    if (account.incomplete || (saved?.length && !saved.includes(ad.sport_code))) {
      const query = new URLSearchParams({ sport: ad.sport_code, retour: "offre.html?id=" + ad.id });
      return apply.replaceChildren(el("a", { class: "button", href: "mon-parcours.html?" + query },
        account.incomplete ? t("Terminer mon profil") : t("Complète ton CV dans ce sport pour postuler.")));
    }
    return showForm(ad);
  }
  apply.replaceChildren(el("p", {}, t("Seuls les joueurs peuvent postuler.")));
}

async function showAd() {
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
    if (ad.team_kind) facts.push([t("Équipe"), TEAMS[ad.team_kind]]);
    if (ad.sport_code === "football") facts.push([t("Pied fort"), t(ad.foot || "Peu importe")]);
    facts.push([t("Publiée"), since(ad.created_at)]);
    if (ad.edited_at) facts.push([t("Modifiée"), since(ad.edited_at)]);
    document.getElementById("ad-facts").append(
      ...facts.flatMap(([name, value]) => [el("dt", {}, name), el("dd", {}, value)]));
    showApply(ad);
    if (!isMine(ad) && account.role !== "admin") showReport(ad);
    status.hidden = true;
    document.getElementById("ad").hidden = false;
  } catch (error) {
    status.textContent = error.status === 400 ? t("Cette annonce n’existe pas.") : error.message;
  }
}

// Sans compte, on ne lit pas l'annonce. Un lien partagé mène donc à l'inscription, puis revient ici.
if (account) showAd();
else status.replaceWith(signUpWall(t("Crée ton compte pour voir cette annonce"), "offre.html" + location.search, { tag: "h1" }));
