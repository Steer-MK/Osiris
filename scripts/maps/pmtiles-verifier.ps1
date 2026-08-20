function Resolve-PmtilesVerifier {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Executable,

    [Parameter(Mandatory = $true)]
    [ValidateSet('Native', 'WSL')]
    [string]$Mode,

    [Parameter(Mandatory = $true)]
    [string]$ErrorCode
  )

  if ([string]::IsNullOrWhiteSpace($Executable) -or !(Test-Path -LiteralPath $Executable -PathType Leaf)) {
    throw "${ErrorCode}: PMTiles verifier does not exist or is a directory."
  }

  $resolved = (Resolve-Path -LiteralPath $Executable).Path
  $file = Get-Item -LiteralPath $resolved
  if (!$file.BaseName.StartsWith('pmtiles', [StringComparison]::OrdinalIgnoreCase)) {
    throw "${ErrorCode}: PMTiles verifier filename must start with pmtiles."
  }

  $extension = $file.Extension.ToLowerInvariant()
  if ($Mode -eq 'Native' -and $extension -ne '.exe') {
    throw "${ErrorCode}: Native PMTiles verifier must be an .exe file."
  }
  if ($Mode -eq 'WSL' -and ![string]::IsNullOrEmpty($extension)) {
    throw "${ErrorCode}: WSL PMTiles verifier must be an extensionless Linux binary."
  }
  if ($Mode -eq 'WSL' -and $null -eq (Get-Command 'wsl.exe' -ErrorAction SilentlyContinue)) {
    throw "${ErrorCode}: wsl.exe is not available."
  }

  return $resolved
}

function Convert-ToWslPath {
  param(
    [Parameter(Mandatory = $true)]
    [string]$WindowsPath,

    [Parameter(Mandatory = $true)]
    [string]$ErrorCode
  )

  $output = @(& wsl.exe -e wslpath -a -u $WindowsPath 2>&1 | ForEach-Object { "$_" })
  if ($LASTEXITCODE -ne 0 -or $output.Count -ne 1 -or [string]::IsNullOrWhiteSpace($output[0])) {
    throw "${ErrorCode}: unable to convert a Windows path for WSL."
  }

  return $output[0]
}

function Invoke-PmtilesVerifier {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Executable,

    [Parameter(Mandatory = $true)]
    [ValidateSet('Native', 'WSL')]
    [string]$Mode,

    [Parameter(Mandatory = $true)]
    [ValidateSet('version', '--version', 'verify')]
    [string]$Command,

    [string]$ArchivePath,

    [Parameter(Mandatory = $true)]
    [string]$ErrorCode
  )

  $resolvedExecutable = Resolve-PmtilesVerifier `
    -Executable $Executable `
    -Mode $Mode `
    -ErrorCode $ErrorCode

  $arguments = @($Command)
  if ($Command -eq 'verify') {
    if ([string]::IsNullOrWhiteSpace($ArchivePath) -or !(Test-Path -LiteralPath $ArchivePath -PathType Leaf)) {
      throw "${ErrorCode}: PMTiles archive does not exist."
    }
    $resolvedArchive = (Resolve-Path -LiteralPath $ArchivePath).Path
    $arguments += $resolvedArchive
  }

  try {
    if ($Mode -eq 'WSL') {
      $wslExecutable = Convert-ToWslPath -WindowsPath $resolvedExecutable -ErrorCode $ErrorCode
      $wslArguments = @($Command)
      if ($Command -eq 'verify') {
        $wslArguments += Convert-ToWslPath -WindowsPath $resolvedArchive -ErrorCode $ErrorCode
      }
      $output = @(& wsl.exe -e $wslExecutable @wslArguments 2>&1 | ForEach-Object { "$_" })
    } else {
      $output = @(& $resolvedExecutable @arguments 2>&1 | ForEach-Object { "$_" })
    }
    $exitCode = $LASTEXITCODE
  } catch {
    throw "${ErrorCode}: unable to execute PMTiles verifier."
  }

  return [pscustomobject]@{
    ExitCode = $exitCode
    Output = $output
  }
}
