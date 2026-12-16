# Trevvos Commerce — TC-001

## Decision (2026-12-16)
The owner approved Commerce as a domain inside the existing Trevvos modular monolith, with repository-led delivery (branches, PRs, CI and owner acceptance), superseding the separate scaffold and manual-only Commerce workflow. Keep KM One contracts, existing identity, pg/dbmate, tests and Azure deployment. AWS remains a future isolated learning environment, not a second production dependency. This document supplements historical ADR 0008 for Commerce; it does not rewrite history or authorize changes to KM One.

## First vertical slice
- Reuse IdentityModule and AuthenticationGuard; authentication does not imply Commerce membership or driver registration.
- New schema commerce: organizations and organization_members. Creation atomically assigns the authenticated user as owner; the request cannot supply user ID, role or organization ID. List only memberships for that authenticated user, maximum 100 ordered newest first; pagination is a follow-up.
- POST /commerce/organizations: name trimmed, 1–120 characters, unknown fields rejected, 201 on success. GET /commerce/organizations: 200 list. Both require bearer authentication and no-store. Organization names are not globally unique. Repeated POST creates distinct organizations; idempotency and creation quotas are pending before public onboarding.
- Foreign key to identity.users is a documented cross-domain reference, not permission to query Identity internals. No data from drivers/offers used.
- Future Catalog/Inventory/Orders/Channels must enforce tenant membership and operation permission server-side, and tenant-scoped database constraints. No shared business tables across domains.
- No invitations, member mutation, billing, real marketplace integrations or AWS provisioning in TC-001.

## Gates
Run build, typecheck, lint, unit tests and existing plus new E2E tests with the guarded isolated test database and migration. Validate rollback in a disposable database before deployment. Do not migrate the shared development/production database or deploy from this PR. Before public exposure, define onboarding eligibility/quotas, browser authentication/CSRF policy as applicable, audit and operational limits; current mobile identity does not by itself establish web login.

## Next slices
TC-002 membership and authorization policies; TC-003 catalog and tenant-scoped SKU uniqueness; TC-004 stock movements and constraints; TC-005 Commerce web and controlled publication on Azure; TC-006 integration engine and official channel sandbox; TC-007 orders/analytics; TC-008 conversations; TC-009 agents. AWS learning remains separate. No mastery is inferred from delegated implementation.
