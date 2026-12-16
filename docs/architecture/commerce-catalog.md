# TC-003 — Catalog V1

Product describes the internal commercial item; a variant is a sellable SKU with an internal base price. A marketplace listing and stock balance are separate future concepts. Each product is created with one variant atomically. Additional variants can be added. SKU canonical form is trimmed uppercase ASCII, 1–64 characters, first alphanumeric and then alphanumeric/dot/underscore/hyphen. Unique across variants within one organization, reusable in another. Price is integer BRL cents (0 to 2147483647); no floating-point amount or implicit currency conversion.

Permissions: owner/admin read and write catalog, member read only. Every catalog operation uses the existing membership authorization in the same transaction, locking membership until completion. All queries scope organization_id, product links use a composite tenant FK, SKU collisions return 409 (including concurrent writes). No cross-tenant product discovery: 404 for outsider or unknown/scoped-out product, 403 for member write. Strict body and UUID validation. No client-supplied tenant/owner identifiers or currency overrides in the payload.

Routes under /commerce/organizations/:organizationId/products:
- POST: {name, variant:{sku,name,priceCents}}; 201, product with initial variants.
- GET: most recent 100 product summaries (no variant array).
- GET /:productId: product detail and oldest 100 variants.
- POST /:productId/variants: {sku,name,priceCents}; 201.
- PATCH /:productId/variants/:variantId/price: {priceCents}; 200.

All require authentication; successful responses no-store. Pagination, product editing/archival, GTIN, category, images, stock, multiple currencies, marketplace listing and public onboarding hardening are follow-ups. No stock quantities stored in catalog. No deletion APIs in this slice. Bound list sizes are not a complete pagination solution. No shared database migration or deployment authorized. Migration rollback refuses to delete a populated catalog; disposable CI roundtrip verifies empty schema only.

Validate lint/typecheck/unit/build, disposable migration CI and guarded Neon E2E including KM One regression. Coordinate with active branches and use latest main before merge.
