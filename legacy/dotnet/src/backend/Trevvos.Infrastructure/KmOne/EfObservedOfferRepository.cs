using Microsoft.EntityFrameworkCore;
using Npgsql;
using System;
using System.Collections.Generic;
using System.Text;
using Trevvos.Application.KmOne;
using Trevvos.Domain.KmOne;
using Trevvos.Infrastructure.Persistence;

namespace Trevvos.Infrastructure.KmOne;

public sealed class EfObservedOfferRepository(KmOneDbContext db) : IObservedOfferRepository
{
    private const string UniqueIndex = "IX_observed_offers_UserId_ClientOfferId";

    public async Task<OfferSaveResult> SaveIdempotentlyAsync(ObservedOffer offer, CancellationToken cancellationToken = default)
    {
        db.ObservedOffers.Add(offer);

        try
        {
            await db.SaveChangesAsync(cancellationToken);

            return new OfferSaveResult(
                offer.Id,
                OfferSaveOutcome.Created
                );
        }
        catch(DbUpdateException ex) when (ex.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: UniqueIndex
        })
        {
            db.Entry(offer).State = EntityState.Detached;

            var existing = await db.ObservedOffers
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.UserId == offer.UserId &&
                        x.ClientOfferId == offer.ClientOfferId,
                cancellationToken);

            if (existing is null)
                throw;

            bool sameOffer =
                existing.Platform == offer.Platform &&
                existing.Amount == offer.Amount &&
                existing.ObservedAt == offer.ObservedAt &&
                (offer.DistanceKm is null || existing.DistanceKm == offer.DistanceKm);

            return new OfferSaveResult(
                existing.Id,
                sameOffer
                    ? OfferSaveOutcome.AlreadyExists
                    : OfferSaveOutcome.Conflict
            );
        }
    }

    public async Task<ObservedOfferPage> GetPageByUserAsync(Guid userId, int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = db.ObservedOffers
            .AsNoTracking()
            .Where(x => x.UserId == userId);

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(x => x.ObservedAt)
            .ThenByDescending(x => x.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(x => new ObservedOfferSummary(
                x.Id,
                x.ClientOfferId,
                x.Platform,
                x.Amount,
                x.DistanceKm,
                x.ObservedAt
            ))
            .ToListAsync(cancellationToken);

        return new ObservedOfferPage(
            items,
            page,
            pageSize,
            totalCount
        );
    }

    public async Task<EnrichOfferOutcome> EnrichDistanceAsync(Guid userId, Guid offerId, decimal distanceKm, CancellationToken cancellationToken = default)
    {

        // 1. Busca a oferta no postgreSQL
        var offer = await db.ObservedOffers
            .SingleOrDefaultAsync(x => x.Id == offerId && x.UserId == userId, cancellationToken);

        if (offer is null)
            return EnrichOfferOutcome.NotFound;

        //2 . O dominio modifica a entidade

        var decision = offer.EnrichDistanceKm(distanceKm);

        if (decision == DistanceEnrichmentOutcome.AlreadyKnown)
            return EnrichOfferOutcome.AlreadyKnown;

        if (decision == DistanceEnrichmentOutcome.Conflict)
            return EnrichOfferOutcome.Conflict;

        try
        {
            // 3. O EF core detecta a alteração e salva
            await db.SaveChangesAsync(cancellationToken);

            return EnrichOfferOutcome.Updated;
        }
        catch(DbUpdateConcurrencyException)
        {
            db.Entry(offer).State = EntityState.Detached;

            var current = await db.ObservedOffers
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == offerId && x.UserId == userId,
                    cancellationToken
                );

            if (current is null)
                return EnrichOfferOutcome.NotFound;

            return current.DistanceKm == distanceKm
                ? EnrichOfferOutcome.AlreadyKnown
                : EnrichOfferOutcome.Conflict;

        }
    }
}
