using System;
using System.Collections.Generic;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Trevvos.Application.Identity;

namespace Trevvos.Infrastructure.Identity;

public sealed class IdentityAccountGateway(UserManager<TrevvosUser> userManager) : IIdentityAccountGateway
{
    public async Task<AccountCreationResult> CreateAsync(string email, string password, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        var normalizedEmail = email.Trim();

        var user = new TrevvosUser
        {
            UserName = normalizedEmail,
            Email = normalizedEmail
        };

        var result = await userManager.CreateAsync(user, password);

        if (result.Succeeded)
        {
            return new AccountCreationResult(user.Id, user.Email, new Dictionary<string, string[]>());
        }

        var errors = result.Errors
            .GroupBy(error => error.Code)
            .ToDictionary(group => group.Key, group => group.Select(errors => errors.Description).ToArray());

        return new AccountCreationResult(null, null, errors);
    }
}
