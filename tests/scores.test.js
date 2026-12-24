const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupTeam } = require('./teams-helper');

test('score facultatif et attributions privées de l’équipe', async t => {
  const { db, request, teamId, player, manager, coach, outsider, account, clubId, admin } = await setupTeam(t);
  const event = async (team, kind = 'MATCH', future = false) => (await db.query(`
    INSERT INTO mercasport_v2.team_events (team_id,kind,title,starts_at,ends_at)
    VALUES ($1,$2,'Coupe',now()+$3::interval,now()+interval '2 hours') RETURNING id::text`,
  [team, kind, future ? '1 hour' : '-1 hour'])).rows[0].id;
  const match = await event(teamId);
  const path = `/teams/${teamId}/events/${match}`;
  const call = async (actor, body, status = 200, id = match, team = teamId) => {
    const response = await request(actor, body ? 'PUT' : 'GET', `/teams/${team}/events/${id}/score`, body);
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  const blank = { revision: 0, score: null };
  const result = { revision: 0, score: { team: 2, opponent: 1, goals: [] } };
  const mate = await account('Bob');
  const { rows: [second] } = await db.query(`INSERT INTO mercasport_v2.team_memberships
    (team_id,sport_code,account_id,role) VALUES ($1,'FOOTBALL',$2,'PLAYER') RETURNING id::text`, [teamId, mate.id]);
  const goal = { scorer: player.membership_id, assist: second.id };

  await t.test('équipe, rôle, type et début de la rencontre', async () => {
    await call(null, undefined, 401);
    await call(outsider, undefined, 404);
    await call(player, result, 403);
    await call(coach, result, 404, await event(teamId, 'TRAINING'));
    await call(coach, result, 404, await event(teamId, 'MATCH', true));
    assert.deepEqual(await call(player), blank);
  });

  await t.test('valeurs numériques, nombre de buts et joueurs actifs', async () => {
    const otherTeam = (await db.query(`INSERT INTO mercasport_v2.teams
      (club_id,sport_code,name) VALUES ($1,'FOOTBALL','B') RETURNING id::text`, [clubId])).rows[0];
    const other = (await db.query(`INSERT INTO mercasport_v2.team_memberships
      (team_id,sport_code,account_id,role) VALUES ($1,'FOOTBALL',$2,'PLAYER') RETURNING id::text`,
    [otherTeam.id, outsider.id])).rows[0];
    for (const invalid of [
      { team: -1 }, { team: 2.5 }, { opponent: '1' }, { opponent: null }, { goals: null },
      { goals: [goal, goal, goal] }, { goals: [{ scorer: other.id }] }, { goals: [{}] },
      { goals: [{ ...goal, scorer: goal.assist }] }, { goals: [{ assist: coach.membership_id }] },
    ]) await call(coach, { revision: 0, score: { ...result.score, ...invalid } }, 400);
    await call(coach, { score: result.score }, 400);
    await call(manager, result, 404, match, otherTeam.id);
    assert.deepEqual(await call(manager), blank);
  });

  await t.test('mise à jour atomique sans message ni publication, correction et retrait', async () => {
    const score = { ...result.score, goals: [goal] };
    const responses = await Promise.all([manager, coach].map(who => request(who, 'PUT', path + '/score', { revision: 0, score })));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    assert.deepEqual(await call(player), { revision: 1, score });
    await call(coach, result, 409);
    const future = { starts_at: '2090-10-10T18:00Z', ends_at: '2090-10-10T20:00Z' };
    assert.equal((await request(coach, 'PATCH', path, future)).status, 409);
    await db.query('UPDATE mercasport_v2.team_memberships SET ended_at=clock_timestamp() WHERE id=$1', [second.id]);
    assert.deepEqual((await call(player)).score.goals, [{ scorer: player.membership_id, assist: null }]);
    await call(coach, { revision: 1, score }, 400);
    const draw = { team: 0, opponent: 0, goals: [] };
    assert.deepEqual(await call(manager, { revision: 1, score: draw }), { revision: 2, score: draw });
    assert.deepEqual(await call(coach, { revision: 2, score: null }), { revision: 3, score: null });
    await call(coach, result, 409);
    assert.equal((await db.query("SELECT id FROM mercasport_v2.messages WHERE kind='SCORE'")).rows.length, 0);
    assert.equal((await request(coach, 'PATCH', path, future)).status, 200);
  });

  await t.test('points et sets sans buteurs, aucun accès après annulation', async () => {
    for (const [sport, home, away] of [['BASKET', 102, 91], ['VOLLEY', 3, 2], ['HANDBALL', 31, 28]]) {
      const { rows: [team] } = await db.query(`INSERT INTO mercasport_v2.teams
        (club_id,sport_code,name) VALUES ($1,$2,'A') RETURNING id::text`, [clubId, sport]);
      await db.query("SELECT mercasport_v2.submit_club_verification($1,$2,$3,'AFFILIATION',$2,'123')", [clubId, sport, manager.id]);
      await db.query(`SELECT mercasport_v2.review_club_verification(id,$1,'APPROVED','Test',NULL,'VALID')
        FROM mercasport_v2.club_verifications WHERE sport_code=$2`, [admin.id, sport]);
      const id = await event(team.id);
      const score = { team: home, opponent: away, goals: [] };
      await call(manager, { revision: 0, score: { ...score, goals: [goal] } }, 400, id, team.id);
      await call(manager, { revision: 0, score }, 200, id, team.id);
      assert.deepEqual(await call(manager, undefined, 200, id, team.id), { revision: 1, score });
      await db.query('UPDATE mercasport_v2.team_events SET cancelled_at=now() WHERE id=$1', [id]);
      await call(manager, undefined, 404, id, team.id);
      await call(manager, { revision: 1, score }, 404, id, team.id);
    }
  });
});
