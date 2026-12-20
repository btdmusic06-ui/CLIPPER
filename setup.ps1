<#
.SYNOPSIS
  One-time CLIPPER setup for Windows: checks/installs prerequisites, creates .venv,
  installs Python + web dependencies, builds the web app and runs the doctor.
.PARAMETER AutoInstall
  Install missing prerequisites with winget without asking.
.PARAMETER NoInstall
  Never install anything; only report what is missing.
#>
[CmdletBinding()]
param(
    [switch]$AutoInstall,
    [switch]$NoInstall
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
Set-Location $Root

function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Warn([string]$msg) { Write-Host "[WARN] $msg" -ForegroundColor Yellow }

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = (@($machine, $user) | Where-Object { $_ }) -join ';'
    $espeak = Join-Path $env:ProgramFiles 'eSpeak NG'
    if ((Test-Path $espeak) -and ($env:Path -notlike "*$espeak*")) { $env:Path = "$env:Path;$espeak" }
}

function Get-PythonCmd {
    foreach ($cand in @(@('py', '-3.12'), @('py', '-3.11'), @('python'), @('python3'))) {
        $exe = $cand[0]
        if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { continue }
        $extra = @($cand | Select-Object -Skip 1)
        try {
            $ver = & $exe @extra -c "import sys; print('%d.%d' % sys.version_info[:2])" 2>$null
            if ($LASTEXITCODE -eq 0 -and $ver -and ([version]$ver -ge [version]'3.11')) { return ,$cand }
        } catch { }
    }
    return $null
}

function Test-NodeOk {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
    $v = (& node --version) -replace '^v', ''
    return ([int]($v.Split('.')[0]) -ge 20)
}

function Install-WithWinget([string]$label, [string]$id) {
    if ($NoInstall) { Write-Warn "$label missing. Install with: winget install -e --id $id"; return }
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Write-Warn "$label missing and winget is unavailable. Install it manually (winget id: $id)."; return
    }
    if (-not $AutoInstall) {
        $answer = Read-Host "$label is missing. Install it now with winget? [Y/n]"
        if ($answer -and $answer.Trim().ToLower().StartsWith('n')) { Write-Warn "Skipped $label"; return }
    }
    Write-Step "Installing $label ($id)"
    & winget install -e --id $id --accept-source-agreements --accept-package-agreements
    Update-SessionPath
}

Update-SessionPath

Write-Step 'Checking prerequisites'
if (-not (Get-PythonCmd)) { Install-WithWinget 'Python 3.12' 'Python.Python.3.12' }
if (-not (Test-NodeOk)) { Install-WithWinget 'Node.js 20+ LTS' 'OpenJS.NodeJS.LTS' }
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { Install-WithWinget 'FFmpeg' 'Gyan.FFmpeg' }
if (-not (Get-Command espeak-ng -ErrorAction SilentlyContinue)) { Install-WithWinget 'eSpeak NG (offline AI dubbing)' 'eSpeak-NG.eSpeak-NG' }
Update-SessionPath

$py = Get-PythonCmd
if (-not $py) { throw 'Python 3.11+ is required. Install it (winget install -e --id Python.Python.3.12), then re-run setup.ps1.' }
if (-not (Test-NodeOk)) { throw 'Node.js 20+ is required. Install it (winget install -e --id OpenJS.NodeJS.LTS), then re-run setup.ps1.' }

$venvPy = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPy)) {
    Write-Step 'Creating .venv'
    $pyExe = $py[0]; $pyArgs = @($py | Select-Object -Skip 1)
    & $pyExe @pyArgs -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create .venv' }
}

Write-Step 'Installing Python dependencies'
& $venvPy -m pip install --upgrade pip
& $venvPy -m pip install -e '.[dev]'
if ($LASTEXITCODE -ne 0) { throw 'pip install failed' }

if (-not (Test-Path (Join-Path $Root '.env')) -and (Test-Path (Join-Path $Root '.env.example'))) {
    Write-Step 'Creating .env from .env.example'
    Copy-Item (Join-Path $Root '.env.example') (Join-Path $Root '.env')
}

Write-Step 'Installing and building the web app (this can take a few minutes)'
$env:CLIPPER_API_URL = 'http://127.0.0.1:8000'
Push-Location (Join-Path $Root 'web')
try {
    & npm install
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'npm run build failed' }
} finally { Pop-Location }

Write-Step 'Running CLIPPER doctor'
& $venvPy -m clipper.doctor
$doctorExit = $LASTEXITCODE
if ($doctorExit -eq 0) {
    Write-Host ''
    Write-Host 'Setup complete. Start CLIPPER with: .\start-clipper.ps1  (or double-click start-clipper.bat)' -ForegroundColor Green
} else {
    Write-Warn 'Doctor reported FAIL rows above. Fix them, then re-run setup.ps1.'
}
exit $doctorExit
