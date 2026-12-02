using Microsoft.EntityFrameworkCore;
using Trevvos.Infrastructure.Persistence;
using Trevvos.Domain.KmOne;
using Xunit;
using Trevvos.Infrastructure.KmOne;
using Trevvos.Application.KmOne;

namespace Trevvos.IntegrationTests.KmOne;

public class ObservedOfferRepositoryTests
{


    [Fact]
    public async Task GetPageByUserAsync_ReturnsOnlyOffersFromRequestedUser()
    {
        // Arrange

        var options = CreateOptions();

        var userA = Guid.NewGuid();
        var userB = Guid.NewGuid();

        var offerA = new ObservedOffer(
            Guid.NewGuid(),
            userA,
            Guid.NewGuid().ToString(),
            "Uber",
            25.50m,
            8.2m,
            DateTimeOffset.UtcNow
        );

        var offerB = new ObservedOffer(
            Guid.NewGuid(),
            userB,
            Guid.NewGuid().ToString(),
            "Uber",
            18.00m,
            6.5m,
            DateTimeOffset.UtcNow
        );

        await using var db = new KmOneDbContext(options);

        try
        {
            db.ObservedOffers.AddRange(offerA, offerB);
            await db.SaveChangesAsync();

            var repository = new EfObservedOfferRepository(db);

            // Act
            var result = await repository.GetPageByUserAsync(
               userA,
               page: 1,
               pageSize: 20,
               CancellationToken.None
            );

            // Assert
            Assert.Equal(1, result.TotalCount);
            Assert.Single(result.Items);
            Assert.Equal(offerA.Id, result.Items[0].Id);
            Assert.DoesNotContain(
                result.Items,
                item => item.Id == offerB.Id
            );

        }
        finally
        {
            // Remove only the records created by this test
            db.ObservedOffers.RemoveRange(
                db.ObservedOffers.Where(
                    x => x.Id == offerA.Id || x.Id == offerB.Id
                )
            );

            await db.SaveChangesAsync();
        }

    }

    [Fact]
    public async Task EnrichDistanceAsync_PreservesIdentityAndBussinessRules()
    {
        // Arrange
        var options = CreateOptions();

        var userId = Guid.NewGuid();
        var otherUserId = Guid.NewGuid();

        var offer = new ObservedOffer(
            Guid.NewGuid(),
            userId,
            Guid.NewGuid().ToString(),
            "Uber",
            13.02m,
            null,
            DateTimeOffset.UtcNow
        );

        await using (var setup = new KmOneDbContext(options))
        {
            setup.ObservedOffers.Add(offer);
            await setup.SaveChangesAsync();
        }

            try
            {
                // Primeiro enriquecimento
                await using (var db = new KmOneDbContext(options))
                {
                    var repository = new EfObservedOfferRepository(db);

                    var result = await repository.EnrichDistanceAsync(userId, offer.Id, 6.2m);

                    Assert.Equal(EnrichOfferOutcome.Updated, result);
                }
                // Repetição da mesma operação

                await using (var db = new KmOneDbContext(options))
            {
                var repository = new EfObservedOfferRepository(db);

                var result = await repository.EnrichDistanceAsync(userId, offer.Id, 6.2m);

                Assert.Equal(EnrichOfferOutcome.AlreadyKnown, result);
            }

            // Tentativa de sobrescrever distância conhecida
            await using (var db = new KmOneDbContext(options))
            {
                var repository = new EfObservedOfferRepository(db);

                var result = await repository.EnrichDistanceAsync(
                    userId, offer.Id, 8.5m);

                Assert.Equal(EnrichOfferOutcome.Conflict, result);
            }

            // Outro motorista não pode modificar a oferta
            await using (var db = new KmOneDbContext(options))
            {
                var repository = new EfObservedOfferRepository(db);

                var result = await repository.EnrichDistanceAsync(
                    otherUserId, offer.Id, 6.2m);

                Assert.Equal(EnrichOfferOutcome.NotFound, result);
            }

            // Verifica o estado REAL no PostgreSQL
            await using (var db = new KmOneDbContext(options))
            {
                var persisted = await db.ObservedOffers
                    .AsNoTracking()
                    .SingleAsync(x => x.Id == offer.Id);

                Assert.Equal(offer.Id, persisted.Id);
                Assert.Equal(6.2m, persisted.DistanceKm);
            }
        }
        finally
        {
            await using var cleanup = new KmOneDbContext(options);

            await cleanup.ObservedOffers
                .Where(x => x.Id == offer.Id)
                .ExecuteDeleteAsync();

        }
    }

    [Fact]
    public async Task ConcurrentUpdates_DoNotOverwriteKnownDistance()
    {
        var options = CreateOptions();
        var userId = Guid.NewGuid();

        var offer = new ObservedOffer(
            Guid.NewGuid(),
            userId,
            Guid.NewGuid().ToString(),
            "Uber",
            13.02m,
            null,
            DateTimeOffset.UtcNow
        );

        await using (var setup = new KmOneDbContext(options))
        {
            setup.ObservedOffers.Add(offer);
            await setup.SaveChangesAsync();
        }

        try
        {
            // Dois contextos independentes leem a mesma oferta
            await using var dbA = new KmOneDbContext(options);
            await using var dbB = new KmOneDbContext(options);

            var offerA = await dbA.ObservedOffers
                .SingleAsync(x => x.Id == offer.Id);

            var offerB = await dbB.ObservedOffers
                .SingleAsync(x => x.Id == offer.Id);

            // Ambos enxergaram DistanceKm = null
            Assert.Null(offerA.DistanceKm);
            Assert.Null(offerB.DistanceKm);

            // Cada contexto tenta registrar uma distância
            offerA.EnrichDistanceKm(6.2m);
            offerB.EnrichDistanceKm(8.5m);

            // A primeira gravação vence
            await dbA.SaveChangesAsync();

            // A segunda deve detectar concorrência
            await Assert.ThrowsAsync<DbUpdateConcurrencyException>(
                () => dbB.SaveChangesAsync()
            );

            // Confirma que a segunda não sobrescreveu a primeira
            await using var verification = new KmOneDbContext(options);

            var persisted = await verification.ObservedOffers
                .AsNoTracking()
                .SingleAsync(x => x.Id == offer.Id);

            Assert.Equal(6.2m, persisted.DistanceKm);
        }
        finally
        {
            await using var cleanup = new KmOneDbContext(options);

            await cleanup.ObservedOffers
                .Where(x => x.Id == offer.Id)
                .ExecuteDeleteAsync();
        }
    }


    private static string GetTestConnectionString()
    {
        var connectionString = Environment.GetEnvironmentVariable(
            "TREVVOS_TEST_DB_CONNECTION");

        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                "A conexão de testes não foi configurada.");
        }

        var settings = new Npgsql.NpgsqlConnectionStringBuilder(
            connectionString);

        if (!string.Equals(
            settings.Database,
            "trevvos_kmone_test",
            StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                "Os testes devem usar trevvos_kmone_test.");
        }

        return connectionString;
    }


    private static DbContextOptions<KmOneDbContext> CreateOptions()
    {
        var connectionString = GetTestConnectionString();

        return new DbContextOptionsBuilder<KmOneDbContext>()
            .UseNpgsql(connectionString)
            .Options;
    }


    [Fact]
    public async Task SaveIdempotentlyAsync_RetryAfterEnrichment_ReturnsAlreadyExists()
    {
        var options = CreateOptions();

        var userId = Guid.NewGuid();
        var offerId = Guid.NewGuid();
        var clientOfferId = Guid.NewGuid().ToString();

        var observedAt = DateTimeOffset.FromUnixTimeMilliseconds(
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());

        try
        {
            // 1. O Android registra uma oferta parcial
            await using (var db = new KmOneDbContext(options))
            {
                var repository = new EfObservedOfferRepository(db);

                var offer = new ObservedOffer(
                    offerId, userId, clientOfferId,
                    "Uber", 13.02m, null, observedAt);

                var result = await repository.SaveIdempotentlyAsync(offer);

                Assert.Equal(OfferSaveOutcome.Created, result.Outcome);
            }

            // 2. A oferta é enriquecida com a distância
            await using (var db = new KmOneDbContext(options))
            {
                var repository = new EfObservedOfferRepository(db);

                var result = await repository.EnrichDistanceAsync(
                    userId, offerId, 6.2m);

                Assert.Equal(EnrichOfferOutcome.Updated, result);
            }

            // 3. O Android reenvia o POST original
            await using (var db = new KmOneDbContext(options))
            {
                var repository = new EfObservedOfferRepository(db);

                var retry = new ObservedOffer(
                    Guid.NewGuid(), userId, clientOfferId,
                    "Uber", 13.02m, null, observedAt);

                var result = await repository.SaveIdempotentlyAsync(retry);

                Assert.Equal(OfferSaveOutcome.AlreadyExists, result.Outcome);
                Assert.Equal(offerId, result.OfferId);
            }


            // Um POST com distância diferente não é
            // uma repetição idêntica da oferta.
            await using (var db = new KmOneDbContext(options))
            {
                var repository = new EfObservedOfferRepository(db);

                var conflictingOffer = new ObservedOffer(
                    Guid.NewGuid(),
                    userId,
                    clientOfferId,
                    "Uber",
                    13.02m,
                    8.5m,
                    observedAt
                );

                var result = await repository.SaveIdempotentlyAsync(
                    conflictingOffer
                );

                Assert.Equal(
                    OfferSaveOutcome.Conflict,
                    result.Outcome
                );
            }


            // 4. A distância enriquecida continua preservada
            await using (var db = new KmOneDbContext(options))
            {
                var saved = await db.ObservedOffers
                    .AsNoTracking()
                    .SingleAsync(x => x.Id == offerId);

                Assert.Equal(6.2m, saved.DistanceKm);
            }
        }
        finally
        {
            await using var cleanup = new KmOneDbContext(options);

            await cleanup.ObservedOffers
                .Where(x => x.Id == offerId)
                .ExecuteDeleteAsync();
        }
    }

}
