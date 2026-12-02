using System.ComponentModel.DataAnnotations;

namespace Trevvos.Api.Contracts.KmOne;

public sealed record CreateObservedOfferRequest(
    [property: Required, MaxLength(100)]
    string ClientOfferId,

    [property: Required, MaxLength(30)]
    string Platform,

    [property: Range(0, double.MaxValue)]
    decimal Amount,

    [property: Range(0.001, double.MaxValue)]
    decimal? DistanceKm,

    DateTimeOffset ObservedAt

);
