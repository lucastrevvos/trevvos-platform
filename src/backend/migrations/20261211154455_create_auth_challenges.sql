
-- migrate:up

CREATE TABLE identity.auth_challenges (
    nonce_hash TEXT PRIMARY KEY,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    expires_at TIMESTAMPTZ NOT NULL,

    consumed_at TIMESTAMPTZ,

    CONSTRAINT chk_auth_challenge_hash
        CHECK (nonce_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT chk_auth_challenge_expiration
        CHECK (expires_at > created_at)
);

CREATE INDEX idx_auth_challenges_expires_at
    ON identity.auth_challenges(expires_at);

-- migrate:down

DROP TABLE identity.auth_challenges;
