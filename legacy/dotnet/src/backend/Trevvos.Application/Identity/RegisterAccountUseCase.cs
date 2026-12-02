using System;
using System.Collections.Generic;
using System.Text;
using System.ComponentModel.DataAnnotations;

namespace Trevvos.Application.Identity;

public sealed class RegisterAccountUseCase(IIdentityAccountGateway gateway)
{
    public Task<AccountCreationResult> ExecuteAsync(string email, string password, CancellationToken cancellationToken = default)
    {

        var emailLimpo = email.Trim();

        if (!new EmailAddressAttribute().IsValid(emailLimpo))
        {
            return Task.FromResult(new AccountCreationResult(
                null,
                null,
                new Dictionary<string, string[]>
                {
                    ["Email"] = ["Informe um e-mail válido."]
                }
            ));
        }

        return gateway.CreateAsync(emailLimpo, password, cancellationToken);
    }
}
