# KM-BE-010.1 — Internal daily market indicators

First analytics layer for the collective-offers development pilot. **Internal only**; the existing consent describes internal statistics. No public/mobile analytics endpoint, raw-offer listing or release deployment.

The PostgreSQL view `public.collective_market_daily` groups by city IBGE code, platform and closed local calendar day, over the preceding 30 days (America/Sao_Paulo). The source municipality is manually declared, not verified GPS. The pilot timezone is not a nationwide timezone strategy. Median fare is in BRL; median BRL/km uses fare divided by pickup + trip distance in kilometers, and pickup share is pickup / total distance * 100. These are per-offer medians, not averages of driver medians or realized earnings. Rates and pickup shares require both legs reported by the platform, with a positive total; estimated/unknown distances are excluded rather than treated as zero. Duration metrics and geographic validation are future work.

Initial conservative internal coverage rule: >= 20 offers, >= 5 distinct drivers and no driver responsible for >40% of offers per group. Apply the same rules independently to the reported-distance subset; return NULL metrics/count if that subset is insufficient. These are project-chosen engineering thresholds, not a formal anonymization guarantee. Revocation does not retroactively erase data already collected; retention/deletion and disclosure review remain outstanding. Late arrivals can alter a historical day's aggregate. No arbitrary windows or user filters. Revoke PUBLIC access; existing database owner/admin access is unchanged. Separate least-privilege roles and privacy review before any external access.

## Local validation

Use isolated test database only, before merging:

```bash
npm run db:test:migrate
npm run test:e2e
```

After review and merge, apply the migration to dev, then query in the Neon SQL editor:

```sql
SELECT local_day, city_ibge_code, platform, driver_count, offer_count,
       median_fare_brl, reported_distance_offer_count,
       median_brl_per_km, median_pickup_share_pct
FROM public.collective_market_daily
ORDER BY local_day DESC, city_ibge_code, platform;
```

An empty result is expected with one pilot driver and/or only today's data. Do not fabricate real-market samples or lower privacy thresholds to show a dashboard. Synthetic test data stays in the isolated test database and is rolled back. No API deploy necessary for this view-only milestone.
