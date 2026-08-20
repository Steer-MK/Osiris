[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$InputPath,

  [Parameter(Mandatory = $true)]
  [string]$PackageId,

  [Parameter(Mandatory = $true)]
  [string]$Version,

  [Parameter(Mandatory = $true)]
  [string]$StagingRoot
)

$ErrorActionPreference = 'Stop'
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

function Write-Utf8Json([string]$Path, [object]$Value) {
  $json = $Value | ConvertTo-Json -Depth 20
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $json, $utf8)
}

if (!(Test-Path -LiteralPath $InputPath -PathType Container)) { throw 'MAP_BUILD_INVALID: input directory does not exist.' }
if ($PackageId -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') { throw 'MAP_BUILD_INVALID: invalid package id.' }
$source = Join-Path $InputPath 'terrain-dem.pmtiles'
if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw 'MAP_BUILD_INVALID: missing terrain-dem.pmtiles.' }

$destination = [System.IO.Path]::GetFullPath((Join-Path $StagingRoot $PackageId))
if (Test-Path -LiteralPath $destination) { throw "MAP_BUILD_INVALID: destination already exists: $destination" }
New-Item -ItemType Directory -Force $destination | Out-Null
Copy-Item -LiteralPath $source -Destination (Join-Path $destination 'terrain-dem.pmtiles')

$style = [ordered]@{
  version = 8
  name = 'Osiris Offline Terrain'
  sources = [ordered]@{
    'offline-terrain' = [ordered]@{
      type = 'raster-dem'
      url = "pmtiles:///maps/$PackageId/terrain-dem.pmtiles"
      encoding = 'terrarium'
      tileSize = 512
    }
  }
  layers = @()
}
Write-Utf8Json (Join-Path $destination 'style.json') $style

$files = @()
Get-ChildItem -LiteralPath $destination -Recurse |
  Where-Object { -not $_.PSIsContainer } |
  ForEach-Object {
    $relative = $_.FullName.Substring($destination.Length + 1).Replace('\', '/')
    $files += [ordered]@{
      path = $relative
      size_bytes = [int64]$_.Length
      sha256 = Get-Sha256 $_.FullName
    }
  }
$manifest = [ordered]@{
  package_id = $PackageId
  version = $Version
  kind = 'terrain'
  coverage = @(-180, -90, 180, 90)
  coordinate_system = 'EPSG:4326'
  min_zoom = 0
  max_zoom = 6
  dem_encoding = 'terrarium'
  vertical_units = 'meters'
  files = $files
}
Write-Utf8Json (Join-Path $destination 'manifest.json') $manifest
Write-Output "MAP_BUILD_VALID package_id=$PackageId version=$Version path=$destination"
