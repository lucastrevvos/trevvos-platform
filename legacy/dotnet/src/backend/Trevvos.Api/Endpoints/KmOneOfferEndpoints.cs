
using System.Security.Claims;
using Trevvos.Application.KmOne;
using Trevvos.Api.Contracts.KmOne;
using Microsoft.AspNetCore.Mvc;

namespace Trevvos.Api.Endpoints;

public static class KmOneOfferEndpoints
{
    public static void MapKmOneOfferEndpoints(this WebApplication app)
    {
        app.MapPost("/kmone/offers", async (
            CreateObservedOfferRequest request,
            ClaimsPrincipal user,
            CreateObservedOfferUseCase useCase,
            CancellationToken cancellationToken
        ) =>
        {
            var claim = user.FindFirstValue(ClaimTypes.NameIdentifier);

            if (!Guid.TryParse(claim, out var userId))
                return Results.Unauthorized();

            var result = await useCase.ExecuteAsync(
               userId,
               request.ClientOfferId,
               request.Platform,
               request.Amount,
               request.DistanceKm,
               request.ObservedAt,
               cancellationToken
            );

            return result.Outcome switch
            {
                OfferSaveOutcome.Created =>
                    Results.Created($"/kmone/offers/{result.OfferId}",
                    new { id = result.OfferId }),

                OfferSaveOutcome.AlreadyExists =>
                    Results.Ok(new { id = result.OfferId }),

                OfferSaveOutcome.Conflict =>
                    Results.Conflict(new
                    {
                        error = "ClientOfferId já utilizado."
                    }),

                _ => throw new InvalidOperationException("Resultado de persistência inesperado.")

            };
        })
            .RequireAuthorization()
            .WithTags("Km One");

        app.MapGet("/kmone/offers", async
            (ClaimsPrincipal user,
            GetObservedOffersUseCase useCase,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            CancellationToken cancellationToken = default
            ) =>
            {
                var claim = user.FindFirstValue(ClaimTypes.NameIdentifier);

                if (!Guid.TryParse(claim, out var userId))
                {
                    return Results.Unauthorized();
                }

                try
                {
                    var result = await useCase.ExecuteAsync
                    (
                        userId,
                        page,
                        pageSize,
                        cancellationToken
                    );

                    return Results.Ok(result);

                }
                catch (ArgumentOutOfRangeException ex)
                {
                    return Results.BadRequest(new
                    {
                        error = ex.Message,
                        parameter = ex.ParamName
                    });

                }
            })
            .RequireAuthorization()
            .WithName("GetKmOneOffers")
            .WithTags("Km One");


        app.MapPatch("/kmone/offers/{id:guid}", async (
            Guid id, EnrichObservedOfferDistanceRequest request,
            ClaimsPrincipal user,
            EnrichObservedOfferDistanceUseCase useCase,
            CancellationToken cancellationToken) =>
        {
            var claim = user.FindFirstValue(ClaimTypes.NameIdentifier);

            if (!Guid.TryParse(claim, out var userId))
                return Results.Unauthorized();

            if (request.DistanceKm <= 0)
                return Results.ValidationProblem(
                    new Dictionary<string, string[]>
                    {
                        ["distanceKm"] = new[]
                        {
                            "A distância deve ser maior que zero."
                        }
                    });

            var result = await useCase.ExecuteAsync(
                userId,
                id,
                request.DistanceKm,
                cancellationToken
            );

            return result switch
            {
                EnrichOfferOutcome.Updated =>
                    Results.Ok(new { id, outcome = "updated" }),

                EnrichOfferOutcome.AlreadyKnown =>
                    Results.Ok(new { id, outcome = "already_known" }),

                EnrichOfferOutcome.Conflict =>
                    Results.Conflict(new
                    {
                        error = "Uma distância diferente já foi registrada."
                    }),

                EnrichOfferOutcome.NotFound =>
                    Results.NotFound(),

                _ => throw new InvalidOperationException(
                    "Resultado de enriquecimento inesperado.")

            };
        })
        .RequireAuthorization()
        .WithTags("Km One");

    }



    
}
