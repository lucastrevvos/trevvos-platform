using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Trevvos.Infrastructure.Persistence.Migrations.KmOne
{
    /// <inheritdoc />
    public partial class initialKmOne : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "kmone");

            migrationBuilder.CreateTable(
                name: "observed_offers",
                schema: "kmone",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientOfferId = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Platform = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    Amount = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    DistanceKm = table.Column<decimal>(type: "numeric(10,3)", precision: 10, scale: 3, nullable: false),
                    ObservedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_observed_offers", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_observed_offers_UserId_ClientOfferId",
                schema: "kmone",
                table: "observed_offers",
                columns: new[] { "UserId", "ClientOfferId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "observed_offers",
                schema: "kmone");
        }
    }
}
