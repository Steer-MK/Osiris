[CmdletBinding()]
param(
    [string]$BackupRoot
)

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
if ([string]::IsNullOrWhiteSpace($BackupRoot)) {
    $BackupRoot = Join-Path $repositoryRoot "backups"
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDirectory = Join-Path $BackupRoot $timestamp
$minioStaging = Join-Path $backupDirectory "minio-data"
New-Item -ItemType Directory -Path $minioStaging -Force | Out-Null

$postgresId = (@(& docker compose --env-file $envFile -f $composeFile ps -q postgres) -join [Environment]::NewLine).Trim()
$minioId = (@(& docker compose --env-file $envFile -f $composeFile ps -q minio) -join [Environment]::NewLine).Trim()
if (-not $postgresId -or -not $minioId) {
    throw "PostgreSQL and MinIO must be running before backup."
}

$postgresUser = (@(& docker compose --env-file $envFile -f $composeFile exec -T postgres printenv POSTGRES_USER) -join [Environment]::NewLine).Trim()
$postgresDatabase = (@(& docker compose --env-file $envFile -f $composeFile exec -T postgres printenv POSTGRES_DB) -join [Environment]::NewLine).Trim()
$containerDump = "/tmp/osiris-backup.dump"

& docker compose --env-file $envFile -f $composeFile exec -T postgres `
    pg_dump -U $postgresUser -d $postgresDatabase -Fc -f $containerDump
if ($LASTEXITCODE -ne 0) {
    throw "PostgreSQL pg_dump failed."
}

try {
    & docker cp "${postgresId}:${containerDump}" (Join-Path $backupDirectory "postgres.dump")
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to copy the PostgreSQL dump from the container."
    }
} finally {
    & docker compose --env-file $envFile -f $composeFile exec -T postgres rm -f $containerDump
}

& docker compose --env-file $envFile -f $composeFile stop minio
if ($LASTEXITCODE -ne 0) {
    throw "Unable to pause MinIO for backup."
}

try {
    & docker cp "${minioId}:/data/." $minioStaging
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to copy MinIO data from the container."
    }
    & tar.exe -czf (Join-Path $backupDirectory "minio-data.tar.gz") -C $minioStaging .
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to archive MinIO data."
    }
} finally {
    Remove-Item -LiteralPath $minioStaging -Recurse -Force -ErrorAction SilentlyContinue
    & docker compose --env-file $envFile -f $composeFile start minio
}

@{
    created_at = (Get-Date).ToUniversalTime().ToString("o")
    postgres_dump = "postgres.dump"
    minio_archive = "minio-data.tar.gz"
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $backupDirectory "manifest.json") -Encoding ascii

Write-Host "Backup created: $backupDirectory"
