using System;
using System.Collections.Generic;
using System.Text;
using Trevvos.Domain.KmOne;

namespace Trevvos.Application.KmOne;

public sealed class CreateObservedOfferUseCase(IObservedOfferRepository repository)
{
    public Task<OfferSaveResult> ExecuteAsync(
        Guid userId,
        string clientOfferId,
        string platform,
        decimal amount,
        decimal? distanceKm,
        DateTimeOffset observedAt,
        CancellationToken cancellationToken = default)
    {
        var offer = new ObservedOffer(
            Guid.NewGuid(),
            userId,
            clientOfferId,
            platform,
            amount,
            distanceKm,
            observedAt
        );

        return repository.SaveIdempotentlyAsync(offer, cancellationToken);
    }
}
