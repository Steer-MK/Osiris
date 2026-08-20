[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$PackagePath,

  [Parameter(Mandatory = $true)]
  [string]$MapsRoot,

  [Parameter(Mandatory = $true)]
  [string]$CatalogPath,

  [string]$BackupRoot,

  [ValidateSet('Development', 'Production')]
  [string]$Mode = 'Development',

  [string]$PmtilesExecutable,

  [ValidateSet('Native', 'WSL')]
  [string]$PmtilesVerifierMode = 'Native'
)

$ErrorActionPreference = 'Stop'
$validator = Join-Path $PSScriptRoot 'validate-map-bundle.ps1'
if (!(Test-Path -LiteralPath $validator -PathType Leaf)) { throw 'MAP_PUBLISH_INVALID: validator is missing.' }

$validatorArgs = @(
  '-PackagePath', $PackagePath,
  '-Mode', $Mode,
  '-BundleRoot', $MapsRoot
)
if (![string]::IsNullOrWhiteSpace($PmtilesExecutable)) {
  $validatorArgs += @(
    '-PmtilesExecutable', $PmtilesExecutable,
    '-PmtilesVerifierMode', $PmtilesVerifierMode
  )
}
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $validator @validatorArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$package = (Resolve-Path -LiteralPath $PackagePath).Path
$maps = (Resolve-Path -LiteralPath $MapsRoot).Path
$catalog = (Resolve-Path -LiteralPath $CatalogPath).Path
$repositoryRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if ([string]::IsNullOrWhiteSpace($BackupRoot)) {
  $BackupRoot = Join-Path $repositoryRoot 'backups\maps'
}
$resolvedBackupRoot = [IO.Path]::GetFullPath($BackupRoot)
$manifest = (Get-Content -LiteralPath (Join-Path $package 'manifest.json') -Raw) | ConvertFrom-Json
$packageId = [string]$manifest.package_id
$destination = Join-Path $maps $packageId
if (Test-Path -LiteralPath $destination) { throw "MAP_PUBLISH_INVALID: destination already exists: $destination" }

try {
  $catalogObject = (Get-Content -LiteralPath $catalog -Raw) | ConvertFrom-Json
  if ($catalogObject.catalog_version -ne 1 -or $null -eq $catalogObject.packages) {
    throw 'MAP_PUBLISH_INVALID: active catalog is invalid.'
  }
  New-Item -ItemType Directory -Force $destination | Out-Null
  Remove-Item -LiteralPath $destination -Force
  Move-Item -LiteralPath $package -Destination $destination

  $backupPath = Join-Path $resolvedBackupRoot (Get-Date -Format 'yyyyMMdd-HHmmssfff')
  New-Item -ItemType Directory -Force $backupPath | Out-Null
  Copy-Item -LiteralPath $catalog -Destination (Join-Path $backupPath 'catalog.json')

  $entry = [ordered]@{
    kind = [string]$manifest.kind
    version = [string]$manifest.version
    manifest_url = "/maps/$packageId/manifest.json"
    style_url = "/maps/$packageId/style.json"
  }
  $existing = $catalogObject.packages.PSObject.Properties[$packageId]
  if ($null -ne $existing) {
    $existing.Value = [pscustomobject]$entry
  } else {
    $catalogObject.packages | Add-Member -MemberType NoteProperty -Name $packageId -Value ([pscustomobject]$entry)
  }
  if ($manifest.kind -eq 'vector') {
    $catalogObject.default_flat = $packageId
  } else {
    $catalogObject.default_terrain = $packageId
  }

  $nextCatalog = "$catalog.next"
  $nextJson = $catalogObject | ConvertTo-Json -Depth 20
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($nextCatalog, $nextJson, $utf8NoBom)
  $next = (Get-Content -LiteralPath $nextCatalog -Raw) | ConvertFrom-Json
  $nextEntry = $next.packages.PSObject.Properties[$packageId].Value
  if (
    $nextEntry.kind -ne $manifest.kind -or
    $nextEntry.version -ne $manifest.version -or
    $nextEntry.manifest_url -ne "/maps/$packageId/manifest.json" -or
    $nextEntry.style_url -ne "/maps/$packageId/style.json"
  ) {
    throw 'MAP_PUBLISH_INVALID: generated catalog reference is invalid.'
  }
  Move-Item -LiteralPath $nextCatalog -Destination $catalog -Force
  Write-Output "MAP_PUBLISH_VALID package_id=$packageId version=$($manifest.version)"
} catch {
  if (Test-Path -LiteralPath "$catalog.next") {
    Remove-Item -LiteralPath "$catalog.next" -Force
  }
  throw
}
