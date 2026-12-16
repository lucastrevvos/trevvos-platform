-- migrate:up

CREATE TABLE public.collective_offers (
    driver_id UUID NOT NULL REFERENCES public.drivers(id),
    event_id UUID NOT NULL,
    authorization_at TIMESTAMPTZ NOT NULL,
    disclosure_version TEXT NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    platform TEXT NOT NULL CHECK (platform IN ('UBER', '99', 'INDRIVE')),
    city_ibge_code TEXT NOT NULL CHECK (city_ibge_code ~ '^[0-9]{7}$'),
    fare_cents INTEGER NOT NULL CHECK (fare_cents BETWEEN 1 AND 1000000),
    pickup_distance_m INTEGER CHECK (pickup_distance_m BETWEEN 0 AND 1000000),
    trip_distance_m INTEGER CHECK (trip_distance_m BETWEEN 0 AND 1000000),
    pickup_duration_s INTEGER CHECK (pickup_duration_s BETWEEN 0 AND 86400),
    trip_duration_s INTEGER CHECK (trip_duration_s BETWEEN 0 AND 86400),
    pickup_distance_source TEXT CHECK (pickup_distance_source IN ('reported', 'estimated')),
    trip_distance_source TEXT CHECK (trip_distance_source IN ('reported', 'estimated')),
    pickup_duration_source TEXT CHECK (pickup_duration_source IN ('reported', 'estimated')),
    trip_duration_source TEXT CHECK (trip_duration_source IN ('reported', 'estimated')),
    payload_hash TEXT NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
    PRIMARY KEY (driver_id, event_id),
    CHECK (observed_at >= authorization_at),
    CHECK ((pickup_distance_m IS NULL) = (pickup_distance_source IS NULL)),
    CHECK ((trip_distance_m IS NULL) = (trip_distance_source IS NULL)),
    CHECK ((pickup_duration_s IS NULL) = (pickup_duration_source IS NULL)),
    CHECK ((trip_duration_s IS NULL) = (trip_duration_source IS NULL))
);

CREATE INDEX idx_collective_offers_city_observed
    ON public.collective_offers (city_ibge_code, observed_at DESC);

-- migrate:down

DROP TABLE public.collective_offers;
