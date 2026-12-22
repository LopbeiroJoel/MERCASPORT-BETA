-- MercaSport V2 : les 12 tables du site.
-- À lancer sur une base NEUVE. Si une table du même nom existe déjà,
-- PostgreSQL s'arrête avec une erreur et ne modifie rien (BEGIN ... COMMIT).
BEGIN;

-- 1. Les comptes : ce qui sert à se connecter, et rien d'autre.
CREATE TABLE users (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,                     -- jamais le mot de passe en clair
  role          VARCHAR(10) NOT NULL CHECK (role IN ('player', 'club', 'admin')),
  email_verified_at TIMESTAMPTZ,                   -- vide tant que l'adresse n'est pas confirmée
  is_blocked    BOOLEAN NOT NULL DEFAULT false,    -- true = bloqué par un admin, ne peut plus se connecter
  lang          VARCHAR(2) NOT NULL DEFAULT 'fr' CHECK (lang IN ('fr', 'en')),  -- langue des e-mails envoyés sans page ouverte
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),  -- dernière connexion : un compte inactif 2 ans est supprimé
  inactivity_warned_at TIMESTAMPTZ,                -- quand on a prévenu que le compte allait être supprimé
  email_alerts  BOOLEAN NOT NULL DEFAULT true,     -- false = ne plus recevoir les alertes (les e-mails de sécurité partent toujours)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Pas de date de naissance : un joueur coche « J'ai 18 ans ou plus » à l'inscription, et on ne garde rien d'autre.

-- 2. Les sessions : une ligne par navigateur connecté.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                     -- empreinte du jeton rangé dans le cookie
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

-- 3. Les sports du site.
CREATE TABLE sports (
  code       VARCHAR(20) PRIMARY KEY,              -- ex. basket
  label      VARCHAR(50) NOT NULL UNIQUE,          -- ex. Basket
  sort_order SMALLINT NOT NULL UNIQUE              -- l'ordre des onglets
);

-- 4. Les postes. Chaque poste appartient à un sport.
-- La clé a deux colonnes, car « PV » (pivot) existe au basket ET au handball.
CREATE TABLE positions (
  sport_code VARCHAR(20) NOT NULL REFERENCES sports(code),
  code       VARCHAR(3) NOT NULL,                  -- ex. BU
  label      VARCHAR(50) NOT NULL,                 -- ex. Buteur
  sort_order SMALLINT NOT NULL,
  PRIMARY KEY (sport_code, code)
);

-- 5. Les divisions, elles aussi propres à chaque sport.
CREATE TABLE divisions (
  sport_code VARCHAR(20) NOT NULL REFERENCES sports(code),
  code       VARCHAR(3) NOT NULL,                  -- ex. PN
  label      VARCHAR(50) NOT NULL,                 -- ex. Pré-nationale
  sort_order SMALLINT NOT NULL,                    -- de la plus haute à la plus basse
  PRIMARY KEY (sport_code, code)
);

-- 6. Les joueurs : une fiche par compte joueur.
CREATE TABLE players (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  first_name    VARCHAR(100) NOT NULL,
  last_name     VARCHAR(100) NOT NULL,
  city          VARCHAR(100) NOT NULL,
  phone         VARCHAR(30),
  sport_code    VARCHAR(20) REFERENCES sports(code),
  position_code VARCHAR(3),
  foot          VARCHAR(20) CHECK (foot IN ('Droit', 'Gauche', 'Deux pieds')),  -- football seulement
  bio           VARCHAR(1000) NOT NULL DEFAULT '',
  FOREIGN KEY (sport_code, position_code) REFERENCES positions(sport_code, code),
  CHECK (position_code IS NULL OR sport_code IS NOT NULL),   -- pas de poste sans sport
  CHECK (foot IS NULL OR sport_code = 'football')
);

-- 7. Les clubs : une fiche par compte club.
CREATE TABLE clubs (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name         VARCHAR(150) NOT NULL,
  city         VARCHAR(100) NOT NULL,
  description  VARCHAR(1000) NOT NULL DEFAULT '',
  -- De quoi vérifier que la personne représente bien le club. Seuls les admins le voient.
  contact_name VARCHAR(150) NOT NULL,              -- ex. Camille Martin
  contact_role VARCHAR(100) NOT NULL,              -- ex. Secrétaire
  website      VARCHAR(300) NOT NULL,              -- site ou page officielle du club
  status       VARCHAR(10) NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note  VARCHAR(500) NOT NULL DEFAULT ''    -- la raison d'un refus, montrée au club
);

-- Une « vue » est une requête enregistrée, qu'on lit comme une table.
-- Celle-ci ne contient que les clubs validés et non bloqués : les pages publiques
-- la lisent à la place de « clubs », et ne peuvent donc pas montrer un club non vérifié.
CREATE VIEW visible_clubs AS
SELECT clubs.id, clubs.user_id, clubs.name, clubs.city, clubs.description
FROM clubs JOIN users ON users.id = clubs.user_id
WHERE clubs.status = 'approved' AND NOT users.is_blocked;

-- 8. Les annonces publiées par les clubs.
CREATE TABLE ads (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id       INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  sport_code    VARCHAR(20) NOT NULL REFERENCES sports(code),
  position_code VARCHAR(3) NOT NULL,
  division      VARCHAR(3) NOT NULL,
  foot          VARCHAR(20) CHECK (foot IN ('Droit', 'Gauche', 'Deux pieds')),  -- NULL = peu importe
  title         VARCHAR(120) NOT NULL,
  description   VARCHAR(3000) NOT NULL,
  is_open       BOOLEAN NOT NULL DEFAULT true,     -- false = annonce clôturée
  closed_by_admin BOOLEAN NOT NULL DEFAULT false,  -- true = retirée par un admin : le club ne peut pas la rouvrir
  open_until    TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '60 days',  -- après cette date, l'annonce se ferme toute seule
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Ces deux liens empêchent de publier un pivot de football ou une division d'un autre sport.
  FOREIGN KEY (sport_code, position_code) REFERENCES positions(sport_code, code),
  FOREIGN KEY (sport_code, division)      REFERENCES divisions(sport_code, code),
  CHECK (foot IS NULL OR sport_code = 'football')
);

-- Une annonce est ouverte si « is_open » vaut true ET si sa date de fin n'est pas passée.
-- Aucune tâche programmée : la date est comparée à chaque lecture. En JavaScript, cette règle
-- est écrite dans backend/open-ads.js.

-- Un club a 20 annonces ouvertes au plus. La règle est ici, dans un « trigger » (déclencheur : une action que
-- PostgreSQL lance tout seul), pour que publier, rouvrir ou rétablir une annonce ne puisse pas l'oublier.
-- « FOR NO KEY UPDATE » réserve la ligne du club un instant : si deux annonces partent au même moment,
-- la deuxième attend, puis compte la première. Sans lui, un club pourrait dépasser la limite.
CREATE FUNCTION limit_open_ads() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.is_open OR NEW.open_until <= now() THEN RETURN NEW; END IF;                        -- elle ne s'ouvre pas
  IF TG_OP = 'UPDATE' AND OLD.is_open AND OLD.open_until > now() THEN RETURN NEW; END IF;       -- elle l'était déjà
  PERFORM 1 FROM clubs WHERE id = NEW.club_id FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM ads WHERE club_id = NEW.club_id AND id <> NEW.id AND is_open AND open_until > now()) >= 20 THEN
    RAISE EXCEPTION '20 annonces ouvertes au plus par club' USING ERRCODE = 'MS020';            -- lu par backend/open-ads.js
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ads_limit_open BEFORE INSERT OR UPDATE ON ads
  FOR EACH ROW EXECUTE FUNCTION limit_open_ads();

-- 9. Les candidatures : le lien entre un joueur et une annonce.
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

-- 10. Les liens envoyés par e-mail : confirmer une adresse, choisir un nouveau mot de passe.
-- Comme pour sessions, la base ne garde que l'empreinte du jeton. Un lien qui a servi est effacé.
CREATE TABLE tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    VARCHAR(10) NOT NULL CHECK (purpose IN ('verify', 'reset')),  -- verify : confirmer ; reset : mot de passe
  email      VARCHAR(255),                         -- verify : l'adresse à qui le lien a été envoyé
  expires_at TIMESTAMPTZ NOT NULL
);

-- Les candidatures sans celles des joueurs bloqués : ce que voit un club.
CREATE VIEW visible_applications AS
SELECT applications.id, applications.ad_id, applications.player_id, applications.message,
       applications.status, applications.created_at
FROM applications
JOIN players ON players.id = applications.player_id
JOIN users   ON users.id = players.user_id
WHERE NOT users.is_blocked;

-- 11. Les signalements d'annonces, à lire par un admin.
CREATE TABLE reports (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ad_id      INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- qui a signalé
  reason     VARCHAR(10) NOT NULL CHECK (reason IN ('fake', 'abusive', 'scam', 'other')),
  details    VARCHAR(1000) NOT NULL DEFAULT '',
  is_handled BOOLEAN NOT NULL DEFAULT false,       -- true = un admin s'en est occupé
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ad_id, user_id)                          -- un seul signalement par personne et par annonce
);

-- Quand un compte est supprimé (par la personne, ou pour inactivité), ses signalements restent pour les admins :
-- motif, date et annonce. Mais « user_id » devient vide (ON DELETE SET NULL, plus haut), et le commentaire aussi,
-- car il peut contenir un nom ou un téléphone.
-- Le déclencheur agit juste avant chaque suppression dans users : aucune façon de supprimer un compte ne peut l'oublier.
CREATE FUNCTION forget_report_details() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE reports SET details = '' WHERE user_id = OLD.id;   -- OLD : le compte en train d'être supprimé
  RETURN OLD;
END;
$$;
CREATE TRIGGER users_forget_report_details BEFORE DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION forget_report_details();

-- 12. Les essais récents, pour arrêter ceux qui insistent trop (voir backend/limits.js).
-- « key_hash » est une empreinte : on ne peut pas y lire l'adresse IP, l'e-mail ou le compte.
CREATE TABLE attempts (
  key_hash   TEXT PRIMARY KEY,
  count      INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL                  -- la ligne ne compte plus après cette date, puis elle est effacée
);

-- Un index accélère les recherches sur une colonne, comme l'index d'un livre.
CREATE INDEX ads_club_idx ON ads(club_id);
CREATE INDEX ads_position_idx ON ads(sport_code, position_code);
CREATE INDEX applications_player_idx ON applications(player_id);
CREATE INDEX sessions_user_idx ON sessions(user_id);
CREATE INDEX tokens_user_idx ON tokens(user_id);
CREATE INDEX attempts_expires_idx ON attempts(expires_at);

-- Le catalogue. Pour ajouter un sport : une ligne dans sports, ses postes, ses divisions,
-- puis le dessin de son terrain dans frontend/js/courts.js et ses couleurs dans base.css.
INSERT INTO sports (code, label, sort_order) VALUES
  ('football', 'Football', 1),
  ('basket',   'Basket',   2),
  ('volley',   'Volley',   3),
  ('handball', 'Handball', 4);

INSERT INTO positions (sport_code, code, label, sort_order) VALUES
  ('football', 'GB', 'Gardien', 1),
  ('football', 'DC', 'Défenseur central', 2),
  ('football', 'DD', 'Latéral droit', 3),
  ('football', 'DG', 'Latéral gauche', 4),
  ('football', 'PD', 'Piston droit', 5),
  ('football', 'PG', 'Piston gauche', 6),
  ('football', 'MDC', 'Milieu défensif', 7),
  ('football', 'MC', 'Milieu central', 8),
  ('football', 'MD', 'Milieu droit', 9),
  ('football', 'MG', 'Milieu gauche', 10),
  ('football', 'MOC', 'Milieu offensif', 11),
  ('football', 'AD', 'Ailier droit', 12),
  ('football', 'AG', 'Ailier gauche', 13),
  ('football', 'BU', 'Buteur', 14),
  ('basket', 'MJ', 'Meneur', 1),
  ('basket', 'AR', 'Arrière', 2),
  ('basket', 'AI', 'Ailier', 3),
  ('basket', 'AF', 'Ailier fort', 4),
  ('basket', 'PV', 'Pivot', 5),
  ('volley', 'PA', 'Passeur', 1),
  ('volley', 'PO', 'Pointu', 2),
  ('volley', 'RA', 'Réceptionneur-attaquant', 3),
  ('volley', 'CE', 'Central', 4),
  ('volley', 'LI', 'Libéro', 5),
  ('handball', 'GB', 'Gardien', 1),
  ('handball', 'AG', 'Ailier gauche', 2),
  ('handball', 'ARG', 'Arrière gauche', 3),
  ('handball', 'DC', 'Demi-centre', 4),
  ('handball', 'ARD', 'Arrière droit', 5),
  ('handball', 'AD', 'Ailier droit', 6),
  ('handball', 'PV', 'Pivot', 7);

-- Les noms varient selon les ligues et les départements : à ajuster si besoin.
INSERT INTO divisions (sport_code, code, label, sort_order) VALUES
  ('football', 'N1', 'National 1', 1),
  ('football', 'N2', 'National 2', 2),
  ('football', 'N3', 'National 3', 3),
  ('football', 'R1', 'Régional 1', 4),
  ('football', 'R2', 'Régional 2', 5),
  ('football', 'R3', 'Régional 3', 6),
  ('football', 'D1', 'Départemental 1', 7),
  ('football', 'D2', 'Départemental 2', 8),
  ('football', 'D3', 'Départemental 3', 9),
  ('football', 'D4', 'Départemental 4', 10),
  ('football', 'D5', 'Départemental 5', 11),
  ('football', 'D6', 'Départemental 6', 12),
  ('football', 'D7', 'Départemental 7', 13),
  ('football', 'D8', 'Départemental 8', 14),
  ('basket', 'N2', 'Nationale 2', 1),
  ('basket', 'N3', 'Nationale 3', 2),
  ('basket', 'PN', 'Pré-nationale', 3),
  ('basket', 'R2', 'Régionale 2', 4),
  ('basket', 'R3', 'Régionale 3', 5),
  ('basket', 'D1', 'Départementale 1', 6),
  ('basket', 'D2', 'Départementale 2', 7),
  ('basket', 'D3', 'Départementale 3', 8),
  ('basket', 'D4', 'Départementale 4', 9),
  ('volley', 'N2', 'Nationale 2', 1),
  ('volley', 'N3', 'Nationale 3', 2),
  ('volley', 'PN', 'Pré-nationale', 3),
  ('volley', 'R1', 'Régionale 1', 4),
  ('volley', 'R2', 'Régionale 2', 5),
  ('volley', 'D1', 'Départementale 1', 6),
  ('handball', 'N1', 'Nationale 1', 1),
  ('handball', 'N2', 'Nationale 2', 2),
  ('handball', 'N3', 'Nationale 3', 3),
  ('handball', 'PN', 'Pré-nationale', 4),
  ('handball', 'EXC', 'Excellence', 5),
  ('handball', 'HON', 'Honneur', 6),
  ('handball', 'D1', 'Départementale 1', 7),
  ('handball', 'D2', 'Départementale 2', 8),
  ('handball', 'D3', 'Départementale 3', 9);

COMMIT;
