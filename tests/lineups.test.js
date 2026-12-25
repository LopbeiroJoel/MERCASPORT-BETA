const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setupTeam } = require('./teams-helper');
const { formations, validateLineup } = require('../backend/lineups');

test('les postes et les effectifs dépendent du sport de l’équipe', () => {
  for (const [sport, size] of Object.entries({ FOOTBALL: 11, BASKET: 5, VOLLEY: 6, HANDBALL: 7 })) {
    const options = formations(sport);
    assert.ok(options.length);
    for (const option of options) {
      assert.equal(option.slots.length, size);
      const starters = Array.from({ length: size }, (_, i) => String(i + 1));
      const sheet = { formation: option.code, revision: 0, publish: true, starters, bench: ['70'] };
      // Au football, les remplaçants viennent de la convocation : ceux de la demande ne sont pas lus.
      const football = sport === 'FOOTBALL';
      assert.equal(validateLineup(sport, sheet).entries.length, football ? size : size + 1);
      for (const invalid of [{ starters: starters.slice(1) }, { formation: 'toString' },
        { starters: [null, ...starters.slice(1)] }, { starters: [starters[1], ...starters.slice(1)] },
        { publish: 'false' }, { revision: -1 }, ...(football ? [] : [{ bench: [starters[0]] }, { bench: undefined }])]) {
        assert.throws(() => validateLineup(sport, { ...sheet, ...invalid }), { status: 400 });
      }
    }
  }
});

// Une équipe de football de 12 joueurs avec un match demain. callUp enregistre ou envoie sa convocation.
async function setupMatch(t) {
  const team = await setupTeam(t);
  const { db, request, teamId, coach, player, teammate } = team;
  const createEvent = async kind => (await db.query(`
    INSERT INTO mercasport_v2.team_events (team_id, kind, title, starts_at, ends_at)
    VALUES ($1, $2, 'Coupe', now() + interval '1 day', now() + interval '26 hours') RETURNING id::text`,
  [teamId, kind])).rows[0].id;
  const match = await createEvent('MATCH');
  const roster = [player.membership_id];
  for (let i = 1; i < 12; i++) roster.push((await teammate('Reserve' + i)).membership_id);
  const base = `/teams/${teamId}/events/`;
  const call = async (user, body, status = 200, event = match) => {
    const response = await request(user, body ? 'PUT' : 'GET', base + event + '/lineup', body ?? undefined);
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  let revision = 0;
  const callUp = async (players, send = true) => {
    const meets_at = new Date(Date.now() + 23 * 60 * 60 * 1000).toISOString();
    const response = await request(coach, 'PUT', base + match + '/convocation',
      { revision: revision++, meets_at, place: 'Stade', message: '', players, send });
    assert.equal(response.status, 200, await response.text());
  };
  return { ...team, createEvent, match, roster, call, callUp };
}

test('une nouvelle composition reste privée jusqu’au partage et protège les modifications concurrentes', async t => {
  const { db, request, teamId, player, manager, coach, outsider, clubId, admin, createEvent, match, roster, call, callUp } = await setupMatch(t);
  const messages = async () => (await db.query(`
    SELECT body FROM mercasport_v2.messages WHERE kind='LINEUP' AND event_id=$1`, [match])).rows;
  const starters = [player.membership_id, ...Array(10).fill(null)];
  const draft = { revision: 0, formation: '4-3-3', starters, publish: false };
  await call(null, null, 401);
  await call(outsider, null, 404);
  await call(player, draft, 403);
  await call(coach, draft, 404, await createEvent('TRAINING'));
  await callUp(roster);
  await call(coach, { ...draft, publish: true }, 400);
  const empty = await call(player);
  const { lineup } = await call(coach, draft);
  assert.equal(lineup.revision, 1);
  assert.deepEqual((await call(manager)).lineup.starters, starters);
  assert.deepEqual(await call(player), empty);
  assert.deepEqual(await messages(), []);
  await call(manager, draft, 409);

  const first = { ...draft, revision: 1, starters: roster.slice(0, 11), publish: true };
  await call(manager, first);
  await call(coach, first, 409);
  const visible = await call(player);
  assert.deepEqual(visible.lineup.starters, first.starters);
  assert.deepEqual(visible.lineup.bench, [roster[11]]);
  assert.equal(visible.lineup.formation, '4-3-3');
  assert.equal((await messages()).length, 1);
  assert.doesNotMatch(JSON.stringify(await messages()), /Reserve|Max|4-3-3|@/);
  const next = { ...first, revision: 2, formation: '4-4-2', starters: roster.slice(1), publish: false };
  await call(coach, next);
  assert.deepEqual(await call(player), visible);
  assert.equal((await call(manager)).lineup.formation, '4-4-2');
  assert.equal((await messages()).length, 1);
  await call(coach, { ...next, revision: 3, publish: true });
  assert.deepEqual((await call(player)).lineup.starters, next.starters);
  assert.equal((await messages()).length, 2);

  await db.query('UPDATE mercasport_v2.team_memberships SET ended_at=now() WHERE id=$1', [roster[1]]);
  await call(manager, { ...first, revision: 4 }, 409);
  assert.equal((await call(player)).lineup.starters[0], null);
  assert.equal((await call(coach)).lineup.revision, 4);
  assert.equal((await messages()).length, 2);
  await db.query('UPDATE mercasport_v2.team_events SET cancelled_at=now() WHERE id=$1', [match]);
  await call(player, null, 404);
  await call(manager, { ...first, revision: 4 }, 404);

  await t.test('les autres sports utilisent leur catalogue et les inscriptions de leur équipe', async () => {
    for (const [sport, size] of Object.entries({ BASKET: 5, VOLLEY: 6, HANDBALL: 7 })) {
      const { rows: [team] } = await db.query(`
        INSERT INTO mercasport_v2.teams (club_id,sport_code,name)
        VALUES ($1,$2,'A') RETURNING id::text`, [clubId, sport]);
      await db.query("SELECT mercasport_v2.submit_club_verification($1,$2,$3,'AFFILIATION',$2,'123')",
        [clubId, sport, manager.id]);
      await db.query(`SELECT mercasport_v2.review_club_verification(id,$1,'APPROVED','Test',NULL,'VALID')
        FROM mercasport_v2.club_verifications WHERE sport_code=$2`, [admin.id, sport]);
      const { rows: [event] } = await db.query(`
        INSERT INTO mercasport_v2.team_events (team_id, kind, title, starts_at, ends_at)
        VALUES ($1,'MATCH','Finale',now()+interval '1 day',now()+interval '26 hours') RETURNING id::text`, [team.id]);
      const path = `/teams/${team.id}/events/${event.id}/lineup`;
      const { rows } = await db.query(`
        WITH profiles AS (
          INSERT INTO mercasport_v2.player_profiles (account_id,sport_code)
          SELECT account_id, $1 FROM mercasport_v2.team_memberships WHERE team_id=$2 AND role='PLAYER'
          ORDER BY id LIMIT $3 RETURNING account_id
        )
        INSERT INTO mercasport_v2.team_memberships (team_id,sport_code,account_id,role)
        SELECT $4,$1,account_id,'PLAYER' FROM profiles RETURNING id::text`, [sport, teamId, size, team.id]);
      const sheet = { ...draft, starters: rows.map(row => row.id), bench: [], publish: true };
      assert.equal((await request(manager, 'PUT', path, sheet)).status, 400);
      sheet.formation = formations(sport)[0].code;
      assert.equal((await request(manager, 'PUT', path, { ...sheet, bench: [player.membership_id] })).status, 400);
      const response = await request(manager, 'PUT', path, sheet);
      assert.equal(response.status, 200);
      assert.deepEqual((await (await request(player, 'GET', path)).json()).lineup.starters, sheet.starters);
    }
  });
});

test('au football, les titulaires sont choisis parmi les convoqués, et les autres convoqués sont remplaçants', async t => {
  const { player, manager, coach, roster, call, callUp } = await setupMatch(t);
  const [first, second, ...others] = roster;
  const sheet = { revision: 0, formation: '4-3-3', starters: roster.slice(0, 11), publish: true };
  await call(coach, { ...sheet, publish: false }, 400);                  // pas encore de convocation

  await callUp(roster.slice(1), false);
  await call(coach, { ...sheet, publish: false }, 409);                  // le premier n'est pas convoqué
  await call(coach, { ...sheet, starters: [coach.membership_id, ...roster.slice(1, 11)], publish: false }, 409);
  await callUp(roster, false);
  const draft = (await call(coach, { ...sheet, publish: false })).lineup;
  assert.deepEqual(draft.bench, [roster[11]]);
  await call(coach, { ...sheet, revision: 1 }, 400);                     // l'équipe n'a pas encore la convocation
  assert.equal((await call(player)).lineup, null);

  await callUp(roster);
  const shared = (await call(coach, { ...sheet, revision: 1, bench: [first] })).lineup;
  assert.equal(shared.published, true);
  assert.deepEqual(shared.bench, [roster[11]]);
  assert.deepEqual((await call(player)).lineup, shared);

  // La liste change, mais n'est pas envoyée : l'équipe garde l'ancienne, le staff voit la nouvelle.
  await callUp([second, ...others], false);
  assert.deepEqual((await call(player)).lineup, shared);
  assert.deepEqual((await call(manager)).lineup.starters, [null, ...roster.slice(1, 11)]);

  // Une fois envoyée : le poste du joueur retiré se libère, et un convoqué de plus devient remplaçant.
  await callUp([second, ...others]);
  assert.deepEqual((await call(player)).lineup.starters, [null, ...roster.slice(1, 11)]);
  await callUp(roster);
  assert.deepEqual((await call(player)).lineup.starters, roster.slice(0, 11));
  await call(coach, { ...sheet, revision: 2, starters: [null, ...roster.slice(1, 11)], publish: false });
  assert.deepEqual((await call(manager)).lineup.bench.sort(), [first, roster[11]].sort());
});

test('une composition de football partagée avant les convocations reste lisible', async t => {
  const { db, teamId, player, coach, match, roster, call, callUp } = await setupMatch(t);
  await db.query(`INSERT INTO mercasport_v2.lineups
    (event_id,team_id,sport_code,revision,formation,published_revision,published_formation)
    VALUES ($1,$2,'FOOTBALL',1,'4-3-3',1,'4-3-3')`, [match, teamId]);
  await db.query(`INSERT INTO mercasport_v2.lineup_entries
    (event_id,team_id,sport_code,team_membership_id,account_id,slot,starter,position_code,published)
    SELECT $1, team_id, sport_code, id, account_id, n, n<=11, CASE WHEN n<=11 THEN 'STRIKER' END, true
    FROM mercasport_v2.team_memberships JOIN unnest($2::bigint[]) WITH ORDINALITY AS list(member,n) ON member=id`, [match, roster]);
  const { lineup } = await call(player);
  assert.deepEqual(lineup.starters, roster.slice(0, 11));
  assert.deepEqual(lineup.bench, [roster[11]]);
  assert.deepEqual((await call(coach)).lineup, lineup);

  await callUp(roster.slice(0, 11), false);                              // un brouillon de convocation ne change rien pour l'équipe
  assert.deepEqual((await call(player)).lineup, lineup);
});

test('choisir un joueur échange sa place avec celui qu’il remplace', async () => {
  // Un module du navigateur, lu comme dans search.test.js.
  const file = path.join(__dirname, '../frontend/js/placement.js');
  const { place } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(file, 'utf8')));
  const [KEEPER, STRIKER, WINGER] = [0, 2, 3];
  const sheet = { starters: ['noe', 'thomas', 'joel', null], bench: ['ruben', 'max'] };
  const line = (...starters) => ({ starters, bench: ['ruben', 'max'] });

  // Deux titulaires : Joel prend la place de Thomas.
  assert.deepEqual(place(sheet, STRIKER, 'thomas'), line('noe', 'joel', 'thomas', null));
  assert.deepEqual(place(sheet, KEEPER, 'joel'), line('joel', 'thomas', 'noe', null));
  // Un remplaçant entre : Joel prend sa place sur le banc.
  assert.deepEqual(place(sheet, STRIKER, 'ruben'), { starters: ['noe', 'thomas', 'ruben', null], bench: ['joel', 'max'] });
  // Un joueur qui n'est pas sur la feuille entre : Joel en sort.
  assert.deepEqual(place(sheet, STRIKER, 'luis'), line('noe', 'thomas', 'luis', null));
  // Vers un poste libre : l'ancienne place se libère.
  assert.deepEqual(place(sheet, WINGER, 'thomas'), line('noe', null, 'joel', 'thomas'));
  assert.deepEqual(place(sheet, WINGER, 'ruben'), { starters: ['noe', 'thomas', 'joel', 'ruben'], bench: ['max'] });
  // « Poste libre » : Joel sort, personne ne bouge.
  assert.deepEqual(place(sheet, STRIKER, ''), line('noe', 'thomas', null, null));
  // La feuille d'avant ne change pas.
  assert.deepEqual(sheet, line('noe', 'thomas', 'joel', null));
});
