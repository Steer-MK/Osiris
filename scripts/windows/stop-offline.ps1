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

& docker compose --env-file $envFile -f $composeFile down --remove-orphans
if ($LASTEXITCODE -ne 0) {
    throw "Unable to stop the offline platform."
}

Write-Host "OSIRIS offline services stopped. Persistent volumes were preserved."
