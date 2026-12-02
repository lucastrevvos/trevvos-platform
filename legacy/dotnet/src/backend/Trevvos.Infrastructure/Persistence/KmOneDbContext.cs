using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using System;
using System.Collections.Generic;
using System.Text;
using Trevvos.Domain.KmOne;

namespace Trevvos.Infrastructure.Persistence;

public sealed class KmOneDbContext(DbContextOptions<KmOneDbContext> options) : DbContext(options)
{
    public DbSet<ObservedOffer> ObservedOffers => Set<ObservedOffer>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("kmone");

        modelBuilder.Entity<ObservedOffer>(entity =>
        {
            entity.ToTable("observed_offers");

            entity.HasKey(offer => offer.Id);

            entity.HasIndex(offer => new
            {
                offer.UserId,
                offer.ClientOfferId
            })
            .IsUnique();

            entity.Property(x => x.DistanceKm)
                .IsConcurrencyToken();

            entity.Property(offer => offer.ClientOfferId)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(offer => offer.Platform)
                .IsRequired()
                .HasMaxLength(30);

            entity.Property(offer => offer.Amount)
                .HasPrecision(12, 2);

            entity.Property(offer => offer.DistanceKm)
                .HasPrecision(10, 3);
        });
    }
}

