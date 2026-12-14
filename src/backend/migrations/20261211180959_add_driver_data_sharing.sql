
-- migrate:up

ALTER TABLE public.drivers
    ADD COLUMN data_sharing_authorized_at TIMESTAMPTZ,
    ADD COLUMN disclosure_version TEXT,
    ADD COLUMN data_sharing_revoked_at TIMESTAMPTZ;

ALTER TABLE public.drivers
    ADD CONSTRAINT chk_driver_data_sharing
    CHECK (
        (
            data_sharing_authorized_at IS NULL
            AND disclosure_version IS NULL
            AND data_sharing_revoked_at IS NULL
        )
        OR
        (
            data_sharing_authorized_at IS NOT NULL
            AND disclosure_version IS NOT NULL
            AND (
                data_sharing_revoked_at IS NULL
                OR data_sharing_revoked_at >=
                   data_sharing_authorized_at
            )
        )
    );

-- migrate:down

ALTER TABLE public.drivers
    DROP CONSTRAINT chk_driver_data_sharing;

ALTER TABLE public.drivers
    DROP COLUMN data_sharing_authorized_at,
    DROP COLUMN disclosure_version,
    DROP COLUMN data_sharing_revoked_at;
