using System;
using System.Collections.Generic;
using System.Text;

namespace Trevvos.Application.KmOne;

public sealed class GetObservedOffersUseCase(IObservedOfferRepository repository)
{
    public Task<ObservedOfferPage> ExecuteAsync(Guid userId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default)
    {
        if (page < 1)
        {
            throw new ArgumentOutOfRangeException(nameof(page), "Page must be greater than or equal to 1.");
        }

        if (pageSize is < 1 or > 100)
        {
            throw new ArgumentOutOfRangeException(nameof(pageSize), "Page size must be between 1 and 100.");
        }

        return repository.GetPageByUserAsync(
            userId,
            page,
            pageSize,
            cancellationToken
        );

    }
}
