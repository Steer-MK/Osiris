[CmdletBinding()]
param(
    [ValidateSet(
        "web",
        "api",
        "resolution-worker",
        "postgres",
        "redis",
        "minio",
        "map-server"
    )]
    [string]$Service = "api",
    [ValidateRange(1, 600)]
    [int]$TimeoutSeconds = 120,
    [string]$ComposeFile,
    [string]$EnvFile
)

$ErrorActionPreference = "Stop"

$deployDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
if ([string]::IsNullOrWhiteSpace($ComposeFile)) {
    $ComposeFile = Join-Path $deployDirectory "compose.yml"
}
if ([string]::IsNullOrWhiteSpace($EnvFile)) {
    $offlineEnv = Join-Path $deployDirectory ".env.offline"
    $EnvFile = if (Test-Path -LiteralPath $offlineEnv) {
        $offlineEnv
    } else {
        Join-Path $deployDirectory ".env.offline.example"
    }
}

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)

function Invoke-MapServerExec {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Command
    )

    $composeArguments = @(
        "--env-file", $EnvFile,
        "-f", $ComposeFile,
        "exec", "-T", "map-server",
        "sh", "-c", $Command
    )
    $output = @(& docker compose @composeArguments 2>&1)
    if ($LASTEXITCODE -ne 0) {
        throw "Map-server command failed: $Command`n$($output -join [Environment]::NewLine)"
    }

    return ($output -join [Environment]::NewLine).Trim()
}

function Test-MapServerResources {
    # exec -T map-server reads immutable catalog and manifest files in the container.
    $catalogText = Invoke-MapServerExec -Command "cat /usr/share/nginx/html/catalog.json"
    try {
        $catalog = $catalogText | ConvertFrom-Json
    } catch {
        throw "Map-server catalog.json is not valid JSON."
    }

    if ($catalog.catalog_version -ne 1) {
        throw "Map-server catalog.json has an unsupported catalog_version."
    }

    $packageIds = @($catalog.default_flat)
    if ($null -ne $catalog.default_terrain -and "$($catalog.default_terrain)" -ne "") {
        $packageIds += "$($catalog.default_terrain)"
    }

    foreach ($packageId in $packageIds) {
        if ("$packageId" -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') {
            throw "Map-server catalog contains an unsafe package ID: $packageId"
        }

        $packageProperty = $catalog.packages.PSObject.Properties["$packageId"]
        if ($null -eq $packageProperty) {
            throw "Map-server catalog does not define package '$packageId'."
        }

        $package = $packageProperty.Value
        if ("$($package.manifest_url)" -ne "/maps/$packageId/manifest.json") {
            throw "Map-server manifest URL does not match package '$packageId'."
        }

        $manifestPath = "/usr/share/nginx/html/maps/$packageId/manifest.json"
        $manifestText = Invoke-MapServerExec -Command "cat '$manifestPath'"
        try {
            $manifest = $manifestText | ConvertFrom-Json
        } catch {
            throw "Map-server manifest for '$packageId' is not valid JSON."
        }

        if ("$($manifest.package_id)" -ne "$packageId" -or [string]::IsNullOrWhiteSpace("$($manifest.version)")) {
            throw "Map-server manifest identity is invalid for '$packageId'."
        }

        Write-Host "map package: $($manifest.package_id) $($manifest.version)"
    }
}

do {
    $containerId = (@(& docker compose --env-file $EnvFile -f $ComposeFile ps -aq $Service) -join [Environment]::NewLine).Trim()
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to read container status for service '$Service'."
    }

    if ($containerId) {
        $health = (@(& docker inspect --format "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}" $containerId) -join [Environment]::NewLine).Trim()
        if ($LASTEXITCODE -ne 0) {
            throw "Unable to inspect service '$Service'."
        }
        if ($health -eq "healthy" -or $health -eq "running") {
            Write-Host "$Service health: $health"
            if ($Service -eq "map-server") {
                Test-MapServerResources
            }
            exit 0
        }
        if ($health -eq "unhealthy" -or $health -eq "exited" -or $health -eq "dead") {
            throw "Service '$Service' entered terminal state '$health'."
        }
    }

    Start-Sleep -Seconds 2
} while ((Get-Date) -lt $deadline)

throw "Timed out waiting for service '$Service' health after $TimeoutSeconds seconds."
