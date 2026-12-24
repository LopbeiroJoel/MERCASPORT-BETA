const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupTeam } = require('./teams-helper');

const match = {
  kind: 'MATCH', title: 'Colmar – Mulhouse', location: 'Stade A',
  starts_at: '2090-05-02T18:00:00+02:00', ends_at: '2090-05-02T20:00:00+02:00',
};
const header = 'date;debut;fin;titre;lieu';
const fixture = '2090-05-02;18:00;20:00;Colmar – Mulhouse;Stade A';
const second = '2090-01-03;19:00;21:00;Équipe B;"Stade B; terrain 2"';

test('calendrier privé de l’équipe', async t => {
  const { db, request, teamId, clubId, coach, player, manager, outsider } = await setupTeam(t);
  const base = '/teams/' + teamId + '/events';
  const send = async (user, method, path, body, status = 200) => {
    const response = await request(user, method, path, body);
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  const get = () => send(player, 'GET', base);
  const create = (body, status = 201) => send(coach, 'POST', base, body, status);

  await t.test('accès, dates strictes, types et confidentialité', async () => {
    assert.equal((await request(null, 'GET', base)).status, 401);
    for (const suffix of ['', '.ics']) {
      assert.ok([403, 404].includes((await request(outsider, 'GET', base + suffix)).status));
    }
    assert.ok([403, 404].includes((await request(player, 'POST', base, match)).status));
    for (const data of [
      { kind: 'TEST' }, { title: ' ' }, { title: 'a\0b' }, { ends_at: match.starts_at },
      { starts_at: '2090-02-31T12:00Z' }, { starts_at: '2090-04-04T11:00' },
      { starts_at: '2090-05-02T18:00+16:00' }, { location: 42 },
    ]) await create({ ...match, ...data }, 400);
    assert.deepEqual((await get()).events, []);
  });

  const { event } = await create(match);
  const path = base + '/' + event.id;
  await t.test('identifiant, sport et équipe contrôlés côté serveur', async () => {
    assert.equal(event.starts_at, '2090-05-02T16:00:00.000Z');
    assert.equal((await send(player, 'GET', path)).event.title, match.title);
    const { rows } = await db.query("INSERT INTO mercasport_v2.teams (club_id,sport_code,name) VALUES ($1,'FOOTBALL','B') RETURNING id::text", [clubId]);
    const other = '/teams/' + rows[0].id + '/events/' + event.id;
    await send(manager, 'GET', other, undefined, 404);
    await send(manager, 'POST', other + '/cancel', {}, 404);
    await send(manager, 'PATCH', path, { kind: 'OTHER' }, 400);
    await send(manager, 'PATCH', path, { location: 'Stade C' });
    assert.equal((await get()).events[0].location, 'Stade C');
    assert.equal((await send(player, 'GET', base + '?kind=MATCH&active=1')).events.length, 1);
    assert.equal((await send(player, 'GET', base + '?kind=OTHER')).events.length, 0);
  });

  await t.test('réponse personnelle modifiable et partage dans le groupe', async () => {
    const respond = status => send(player, 'PUT', path + '/attendance', { status, account_id: coach.id });
    await respond('MAYBE');
    await respond('COMING');
    await send(player, 'PUT', path + '/attendance', { status: 'YES' }, 400);
    const read = (await send(coach, 'GET', path)).event;
    assert.deepEqual(read.attendance, [{ account_id: player.id, status: 'COMING' }]);
    assert.ok([403, 404].includes((await request(player, 'POST', path + '/share', {})).status));
    await send(coach, 'POST', path + '/share', {}, 201);
    const messages = await db.query('SELECT body FROM mercasport_v2.messages m JOIN mercasport_v2.conversations c ON c.id=m.conversation_id WHERE c.team_id=$1', [teamId]);
    assert.ok(messages.rows[0].body.includes(match.title));
  });

  await t.test('lien FFF en HTTPS limité aux domaines fédéraux', async () => {
    const url = '/teams/' + teamId + '/calendar/fff';
    await send(player, 'PUT', url, { url: '' }, 403);
    for (const href of ['http://fff.fr', 'https://fff.fr.example.org/', 'https://notfff.fr', 'https://foo@fff.fr/', 'https://fff.fr:123/', 'javascript:alert(1)']) {
      await send(coach, 'PUT', url, { url: href }, 400);
    }
    const href = 'https://alsace.fff.fr/competitions/';
    await send(manager, 'PUT', url, { url: href });
    assert.equal((await get()).fff_url, href);
    await send(coach, 'PUT', url, { url: '' });
    assert.equal((await get()).fff_url, null);
  });

  await t.test('import transactionnel, aperçu, doublons et heure de Paris', async () => {
    const apply = (csv, confirm, status) => send(coach, 'POST', base + '/import', { csv, confirm }, status);
    await apply([header, fixture].join('\n'), 'false', 400);
    await apply([header, ...Array(101).fill(fixture)].join('\n'), true, 400);
    await apply([header, '2090-04-02;14:00;16:00;A;"incomplet'].join('\n'), true, 400);
    await apply([header, second, '2090-02-31;15:00;16:00;Test;'].join('\n'), true, 400);
    await apply([header, '2026-03-29;02:10;04:00;Test;'].join('\n'), true, 400);
    await apply([header, '2026-10-25;02:10;04:00;Test;'].join('\n'), true, 400);
    const csv = '\uFEFF' + [header, fixture, second, second].join('\r\n');
    const preview = await apply(csv, false);
    assert.deepEqual(preview.events.map(e => e.duplicate), [true, false, true]);
    assert.equal(preview.events[1].starts_at, '2090-01-03T18:00:00.000Z');
    assert.equal(preview.events[1].location, 'Stade B; terrain 2');
    assert.equal((await get()).events.length, 1);
    const imports = await Promise.all([apply(csv, true), apply(csv, true)]);
    assert.equal(imports[0].created + imports[1].created, 1);
    assert.equal((await get()).events.length, 2);
  });

  await t.test('report, édition concurrente et nouvelles confirmations de présence', async () => {
    const read = async () => (await send(player, 'GET', path)).event;
    const { revision } = await read();
    const attempts = await Promise.all([coach, manager].map(actor =>
      request(actor, 'PATCH', path, { revision, location: actor.name })));
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
    assert.equal((await read()).attendance.length, 1);
    await send(coach, 'POST', path + '/cancel', { revision }, 409);
    await send(coach, 'PATCH', path, { starts_at: '2090-05-02T16:30:00Z' });
    assert.deepEqual((await read()).attendance, []);
    await send(player, 'PUT', path + '/attendance', { status: 'COMING', revision }, 409);
    await send(player, 'PUT', path + '/attendance', { status: 'NOT_COMING', revision: (await read()).revision });
    assert.deepEqual((await read()).attendance, [{ account_id: player.id, status: 'NOT_COMING' }]);
  });

  await t.test('export privé RFC 5545, annulation et refus des réponses tardives', async () => {
    const title = 'Été, à Colmar; ' + 'é'.repeat(65);
    const { event: extra } = await create({ ...match, kind: 'OTHER', title, notes: 'Ligne 1\nEND:VEVENT' });
    const download = async () => {
      const file = await request(player, 'GET', base + '.ics');
      assert.match(file.headers.get('content-type'), /text\/calendar/);
      assert.match(file.headers.get('content-disposition'), /attachment/);
      const data = await file.text();
      assert.ok(data.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
      assert.ok(!data.includes('\uFFFD'));
      assert.ok(!data.includes(player.name));
      return data.replaceAll('\r\n ', '');
    };
    const export1 = await download();
    assert.match(export1, /SUMMARY:Été\\, à Colmar\\; /);
    assert.ok(export1.includes('DESCRIPTION:Ligne 1\\nEND:VEVENT\r\n'));
    assert.equal(export1.match(/\r\nEND:VEVENT\r\n/g).length, 3);
    await send(manager, 'POST', path + '/cancel', {});
    await send(coach, 'PATCH', path, { title }, 409);
    await send(player, 'PUT', path + '/attendance', { status: 'MAYBE' }, 409);
    const export2 = await download();
    assert.deepEqual(export1.match(/UID:.+/g), export2.match(/UID:.+/g));
    assert.match(export2, /STATUS:CANCELLED/);
    const active = await send(player, 'GET', base + '?active=1');
    assert.ok(active.events.some(e => e.id === extra.id));
    assert.ok(!active.events.some(e => e.id === event.id));
    const { event: past } = await create({ ...match, starts_at: '2020-05-02T17:00Z', ends_at: '2020-05-02T19:00Z' });
    await send(player, 'PUT', base + '/' + past.id + '/attendance', { status: 'MAYBE' }, 409);
  });

  await t.test('la sortie du joueur coupe aussi le téléchargement et masque sa réponse', async () => {
    await db.query('UPDATE mercasport_v2.team_memberships SET ended_at=clock_timestamp() WHERE id=$1', [player.membership_id]);
    await send(player, 'GET', base, undefined, 404);
    await send(player, 'GET', base + '.ics', undefined, 404);
    assert.deepEqual((await send(coach, 'GET', path)).event.attendance, []);
  });
});
