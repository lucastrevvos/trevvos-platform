-- migrate:up
-- A deleted account keeps only its UUID and dates, so Commerce stock history stays valid.
ALTER TABLE identity.users
  ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT chk_deleted_user_has_no_personal_data
    CHECK (deleted_at IS NULL OR (email IS NULL AND display_name IS NULL));

-- Access tokens stay valid for up to 15 minutes after deletion, and KM One and Commerce
-- do not check the session. Enforce here, where the row lock also closes the race.
CREATE FUNCTION identity.reject_deleted_user() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  deleted timestamptz;
BEGIN
  -- Waits for a deletion in progress (FOR UPDATE) and then reads its committed result.
  SELECT deleted_at INTO deleted FROM identity.users WHERE id = NEW.user_id FOR KEY SHARE;
  IF deleted IS NOT NULL THEN
    RAISE EXCEPTION 'Trevvos account deleted' USING ERRCODE = 'TV410';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER reject_deleted_user BEFORE INSERT ON identity.sessions
  FOR EACH ROW EXECUTE FUNCTION identity.reject_deleted_user();
CREATE TRIGGER reject_deleted_user BEFORE INSERT ON identity.external_identities
  FOR EACH ROW EXECUTE FUNCTION identity.reject_deleted_user();
CREATE TRIGGER reject_deleted_user BEFORE INSERT ON public.drivers
  FOR EACH ROW EXECUTE FUNCTION identity.reject_deleted_user();
CREATE TRIGGER reject_deleted_user BEFORE INSERT ON commerce.organization_members
  FOR EACH ROW EXECUTE FUNCTION identity.reject_deleted_user();
-- migrate:down
LOCK TABLE identity.users IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM identity.users WHERE deleted_at IS NOT NULL) THEN
   RAISE EXCEPTION 'Deleted accounts must stay blocked; use a forward fix';
 END IF;
END $$;
DROP TRIGGER reject_deleted_user ON commerce.organization_members;
DROP TRIGGER reject_deleted_user ON public.drivers;
DROP TRIGGER reject_deleted_user ON identity.external_identities;
DROP TRIGGER reject_deleted_user ON identity.sessions;
DROP FUNCTION identity.reject_deleted_user();
ALTER TABLE identity.users
  DROP CONSTRAINT chk_deleted_user_has_no_personal_data,
  DROP COLUMN deleted_at;
