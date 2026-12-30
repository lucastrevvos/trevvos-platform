-- migrate:up
ALTER TABLE public.driver_record_streams
  ADD COLUMN control_seq bigint NOT NULL DEFAULT 0 CHECK (control_seq >= 0),
  ADD COLUMN paused boolean NOT NULL DEFAULT false,
  ADD COLUMN market_since timestamptz,
  ADD COLUMN market_version smallint,
  ADD COLUMN market_revoked_at timestamptz,
  ADD COLUMN erase_request uuid,
  ADD CONSTRAINT record_market_permission CHECK (
    market_since IS NULL OR (market_version IS NOT DISTINCT FROM 1 AND revoked_at IS NULL AND market_revoked_at IS NULL)
  );
CREATE UNIQUE INDEX driver_record_erase_request ON public.driver_record_streams(driver_id,erase_request)
  WHERE erase_request IS NOT NULL;
ALTER TABLE public.driver_records ADD COLUMN market_city text;

-- No driver or stream keys in the dashboard relation. Closed periods are never republished.
CREATE TABLE public.record_market_periods (
  month_start date PRIMARY KEY,
  closed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.record_market_monthly (
  month_start date REFERENCES public.record_market_periods,
  city_ibge text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('UBER','NINETY_NINE')),
  median_driver_fare_brl bigint NOT NULL,
  PRIMARY KEY(month_start,city_ibge,platform)
);
REVOKE ALL ON public.record_market_monthly,public.record_market_periods FROM PUBLIC;

-- One reviewed close per calendar month (America/Sao_Paulo). No caller-provided cohort.
CREATE FUNCTION public.close_record_market_month(p_month date) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  starts timestamptz := p_month::timestamp AT TIME ZONE 'America/Sao_Paulo';
  ends timestamptz := (p_month + interval '1 month') AT TIME ZONE 'America/Sao_Paulo';
BEGIN
  IF p_month IS NULL OR extract(day FROM p_month) <> 1 OR ends > now() THEN
    RAISE EXCEPTION 'Only a completed calendar month can be closed';
  END IF;
  INSERT INTO public.record_market_periods(month_start) VALUES (p_month);
  WITH per_driver AS (
    SELECT r.driver_id, r.market_city, r.details->>'platform' AS platform,
           avg(r.amount_cents) / 100 AS fare
    FROM public.driver_records r
    JOIN public.driver_record_streams s USING (driver_id,stream_id)
    WHERE s.revoked_at IS NULL AND s.market_version=1 AND s.market_since IS NOT NULL
      AND r.occurred_at >= s.market_since AND r.occurred_at >= starts AND r.occurred_at < ends
      AND r.market_city IS NOT NULL AND r.kind='RIDE' AND r.amount_cents > 0
      AND r.details->>'platform' IN ('UBER','NINETY_NINE')
    GROUP BY r.driver_id, r.market_city, r.details->>'platform'
  )
  INSERT INTO public.record_market_monthly(month_start,city_ibge,platform,median_driver_fare_brl)
  SELECT p_month, market_city, platform,
         round((percentile_cont(0.5) WITHIN GROUP (ORDER BY fare))::numeric)::bigint
  FROM per_driver GROUP BY market_city,platform HAVING count(*) >= 20;
END;
$$;
REVOKE ALL ON FUNCTION public.close_record_market_month(date) FROM PUBLIC;

-- migrate:down
DROP FUNCTION public.close_record_market_month(date);
DROP TABLE public.record_market_monthly;
DROP TABLE public.record_market_periods;
ALTER TABLE public.driver_records DROP COLUMN market_city;
ALTER TABLE public.driver_record_streams DROP CONSTRAINT record_market_permission,
  DROP COLUMN control_seq, DROP COLUMN paused, DROP COLUMN market_since,
  DROP COLUMN market_version, DROP COLUMN market_revoked_at, DROP COLUMN erase_request;
