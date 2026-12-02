using System;
using System.Collections.Generic;
using System.Text;

namespace Trevvos.Application.KmOne;

public sealed class EnrichObservedOfferDistanceUseCase(IObservedOfferRepository repository)
{
    public Task<EnrichOfferOutcome> ExecuteAsync(Guid userId, Guid offerId, decimal distanceKm, CancellationToken cancellationToken = default)
    {

        return repository.EnrichDistanceAsync(
            userId,
            offerId,
            distanceKm,
            cancellationToken
        );
    }
}
