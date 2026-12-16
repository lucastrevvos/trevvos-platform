# TC-002 — Commerce membership and permissions

## Scope and policy

Reuse the authenticated Trevvos user ID; never trust user ID, role or organization ID from the body as the caller's identity. No changes to Identity, KM One, AppModule or existing deployment configuration.

| Permission | owner | admin | member |
| --- | --- | --- | --- |
| Read own organization | yes | yes | yes |
| List member UUIDs and roles | yes | yes | no |
| Issue invitations / remove non-owner members | yes | no | no |

Owner is assigned only at organization creation. No owner transfer, arbitrary promotion, self-join, or direct assignment of other users. An admin/member invitation is a bearer capability for whoever receives it: 256-bit random token, stored only as SHA-256 hash, valid for 24 hours, single use, returned only once. The owner shares it out of band with the intended recipient; an authenticated recipient explicitly accepts. Invitations are not email-bound in this internal slice; no email or personal data is exposed. Never log token values or put them in URLs. Before public onboarding: targeted/revocable invitations, quotas/rate limits, auditing, retention, web auth/CSRF review and session revocation policy. Existing Identity access token semantics apply (up to 15 minutes after logout); this PR does not change those semantics.

## HTTP contracts

All routes require bearer authentication and no-store responses on success.
- GET /commerce/organizations/:organizationId: membership-scoped organization detail.
- GET /commerce/organizations/:organizationId/members: owner/admin only, at most 100 records ordered by creation time and user ID.
- POST /commerce/organizations/:organizationId/invitations: owner only, body {role: admin|member}; returns token and expiry, 201.
- POST /commerce/invitations/accept: body {token}; atomically grants membership and consumes invitation; 201. Invalid, expired or used invitation: 404; already member: 409 without consuming token.
- DELETE /commerce/organizations/:organizationId/members/:userId: owner only, removes non-owner membership, 204. Missing/protected target: 404.
- Nonmember accessing an organization: 404; insufficient role within own organization: 403. UUID path validation and strict DTOs. Existing create/list endpoints are retained, and list now includes actual member role.

Permission decisions query and lock the caller's membership inside the same transaction as the protected operation. Invitation acceptance locks the token row; membership unique constraint and transaction prevent duplicate grants or partial consumption. No role claim in JWT. Cross-tenant access is denied by scoped queries. No general catalog permissions implemented yet.

## Migration and release

New additive migration; never edit TC-001 migration. Down migration deliberately refuses to narrow the role constraint if admin/member memberships exist; deleting real memberships is not an acceptable rollback. The empty disposable migration roundtrip is a structural test, not recovery of production data. Use forward fixes/backup strategy for populated databases. No shared database migration or deploy from this PR. Test via guarded isolated Neon database, existing CI and disposable migration CI.

Next TC-003: tenant-scoped catalog with explicit read/write permissions and database uniqueness.
