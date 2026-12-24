BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Cette vue exclut les équipes dont le mandat ou la vérification du sport a expiré.
-- Le rôle de responsable est dérivé du mandat, jamais d'un champ du formulaire.
CREATE VIEW active_team_members AS
SELECT t.id AS team_id, t.name, t.club_id, t.sport_code, c.name AS club_name,
       c.user_id AS account_id, 'MANAGER'::text AS role, NULL::bigint AS membership_id,
       c.name AS member_name, cm.approved_at AS started_at
FROM teams t
JOIN public.visible_club_sports c ON c.id=t.club_id AND c.sport_code=lower(t.sport_code)
JOIN club_memberships cm ON cm.club_id=t.club_id AND cm.account_id=c.user_id
WHERE cm.role <> 'RECRUITER' AND cm.approved_at IS NOT NULL AND cm.revoked_at IS NULL
UNION ALL
SELECT t.id,t.name,t.club_id,t.sport_code,c.name,m.account_id,m.role,m.id,
       concat_ws(' ',p.first_name,p.last_name),m.started_at
FROM teams t
JOIN public.visible_club_sports c ON c.id=t.club_id AND c.sport_code=lower(t.sport_code)
JOIN team_memberships m ON m.team_id=t.id AND m.ended_at IS NULL AND m.started_at<=statement_timestamp()
JOIN public.players p ON p.user_id=m.account_id
JOIN public.users u ON u.id=p.user_id AND NOT u.is_blocked AND u.email_verified_at IS NOT NULL;

CREATE TABLE team_invitations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_id bigint NOT NULL REFERENCES teams(id),
  created_by bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  issuer_membership_id bigint,
  recipient_id bigint REFERENCES accounts(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('PLAYER','COACH')),
  token_hash text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  closed_at timestamptz,
  FOREIGN KEY (issuer_membership_id,team_id,created_by) REFERENCES team_memberships(id,team_id,account_id),
  CHECK (num_nonnulls(token_hash,recipient_id)=1),
  CHECK (role='PLAYER' OR (issuer_membership_id IS NULL AND recipient_id IS NOT NULL)),
  CHECK (created_by <> recipient_id)
);
CREATE INDEX team_invites_recipient ON team_invitations (recipient_id) WHERE closed_at IS NULL;
CREATE INDEX team_invites_team ON team_invitations (team_id) WHERE closed_at IS NULL;
CREATE TABLE team_requests (
  invitation_id bigint NOT NULL REFERENCES team_invitations(id) ON DELETE CASCADE,
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  PRIMARY KEY (invitation_id,account_id)
);

-- Le départ de la personne qui a invité rend son ancienne invitation inutilisable.
CREATE VIEW open_team_invitations AS
SELECT i.*, a.name, a.sport_code, a.club_name, a.member_name AS issuer
FROM team_invitations i JOIN active_team_members a
  ON a.team_id=i.team_id AND a.account_id=i.created_by
 AND a.membership_id IS NOT DISTINCT FROM i.issuer_membership_id
WHERE a.role IN ('MANAGER','COACH') AND i.closed_at IS NULL AND i.expires_at>statement_timestamp();

-- Les groupes et les candidatures ont des fils distincts.
-- Un ancien fil d'équipe sans catégorie n'est jamais publié automatiquement.
ALTER TABLE conversations
  ADD COLUMN team_kind text CHECK (team_kind='GROUP'),
  ADD CHECK (team_kind IS NULL OR (team_id IS NOT NULL AND application_id IS NULL)),
  ADD UNIQUE (id,team_id);
CREATE UNIQUE INDEX team_group_unique ON conversations (team_id) WHERE team_kind='GROUP';

ALTER TABLE conversation_participants ADD COLUMN last_read_id bigint NOT NULL DEFAULT 0;
ALTER TABLE messages
  ADD COLUMN kind text NOT NULL DEFAULT 'TEXT' CHECK (kind IN ('TEXT','CALENDAR','EVENT','LINEUP','SCORE')),
  ADD COLUMN event_id bigint,
  ADD COLUMN team_id bigint,
  ADD COLUMN reply_to bigint,
  ADD COLUMN client_id uuid,
  ADD UNIQUE (id,conversation_id),
  ADD UNIQUE (conversation_id,sender_account_id,client_id),
  ADD FOREIGN KEY (reply_to,conversation_id) REFERENCES messages(id,conversation_id),
  ADD FOREIGN KEY (conversation_id,team_id) REFERENCES conversations(id,team_id),
  ADD FOREIGN KEY (event_id,team_id) REFERENCES team_events(id,team_id),
  ADD CHECK (CASE WHEN kind='TEXT' THEN event_id IS NULL
                  WHEN kind='CALENDAR' THEN event_id IS NULL AND team_id IS NOT NULL
                  ELSE event_id IS NOT NULL AND team_id IS NOT NULL END);
CREATE INDEX messages_replies_idx ON messages (reply_to) WHERE reply_to IS NOT NULL;
CREATE TABLE private_blocks (
  blocker bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker,blocked),
  CHECK (blocker <> blocked)
);
CREATE INDEX private_blocks_received ON private_blocks (blocked,blocker);

-- Une ligne par destinataire possible. Une réattribution du compte de club
-- n'ouvre jamais les messages déjà échangés avec son ancien représentant.
CREATE VIEW recruitment_contacts AS
SELECT a.id AS application_id, ad.sport_code, ad.title, pair.account_id, pair.peer_id, pair.name,
       chat.id AS conversation_id
FROM public.applications a JOIN public.players p ON p.id=a.player_id
JOIN public.users u ON u.id=p.user_id AND NOT u.is_blocked
JOIN public.ads ad ON ad.id=a.ad_id
JOIN public.visible_club_sports club ON club.id=ad.club_id AND club.sport_code=ad.sport_code
CROSS JOIN LATERAL (VALUES
    (p.user_id,club.user_id,club.name),
    (club.user_id,p.user_id,concat_ws(' ',p.first_name,p.last_name))
) pair(account_id,peer_id,name)
LEFT JOIN conversations chat ON chat.site_application_id=a.id
WHERE a.status='accepted' AND NOT ad.closed_by_admin AND (chat.id IS NULL OR (
    SELECT count(*)=2 AND bool_and(cp.account_id IN (pair.account_id,pair.peer_id))
    FROM conversation_participants cp WHERE cp.conversation_id=chat.id
));

COMMIT;
