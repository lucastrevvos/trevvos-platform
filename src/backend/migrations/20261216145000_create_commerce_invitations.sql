-- migrate:up

ALTER TABLE commerce.organization_members
    DROP CONSTRAINT chk_organization_member_role,
    ADD CONSTRAINT chk_organization_member_role
        CHECK (role IN ('owner', 'admin', 'member'));

CREATE TABLE commerce.organization_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES commerce.organizations(id),
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    CHECK (expires_at > created_at)
);

CREATE INDEX idx_organization_invitations_org
    ON commerce.organization_invitations (organization_id);

REVOKE ALL ON commerce.organization_invitations FROM PUBLIC;

-- migrate:down

-- Fail closed if non-owner memberships exist; do not silently delete access.
ALTER TABLE commerce.organization_members
    DROP CONSTRAINT chk_organization_member_role,
    ADD CONSTRAINT chk_organization_member_role CHECK (role IN ('owner'));

DROP TABLE commerce.organization_invitations;
