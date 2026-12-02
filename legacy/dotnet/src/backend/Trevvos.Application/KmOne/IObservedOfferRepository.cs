using System;
using System.Collections.Generic;
using System.Text;
using Trevvos.Domain.KmOne;

namespace Trevvos.Application.KmOne;

public enum OfferSaveOutcome
{
    Created,
    AlreadyExists,
    Conflict
}

public sealed record OfferSaveResult(
    Guid OfferId,
    OfferSaveOutcome Outcome
);

public interface IObservedOfferRepository
{
    Task<OfferSaveResult> SaveIdempotentlyAsync(ObservedOffer offer, CancellationToken cancellationToken = default);

    Task<ObservedOfferPage> GetPageByUserAsync(Guid userId, int page, int pageSize, CancellationToken cancellationToken = default);

    Task<EnrichOfferOutcome> EnrichDistanceAsync(Guid userId, Guid offerId, decimal distanceKm, CancellationToken cancellationToken = default);
}
