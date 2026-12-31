-- migrate:up
CREATE SCHEMA kmone_admin;
REVOKE ALL ON SCHEMA kmone_admin FROM PUBLIC;
CREATE TABLE kmone_admin.support_access (
  ticket text PRIMARY KEY CHECK (ticket ~ '^KM-[0-9]{1,12}$'),
  operator_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > approved_at AND expires_at <= approved_at + interval '1 hour')
);
-- No names, search strings, tokens, record values or notes in the audit log.
CREATE TABLE kmone_admin.audit (
  logged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('overview','drivers','profile','finance')),
  driver_id uuid,
  ticket text,
  allowed boolean NOT NULL
);
CREATE INDEX kmone_admin_audit_time ON kmone_admin.audit(logged_at);
REVOKE ALL ON ALL TABLES IN SCHEMA kmone_admin FROM PUBLIC;
-- Runtime grants are applied by the schema owner, separately per environment.

-- migrate:down
DO $guard$
BEGIN
  IF EXISTS (SELECT FROM kmone_admin.audit) OR EXISTS (SELECT FROM kmone_admin.support_access)
  THEN RAISE EXCEPTION 'Disable admin access and preserve audit history before rollback'; END IF;
END
$guard$;
DROP TABLE kmone_admin.audit, kmone_admin.support_access;
DROP SCHEMA kmone_admin;
