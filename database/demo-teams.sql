-- Uniquement pour la base PGlite temporaire, après seed.sql.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

CREATE TEMP TABLE demo_roster (
  sport text DEFAULT 'football', slot integer, first_name text, last_name text, position text, email text UNIQUE,
  PRIMARY KEY (sport, slot)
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

-- Les trois sections de l'Omnisports de l'Ill. Dans chaque sport : les titulaires, dans l'ordre des postes du terrain,
-- puis deux remplaçants, puis deux joueurs qui ne sont pas sur la feuille.
INSERT INTO demo_roster (sport, slot, first_name, last_name, position) VALUES
  ('basket', 1, 'Adam', 'Vertbois', 'MJ'),
  ('basket', 2, 'Robin', 'Hautecombe', 'AI'),
  ('basket', 3, 'Ismaël', 'Grandlac', 'AR'),
  ('basket', 4, 'Victor', 'Pierrefeu', 'AF'),
  ('basket', 5, 'Oscar', 'Montclar', 'PV'),
  ('basket', 6, 'Liam', 'Fontbrune', 'MJ'),
  ('basket', 7, 'Basile', 'Rochebrune', 'AF'),
  ('basket', 8, 'Marius', 'Valombre', 'AR'),
  ('basket', 9, 'Tiago', 'Bellefond', 'PV'),
  ('volley', 1, 'Gabin', 'Sablonval', 'RA'),
  ('volley', 2, 'Côme', 'Hauterive', 'CE'),
  ('volley', 3, 'Elias', 'Mirefleur', 'PA'),
  ('volley', 4, 'Simon', 'Clairbois', 'PO'),
  ('volley', 5, 'Axel', 'Tournemine', 'CE'),
  ('volley', 6, 'Nino', 'Ravensac', 'RA'),
  ('volley', 7, 'Paul', 'Boisfleury', 'PA'),
  ('volley', 8, 'Sacha', 'Lormeraie', 'LI'),
  ('volley', 9, 'Théo', 'Grandvaux', 'RA'),
  ('volley', 10, 'Louis', 'Marsanne', 'CE'),
  ('handball', 1, 'Martin', 'Chantelaine', 'GB'),
  ('handball', 2, 'Hugo', 'Valserine', 'ARG'),
  ('handball', 3, 'Naël', 'Rivebelle', 'DC'),
  ('handball', 4, 'Antonin', 'Desroseaux', 'ARD'),
  ('handball', 5, 'Kylian', 'Montorge', 'AG'),
  ('handball', 6, 'Samuel', 'Brisecombe', 'PV'),
  ('handball', 7, 'Loris', 'Hautmesnil', 'AD'),
  ('handball', 8, 'Rayan', 'Courtaulin', 'GB'),
  ('handball', 9, 'Baptiste', 'Clairvent', 'DC'),
  ('handball', 10, 'Enzo', 'Malaucour', 'PV'),
  ('handball', 11, 'Lucas', 'Sorvallon', 'AG');
UPDATE demo_roster SET email = sport || slot || '@mercasport.example' WHERE sport <> 'football';

-- Même accès fictif que les autres joueurs de la démo. Le compte du joueur
-- accepté par le Réveil existe déjà, on conserve sa fiche et sa candidature.
INSERT INTO public.users (email, password_hash, role, email_verified_at, email_alerts)
SELECT r.email, u.password_hash, 'player', now(), false FROM demo_roster r
CROSS JOIN public.users u WHERE u.email='thomas@mercasport.example';
INSERT INTO public.players (user_id, first_name, last_name, city, sport_code, position_code)
SELECT u.id, r.first_name, r.last_name, 'Strasbourg', r.sport, r.position
FROM demo_roster r JOIN public.users u USING (email);
INSERT INTO demo_roster (slot, position, email) VALUES (10, 'BU', 'thomas@mercasport.example');
INSERT INTO player_profiles (account_id, sport_code, preferred_position_code)
SELECT u.id, upper(r.sport), p.v2_code
FROM demo_roster r JOIN public.users u USING (email)
JOIN position_aliases p ON p.sport_code=r.sport AND p.code=r.position;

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

  INSERT INTO teams (club_id, sport_code, name, division)
    VALUES (demo_club,'FOOTBALL','Seniors A','R1') RETURNING id INTO team;
  INSERT INTO team_memberships (team_id, sport_code, account_id, role)
    VALUES (team,'FOOTBALL',coach,'COACH');
  INSERT INTO team_memberships (team_id, sport_code, account_id, role)
    SELECT team,'FOOTBALL',u.id,'PLAYER' FROM demo_roster r JOIN public.users u USING (email)
    WHERE r.sport='football' ORDER BY r.slot;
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

-- Le club multisport : dans chaque section, une équipe, un match et une composition déjà partagée.
DO $$
DECLARE
  demo_club bigint;
  manager bigint;
  reviewer bigint;
  dossier bigint;
  section record;
  team bigint;
  fixture bigint;
  matchday timestamp := date_trunc('day', now() AT TIME ZONE 'Europe/Paris') + interval '4 days';
BEGIN
  SELECT c.id, c.user_id INTO STRICT demo_club, manager
    FROM public.clubs c JOIN public.users u ON c.user_id=u.id WHERE u.email='ill@mercasport.example';
  INSERT INTO club_memberships (club_id, account_id, approved_at) VALUES (demo_club, manager, now());
  SELECT id INTO STRICT reviewer FROM accounts WHERE email='validation-demo@mercasport.example';

  FOR section IN SELECT * FROM (VALUES
    ('basket', 'FFBB', 'R2', 'Basket Club du Ried', 14, '1-2-2', 5),
    ('volley', 'FFVOLLEY', 'R2', 'Volley des Remparts', 17, '5-1', 6),
    ('handball', 'FFHANDBALL', 'EXC', 'Handball de la Bruche', 20, '3-3', 7)
  ) AS list (sport, federation, division, visitors, hour, formation, starters) LOOP
    dossier := submit_club_verification(demo_club,upper(section.sport),manager,'AFFILIATION',section.federation,'DEMOILL');
    PERFORM review_club_verification(dossier, reviewer, 'APPROVED', 'Affiliation fictive de démonstration', NULL, 'VALID');
    INSERT INTO teams (club_id, sport_code, name, division)
      VALUES (demo_club,upper(section.sport),'Seniors',section.division) RETURNING id INTO team;
    INSERT INTO team_memberships (team_id, sport_code, account_id, role)
      SELECT team,upper(r.sport),u.id,'PLAYER' FROM demo_roster r JOIN public.users u USING (email)
      WHERE r.sport=section.sport ORDER BY r.slot;
    INSERT INTO team_events (team_id, kind, title, starts_at, ends_at, location)
      SELECT team,'MATCH','Omnisports de l''Ill – ' || section.visitors,kickoff,kickoff+interval '2 hours',
             'Gymnase du Martin-Pêcheur, Strasbourg'
      FROM (SELECT (matchday + section.hour * interval '1 hour') AT TIME ZONE 'Europe/Paris' AS kickoff) AS day
      RETURNING id INTO fixture;
    INSERT INTO lineups (event_id, team_id, sport_code, revision, formation, published_revision, published_formation)
      VALUES (fixture,team,upper(section.sport),1,section.formation,1,section.formation);
    INSERT INTO lineup_entries
      (event_id, team_id, sport_code, team_membership_id, account_id, slot, starter, position_code, published)
      SELECT fixture,team,m.sport_code,m.id,u.id,r.slot,r.slot<=section.starters,
             CASE WHEN r.slot<=section.starters THEN p.v2_code END,true
      FROM demo_roster r JOIN public.users u USING (email)
      JOIN team_memberships m ON m.team_id=team AND m.account_id=u.id
      JOIN position_aliases p ON p.sport_code=r.sport AND p.code=r.position
      WHERE r.slot<=section.starters+2;
  END LOOP;
  UPDATE verification_reviewers SET disabled_at=clock_timestamp() WHERE account_id=reviewer;
END;
$$;
COMMIT;
