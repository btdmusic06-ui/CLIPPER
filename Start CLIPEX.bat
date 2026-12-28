@echo off
setlocal EnableExtensions DisableDelayedExpansion
title CLIPEX Studio - Startup
set "CLIPEX_EXE=%LOCALAPPDATA%\Programs\CLIPEX\CLIPEX.exe"

rem Keep the existing automation check: report installed version and path only.
if /I "%~1"=="--check" (
  if not exist "%CLIPEX_EXE%" (
    echo CLIPEX Studio is not installed. Download the current Windows release:
    echo https://clipper.chaseros.eu/download/windows
    pause
    exit /b 1
  )
  powershell.exe -NoLogo -NoProfile -Command "Write-Host ('CLIPEX Studio ' + (Get-Item -LiteralPath $env:CLIPEX_EXE).VersionInfo.FileVersion); Write-Host $env:CLIPEX_EXE"
  exit /b %ERRORLEVEL%
)

rem The startup report is self-contained below. No separate visible launcher.
set "CLIPEX_STARTUP_SCRIPT=%~f0"
set "CLIPEX_STARTUP_MODE=launch"
if /I "%~1"=="--startup-check" set "CLIPEX_STARTUP_MODE=check"
if /I "%CLIPEX_STARTUP_MODE%"=="launch" color 0A
powershell.exe -NoLogo -NoProfile -Command "$text=[IO.File]::ReadAllText($env:CLIPEX_STARTUP_SCRIPT); $mark=':CLIPEX_STARTUP_PAYLOAD'; $i=$text.LastIndexOf($mark,[StringComparison]::Ordinal); if ($i -lt 0) { exit 2 }; & ([ScriptBlock]::Create($text.Substring($i+$mark.Length)))"
set "CLIPEX_RC=%ERRORLEVEL%"
if /I "%CLIPEX_STARTUP_MODE%"=="check" exit /b %CLIPEX_RC%
if not "%CLIPEX_RC%"=="0" pause
exit /b %CLIPEX_RC%

:CLIPEX_STARTUP_PAYLOAD
$ErrorActionPreference = 'Stop'
$dryRun = $env:CLIPEX_STARTUP_MODE -eq 'check'
function Stage([string]$number,[string]$label) {
    Write-Host ''
    Write-Host (' [' + $number + '/05] ' + $label) -ForegroundColor White
}
function Good([string]$message) {
    Write-Host '   [ OK ] ' -ForegroundColor Green -NoNewline
    Write-Host $message -ForegroundColor White
}
function Info([string]$message) {
    Write-Host '   [INFO] ' -ForegroundColor DarkGray -NoNewline
    Write-Host $message -ForegroundColor Gray
}
function Notice([string]$message) {
    Write-Host '   [WAIT] ' -ForegroundColor Yellow -NoNewline
    Write-Host $message -ForegroundColor White
}
function Fail([string]$message) {
    Write-Host '   [FAIL] ' -ForegroundColor Red -NoNewline
    Write-Host $message -ForegroundColor White
}
function NonemptyFile([string]$path) {
    return ((Test-Path -LiteralPath $path -PathType Leaf) -and ((Get-Item -LiteralPath $path).Length -gt 0))
}

try {
    Write-Host ''
    @(
        '      CCCCC  LL      IIIII  PPPPP  EEEEE  XX   XX',
        '     CC      LL        I    PP  PP EE      XX XX ',
        '     CC      LL        I    PPPPP  EEEE     XXX  ',
        '     CC      LL        I    PP     EE      XX XX ',
        '      CCCCC  LLLLL   IIIII  PP     EEEEE  XX   XX'
    ) | ForEach-Object { Write-Host $_ -ForegroundColor Green }
    Write-Host '      A I   V I D E O   S T U D I O   /   W I N D O W S' -ForegroundColor White
    Write-Host '  ----------------------------------------------------------' -ForegroundColor DarkGray

    Stage '01' 'Installed application'
    $exe = $env:CLIPEX_EXE
    if (-not (NonemptyFile $exe)) {
        Fail 'The installed CLIPEX executable was not found.'
        Info 'Get the Windows release at https://clipper.chaseros.eu/download/windows'
        exit 1
    }
    $version = (Get-Item -LiteralPath $exe).VersionInfo.FileVersion
    if ([string]::IsNullOrWhiteSpace($version)) {
        Notice 'Installed application found; version metadata unavailable.'
    } else {
        Good ('CLIPEX Studio v' + $version + ' installed')
    }
    Info 'Native Windows build, not the legacy browser launcher.'

    Stage '02' 'Desktop runtime'
    $install = Split-Path -Parent $exe
    $desktopFiles = @(
        'resources\app.asar',
        'resources\bin\uv.exe',
        'resources\engine\requirements.txt',
        'resources\engine\clipper\desktop_serve.py',
        'icudtl.dat',
        'resources.pak',
        'v8_context_snapshot.bin',
        'libEGL.dll',
        'libGLESv2.dll'
    )
    $missing = @($desktopFiles | Where-Object { -not (NonemptyFile (Join-Path $install $_)) })
    if ($missing.Count -gt 0) {
        Fail ('Missing packaged runtime file(s): ' + ($missing -join ', '))
        Info 'Repair the installed application before launching.'
        exit 1
    }
    Good ('Bundled desktop and engine files present (' + $desktopFiles.Count + '/' + $desktopFiles.Count + ')')

    Stage '03' 'Local video tools'
    $engine = Join-Path $env:LOCALAPPDATA 'CLIPPER\engine'
    $pythonOk = NonemptyFile (Join-Path $engine 'venv\Scripts\python.exe')
    $ffmpegOk = (NonemptyFile (Join-Path $engine 'ffmpeg\bin\ffmpeg.exe')) -and (NonemptyFile (Join-Path $engine 'ffmpeg\bin\ffprobe.exe'))
    if ($pythonOk) { Good 'CLIPEX Python environment found' }
    else { Notice 'Python environment is not installed yet.' }
    if ($ffmpegOk) { Good 'FFmpeg and FFprobe found' }
    else { Notice 'FFmpeg or FFprobe is not installed yet.' }

    Stage '04' 'AI engine configuration'
    $markerOk = $false
    try {
        $ready = Get-Content -LiteralPath (Join-Path $engine 'ready.json') -Raw | ConvertFrom-Json
        $req = [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes((Join-Path $install 'resources\engine\requirements.txt')))
        $req = $req.Replace("`r`n","`n").Replace("`r","`n")
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            $lf = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($req)))).Replace('-','').ToLowerInvariant()
            $crlf = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($req.Replace("`n","`r`n"))))).Replace('-','').ToLowerInvariant()
            $markerOk = $ready.requirements -ceq $lf -or $ready.requirements -ceq $crlf
        } finally { $sha.Dispose() }
    } catch { $markerOk = $false }
    $setupReady = $pythonOk -and $ffmpegOk -and $markerOk
    if ($setupReady) { Good 'Installed engine configuration matches bundled requirements.' }
    else { Notice 'A one-time engine setup or repair may be needed.' }
    Info 'Studio starts and validates its own local engine after launch.'

    Stage '05' 'Updates and launch'
    Info 'Online update status not checked by this launcher.'
    Info 'No downloads, updates or service changes performed.'
    Write-Host '  ----------------------------------------------------------' -ForegroundColor DarkGray
    if ($dryRun) {
        if (-not $setupReady) { Notice 'Setup needed; diagnostic only, nothing launched.'; exit 10 }
        Good 'Startup checks complete. Diagnostic only; nothing launched.'
        exit 0
    }

    if (-not $setupReady) {
        Notice 'Open CLIPEX to review its optional engine setup?'
        Info 'No package download will be started by this launcher.'
        $answer = Read-Host '   Type Y to open Studio, or press Enter to cancel'
        if ($answer -notmatch '^(y|yes)$') {
            Info 'Startup canceled. Nothing changed.'
            exit 0
        }
        # App setup requires its own separate approval; do not auto-start it.
        $env:CLIPPER_SETUP_AUTOSTART = '0'
    }

    Good 'Opening CLIPEX Studio...'
    Start-Process -FilePath $exe -ErrorAction Stop
    Info 'Launch requested. Studio will complete engine checks.'
    # Leave the truthful status readable briefly without inventing progress.
    Start-Sleep -Seconds 3
    exit 0
} catch {
    Fail 'Startup could not be completed. Run Start CLIPEX.bat --startup-check to diagnose.'
    exit 1
}

