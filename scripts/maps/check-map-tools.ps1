[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$PmtilesExecutable,

  [ValidateSet('Native', 'WSL')]
  [string]$PmtilesVerifierMode = 'Native'
)

$ErrorActionPreference = 'Stop'
$verifier = Join-Path $PSScriptRoot 'pmtiles-verifier.ps1'
if (!(Test-Path -LiteralPath $verifier -PathType Leaf)) {
  throw 'MAP_TOOL_INVALID: PMTiles verifier helper is missing.'
}
. $verifier

$result = Invoke-PmtilesVerifier `
  -Executable $PmtilesExecutable `
  -Mode $PmtilesVerifierMode `
  -Command 'version' `
  -ErrorCode 'MAP_TOOL_INVALID'
if ($result.ExitCode -ne 0) {
  $result = Invoke-PmtilesVerifier `
    -Executable $PmtilesExecutable `
    -Mode $PmtilesVerifierMode `
    -Command '--version' `
    -ErrorCode 'MAP_TOOL_INVALID'
}
if ($result.ExitCode -ne 0 -or (($result.Output -join "`n") -notmatch '(?i)\bpmtiles\b')) {
  throw "MAP_TOOL_INVALID: unable to execute PMTiles verifier."
}

Write-Output "MAP_TOOL_VALID"
$result.Output | ForEach-Object { Write-Output $_ }
