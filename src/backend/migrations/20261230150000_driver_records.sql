-- migrate:up
CREATE TABLE public.driver_record_streams (
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  stream_id uuid NOT NULL,
  disclosure_version text NOT NULL,
  authorized_at timestamptz,
  revoked_at timestamptz,
  last_seq bigint NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  PRIMARY KEY(driver_id, stream_id),
  CHECK (authorized_at IS NOT NULL OR revoked_at IS NOT NULL)
);

CREATE TABLE public.driver_records (
  driver_id uuid NOT NULL,
  stream_id uuid NOT NULL,
  record_key text NOT NULL CHECK (record_key ~ '^[0-9a-f]{64}$'),
  kind text NOT NULL CHECK (kind IN ('RIDE','DISPLACEMENT','PRIVATE_RIDE','FUEL','EXPENSE')),
  occurred_at timestamptz NOT NULL,
  amount_cents bigint CHECK (amount_cents >= 0),
  details jsonb NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(driver_id, stream_id, record_key),
  FOREIGN KEY(driver_id, stream_id) REFERENCES public.driver_record_streams ON DELETE CASCADE
);
CREATE INDEX driver_records_history ON public.driver_records(driver_id, occurred_at DESC);
REVOKE ALL ON public.driver_records, public.driver_record_streams FROM PUBLIC;

-- migrate:down
DROP TABLE public.driver_records;
DROP TABLE public.driver_record_streams;
