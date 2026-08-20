[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$PackagePath,

  [ValidateSet('Development', 'Production')]
  [string]$Mode = 'Development',

  [string]$BundleRoot,

  [string]$PmtilesExecutable,

  [ValidateSet('Native', 'WSL')]
  [string]$PmtilesVerifierMode = 'Native'
)

$ErrorActionPreference = 'Stop'
$DevelopmentBudget = [int64]5368709120
$ExternalReferencePattern = '(?i)(https?://|(?<![:/])//[A-Za-z0-9])'
$verifier = Join-Path $PSScriptRoot 'pmtiles-verifier.ps1'
if (!(Test-Path -LiteralPath $verifier -PathType Leaf)) {
  throw 'MAP_PMTILES_TOOL_INVALID: PMTiles verifier helper is missing.'
}
. $verifier

function Fail([string]$Code, [string]$Message) {
  Write-Error "${Code}: $Message"
  exit 1
}

function Test-SafeRelativePath([string]$Value) {
  if ([string]::IsNullOrWhiteSpace($Value)) { return $false }
  if ($Value.StartsWith('/') -or $Value.StartsWith('\')) { return $false }
  if ($Value -match '^[A-Za-z]:[\\/]') { return $false }
  if ($Value -match '(^|[\\/])\.\.([\\/]|$)') { return $false }
  if ($Value -match '(^|[\\/])\.([\\/]|$)') { return $false }
  if ($Value.IndexOf([char]0) -ge 0) { return $false }
  return $true
}

function Test-PackageId([string]$Value) {
  return $Value -match '^[A-Za-z0-9][A-Za-z0-9._-]*$'
}

function Test-LocalJson([string]$Path) {
  $text = Get-Content -LiteralPath $Path -Raw
  if ($text -match $ExternalReferencePattern) {
    Fail 'MAP_EXTERNAL_REFERENCE' "External URL found in $Path."
  }
}

function Get-Sha256([string]$Path) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $stream = [System.IO.File]::OpenRead($Path)
  try {
    return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant()
  } finally {
    $stream.Dispose()
    $sha.Dispose()
  }
}

function Invoke-PmtilesVerify([string]$Executable, [string]$VerifierMode, [string]$ArchivePath) {
  if ([string]::IsNullOrWhiteSpace($Executable)) {
    Fail 'MAP_PMTILES_TOOL_MISSING' "A PMTiles verifier is required for $ArchivePath."
  }

  $result = Invoke-PmtilesVerifier `
    -Executable $Executable `
    -Mode $VerifierMode `
    -Command 'verify' `
    -ArchivePath $ArchivePath `
    -ErrorCode 'MAP_PMTILES_TOOL_INVALID'
  if ($result.ExitCode -ne 0) {
    Fail 'MAP_PMTILES_INVALID' "PMTiles verifier failed for $ArchivePath."
  }
}

try {
  if (!(Test-Path -LiteralPath $PackagePath -PathType Container)) {
    Fail 'MAP_PACKAGE_INVALID' "Package directory does not exist: $PackagePath."
  }

  $package = (Resolve-Path -LiteralPath $PackagePath).Path
  $manifestPath = Join-Path $package 'manifest.json'
  if (!(Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    Fail 'MAP_PACKAGE_INVALID' 'manifest.json is required.'
  }

  $manifestRaw = Get-Content -LiteralPath $manifestPath -Raw
  if ($manifestRaw -match $ExternalReferencePattern) {
    Fail 'MAP_EXTERNAL_REFERENCE' 'External URL found in manifest.json.'
  }

  try {
    $manifest = $manifestRaw | ConvertFrom-Json
  } catch {
    Fail 'MAP_PACKAGE_INVALID' 'manifest.json is not valid JSON.'
  }

  if ([string]::IsNullOrWhiteSpace($manifest.package_id) -or !(Test-PackageId $manifest.package_id)) {
    Fail 'MAP_PACKAGE_INVALID' 'package_id is invalid.'
  }
  if ([string]::IsNullOrWhiteSpace($manifest.version)) {
    Fail 'MAP_PACKAGE_INVALID' 'version is required.'
  }
  if ($manifest.kind -notin @('vector', 'terrain')) {
    Fail 'MAP_PACKAGE_INVALID' 'kind must be vector or terrain.'
  }
  if ($manifest.coordinate_system -ne 'EPSG:4326') {
    Fail 'MAP_PACKAGE_INVALID' 'coordinate_system must be EPSG:4326.'
  }
  if ($null -eq $manifest.coverage -or $manifest.coverage.Count -ne 4) {
    Fail 'MAP_PACKAGE_INVALID' 'coverage must contain four coordinates.'
  }
  $west = [double]$manifest.coverage[0]
  $south = [double]$manifest.coverage[1]
  $east = [double]$manifest.coverage[2]
  $north = [double]$manifest.coverage[3]
  if ($west -lt -180 -or $east -gt 180 -or $south -lt -90 -or $north -gt 90 -or $west -ge $east -or $south -ge $north) {
    Fail 'MAP_PACKAGE_INVALID' 'coverage bounds are invalid.'
  }
  if ($manifest.min_zoom -isnot [int] -and $manifest.min_zoom -isnot [long]) {
    Fail 'MAP_PACKAGE_INVALID' 'min_zoom must be an integer.'
  }
  if ($manifest.max_zoom -isnot [int] -and $manifest.max_zoom -isnot [long]) {
    Fail 'MAP_PACKAGE_INVALID' 'max_zoom must be an integer.'
  }
  if ([int]$manifest.min_zoom -lt 0 -or [int]$manifest.max_zoom -lt [int]$manifest.min_zoom) {
    Fail 'MAP_PACKAGE_INVALID' 'zoom range is invalid.'
  }
  if ($manifest.kind -eq 'terrain' -and $manifest.dem_encoding -notin @('terrarium', 'mapbox')) {
    Fail 'MAP_PACKAGE_INVALID' 'terrain packages require dem_encoding.'
  }
  if ($manifest.kind -eq 'terrain' -and $manifest.vertical_units -ne 'meters') {
    Fail 'MAP_PACKAGE_INVALID' 'terrain packages require vertical_units=meters.'
  }
  if ($null -eq $manifest.files -or $manifest.files.Count -eq 0) {
    Fail 'MAP_PACKAGE_INVALID' 'files must contain at least one entry.'
  }

  Get-ChildItem -LiteralPath $package -Recurse |
    Where-Object { -not $_.PSIsContainer } |
    Where-Object { $_.Extension -ieq '.json' } |
    ForEach-Object { Test-LocalJson $_.FullName }

  $seen = @{}
  foreach ($declared in $manifest.files) {
    $relative = [string]$declared.path
    if (!(Test-SafeRelativePath $relative)) {
      Fail 'MAP_PACKAGE_INVALID' "Unsafe file path: $relative."
    }
    if ($relative -match '(?i)\.(exe|dll|bat|cmd|com|scr|ps1|vbs|js|msi)$') {
      Fail 'MAP_PACKAGE_INVALID' "Executable file is not allowed: $relative."
    }
    if ($seen.ContainsKey($relative)) {
      Fail 'MAP_PACKAGE_INVALID' "Duplicate file path: $relative."
    }
    $seen[$relative] = $true
    if ($declared.sha256 -notmatch '^[A-Fa-f0-9]{64}$') {
      Fail 'MAP_PACKAGE_INVALID' "Invalid SHA-256 checksum: $relative."
    }
    if ([int64]$declared.size_bytes -lt 0) {
      Fail 'MAP_PACKAGE_INVALID' "Invalid file size: $relative."
    }

    $filePath = Join-Path $package $relative
    if (!(Test-Path -LiteralPath $filePath -PathType Leaf)) {
      Fail 'MAP_PACKAGE_INVALID' "Declared file is missing: $relative."
    }
    $file = Get-Item -LiteralPath $filePath
    if ([int64]$file.Length -ne [int64]$declared.size_bytes) {
      Fail 'MAP_CHECKSUM_MISMATCH' "Declared size does not match: $relative."
    }
    $actualHash = Get-Sha256 $filePath
    if ($actualHash -ine [string]$declared.sha256) {
      Fail 'MAP_CHECKSUM_MISMATCH' "SHA-256 does not match: $relative."
    }
    if ($file.Extension -ieq '.pmtiles') {
      Invoke-PmtilesVerify $PmtilesExecutable $PmtilesVerifierMode $filePath
    }
  }

  if ($Mode -eq 'Development') {
    if ([string]::IsNullOrWhiteSpace($BundleRoot)) {
      $BundleRoot = Split-Path -Parent $package
    }
    if (!(Test-Path -LiteralPath $BundleRoot -PathType Container)) {
      Fail 'MAP_BUDGET_EXCEEDED' "Bundle root does not exist: $BundleRoot."
    }
    [int64]$totalBytes = 0
    Get-ChildItem -LiteralPath $BundleRoot -Recurse |
      Where-Object { -not $_.PSIsContainer } |
      ForEach-Object { $totalBytes += [int64]$_.Length }
    if ($totalBytes -gt $DevelopmentBudget) {
      Fail 'MAP_BUDGET_EXCEEDED' "Development map bundle is $totalBytes bytes."
    }
  }

  Write-Output "MAP_PACKAGE_VALID package_id=$($manifest.package_id) version=$($manifest.version)"
  exit 0
} catch {
  if ($_.Exception.Message -match '^MAP_[A-Z0-9_]+:') {
    Write-Error $_.Exception.Message
  } else {
    Write-Error "MAP_PACKAGE_INVALID: $($_.Exception.Message)"
  }
  exit 1
}
