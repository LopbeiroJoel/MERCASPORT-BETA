-- Les candidatures du site et celles de mercasport_v2 ont deux séries d'id.
-- Ne jamais rattacher une discussion de l'une à une candidature de l'autre.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

ALTER TABLE conversations
    ADD COLUMN site_application_id integer UNIQUE REFERENCES public.applications(id) ON DELETE CASCADE,
    ADD CONSTRAINT conversation_single_origin CHECK (
        site_application_id IS NULL OR (application_id IS NULL AND team_id IS NULL)
    );

-- L'ordre des messages et les curseurs s'appuient sur leur identifiant.
CREATE INDEX messages_conversation_id_idx ON messages (conversation_id, id);

-- La clé des participants vers accounts protège aussi les discussions d'équipe.
-- Avant de supprimer un compte, effacer uniquement ses échanges joueur-club
-- du site. La suppression d'une discussion emporte ses participants et messages.
CREATE FUNCTION remove_site_conversations() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, mercasport_v2, pg_temp AS $$
BEGIN
    DELETE FROM conversations c USING conversation_participants p
    WHERE c.site_application_id IS NOT NULL AND p.conversation_id = c.id AND p.account_id = OLD.id;
    RETURN OLD;
END;
$$;
CREATE TRIGGER remove_site_conversations BEFORE DELETE ON accounts
    FOR EACH ROW EXECUTE FUNCTION remove_site_conversations();

COMMIT;
