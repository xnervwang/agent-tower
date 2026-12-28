// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The launcher on Windows: <base>\bin\start-host.ps1 (dirs.js base), a Windows PowerShell 5.1 script that the scheduled
 * task of schtasks.js runs when the user signs in and every few minutes, so that the conversation host runs while no
 * VS Code window is open. It takes the same steps as the sh launcher of launcher.js:
 *
 *   1. Leaves when a host runs: the host's named pipe (dirs.js socket) is listed under \\.\pipe\, which lists a pipe
 *      only while a server holds it and connects to nothing; else the process named in host.lock\instance.json or an
 *      instance's state.json runs a main.js of src\agent-host and began no later than a minute after the time written
 *      beside it (Win32_Process: CommandLine, CreationDate).
 *   2. Removes its scheduled task, then itself and the files beside it, when no editor keeps a copy of Agent Tower in
 *      an extensions folder (as the sh launcher judges it, the lists of what each profile has installed read as
 *      profile-lists.js reads them, from the user data folders start-host.json names). When neither the host's copy
 *      nor a Node is left while a copy is still kept, it keeps its task and logs nothing-to-start, which the next
 *      window reports (summary.js).
 *   3. Leaves when run\<host>\stopped.json is there.
 *   4. Starts the host with the main.js of run\<host>\build.json, by running that copy's own launch.js (--start) with
 *      the Node copied under a runtime folder, else the one noted in run\<host>\host-node (launcher.js noteNode(): on a
 *      desktop usually VS Code's program, run with ELECTRON_RUN_AS_NODE=1), else a Node of 20 or later on PATH. launch.js
 *      starts it as a window does, detached, with no window and its output appended to run\<host>\host.log, which
 *      Windows PowerShell cannot give a process it leaves running.
 * and logs to run\<host>\launcher.log with the words of the sh launcher.
 *
 * Why PowerShell and not a .cmd: a batch file cannot read a process's command line or start time (wmic, which could,
 * is no longer installed by default from Windows 11 24H2), cannot parse JSON, and cmd reads a .cmd in the console's
 * code page, so a path with letters outside it (a user name in Chinese) breaks in it. PowerShell reads its paths from
 * start-host.json as UTF-8, and gets the script's own path from the task's command line, which is Unicode.
 *
 * What the script needs that the extension knows, it gets from start-host.json beside it (configOf()), written with
 * it: the extension's id, the task's name, run\<host>\ (dirs.js hostName(), which the script would not work out the same
 * way), the pipe's name, the editors' extensions folders under the user's profile, and for each of those whose editor
 * profile-lists.js knows, the editor's user data folder (userData: [{ extensions, userData }]), found with the
 * environment of the window or host that writes the file, which has %APPDATA%. Its text is the same for every
 * folder <base>, which it takes from its own path; it is ASCII and uses no PowerShell escape character, as Windows
 * PowerShell 5.1 reads a script without a byte order mark in the system's code page.
 *
 * "check" as the first argument says "ok" when the script can run here, in full language mode, and read
 * start-host.json, and starts nothing: schtasks.js runs it so before it makes the task, so that a policy that keeps
 * the script from running (an execution policy set by Group Policy, which -ExecutionPolicy Bypass does not override,
 * or constrained language mode) fails the entry where the user is told, not later where nobody looks.
 */
const path = require('path');
const { EDITORS } = require('../../chat/src/shared/installed-copies');
const { userDataOf } = require('./profile-lists');
const dirsOf = require('./dirs');

const NAME = 'start-host.ps1';
const CONFIG = 'start-host.json';
const CONFIG_FORMAT = 1;
const TASK_PREFIX = 'AgentTower-autostart-';

const taskNameOf = (id) => `${TASK_PREFIX}${id}`;

/* What start-host.json says for the folders `d` (dirs.js, of Windows), the extension `id`, the user's profile folder
   `home`, and the environment `env` that %APPDATA% is read from. */
function configOf(d, { id, home, editors = EDITORS, env = process.env }) {
  const roots = editors.map((e) => path.win32.join(home, e, 'extensions'));
  return {
    format: CONFIG_FORMAT,
    extension: id,
    task: taskNameOf(dirsOf.hashOf(d.base)),
    run: d.run,
    pipe: path.win32.basename(String(d.socket || '')),
    roots,
    userData: roots.map((r) => ({ extensions: r, userData: userDataOf(r, { home, env, platform: 'win32' }) })).filter((x) => x.userData),
  };
}

/* The launcher's text. */
function script() {
  return String.raw`# Agent Tower's launcher on Windows, run by Windows PowerShell 5.1
# agent-tower launcher format=1
#
# Starts Agent Tower's conversation host while none runs, so that its scheduled tasks run with no VS Code window open.
# Agent Tower wrote this file, start-host.json beside it and the scheduled task that runs it (the task's description
# ends in "agent-tower autostart <id>"), and removes them when no scheduled task needs them. This launcher removes them
# itself once Agent Tower is not installed.
#
#   powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File <base>\bin\start-host.ps1 task|check <id>
#
# "check" says ok when this script can run here and read start-host.json, and starts nothing.
# It writes what it did to <base>\run\<host>\launcher.log.
param([string]$Via = '', [string]$Id = '')

if ($Id -notmatch '^[0-9a-f]{16}$') { Write-Output 'start-host: the second argument is the id its scheduled task names'; exit 64 }
$mode = [string]$ExecutionContext.SessionState.LanguageMode
if ($mode -ne 'FullLanguage') { Write-Output ('start-host: Windows PowerShell runs this script in ' + $mode + ' mode'); exit 65 }

$bin = Split-Path -Parent $PSCommandPath
$base = Split-Path -Parent $bin
$utf8 = New-Object System.Text.UTF8Encoding $false
$tab = [string][char]9
$nl = [string][char]10

function ReadText([string]$file) {
  try { return [IO.File]::ReadAllText($file, $utf8) } catch { return $null }
}
function ReadJson([string]$file) {
  $t = ReadText $file
  if ($null -eq $t) { return $null }
  try { return ($t | ConvertFrom-Json) } catch { return $null }
}
# Whether $file, the main.js of a copy of the host (install.js), is that of a whole copy, as install.js wholeCopy() judges
# one: its MANIFEST.json names the build its folder is named after (<version>-<hash>), and every file it lists is there.
# A copy whose removal stopped part way can keep its main.js and lose files its host loads, and a host started from it
# fails as it loads them.
function WholeCopy([string]$file) {
  if (-not [IO.File]::Exists($file)) { return $false }
  $dir = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $file))
  if (-not ((Split-Path -Leaf $dir) -cmatch '-([0-9a-f]{12})$')) { return $false }
  $hash = $Matches[1]
  $m = ReadJson (Join-Path $dir 'MANIFEST.json')
  if ($null -eq $m -or [string]$m.hash -cne $hash -or $null -eq $m.files) { return $false }
  foreach ($f in @($m.files)) {
    $f = [string]$f
    if (-not $f -or $f.StartsWith('/') -or $f.Contains('..')) { return $false }
    if (-not [IO.File]::Exists((Join-Path $dir ($f -replace '/', '\')))) { return $false }
  }
  return $true
}

$conf = ReadJson (Join-Path $bin 'start-host.json')
if ($null -eq $conf -or -not $conf.run -or -not $conf.task -or -not $conf.extension) { Write-Output 'start-host: start-host.json beside it cannot be read'; exit 65 }
if ($Via -eq 'check') { Write-Output 'ok'; exit 0 }

$run = [string]$conf.run
$task = [string]$conf.task
$log = Join-Path $run 'launcher.log'
$schtasks = Join-Path $env:SystemRoot 'System32\schtasks.exe'

function Say([string]$word, [string]$detail) {
  try {
    [IO.Directory]::CreateDirectory($run) | Out-Null
    if ([IO.File]::Exists($log) -and (New-Object IO.FileInfo $log).Length -gt 65536) { [IO.File]::Copy($log, ($log + '.1'), $true); [IO.File]::Delete($log) }
    $t = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH':'mm':'ss'Z'")
    [IO.File]::AppendAllText($log, ($t + $tab + $word + $tab + $detail + $nl), $utf8)
  } catch { }
}

# A problem, unless the last line already names it.
function Tell([string]$word, [string]$detail) {
  $last = ''
  try { if ([IO.File]::Exists($log)) { $lines = [IO.File]::ReadAllLines($log, $utf8); if ($lines.Length) { $last = $lines[$lines.Length - 1] } } } catch { }
  $parts = $last.Split([char]9)
  if ($parts.Length -lt 2 -or $parts[1] -ne $word) { Say $word $detail }
}

# Whether the host's named pipe is there: listing \\.\pipe\ connects to no pipe.
function PipeUp {
  $name = [string]$conf.pipe
  if (-not $name) { return $false }
  try { foreach ($p in [IO.Directory]::GetFiles('\\.\pipe\')) { if ([IO.Path]::GetFileName($p) -ieq $name) { return $true } } } catch { }
  return $false
}

# Whether process $procId is a host that runs: it runs a main.js of src\agent-host and began no later than a minute
# after $at (milliseconds since 1970), when it wrote that down.
function Alive($procId, $at) {
  $n = 0L
  if (-not [long]::TryParse([string]$procId, [ref]$n) -or $n -le 0) { return $false }
  try { $p = Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId=' + $n) -ErrorAction Stop } catch { return $false }
  if ($null -eq $p) { return $false }
  if ([string]$p.CommandLine -notmatch 'src[\\/]agent-host[\\/]main\.js') { return $false }
  $ms = 0L
  if (-not [long]::TryParse([string]$at, [ref]$ms) -or $null -eq $p.CreationDate) { return $true }
  $began = ([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds()
  return ($began -le ($ms + 60000))
}

function HostRuns {
  if (PipeUp) { return $true }
  $lock = ReadJson (Join-Path $run 'host.lock\instance.json')
  if ($null -ne $lock -and (Alive $lock.pid $lock.at)) { return $true }
  $dir = Join-Path $run 'instances'
  if ([IO.Directory]::Exists($dir)) {
    foreach ($f in [IO.Directory]::GetDirectories($dir)) {
      $s = ReadJson (Join-Path $f 'state.json')
      if ($null -ne $s -and (Alive $s.pid $s.startedAt)) { return $true }
    }
  }
  return $false
}

# The user data folder of the editor whose extensions folder is $dir, where the profiles other than the default one keep
# their lists of what they have installed (start-host.json userData, profile-lists.js userDataOf()), or nothing.
function UserData([string]$dir) {
  $f = Full $dir
  foreach ($p in @($conf.userData)) {
    if ($null -ne $p -and $p.extensions -and $p.userData -and (Full ([string]$p.extensions)) -eq $f) { return [string]$p.userData }
  }
  return ''
}

# Whether the list $file of what a profile has installed (an extensions.json of VS Code) names the copy in folder
# $folder, of version $version, as profile-lists.js names() reads one: 'yes', 'no', or 'unknown' when it is not there,
# cannot be read, or is not the JSON array of entries VS Code writes.
function Lists([string]$file, [string]$folder, [string]$version) {
  $t = ReadText $file
  if ($null -eq $t) { return 'unknown' }
  $t = $t.Trim()
  if ($t -eq '[]') { return 'no' }
  if (-not ($t.StartsWith('[') -and $t.EndsWith(']'))) { return 'unknown' }
  try { $list = ConvertFrom-Json $t } catch { return 'unknown' }
  foreach ($e in @($list)) {
    if ($null -eq $e -or $null -eq $e.identifier -or -not ($e.identifier.id -is [string])) { return 'unknown' }
    if (($e.relativeLocation -is [string]) -and $e.relativeLocation -ieq $folder) { return 'yes' }
    $loc = $e.location
    $p = ''
    if ($loc -is [string]) { $p = $loc } elseif ($null -ne $loc) { if ($loc.path) { $p = [string]$loc.path } elseif ($loc.fsPath) { $p = [string]$loc.fsPath } }
    if ($p) { $parts = $p.TrimEnd('/', '\') -split '[\\/]'; if ($parts[$parts.Length - 1] -ieq $folder) { return 'yes' } }
    if ($e.identifier.id -ieq [string]$conf.extension -and $version -and [string]$e.version -ceq $version) { return 'yes' }
  }
  return 'no'
}

# Whether VS Code counts the copy $folder of the extensions folder $dir as installed, by the lists of what its editor's
# profiles have installed (profile-lists.js listing()): false when its user data folder is there and no list names the
# copy, as after code --uninstall-extension; true when one does, when one cannot be read (which is logged), and when no
# user data folder is known or there, where the folder alone counts.
function Listed([string]$dir, [string]$folder) {
  $u = UserData $dir
  if (-not $u -or -not [IO.Directory]::Exists($u)) { return $true }
  $version = $folder.Substring(([string]$conf.extension).Length + 1).Split('-')[0]
  $own = Join-Path $dir 'extensions.json'
  $r = Lists $own $folder $version
  if ($r -eq 'yes') { return $true }
  if ($r -eq 'unknown') { Tell 'unsure' ($own + ' cannot be read as VS Code writes it: ' + $folder + ' counts as installed'); return $true }
  $profiles = Join-Path $u 'User\profiles'
  if (-not [IO.Directory]::Exists($profiles)) { return $false }
  try { $each = [IO.Directory]::GetDirectories($profiles) } catch { Tell 'unsure' ($profiles + ' cannot be read: ' + $folder + ' counts as installed'); return $true }
  foreach ($p in $each) {
    $f = Join-Path $p 'extensions.json'
    if (-not [IO.File]::Exists($f)) { continue }
    $r = Lists $f $folder $version
    if ($r -eq 'yes') { return $true }
    if ($r -eq 'unknown') { Tell 'unsure' ($f + ' cannot be read as VS Code writes it: ' + $folder + ' counts as installed'); return $true }
  }
  return $false
}

# Whether the extensions folder $dir holds a copy of Agent Tower its editor has not marked for deletion and still
# counts as installed (Listed); one that cannot be read counts as holding one.
function KeptIn([string]$dir) {
  if ([IO.File]::Exists($dir)) { return $true }
  if (-not [IO.Directory]::Exists($dir)) { return $false }
  try { $names = @([IO.Directory]::GetDirectories($dir) | ForEach-Object { [IO.Path]::GetFileName($_) }) } catch { return $true }
  $obs = @{}
  $o = ReadJson (Join-Path $dir '.obsolete')
  if ($null -ne $o) { foreach ($k in $o.PSObject.Properties) { if ($k.Value -eq $true) { $obs[$k.Name] = $true } } }
  $prefix = ([string]$conf.extension) + '-'
  foreach ($n in $names) {
    if (-not $n.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { continue }
    if ($n.Length -le $prefix.Length -or -not [char]::IsDigit($n[$prefix.Length])) { continue }
    if ($n -match '\.vsctmp$') { continue }
    if ($obs.ContainsKey($n)) { continue }
    if (Listed $dir $n) { return $true }
  }
  return $false
}

function Kept {
  $dirs = @()
  if ($env:VSCODE_EXTENSIONS) { $dirs += $env:VSCODE_EXTENSIONS }
  $dirs += @($conf.roots)
  $listed = ReadText (Join-Path $bin 'extension-dirs')
  if ($null -ne $listed) { $dirs += @($listed -split '\r?\n') }
  foreach ($r in $dirs) {
    $r = [string]$r
    if (-not $r -or -not [IO.Path]::IsPathRooted($r)) { continue }
    if (KeptIn $r) { return $true }
  }
  return $false
}

function Full([string]$p) {
  try { return [IO.Path]::GetFullPath($p).TrimEnd('\').ToLowerInvariant() } catch { return $p.ToLowerInvariant() }
}

# Why the scheduled tasks may not be changed here, or nothing: as src\agent-host\crontab.js refusal(), a test runner's
# process, or a USERPROFILE or folder that is not the account's, unless AGENT_TOWER_TEST_MACHINE=1 on a test machine.
function Refusal {
  if ($env:NODE_TEST_CONTEXT) { return 'a test runner started this launcher (NODE_TEST_CONTEXT)' }
  if ($env:AGENT_TOWER_TEST_MACHINE -eq '1') { return '' }
  $h = ''
  try { $h = [Environment]::GetFolderPath('UserProfile') } catch { $h = '' }
  if (-not $h) { return "the account's home folder is not known" }
  if (-not $env:USERPROFILE -or (Full $env:USERPROFILE) -ne (Full $h)) { return "USERPROFILE is not the account's home folder" }
  if ((Full $base) -ne (Full (Join-Path $h '.agent-tower'))) { return ($base + ' is not ~\.agent-tower') }
  return ''
}

function Forget([string]$why) {
  $table = $env:AGENT_TOWER_AUTOSTART_TABLE
  if ($table) {
    try {
      if ([IO.File]::Exists($table)) {
        $mark = '# agent-tower autostart ' + $Id
        $keep = @([IO.File]::ReadAllLines($table, $utf8) | Where-Object { -not $_.Contains($mark) })
        if ($keep.Length) { [IO.File]::WriteAllText($table, (($keep -join $nl) + $nl), $utf8) } else { [IO.File]::Delete($table) }
      }
    } catch { Tell 'remove-failed' ($table + ': ' + $_.Exception.Message); return }
  } else {
    $no = Refusal
    if ($no) { Tell 'remove-failed' ($no + ': the scheduled task is left alone'); return }
    $said = & $schtasks /delete /tn $task /f 2>&1
    if ($LASTEXITCODE -ne 0) {
      & $schtasks /query /tn $task 2>&1 | Out-Null
      if ($LASTEXITCODE -eq 0) { Tell 'remove-failed' ('schtasks: ' + ([string]($said | Select-Object -First 1)).Trim()); return }
    }
  }
  foreach ($f in @((Join-Path $bin 'extension-dirs'), (Join-Path $bin 'start-host.json'), (Join-Path $run 'host-node'), $PSCommandPath)) {
    try { [IO.File]::Delete($f) } catch { }
  }
  Say 'removed' $why
}

# The newest Node copied under the runtime folder $dir (src\agent-host\node.js, its index.json), or nothing.
function FromRuntime([string]$dir) {
  $index = ReadJson (Join-Path $dir 'index.json')
  if ($null -eq $index) { return '' }
  $best = ''
  $bestAt = [DateTime]::MinValue
  foreach ($k in $index.PSObject.Properties) {
    $h = [string]$k.Value
    if ($h -notmatch '^[0-9a-f]{16}$') { continue }
    $f = Join-Path (Join-Path $dir $h) 'node.exe'
    if (-not [IO.File]::Exists($f)) { continue }
    $at = [IO.File]::GetLastWriteTimeUtc($f)
    if (-not $best -or $at -gt $bestAt) { $best = $f; $bestAt = $at }
  }
  return $best
}

if (HostRuns) { exit 0 }

if (-not (Kept)) { Forget 'no editor keeps a copy of Agent Tower'; exit 0 }

if ([IO.File]::Exists((Join-Path $run 'stopped.json'))) { exit 0 }

$main = ''
$b = ReadJson (Join-Path $run 'build.json')
if ($null -ne $b -and $b.main) { $main = [string]$b.main }
$copy = ''
if ($main -match '[\\/]src[\\/]agent-host[\\/]main\.js$' -and (WholeCopy $main)) { $copy = $main }

$electron = $false
$node = FromRuntime (Join-Path $run 'runtime')
if (-not $node) { $node = FromRuntime (Join-Path $base 'runtime') }
if (-not $node) {
  $noted = ReadText (Join-Path $run 'host-node')
  if ($null -ne $noted) {
    $cmd = ''
    $el = $false
    foreach ($l in ($noted -split '\r?\n')) {
      if ($l.StartsWith('command=')) { $cmd = $l.Substring(8) } elseif ($l -eq 'electron=1') { $el = $true }
    }
    if ($cmd -and [IO.Path]::IsPathRooted($cmd) -and [IO.File]::Exists($cmd)) { $node = $cmd; $electron = $el }
  }
}
if (-not $node) {
  foreach ($c in @(Get-Command -Name node.exe -CommandType Application -ErrorAction SilentlyContinue)) {
    $p = [string]$c.Source
    $v = [string](& $p --version 2>$null)
    if ($v -match '^v(\d+)\.' -and [int]$Matches[1] -ge 20) { $node = $p; break }
  }
}

if (-not $copy -and -not $node) { Tell 'nothing-to-start' ("neither the host's copy nor a Node is left in " + $run); exit 0 }
if (-not $main) { Tell 'no-build' ($run + '\build.json names no host to start'); exit 0 }
if (-not $copy -and [IO.File]::Exists($main)) { Tell 'no-copy' ((Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $main))) + ' is not a whole copy: a file its MANIFEST.json lists is gone'); exit 0 }
if (-not $copy) { Tell 'no-copy' ($main + ' is not there'); exit 0 }
if (-not $node) { Tell 'no-node' ('no Node under ' + $run + '\runtime or ' + $base + '\runtime, none noted in ' + $run + '\host-node, nor a Node 20 or later on PATH'); exit 0 }

if ($electron) { $env:ELECTRON_RUN_AS_NODE = '1' } else { Remove-Item -Path Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue }
$launch = Join-Path (Split-Path -Parent $copy) 'launch.js'
# Piped, so that Windows PowerShell waits for it and takes its output when the Node is VS Code's own program, which is
# a GUI program: assigned straight from a GUI program, the output is not taken and the call does not wait.
$said = @(& $node $launch --start $copy $base 2>&1 | ForEach-Object { [string]$_ })
$got = ''
if ($said.Count) { $got = ([string]$said[$said.Count - 1]).Trim() }
if ($got -match '^[1-9][0-9]*$') { Say 'started' ('pid=' + $got + ' via=' + $Via + ' main=' + $copy + ' node=' + $node) } else { Tell 'start-failed' ($node + ' ' + $copy + ' did not start: ' + $got) }
exit 0
`;
}

module.exports = { script, configOf, taskNameOf, NAME, CONFIG, CONFIG_FORMAT, TASK_PREFIX };
