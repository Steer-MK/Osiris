[CmdletBinding()]
param(
    [string]$RepositoryRoot
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($RepositoryRoot)) {
    $scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
    $RepositoryRoot = Join-Path $scriptDirectory "..\.."
}

function Stop-BaselineCheck {
    param([string]$Message)

    Write-Error "Baseline check failed: $Message"
    exit 1
}

function Invoke-BaselineCommand {
    param(
        [string]$CommandName,
        [string[]]$Arguments,
        [string]$FailureMessage,
        [switch]$AllowEmptyOutput
    )

    try {
        $output = & $CommandName @Arguments
        $exitCode = $LASTEXITCODE
    } catch {
        Stop-BaselineCheck "$FailureMessage $($_.Exception.Message)"
    }

    if ($exitCode -ne 0) {
        Stop-BaselineCheck "$FailureMessage Command exited with code $exitCode."
    }

    $normalizedOutput = (@($output) | ForEach-Object { "$_" }) -join [Environment]::NewLine
    if ([string]::IsNullOrWhiteSpace($normalizedOutput)) {
        if ($AllowEmptyOutput) {
            return ""
        }
        Stop-BaselineCheck "$FailureMessage Command returned no output."
    }

    return $normalizedOutput.Trim()
}

foreach ($commandName in @("node", "npm", "git")) {
    if (-not (Get-Command $commandName -ErrorAction SilentlyContinue)) {
        Stop-BaselineCheck "Required command '$commandName' was not found on PATH."
    }
}

try {
    $root = (Resolve-Path -LiteralPath $RepositoryRoot).Path
} catch {
    Stop-BaselineCheck "Repository root does not exist: $RepositoryRoot"
}

$packageJson = Join-Path $root "package.json"
if (-not (Test-Path -LiteralPath $packageJson -PathType Leaf)) {
    Stop-BaselineCheck "package.json was not found at '$packageJson'."
}

$gitMetadata = Join-Path $root ".git"
if (-not (Test-Path -LiteralPath $gitMetadata)) {
    Stop-BaselineCheck "Git repository metadata was not found at '$gitMetadata'."
}

$insideWorkTree = Invoke-BaselineCommand "git" @("-C", $root, "rev-parse", "--is-inside-work-tree") "Unable to verify the Git repository."
if ($insideWorkTree -ne "true") {
    Stop-BaselineCheck "'$root' is not a Git repository."
}

$nodeVersion = Invoke-BaselineCommand "node" @("--version") "Unable to read the Node.js version."
$npmVersion = Invoke-BaselineCommand "npm" @("--version") "Unable to read the npm version."
$branch = Invoke-BaselineCommand "git" @("-C", $root, "branch", "--show-current") "Unable to read the current Git branch." -AllowEmptyOutput
if (-not $branch) {
    $branch = "(detached HEAD)"
}

$commit = Invoke-BaselineCommand "git" @("-C", $root, "rev-parse", "--short", "HEAD") "Unable to read the current Git commit."

Write-Host "OSIRIS baseline prerequisites: OK"
Write-Host "Repository: $root"
Write-Host "Node.js: $nodeVersion"
Write-Host "npm: $npmVersion"
Write-Host "Branch: $branch"
Write-Host "Commit: $commit"
