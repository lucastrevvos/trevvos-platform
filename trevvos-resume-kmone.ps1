# Trevvos Platform - recuperacao orientada da integracao Identity + KM One.
# Executar no PowerShell dentro da raiz do repositorio, na branch feat/kmone-offers-api.
# Nao executa reset, clean, checkout, commit, push nem migracoes de banco.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Stop-With($message) { throw "[TREVVOS] $message" }
function Write-Step($message) { Write-Host "[TREVVOS] $message" -ForegroundColor Cyan }
function Run-Checked([string]$label, [scriptblock]$command) {
    Write-Step $label
    & $command
    if ($LASTEXITCODE -ne 0) { Stop-With "$label falhou (exit $LASTEXITCODE)." }
}
function Read-Utf8([string]$path) { return [System.IO.File]::ReadAllText((Join-Path $root $path)) }
function Write-Utf8([string]$path, [string]$value) {
    [System.IO.File]::WriteAllText((Join-Path $root $path), $value, [System.Text.UTF8Encoding]::new($false))
}
function Ensure-Using([string]$content, [string]$name) {
    if ($content -notmatch [regex]::Escape("using $name;")) { return "using $name;`r`n" + $content }
    return $content
}
function Ensure-Before([string]$content, [string]$anchor, [string]$insert, [string]$check) {
    if ($content.Contains($check)) { return $content }
    if (-not $content.Contains($anchor)) { Stop-With "Nao encontrei o ponto de integracao: $anchor" }
    return $content.Replace($anchor, $insert + "`r`n" + $anchor)
}

$root = (Get-Location).Path
if (-not (Test-Path 'Trevvos.sln') -or -not (Test-Path '.git')) {
    Stop-With 'Execute dentro de C:\dev\PROJETOS\trevvos-platform (raiz do repositorio).'
}
$branch = (& git branch --show-current).Trim()
if ($LASTEXITCODE -ne 0 -or $branch -ne 'feat/kmone-offers-api') {
    Stop-With "Branch atual '$branch'. Esperada: feat/kmone-offers-api. Nao troque de branch automaticamente."
}
$checkpoint = 'backup/trevvos-local-20261111'
& git rev-parse --verify $checkpoint *> $null
if ($LASTEXITCODE -ne 0) { Stop-With "Checkpoint local '$checkpoint' nao encontrado." }

# Backup dos arquivos que o script pode editar; guardado fora do repositorio.
$backupPath = Join-Path (Split-Path $root -Parent) ("trevvos-integration-backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $backupPath | Out-Null
$editable = @(
    'src/backend/Trevvos.Api/Program.cs',
    'src/backend/Trevvos.Api/Endpoints/KmOneOfferEndpoints.cs',
    'src/backend/Trevvos.Application/DependencyInjection.cs',
    'src/backend/Trevvos.Infrastructure/DependencyInjection.cs',
    'src/backend/Trevvos.Infrastructure/Trevvos.Infrastructure.csproj'
)
foreach ($rel in $editable) {
    if (Test-Path $rel) {
        $dst = Join-Path $backupPath $rel
        New-Item -ItemType Directory -Force -Path (Split-Path $dst -Parent) | Out-Null
        Copy-Item -LiteralPath $rel -Destination $dst
    }
}
Write-Step "Copia dos arquivos editaveis: $backupPath"

# Nao substituir trabalho local existente: recuperar SOMENTE arquivos ausentes do checkpoint.
$scopes = @(
    'src/backend/Trevvos.Api/Contracts/',
    'src/backend/Trevvos.Api/Endpoints/IdentityEndpoints.cs',
    'src/backend/Trevvos.Api/Endpoints/KmOneOfferEndpoints.cs',
    'src/backend/Trevvos.Application/Identity/',
    'src/backend/Trevvos.Application/KmOne/',
    'src/backend/Trevvos.Domain/KmOne/',
    'src/backend/Trevvos.Infrastructure/Identity/',
    'src/backend/Trevvos.Infrastructure/KmOne/',
    'src/backend/Trevvos.Infrastructure/Persistence/KmOneDbContext.cs',
    'src/backend/Trevvos.Infrastructure/Persistence/Migrations/KmOne/'
)
foreach ($scope in $scopes) {
    $paths = @(& git ls-tree -r --name-only $checkpoint -- $scope)
    if ($LASTEXITCODE -ne 0) { Stop-With "Falha ao listar arquivos de $scope" }
    foreach ($rel in $paths) {
        if (-not (Test-Path -LiteralPath $rel)) {
            Write-Step "Restaurando arquivo ausente: $rel"
            & git restore --source=$checkpoint -- $rel
            if ($LASTEXITCODE -ne 0) { Stop-With "Falha restaurando $rel" }
        }
    }
}

$infProj = 'src/backend/Trevvos.Infrastructure/Trevvos.Infrastructure.csproj'
$p = Read-Utf8 $infProj
if (-not $p.Contains('<TargetFramework>net10.0</TargetFramework>')) { Stop-With 'Infrastructure ainda nao usa net10.0.' }
if (-not $p.Contains('Microsoft.AspNetCore.Identity.EntityFrameworkCore')) {
    $p = $p.Replace('</Project>', "  <ItemGroup>`r`n    <PackageReference Include=`"Microsoft.AspNetCore.Identity.EntityFrameworkCore`" Version=`"10.0.14`" />`r`n  </ItemGroup>`r`n</Project>")
}
if (-not $p.Contains('FrameworkReference Include="Microsoft.AspNetCore.App"')) {
    $p = $p.Replace('</Project>', "  <ItemGroup>`r`n    <FrameworkReference Include=`"Microsoft.AspNetCore.App`" />`r`n  </ItemGroup>`r`n</Project>")
}
Write-Utf8 $infProj $p

$appDi = 'src/backend/Trevvos.Application/DependencyInjection.cs'
$c = Read-Utf8 $appDi
$c = Ensure-Using $c 'Trevvos.Application.KmOne'
$c = Ensure-Using $c 'Trevvos.Application.Identity'
$c = Ensure-Before $c '        return services;' '        services.AddScoped<CreateObservedOfferUseCase>();' 'AddScoped<CreateObservedOfferUseCase>'
$c = Ensure-Before $c '        return services;' '        services.AddScoped<GetObservedOffersUseCase>();' 'AddScoped<GetObservedOffersUseCase>'
$c = Ensure-Before $c '        return services;' '        services.AddScoped<RegisterAccountUseCase>();' 'AddScoped<RegisterAccountUseCase>'
Write-Utf8 $appDi $c

$infDi = 'src/backend/Trevvos.Infrastructure/DependencyInjection.cs'
$c = Read-Utf8 $infDi
foreach ($name in @('Microsoft.AspNetCore.Identity','Trevvos.Infrastructure.Identity','Trevvos.Application.Identity','Trevvos.Application.KmOne','Trevvos.Infrastructure.KmOne','Trevvos.Infrastructure.Persistence')) { $c = Ensure-Using $c $name }
if (-not $c.Contains('AddDbContext<TrevvosIdentityDbContext>')) {
    $anchor = '        if (!string.IsNullOrWhiteSpace(connectionString))'
    if (-not $c.Contains($anchor)) { Stop-With 'Bloco de connection string nao localizado no DI de Infrastructure.' }
    $code = @'
        // O Identity e inicializado apenas quando a conexao existe.
'@
    # Inserir apos a primeira abertura do bloco, sem substituir outros DbContexts.
    $match = [regex]::Match($c, 'if\s*\(!string\.IsNullOrWhiteSpace\(connectionString\)\)\s*\{')
    if (-not $match.Success) { Stop-With 'Nao foi possivel localizar a abertura do bloco de conexao.' }
    $identityDb = @'

            services.AddDbContext<TrevvosIdentityDbContext>(options =>
                options.UseNpgsql(connectionString, npgsql =>
                    npgsql.MigrationsHistoryTable("__EFMigrationsHistory", "trevvos_identity")));
'@
    $c = $c.Insert($match.Index + $match.Length, $identityDb)
}
if (-not $c.Contains('AddIdentityCore<TrevvosUser>')) {
    $anchor = '        if (!string.IsNullOrWhiteSpace(connectionString))'
    $match = [regex]::Match($c, 'if\s*\(!string\.IsNullOrWhiteSpace\(connectionString\)\)\s*\{')
    if (-not $match.Success) { Stop-With 'Nao foi possivel localizar o bloco Identity.' }
    $identitySetup = @'

            services.AddIdentityCore<TrevvosUser>()
                .AddRoles<IdentityRole<Guid>>()
                .AddEntityFrameworkStores<TrevvosIdentityDbContext>()
                .AddSignInManager();
'@
    $c = $c.Insert($match.Index + $match.Length, $identitySetup)
}
$c = Ensure-Before $c '        return services;' '        services.AddScoped<IIdentityAccountGateway, IdentityAccountGateway>();' 'AddScoped<IIdentityAccountGateway'
$c = Ensure-Before $c '        return services;' '        services.AddScoped<IObservedOfferRepository, EfObservedOfferRepository>();' 'AddScoped<IObservedOfferRepository'
$identityRegistrations = [regex]::Matches($c, 'AddIdentityCore<TrevvosUser>\(').Count
if ($identityRegistrations -gt 1) { Stop-With 'Identity registrado mais de uma vez no DI. Pare e revise a duplicacao; o script nao remove blocos automaticamente.' }
Write-Utf8 $infDi $c

$progPath = 'src/backend/Trevvos.Api/Program.cs'
$c = Read-Utf8 $progPath
foreach ($name in @('Microsoft.AspNetCore.Identity','Trevvos.Api.Endpoints','Microsoft.OpenApi.Models')) { $c = Ensure-Using $c $name }
if (-not $c.Contains('AddAuthentication(')) {
    $snippet = @'
builder.Services.AddAuthentication(IdentityConstants.BearerScheme)
    .AddBearerToken(IdentityConstants.BearerScheme);
builder.Services.AddAuthorization();
'@
    $c = Ensure-Before $c 'var app = builder.Build();' $snippet 'AddBearerToken('
}
if ($c.Contains('AddAuthentication(') -and -not $c.Contains('AddAuthorization();')) {
    $c = Ensure-Before $c 'var app = builder.Build();' 'builder.Services.AddAuthorization();' 'AddAuthorization();'
}
if (-not $c.Contains('UseAuthentication();')) {
    $c = Ensure-Before $c 'app.Run();' "app.UseAuthentication();`r`napp.UseAuthorization();" 'UseAuthentication();'
    # O middleware deve vir ANTES do mapeamento dos endpoints; mover para antes do primeiro MapGet.
    $c = $c.Replace("app.UseAuthentication();`r`napp.UseAuthorization();`r`napp.Run();", 'app.Run();')
    $pos = $c.IndexOf('app.MapGet(')
    if ($pos -lt 0) { $pos = $c.IndexOf('app.Map') }
    if ($pos -lt 0) { Stop-With 'Nao foi possivel identificar o mapeamento dos endpoints no Program.cs.' }
    $c = $c.Insert($pos, "app.UseAuthentication();`r`napp.UseAuthorization();`r`n`r`n")
}
if ($c.Contains('UseAuthentication();') -and -not $c.Contains('UseAuthorization();')) {
    $c = $c.Replace('app.UseAuthentication();', "app.UseAuthentication();`r`napp.UseAuthorization();")
}
$c = Ensure-Before $c 'app.Run();' 'app.MapIdentityEndpoints();' 'app.MapIdentityEndpoints();'
$c = Ensure-Before $c 'app.Run();' 'app.MapKmOneOfferEndpoints();' 'app.MapKmOneOfferEndpoints();'
if ($c.Contains('builder.Services.AddSwaggerGen();')) {
    $swagger = @'
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "Opaque",
        Description = "Informe o accessToken do login."
    });
    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});
'@
    $c = $c.Replace('builder.Services.AddSwaggerGen();', $swagger)
}
Write-Utf8 $progPath $c

$endpoint = 'src/backend/Trevvos.Api/Endpoints/KmOneOfferEndpoints.cs'
$c = Read-Utf8 $endpoint
$c = Ensure-Using $c 'Microsoft.AspNetCore.Mvc'
if (-not $c.Contains('MapGet("/kmone/offers"')) {
    $getter = @'

        app.MapGet("/kmone/offers", async (
            ClaimsPrincipal user,
            GetObservedOffersUseCase useCase,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            CancellationToken cancellationToken = default) =>
        {
            var claim = user.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(claim, out var userId))
                return Results.Unauthorized();

            var result = await useCase.ExecuteAsync(userId, page, pageSize, cancellationToken);
            return Results.Ok(result);
        })
        .RequireAuthorization()
        .WithName("GetKmOneOffers")
        .WithTags("Km One");
'@
    # Fechamento do metodo, seguido do fechamento da classe (forma esperada do checkpoint).
    $closeMatch = [regex]::Match($c, '(?s)(\s*\}\s*\}\s*)$')
    if (-not $closeMatch.Success) { Stop-With 'Formato inesperado de KmOneOfferEndpoints.cs; preservei copia e interrompi.' }
    $start = $closeMatch.Index
    $c = $c.Insert($start, $getter)
}
Write-Utf8 $endpoint $c

Write-Step 'Validando target frameworks...'
$projectPaths = @(& Get-ChildItem src/backend,tests -Recurse -Filter '*.csproj' | Select-Object -ExpandProperty FullName)
foreach ($proj in $projectPaths) {
    if ((Get-Content -Raw $proj) -notmatch '<TargetFramework>net10\.0</TargetFramework>') {
        Stop-With "Projeto fora do .NET 10: $proj"
    }
}
Run-Checked 'dotnet restore' { dotnet restore Trevvos.sln }
Run-Checked 'dotnet build' { dotnet build Trevvos.sln --no-restore }
Run-Checked 'dotnet test' { dotnet test Trevvos.sln --no-build }
Write-Host "`n[TREVVOS] Integração compilada. Nenhum commit ou push foi efetuado." -ForegroundColor Green
Write-Host "[TREVVOS] Backup dos arquivos editados: $backupPath"
Write-Host '[TREVVOS] A seguir, executar Swagger com banco local e testar 401, login, paginacao e isolamento de usuario.'
