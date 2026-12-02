using Trevvos.Application.Identity;
using Microsoft.Extensions.DependencyInjection;
using Trevvos.Application.KmOne;

namespace Trevvos.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddTrevvosApplication(this IServiceCollection services)
    {
        services.AddScoped<GetObservedOffersUseCase>();

        services.AddScoped<CreateObservedOfferUseCase>();
        services.AddScoped<RegisterAccountUseCase>();
        services.AddScoped<EnrichObservedOfferDistanceUseCase>();

        return services;
    }
}
