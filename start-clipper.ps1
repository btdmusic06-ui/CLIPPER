<#
.SYNOPSIS
  Starts CLIPPER locally: FastAPI on 127.0.0.1:8000 and Next.js on 127.0.0.1:3000,
  then opens the Studio. Press Ctrl+C to stop both.
.PARAMETER BackendOnly
  Start just the backend in the background, or reuse it if it is already running.
.PARAMETER NoBrowser
  Do not open the browser.
#>
[CmdletBinding()]
param([switch]$NoBrowser, [switch]$BackendOnly, [switch]$DisableQr)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
Set-Location $Root

function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }

$venvPy = Join-Path $Root '.venv\Scripts\python.exe'
if ($BackendOnly -and -not (Test-Path $venvPy)) { throw 'Set up CLIPPER before starting the GPU backend.' }
if (-not $BackendOnly -and (-not (Test-Path $venvPy) -or -not (Test-Path (Join-Path $Root 'web\.next')))) {
    Write-Step 'First run detected - running setup.ps1'
    & (Join-Path $Root 'setup.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Setup did not finish successfully.' }
}

# Refresh PATH and add eSpeak NG if installed
$machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
$user = [Environment]::GetEnvironmentVariable('Path', 'User')
$env:Path = (@($machine, $user, $env:Path) | Where-Object { $_ }) -join ';'
$espeak = Join-Path $env:ProgramFiles 'eSpeak NG'
if ((Test-Path $espeak) -and ($env:Path -notlike "*$espeak*")) { $env:Path = "$env:Path;$espeak" }

# Load .env (KEY=VALUE lines, # comments ignored)
$envFile = Join-Path $Root '.env'
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
        $t = $line.Trim()
        if (-not $t -or $t.StartsWith('#') -or -not $t.Contains('=')) { continue }
        $k, $v = $t.Split('=', 2)
        $k = $k.Trim(); $v = $v.Trim().Trim('"').Trim("'")
        if ($k -and $v) { Set-Item -Path "Env:$k" -Value $v }
    }
}
$env:CLIPPER_API_URL = 'http://127.0.0.1:8000'

function Wait-Http([string]$url, [int]$timeoutSec = 120) {
    $deadline = (Get-Date).AddSeconds($timeoutSec)
    while ((Get-Date) -lt $deadline) {
        try {
            $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
            if ($r.StatusCode -eq 200) { return $true }
        } catch { }
        Start-Sleep -Milliseconds 700
    }
    return $false
}

$backend = $null; $web = $null
try {
    if (Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue) {
        if ($BackendOnly) { return }
        Write-Step 'Reusing the running backend on port 8000'
    } else {
        Write-Step 'Starting CLIPPER backend on http://127.0.0.1:8000'
        $keyFile = Join-Path $env:LOCALAPPDATA 'ClipperGpu\worker.dpapi'
        try {
            if (Test-Path -LiteralPath $keyFile) {
                $secure = Get-Content -LiteralPath $keyFile | ConvertTo-SecureString
                $env:CLIPPER_GPU_KEY = [Net.NetworkCredential]::new('', $secure).Password
            }
            if ($BackendOnly) {
                $logs = Join-Path $env:LOCALAPPDATA 'ClipperGpu'
                New-Item -ItemType Directory -Force -Path $logs | Out-Null
                # Hosted website only. Set after .env loading and before the Python child.
                # The desktop app uses its separate launcher; do not change its session flags.
                $priorSecure = [Environment]::GetEnvironmentVariable('CLIPPER_COOKIE_SECURE', 'Process')
                $priorQr = [Environment]::GetEnvironmentVariable('CLIPPER_QR_SIGN_IN', 'Process')
                try {
                    $env:CLIPPER_COOKIE_SECURE = '1'
                    $env:CLIPPER_QR_SIGN_IN = if ($DisableQr) { '0' } else { '1' }
                    Start-Process -FilePath $venvPy -ArgumentList @('-m', 'clipper.serve') -WorkingDirectory $Root -WindowStyle Hidden -RedirectStandardOutput "$logs\backend.log" -RedirectStandardError "$logs\backend.err.log"
                } finally {
                    [Environment]::SetEnvironmentVariable('CLIPPER_COOKIE_SECURE', $priorSecure, 'Process')
                    [Environment]::SetEnvironmentVariable('CLIPPER_QR_SIGN_IN', $priorQr, 'Process')
                }
                return
            }
            $backend = Start-Process -FilePath $venvPy -ArgumentList @('-m', 'clipper.serve') -WorkingDirectory $Root -NoNewWindow -PassThru
        } finally {
            Remove-Item Env:CLIPPER_GPU_KEY -ErrorAction SilentlyContinue
        }
    }

    Write-Step 'Starting CLIPPER web on http://127.0.0.1:3000'
    $nextBin = Join-Path $Root 'web\node_modules\next\dist\bin\next'
    $nodeExe = (Get-Command node).Source
    $web = Start-Process -FilePath $nodeExe -ArgumentList @("""$nextBin""", 'start', '-H', '127.0.0.1', '-p', '3000') -WorkingDirectory (Join-Path $Root 'web') -NoNewWindow -PassThru

    if (-not (Wait-Http 'http://127.0.0.1:8000/api/capabilities')) { throw 'Backend did not respond on :8000. Run: .venv\Scripts\python.exe -m clipper.doctor' }
    if (-not (Wait-Http 'http://127.0.0.1:3000/studio')) { throw 'Web app did not respond on :3000. Try re-running setup.ps1.' }

    Write-Host ''
    Write-Host 'CLIPPER is running: http://127.0.0.1:3000/studio   (Ctrl+C to stop)' -ForegroundColor Green
    if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:3000/studio' }

    while ((-not $backend -or -not $backend.HasExited) -and -not $web.HasExited) { Start-Sleep -Seconds 1 }
    Write-Host 'A CLIPPER process exited; shutting down.' -ForegroundColor Yellow
}
finally {
    foreach ($p in @($web, $backend)) {
        if ($p -and -not $p.HasExited) {
            & taskkill /PID $p.Id /T /F 2>$null | Out-Null
        }
    }
    if (-not $BackendOnly) { Write-Host 'CLIPPER launcher exited.' }
}
