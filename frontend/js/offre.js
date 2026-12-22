// Détail d'une offre et candidature.
import { api } from "./api.js";
import { account } from "./layout.js";
import { el, since, onSubmit, STATUS } from "./ui.js";

const id = new URLSearchParams(location.search).get("id");
const status = document.getElementById("status");
const apply = document.getElementById("apply");

function showStatus(value) {
  apply.replaceChildren(
    el("h2", {}, "Ta candidature"),
    el("p", { class: `status ${value}`, role: "status" }, STATUS[value]),
    el("p", {}, value === "pending" ? "Le club a reçu ton message et ton profil." : null),
    el("a", { href: "candidatures.html" }, "Voir mes candidatures"));
}

function showForm() {
  const form = el("form", { novalidate: "" },
    el("h2", {}, "Postuler"),
    el("p", { class: "form-error", role: "alert", hidden: "" }),
    el("div", { class: "field" },
      el("label", { for: "message" }, "Message au club"),
      el("textarea", { id: "message", name: "message", rows: 6, minlength: 20, maxlength: 2000, required: "", "aria-describedby": "message-hint" }),
      el("small", { id: "message-hint" }, "Ton niveau, tes disponibilités. Le club verra aussi ton profil, ton e-mail et ton téléphone.")),
    el("button", { class: "button", type: "submit" }, "Envoyer ma candidature"));
  onSubmit(form, async data => {
    const created = await api("POST", `/ads/${id}/applications`, data);
    showStatus(created.status);
  });
  apply.replaceChildren(form);
}

// Le bloc de droite dépend de la personne qui regarde.
function showApply(ad) {
  if (ad.my_application) return showStatus(ad.my_application);
  if (!ad.is_open) return apply.replaceChildren(el("p", {}, "Le club a clôturé cette annonce : elle n’accepte plus de candidature."));
  if (account?.role === "player") return showForm();
  if (account?.role === "club") {
    return apply.replaceChildren(account.profile.id === ad.club_id
      ? el("a", { class: "button", href: "club.html" }, "Voir les candidatures")
      : el("p", {}, "Seuls les joueurs peuvent postuler."));
  }
  const back = `?retour=${encodeURIComponent(`offre.html?id=${ad.id}`)}`;
  apply.replaceChildren(
    el("h2", {}, "Ce poste t’intéresse ?"),
    el("p", {}, "Il faut un compte joueur pour écrire au club."),
    el("div", { class: "actions" },
      el("a", { class: "button", href: "inscription.html" + back }, "Créer un compte"),
      el("a", { class: "button quiet", href: "connexion.html" + back }, "Se connecter")));
}

try {
  const ad = await api("GET", "/ads/" + encodeURIComponent(id));
  document.title = `${ad.title}, MercaSport`;
  document.getElementById("ad-title").textContent = ad.title;
  document.getElementById("ad-club").textContent = `${ad.club}, ${ad.city}`;
  document.getElementById("ad-description").textContent = ad.description;
  const facts = { Sport: ad.sport, Poste: ad.position, Division: `${ad.division} (${ad.division_label})` };
  if (ad.sport_code === "football") facts["Pied fort"] = ad.foot || "Peu importe";
  facts.Publiée = since(ad.created_at);
  document.getElementById("ad-facts").append(
    ...Object.entries(facts).flatMap(([name, value]) => [el("dt", {}, name), el("dd", {}, value)]));
  showApply(ad);
  status.hidden = true;
  document.getElementById("ad").hidden = false;
} catch (error) {
  status.textContent = error.status === 400 ? "Cette annonce n’existe pas." : error.message;
}
