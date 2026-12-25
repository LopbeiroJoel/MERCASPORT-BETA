// Le profil d'un joueur, avec un CV par sport, et l'inscription d'un club : lire et enregistrer dans la base.
// Les règles des champs sont dans onboarding-validation.js, les adresses de l'API dans routes/onboarding.js.
const { HttpError } = require('./validate');
const { one, all } = require('./queries');
const validate = require('./onboarding-validation');

const alreadyRegistered = () => new HttpError(409, 'Ton club est déjà inscrit. Modifie sa fiche dans ton profil.');

// ----- Lire -----

// L'identité appartient à la personne. Le poste, le texte et les saisons
// appartiennent uniquement à la fiche du sport demandé.
async function playerCV(db, userId, sportCode) {
  const cv = await one(db, `
    SELECT p.first_name, p.last_name, p.city, cv.adult, cv.sport_code, cv.position_code,
           cv.secondary_position, cv.additional_positions, cv.foot, cv.hand, cv.height_cm, cv.bio, cv.division,
           cv.availability, cv.radius_km, cv.seasons, cv.available_days, cv.motivations, cv.honours
    FROM public.players p
    JOIN public.sports_cv cv ON cv.account_id = p.user_id
    WHERE p.user_id = $1 AND cv.sport_code = COALESCE($2::text, p.sport_code)
  `, [userId, sportCode ?? null]);
  return cv ?? null;
}

async function readProfile(db, user, sport) {
  if (user.role === 'club') {
    // Jamais de numéro de justificatif dans le profil ou la réponse d'inscription.
    const club = await one(db, `
      SELECT c.name, c.city, c.contact_name, c.contact_role, c.website,
             lower(t.sport_code) AS sport_code, t.name AS team_name, t.division
      FROM public.clubs c
      LEFT JOIN mercasport_v2.teams t ON t.club_id = c.id
      WHERE c.user_id = $1 ORDER BY t.id LIMIT 1
    `, [user.id]);
    return { role: user.role, profile: club ?? null, sports: [] };
  }
  const profile = await playerCV(db, user.id, sport);
  const sports = await all(db, `
    SELECT catalog_sport FROM mercasport_v2.player_profiles
    WHERE account_id = $1 ORDER BY catalog_sport
  `, [user.id]);
  return { role: user.role, profile, sports: sports.map(row => row.catalog_sport) };
}

// ----- Enregistrer un joueur -----
// Les postes, le palmarès et les saisons sont des listes : on efface l'ancienne, puis on écrit la nouvelle.

async function savePositions(db, userId, sport, player) {
  const previous = await all(db, `
    DELETE FROM mercasport_v2.player_additional_positions
    WHERE account_id = $1 AND sport_code = $2 RETURNING sequence, position_code
  `, [userId, sport]);
  const codes = [...player.additionalCodes];
  if (player.legacyPositions) {
    // L'ancien formulaire ne connaît que le premier choix supplémentaire.
    // Ne pas effacer les suivants lorsqu'il envoie une modification.
    for (const { sequence, position_code: code } of previous.sort((a, b) => a.sequence - b.sequence)) {
      if (sequence > 1 && code !== player.primaryCode && !codes.includes(code)) codes.push(code);
    }
  }
  if (codes.length) {
    await db.query(`
      INSERT INTO mercasport_v2.player_additional_positions (account_id, sport_code, sequence, position_code)
      SELECT $1, $2, item.sequence, item.code
      FROM unnest($3::text[]) WITH ORDINALITY AS item(code, sequence)
    `, [userId, sport, codes]);
  }
}

// null : un ancien formulaire, qui ne connaît pas le palmarès. On n'y touche pas.
async function saveHonours(db, userId, sport, honours) {
  if (honours === null) return;
  await db.query('DELETE FROM mercasport_v2.player_honours WHERE account_id = $1 AND sport_code = $2', [userId, sport]);
  if (honours.length) {
    await db.query(`
      INSERT INTO mercasport_v2.player_honours (account_id, sport_code, sequence, title, year, club)
      SELECT $1, $2, h.sequence, h.title, h.year, h.club
      FROM jsonb_to_recordset($3::jsonb) AS h(sequence integer, title text, year smallint, club text)
    `, [userId, sport, JSON.stringify(honours)]);
  }
}

async function saveSeasons(db, userId, sport, seasons) {
  await db.query('DELETE FROM mercasport_v2.player_seasons WHERE account_id = $1 AND sport_code = $2', [userId, sport]);
  if (seasons.length) {
    await db.query(`
      INSERT INTO mercasport_v2.player_seasons (account_id, sport_code, sequence, year, club, division, stats)
      SELECT $1, $2, s.sequence, s.year, s.club, s.division, s.stats
      FROM jsonb_to_recordset($3::jsonb) AS s(sequence smallint, year smallint, club text, division text, stats jsonb)
    `, [userId, sport, JSON.stringify(seasons)]);
  }
}

async function savePlayer(db, userId, player) {
  // La fiche utilisée par le site correspond au dernier sport modifié.
  // L'upsert sérialise aussi deux sauvegardes concurrentes du même joueur.
  await db.query(`
    INSERT INTO public.players (user_id, first_name, last_name, city, sport_code, position_code, foot, bio)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (user_id) DO UPDATE SET
      first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, city = EXCLUDED.city,
      sport_code = EXCLUDED.sport_code, position_code = EXCLUDED.position_code,
      foot = EXCLUDED.foot, bio = EXCLUDED.bio
  `, [userId, player.firstName, player.lastName, player.city, player.sport, player.primary, player.foot, player.bio]);
  const sport = player.sport.toUpperCase();
  await db.query(`
    INSERT INTO mercasport_v2.player_profiles AS cv
      (account_id, sport_code, preferred_position_code, foot, hand,
       height_cm, bio, target_division, availability, radius_km, adult_confirmed_at,
       available_days, motivations)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),
            COALESCE($11::text[], '{}'), COALESCE($12::text[], '{}'))
    ON CONFLICT (account_id, sport_code) DO UPDATE SET
      adult_confirmed_at = COALESCE(cv.adult_confirmed_at, EXCLUDED.adult_confirmed_at),
      preferred_position_code = EXCLUDED.preferred_position_code,
      foot = EXCLUDED.foot, hand = EXCLUDED.hand, height_cm = EXCLUDED.height_cm, bio = EXCLUDED.bio,
      target_division = EXCLUDED.target_division, availability = EXCLUDED.availability,
      radius_km = EXCLUDED.radius_km,
      available_days = COALESCE($11::text[], cv.available_days),
      motivations = COALESCE($12::text[], cv.motivations)
  `, [userId, sport, player.primaryCode, player.foot, player.hand,
    player.height, player.bio, player.division, player.availability, player.radius,
    player.availableDays, player.motivations]);
  await savePositions(db, userId, sport, player);
  await saveHonours(db, userId, sport, player.honours);
  await saveSeasons(db, userId, sport, player.seasons);
}

// ----- Inscrire un club -----

async function createClub(db, userId, club) {
  const { id: clubId } = await one(db, `
    INSERT INTO public.clubs (user_id, name, city, contact_name, contact_role, website)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING id
  `, [userId, club.name, club.city, club.contact, club.role, club.website]);
  const sport = club.sport.toUpperCase();
  // Déclarer une fonction dans un club ne confère pas les droits de publication.
  await db.query(`
    INSERT INTO mercasport_v2.club_memberships (club_id, account_id, role) VALUES ($1,$2,'MANAGER')
  `, [clubId, userId]);
  await db.query(`
    INSERT INTO mercasport_v2.teams (club_id, sport_code, name, division) VALUES ($1,$2,$3,$4)
  `, [clubId, sport, club.team, club.division]);
  await db.query(`
    SELECT mercasport_v2.submit_club_verification($1,$2,$3,$4,$5,$6)
  `, [clubId, sport, userId, club.kind, club.federation, club.number]);
}

// À lancer dans une transaction : tout est enregistré, ou rien.
async function saveProfile(db, user, body) {
  const sport = validate.sportCode(body);
  const catalog = await all(db, 'SELECT code FROM public.divisions WHERE sport_code = $1', [sport]);
  const divisions = catalog.map(row => row.code);
  if (user.role === 'club') {
    if (user.club_id) throw alreadyRegistered();
    await createClub(db, user.id, validate.club(body, sport, divisions));
  } else {
    const aliases = await all(db, `
      SELECT code, v2_code FROM mercasport_v2.position_aliases WHERE sport_code = $1
    `, [sport]);
    const positions = Object.fromEntries(aliases.map(row => [row.code, row.v2_code]));
    await savePlayer(db, user.id, validate.player(body, sport, divisions, positions));
  }
  return readProfile(db, user, sport);
}

module.exports = { playerCV, readProfile, saveProfile, alreadyRegistered };
