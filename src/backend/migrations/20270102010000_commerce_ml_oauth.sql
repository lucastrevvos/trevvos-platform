-- migrate:up
CREATE TABLE commerce.ml_oauth_attempts (
  state_hash bytea PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES commerce.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  session_id uuid NOT NULL,
  receipt_hash bytea UNIQUE,
  code_box bytea,
  verifier_box bytea NOT NULL,
  expires_at timestamptz NOT NULL,
  UNIQUE (organization_id, user_id, session_id),
  -- A pending attempt ends with the membership, including account deletion.
  FOREIGN KEY (organization_id, user_id)
    REFERENCES commerce.organization_members (organization_id, user_id) ON DELETE CASCADE
);
CREATE INDEX ml_attempt_expiry ON commerce.ml_oauth_attempts (expires_at);

CREATE TABLE commerce.ml_connections (
  organization_id uuid PRIMARY KEY REFERENCES commerce.organizations(id),
  seller_id text NOT NULL UNIQUE,
  -- No foreign key: the connection belongs to the organization and outlives this member.
  connected_by uuid NOT NULL,
  connected_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  credentials_box bytea NOT NULL
);
REVOKE ALL ON commerce.ml_connections, commerce.ml_oauth_attempts FROM PUBLIC;

-- migrate:down
DO $$
BEGIN
  LOCK TABLE commerce.ml_connections IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM commerce.ml_connections) THEN
    RAISE EXCEPTION 'Cannot discard active Mercado Livre connections';
  END IF;
END $$;
DROP TABLE commerce.ml_connections;
DROP TABLE commerce.ml_oauth_attempts;
