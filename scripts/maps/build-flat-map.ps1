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

$basemapSource = Join-Path $InputPath 'basemap.pmtiles'
if (!(Test-Path -LiteralPath $basemapSource -PathType Leaf)) { throw 'MAP_BUILD_INVALID: missing basemap.pmtiles.' }

$destination = [System.IO.Path]::GetFullPath((Join-Path $StagingRoot $PackageId))
if (Test-Path -LiteralPath $destination) { throw "MAP_BUILD_INVALID: destination already exists: $destination" }
New-Item -ItemType Directory -Force $destination | Out-Null

Copy-Item -LiteralPath $basemapSource -Destination (Join-Path $destination 'basemap.pmtiles')

$style = [ordered]@{
  version = 8
  name = 'Osiris Offline Flat'
  sources = [ordered]@{
    basemap = [ordered]@{
      type = 'vector'
      url = "pmtiles:///maps/$PackageId/basemap.pmtiles"
    }
  }
  layers = @(
    [ordered]@{
      id = 'background'
      type = 'background'
      paint = [ordered]@{
        'background-color' = '#8fb2c1'
      }
    },
    [ordered]@{
      id = 'earth'
      type = 'fill'
      source = 'basemap'
      'source-layer' = 'earth'
      paint = [ordered]@{
        'fill-color' = '#d7d2c4'
      }
    },
    [ordered]@{
      id = 'landcover-woodland'
      type = 'fill'
      source = 'basemap'
      'source-layer' = 'landcover'
      filter = @('in', 'kind', 'forest', 'wood', 'scrub')
      paint = [ordered]@{
        'fill-color' = '#a7b79e'
        'fill-opacity' = 0.72
      }
    },
    [ordered]@{
      id = 'landcover-open'
      type = 'fill'
      source = 'basemap'
      'source-layer' = 'landcover'
      filter = @('in', 'kind', 'grassland', 'grass', 'farmland', 'meadow')
      paint = [ordered]@{
        'fill-color' = '#c4cbaa'
        'fill-opacity' = 0.68
      }
    },
    [ordered]@{
      id = 'landuse'
      type = 'fill'
      source = 'basemap'
      'source-layer' = 'landuse'
      minzoom = 2
      paint = [ordered]@{
        'fill-color' = '#c8b9a3'
        'fill-opacity' = 0.34
      }
    },
    [ordered]@{
      id = 'water'
      type = 'fill'
      source = 'basemap'
      'source-layer' = 'water'
      paint = [ordered]@{
        'fill-color' = '#83aabd'
      }
    },
    [ordered]@{
      id = 'water-lines'
      type = 'line'
      source = 'basemap'
      'source-layer' = 'water'
      paint = [ordered]@{
        'line-color' = '#719bad'
        'line-width' = @('interpolate', @('linear'), @('zoom'), 0, 0.2, 6, 1.2)
      }
    },
    [ordered]@{
      id = 'boundaries'
      type = 'line'
      source = 'basemap'
      'source-layer' = 'boundaries'
      paint = [ordered]@{
        'line-color' = '#5e6265'
        'line-width' = @('interpolate', @('linear'), @('zoom'), 0, 0.45, 6, 1.15)
        'line-opacity' = 0.82
      }
    },
    [ordered]@{
      id = 'roads-casing'
      type = 'line'
      source = 'basemap'
      'source-layer' = 'roads'
      minzoom = 3
      paint = [ordered]@{
        'line-color' = '#8a8176'
        'line-width' = @('interpolate', @('linear'), @('zoom'), 3, 0.8, 6, 2.2)
        'line-opacity' = 0.75
      }
    },
    [ordered]@{
      id = 'roads'
      type = 'line'
      source = 'basemap'
      'source-layer' = 'roads'
      minzoom = 3
      paint = [ordered]@{
        'line-color' = '#f2eee4'
        'line-width' = @('interpolate', @('linear'), @('zoom'), 3, 0.35, 6, 1.35)
        'line-opacity' = 0.9
      }
    }
  )
}
Write-Utf8Json (Join-Path $destination 'style.json') $style

$files = @()
Get-ChildItem -LiteralPath $destination -Recurse |
  Where-Object { -not $_.PSIsContainer } |
  Where-Object { $_.Name -ne 'manifest.json' } |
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
  kind = 'vector'
  coverage = @(-180, -90, 180, 90)
  coordinate_system = 'EPSG:4326'
  min_zoom = 0
  max_zoom = 6
  files = $files
}
Write-Utf8Json (Join-Path $destination 'manifest.json') $manifest
Write-Output "MAP_BUILD_VALID package_id=$PackageId version=$Version path=$destination"
