[CmdletBinding()]
param([switch]$Configure)

$ErrorActionPreference = 'Stop'
$server = Join-Path $PSScriptRoot 'caddy.exe'
$settingsFile = Join-Path $PSScriptRoot '.studio-host.json'
if (-not (Test-Path -LiteralPath $server)) {
    throw 'Place the Windows Caddy executable beside this launcher as caddy.exe.'
}
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'dist/index.html'))) {
    throw 'The built app is missing. Build Lenticular Studio before hosting it.'
}

if ($Configure -or -not (Test-Path -LiteralPath $settingsFile)) {
    $siteName = (Read-Host 'Your public DNS or DDNS hostname (for example, studio.example.com)').Trim()
    if ([Uri]::CheckHostName($siteName) -ne 'Dns' -or -not $siteName.Contains('.')) {
        throw 'Enter your DNS hostname without a scheme, port or path.'
    }
    Write-Host 'Choose the password for the studio login.'
    $passwordHash = & $server hash-password --algorithm bcrypt
    if ($LASTEXITCODE -ne 0 -or $passwordHash -notmatch '^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$') {
        throw 'Caddy could not create the password hash.'
    }
    $settings = [pscustomobject]@{ hostname = $siteName; passwordHash = $passwordHash }
    $settings | ConvertTo-Json | Set-Content -LiteralPath $settingsFile -Encoding UTF8
} else {
    $settings = Get-Content -LiteralPath $settingsFile -Raw | ConvertFrom-Json
}

$previousName = $env:STUDIO_HOST
$previousHash = $env:STUDIO_PASSWORD_HASH
Push-Location -LiteralPath $PSScriptRoot
try {
    $env:STUDIO_HOST = $settings.hostname
    $env:STUDIO_PASSWORD_HASH = $settings.passwordHash
    Write-Host "Starting https://$($settings.hostname) with username studio. Press Ctrl+C to stop."
    & $server run --config Caddyfile --adapter caddyfile
    if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1073741510) {
        throw "Caddy exited with code $LASTEXITCODE. See its message above."
    }
} finally {
    Pop-Location
    $env:STUDIO_HOST = $previousName
    $env:STUDIO_PASSWORD_HASH = $previousHash
}
