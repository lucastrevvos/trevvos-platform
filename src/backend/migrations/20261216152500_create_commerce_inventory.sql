-- migrate:up
ALTER TABLE commerce.product_variants
    ADD CONSTRAINT uq_commerce_variant_tenant_id UNIQUE (organization_id, id);

CREATE TABLE commerce.inventory_balances (
    organization_id UUID NOT NULL,
    variant_id UUID NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    PRIMARY KEY (organization_id, variant_id),
    FOREIGN KEY (organization_id, variant_id)
        REFERENCES commerce.product_variants (organization_id, id)
);

CREATE TABLE commerce.inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    variant_id UUID NOT NULL,
    event_id UUID NOT NULL,
    actor_user_id UUID NOT NULL REFERENCES identity.users(id),
    direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (organization_id, variant_id)
        REFERENCES commerce.inventory_balances (organization_id, variant_id),
    UNIQUE (organization_id, variant_id, event_id)
);

CREATE INDEX idx_inventory_movements_history
    ON commerce.inventory_movements (organization_id, variant_id, created_at DESC, id DESC);

REVOKE ALL ON commerce.inventory_balances, commerce.inventory_movements FROM PUBLIC;

-- migrate:down
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM commerce.inventory_movements)
       OR EXISTS (SELECT 1 FROM commerce.inventory_balances WHERE quantity <> 0) THEN
        RAISE EXCEPTION 'Inventory contains history or stock; use a forward fix or restore plan';
    END IF;
END $$;

DROP TABLE commerce.inventory_movements;
DROP TABLE commerce.inventory_balances;
ALTER TABLE commerce.product_variants DROP CONSTRAINT uq_commerce_variant_tenant_id;
