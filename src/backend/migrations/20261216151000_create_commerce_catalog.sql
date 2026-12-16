-- migrate:up

CREATE TABLE commerce.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES commerce.organizations(id),
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160 AND name = btrim(name)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, id)
);

CREATE TABLE commerce.product_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    product_id UUID NOT NULL,
    sku TEXT NOT NULL CHECK (sku ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$'),
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120 AND name = btrim(name)),
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_variant_product_tenant FOREIGN KEY (organization_id, product_id)
        REFERENCES commerce.products (organization_id, id),
    CONSTRAINT uq_commerce_variant_tenant_sku UNIQUE (organization_id, sku)
);

CREATE INDEX idx_commerce_products_list
    ON commerce.products (organization_id, created_at DESC, id DESC);
CREATE INDEX idx_commerce_variants_product
    ON commerce.product_variants (organization_id, product_id, created_at, id);

REVOKE ALL ON commerce.products, commerce.product_variants FROM PUBLIC;

-- migrate:down

-- Never silently discard a populated catalog.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM commerce.products)
       OR EXISTS (SELECT 1 FROM commerce.product_variants) THEN
        RAISE EXCEPTION 'Catalog contains data; use a forward fix or restore plan';
    END IF;
END $$;

DROP TABLE commerce.product_variants;
DROP TABLE commerce.products;
