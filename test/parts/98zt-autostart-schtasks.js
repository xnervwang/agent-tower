// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled task that starts the conversation host on Windows (src/agent-host/schtasks.js) and its launcher
 * (src/agent-host/launcher-win.js): the task's definition and action, word for word; the bytes schtasks reads; that
 * installing first has Windows PowerShell check the launcher, makes the task once however often it is asked, and reads
 * it back; that removing leaves nothing; a task the user turned off left so; what schtasks's failures are taken for;
 * and the refusal that keeps a test, or any run whose USERPROFILE or folder is not the account's, off the user's task
 * list before schtasks runs at all. schtasks, whoami and Windows PowerShell here are stand-ins kept in memory; nothing
 * runs the real ones. The launcher itself is a Windows PowerShell script, which this machine cannot run: what is
 * checked of it here is its text and what start-host.json says; launch.js --start, which it runs, is run for real.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const S = require(path.join(root, 'src', 'agent-host', 'schtasks.js'));
  const LW = require(path.join(root, 'src', 'agent-host', 'launcher-win.js'));
  const L = require(path.join(root, 'src', 'agent-host', 'launcher.js'));
  const C = require(path.join(root, 'src', 'agent-host', 'crontab.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const ID = '0123456789abcdef';
  const SID = 'S-1-5-21-1-2-3-1001';
  const WIN = 'C:\\Users\\Someone';

  const action = S.actionOf({ systemRoot: 'C:\\Windows', launcher: `${WIN}\\.agent-tower\\bin\\start-host.ps1`, id: ID });
  eq([action.command, action.args], ['C:\\Windows\\System32\\conhost.exe',
    '--headless "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\\Users\\Someone\\.agent-tower\\bin\\start-host.ps1" task 0123456789abcdef'],
  'the action: the console host with no window (conhost --headless) runs Windows PowerShell from System32, which runs the launcher with no profile, '
    + 'past the execution policy, hidden as well should a window show after all');
  eq(S.xmlFor({ id: ID, user: SID, command: action.command, args: action.args, cwd: `${WIN}\\.agent-tower` }), `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <SecurityDescriptor>D:(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;S-1-5-21-1-2-3-1001)</SecurityDescriptor>
    <Author>Agent Tower</Author>
    <Description>Starts the background process of Agent Tower when you sign in and every 5 minutes while none runs, so that its scheduled tasks run with VS Code closed. Agent Tower removes this task once no scheduled task needs it. agent-tower autostart 0123456789abcdef spec=696f552ed606d5d5</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>S-1-5-21-1-2-3-1001</UserId>
    </LogonTrigger>
    <TimeTrigger>
      <Repetition>
        <Interval>PT5M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>2026-01-01T00:00:00</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>S-1-5-21-1-2-3-1001</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>C:\\Windows\\System32\\conhost.exe</Command>
      <Arguments>--headless "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\\Users\\Someone\\.agent-tower\\bin\\start-host.ps1" task 0123456789abcdef</Arguments>
      <WorkingDirectory>C:\\Users\\Someone\\.agent-tower</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`, 'the definition: full access for SYSTEM, the Administrators and the user, at this user\'s sign-in and every 5 minutes, as the user with no stored password and no administrator, '
    + 'on battery too, with no time limit, started late rather than not at all, one at a time, at normal priority');
  const other = S.xmlFor({ id: ID, user: 'DESKTOP\\someone', command: action.command, args: action.args, cwd: `${WIN}\\.agent-tower` });
  const moved = S.xmlFor({ id: ID, user: SID, command: action.command, args: action.args.replace('task', 'task '), cwd: `${WIN}\\.agent-tower` });
  eq([S.specIn(other, ID), S.specIn(moved, ID) === '696f552ed606d5d5', S.specIn(other, 'fedcba9876543210')], ['696f552ed606d5d5', false, ''],
    'the spec word says what the task does whoever it runs as, changes with anything else, and is of its own id only');
  eq([other.includes('<SecurityDescriptor>'), S.sddlOf(SID), S.sddlOf('DESKTOP\\someone'), S.sddlOf('S-1-5-21-1-2-3-1001)(A;;FA;;;WD')],
    [false, 'D:(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;S-1-5-21-1-2-3-1001)', '', ''],
    'a task made by VS Code run as administrator is the user\'s to remove all the same: its security descriptor gives the user full access by SID; with no SID, none, and nothing else is let into it');
  eq(S.xmlFor({ id: ID, user: 'A&B<C>', command: 'C:\\a & b\\x.exe', args: '"C:\\a & b"', cwd: 'C:\\a&b' }).includes('<UserId>A&amp;B&lt;C&gt;</UserId>') ? 'escaped' : 'not', 'escaped',
    'what the definition names is escaped for XML');
  for (const [p, what] of [['C:\\a"b\\start-host.ps1', 'a double quote'], ['C:\\a\\', 'a trailing backslash'], ['', 'nothing']]) {
    let reason = '';
    try { S.actionOf({ systemRoot: 'C:\\Windows', launcher: p, id: ID }); } catch (e) { reason = e.reason; }
    eq(reason, 'path', `a launcher path with ${what} cannot be named on the task's command line`);
  }
  {
    const bytes = S.bytesOf('<a>\n<b/>\n</a>\n');
    eq([[...bytes.subarray(0, 4)], bytes.subarray(2).toString('utf16le')], [[0xff, 0xfe, 0x3c, 0x00], '<a>\r\n<b/>\r\n</a>\r\n'], 'schtasks reads the definition as UTF-16 little-endian with its byte order mark and CR LF lines');
  }
  eq([S.disabledIn('<Settings>\n<IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd></IdleSettings>\n<Enabled>false</Enabled>\n</Settings>'),
    S.disabledIn('<Triggers><LogonTrigger><Enabled>false</Enabled></LogonTrigger></Triggers><Settings><Enabled>true</Enabled></Settings>'), S.disabledIn('')],
  [true, false, false], 'a task is turned off by <Enabled>false</Enabled> among its Settings, not by a trigger that is');
  eq([S.sidIn('"desktop-1\\someone","S-1-5-21-111-222-333-1001"\r\n'), S.sidIn('garbage')], ['S-1-5-21-111-222-333-1001', ''], 'whoami /user /fo csv /nh gives the SID last');
  const reasonOf = (stderr, code = 1) => S.failureOf({ code, stdout: '', stderr }, 'schtasks /create').split(':')[0];
  eq([reasonOf('ERROR: Access is denied.\r\n'), reasonOf('ERROR: The task XML contains a value which is incorrectly formatted or out of range.\r\n'),
    reasonOf('ERROR: (12,4):Interval:PT0M\r\n'), reasonOf('FEHLER: Zugriff verweigert\r\n'), reasonOf('', 5),
    S.failureOf({ error: Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }) }, 'schtasks /create').split(':')[0],
    S.failureOf({ error: Object.assign(new Error('slow'), { code: 'ETIMEDOUT' }) }, 'schtasks /create').split(':')[0]],
  ['denied', 'schtasks-xml', 'schtasks-failed', 'schtasks-failed', 'schtasks-failed', 'schtasks-missing', 'timeout'],
  'schtasks\'s failures: access denied, a refused definition, anything else (in another language too) with what it said, no program, one that hangs');

  /* The launcher's text, which this machine cannot run. */
  {
    const t = LW.script();
    const lines = t.split('\n');
    eq([/[^\x09\x0a\x20-\x7e]/.test(t), t.includes('`'), t.includes('${'), L.formatOf(t), lines[0].startsWith('#'), lines.find((l) => /^param\(/.test(l))],
      [false, false, false, 1, true, "param([string]$Via = '', [string]$Id = '')"],
      'the Windows launcher is ASCII (Windows PowerShell 5.1 reads a script without a byte order mark in the system\'s code page), uses no PowerShell escape character, '
      + 'says its format on its second line, and takes the word and the id');
    const count = (re) => (t.match(re) || []).length;
    eq([count(/\{/g) === count(/\}/g), count(/\(/g) === count(/\)/g)], [true, true], 'its braces and parentheses pair up');
    const defined = [...t.matchAll(/^function (\w+)/gm)].map((m) => m[1]);
    const used = ['ReadText', 'ReadJson', 'Say', 'Tell', 'PipeUp', 'Alive', 'HostRuns', 'UserData', 'Lists', 'Listed', 'KeptIn', 'Kept', 'Full', 'Refusal', 'Forget', 'FromRuntime'];
    eq(used.filter((f) => !defined.includes(f)), [], 'every step it calls is a function it defines');
    for (const [what, re] of [
      ['the check that says ok and starts nothing', /if \(\$Via -eq 'check'\) \{ Write-Output 'ok'; exit 0 \}/],
      ['full language mode, else it says the mode', /LanguageMode[\s\S]*-ne 'FullLanguage'/],
      ['the host\'s pipe, listed rather than opened', /\[IO\.Directory\]::GetFiles\('\\\\\.\\pipe\\'\)/],
      ['the process\'s command line and start', /Win32_Process[\s\S]*CommandLine -notmatch 'src\[\\\\\/\]agent-host\[\\\\\/\]main\\\.js'[\s\S]*CreationDate/],
      ['removing its own task by name', /& \$schtasks \/delete \/tn \$task \/f/],
      ['the stop check', /stopped\.json/],
      ['the noted Node, with ELECTRON_RUN_AS_NODE', /host-node[\s\S]*electron=1[\s\S]*\$env:ELECTRON_RUN_AS_NODE = '1'/],
      ['the host started by its copy\'s launch.js', /Join-Path \(Split-Path -Parent \$copy\) 'launch\.js'[\s\S]*& \$node \$launch --start \$copy \$base/],
      ['the host\'s pid read through a pipe, which a GUI Node (VS Code\'s Code.exe) needs to be waited for and read', /\$said = @\(& \$node \$launch --start \$copy \$base 2>&1 \| ForEach-Object \{ \[string\]\$_ \}\)/],
      ['the copy taken only when it is whole', /-and \(WholeCopy \$main\)\) \{ \$copy = \$main \}/],
      ['a copy kept only while VS Code counts it as installed, by the lists of what its profiles have installed (code --uninstall-extension leaves the folder)',
        /if \(\$obs\.ContainsKey\(\$n\)\) \{ continue \}\n\s*if \(Listed \$dir \$n\) \{ return \$true \}/],
      ['the editor\'s user data folder from start-host.json', /function UserData[\s\S]*@\(\$conf\.userData\)[\s\S]*\(Full \(\[string\]\$p\.extensions\)\) -eq \$f/],
      ['the folder alone counting where no user data folder is known or there', /\$u = UserData \$dir\n\s*if \(-not \$u -or -not \[IO\.Directory\]::Exists\(\$u\)\) \{ return \$true \}/],
      ['the default profile\'s list, then each other profile\'s', /Join-Path \$dir 'extensions\.json'[\s\S]*Join-Path \$u 'User\\profiles'[\s\S]*GetDirectories\(\$profiles\)[\s\S]*Join-Path \$p 'extensions\.json'/],
      ['a list it cannot read counting the copy as installed, logged as unsure', /if \(\$r -eq 'unknown'\) \{ Tell 'unsure' [^\n]*counts as installed'\); return \$true \}/],
      ['a list read as profile-lists.js names() reads one: the JSON array of entries, each naming its extension, and the copy by its folder or its extension and version',
        /function Lists[\s\S]*if \(\$t -eq '\[\]'\) \{ return 'no' \}[\s\S]*ConvertFrom-Json[\s\S]*\$e\.identifier\.id -is \[string\][\s\S]*\$e\.relativeLocation -ieq \$folder[\s\S]*\$loc\.path[\s\S]*\$e\.identifier\.id -ieq \[string\]\$conf\.extension -and \$version -and \[string\]\$e\.version -ceq \$version/],
      ['a whole copy judged as install.js wholeCopy() judges one: its folder\'s build in its MANIFEST.json, every file it lists inside it and there',
        /function WholeCopy[\s\S]*-cmatch '-\(\[0-9a-f\]\{12\}\)\$'[\s\S]*\[string\]\$m\.hash -cne \$hash[\s\S]*\$f\.StartsWith\('\/'\) -or \$f\.Contains\('\.\.'\)[\s\S]*\[IO\.File\]::Exists\(\(Join-Path \$dir/],
      ['a main.js left of a copy that is not whole, told apart from one that is not there', /if \(-not \$copy -and \[IO\.File\]::Exists\(\$main\)\) \{ Tell 'no-copy' .*is not a whole copy[^\n]*\n.*if \(-not \$copy\) \{ Tell 'no-copy'/],
    ]) eq(re.test(t), true, `the launcher has ${what}`);
    eq([/if \(-not \$copy -and -not \$node\) \{ Tell 'nothing-to-start' /.test(t), /if \(-not \$copy -and -not \$node\) \{ Forget/.test(t)], [true, false],
      'with neither the host\'s copy nor a Node left while a copy of Agent Tower is kept, it keeps its task and logs nothing-to-start, as the sh launcher does');
    eq(['started', 'removed', 'remove-failed', 'no-build', 'no-copy', 'no-node', 'nothing-to-start', 'start-failed'].filter((w) => !t.includes(`'${w}'`)), [],
      'it logs with the sh launcher\'s words, which the windows read (summary.js)');
    const order = ['if (HostRuns)', 'if (-not (Kept))', "Join-Path $run 'stopped.json'", '$b = ReadJson', '$said = @(& $node'].map((x) => t.indexOf(x));
    eq([order.every((x) => x > 0), order.every((x, i) => i === 0 || x > order[i - 1])], [true, true], 'its steps go in the sh launcher\'s order: host, installed, stopped, build, start');
  }
  {
    const d = dirsOf.dirs(`${WIN}\\.agent-tower`, 'win32', 'DESKTOP-1');
    eq(LW.configOf(d, { id: 'xnervwang.agent-tower', home: WIN, env: { APPDATA: 'D:\\Roaming' } }), {
      format: 1, extension: 'xnervwang.agent-tower', task: `AgentTower-autostart-${dirsOf.hashOf(d.base)}`, run: d.run,
      pipe: `agent-tower-${dirsOf.hashOf(`${require('os').userInfo().username}\0${d.base}`)}-host`,
      roots: ['.vscode', '.vscode-server', '.vscode-insiders', '.vscode-server-insiders', '.cursor'].map((e) => `${WIN}\\${e}\\extensions`),
      userData: [[`${WIN}\\.vscode\\extensions`, 'D:\\Roaming\\Code'], [`${WIN}\\.vscode-server\\extensions`, `${WIN}\\.vscode-server\\data`],
        [`${WIN}\\.vscode-insiders\\extensions`, 'D:\\Roaming\\Code - Insiders'], [`${WIN}\\.vscode-server-insiders\\extensions`, `${WIN}\\.vscode-server-insiders\\data`],
        [`${WIN}\\.cursor\\extensions`, 'D:\\Roaming\\Cursor']].map(([extensions, userData]) => ({ extensions, userData })),
    }, 'start-host.json: the extension, the task\'s name from the folder\'s id, this machine\'s run folder, the host\'s pipe, the editors\' extensions folders under the profile, '
      + 'and each editor\'s user data folder, where its profiles\' lists of what they have installed are, from the %APPDATA% of whoever writes it');
  }

  /* schtasks, whoami and Windows PowerShell kept in memory. */
  const stand = ({ check = 'ok\r\n', checkCode = 0, noPowershell = false, whoami = `"desktop-1\\someone","${SID}"\r\n`, createFails = '', deleteFails = '', keepOnDelete = false, missing = false } = {}) => {
    const tasks = new Map();
    const calls = [];
    const s = { tasks, calls };
    s.run = async (command, args) => {
      const exe = path.win32.basename(command).toLowerCase();
      calls.push([exe, ...args]);
      if (missing && exe === 'schtasks.exe') return { code: null, stdout: '', stderr: '', error: Object.assign(new Error(`spawn ${command} ENOENT`), { code: 'ENOENT' }) };
      if (exe === 'whoami.exe') return whoami ? { code: 0, stdout: whoami, stderr: '' } : { code: 1, stdout: '', stderr: 'ERROR\r\n' };
      if (exe === 'powershell.exe') return noPowershell ? { code: null, stdout: '', stderr: '', error: Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }) } : { code: checkCode, stdout: check, stderr: '' };
      if (exe !== 'schtasks.exe') return { code: 9009, stdout: '', stderr: 'not found\r\n' };
      const name = args[args.indexOf('/tn') + 1];
      if (args[0] === '/query') return tasks.has(name) ? { code: 0, stdout: tasks.get(name), stderr: '' } : { code: 1, stdout: '', stderr: 'ERROR: The system cannot find the file specified.\r\n' };
      if (args[0] === '/create') {
        if (createFails) return { code: 1, stdout: '', stderr: `${createFails}\r\n` };
        const b = fs.readFileSync(args[args.indexOf('/xml') + 1]);
        s.bytes = b;
        tasks.set(name, b.subarray(2).toString('utf16le').replace(/\r\n/g, '\n'));
        return { code: 0, stdout: `SUCCESS: The scheduled task "${name}" has successfully been created.\r\n`, stderr: '' };
      }
      if (args[0] === '/delete') {
        if (deleteFails) { if (!keepOnDelete) tasks.delete(name); return { code: 1, stdout: '', stderr: `${deleteFails}\r\n` }; }
        if (!tasks.delete(name)) return { code: 1, stdout: '', stderr: 'ERROR: The system cannot find the file specified.\r\n' };
        return { code: 0, stdout: `SUCCESS: The scheduled task "${name}" was successfully deleted.\r\n`, stderr: '' };
      }
      return { code: 1, stdout: '', stderr: 'ERROR: Invalid syntax.\r\n' };
    };
    return s;
  };
  const world = (name, s, more = {}) => {
    const home = path.join(tmp(name), 'Someone');
    const d = dirsOf.dirs(path.join(home, '.agent-tower'));
    const launcher = path.join(d.base, 'bin', LW.NAME);
    const e = S.entry({ d, launcher, id: ID, env: { USERPROFILE: home, SystemRoot: 'C:\\Windows', USERNAME: 'someone', USERDOMAIN: 'DESKTOP-1', [C.TEST_MACHINE]: '1' }, home, run: s.run, ...more });
    return { home, d, launcher, e };
  };
  const verbs = (s) => s.calls.filter((c) => c[0] === 'schtasks.exe' && c[1] !== '/query').map((c) => c[1]);

  {
    const s = stand();
    const w = world('schtasks-on-off', s);
    eq(await w.e.state(), { ok: true, state: 'absent' }, 'with no task of its name, the entry is absent');
    const first = await w.e.install();
    const created = s.calls.find((c) => c[1] === '/create');
    const xmlAt = created[created.indexOf('/xml') + 1];
    eq([first, created.slice(0, 3), created.slice(-1), s.tasks.get(w.e.name) === w.e.xml(SID), fs.existsSync(xmlAt), [...s.bytes.subarray(0, 2)]],
      [{ ok: true, changed: true }, ['schtasks.exe', '/create', '/tn'], ['/f'], true, false, [0xff, 0xfe]],
      'installing makes the task from its definition, written as UTF-16 for schtasks /create /xml, for the user\'s SID; the file it wrote goes once schtasks has read it');
    eq(s.calls.findIndex((c) => c[0] === 'powershell.exe') < s.calls.findIndex((c) => c[1] === '/create'), true, 'Windows PowerShell checks the launcher before the task is made');
    eq(s.calls.find((c) => c[0] === 'powershell.exe'), ['powershell.exe', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', w.launcher, 'check', ID],
      'with the same options the task runs it with, and the word check');
    const again = await w.e.install();
    eq([await w.e.state(), again, verbs(s)], [{ ok: true, state: 'installed' }, { ok: true, changed: false }, ['/create']], 'it reads back as installed, and installing again makes nothing: there is one task of the name, however often');
    const gone = await w.e.remove();
    eq([gone, s.tasks.size, verbs(s), s.calls.find((c) => c[1] === '/delete')], [{ ok: true, changed: true }, 0, ['/create', '/delete'], ['schtasks.exe', '/delete', '/tn', w.e.name, '/f']],
      'removing deletes the task by name: nothing of it is left');
    eq([await w.e.remove(), await w.e.state(), verbs(s).length], [{ ok: true, changed: false }, { ok: true, state: 'absent' }, 2], 'removing again does nothing');
    eq(w.e.name, `AgentTower-autostart-${ID}`, 'the task is named after the folder\'s id, in the root of the task library');
  }

  {
    const s = stand();
    const w = world('schtasks-earlier', s);
    s.tasks.set(w.e.name, w.e.xml(SID).replace(/spec=[0-9a-f]{16}/, 'spec=0000000000000000'));
    const theirs = stand();
    const w2 = world('schtasks-foreign', theirs);
    theirs.tasks.set(w2.e.name, '<Task><RegistrationInfo><Description>something else</Description></RegistrationInfo></Task>');
    eq([(await w.e.state()).state, await w.e.install(), s.tasks.get(w.e.name) === w.e.xml(SID), (await w2.e.state()).state],
      ['partial', { ok: true, changed: true }, true, 'partial'], 'an earlier build\'s definition, or another under the name, is partial, and installing replaces it (/f)');
  }

  {
    const s = stand();
    const w = world('schtasks-disabled', s);
    s.tasks.set(w.e.name, w.e.xml(SID).replace('<Enabled>true</Enabled>\n    <Hidden>', '<Enabled>false</Enabled>\n    <Hidden>'));
    const r = await w.e.install();
    eq([(await w.e.state()).state, r.ok, r.reason.split(':')[0], verbs(s)], ['disabled', false, 'disabled', []],
      'a task the user turned off in Task Scheduler is disabled: installing fails with that reason and does not turn it back on');
    eq([await w.e.remove(), s.tasks.size], [{ ok: true, changed: true }, 0], 'it is still removed when the entry is not wanted');
  }

  {
    const notFull = await world('schtasks-constrained', stand({ check: 'start-host: Windows PowerShell runs this script in ConstrainedLanguage mode\r\n', checkCode: 65 })).e.install();
    const policy = await world('schtasks-policy', stand({ check: '', checkCode: 1 })).e.install();
    const nops = stand({ noPowershell: true });
    const none = await world('schtasks-no-powershell', nops).e.install();
    eq([notFull, policy.reason, none.reason.split(':')[0], verbs(nops)],
      [{ ok: false, reason: 'launcher: Windows PowerShell does not run the launcher here: start-host: Windows PowerShell runs this script in ConstrainedLanguage mode' },
        'launcher: Windows PowerShell does not run the launcher here: exit 1', 'launcher', []],
      'a launcher Windows PowerShell does not run (constrained language, an execution policy Group Policy sets, no PowerShell) fails the entry as launcher, and no task is made');
  }

  {
    const denied = await world('schtasks-denied', stand({ createFails: 'ERROR: Access is denied.' })).e.install();
    const xml = await world('schtasks-xml', stand({ createFails: 'ERROR: The task XML contains a value which is incorrectly formatted or out of range.' })).e.install();
    const missing = await world('schtasks-missing', stand({ missing: true })).e.state();
    eq([denied, xml.reason.split(':')[0], missing.reason.split(':')[0]], [{ ok: false, reason: 'denied: ERROR: Access is denied.' }, 'schtasks-xml', 'schtasks-missing'],
      'a task the user may not make is denied with what schtasks said, a refused definition schtasks-xml, no schtasks program schtasks-missing');
    const s = stand({ deleteFails: 'ERROR: Access is denied.', keepOnDelete: true });
    const w = world('schtasks-delete-fails', s);
    await w.e.install();
    eq([await w.e.remove(), s.tasks.size], [{ ok: false, reason: 'denied: ERROR: Access is denied.' }, 1], 'a delete that fails while the task stays is a failure');
    const s2 = stand({ deleteFails: 'ERROR: something' });
    const w2 = world('schtasks-delete-raced', s2);
    await w2.e.install();
    eq(await w2.e.remove(), { ok: true, changed: true }, 'one that fails because the task went meanwhile is none');
    const s3 = stand({ whoami: '' });
    const w3 = world('schtasks-no-whoami', s3);
    await w3.e.install();
    eq(s3.tasks.get(w3.e.name).includes('<UserId>DESKTOP-1\\someone</UserId>'), true, 'with no SID from whoami the task names the user as DOMAIN\\name');
  }

  {
    /* The refusal: schtasks must never be run where it is refused. */
    const tryWith = async (o) => {
      const s = stand();
      const e = S.entry({ d: dirsOf.dirs(`${WIN}\\.agent-tower`, 'win32'), launcher: `${WIN}\\.agent-tower\\bin\\start-host.ps1`, id: ID, home: WIN, run: s.run, ...o });
      const r = await e.state();
      return [r.ok, (r.reason || '').split(':')[0], s.calls.length];
    };
    eq(await tryWith({ env: { USERPROFILE: WIN } }), [true, '', 1], 'with the account\'s USERPROFILE and its ~\\.agent-tower, schtasks is asked');
    eq(await tryWith({ env: { USERPROFILE: WIN, NODE_TEST_CONTEXT: 'child-v8', [C.TEST_MACHINE]: '1' } }), [false, 'guarded', 0], 'in a process a test runner started it is not, flag or not');
    eq(await tryWith({ env: { USERPROFILE: 'C:\\Temp\\test-home', HOME: WIN } }), [false, 'guarded', 0], 'with another USERPROFILE, as a test sets, it is not');
    const s = stand();
    const r = await S.entry({ d: dirsOf.dirs(path.join(tmp('schtasks-suite'), '.agent-tower')), launcher: 'C:\\x\\bin\\start-host.ps1', id: ID, run: s.run }).install();
    eq([r.ok, r.reason.split(':')[0], s.calls.length], [false, 'guarded', 0], 'in this suite\'s own environment the user\'s task list is refused before schtasks runs');
  }

  {
    /* launch.js --start, which the Windows launcher runs from the host's copy, run for real with a stand-in host. */
    const top = tmp('launch-start');
    const base = path.join(top, '.agent-tower');
    const main = path.join(top, 'copy', 'src', 'agent-host', 'main.js');
    const mark = path.join(top, 'started.json');
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, `require('fs').writeFileSync(${JSON.stringify(mark)}, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), electron: process.env.ELECTRON_RUN_AS_NODE || '' })); console.log('the host says hello');\n`);
    const r = cp.spawnSync(process.execPath, [path.join(root, 'src', 'agent-host', 'launch.js'), '--start', main, base], { encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    let got = null;
    for (let t = 0; t < 5000 && !got; t += 50) { try { got = JSON.parse(fs.readFileSync(mark, 'utf8')); } catch (_) { await wait(50); } }
    const d = dirsOf.dirs(base);
    for (let t = 0; t < 2000 && !/hello/.test((() => { try { return fs.readFileSync(path.join(d.run, 'host.log'), 'utf8'); } catch (_) { return ''; } })()); t += 50) await wait(50);
    eq([r.status, /^[1-9]\d*$/.test(r.stdout), got, fs.readFileSync(path.join(d.run, 'host.log'), 'utf8')],
      [0, true, { argv: ['--home', base], cwd: base, electron: '' }, 'the host says hello\n'],
      'launch.js --start <main> <base> starts the host as a window does, --home <base>, from <base>, its output appended to run/<host>/host.log, '
      + 'and prints its pid; a plain Node is not told to run as Electron\'s Node');
    const bad = cp.spawnSync(process.execPath, [path.join(root, 'src', 'agent-host', 'launch.js'), '--start', main], { encoding: 'utf8' });
    eq([bad.status, bad.stdout], [64, '0'], 'without its two paths it starts nothing, prints 0 and exits 64');
    const L2 = require(path.join(root, 'src', 'agent-host', 'launch.js'));
    const seen = [];
    const out = [];
    L2.startFromArgs(['--start', main, base], { out: (t) => out.push(t), start: (o) => { seen.push(o); return 0; } });
    eq([seen[0].node.command, seen[0].node.env, seen[0].d.base, out], [process.execPath, process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}, path.resolve(base), ['0']],
      'it starts the host with the Node that runs it, and prints 0 when the host did not start');
  }
};
