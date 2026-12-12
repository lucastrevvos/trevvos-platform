-- migrate:up

CREATE SCHEMA identity;

CREATE TABLE identity.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT,
    display_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE identity.external_identities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES identity.users(id),
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_external_identity
        UNIQUE (issuer, subject)
);

CREATE INDEX idx_external_identities_user_id
    ON identity.external_identities(user_id);

CREATE TABLE identity.sessions(
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES identity.users(id),
    refresh_token_hash TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,

    CONSTRAINT chk_session_expiration
        CHECK (expires_at > created_at)
);

CREATE INDEX idx_sessions_user_id
    ON identity.sessions(user_id);

-- migrate:down

DROP TABLE identity.sessions;
DROP TABLE identity.external_identities;
DROP TABLE identity.users;
DROP SCHEMA identity;
