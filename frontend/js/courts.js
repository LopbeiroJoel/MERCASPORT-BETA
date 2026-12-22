// Le dessin de chaque terrain et la place de chaque poste.
//
// Tout est dessiné à l'horizontale, l'attaque vers la droite.
// size   : largeur et hauteur du dessin.
// half   : true si on ne montre que la moitié du terrain (basket et volley).
// lines  : le tracé des lignes, au format SVG. M = aller à, H = ligne horizontale,
//          V = ligne verticale, A = arc de cercle, Z = fermer la forme.
// places : [profondeur, côté] de chaque poste, de 0 à 100.
//          Profondeur : 0 = derrière, 100 = devant. Côté : 0 = gauche, 100 = droite.
export const COURTS = {
  football: {
    size: [1200, 560],
    lines: `M2 2H1198V558H2ZM600 2V558M692 280A92 92 0 1 1 508 280A92 92 0 1 1 692 280
      M2 120H180V440H2M2 205H64V355H2M180 215A92 92 0 0 1 180 345
      M1198 120H1020V440H1198M1198 205H1136V355H1198M1020 215A92 92 0 0 0 1020 345`,
    places: {
      GB: [6, 50], DC: [20, 50], DG: [23, 13], DD: [23, 87], PG: [38, 11], PD: [38, 89], MDC: [35, 50],
      MC: [50, 50], MG: [55, 25], MD: [55, 75], MOC: [68, 50], AG: [80, 13], AD: [80, 87], BU: [90, 50],
    },
  },
  basket: {
    size: [1400, 1500],
    half: true,
    paint: "M1396 505H820V995H1396Z",                      // la raquette
    lines: `M4 4H1396V1496H4ZM4 570A180 180 0 0 1 4 930M1396 505H820V995H1396
      M820 570A180 180 0 0 0 820 930M1396 90H1101A675 675 0 0 0 1101 1410H1396
      M1265 750A23 23 0 1 1 1219 750A23 23 0 1 1 1265 750M1280 660V840`,
    places: { MJ: [19, 50], AR: [42, 85], AI: [45, 14], AF: [77, 79], PV: [73, 42] },
  },
  volley: {
    size: [1000, 900],
    half: true,
    paint: "M600 4H900V896H600Z",                          // la zone avant, à 3 mètres du filet
    lines: "M1000 4H4V896H1000M600 4V896",
    bold: "M900 0V900",                                    // le filet
    places: { LI: [27, 25], PO: [27, 77], RA: [74, 16], CE: [74, 50], PA: [74, 84] },
  },
  handball: {
    size: [1200, 600],
    paint: `M2 75A180 180 0 0 1 180 255V345A180 180 0 0 1 2 525Z
      M1198 75A180 180 0 0 0 1020 255V345A180 180 0 0 0 1198 525Z`,   // les zones des gardiens
    lines: `M2 2H1198V598H2ZM600 2V598M2 75A180 180 0 0 1 180 255V345A180 180 0 0 1 2 525
      M1198 75A180 180 0 0 0 1020 255V345A180 180 0 0 0 1198 525M210 285V315M990 285V315`,
    dashed: `M89 2A270 270 0 0 1 270 255V345A270 270 0 0 1 89 598
      M1111 2A270 270 0 0 0 930 255V345A270 270 0 0 0 1111 598`,
    bold: "M3 255V345M1197 255V345",                       // les buts
    places: { GB: [6, 50], AG: [87, 12], ARG: [64, 21], DC: [59, 50], ARD: [64, 79], AD: [87, 88], PV: [81, 50] },
  },
};

// Dessine un terrain. turned = true le tourne d'un quart de tour, l'attaque vers le haut (téléphone).
// attackOnly = true ne montre que la moitié où l'on attaque.
export function courtDrawing(sport, { turned = false, attackOnly = false } = {}) {
  const { size: [width, height], half, paint, lines, dashed, bold } = COURTS[sport];
  const shown = attackOnly && !half ? width / 2 : width;
  const box = turned ? [0, 0, height, shown] : [width - shown, 0, shown, height];
  const drawing = document.createElement("template");
  // innerHTML est sans danger ici : ce texte vient de ce fichier, pas d'un visiteur.
  drawing.innerHTML = `<svg class="court-lines ${turned ? "court-turned" : "court-flat"}"
      viewBox="${box.join(" ")}" preserveAspectRatio="none" aria-hidden="true">
    <g ${turned ? `transform="matrix(0 -1 1 0 0 ${width})"` : ""}>
      ${paint ? `<path class="paint" d="${paint}"/>` : ""}
      <path d="${lines}"/>
      ${dashed ? `<path class="dashed" d="${dashed}"/>` : ""}
      ${bold ? `<path class="bold" d="${bold}"/>` : ""}
    </g></svg>`;
  return drawing.content.firstElementChild;
}

// La place d'un poste, sous forme de variables CSS lues par pages.css.
export function placeStyle(sport, code, { attackOnly = false } = {}) {
  const { places, half } = COURTS[sport];
  const [depth, side] = places[code] || [50, 50];
  return `--depth:${attackOnly && !half ? (depth - 50) * 2 : depth};--side:${side}`;
}
