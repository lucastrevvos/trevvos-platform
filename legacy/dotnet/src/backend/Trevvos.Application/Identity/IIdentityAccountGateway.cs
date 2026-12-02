using System;
using System.Collections.Generic;
using System.Text;

namespace Trevvos.Application.Identity;

public interface IIdentityAccountGateway
{
    Task<AccountCreationResult> CreateAsync(
        string email,
        string password,
        CancellationToken cancellationToken = default
    );

}

public sealed record AccountCreationResult(
    Guid? UserId,
    string? Email,
    IReadOnlyDictionary<string, string[]> Errors
);
