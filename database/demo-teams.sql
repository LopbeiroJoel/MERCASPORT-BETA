-- Uniquement pour la base PGlite temporaire, après seed.sql.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

CREATE TEMP TABLE demo_roster (
  slot integer PRIMARY KEY, first_name text, last_name text, position text, email text UNIQUE
) ON COMMIT DROP;
INSERT INTO demo_roster (slot, first_name, last_name, position) VALUES
  (1, 'Noé', 'Clairmont', 'GB'),
  (2, 'Ilyan', 'Valpré', 'DG'),
  (3, 'Maël', 'Dorlac', 'DC'),
  (4, 'Jules', 'Aubépine', 'DC'),
  (5, 'Nils', 'Rocheval', 'DD'),
  (6, 'Sami', 'Chanterive', 'MC'),
  (7, 'Eliott', 'Desforges', 'MC'),
  (8, 'Luis', 'Rivelac', 'MC'),
  (9, 'Yan', 'Montfleur', 'AG'),
  (11, 'Malo', 'Bellerive', 'AD'),
  (12, 'Ruben', 'Villedor', 'BU');
UPDATE demo_roster SET email = 'reserve' || slot || '@mercasport.example';

-- Même accès fictif que les autres joueurs de la démo. Le compte du joueur
-- accepté par le Réveil existe déjà, on conserve sa fiche et sa candidature.
INSERT INTO public.users (email, password_hash, role, email_verified_at, email_alerts)
SELECT r.email, u.password_hash, 'player', now(), false FROM demo_roster r
CROSS JOIN public.users u WHERE u.email='thomas@mercasport.example';
INSERT INTO public.players (user_id, first_name, last_name, city, sport_code, position_code)
SELECT u.id, r.first_name, r.last_name, 'Strasbourg', 'football', r.position
FROM demo_roster r JOIN public.users u USING (email);
INSERT INTO demo_roster (slot, position, email) VALUES (10, 'BU', 'thomas@mercasport.example');
INSERT INTO player_profiles (account_id, sport_code, preferred_position_code)
SELECT u.id, 'FOOTBALL', p.v2_code
FROM demo_roster r JOIN public.users u USING (email)
JOIN position_aliases p ON p.sport_code='football' AND p.code=r.position;

DO $$
DECLARE
  demo_club bigint;
  manager bigint;
  coach bigint;
  reviewer bigint;
  dossier bigint;
  team bigint;
  fixture bigint;
  thread bigint;
  kickoff timestamptz := (date_trunc('day', now() AT TIME ZONE 'Europe/Paris')
                        + interval '3 days 15 hours') AT TIME ZONE 'Europe/Paris';
BEGIN
  SELECT c.id, c.user_id INTO STRICT demo_club, manager
    FROM public.clubs c JOIN public.users u ON c.user_id=u.id WHERE u.email='reveil@mercasport.example';
  SELECT id INTO STRICT coach FROM public.users WHERE email='joel@mercasport.example';
  INSERT INTO club_memberships (club_id, account_id, approved_at) VALUES (demo_club, manager, now());

  -- Cette identité sans mot de passe ni rôle ne peut pas ouvrir de session.
  INSERT INTO accounts (email, email_verified_at) VALUES ('validation-demo@mercasport.example',now())
    RETURNING id INTO reviewer;
  INSERT INTO verification_reviewers (account_id) VALUES (reviewer);
  dossier := submit_club_verification(demo_club,'FOOTBALL',manager,'AFFILIATION','FFF','DEMOREVEIL');
  PERFORM review_club_verification(dossier, reviewer, 'APPROVED', 'Affiliation fictive de démonstration', NULL, 'VALID');
  UPDATE verification_reviewers SET disabled_at=clock_timestamp() WHERE account_id=reviewer;

  INSERT INTO teams (club_id, sport_code, name, division)
    VALUES (demo_club,'FOOTBALL','Seniors A','R1') RETURNING id INTO team;
  INSERT INTO team_memberships (team_id, sport_code, account_id, role)
    VALUES (team,'FOOTBALL',coach,'COACH');
  INSERT INTO team_memberships (team_id, sport_code, account_id, role)
    SELECT team,'FOOTBALL',u.id,'PLAYER' FROM demo_roster r JOIN public.users u USING (email) ORDER BY r.slot;
  INSERT INTO team_events (team_id, kind, title, starts_at, ends_at, location)
    VALUES (team,'MATCH','Réveil Sportif du Lundi – Racing des Quais',kickoff,kickoff+interval '2 hours',
            'Stade des Saules, Strasbourg') RETURNING id INTO fixture;
  -- Un deuxième match, sans convocation : pour en envoyer une depuis le début.
  INSERT INTO team_events (team_id, kind, title, starts_at, ends_at, location)
    VALUES (team,'MATCH','Entente des Blés – Réveil Sportif du Lundi',kickoff+interval '7 days',
            kickoff+interval '7 days 2 hours','Stade des Blés, Obernai');

  -- La convocation du premier match, déjà envoyée aux 12 joueurs. Thomas n'a pas encore répondu, et un titulaire est absent.
  INSERT INTO convocations (event_id, sent, team_id, revision, meets_at, place, message)
    VALUES (fixture,true,team,1,kickoff-interval '75 minutes','Stade des Saules','Maillot orange.');
  INSERT INTO convocation_players (event_id, sent, team_id, membership_id)
    SELECT fixture,true,team,id FROM team_memberships WHERE team_id=team AND role='PLAYER';
  INSERT INTO event_attendance (event_id, team_id, team_membership_id, account_id, status)
    SELECT fixture,team,m.id,u.id,CASE WHEN r.slot=6 THEN 'NOT_COMING' ELSE 'COMING' END
    FROM demo_roster r JOIN public.users u USING (email)
    JOIN team_memberships m ON m.team_id=team AND m.account_id=u.id WHERE r.slot NOT IN (8, 10);

  INSERT INTO lineups (event_id, team_id, sport_code, revision, formation, published_revision, published_formation)
    VALUES (fixture,team,'FOOTBALL',1,'4-3-3',1,'4-3-3');
  INSERT INTO lineup_entries
    (event_id, team_id, sport_code, team_membership_id, account_id, slot, starter, position_code, published)
    SELECT fixture,team,'FOOTBALL',m.id,u.id,r.slot,r.slot<=11,CASE WHEN r.slot<=11 THEN p.v2_code END,true
    FROM demo_roster r JOIN public.users u USING (email)
    JOIN team_memberships m ON m.team_id=team AND m.account_id=u.id
    JOIN position_aliases p ON p.sport_code='football' AND p.code=r.position;

  INSERT INTO conversations (team_id, team_kind) VALUES (team,'GROUP') RETURNING id INTO thread;
  INSERT INTO conversation_participants (conversation_id, account_id) VALUES (thread,coach);
  INSERT INTO messages (conversation_id, sender_account_id, team_id, event_id, kind, body, created_at)
    VALUES (thread,coach,team,fixture,'LINEUP','Composition publiée.',clock_timestamp());
END;
$$;
COMMIT;
