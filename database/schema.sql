-- MercaSport V2 : les 7 tables du site.
-- À lancer sur une base NEUVE. Si une table du même nom existe déjà,
-- PostgreSQL s'arrête avec une erreur et ne modifie rien (BEGIN ... COMMIT).
BEGIN;

-- 1. Les comptes : ce qui sert à se connecter, et rien d'autre.
CREATE TABLE users (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,                     -- jamais le mot de passe en clair
  role          VARCHAR(10) NOT NULL CHECK (role IN ('player', 'club')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Les sessions : une ligne par navigateur connecté.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                     -- empreinte du jeton rangé dans le cookie
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

-- 3. Les postes (catégories du sujet).
CREATE TABLE positions (
  code       VARCHAR(3) PRIMARY KEY,               -- ex. BU
  label      VARCHAR(50) NOT NULL UNIQUE,          -- ex. Buteur
  sort_order SMALLINT NOT NULL UNIQUE              -- du gardien au buteur
);

-- 4. Les joueurs : une fiche par compte joueur.
CREATE TABLE players (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  first_name    VARCHAR(100) NOT NULL,
  last_name     VARCHAR(100) NOT NULL,
  city          VARCHAR(100) NOT NULL,
  phone         VARCHAR(30),
  position_code VARCHAR(3) REFERENCES positions(code),
  foot          VARCHAR(20) CHECK (foot IN ('Droit', 'Gauche', 'Deux pieds')),
  bio           VARCHAR(1000) NOT NULL DEFAULT ''
);

-- 5. Les clubs : une fiche par compte club.
CREATE TABLE clubs (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(150) NOT NULL,
  city        VARCHAR(100) NOT NULL,
  description VARCHAR(1000) NOT NULL DEFAULT ''
);

-- 6. Les annonces publiées par les clubs.
CREATE TABLE ads (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id       INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  position_code VARCHAR(3) NOT NULL REFERENCES positions(code),
  division      VARCHAR(2) NOT NULL CHECK (division IN
    ('N1','N2','N3','R1','R2','R3','D1','D2','D3','D4','D5','D6','D7','D8')),
  foot          VARCHAR(20) CHECK (foot IN ('Droit', 'Gauche', 'Deux pieds')),  -- NULL = peu importe
  title         VARCHAR(120) NOT NULL,
  description   VARCHAR(3000) NOT NULL,
  is_open       BOOLEAN NOT NULL DEFAULT true,     -- false = le club a clôturé l'annonce
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Les candidatures : le lien entre un joueur et une annonce.
CREATE TABLE applications (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ad_id      INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  message    VARCHAR(2000) NOT NULL,
  status     VARCHAR(10) NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ad_id, player_id)                        -- on ne postule qu'une fois par annonce
);

-- Un index accélère les recherches sur une colonne, comme l'index d'un livre.
CREATE INDEX ads_club_idx ON ads(club_id);
CREATE INDEX ads_position_idx ON ads(position_code);
CREATE INDEX applications_player_idx ON applications(player_id);
CREATE INDEX sessions_user_idx ON sessions(user_id);

INSERT INTO positions (code, label, sort_order) VALUES
  ('GB',  'Gardien', 1),
  ('DC',  'Défenseur central', 2),
  ('DD',  'Latéral droit', 3),
  ('DG',  'Latéral gauche', 4),
  ('PD',  'Piston droit', 5),
  ('PG',  'Piston gauche', 6),
  ('MDC', 'Milieu défensif', 7),
  ('MC',  'Milieu central', 8),
  ('MD',  'Milieu droit', 9),
  ('MG',  'Milieu gauche', 10),
  ('MOC', 'Milieu offensif', 11),
  ('AD',  'Ailier droit', 12),
  ('AG',  'Ailier gauche', 13),
  ('BU',  'Buteur', 14);

COMMIT;
