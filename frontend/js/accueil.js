// Accueil : le terrain et les dernières annonces.
import { api } from "./api.js";
import { account } from "./layout.js";
import { el, bib, adRow, plural } from "./ui.js";

// La place de chaque poste : [profondeur, côté], de 0 à 100.
// Profondeur : 0 = notre but, 100 = le but adverse. Côté : 0 = gauche, 100 = droite.
const PLACES = {
  GB: [6, 50], DC: [20, 50], DG: [23, 13], DD: [23, 87], PG: [38, 11], PD: [38, 89], MDC: [35, 50],
  MC: [50, 50], MG: [55, 25], MD: [55, 75], MOC: [68, 50], AG: [80, 13], AD: [80, 87], BU: [90, 50],
};

async function showPitch() {
  try {
    const positions = await api("GET", "/positions");
    document.getElementById("pitch-players").append(...positions.map(({ code, label, open_ads }) => {
      const [depth, side] = PLACES[code];
      return el("li", { style: `--depth:${depth};--side:${side}`, class: open_ads ? null : "empty" },
        el("a", { href: `offres.html?position=${code}` },
          bib(code),
          el("span", { class: "label" }, label),
          el("span", {}, open_ads ? plural(open_ads, "offre") : "aucune offre")));
    }));
  } catch (error) {
    document.getElementById("pitch-status").textContent = error.message;
  }
}

async function showLatest() {
  const status = document.getElementById("latest-status");
  try {
    const ads = await api("GET", "/ads");
    document.getElementById("latest").append(...ads.slice(0, 6).map(adRow));
    status.textContent = ads.length ? "" : "Aucune annonce pour le moment. Reviens bientôt.";
    status.hidden = ads.length > 0;
  } catch (error) {
    status.textContent = error.message;
  }
}

if (account?.role === "player") document.getElementById("club-call").hidden = true;
showPitch();
showLatest();
