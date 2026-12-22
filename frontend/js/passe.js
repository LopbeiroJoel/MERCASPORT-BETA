// L'inscription dessinée comme une action : trois chasubles, trois passes, un but.
// @ (l'e-mail) passe à *** (le mot de passe), qui passe à CV (le profil).
// Le ballon est sur l'étape en cours : il avance quand la personne avance, jamais tout seul.
// C'est un dessin : les textes de la page disent la même chose aux lecteurs d'écran.
import { COURTS, courtDrawing } from "./courts.js";
import { t } from "./i18n.js";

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
  let sport = new URLSearchParams(back.split("?")[1]).get("sport");
  try { sport ??= sessionStorage.getItem("onglet"); } catch { /* stockage bloqué */ }
  return sport in COURTS ? sport : "football";
}

function make(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

// Les pointillés d'une passe : ils partent et arrivent un peu avant les chasubles.
function passes(side) {
  const drawing = document.createElement("template");
  const lines = PLAY.slice(1).map((end, index) => {
    const [x1, y1] = PLAY[index][side], [x2, y2] = end[side];
    const point = part => [x1 + (x2 - x1) * part, y1 + (y2 - y1) * part];
    const [from, to] = side === "tall" ? [point(0.26), point(index === 2 ? 0.88 : 0.74)] : [point(0.36), point(index === 2 ? 0.85 : 0.68)];
    return `<line x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}"/>`;
  });
  // innerHTML est sans danger ici : ces nombres viennent de ce fichier.
  drawing.innerHTML = `<svg class="passes ${side}" viewBox="0 0 100 100" preserveAspectRatio="none">${lines.join("")}</svg>`;
  return drawing.content.firstElementChild;
}

function place(node, { tall, flat }) {
  for (const [name, value] of [["--x", tall[0]], ["--y", tall[1]], ["--flat-x", flat[0]], ["--flat-y", flat[1]]]) node.style.setProperty(name, value);
}

// Dessine l'action dans « box ». Renvoie goTo(étape) : 1 = e-mail, 2 = mot de passe, 3 = profil, 4 = but.
export function drawPlay(box, sport, step) {
  box.dataset.sport = sport;
  const shirts = PLAY.slice(0, 3).map(spot => {
    const shirt = make("div", "shirt", make("span", "bib", spot.mark), make("span", "shirt-label", spot.label));
    place(shirt, spot);
    return shirt;
  });
  const ball = make("div", "ball");
  const court = make("div", "play-court", courtDrawing(sport, { turned: true, attackOnly: true }), courtDrawing(sport),
    passes("tall"), passes("flat"), ...shirts, ball);

  function goTo(next) {
    shirts.forEach((shirt, index) => {
      shirt.classList.toggle("now", index + 1 === next);
      shirt.classList.toggle("later", index + 1 > next);
    });
    court.querySelectorAll(".passes").forEach(drawing =>
      [...drawing.children].forEach((line, index) => line.classList.toggle("played", index + 1 < next)));
    ball.classList.toggle("scored", next === 4);
    place(ball, PLAY[next - 1]);
  }
  goTo(step);
  box.replaceChildren(court);
  box.hidden = false;
  return goTo;
}
