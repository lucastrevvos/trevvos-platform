# TC-004 — Inventory V1

One logical stock balance per sellable variant and tenant. Initial balance zero; no stock is stored in the catalog. Integer physical units, no negative inventory or integer overflow. Manual receipts and issues only; reservations, warehouses, adjustments with reasons, order integration, audit retention and reconciliation are follow-ups.

Routes: /commerce/organizations/:organizationId/inventory/:variantId
- GET: current quantity, including zero for an existing variant without movements.
- GET /movements: last 100 movements, newest first.
- POST /movements: {eventId: UUID, direction: in|out, quantity: positive integer}; 200 with movement and historical balanceAfter. Client must reuse the same event ID when retrying. Identical retry by same actor returns original movement; changed payload or actor with same event ID returns 409. Keys scoped to tenant and variant. Failed writes roll back and do not consume keys.
- All require authentication, scoped UUID validation and strict body validation. Owner/admin read/write; member read only; outsider or mismatched variant returns 404, member write 403. Insufficient stock or capacity overflow: 409.

Membership is locked through the existing Commerce authorization inside each transaction. Catalog provides a scoped variant existence query. Stock row creation is conflict-safe, followed by row locking; movement insertion and balance update commit together. Composite foreign keys enforce tenant links. Movement history is append-only through this API, not immutable against privileged database administrators. No update/delete movement routes. Replaying a movement returns its original balanceAfter, not the current stock. No automatic stock deduction from sales yet.

Rollback on disposable PostgreSQL tests structural reversibility; populated movement history or nonzero stock blocks destructive rollback. Never run against shared Neon without deployment approval. E2E maxWorkers=2 after a full-suite worker exit and successful retry at that limit; root cause not proven. Internal Promise.all concurrency tests remain intact.

No changes to shared Identity, KM One business code or deployment. Check open PR overlap, migrations and current main before merging. Next TC-005 Commerce web.
