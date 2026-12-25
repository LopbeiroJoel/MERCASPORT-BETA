// Vérifie le CV d'un joueur et la fiche d'inscription d'un club, avant de les enregistrer (backend/onboarding.js).
const { FEET, HttpError, text, choice, website } = require('./validate');

// Les codes de fédération sont choisis côté serveur. Un numéro reste du texte :
// les éventuels zéros initiaux identifient le club ou le titulaire de la licence.
const federations = { football: 'FFF', basket: 'FFBB', volley: 'FFVOLLEY', handball: 'FFHANDBALL' };
const hands = ['Droite', 'Gauche', 'Les deux'];
const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const motivations = ['find_club', 'promotion', 'playing_time', 'return', 'competition', 'fun', 'trials', 'new_position'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function empty(value) {
  return value === undefined || value === null || value === '';
}

// Une saison ou une distinction peut être datée de l'année qui vient, pas plus loin.
const lastYear = () => new Date().getUTCFullYear() + 1;

// Refuse un objet qui contient autre chose que les champs prévus.
function checkFields(value, allowed, message = 'Vérifie les informations du profil.', field) {
  if (!isRecord(value) || Object.keys(value).some(key => !allowed.includes(key)) ||
      Object.values(value).some(v => typeof v === 'string' && v.includes('\u0000'))) {
    throw new HttpError(400, message, field);
  }
}

function integer(value, min, max, message, field) {
  if (empty(value)) return null;
  if (!Number.isInteger(value) || value < min || value > max) throw new HttpError(400, message, field);
  return value;
}

// Les statistiques d'une saison, selon le sport et le poste. La page a la même liste (« metrics », js/mon-parcours.js).
function statKeys(sport, position) {
  switch (sport) {
    case 'football': return position === 'GB'
      ? ['matches', 'minutes', 'saves', 'goals_against']
      : ['matches', 'minutes', 'goals', 'assists'];
    case 'handball': return position === 'GB'
      ? ['matches', 'saves', 'shots_faced']
      : ['matches', 'goals', 'shots', 'assists'];
    case 'volley': return position === 'LI'
      ? ['matches', 'sets', 'receptions', 'digs']
      : ['matches', 'sets', 'aces', 'blocks'];
    case 'basket': return ['matches', 'points', 'rebounds', 'assists', 'steals'];
  }
}

function statistics(raw, keys) {
  if (empty(raw)) return {};
  const message = 'Vérifie les statistiques de cette saison.';
  if (!isRecord(raw)) throw new HttpError(400, message);
  const stats = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!keys.includes(key)) throw new HttpError(400, message);
    if (!empty(value)) stats[key] = integer(value, 0, 99999, message);
  }
  if (stats.goals > stats.shots || stats.saves > stats.shots_faced ||
      (stats.matches === 0 && Object.values(stats).some(value => value > 0))) {
    throw new HttpError(400, message);
  }
  return stats;
}

function seasons(input, divisions, keys) {
  if (empty(input)) return [];
  const message = 'Vérifie les saisons et les clubs de ton parcours.';
  if (!Array.isArray(input) || input.length > 15) throw new HttpError(400, message);
  return input.map((item, index) => {
    checkFields(item, ['year', 'club', 'division', 'stats']);
    const year = integer(item.year, 1900, lastYear(), message);
    if (year === null) throw new HttpError(400, message);
    return {
      sequence: index + 1,
      year,
      club: text(item, 'club', 'Nom du club', { max: 150 }),
      division: choice(item, 'division', 'Division', divisions, { optional: true }),
      stats: statistics(item.stats, keys),
    };
  });
}

function additionalPositions(body, primary, codes) {
  if (body.additional_positions === undefined) {
    const secondary = choice(body, 'secondary_position', 'Poste secondaire', codes, { optional: true });
    if (primary === secondary) {
      throw new HttpError(400, 'Choisis un poste secondaire différent du poste principal.', 'secondary_position');
    }
    return secondary ? [secondary] : [];
  }
  const list = body.additional_positions;
  if (!Array.isArray(list) || list.some(code => !codes.includes(code)) ||
      new Set([primary, ...list]).size !== list.length + 1) {
    throw new HttpError(400, 'Choisis uniquement des postes de ce sport, sans doublon.', 'additional_positions');
  }
  return list;
}

// Une liste absente doit laisser les réponses d'un ancien formulaire intactes.
// Une liste vide est une demande explicite d'effacement.
function selectedCodes(body, field, allowed, message) {
  const list = body[field];
  if (list === undefined) return null;
  if (!Array.isArray(list) || list.some(code => !allowed.includes(code)) || new Set(list).size !== list.length) {
    throw new HttpError(400, message, field);
  }
  return list;
}

function honours(input) {
  if (input === undefined) return null;
  const message = 'Vérifie les informations de ton palmarès.';
  if (!Array.isArray(input)) throw new HttpError(400, message, 'honours');
  return input.map((item, index) => {
    checkFields(item, ['title', 'year', 'club'], message, 'honours');
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title || title.length > 120) {
      throw new HttpError(400, 'Indique un titre de 1 à 120 caractères.', 'honours');
    }
    const year = item.year ?? null;
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > lastYear())) {
      throw new HttpError(400, 'Vérifie l’année de cette distinction.', 'honours');
    }
    const club = item.club ?? '';
    if (typeof club !== 'string' || club.trim().length > 150) {
      throw new HttpError(400, 'Indique un nom de club de 150 caractères maximum.', 'honours');
    }
    return { sequence: index + 1, title, year, club: club.trim() || null };
  });
}

function player(body, sport, divisions, positions) {
  checkFields(body, ['first_name', 'last_name', 'city', 'adult', 'sport_code', 'position_code',
    'additional_positions', 'secondary_position', 'foot', 'hand', 'height_cm', 'bio', 'division',
    'availability', 'radius_km', 'seasons', 'available_days', 'motivations', 'honours']);
  if (body.adult !== true) {
    throw new HttpError(400, 'MercaSport est réservé aux joueurs de 18 ans ou plus pour le moment : coche la case pour le confirmer.', 'adult');
  }
  const codes = Object.keys(positions);
  const primary = choice(body, 'position_code', 'Poste', codes);
  const additional = additionalPositions(body, primary, codes);
  if (!empty(body.bio) && typeof body.bio !== 'string') throw new HttpError(400, 'Vérifie les informations du profil.', 'bio');
  return {
    firstName: text(body, 'first_name', 'Prénom', { max: 100 }),
    lastName: text(body, 'last_name', 'Nom', { max: 100 }),
    city: text(body, 'city', 'Ville', { max: 100 }),
    sport, primary, primaryCode: positions[primary],
    additionalCodes: additional.map(code => positions[code]),
    legacyPositions: body.additional_positions === undefined,
    foot: choice(body, 'foot', 'Pied fort', sport === 'football' ? FEET : [], { optional: true }),
    hand: choice(body, 'hand', 'Main dominante', sport === 'football' ? [] : hands, { optional: true }),
    height: integer(body.height_cm, 100, 250, 'Indique une taille entre 100 et 250 cm.', 'height_cm'),
    bio: text(body, 'bio', 'Présentation', { max: 1000, optional: true }),
    division: choice(body, 'division', 'Division', divisions, { optional: true }),
    availability: choice(body, 'availability', 'Disponibilité', ['now', 'next_season', 'discuss']),
    availableDays: selectedCodes(body, 'available_days', days, 'Vérifie tes jours de disponibilité et retire les doublons.'),
    motivations: selectedCodes(body, 'motivations', motivations, 'Vérifie tes motivations et retire les doublons.'),
    honours: honours(body.honours),
    radius: integer(body.radius_km, 0, 1000, 'Indique une distance entre 0 et 1 000 km.', 'radius_km'),
    seasons: seasons(body.seasons, divisions, statKeys(sport, primary)),
  };
}

function club(body, sport, divisions) {
  checkFields(body, ['name', 'city', 'contact_name', 'contact_role', 'website', 'sport_code',
    'team_name', 'division', 'credential_kind', 'credential_number']);
  const number = text(body, 'credential_number', 'Numéro du justificatif', { max: 150 });
  if (!/^[a-zA-Z0-9]{1,80}$/.test(number.replace(/[ -]/g, ''))) {
    throw new HttpError(400, 'Vérifie le numéro du justificatif.', 'credential_number');
  }
  return {
    name: text(body, 'name', 'Nom du club', { max: 150 }),
    city: text(body, 'city', 'Ville', { max: 100 }),
    contact: text(body, 'contact_name', 'Ton nom', { max: 150 }),
    role: text(body, 'contact_role', 'Ton rôle dans le club', { max: 100 }),
    website: website(body),
    sport, federation: federations[sport], number,
    team: text(body, 'team_name', 'Nom de l’équipe', { max: 150 }),
    division: choice(body, 'division', 'Division', divisions),
    kind: choice(body, 'credential_kind', 'Type de justificatif', ['AFFILIATION', 'PERSONAL_LICENSE']),
  };
}

function sportCode(body) {
  return choice(body, 'sport_code', 'Sport', Object.keys(federations));
}

module.exports = { player, club, sportCode };
