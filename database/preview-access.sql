-- Réservé au nouveau projet de démo. Exécuter avec son propriétaire après 015.
-- Le rôle de connexion est un rôle Neon sans administration, créé avec
-- lecture du seul schéma vide preview_scope. Ne pas ajouter aux migrations.
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'mercasport_chat_test' OR current_user <> 'mercasport_chat_owner'
    OR EXISTS (SELECT 1 FROM public.users WHERE email NOT LIKE '%@mercasport.example' OR role='admin')
    OR pg_has_role('mercasport_chat_app','neon_superuser','member')
  THEN RAISE EXCEPTION 'Base de test ou rôle invalide'; END IF;
END;
$$;

GRANT USAGE ON SCHEMA public, mercasport_v2 TO mercasport_chat_app;
GRANT SELECT ON public.users, public.clubs, public.players, public.sports, public.positions,
  public.divisions, public.sports_cv, public.visible_clubs, public.club_ad_sports,
  public.visible_club_sports, public.visible_applications TO mercasport_chat_app;
GRANT SELECT, INSERT(club_id,sport_code,position_code,division,foot,title,description),
  UPDATE(is_open,open_until) ON public.ads TO mercasport_chat_app;
GRANT SELECT, INSERT(ad_id,player_id,message), UPDATE(status) ON public.applications TO mercasport_chat_app;
GRANT INSERT(ad_id,user_id,reason,details) ON public.reports TO mercasport_chat_app;
GRANT UPDATE(email_alerts) ON public.users TO mercasport_chat_app;

SET LOCAL search_path = mercasport_v2, pg_catalog;
GRANT SELECT ON active_team_members, open_team_invitations, position_aliases, recruitment_contacts
  TO mercasport_chat_app;
-- Même les verrous FOR UPDATE et FOR KEY SHARE exigent le droit de mise
-- à jour d'au moins une colonne sur chaque relation verrouillée.
GRANT SELECT(id), UPDATE(last_seen_at) ON accounts TO mercasport_chat_app;
GRANT SELECT(id), UPDATE(description) ON clubs TO mercasport_chat_app;
GRANT SELECT, UPDATE(catalog_sport) ON player_profiles TO mercasport_chat_app;
GRANT SELECT, INSERT(club_id,sport_code,name), UPDATE(fff_url) ON teams TO mercasport_chat_app;
GRANT SELECT, INSERT, UPDATE(ended_at) ON team_memberships TO mercasport_chat_app;
GRANT SELECT, INSERT, UPDATE(closed_at) ON team_invitations TO mercasport_chat_app;
GRANT SELECT, INSERT, UPDATE(resolved_at) ON team_requests TO mercasport_chat_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON registration_limits TO mercasport_chat_app;
GRANT SELECT, INSERT, UPDATE ON team_events, event_attendance, lineups, match_scores TO mercasport_chat_app;
GRANT SELECT, INSERT, DELETE ON lineup_entries, match_goals, private_blocks TO mercasport_chat_app;
GRANT SELECT, INSERT, UPDATE(created_at) ON conversations TO mercasport_chat_app;
GRANT SELECT, INSERT, UPDATE(last_read_id) ON conversation_participants TO mercasport_chat_app;
GRANT SELECT, INSERT ON messages TO mercasport_chat_app;
COMMIT;
