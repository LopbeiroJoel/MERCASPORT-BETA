// L'inscription dessinée comme une action : trois chasubles, trois passes, un but.
// @ (l'e-mail) passe à *** (le mot de passe), qui passe à CV (le profil).
// Le ballon est sur l'étape en cours : il avance quand la personne avance, jamais tout seul.
// C'est un dessin : les textes de la page disent la même chose aux lecteurs d'écran.
import { COURTS, courtDrawing } from "./courts.js";
import { el } from "./dom.js";
import { t } from "./i18n.js";
import { tabMemory } from "./storage.js";

// La place de chaque chasuble, puis du but, en pourcentage.
// tall : terrain debout, l'attaque vers le haut (ordinateur). flat : couché, vers la droite (téléphone).
const PLAY = [
  { mark: "@", label: t("E-mail"), tall: [25, 82], flat: [13, 60] },
  { mark: "***", label: t("Mot de passe"), tall: [73, 57], flat: [45, 32] },
  { mark: "CV", label: t("Profil"), tall: [32, 31], flat: [77, 60] },
  { tall: [50, 1.5], flat: [98.5, 50] },
];

// Le terrain du sport d'où vient la personne : l'annonce ou l'onglet qu'elle regardait. Sinon, le football.
export function sportOfOrigin() {
  const back = new URLSearchParams(location.search).get("retour") || "";
  const sport = new URLSearchParams(back.split("?")[1]).get("sport") ?? tabMemory.read("onglet");
  return sport in COURTS ? sport : "football";
}

// Les pointillés d'une passe partent un peu après une chasuble, et s'arrêtent un peu avant la suivante.
// 0 est la place de la première, 1 celle de la seconde. Le tir, lui, va plus près de son but.
const DASHES = {
  tall: { start: 0.26, end: 0.74, shot: 0.88 },
  flat: { start: 0.36, end: 0.68, shot: 0.85 },
};

// Les trois traits, pour le terrain debout (tall) ou couché (flat).
function passes(side) {
  const { start, end, shot } = DASHES[side];
  const lines = PLAY.slice(1).map((next, index) => {
    const [x1, y1] = PLAY[index][side], [x2, y2] = next[side];
    const point = part => [x1 + (x2 - x1) * part, y1 + (y2 - y1) * part];
    const from = point(start), to = point(next.mark ? end : shot);
    return `<line x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}"/>`;
  });
  const drawing = document.createElement("template");
  // innerHTML est sans danger ici : ces nombres viennent de ce fichier.
  drawing.innerHTML = `<svg class="passes ${side}" viewBox="0 0 100 100" preserveAspectRatio="none">${lines.join("")}</svg>`;
  return drawing.content.firstElementChild;
}

// Donne sa place à une chasuble ou au ballon, sur les deux terrains (css/inscription.css).
function place(node, { tall, flat }) {
  const values = { "--x": tall[0], "--y": tall[1], "--flat-x": flat[0], "--flat-y": flat[1] };
  for (const [name, value] of Object.entries(values)) node.style.setProperty(name, value);
}

// Dessine l'action dans « box ». Renvoie goTo(étape) : 1 = e-mail, 2 = mot de passe, 3 = profil, 4 = but.
export function drawPlay(box, sport, step) {
  box.dataset.sport = sport;
  const shirts = PLAY.slice(0, 3).map(spot => {
    const shirt = el("div", { class: "shirt" },
      el("span", { class: "bib" }, spot.mark), el("span", { class: "shirt-label" }, spot.label));
    place(shirt, spot);
    return shirt;
  });
  const ball = el("div", { class: "ball" });
  const court = el("div", { class: "play-court" },
    courtDrawing(sport, { turned: true, attackOnly: true }), courtDrawing(sport),
    passes("tall"), passes("flat"), ...shirts, ball);

  function goTo(next) {
    shirts.forEach((shirt, index) => {
      shirt.classList.toggle("now", index + 1 === next);
      shirt.classList.toggle("later", index + 1 > next);
    });
    for (const drawing of court.querySelectorAll(".passes")) {
      [...drawing.children].forEach((line, index) => line.classList.toggle("played", index + 1 < next));
    }
    ball.classList.toggle("scored", next === 4);
    place(ball, PLAY[next - 1]);
  }
  goTo(step);
  box.replaceChildren(court);
  box.hidden = false;
  return goTo;
}
