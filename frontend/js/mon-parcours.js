// Le CV d'un joueur, ou la fiche d'un club : c'est aussi la dernière étape de l'inscription.
// On choisit d'abord un sport, puis « ?sport=football » ouvre le formulaire. Celui du CV est dans cv-form.js.
import { api } from "./api.js";
import { COURTS, courtDrawing } from "./courts.js";
import { addOptions, fillPlayer, playerData, showTitles } from "./cv-form.js";
import { showSummary } from "./cv-summary.js";
import { t } from "./i18n.js";
import { account, requireAccount, refreshAccount, sports, sportsError, loadSports } from "./layout.js";
import { drawPlay } from "./passe.js";
import { sportTile } from "./sport-tile.js";
import { byId, el, facts, nextPage, note, onSubmit, showFailure } from "./ui.js";

const form = byId("form");
const status = byId("status");
const params = new URLSearchParams(location.search);
const player = account?.role === "player";             // sinon, c'est un club
const signingUp = Boolean(account?.incomplete);        // la première fois : c'est la fin de l'inscription
let sport;

// ----- Le choix du sport -----

// L'adresse de cette page pour un sport, ou pour en choisir un autre. Elle garde la page où revenir ensuite.
function pathFor(code) {
  const query = new URLSearchParams(params);
  if (code) query.set("sport", code);
  else query.delete("sport");
  return "mon-parcours.html" + (query.toString() ? "?" + query : "");
}

// written : les sports où le joueur a déjà un CV.
function chooseSport(written) {
  byId("page-title").textContent = player ? t("Quel sport pratiques-tu ?") : t("Dans quel sport recrutes-tu ?");
  status.textContent = player ? t("Choisis un sport pour compléter ton CV.") : t("Choisis le sport de ton équipe.");
  byId("sports").replaceChildren(...sports.map(item =>
    sportTile(item, pathFor(item.code), written.includes(item.code) ? t("Modifier mon CV") : null)));
  byId("sports").hidden = false;
}

// ----- Le formulaire -----

// Ce qui suit la saisie : l'aperçu, et les titres du formulaire.
function update() {
  if (!player) return updateClub();
  const data = playerData();
  showTitles(data);
  showSummary(sport, data);
}

function updateClub() {
  byId("credential-label").textContent = byId("credential_kind").value === "AFFILIATION"
    ? t("Numéro d’affiliation") : t("Numéro de licence");
  byId("preview-title").textContent = byId("name").value.trim() || t("Aperçu du club");
  const team = byId("team_name").value.trim();
  const division = byId("division").value;
  byId("summary").replaceChildren(
    team || division ? el("div", { class: "preview-role" },
      el("strong", {}, team || t("Nom de l’équipe")), el("span", {}, division)) : "",
    facts([[t("Ville"), byId("club_city").value]]),
    note(t("MercaSport vérifie le club et ton rôle avant de publier les annonces.")));
}

function edit(profile) {
  byId("editor-title").textContent = player ? t("Mon CV sportif") : t("Inscrire mon club");
  byId("change-sport").href = pathFor();
  byId("sport-hero").dataset.sport = sport.code;
  byId("sport-label").textContent = sport.label;
  byId("pitch").style.setProperty("--ratio", COURTS[sport.code].size.join(" / "));
  byId("pitch").append(courtDrawing(sport.code));
  const fields = byId(account.role + "-fields");
  fields.hidden = fields.disabled = false;
  if (player) {
    fillPlayer(sport, profile, update);
    linkPreview();
  } else addOptions(byId("division"), sport.divisions, true);
  byId("save").textContent = player ? t("Enregistrer mon CV") : t("Envoyer ma demande");
  form.addEventListener("input", update);
  update();
  onSubmit(form, async ({ club_city, ...club }) => {
    const body = player ? playerData() : { ...club, city: club_city, sport_code: sport.code };
    const saved = await api("PUT", "/onboarding", body);
    form.reset();
    finish(saved);
    await refreshAccount();
  });
  byId("intro").hidden = true;
  byId("editor").hidden = false;
}

// Sur un téléphone, l'aperçu est sous le formulaire : « Revenir au formulaire » ramène là d'où l'on vient.
function linkPreview() {
  const back = document.querySelector(".back-to-form");
  document.querySelector(".pitch-link").addEventListener("click", () => { back.href = "#position_code"; });
  byId("view-preview").addEventListener("click", () => { back.href = "#form"; });
}

// ----- C'est enregistré -----

function finish(saved) {
  byId("editor").hidden = true;
  byId("done").hidden = false;
  byId("done-title").textContent = player ? t("Ton CV est enregistré") : t("Ta demande a été envoyée");
  byId("message").textContent = player
    ? t("Tu peux maintenant postuler aux offres de {sport}.", { sport: sport.label.toLowerCase() })
    : t("MercaSport vérifie le club et ton rôle avant de publier les annonces.");
  byId("more").hidden = !player || saved.sports.length >= sports.length;
  byId("more").href = pathFor();
  if (params.get("retour")) {
    byId("continue").href = nextPage(account.role);
    byId("continue").textContent = t("Continuer");
  }
  if (signingUp) celebrate();
  scrollTo({ top: 0 });
  byId("done-title").focus({ preventScroll: true });
}

// L'inscription est finie : le ballon part au fond du but (js/passe.js).
function celebrate() {
  byId("done").className = "signup";
  byId("done-side").className = "signup-side";
  byId("message").className = "signup-lead";
  const goTo = drawPlay(byId("play"), sport.code, 3);
  // Deux images d'attente : le terrain s'affiche d'abord, puis le tir part.
  requestAnimationFrame(() => requestAnimationFrame(() => goTo(4)));
}

// ----- La page -----

async function start() {
  if (sportsError) {
    return showFailure(status, sportsError, async () => {
      await loadSports();
      start();
    });
  }
  sport = sports.find(item => item.code === params.get("sport"));
  try {
    const { profile, sports: written } = await api("GET", "/onboarding" + (sport ? "?sport=" + sport.code : ""));
    if (!player && profile) location.replace("profil.html");   // la fiche d'un club se modifie dans son profil
    else if (sport) edit(profile);
    else chooseSport(written);
  } catch (error) {
    showFailure(status, error.message, start);
  }
}

if (requireAccount()) {
  if (account.role === "admin") location.replace("profil.html");
  else start();
}
