using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Trevvos.Application.Identity;
using Trevvos.Infrastructure.Identity;

namespace Trevvos.Api.Endpoints;

public static class IdentityEndpoints
{
    public static IEndpointRouteBuilder MapIdentityEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/auth/me", (HttpContext context) =>
        {
            var user = context.User;

            return Results.Ok(new
            {
                id = user.FindFirstValue(ClaimTypes.NameIdentifier),

                email = user.FindFirstValue(ClaimTypes.Email)
            });
        })
        .RequireAuthorization()
        .WithTags("Identity");

        app.MapPost("/auth/register", async (RegisterUserRequest request, RegisterAccountUseCase useCase, CancellationToken cancellationToken) =>
        {

            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
            {
                return Results.BadRequest(new
                {
                    message = "E-mail e senha são obrigatórios."
                });
            }

            var result = await useCase.ExecuteAsync(
                request.Email,
                request.Password,
                cancellationToken
            );

            if (result.UserId is null)
            {
                return Results.ValidationProblem(
                    result.Errors.ToDictionary(error => error.Key, error => error.Value)
                        
                );
            }

            return Results.Json(
                new { id = result.UserId, email = result.Email},
                statusCode: StatusCodes.Status201Created
            );
        })
        .WithTags("Identity");

        app.MapPost("/auth/login", async Task<IResult> (
            LoginUserRequest request,
            SignInManager<TrevvosUser> signInManager) =>
                {
                    if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
                    {
                        return Results.BadRequest(new
                        {
                            message = "E-mail e senha são obrigatórios."
                        });
                    }

                    signInManager.AuthenticationScheme = IdentityConstants.BearerScheme;

                    var result = await signInManager.PasswordSignInAsync(
                        request.Email.Trim(),
                        request.Password,
                        isPersistent: false,
                        lockoutOnFailure: true
                    );

                    if (!result.Succeeded)
                        return Results.Unauthorized();

                    return TypedResults.Empty;
                })
        .WithTags("Identity");

        return app;
    }
}

public sealed record RegisterUserRequest(string Email, string Password);
public sealed record LoginUserRequest(string Email, string Password);
