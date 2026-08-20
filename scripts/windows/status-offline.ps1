[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$repositoryRoot = (Resolve-Path -LiteralPath (Join-Path $scriptDirectory "..\..")).Path
$composeFile = Join-Path $repositoryRoot "deploy\compose.yml"
$offlineEnv = Join-Path $repositoryRoot "deploy\.env.offline"
$envFile = if (Test-Path -LiteralPath $offlineEnv) {
    $offlineEnv
} else {
    Join-Path $repositoryRoot "deploy\.env.offline.example"
}

& docker compose --env-file $envFile -f $composeFile ps --all
if ($LASTEXITCODE -ne 0) {
    throw "Unable to read offline service status."
}

$rows = foreach ($service in @(
    "web",
    "api",
    "resolution-worker",
    "postgres",
    "redis",
    "minio",
    "map-server"
)) {
    $containerId = (@(& docker compose --env-file $envFile -f $composeFile ps -aq $service) -join [Environment]::NewLine).Trim()
    if ($containerId) {
        $state = (@(& docker inspect --format "{{.State.Status}}" $containerId) -join [Environment]::NewLine).Trim()
        $health = (@(& docker inspect --format "{{if .State.Health}}{{.State.Health.Status}}{{else}}n/a{{end}}" $containerId) -join [Environment]::NewLine).Trim()
    } else {
        $state = "not-created"
        $health = "n/a"
    }
    [PSCustomObject]@{
        Service = $service
        State = $state
        Health = $health
    }
}

$rows | Format-Table -AutoSize
