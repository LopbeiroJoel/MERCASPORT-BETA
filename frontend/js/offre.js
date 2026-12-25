// Détail d'une offre et candidature.
import { api } from "./api.js";
import { applicantLine, availableDays, sportCV } from "./cv.js";
import { messageDraft } from "./draft.js";
import { heartButton } from "./favoris.js";
import { lang, t, tPosition } from "./i18n.js";
import { account, sports } from "./layout.js";
import {
  bib, button, byId, el, errorLine, facts, field, onSubmit, removalTool, reportTool, say, since, STATUS, TEAMS,
} from "./ui.js";

const id = new URLSearchParams(location.search).get("id");
const status = byId("status");
const apply = byId("apply");                           // le bloc de droite : postuler, ou ce qu'on peut faire de l'annonce

// ----- Postuler -----

// Le joueur tel que le club le verra. C'est la forme que le serveur donnera au club (GET /ads/:id/applications) :
// on la fabrique ici, pour montrer au joueur ce qu'il envoie avant qu'il ne l'envoie.
async function myCandidate(ad) {
  const { profile: cv } = await api("GET", "/onboarding?sport=" + ad.sport_code);
  const { profile } = account;
  const positions = sports.find(sport => sport.code === ad.sport_code)?.positions ?? [];
  const label = code => positions.find(position => position.code === code)?.label;
  const person = {
    sport: ad.sport, sport_code: ad.sport_code,
    first_name: profile.first_name, last_name: profile.last_name, city: profile.city,
  };
  const play = source => ({
    position_code: source.position_code, position: label(source.position_code), foot: source.foot, bio: source.bio,
  });
  if (cv) {
    const extras = cv.additional_positions ?? [];
    return {
      ...person, ...play(cv),
      fits: [cv.position_code, ...extras].includes(ad.position_code),
      cv: { ...cv, additional_positions: extras.map(label) },
    };
  }
  // Un compte d'avant les CV : le club voit sa fiche, si elle est dans le même sport.
  return profile.sport_code === ad.sport_code ? { ...person, ...play(profile) } : person;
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

async function showForm(ad) {
  apply.replaceChildren(el("p", { role: "status" }, t("Chargement de ton CV…")));
  // Sans réponse du serveur, on peut quand même postuler : le message est seulement à écrire en entier.
  const person = await myCandidate(ad).catch(() => null);
  const start = person ? firstWords(person, ad) : "";
  // Un message commencé reste là si le joueur va corriger son CV.
  const draft = messageDraft(account.profile?.id, id);
  const message = el("textarea", {
    id: "message", name: "message", rows: 7, minlength: 20, maxlength: 2000, required: "",
  });
  message.value = draft.read(start);
  message.addEventListener("input", () => draft.keep(start, message.value));
  const hint = person && message.value.startsWith(start)
    ? t("Ce début vient de ton CV : change-le comme tu veux. Si le club accepte ta candidature, vous pourrez discuter en privé.")
    : t("Indique ton niveau et tes disponibilités. Si le club accepte ta candidature, vous pourrez discuter en privé.");
  const form = el("form", { method: "post", novalidate: "" },
    el("h2", {}, t("Postuler")),
    person ? showCandidate(person, ad) : null,
    errorLine(),
    field(t("Message au club"), message, hint),
    el("button", { type: "submit", class: "button" }, t("Envoyer ma candidature")));
  onSubmit(form, async data => {
    const created = await api("POST", `/ads/${id}/applications`, data);
    draft.keep(start, start);                          // parti : plus rien à garder
    showStatus(created.status);
  });
  apply.replaceChildren(form);
}

// La candidature est déjà partie.
function showStatus(value) {
  apply.replaceChildren(
    el("h2", {}, t("Ta candidature")),
    el("p", { class: `status ${value}`, role: "status" }, STATUS[value]),
    el("p", {}, value === "pending" ? t("Le club a reçu ton message et ton profil.") : null),
    el("a", { href: "candidatures.html" },
      value === "rejected" ? t("Voir mes candidatures") : t("Voir ou retirer ma candidature")));
}

// Un joueur dont le CV manque dans ce sport le remplit d'abord, puis revient ici.
function showMissingCV(ad) {
  const query = new URLSearchParams({ sport: ad.sport_code, retour: "offre.html?id=" + ad.id });
  apply.replaceChildren(el("a", { class: "button", href: "mon-parcours.html?" + query },
    account.incomplete ? t("Terminer mon profil") : t("Complète ton CV dans ce sport pour postuler.")));
}

// ----- Le club et l'admin -----

const isMine = ad => account.role === "club" && account.profile?.id === ad.club_id;

// Pour le club qui a publié l'annonce, ouverte ou non.
function showMyAd(ad, closed) {
  apply.replaceChildren(
    closed ? el("p", {}, closed) : "",
    el("div", { class: "actions" },
      el("a", { class: "button", href: "club.html" },
        ad.is_visible ? t("Voir les candidatures") : t("Retour à mes annonces")),
      ad.closed_by_admin ? null : el("a", { href: "publier.html?id=" + ad.id }, t("Modifier l’annonce"))));
}

// Pour un admin : retirer l'annonce, ou la rétablir.
function showAdminTools(ad) {
  const error = errorLine();
  const restore = () => button(t("Rétablir l’annonce"), async () => {
    try {
      await api("PATCH", "/admin/ads/" + ad.id, { is_open: true });
      location.reload();
    } catch (problem) {
      say(error, problem.message);
    }
  }, "button");
  const reason = ad.closed_by_admin ? t("Cette annonce a été retirée par l’équipe de MercaSport.")
    : ad.is_visible ? null : t("Annonce invisible : ce club n’est pas validé, ou son compte est bloqué.");
  apply.replaceChildren(
    reason ? el("p", {}, reason) : "",
    error,
    // Une annonce clôturée par le club, ou trop vieille, peut encore être retirée : le club ne pourra plus la rouvrir.
    ad.closed_by_admin ? restore() : removalTool(ad.id, ad.id, () => location.reload()));
}

// ----- La page -----

// Pourquoi l'annonce n'accepte plus de candidature. null : elle est ouverte.
function closedReason(ad) {
  if (ad.closed_by_admin) return t("Cette annonce a été retirée par l’équipe de MercaSport.");
  if (ad.is_expired) return t("Cette annonce a été fermée après 60 jours : elle n’accepte plus de candidature.");
  return ad.is_open ? null : t("Le club a clôturé cette annonce : elle n’accepte plus de candidature.");
}

// Le bloc de droite dépend de la personne qui regarde.
function showApply(ad) {
  if (account.role === "admin") return showAdminTools(ad);
  if (ad.my_application) return showStatus(ad.my_application);
  const closed = closedReason(ad);
  if (isMine(ad)) return showMyAd(ad, closed);
  if (closed) return apply.replaceChildren(el("p", {}, closed));
  if (account.role !== "player") return apply.replaceChildren(el("p", {}, t("Seuls les joueurs peuvent postuler.")));
  const written = account.profile?.cv_sports;          // les sports où le joueur a déjà un CV
  if (account.incomplete || (written?.length && !written.includes(ad.sport_code))) return showMissingCV(ad);
  showForm(ad);
}

function showDetails(ad) {
  document.title = `${ad.title}, MercaSport`;
  byId("ad-title").textContent = ad.title;
  byId("ad-club").append(el("a", { href: "fiche-club.html?id=" + ad.club_id }, ad.club), `, ${ad.city}`);
  byId("ad-club").after(heartButton(ad, { label: true }));
  byId("ad-description").textContent = ad.description;
  facts([
    [t("Sport"), t(ad.sport)],
    [t("Poste"), tPosition(ad.sport_code, ad.position)],
    [t("Division"), `${ad.division} (${t(ad.division_label)})`],
    [t("Équipe"), TEAMS[ad.team_kind]],
    [t("Pied fort"), ad.sport_code === "football" && t(ad.foot || "Peu importe")],
    [t("Publiée"), since(ad.created_at)],
    [t("Modifiée"), ad.edited_at && since(ad.edited_at)],
  ], byId("ad-facts"));
}

async function showAd() {
  try {
    const ad = await api("GET", "/ads/" + encodeURIComponent(id));
    showDetails(ad);
    showApply(ad);
    if (!isMine(ad) && account.role !== "admin") {
      byId("report").append(reportTool(`/ads/${ad.id}/reports`,
        t("Signaler cette annonce"), t("Signalement envoyé. Merci, on va regarder cette annonce.")));
    }
    status.hidden = true;
    byId("ad").hidden = false;
  } catch (error) {
    status.textContent = error.status === 400 ? t("Cette annonce n’existe pas.") : error.message;
  }
}

showAd();
