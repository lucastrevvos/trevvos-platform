
-- migrate:up

CREATE TABLE identity.refresh_tokens (
    token_hash TEXT PRIMARY KEY,
    session_id UUID NOT NULL
        REFERENCES identity.sessions(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    consumed_at TIMESTAMPTZ,

    CONSTRAINT chk_refresh_token_hash
        CHECK (token_hash ~ '^[a-f0-9]{64}$')
);

INSERT INTO identity.refresh_tokens (
    token_hash,
    session_id,
    created_at
)
SELECT
    refresh_token_hash,
    id,
    created_at
FROM identity.sessions;

CREATE INDEX idx_refresh_tokens_session_id
    ON identity.refresh_tokens(session_id);

CREATE UNIQUE INDEX uq_refresh_tokens_active_session
    ON identity.refresh_tokens(session_id)
    WHERE consumed_at IS NULL;

ALTER TABLE identity.sessions
    DROP COLUMN refresh_token_hash;

-- migrate:down

ALTER TABLE identity.sessions
    ADD COLUMN refresh_token_hash TEXT;

UPDATE identity.sessions s
SET refresh_token_hash = rt.token_hash
FROM identity.refresh_tokens rt
WHERE rt.session_id = s.id
  AND rt.consumed_at IS NULL;

ALTER TABLE identity.sessions
    ALTER COLUMN refresh_token_hash SET NOT NULL;

ALTER TABLE identity.sessions
    ADD UNIQUE (refresh_token_hash);

DROP TABLE identity.refresh_tokens;
