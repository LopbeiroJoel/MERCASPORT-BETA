// En ligne, le serveur ne vit pas à l'heure de Paris : l'e-mail doit quand même donner l'heure du match.
process.env.TZ = 'America/Montreal';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupTeam } = require('./teams-helper');

const fixture = {
  kind: 'MATCH', title: 'Colmar – Mulhouse', location: 'Stade B',
  starts_at: '2090-05-02T15:00:00+02:00', ends_at: '2090-05-02T17:00:00+02:00',
};
const meeting = { meets_at: '2090-05-02T13:45:00+02:00', place: 'Stade A', message: 'Maillot orange.' };

test('convocation d’un match de football', async t => {
  const { db, request, mails, refused, teamId, clubId, manager, coach, player: max, outsider, admin, teammate } = await setupTeam(t);
  const [sami, noe, ruben] = [await teammate('Sami'), await teammate('Noe'), await teammate('Ruben')];
  await db.query('UPDATE users SET email_alerts=true WHERE id=ANY($1)', [[max, sami, noe, ruben].map(person => person.id)]);
  const list = (...people) => people.map(person => person.membership_id);
  const emails = (...people) => people.map(person => person.email).sort();
  const received = () => mails.splice(0).map(mail => mail.to).sort();

  const events = `/teams/${teamId}/events`;
  const call = async (user, method, path, body, status = 200) => {
    const response = await request(user, method, path, body);
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  // Chaque partie a son propre match, désigné par son adresse : les convocations ne se mélangent pas.
  const newMatch = async changes => `${events}/${(await call(coach, 'POST', events, { ...fixture, ...changes }, 201)).event.id}`;
  const read = async (user, match) => (await call(user, 'GET', match + '/convocation')).convocation;
  const save = (user, match, changes, status) =>
    call(user, 'PUT', match + '/convocation', { revision: 0, ...meeting, players: [], send: true, ...changes }, status);

  await t.test('un brouillon, même incomplet, reste au staff ; une version dépassée est refusée', async () => {
    const match = await newMatch();
    const draft = { meets_at: null, place: '', message: '', players: list(max), send: false };
    await call(null, 'GET', match + '/convocation', undefined, 401);
    await call(outsider, 'GET', match + '/convocation', undefined, 404);
    await save(max, match, draft, 403);
    assert.equal(await read(coach, match), null);

    const { convocation, sent_to } = await save(coach, match, draft);
    assert.equal(convocation.revision, 1);
    assert.equal(convocation.sent, false);
    assert.equal(sent_to, 0);
    assert.deepEqual(await read(manager, match), convocation);
    assert.equal(await read(max, match), null);
    await save(manager, match, draft, 409);
    assert.deepEqual(received(), []);
  });

  await t.test('pour envoyer : une heure avant le match, un lieu et des joueurs de l’équipe', async () => {
    const match = await newMatch();
    for (const [changes, field] of [
      [{ meets_at: null }, 'meets_at'], [{ meets_at: '13:45' }, 'meets_at'],
      [{ meets_at: fixture.starts_at }, 'meets_at'], [{ meets_at: '2090-05-01T13:45:00+02:00' }, 'meets_at'],
      [{ place: ' ' }, 'place'], [{ place: 'Stade A\nStade B' }, 'place'], [{ place: 'a'.repeat(251) }, 'place'],
      [{ message: 'a'.repeat(501) }, 'message'], [{ message: 'a\0b' }, 'message'],
      [{ players: [] }], [{ players: list(coach) }], [{ players: ['999999'] }], [{ players: ['x'] }], [{ players: 'x' }],
      [{ send: 'true' }], [{ revision: -1 }],
    ]) {
      const error = await save(coach, match, { players: list(max), ...changes }, 400);
      assert.equal(error.field, field, JSON.stringify(changes));
    }
    assert.equal(await read(coach, match), null);
    assert.deepEqual(received(), []);
  });

  await t.test('une fois envoyée, toute l’équipe voit la liste et le rendez-vous, mais pas le brouillon suivant', async () => {
    const match = await newMatch();
    await save(coach, match, { players: list(max, sami) });
    const seen = await read(ruben, match);                               // il n'est pas convoqué
    assert.equal(seen.meets_at, '2090-05-02T11:45:00.000Z');
    assert.equal(seen.place, 'Stade A');
    assert.equal(seen.message, 'Maillot orange.');
    assert.deepEqual(seen.players.sort(), list(max, sami).sort());

    await save(coach, match, { revision: 1, place: 'Stade C', players: list(ruben), send: false });
    assert.equal((await read(max, match)).place, 'Stade A');
    const draft = await read(manager, match);
    assert.equal(draft.sent, false);
    assert.equal(draft.place, 'Stade C');

    await save(manager, match, { revision: 2, place: 'Stade C', players: list(ruben) });
    const next = await read(max, match);
    assert.equal(next.place, 'Stade C');
    assert.deepEqual(next.players, list(ruben));
    assert.deepEqual(await read(coach, match), next);
    received();
  });

  await t.test('chaque joueur convoqué reçoit un e-mail dans sa langue, sauf s’il a coupé ses alertes', async () => {
    await db.query('UPDATE users SET email_alerts=false WHERE id=$1', [noe.id]);
    await db.query("UPDATE users SET lang='en' WHERE id=$1", [sami.id]);
    const match = await newMatch();
    const { sent_to } = await save(coach, match, { players: list(max, sami, noe) });
    assert.equal(sent_to, 3);
    assert.deepEqual(mails.map(mail => mail.to).sort(), emails(max, sami));   // ni Noé, ni Ruben qui n'est pas convoqué
    const [french, english] = [max, sami].map(person => mails.find(mail => mail.to === person.email));
    assert.equal(french.subject, 'Tu es convoqué : Colmar – Mulhouse');
    assert.match(french.text, /Club te convoque pour le match du 2 mai 2090 à 15:00\./);
    assert.match(french.text, /Rendez-vous : 13:45, Stade A\./);
    assert.match(french.text, /Message du club : Maillot orange\./);
    assert.ok(french.text.includes(`/equipes.html?team=${teamId}&event=${match.split('/').at(-1)}#composition\n`), french.text);
    assert.match(french.text, /alertes sont activées/);
    assert.equal(english.subject, 'You have been called up: Colmar – Mulhouse');
    assert.match(english.text, /match on 2 May 2090 at 15:00\./);
    assert.match(english.text, /13:45, Stade A\./);
    received();

    await save(coach, match, { revision: 1, message: '', players: list(max, sami, noe) });
    assert.ok(mails.every(mail => !/Message (du club|from the club)/.test(mail.text)));
    received();
    await db.query("UPDATE users SET lang='fr', email_alerts=true");
  });

  await t.test('un changement prévient tous les convoqués, un ajout seulement le nouveau, un retrait personne', async () => {
    const match = await newMatch();
    let revision = 0;
    const send = changes => save(coach, match, { players: list(max, sami), revision: revision++, ...changes });
    await send();
    assert.deepEqual(received(), emails(max, sami));

    assert.equal((await send()).sent_to, 0);                             // rien n'a changé
    assert.deepEqual(received(), []);

    await send({ players: list(max, sami, ruben) });
    assert.equal(mails[0].subject, 'Tu es convoqué : Colmar – Mulhouse');
    assert.deepEqual(received(), emails(ruben));

    const later = { meets_at: '2090-05-02T14:00:00+02:00' };
    assert.equal((await send({ ...later, players: list(max, sami, ruben) })).sent_to, 3);
    assert.ok(mails.every(mail => mail.subject === 'Convocation modifiée : Colmar – Mulhouse'));
    assert.deepEqual(received(), emails(max, sami, ruben));

    // Ruben n'est plus convoqué : aucun e-mail, c'est au club de le lui dire.
    const removed = await send(later);
    assert.deepEqual(received(), []);
    assert.deepEqual(removed.to_warn, list(ruben));

    // On compare avec la dernière convocation envoyée, pas avec le brouillon enregistré entre-temps.
    await send({ meets_at: '2090-05-02T14:30:00+02:00', send: false });
    const same = await send(later);
    assert.deepEqual(received(), []);
    assert.deepEqual(same.to_warn, []);
  });

  await t.test('trois e-mails par jour au plus pour un joueur et un match : ensuite, le club est averti', async () => {
    const match = await newMatch();
    for (const [revision, place] of ['Un', 'Deux', 'Trois'].entries()) {
      assert.deepEqual((await save(coach, match, { revision, place, players: list(max) })).to_warn, []);
    }
    assert.equal(received().length, 3);
    const { sent_to, to_warn } = await save(coach, match, { revision: 3, place: 'Quatre', players: list(max, sami) });
    assert.deepEqual(received(), emails(sami));
    assert.equal(sent_to, 1);
    assert.deepEqual(to_warn, list(max));
    assert.equal((await read(max, match)).place, 'Quatre');              // le site, lui, est à jour
  });

  await t.test('un e-mail refusé n’empêche pas l’envoi, et le club sait quel joueur prévenir', async t => {
    t.mock.method(console, 'error', () => {});
    refused.add(sami.email);
    const match = await newMatch();
    const { sent_to, to_warn } = await save(coach, match, { players: list(max, sami) });
    assert.equal(sent_to, 1);
    assert.deepEqual(to_warn, list(sami));
    assert.deepEqual(received(), emails(max));
    assert.deepEqual((await read(sami, match)).players.sort(), list(max, sami).sort());
    refused.clear();
  });

  await t.test('match commencé : l’équipe voit la convocation, mais aucun e-mail ne part', async () => {
    const at = hours => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    const match = await newMatch({ starts_at: at(-1), ends_at: at(1) });
    const { sent_to } = await save(coach, match, { meets_at: at(-2), players: list(max) });
    assert.equal(sent_to, 0);
    assert.deepEqual(received(), []);
    assert.deepEqual((await read(max, match)).players, list(max));
  });

  await t.test('match déplacé : l’ancien rendez-vous est signalé, puis un nouvel envoi prévient tous les convoqués', async () => {
    const match = await newMatch();
    await save(coach, match, { players: list(max, sami) });
    await call(coach, 'PATCH', match, { location: 'Stade Z' });
    assert.equal((await read(max, match)).outdated, false);              // l'heure du match n'a pas bougé
    await call(coach, 'PATCH', match, { starts_at: '2090-05-02T15:15:00+02:00' });
    assert.equal((await read(max, match)).outdated, true);
    received();

    // Un brouillon ne suffit pas : l'équipe voit encore l'ancien rendez-vous, donc le club garde le rappel.
    await save(coach, match, { revision: 1, players: list(max, sami), send: false });
    assert.equal((await read(coach, match)).outdated, true);

    await save(coach, match, { revision: 2, players: list(max, sami) });
    assert.equal((await read(coach, match)).outdated, false);
    assert.match(mails[0].text, /2 mai 2090 à 15:15/);
    assert.deepEqual(received(), emails(max, sami));
    assert.equal((await read(max, match)).outdated, false);
  });

  await t.test('un convoqué répond présent ou absent ; un joueur non convoqué ne répond pas', async () => {
    const match = await newMatch();
    const answer = (user, status, code, event = match) => call(user, 'PUT', event + '/attendance', { status }, code);
    const calledUp = async () => (await call(ruben, 'GET', match)).event.called_up;
    await answer(ruben, 'MAYBE');                                        // avant la convocation, le calendrier ne change pas
    await save(coach, match, { players: list(max), send: false });
    assert.equal(await calledUp(), null);

    await save(coach, match, { revision: 1, players: list(max) });
    assert.deepEqual(await calledUp(), list(max));
    await answer(max, 'MAYBE', 400);
    await answer(max, 'NOT_COMING');
    await answer(max, 'COMING');
    await answer(ruben, 'COMING', 403);
    await answer(coach, 'MAYBE');                                        // un entraîneur n'est pas convoqué
    await answer(ruben, 'MAYBE', 200, await newMatch({ kind: 'TRAINING' }));
    received();
  });

  await t.test('football seulement, et ni pour un entraînement ni pour un match annulé', async () => {
    await save(coach, await newMatch({ kind: 'TRAINING' }), { players: list(max) }, 404);
    const match = await newMatch();
    await save(coach, match, { players: list(max) });
    await call(coach, 'POST', match + '/cancel', {});
    await call(max, 'GET', match + '/convocation', undefined, 404);
    await save(coach, match, { revision: 1, players: list(max) }, 404);
    received();

    const { rows: [basket] } = await db.query(`INSERT INTO mercasport_v2.teams (club_id,sport_code,name)
      VALUES ($1,'BASKET','A') RETURNING id::text`, [clubId]);
    await db.query("SELECT mercasport_v2.submit_club_verification($1,'BASKET',$2,'AFFILIATION','FFBB','123')", [clubId, manager.id]);
    await db.query(`SELECT mercasport_v2.review_club_verification(id,$1,'APPROVED','Test',NULL,'VALID')
      FROM mercasport_v2.club_verifications WHERE sport_code='BASKET'`, [admin.id]);
    const { event } = await call(manager, 'POST', `/teams/${basket.id}/events`, fixture, 201);
    const other = `/teams/${basket.id}/events/${event.id}`;
    await call(manager, 'GET', other + '/convocation', undefined, 400);
    await save(manager, other, { players: [] }, 400);
    assert.equal((await call(manager, 'GET', other)).event.called_up, null);
  });

  await t.test('télécharger ses données : les convocations reçues, ni les brouillons ni celles des autres', async () => {
    const [match, draft] = [await newMatch(), await newMatch()];
    await save(coach, match, { players: list(max) });
    await save(coach, draft, { players: list(max), send: false });
    received();
    const exported = async user => (await call(user, 'GET', '/my/data')).convocations;
    const mine = (await exported(max)).filter(item => [match, draft].includes(`${events}/${item.event_id}`));
    assert.deepEqual(mine.map(item => [item.meets_at, item.place, item.message]),
      [['2090-05-02T11:45:00.000Z', 'Stade A', 'Maillot orange.']]);
    assert.ok(!(await exported(ruben)).some(item => match === `${events}/${item.event_id}`));
  });

  await t.test('le staff voit le poste principal de chaque joueur, les autres joueurs non', async () => {
    await db.query(`UPDATE mercasport_v2.player_profiles SET preferred_position_code='GOALKEEPER'
      WHERE account_id=$1 AND sport_code='FOOTBALL'`, [max.id]);
    const position = async user => (await call(user, 'GET', '/teams/' + teamId)).members.find(member => member.account_id === max.id).position;
    assert.equal(await position(coach), 'GB');
    assert.equal(await position(manager), 'GB');
    assert.equal(await position(sami), null);
  });

  await t.test('un joueur parti n’est plus sur la liste', async () => {
    const match = await newMatch();
    await save(coach, match, { players: list(max, ruben) });
    await db.query('UPDATE mercasport_v2.team_memberships SET ended_at=clock_timestamp() WHERE id=$1', [ruben.membership_id]);
    assert.deepEqual((await read(max, match)).players, list(max));
    assert.deepEqual((await call(max, 'GET', match)).event.called_up, list(max));
    await save(coach, match, { revision: 1, players: list(max, ruben) }, 400);
  });
});
