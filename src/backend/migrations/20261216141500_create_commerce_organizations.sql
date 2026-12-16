-- migrate:up

CREATE SCHEMA commerce;

CREATE TABLE commerce.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_organization_name CHECK (
        char_length(name) BETWEEN 1 AND 120 AND name = btrim(name)
    )
);

CREATE TABLE commerce.organization_members (
    organization_id UUID NOT NULL REFERENCES commerce.organizations(id),
    user_id UUID NOT NULL REFERENCES identity.users(id),
    role TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (organization_id, user_id),
    CONSTRAINT chk_organization_member_role CHECK (role IN ('owner'))
);

CREATE INDEX idx_organization_members_user
    ON commerce.organization_members (user_id, organization_id);

REVOKE ALL ON SCHEMA commerce FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA commerce FROM PUBLIC;

-- migrate:down

DROP TABLE commerce.organization_members;
DROP TABLE commerce.organizations;
DROP SCHEMA commerce;
