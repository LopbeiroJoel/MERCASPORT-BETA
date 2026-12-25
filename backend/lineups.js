// Les formations de chaque sport, et la vérification d'une composition. L'enregistrement est dans routes/lineups.js.
const { HttpError, bigId, isRevision } = require('./validate');

// Chaque ligne du terrain indique les postes de gauche à droite, du fond
// vers l’attaque. Les sigles sont ceux du catalogue et des chasubles du site.
const TACTICS = {
  FOOTBALL: {
    '4-3-3': ['GB', 'DG DC DC DD', 'MC MC MC', 'AG BU AD'],
    '4-4-2': ['GB', 'DG DC DC DD', 'MG MC MC MD', 'BU BU'],
    '4-2-3-1': ['GB', 'DG DC DC DD', 'MDC MDC', 'AG MOC AD', 'BU'],
    '3-5-2': ['GB', 'DC DC DC', 'PG MC MC MC PD', 'BU BU'],
  },
  BASKET: { '1-2-2': ['MJ', 'AI AR', 'AF PV'] },
  VOLLEY: { '5-1': ['RA CE PA', 'PO CE RA'] },
  HANDBALL: { '3-3': ['GB', 'ARG DC ARD', 'AG PV AD'] },
};

// Les formations d'un sport, avec la place de chaque poste sur le terrain, en pourcentage :
// depth, du fond vers l'attaque ; side, de gauche à droite.
function formations(sport) {
  return Object.entries(TACTICS[sport] || {}).map(([code, lines]) => ({
    code,
    slots: lines.flatMap((line, i) => {
      const positions = line.split(' ');
      return positions.map((position, j) => ({
        position,
        depth: Math.round(10 + 80 * i / (lines.length - 1)),
        side: Math.round(100 * (j + 0.5) / positions.length),
      }));
    }),
  }));
}

// Vérifie la feuille envoyée par le staff. Renvoie une entrée par joueur : sa place, et son poste s'il est titulaire.
function validateLineup(sport, body) {
  const { formation, revision, starters, publish } = body || {};
  // Au football, les remplaçants sont les autres joueurs convoqués : ceux de la demande ne sont pas lus.
  const bench = sport === 'FOOTBALL' ? [] : body?.bench;
  const layout = formations(sport).find(option => option.code === formation);
  if (!layout || !Array.isArray(starters) || starters.length !== layout.slots.length
      || !Array.isArray(bench) || typeof publish !== 'boolean' || !isRevision(revision)) {
    throw new HttpError(400, 'Vérifie la formation et les postes de ce sport.');
  }
  if (publish && starters.includes(null)) {
    throw new HttpError(400, 'Choisis tous les titulaires avant de partager la composition.');
  }
  const entries = [];
  const selected = new Set();
  [...starters, ...bench].forEach((value, i) => {
    const starter = i < starters.length;
    if (starter && value === null) return;
    const membership = bigId(value);
    if (selected.has(membership)) throw new HttpError(400, 'Chaque joueur ne peut figurer qu’une fois sur la feuille de match.');
    selected.add(membership);
    entries.push({ membership, slot: i + 1, position: starter ? layout.slots[i].position : null });
  });
  return { formation, revision, publish, entries };
}

module.exports = { formations, validateLineup };
