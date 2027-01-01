-- Run as trevvos_prod_owner AFTER the migrations and BEFORE the new image.
-- Account deletion
GRANT UPDATE (deleted_at) ON identity.users TO trevvos_prod_app;
GRANT DELETE ON identity.external_identities, identity.refresh_tokens, identity.sessions TO trevvos_prod_app;
GRANT DELETE ON public.drivers, public.collective_offers TO trevvos_prod_app;
-- Flow
GRANT USAGE ON SCHEMA trevvos_todo TO trevvos_prod_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA trevvos_todo TO trevvos_prod_app;
-- Commerce stays read-only: deletion only checks and removes memberships.
GRANT USAGE ON SCHEMA commerce TO trevvos_prod_app;
GRANT SELECT ON commerce.organizations TO trevvos_prod_app;
GRANT SELECT, DELETE, UPDATE (role) ON commerce.organization_members TO trevvos_prod_app;
