namespace Trevvos.Application.KmOne;

public sealed record ObservedOfferSummary(
    Guid Id,
    string ClientOfferId,
    string Platform,
    decimal Amount,
    decimal? DistanceKm,
    DateTimeOffset ObservedAt
);

public sealed record ObservedOfferPage(
    IReadOnlyList<ObservedOfferSummary> Items,
    int Page,
    int PageSize,
    int TotalCount
);
