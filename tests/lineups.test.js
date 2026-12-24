const { test } = require('node:test');
const assert = require('node:assert/strict');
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
      assert.equal(validateLineup(sport, sheet).entries.length, size + 1);
      for (const invalid of [{ starters: starters.slice(1) }, { formation: 'toString' },
        { starters: [null, ...starters.slice(1)] }, { bench: [starters[0]] }, { publish: 'false' }, { revision: -1 }]) {
        assert.throws(() => validateLineup(sport, { ...sheet, ...invalid }), { status: 400 });
      }
    }
  }
});

test('une nouvelle composition reste privée jusqu’au partage et protège les modifications concurrentes', async t => {
  const { db, request, teamId, player, manager, coach, outsider, account, clubId, admin } = await setupTeam(t);
  const createEvent = async kind => (await db.query(`
    INSERT INTO mercasport_v2.team_events (team_id, kind, title, starts_at, ends_at)
    VALUES ($1, $2, 'Coupe', now() + interval '1 day', now() + interval '26 hours') RETURNING id::text`,
  [teamId, kind])).rows[0].id;
  const match = await createEvent('MATCH');
  const url = id => `/teams/${teamId}/events/${id}/lineup`;
  const call = async (user, body, status = 200, event = match) => {
    const response = await request(user, body ? 'PUT' : 'GET', url(event), body ?? undefined);
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  const messages = async () => (await db.query(`
    SELECT body FROM mercasport_v2.messages WHERE kind='LINEUP' AND event_id=$1`, [match])).rows;
  const starters = [player.membership_id, ...Array(10).fill(null)];
  const draft = { revision: 0, formation: '4-3-3', starters, bench: [], publish: false };
  await call(null, null, 401);
  await call(outsider, null, 404);
  await call(player, draft, 403);
  await call(coach, draft, 404, await createEvent('TRAINING'));
  await call(coach, { ...draft, bench: [coach.membership_id] }, 400);
  await call(coach, { ...draft, publish: true }, 400);
  const empty = await call(player);
  const { lineup } = await call(coach, draft);
  assert.equal(lineup.revision, 1);
  assert.deepEqual((await call(manager)).lineup.starters, starters);
  assert.deepEqual(await call(player), empty);
  assert.deepEqual(await messages(), []);
  await call(manager, draft, 409);

  const roster = [player.membership_id];
  for (let i = 1; i < 12; i++) {
    const person = await account('Reserve' + i);
    const { rows } = await db.query(`
      INSERT INTO mercasport_v2.team_memberships (team_id, sport_code, account_id, role)
      VALUES ($1, 'FOOTBALL', $2, 'PLAYER') RETURNING id::text`, [teamId, person.id]);
    roster.push(rows[0].id);
  }
  const first = { ...draft, revision: 1, starters: roster.slice(0, 11), bench: roster.slice(11), publish: true };
  await call(manager, first);
  await call(coach, first, 409);
  const visible = await call(player);
  assert.deepEqual(visible.lineup.starters, first.starters);
  assert.deepEqual(visible.lineup.bench, first.bench);
  assert.equal(visible.lineup.formation, '4-3-3');
  assert.equal((await messages()).length, 1);
  assert.doesNotMatch(JSON.stringify(await messages()), /Reserve|Max|4-3-3|@/);
  const next = { ...first, revision: 2, formation: '4-4-2', starters: roster.slice(1), bench: [roster[0]], publish: false };
  await call(coach, next);
  assert.deepEqual(await call(player), visible);
  assert.equal((await call(manager)).lineup.formation, '4-4-2');
  assert.equal((await messages()).length, 1);
  await call(coach, { ...next, revision: 3, publish: true });
  assert.deepEqual((await call(player)).lineup.starters, next.starters);
  assert.equal((await messages()).length, 2);

  await db.query('UPDATE mercasport_v2.team_memberships SET ended_at=now() WHERE id=$1', [roster[1]]);
  await call(manager, { ...first, revision: 4 }, 400);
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
      const sheet = { ...draft, starters: rows.map(row => row.id), publish: true };
      assert.equal((await request(manager, 'PUT', path, sheet)).status, 400);
      sheet.formation = formations(sport)[0].code;
      assert.equal((await request(manager, 'PUT', path, { ...sheet, bench: [player.membership_id] })).status, 400);
      const response = await request(manager, 'PUT', path, sheet);
      assert.equal(response.status, 200);
      assert.deepEqual((await (await request(player, 'GET', path)).json()).lineup.starters, sheet.starters);
    }
  });
});
