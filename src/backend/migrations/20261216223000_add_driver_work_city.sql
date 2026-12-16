-- migrate:up
ALTER TABLE public.drivers
    ADD COLUMN work_city_ibge_code TEXT,
    ADD COLUMN work_city_updated_at TIMESTAMPTZ,
    ADD CONSTRAINT chk_driver_work_city
        CHECK ((work_city_ibge_code IS NULL AND work_city_updated_at IS NULL)
            OR (work_city_ibge_code IS NOT NULL AND work_city_ibge_code ~ '^[0-9]{7}$'
                AND work_city_updated_at IS NOT NULL));

ALTER TABLE public.collective_offers
    ADD COLUMN city_source TEXT,
    ADD CONSTRAINT chk_collective_offer_city_source
        CHECK (city_source IS NULL OR city_source IN ('detected', 'declared')),
    ADD CONSTRAINT chk_collective_offer_v4_city_source
        CHECK (disclosure_version <> '4' OR city_source IS NOT NULL);

-- Preserve legacy provenance as NULL. Never infer or backfill driver cities.

-- migrate:down
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.drivers WHERE work_city_ibge_code IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.collective_offers WHERE city_source IS NOT NULL) THEN
        RAISE EXCEPTION 'Work city or provenance exists; use a forward fix or restore plan';
    END IF;
END $$;
ALTER TABLE public.collective_offers
    DROP CONSTRAINT chk_collective_offer_v4_city_source,
    DROP CONSTRAINT chk_collective_offer_city_source,
    DROP COLUMN city_source;
ALTER TABLE public.drivers
    DROP CONSTRAINT chk_driver_work_city,
    DROP COLUMN work_city_updated_at,
    DROP COLUMN work_city_ibge_code;
