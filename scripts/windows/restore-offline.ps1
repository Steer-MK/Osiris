[CmdletBinding(SupportsShouldProcess, ConfirmImpact = "High")]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$BackupDirectory
)

$ErrorActionPreference = "Stop"

$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$repositoryRoot = (Resolve-Path -LiteralPath (Join-Path $scriptDirectory "..\..")).Path
$composeFile = Join-Path $repositoryRoot "deploy\compose.yml"
$healthcheck = Join-Path $repositoryRoot "deploy\healthcheck.ps1"
$offlineEnv = Join-Path $repositoryRoot "deploy\.env.offline"
$envFile = if (Test-Path -LiteralPath $offlineEnv) {
    $offlineEnv
} else {
    Join-Path $repositoryRoot "deploy\.env.offline.example"
}

$backup = (Resolve-Path -LiteralPath $BackupDirectory).Path
$postgresDump = Join-Path $backup "postgres.dump"
$minioArchive = Join-Path $backup "minio-data.tar.gz"
foreach ($requiredFile in @($postgresDump, $minioArchive)) {
    if (-not (Test-Path -LiteralPath $requiredFile -PathType Leaf)) {
        throw "Backup file is missing: $requiredFile"
    }
}

if (-not $PSCmdlet.ShouldProcess($backup, "Stop OSIRIS and replace PostgreSQL and MinIO data")) {
    return
}

$minioId = (@(& docker compose --env-file $envFile -f $composeFile ps -aq minio) -join [Environment]::NewLine).Trim()
if (-not $minioId) {
    throw "The MinIO container has not been created; start the platform once before restoring."
}
$minioVolume = (@(& docker inspect --format "{{range .Mounts}}{{if eq .Destination `"/data`"}}{{.Name}}{{end}}{{end}}" $minioId) -join [Environment]::NewLine).Trim()
if (-not $minioVolume) {
    throw "Unable to identify the MinIO data volume."
}

& docker compose --env-file $envFile -f $composeFile down --remove-orphans
if ($LASTEXITCODE -ne 0) {
    throw "Unable to stop services before restore."
}

& docker volume rm $minioVolume
if ($LASTEXITCODE -ne 0) {
    throw "Unable to replace the MinIO data volume."
}

& docker compose --env-file $envFile -f $composeFile create minio
if ($LASTEXITCODE -ne 0) {
    throw "Unable to recreate the MinIO container and volume."
}
$minioId = (@(& docker compose --env-file $envFile -f $composeFile ps -aq minio) -join [Environment]::NewLine).Trim()
$minioStaging = Join-Path ([System.IO.Path]::GetTempPath()) "osiris-minio-restore-$([guid]::NewGuid())"
New-Item -ItemType Directory -Path $minioStaging | Out-Null
try {
    & tar.exe -xzf $minioArchive -C $minioStaging
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to extract the MinIO backup."
    }
    & docker cp "$minioStaging/." "${minioId}:/data"
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to restore MinIO data."
    }
} finally {
    Remove-Item -LiteralPath $minioStaging -Recurse -Force -ErrorAction SilentlyContinue
}

& docker compose --env-file $envFile -f $composeFile up -d --pull never postgres
if ($LASTEXITCODE -ne 0) {
    throw "Unable to start PostgreSQL for restore."
}
& powershell -NoProfile -ExecutionPolicy Bypass -File $healthcheck `
    -Service postgres `
    -TimeoutSeconds 120 `
    -ComposeFile $composeFile `
    -EnvFile $envFile

$postgresId = (@(& docker compose --env-file $envFile -f $composeFile ps -q postgres) -join [Environment]::NewLine).Trim()
$containerDump = "/tmp/osiris-restore.dump"
& docker cp $postgresDump "${postgresId}:${containerDump}"
if ($LASTEXITCODE -ne 0) {
    throw "Unable to copy the PostgreSQL backup into the container."
}

$postgresUser = (@(& docker compose --env-file $envFile -f $composeFile exec -T postgres printenv POSTGRES_USER) -join [Environment]::NewLine).Trim()
$postgresDatabase = (@(& docker compose --env-file $envFile -f $composeFile exec -T postgres printenv POSTGRES_DB) -join [Environment]::NewLine).Trim()
try {
    & docker compose --env-file $envFile -f $composeFile exec -T postgres `
        pg_restore -U $postgresUser -d $postgresDatabase --clean --if-exists --no-owner $containerDump
    if ($LASTEXITCODE -ne 0) {
        throw "PostgreSQL restore failed."
    }
} finally {
    & docker compose --env-file $envFile -f $composeFile exec -T postgres rm -f $containerDump
}

& docker compose --env-file $envFile -f $composeFile up -d --pull never
if ($LASTEXITCODE -ne 0) {
    throw "Restore completed, but the full platform did not restart."
}
& powershell -NoProfile -ExecutionPolicy Bypass -File $healthcheck `
    -Service api `
    -TimeoutSeconds 180 `
    -ComposeFile $composeFile `
    -EnvFile $envFile

Write-Host "Restore completed from: $backup"
