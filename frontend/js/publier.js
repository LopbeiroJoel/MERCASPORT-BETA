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
  const teamSport = account.profile.team_sport;
  const available = teamSport ? sports.filter(item => item.code === teamSport) : sports;
  const updateSport = linkSport(available, { sport: sport_code, position: position_code, division, foot });
  sport_code.value = teamSport || new URLSearchParams(location.search).get("sport") || "";
  updateSport();
  form.hidden = false;
  onSubmit(form, async data => {
    const { id } = await api("POST", "/ads", data);
    location.href = `offre.html?id=${id}`;
  });
}
