using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Trevvos.Infrastructure.Identity;

public sealed class TrevvosIdentityDbContext(DbContextOptions<TrevvosIdentityDbContext> options) : IdentityDbContext<TrevvosUser, IdentityRole<Guid>, Guid>(options)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.HasDefaultSchema("trevvos_identity");
    }
}
