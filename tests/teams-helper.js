const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');
const { createSession } = require('../backend/auth');
const { installSite } = require('../scripts/site-database');

async function setupTeam(t) {
  const db = new PGlite();
  let server;
  t.after(async () => {
    server?.closeAllConnections();
    server?.close();
    await db.close();
  });
  await installSite(db);
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const account = async (name, role = 'player') => {
    const email = name.toLowerCase() + '@example.org';
    const { id } = await one(`INSERT INTO users (role, email, password_hash, email_verified_at, email_alerts)
      VALUES ($1, $2, 'test', now(), false) RETURNING id::text`, [role, email]);
    if (role === 'player') {
      await db.query("INSERT INTO players (user_id,first_name,last_name,city,sport_code) VALUES ($1,$2,'Martin','Colmar','football')", [id, name]);
      await db.query("INSERT INTO mercasport_v2.player_profiles (account_id,sport_code) VALUES ($1,'FOOTBALL')", [id]);
    }
    const { token } = await createSession(db, id, 'fr');
    return { id, name, email, cookie: 'mercasport_session=' + token };
  };
  const admin = await account('Admin', 'admin');
  const manager = await account('Club', 'club');
  const coach = await account('Lina');
  const player = await account('Max');
  const outsider = await account('Lou');
  const { id: clubId } = await one("INSERT INTO clubs (user_id,name,city,status) VALUES ($1,'Club','Colmar','approved') RETURNING id::text", [manager.id]);
  await db.query('INSERT INTO mercasport_v2.verification_reviewers (account_id) VALUES ($1)', [admin.id]);
  await db.query('INSERT INTO mercasport_v2.club_memberships (club_id,account_id,approved_at) VALUES ($1,$2,now())', [clubId, manager.id]);
  const { id: teamId } = await one("INSERT INTO mercasport_v2.teams (club_id,sport_code,name) VALUES ($1,'FOOTBALL','A') RETURNING id::text", [clubId]);
  await db.query("SELECT mercasport_v2.submit_club_verification($1,'FOOTBALL',$2,'AFFILIATION','FFF','123')", [clubId, manager.id]);
  await db.query("SELECT mercasport_v2.review_club_verification(id,$1,'APPROVED','Justificatif vérifié',NULL,'VALID') FROM mercasport_v2.club_verifications", [admin.id]);
  const join = async (person, role) => {
    const row = await one(`INSERT INTO mercasport_v2.team_memberships (team_id, sport_code, account_id, role)
      VALUES ($1,'FOOTBALL',$2,$3) RETURNING id::text`, [teamId, person.id, role]);
    return Object.assign(person, { membership_id: row.id });
  };
  await join(coach, 'COACH');
  await join(player, 'PLAYER');
  const teammate = async name => join(await account(name), 'PLAYER');   // un joueur de plus dans l'équipe
  const mails = [];                                                      // les e-mails que le site aurait envoyés
  const refused = new Set();                                             // les adresses que le service d'e-mails refuse
  const app = createApp(db, {
    sendMail: async mail => {
      if (refused.has(mail.to)) throw new Error('Adresse refusée');
      mails.push(mail);
    },
  });
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const request = (user, method, path, body) => fetch('http://127.0.0.1:' + server.address().port + path, {
    method, headers: { Cookie: user?.cookie || '', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { db, teamId, clubId, manager, coach, player, outsider, admin, request, account, teammate, mails, refused };
}

module.exports = { setupTeam };
