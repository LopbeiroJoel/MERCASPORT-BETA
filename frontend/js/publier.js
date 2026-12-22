// Publication d'une annonce (réservé aux clubs).
import { api } from "./api.js";
import { account, sports, requireAccount, whenSportsReady } from "./layout.js";
import { t } from "./i18n.js";
import { onSubmit, linkSport } from "./ui.js";

const status = document.getElementById("status");
if (account && account.role !== "club") {
  status.textContent = t("Seuls les clubs peuvent publier une annonce.");
} else if (requireAccount("club")) {
  whenSportsReady(status, showForm);
}

function showForm() {
  const form = document.getElementById("form");
  const { sport_code, position_code, division, foot } = form.elements;
  // Le club peut avoir plusieurs équipes. Les sports autorisés viennent du serveur.
  const allowed = account.profile.ad_sports;
  const available = sports.filter(item => allowed.includes(item.code));
  if (!available.length) {
    status.textContent = t("Ton club ne peut publier dans aucun sport pour le moment.");
    status.hidden = false;
    return;
  }
  const updateSport = linkSport(available, { sport: sport_code, position: position_code, division, foot });
  const requested = new URLSearchParams(location.search).get("sport");
  sport_code.value = available.length === 1 ? available[0].code : allowed.includes(requested) ? requested : "";
  updateSport();
  form.hidden = false;
  onSubmit(form, async data => {
    const { id } = await api("POST", "/ads", data);
    location.href = `offre.html?id=${id}`;
  });
}
