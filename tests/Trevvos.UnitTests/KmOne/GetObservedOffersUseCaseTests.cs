using System.Linq.Expressions;
using Trevvos.Application.KmOne;
using Trevvos.Domain.KmOne;
using Xunit;

namespace Trevvos.UnitTests.KmOne;

public class GetObservedOffersUseCaseTests
{
    [Fact]
    public async Task ExecuteAsync_WhenPageIsZero_ThrowsArgumentOutRangeException()
    {
        // Arrange
        var repository = new FakeObservedOfferRepository();
        var useCase = new GetObservedOffersUseCase(repository);
        var userId = Guid.NewGuid();

        // Act
        var action = () => useCase.ExecuteAsync(userId, page: 0);

        // Assert
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(action);
    }
}

public sealed class FakeObservedOfferRepository : IObservedOfferRepository
{
    public Task<OfferSaveResult> SaveIdempotentlyAsync(
        ObservedOffer offer,
        CancellationToken cancellationToken = default
    )
    {
        throw new NotImplementedException();
    }

    public Task<ObservedOfferPage> GetPageByUserAsync(Guid userId, int page, int pageSize, CancellationToken cancellationToken = default)
    {
        throw new NotImplementedException();
    }

    public Task<EnrichOfferOutcome> EnrichDistanceAsync(Guid userId, Guid offerId, decimal distanceKm, CancellationToken cancellationToken = default)
    {
        throw new NotImplementedException();
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(101)]
public async Task ExecuteAsync_WherePageSizeIsInvalid_ThrowsArgumentOutOfRangeException(int pageSize)
    {
        // Arrange
        var repository = new FakeObservedOfferRepository();
        var useCase = new GetObservedOffersUseCase(repository);

        // Act
        var action = () => useCase.ExecuteAsync(
            Guid.NewGuid(),
            page: 1,
            pageSize: pageSize
        );

        // Assert
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(action);
    }

}
