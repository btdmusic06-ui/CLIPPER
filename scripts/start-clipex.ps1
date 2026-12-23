#requires -Version 5.1
<#
  CLIPEX one-click launcher for Windows, in the same style as the TwistClip launcher.

  Started by "Start CLIPEX.bat". What it does, in order:
    1. Shows the CLIPEX banner (gradient block logo, tagline, version and build).
    2. If CLIPEX is already running (backend on 127.0.0.1:8000 and web on 127.0.0.1:3000),
       checks GitHub for updates, opens the Studio in the browser and closes.
    3. Otherwise starts the backend and the web app (same commands as start-clipper.ps1),
       shows a progress panel (timer, progress bar, Start / Run / Finish), checks GitHub
       for updates, opens the Studio and keeps this window open until Ctrl+C.

  The update check only reports; it never pulls, resets or overwrites files.
  The older start-clipper.bat / start-clipper.ps1 keep working unchanged.

  Optional arguments (mostly for testing):
    -NoBrowser     do not open the browser
    -SkipUpdate    do not check GitHub for updates on this launch
    -HoldSeconds N keep the window open N seconds after opening the browser
    -WebPort N     web port (default 3000)
    -ApiPort N     backend port (default 8000)
#>
[CmdletBinding()]
param(
  [switch]$NoBrowser,
  [switch]$SkipUpdate,
  [int]$HoldSeconds = 0,
  [int]$WebPort = 3000,
  [int]$ApiPort = 8000
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

$Root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $Root

# --------------------------------------------------------------------------- #
# Look
# --------------------------------------------------------------------------- #

$script:UiPro = $false
try {
  $script:UiPro = (-not [Console]::IsOutputRedirected) -and
    [bool]$Host.UI.SupportsVirtualTerminal -and
    (-not $env:NO_COLOR) -and
    ([int][Console]::WindowWidth -ge 76)
} catch { $script:UiPro = $false }

$script:UiEsc = [string][char]27
$script:UiBusyLen = 0
$script:UiRgb = @{
  Blue     = '56;189;248'
  Orange   = '255;107;43'
  Violet   = '168;85;247'
  Cyan     = '56;189;248'
  DarkCyan = '56;110;160'
  Green    = '74;222;128'
  Yellow   = '255;201;77'
  Red      = '255;107;94'
  White    = '245;245;247'
  Gray     = '184;185;194'
  DarkGray = '124;126;141'
}
$script:UiGlyph = @{ H = '-'; V = '|'; TL = '+'; TR = '+'; BL = '+'; BR = '+'; Full = '#'; Run = '='; Head = '>'; Empty = '.'; BarL = '['; BarR = ']'; Done = '[x] '; Now = '[>] '; Todo = '[ ] ' }
if ($script:UiPro) {
  $full = [string][char]0x2588
  $dot = [string][char]0x25CF
  $script:UiGlyph = @{
    H = [string][char]0x2500; V = [string][char]0x2502
    TL = [string][char]0x250C; TR = [string][char]0x2510; BL = [string][char]0x2514; BR = [string][char]0x2518
    Full = $full; Run = $full; Head = $full; Empty = [string][char]0x2591; BarL = ''; BarR = ''
    Done = ([string][char]0x221A + ' '); Now = ($dot + ' '); Todo = ([string][char]0x00B7 + ' ')
  }
}

function Write-Ui([string]$Text, [string]$Color = '', [switch]$NoNewline) {
  if ($script:UiPro -and $Color -and $script:UiRgb.ContainsKey($Color)) {
    Write-Host ($script:UiEsc + '[38;2;' + $script:UiRgb[$Color] + 'm' + $Text + $script:UiEsc + '[0m') -NoNewline:$NoNewline
  } elseif ($Color -and $Color -in @('Blue','Orange','Violet')) {
    $fallback = @{ Blue = 'Cyan'; Orange = 'Yellow'; Violet = 'Magenta' }[$Color]
    Write-Host $Text -ForegroundColor $fallback -NoNewline:$NoNewline
  } elseif ($Color) {
    Write-Host $Text -ForegroundColor $Color -NoNewline:$NoNewline
  } else {
    Write-Host $Text -NoNewline:$NoNewline
  }
}

function Clear-Busy {
  if ($script:UiBusyLen -gt 0) {
    Write-Host ("`r" + (' ' * $script:UiBusyLen) + "`r") -NoNewline
    $script:UiBusyLen = 0
  }
}

function Write-Mark([string]$Plain, [int]$Code, [string]$Text, [string]$Color) {
  Clear-Busy
  if ($script:UiPro) {
    Write-Ui ('   ' + [string][char]$Code + '  ') $Color -NoNewline
    $textColor = $Color
    if ($Color -eq 'Green') { $textColor = 'White' }
    Write-Ui $Text $textColor
  } else {
    Write-Host ('    [' + $Plain + '] ' + $Text)
  }
}
function Say([string]$Text, [string]$Color = 'Gray') { Clear-Busy; Write-Ui $Text $Color }
function Ok([string]$Text) { Write-Mark 'ok' 0x221A $Text 'Green' }
function Warn([string]$Text) { Write-Mark '!!' 0x0021 $Text 'Yellow' }
function Fail([string]$Text) { Write-Mark 'XX' 0x00D7 $Text 'Red' }

function Fatal([string]$Message) {
  Fail $Message
  try { Read-Host "Press Enter to close" | Out-Null } catch {}
  exit 1
}

# --------------------------------------------------------------------------- #
# Banner
# --------------------------------------------------------------------------- #

function Get-AppVersion {
  $pyproj = Join-Path $Root 'pyproject.toml'
  if (Test-Path -LiteralPath $pyproj -PathType Leaf) {
    try {
      foreach ($line in (Get-Content -LiteralPath $pyproj -ErrorAction Stop)) {
        if ($line -match '^\s*version\s*=\s*"([^"]+)"') { return $Matches[1] }
      }
    } catch {}
  }
  return '0.0.0'
}

function Invoke-Quiet([string]$FilePath, [string[]]$Arguments, [int]$TimeoutMs = 10000) {
  try {
    $si = New-Object System.Diagnostics.ProcessStartInfo
    $si.FileName = $FilePath
    $si.Arguments = ($Arguments | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    $si.RedirectStandardOutput = $true
    $si.RedirectStandardError = $true
    $si.WorkingDirectory = $Root
    try { $si.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'; $si.EnvironmentVariables['GCM_INTERACTIVE'] = 'never' } catch {}
    $p = [System.Diagnostics.Process]::Start($si)
    $outTask = $p.StandardOutput.ReadToEndAsync()
    $errTask = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($TimeoutMs)) { try { $p.Kill() } catch {}; return @{ ExitCode = -1; StdOut = '' } }
    $p.WaitForExit()
    return @{ ExitCode = $p.ExitCode; StdOut = [string]$outTask.Result; StdErr = [string]$errTask.Result }
  } catch {
    return @{ ExitCode = -1; StdOut = '' }
  }
}

function Get-GitExe {
  $c = Get-Command git.exe -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  return $null
}

function Get-LocalSha {
  $git = Get-GitExe
  if ($git -and (Test-Path -LiteralPath (Join-Path $Root '.git'))) {
    $r = Invoke-Quiet $git @('rev-parse', 'HEAD') 8000
    if ($r.ExitCode -eq 0) {
      $line = ($r.StdOut -split "\r?\n" | Select-Object -First 1)
      if ($line -and $line.Trim() -match '^[0-9a-f]{40}$') { return $line.Trim() }
    }
  }
  return $null
}

function Get-ShortSha([string]$Sha) { if ($Sha) { return $Sha.Substring(0, 7) } return 'dev' }

# Big block logo. Stand-ins: 7 = top-right corner, J = bottom-right, L = bottom-left,
# F = top-left, = horizontal double line, | vertical double line.
function Write-ProLogo {
  $rows = @(
    ' ######7##7      #######7#######7########7##7  ##7',
    '##F=====J##|        ##FJ ##F====JL==##F==JL##7##FJ ',
    '##|      ##|        ##|  #######7   ##|    L####FJ  ',
    '##|      ##|        ##|  ##F====J   ##|    ##F###7  ',
    'L######7 #######7#######7#######7########7##FJ L##7',
    ' L=====J L======JL======JL======JL=======JL=J   L=J'
  )
  $map = @{ '#' = 0x2588; '7' = 0x2557; 'J' = 0x255D; 'L' = 0x255A; 'F' = 0x2554; '=' = 0x2550; '|' = 0x2551; '\' = 0x255A; '/' = 0x255D }
  # CLIPEX brand: electric blue -> iridescent violet -> fiery orange, left to right.
  $stops = @(@(56, 189, 248), @(168, 85, 247), @(255, 107, 43))
  $width = ($rows | ForEach-Object { $_.Length } | Measure-Object -Maximum).Maximum
  foreach ($row in $rows) {
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append('   ')
    for ($i = 0; $i -lt $row.Length; $i++) {
      $c = [string]$row[$i]
      if ($c -eq ' ') { [void]$sb.Append(' '); continue }
      $t = $i / [double]($width - 1)
      if ($t -lt 0.5) { $a = $stops[0]; $b = $stops[1]; $u = $t * 2 } else { $a = $stops[1]; $b = $stops[2]; $u = ($t - 0.5) * 2 }
      $rgb = foreach ($k in 0..2) { [int]($a[$k] + ($b[$k] - $a[$k]) * $u) }
      [void]$sb.Append($script:UiEsc + '[38;2;' + ($rgb -join ';') + 'm')
      if ($map.ContainsKey($c)) { [void]$sb.Append([char]$map[$c]) } else { [void]$sb.Append($c) }
    }
    [void]$sb.Append($script:UiEsc + '[0m')
    Write-Host $sb.ToString()
  }
}

function Set-ProFont {
  try {
    Add-Type -Namespace Clipex -Name ConsoleFont -ErrorAction Stop -MemberDefinition @'
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
public struct Info { public uint Size; public uint Index; public short X; public short Y; public int Family; public int Weight;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Face; }
[DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int n);
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool GetCurrentConsoleFontEx(IntPtr h, bool max, ref Info i);
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool SetCurrentConsoleFontEx(IntPtr h, bool max, ref Info i);
public static void Smooth() {
  IntPtr h = GetStdHandle(-11);
  Info i = new Info(); i.Size = (uint)Marshal.SizeOf(i);
  if (!GetCurrentConsoleFontEx(h, false, ref i) || (i.Family & 4) != 0) return;
  i.Index = 0; i.X = 0; i.Y = 18; i.Family = 54; i.Weight = 400; i.Face = "Consolas";
  SetCurrentConsoleFontEx(h, false, ref i);
}
'@
    [Clipex.ConsoleFont]::Smooth()
  } catch {}
}

function Show-Banner {
  $version = Get-AppVersion
  $build = Get-ShortSha (Get-LocalSha)
  $tagline = 'Long videos in. Captioned short clips out.'
  if ($script:UiPro) {
    Set-ProFont
    Write-Host ''
    Write-ProLogo
    Write-Host ''
    Write-Host ('   ' + $script:UiEsc + '[48;2;245;245;247m' + $script:UiEsc + '[38;2;17;18;20m STUDIO ' + $script:UiEsc + '[0m') -NoNewline
    Write-Ui ('  ' + $tagline) 'White' -NoNewline
    Write-Ui (("v{0} {1} {2}" -f $version, [string][char]0x00B7, $build).PadLeft(18)) 'DarkGray'
    Write-Host ''
    return
  }
  Write-Host ''
  foreach ($row in @(
    '   ____ _     ___ ____  _______  __',
    '  / ___| |   |_ _|  _ \| ____\ \/ /',
    ' | |   | |    | || |_) |  _|  \  / ',
    ' | |___| |___ | ||  __/| |___ /  \ ',
    '  \____|_____|___|_|   |_____/_/\_\'
  )) { Write-Host ("  " + $row) -ForegroundColor Cyan }
  Write-Host ''
  Write-Host ("  CLIPEX STUDIO   v{0}   build {1}" -f $version, $build)
  Write-Host ("  " + $tagline)
  Write-Host ''
}

# --------------------------------------------------------------------------- #
# Progress panel: title, spinner + timer + bar + percent, Start / Run / Finish, detail
# --------------------------------------------------------------------------- #

$script:UiCanPosition = $false
try { if (-not [Console]::IsOutputRedirected) { $null = [Console]::CursorTop; $script:UiCanPosition = $true } } catch { $script:UiCanPosition = $false }
$script:PanelActive = $false
$script:PanelTop = -1
$script:PanelWidth = 90
$script:Frames = @('|', '/', '-', '\')

function Format-Elapsed([int]$Seconds) {
  if ($Seconds -lt 0) { $Seconds = 0 }
  return ('{0:00}:{1:00}' -f [int][Math]::Floor($Seconds / 60), ($Seconds % 60))
}

function Limit-Text([string]$Text, [int]$Max) {
  $t = ([string]$Text) -replace '\s+', ' '
  $t = $t.Trim()
  if ($t.Length -le $Max) { return $t }
  if ($Max -le 3) { return '' }
  return $t.Substring(0, $Max - 3) + '...'
}

function Write-Segments([object[]]$Segments) {
  foreach ($s in $Segments) { if ([string]$s.Text) { Write-Ui ([string]$s.Text) ([string]$s.Color) -NoNewline } }
}

function New-PanelRow([object[]]$Content, [int]$Width) {
  $out = @()
  $out += @{ Text = ('  ' + $script:UiGlyph.V + ' '); Color = 'DarkGray' }
  $used = 0
  foreach ($seg in $Content) {
    if ($used -ge $Width) { break }
    $text = [string]$seg.Text
    if ($text.Length -gt ($Width - $used)) { $text = $text.Substring(0, $Width - $used) }
    $out += @{ Text = $text; Color = $seg.Color }
    $used += $text.Length
  }
  if ($used -lt $Width) { $out += @{ Text = (' ' * ($Width - $used)); Color = '' } }
  $out += @{ Text = (' ' + $script:UiGlyph.V); Color = 'DarkGray' }
  return $out
}

function Write-Panel {
  param([string]$Title, [int]$Elapsed, [int]$Percent, [int]$Stage, [string]$Detail, [int]$Tick, [switch]$Done)
  if (-not $script:UiPro -or -not $script:UiCanPosition) { return }
  $g = $script:UiGlyph
  $cw = 100
  try { if ([Console]::WindowWidth -gt 0) { $cw = [Console]::WindowWidth } } catch {}
  $inner = 92
  if ($cw -lt 100) { $inner = $cw - 6 }
  $contentWidth = $inner - 2

  # row 1: spinner, timer, bar, percent
  $barWidth = 24
  if ($contentWidth -lt 72) { $barWidth = 16 }
  $p = [int][Math]::Max(0, [Math]::Min(100, $Percent))
  $filled = [int][Math]::Floor(($p * $barWidth) / 100)
  $r1 = @()
  $r1 += @{ Text = ' '; Color = '' }
  $r1 += @{ Text = $(if ($Done) { [string][char]0x221A } else { $script:Frames[$Tick % 4] }); Color = 'Cyan' }
  $r1 += @{ Text = '  '; Color = '' }
  $r1 += @{ Text = (Format-Elapsed $Elapsed); Color = 'White' }
  $r1 += @{ Text = '  '; Color = '' }
  if ($filled -gt 0) { $r1 += @{ Text = ($g.Full * $filled); Color = 'Cyan' } }
  if ($filled -lt $barWidth) {
    $r1 += @{ Text = $g.Head; Color = 'White' }
    if ($barWidth - $filled - 1 -gt 0) { $r1 += @{ Text = ($g.Empty * ($barWidth - $filled - 1)); Color = 'DarkGray' } }
  }
  $r1 += @{ Text = (' {0,3}%' -f $p); Color = 'White' }

  # row 2: steps
  $stages = @('Start', 'Run', 'Finish')
  $r2 = @()
  $r2 += @{ Text = ' '; Color = '' }
  for ($i = 0; $i -lt $stages.Count; $i++) {
    if ($i -gt 0) { $r2 += @{ Text = '  '; Color = '' } }
    if ($Stage -gt $i) {
      $r2 += @{ Text = $g.Done; Color = 'DarkGray' }; $r2 += @{ Text = $stages[$i]; Color = 'Gray' }
    } elseif ($Stage -eq $i) {
      $r2 += @{ Text = $g.Now; Color = 'Cyan' }; $r2 += @{ Text = $stages[$i]; Color = 'Cyan' }
    } else {
      $r2 += @{ Text = $g.Todo; Color = 'DarkGray' }; $r2 += @{ Text = $stages[$i]; Color = 'DarkGray' }
    }
  }

  # row 3: detail
  $r3 = @(@{ Text = ' '; Color = '' }, @{ Text = (Limit-Text $Detail $contentWidth); Color = 'Gray' })

  $row1 = New-PanelRow $r1 $contentWidth
  $row2 = New-PanelRow $r2 $contentWidth
  $row3 = New-PanelRow $r3 $contentWidth

  if (-not $script:PanelActive) {
    $label = '-- ' + $Title + ' '
    $dash = [Math]::Max(0, $inner - $label.Length)
    $top = @(@{ Text = ('  ' + $g.TL + ($g.H * 2) + ' '); Color = 'DarkGray' }, @{ Text = $Title; Color = 'Cyan' }, @{ Text = (' ' + ($g.H * $dash) + $g.TR); Color = 'DarkGray' })
    $bottom = @(@{ Text = ('  ' + $g.BL + ($g.H * $inner) + $g.BR); Color = 'DarkGray' })
    Write-Segments $top; Write-Host ''
    Write-Segments $row1; Write-Host ''
    Write-Segments $row2; Write-Host ''
    Write-Segments $row3; Write-Host ''
    Write-Segments $bottom
    $script:PanelTop = [Math]::Max(0, [int][Console]::CursorTop - 4)
    $script:PanelActive = $true
    $script:PanelWidth = $contentWidth
  } else {
    $t = [int]$script:PanelTop
    [Console]::SetCursorPosition(0, $t + 1); Write-Segments $row1
    [Console]::SetCursorPosition(0, $t + 2); Write-Segments $row2
    [Console]::SetCursorPosition(0, $t + 3); Write-Segments $row3
  }
}

function Close-Panel {
  if ($script:PanelActive) {
    # Wipe the panel so finished steps do not pile up as old panels.
    try {
      $w = [Math]::Max(10, [int][Console]::WindowWidth - 1)
      for ($row = 0; $row -lt 5; $row++) {
        [Console]::SetCursorPosition(0, [int]$script:PanelTop + $row)
        Write-Host (' ' * $w) -NoNewline
      }
      [Console]::SetCursorPosition(0, [int]$script:PanelTop)
    } catch {}
    $script:PanelActive = $false
  }
}

# --------------------------------------------------------------------------- #
# Checks
# --------------------------------------------------------------------------- #

function Test-Http([string]$Url, [int]$TimeoutSec = 3) {
  try {
    $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSec
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

function Test-PortBusy([int]$Port) {
  try { return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) } catch { return $false }
}

function Get-RemoteSha {
  $git = Get-GitExe
  if (-not $git) { return $null }
  $branch = 'main'
  $r = Invoke-Quiet $git @('ls-remote', '--heads', 'origin', "refs/heads/$branch") 15000
  if ($r.ExitCode -eq 0) {
    $m = [regex]::Match([string]$r.StdOut, '(?m)^([0-9a-f]{40})\s+refs/heads/')
    if ($m.Success) { return $m.Groups[1].Value }
  }
  return $null
}

# Read-only update check with the progress panel. Never changes files.
function Show-UpdateCheck([datetime]$Started, [int]$Stage) {
  if ($SkipUpdate) { return }
  $tick = 0
  $job = $null
  try {
    $job = Start-Job -ScriptBlock {
      param($root)
      Set-Location -LiteralPath $root
      $env:GIT_TERMINAL_PROMPT = '0'
      $out = & git ls-remote --heads origin refs/heads/main 2>$null
      if ($LASTEXITCODE -eq 0 -and $out) { return ([string]($out | Select-Object -First 1)).Split()[0] }
      return ''
    } -ArgumentList $Root
  } catch { $job = $null }

  $remote = $null
  if ($job) {
    $deadline = (Get-Date).AddSeconds(16)
    while ($job.State -eq 'Running' -and (Get-Date) -lt $deadline) {
      $el = [int]((Get-Date) - $Started).TotalSeconds
      $pct = [Math]::Min(60, 10 + $tick * 4)
      Write-Panel -Title 'Checking GitHub for updates' -Elapsed $el -Percent $pct -Stage $Stage -Detail 'Contacting GitHub...' -Tick $tick
      $tick++
      Start-Sleep -Milliseconds 120
    }
    if ($job.State -eq 'Running') { try { Stop-Job $job } catch {} }
    else { try { $remote = [string](Receive-Job $job) } catch { $remote = $null } }
    try { Remove-Job $job -Force } catch {}
  } else {
    $remote = Get-RemoteSha
  }
  if ($remote -and $remote -notmatch '^[0-9a-f]{40}$') { $remote = $null }

  $local = Get-LocalSha
  $el = [int]((Get-Date) - $Started).TotalSeconds
  if (-not $remote) {
    Write-Panel -Title 'Checking GitHub for updates' -Elapsed $el -Percent 60 -Stage $Stage -Detail 'Could not reach GitHub' -Tick $tick
    Start-Sleep -Milliseconds 300
    Close-Panel
    Warn 'Update check skipped (could not reach GitHub). Starting the installed version.'
    return
  }
  $newer = $false
  if ($local -and $local -ne $remote) {
    $git = Get-GitExe
    $anc = Invoke-Quiet $git @('merge-base', '--is-ancestor', $remote, 'HEAD') 10000
    $newer = ($anc.ExitCode -ne 0)
    if ($newer) {
      # Only newer if the remote commit is not already contained and local is not simply ahead.
      $has = Invoke-Quiet $git @('cat-file', '-e', ($remote + '^{commit}')) 5000
      if ($has.ExitCode -eq 0) {
        $anc2 = Invoke-Quiet $git @('merge-base', '--is-ancestor', 'HEAD', $remote) 10000
        $newer = ($anc2.ExitCode -eq 0)
      }
    }
  }
  Write-Panel -Title 'Checking GitHub for updates' -Elapsed $el -Percent 65 -Stage $Stage -Detail $(if ($newer) { 'A newer version is on GitHub (' + (Get-ShortSha $remote) + ')' } else { 'CLIPEX is up to date' }) -Tick $tick
  Start-Sleep -Milliseconds 300
  Close-Panel
  if ($newer) {
    Warn ("A newer version of CLIPEX is on GitHub (" + (Get-ShortSha $remote) + "). Nothing was changed; update when you are ready.")
  } else {
    Ok ("CLIPEX is up to date (" + (Get-ShortSha $local) + ")")
  }
}

function Open-Browser([string]$Url) {
  try { Start-Process $Url | Out-Null } catch { Warn "Could not open the browser automatically. Open this address yourself: $Url" }
}

function Write-ReadyCard([string]$Url) {
  if (-not $script:UiPro) { Write-Host ''; Write-Host "  CLIPEX is running: $Url   (Ctrl+C to stop)"; return }
  $g = $script:UiGlyph
  Write-Host ''
  Write-Ui ('  ' + $g.TL + ($g.H * 68) + $g.TR) 'DarkCyan'
  foreach ($pair in @(@('Studio', $Url, 'Cyan'), @('Backend', "http://127.0.0.1:$ApiPort", 'Gray'), @('Folder', $Root, 'Gray'))) {
    $v = [string]$pair[1]
    if ($v.Length -gt 53) { $v = $v.Substring(0, 17) + '...' + $v.Substring($v.Length - 33) }
    Write-Ui ('  ' + $g.V) 'DarkCyan' -NoNewline
    Write-Ui ('  {0,-11}' -f $pair[0]) 'DarkGray' -NoNewline
    Write-Ui $v.PadRight(55) $pair[2] -NoNewline
    Write-Ui $g.V 'DarkCyan'
  }
  Write-Ui ('  ' + $g.BL + ($g.H * 68) + $g.BR) 'DarkCyan'
  Write-Host ''
  Write-Ui '   Keep this window open while you use CLIPEX. Press Ctrl+C to stop.' 'DarkGray'
  Write-Host ''
}

# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #

$backend = $null
$web = $null
$started = Get-Date
$studioUrl = "http://127.0.0.1:$WebPort/studio?splash=1"
try { $Host.UI.RawUI.WindowTitle = 'CLIPEX' } catch {}

try {
  Show-Banner

  $apiUp = Test-Http "http://127.0.0.1:$ApiPort/api/capabilities"
  $webUp = Test-Http "http://127.0.0.1:$WebPort/studio" 6

  if ($apiUp -and $webUp) {
    Ok "CLIPEX is already running at http://localhost:$WebPort/studio"
    Show-UpdateCheck -Started $started -Stage 2
    if (-not $NoBrowser) { Open-Browser $studioUrl }
    if ($HoldSeconds -gt 0) { Start-Sleep -Seconds $HoldSeconds }
    return
  }

  # Start: backend
  $tick = 0
  Write-Panel -Title 'Starting CLIPEX' -Elapsed 0 -Percent 5 -Stage 0 -Detail 'Checking the local engine' -Tick $tick
  $venvPy = Join-Path $Root '.venv\Scripts\python.exe'
  if (-not $apiUp) {
    if (-not (Test-Path -LiteralPath $venvPy)) { Close-Panel; Fatal 'CLIPEX is not set up yet. Run setup.ps1 first, then start CLIPEX again.' }
    if (Test-PortBusy $ApiPort) { Close-Panel; Fatal "Port $ApiPort is used by another program that is not the CLIPEX backend." }
    $keyFile = Join-Path $env:LOCALAPPDATA 'ClipperGpu\worker.dpapi'
    try {
      if (Test-Path -LiteralPath $keyFile) {
        $secure = Get-Content -LiteralPath $keyFile | ConvertTo-SecureString
        $env:CLIPPER_GPU_KEY = [Net.NetworkCredential]::new('', $secure).Password
      }
      $env:CLIPPER_API_URL = "http://127.0.0.1:$ApiPort"
      $backend = Start-Process -FilePath $venvPy -ArgumentList @('-m', 'clipper.serve') -WorkingDirectory $Root -WindowStyle Hidden -PassThru
    } finally {
      Remove-Item Env:CLIPPER_GPU_KEY -ErrorAction SilentlyContinue
    }
  }

  # Run: web
  if (-not $webUp) {
    if (Test-PortBusy $WebPort) { Close-Panel; Fatal "Port $WebPort is used by another program that is not the CLIPEX web app." }
    $nextBin = Join-Path $Root 'web\node_modules\next\dist\bin\next'
    if (-not (Test-Path -LiteralPath (Join-Path $Root 'web\.next'))) { Close-Panel; Fatal 'The CLIPEX web app is not built yet. Run setup.ps1 first.' }
    $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $nodeExe) { Close-Panel; Fatal 'Node.js was not found on this PC.' }
    $logDir = Join-Path $env:LOCALAPPDATA 'ClipperGpu'
    New-Item -ItemType Directory -Force -Path $logDir | Out-Null
    $web = Start-Process -FilePath $nodeExe -ArgumentList @("`"$nextBin`"", 'start', '-H', '127.0.0.1', '-p', "$WebPort") -WorkingDirectory (Join-Path $Root 'web') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logDir\clipex-web.log" -RedirectStandardError "$logDir\clipex-web.err.log"
  }

  $deadline = (Get-Date).AddSeconds(150)
  while ((Get-Date) -lt $deadline) {
    $apiUp = Test-Http "http://127.0.0.1:$ApiPort/api/capabilities" 2
    $webUp = Test-Http "http://127.0.0.1:$WebPort/studio" 3
    $el = [int]((Get-Date) - $started).TotalSeconds
    $pct = 10 + $(if ($apiUp) { 20 } else { 0 }) + $(if ($webUp) { 20 } else { 0 })
    $stage = $(if ($apiUp) { 1 } else { 0 })
    $detail = $(if (-not $apiUp) { 'Starting the CLIPEX backend' } elseif (-not $webUp) { 'Starting the CLIPEX Studio' } else { 'CLIPEX is ready' })
    Write-Panel -Title 'Starting CLIPEX' -Elapsed $el -Percent $pct -Stage $stage -Detail $detail -Tick $tick
    if (-not $script:UiPro) { Write-Host ("  " + $detail) }
    $tick++
    if ($apiUp -and $webUp) { break }
    if ($backend -and $backend.HasExited) { Close-Panel; Fatal 'The CLIPEX backend stopped while starting. Run: .venv\Scripts\python.exe -m clipper.doctor' }
    if ($web -and $web.HasExited) { Close-Panel; Fatal 'The CLIPEX web app stopped while starting. Try re-running setup.ps1.' }
    Start-Sleep -Milliseconds 250
  }
  Close-Panel
  if (-not ($apiUp -and $webUp)) { Fatal 'CLIPEX did not start in time. Run: .venv\Scripts\python.exe -m clipper.doctor' }
  Ok "CLIPEX backend is running on http://127.0.0.1:$ApiPort"
  Ok "CLIPEX Studio is running on http://localhost:$WebPort/studio"

  Show-UpdateCheck -Started $started -Stage 2

  $el = [int]((Get-Date) - $started).TotalSeconds
  Write-Panel -Title 'Starting CLIPEX' -Elapsed $el -Percent 100 -Stage 3 -Detail 'Opening CLIPEX Studio' -Tick 0 -Done
  Start-Sleep -Milliseconds 500
  Close-Panel
  if (-not $NoBrowser) { Open-Browser $studioUrl }
  Write-ReadyCard "http://localhost:$WebPort/studio"

  if (-not $backend -and -not $web) { return }
  while ($true) {
    if ($backend -and $backend.HasExited) { break }
    if ($web -and $web.HasExited) { break }
    Start-Sleep -Seconds 1
  }
  Warn 'A CLIPEX process exited; shutting down.'
}
finally {
  foreach ($p in @($web, $backend)) {
    if ($p -and -not $p.HasExited) { & taskkill /PID $p.Id /T /F 2>$null | Out-Null }
  }
}
