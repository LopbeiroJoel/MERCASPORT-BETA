// Les candidatures du joueur connecté.
import { api } from "./api.js";
import { account, requireAccount } from "./layout.js";
import { chatButton } from "./messages.js";
import { t } from "./i18n.js";
import { el, bib, since, plural, STATUS, positionForReaders, showFailure, teamLevel, onSubmit, messageDraft } from "./ui.js";

const status = document.getElementById("status");
let count = 0;                                         // les candidatures encore dans la liste

function showCount() {
  if (count) status.textContent = plural(count, "candidature");
  else status.replaceChildren(t("Tu n’as aucune candidature. "), el("a", { href: "offres.html" }, t("Voir les offres")));
}

// Peut-on encore postuler à cette annonce ?
const canApply = item => item.is_open && item.is_visible;

// « Retirer ma candidature » s'ouvre sur ce qui va se passer, puis sur le bouton qui confirme.
function withdrawTool(item, withdrawn) {
  const consequence = item.status === "accepted"
    ? t("Le club comptait sur toi : il sera prévenu par e-mail, sauf s’il a coupé ses alertes. Votre discussion sera effacée pour vous deux.")
    : t("Le club ne verra plus ton message ni ton CV.");
  const form = el("form", { method: "post", novalidate: "" },
    el("p", {}, consequence, " ", canApply(item)
      ? t("Tu pourras postuler de nouveau tant que l’annonce est ouverte.")
      : t("L’annonce est fermée : tu ne pourras pas postuler de nouveau.")),
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("button", { class: "button quiet", type: "submit" }, t("Oui, retirer ma candidature")));
  onSubmit(form, async () => {
    await api("DELETE", "/applications/" + item.id);
    withdrawn();
  });
  // Plusieurs lignes ont le même lien : le titre et le club les distinguent pour un lecteur d'écran.
  return el("details", {},
    el("summary", { "aria-label": t("Retirer ma candidature : {title}, {club}", item) }, t("Retirer ma candidature")), form);
}

// « Football, Régional 2, FC Nord. Envoyée hier. » Le nom du club mène à sa page, si elle est visible.
// t() laisse « {club} » en place : on coupe la phrase à cet endroit, dans les deux langues.
function describe(item) {
  const [before, after] = t("{sport}, {division}, {club}. Envoyée {date}.",
    { sport: t(item.sport), division: teamLevel(item), date: since(item.created_at) }).split("{club}");
  return [before, item.is_visible ? el("a", { href: "fiche-club.html?id=" + item.club_id }, item.club) : item.club, after];
}

function applicationItem(item) {
  const chat = item.status === "accepted" && item.is_visible ? chatButton(item.id, item.club, item) : null;
  const state = el("span", { class: `side status ${item.status}` }, STATUS[item.status]);
  // Après un refus, il n'y a plus rien à retirer : le club a déjà répondu.
  const tools = item.status === "rejected" ? null : el("div", { class: "ad-tools" }, withdrawTool(item, withdrawn));

  // La ligne reste en place jusqu'à la prochaine visite : on voit ce qui vient de changer, et on peut revenir en arrière.
  function withdrawn() {
    if (canApply(item)) messageDraft(account.profile.id, item.ad_id).keep("", item.message);   // l'annonce le remettra dans le formulaire
    const done = el("p", { tabindex: "-1" },
      el("span", { class: "visually-hidden" }, t("Candidature retirée. ")), t("Le club ne la voit plus. "),
      canApply(item) ? el("a", { href: `offre.html?id=${item.ad_id}` }, t("Postuler de nouveau")) : null);
    chat?.remove();
    state.className = "side";
    state.textContent = t("Retirée");
    tools.replaceChildren(done);
    done.focus();                                      // le bouton n'est plus là : le clavier et le lecteur d'écran repartent d'ici
    count -= 1;
    showCount();
  }

  return el("li", {},
    el("div", { class: "ad-row" },
      el("span", { class: "division", "aria-hidden": "true" }, item.division),
      bib(item.position_code, item.sport_code),
      el("div", {},
        el("h3", {}, item.is_visible ? el("a", { href: `offre.html?id=${item.ad_id}` }, item.title) : item.title),
        el("p", {}, positionForReaders(item), ...describe(item)),
        item.edited_since ? el("p", {}, t("Le club a modifié cette annonce depuis ta candidature.")) : null,
        chat),
      state),
    tools);
}

async function showApplications() {
  try {
    const applications = await api("GET", "/my/applications");
    count = applications.length;
    showCount();
    document.getElementById("applications").replaceChildren(...applications.map(applicationItem));
  } catch (error) {
    showFailure(status, error.message, showApplications);
  }
}

if (requireAccount("player")) showApplications();
