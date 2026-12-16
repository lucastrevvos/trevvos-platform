-- migrate:up

CREATE OR REPLACE VIEW public.collective_market_daily AS
WITH bounds AS (
    SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS today
), offers AS (
    SELECT (o.observed_at AT TIME ZONE 'America/Sao_Paulo')::date AS local_day,
           o.city_ibge_code, o.platform, COALESCE(o.city_source, 'legacy') AS city_source, o.driver_id, o.fare_cents,
           CASE WHEN o.pickup_distance_source = 'reported'
                     AND o.trip_distance_source = 'reported'
                     AND o.pickup_distance_m + o.trip_distance_m > 0
                THEN o.fare_cents * 10.0 / (o.pickup_distance_m + o.trip_distance_m)
           END AS brl_per_km,
           CASE WHEN o.pickup_distance_source = 'reported'
                     AND o.trip_distance_source = 'reported'
                     AND o.pickup_distance_m + o.trip_distance_m > 0
                THEN 100.0 * o.pickup_distance_m / (o.pickup_distance_m + o.trip_distance_m)
           END AS pickup_share_pct
    FROM public.collective_offers o CROSS JOIN bounds b
    WHERE o.observed_at >= ((b.today - 30)::timestamp AT TIME ZONE 'America/Sao_Paulo')
      AND o.observed_at < (b.today::timestamp AT TIME ZONE 'America/Sao_Paulo')
), contributions AS (
    SELECT local_day, city_ibge_code, platform, city_source, driver_id,
           count(*) AS offers_per_driver,
           count(brl_per_km) AS complete_per_driver
    FROM offers
    GROUP BY local_day, city_ibge_code, platform, city_source, driver_id
), coverage AS (
    SELECT local_day, city_ibge_code, platform, city_source,
           count(*) AS driver_count, sum(offers_per_driver) AS offer_count,
           max(offers_per_driver) AS max_driver_offers,
           count(*) FILTER (WHERE complete_per_driver > 0) AS complete_driver_count,
           sum(complete_per_driver) AS complete_count,
           max(complete_per_driver) AS max_driver_complete
    FROM contributions
    GROUP BY local_day, city_ibge_code, platform, city_source
), aggregates AS (
    SELECT local_day, city_ibge_code, platform, city_source,
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY fare_cents))::numeric / 100, 2) AS median_fare_brl,
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY brl_per_km))::numeric, 2) AS median_brl_per_km,
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY pickup_share_pct))::numeric, 1) AS median_pickup_share_pct
    FROM offers
    GROUP BY local_day, city_ibge_code, platform, city_source
)
SELECT c.local_day, c.city_ibge_code, c.platform,
       c.driver_count, c.offer_count::bigint AS offer_count,
       a.median_fare_brl,
       CASE WHEN c.complete_driver_count >= 5 AND c.complete_count >= 20
                  AND c.max_driver_complete * 5 <= c.complete_count * 2
            THEN c.complete_count::bigint END AS reported_distance_offer_count,
       CASE WHEN c.complete_driver_count >= 5 AND c.complete_count >= 20
                  AND c.max_driver_complete * 5 <= c.complete_count * 2
            THEN a.median_brl_per_km END AS median_brl_per_km,
       CASE WHEN c.complete_driver_count >= 5 AND c.complete_count >= 20
                  AND c.max_driver_complete * 5 <= c.complete_count * 2
            THEN a.median_pickup_share_pct END AS median_pickup_share_pct,
       c.city_source
FROM coverage c
JOIN aggregates a USING (local_day, city_ibge_code, platform, city_source)
WHERE c.driver_count >= 5 AND c.offer_count >= 20
  AND c.max_driver_offers * 5 <= c.offer_count * 2;

-- migrate:down

DROP VIEW public.collective_market_daily;
CREATE VIEW public.collective_market_daily AS
WITH bounds AS (
    SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS today
), offers AS (
    SELECT (o.observed_at AT TIME ZONE 'America/Sao_Paulo')::date AS local_day,
           o.city_ibge_code, o.platform, o.driver_id, o.fare_cents,
           CASE WHEN o.pickup_distance_source = 'reported'
                     AND o.trip_distance_source = 'reported'
                     AND o.pickup_distance_m + o.trip_distance_m > 0
                THEN o.fare_cents * 10.0 / (o.pickup_distance_m + o.trip_distance_m)
           END AS brl_per_km,
           CASE WHEN o.pickup_distance_source = 'reported'
                     AND o.trip_distance_source = 'reported'
                     AND o.pickup_distance_m + o.trip_distance_m > 0
                THEN 100.0 * o.pickup_distance_m / (o.pickup_distance_m + o.trip_distance_m)
           END AS pickup_share_pct
    FROM public.collective_offers o CROSS JOIN bounds b
    WHERE o.observed_at >= ((b.today - 30)::timestamp AT TIME ZONE 'America/Sao_Paulo')
      AND o.observed_at < (b.today::timestamp AT TIME ZONE 'America/Sao_Paulo')
), contributions AS (
    SELECT local_day, city_ibge_code, platform, driver_id,
           count(*) AS offers_per_driver,
           count(brl_per_km) AS complete_per_driver
    FROM offers
    GROUP BY local_day, city_ibge_code, platform, driver_id
), coverage AS (
    SELECT local_day, city_ibge_code, platform,
           count(*) AS driver_count, sum(offers_per_driver) AS offer_count,
           max(offers_per_driver) AS max_driver_offers,
           count(*) FILTER (WHERE complete_per_driver > 0) AS complete_driver_count,
           sum(complete_per_driver) AS complete_count,
           max(complete_per_driver) AS max_driver_complete
    FROM contributions
    GROUP BY local_day, city_ibge_code, platform
), aggregates AS (
    SELECT local_day, city_ibge_code, platform,
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY fare_cents))::numeric / 100, 2) AS median_fare_brl,
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY brl_per_km))::numeric, 2) AS median_brl_per_km,
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY pickup_share_pct))::numeric, 1) AS median_pickup_share_pct
    FROM offers
    GROUP BY local_day, city_ibge_code, platform
)
SELECT c.local_day, c.city_ibge_code, c.platform,
       c.driver_count, c.offer_count::bigint AS offer_count,
       a.median_fare_brl,
       CASE WHEN c.complete_driver_count >= 5 AND c.complete_count >= 20
                  AND c.max_driver_complete * 5 <= c.complete_count * 2
            THEN c.complete_count::bigint END AS reported_distance_offer_count,
       CASE WHEN c.complete_driver_count >= 5 AND c.complete_count >= 20
                  AND c.max_driver_complete * 5 <= c.complete_count * 2
            THEN a.median_brl_per_km END AS median_brl_per_km,
       CASE WHEN c.complete_driver_count >= 5 AND c.complete_count >= 20
                  AND c.max_driver_complete * 5 <= c.complete_count * 2
            THEN a.median_pickup_share_pct END AS median_pickup_share_pct
FROM coverage c
JOIN aggregates a USING (local_day, city_ibge_code, platform)
WHERE c.driver_count >= 5 AND c.offer_count >= 20
  AND c.max_driver_offers * 5 <= c.offer_count * 2;

REVOKE ALL ON public.collective_market_daily FROM PUBLIC;
