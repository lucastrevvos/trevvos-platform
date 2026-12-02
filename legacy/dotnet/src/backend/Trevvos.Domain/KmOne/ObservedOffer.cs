

using Trevvos.Application.KmOne;

namespace Trevvos.Domain.KmOne;

public sealed class ObservedOffer
{
    private ObservedOffer() { } //EF core

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid UserId { get; private set; }

    public string ClientOfferId { get; private set; } = string.Empty;
    public string Platform { get; private set; } = string.Empty;

    public decimal Amount { get; private set; }
    public decimal? DistanceKm { get; private set; }

    public DateTimeOffset ObservedAt { get; private set; }

    public ObservedOffer(Guid id, Guid userId, string clientOfferId, string platform, decimal amount, decimal? distanceKm, DateTimeOffset observedAt)
    {
        Id = id;
        UserId = userId;
        ClientOfferId = clientOfferId;
        Platform = platform;
        Amount = amount;
        DistanceKm = distanceKm;
        ObservedAt = observedAt.ToUniversalTime();
    }

    public DistanceEnrichmentOutcome EnrichDistanceKm(decimal distanceKm)
    {
        if (distanceKm <= 0)
            throw new ArgumentOutOfRangeException(nameof(distanceKm));

        if(DistanceKm is null)
        {
            DistanceKm = distanceKm;
            return DistanceEnrichmentOutcome.Updated;
        }

        if (DistanceKm == distanceKm)
            return DistanceEnrichmentOutcome.AlreadyKnown;

        return DistanceEnrichmentOutcome.Conflict;
    }

}
