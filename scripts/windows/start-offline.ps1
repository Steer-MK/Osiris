[CmdletBinding()]
param(
    [ValidateRange(1, 600)]
    [int]$TimeoutSeconds = 180
)

$ErrorActionPreference = "Stop"

$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$repositoryRoot = (Resolve-Path -LiteralPath (Join-Path $scriptDirectory "..\..")).Path
$composeFile = Join-Path $repositoryRoot "deploy\compose.yml"
$envFile = Join-Path $repositoryRoot "deploy\.env.offline"
$exampleEnvFile = Join-Path $repositoryRoot "deploy\.env.offline.example"
$healthcheck = Join-Path $repositoryRoot "deploy\healthcheck.ps1"

function Test-DockerCommand {
    param([string[]]$Arguments)

    $previousErrorActionPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = "SilentlyContinue"
        & docker @Arguments *> $null
        return $LASTEXITCODE -eq 0
    } finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "Docker Desktop CLI was not found on PATH."
}

if (-not (Test-DockerCommand @("info"))) {
    throw "Docker Desktop is not running. Start Docker Desktop with the WSL2 engine first."
}

if (-not (Test-DockerCommand @("compose", "version"))) {
    throw "Docker Compose is unavailable."
}

if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
    Copy-Item -LiteralPath $exampleEnvFile -Destination $envFile
    Write-Warning "Created deploy\.env.offline from the example. Replace default passwords before operational use."
}

$images = @(& docker compose --env-file $envFile -f $composeFile config --images)
if ($LASTEXITCODE -ne 0) {
    throw "Offline Compose configuration is invalid."
}

$missingImages = @()
foreach ($image in ($images | Sort-Object -Unique)) {
    if (-not (Test-DockerCommand @("image", "inspect", $image))) {
        $missingImages += $image
    }
}
if ($missingImages.Count -gt 0) {
    throw "Required offline images are not loaded: $($missingImages -join ', ')"
}

& docker compose --env-file $envFile -f $composeFile up -d --pull never
if ($LASTEXITCODE -ne 0) {
    throw "Unable to start the offline platform."
}

& powershell -NoProfile -ExecutionPolicy Bypass -File $healthcheck `
    -Service api `
    -TimeoutSeconds $TimeoutSeconds `
    -ComposeFile $composeFile `
    -EnvFile $envFile
if ($LASTEXITCODE -ne 0) {
    throw "API health check failed."
}

Write-Host "OSIRIS offline platform is running at http://127.0.0.1:$((Get-Content $envFile | Where-Object { $_ -match '^OSIRIS_WEB_PORT=' } | Select-Object -First 1) -replace '^OSIRIS_WEB_PORT=', '')"
