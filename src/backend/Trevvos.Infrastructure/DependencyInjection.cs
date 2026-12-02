using Trevvos.Application.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Trevvos.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Trevvos.Infrastructure.Identity;

using Trevvos.Application.KmOne;
using Trevvos.Infrastructure.KmOne;

namespace Trevvos.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddTrevvosInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("TrevvosDb");

        if (!string.IsNullOrWhiteSpace(connectionString))
        {
            services.AddDbContext<TrevvosDbContext>(options =>
                options.UseNpgsql(connectionString));

            services.AddDbContext<KmOneDbContext>(options =>
                options.UseNpgsql(
                    connectionString,
                    npgsql => npgsql.MigrationsHistoryTable(
                        "__EFMigrationsHistory",
                        "kmone"
                    )
                )
            );

            services.AddDbContext<TrevvosIdentityDbContext>(options =>
                options.UseNpgsql(
                    connectionString,
                    npgsql => npgsql.MigrationsHistoryTable(
                        "__EFMigrationsHistory",
                        "trevvos_identity"
                    )
                )
            );

            services
                .AddIdentityCore<TrevvosUser>()
                .AddRoles<IdentityRole<Guid>>()
                .AddEntityFrameworkStores<TrevvosIdentityDbContext>()
                .AddSignInManager();

        }

        services.AddScoped<IObservedOfferRepository, EfObservedOfferRepository>();

        services.AddScoped<IIdentityAccountGateway, IdentityAccountGateway>();
        return services;
    }
}
