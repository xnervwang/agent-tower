// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled task that starts the conversation host on Windows while no VS Code window is open (autostart.js): a
 * task of the user's own, made from an XML definition with `schtasks /create /xml` and removed with `schtasks
 * /delete`, that runs the launcher (launcher-win.js) when the user signs in and every INTERVAL_MIN minutes. It runs
 * with the user's interactive token: it needs no stored password and no administrator, and so it runs only while the
 * user is signed in (a trigger at boot needs an administrator, and running signed out needs a stored password or the
 * batch logon right, which a user who is not an administrator does not have by default). A start missed while the
 * user was signed out or the machine slept is made once the user is back (StartWhenAvailable).
 *
 * For the folder <base> of Agent Tower's files (dirs.js), with <id> its dirs.js hashOf(<base>), the task is named
 * AgentTower-autostart-<id> (launcher-win.js taskNameOf()), in the root folder of the Task Scheduler library, as a user
 * who is not an administrator may not be able to make a folder there. Its definition (xmlFor()):
 *
 *   Security      a security descriptor (RegistrationInfo/SecurityDescriptor, which schtasks /create /xml registers the
 *                 task with) that gives full access to SYSTEM, the Administrators and the user (by SID). Without it the
 *                 task takes the default one of whoever registers it: VS Code run as administrator registers it with the
 *                 user's elevated token, which makes the Administrators group its owner and leaves the user read
 *                 access alone, so that the host and the launcher, which run with the user's own token, cannot remove
 *                 it (schtasks: Access is denied) and it runs on after Agent Tower is gone. With a user named only as
 *                 DOMAIN\name (no SID found), there is none.
 *   Triggers      LogonTrigger for this user (UserId: the user's SID), and a TimeTrigger from a fixed time in the past
 *                 that repeats every INTERVAL_MIN minutes for ever. Every 5 minutes: each run starts conhost and
 *                 Windows PowerShell, about half a second of a core and an antivirus scan of the script, where cron's
 *                 sh takes milliseconds; a host that ended is started again within 5 minutes, and the scheduler makes
 *                 up a run it missed meanwhile when it runs again.
 *   Principal     InteractiveToken, LeastPrivilege.
 *   Settings      the defaults that keep a long-running host from running, set the other way: started and kept on
 *                 battery (DisallowStartIfOnBatteries, StopIfGoingOnBatteries false), no 72-hour limit
 *                 (ExecutionTimeLimit PT0S), started late rather than not at all (StartWhenAvailable), one at a time
 *                 (IgnoreNew); Priority 5, the normal priority class, which the host inherits, where the default 7
 *                 starts it below normal and with low I/O priority, as it is also the host the windows talk to.
 *   Action        conhost.exe --headless powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass
 *                 -WindowStyle Hidden -File <base>\bin\start-host.ps1 task <id>, in <base>.
 *
 * The action, and so the window it may show: Windows PowerShell is a console program, and a console program a task
 * starts for the signed-in user gets a console window. Of the ways around it, -WindowStyle Hidden alone shows the
 * window before PowerShell hides it, and does not hide it at all where Windows Terminal is the default terminal, which
 * Windows 11 lets it be (microsoft/terminal#12464); wscript.exe with a script is due to stop working when VBScript is off by
 * default, around 2027; S4U ("whether the user is signed in or not") needs the batch logon right. conhost.exe
 * --headless is the console host in the mode every pseudoconsole runs it in (CreatePseudoConsole, which Windows
 * Terminal and VS Code's terminal use), so it shows no window and hands nothing to Windows Terminal; it is not a
 * documented command-line option, though. -WindowStyle Hidden stays as a second line, for a conhost that would show a
 * window after all. Should neither hold, the next step is a small launcher of Agent Tower's own built for the GUI
 * subsystem, which starts with no console at all.
 *
 * The description ends in "agent-tower autostart <id> spec=<hash>", <hash> the hash of the whole definition with it
 * left out: state() reads the task back (`schtasks /query /tn <name> /xml`) and compares that word, which is ASCII,
 * rather than paths, which schtasks prints in the console's code page.
 *
 * entry({ d, launcher, id, env, home, run, platform }) gives { kind, state(), install(), remove() } as crontab.js
 * entry() does. state() resolves to { ok, state }, the state 'installed', 'absent', 'partial' (another definition under
 * the name) or 'disabled' (the user turned the task off in Task Scheduler: it is left so, and installing fails with the
 * reason 'disabled'). install() first runs the launcher as "check" with the same Windows PowerShell, and fails with
 * 'launcher' when it does not say ok. Reasons begin with a fixed word: 'schtasks-missing', 'denied' (Access is denied),
 * 'schtasks-xml' (the definition was refused), 'schtasks-failed', 'timeout', 'launcher', 'disabled', 'guarded'
 * (crontab.js refusal(), with USERPROFILE) and 'path'. A failure schtasks words in another language than English is
 * 'schtasks-failed' with what it said.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crontab = require('./crontab');
const dirsOf = require('./dirs');
const { taskNameOf } = require('./launcher-win');
const { privateDir } = require('./files');

const INTERVAL_MIN = 5;
const MARK = 'agent-tower autostart';
const START = '2026-01-01T00:00:00';

const escaped = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* `p` in double quotes for a Windows command line; throws 'path' for one that cannot be quoted so. */
function quotedArg(p) {
  const s = String(p || '');
  if (!s || /["\0-\x1f]/.test(s) || s.endsWith('\\')) throw Object.assign(new Error(`path: ${JSON.stringify(s)} cannot be named on the task's command line`), { reason: 'path' });
  return `"${s}"`;
}

const systemRootOf = (env) => env.SystemRoot || env.SYSTEMROOT || env.windir || env.WINDIR || 'C:\\Windows';

/* The task's action for the launcher at `launcher` and the id `id`. */
function actionOf({ systemRoot, launcher, id }) {
  const sys = path.win32.join(systemRoot, 'System32');
  const powershell = path.win32.join(sys, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return {
    command: path.win32.join(sys, 'conhost.exe'),
    args: `--headless ${quotedArg(powershell)} -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File ${quotedArg(launcher)} task ${id}`,
    powershell,
  };
}

/* The task's security descriptor for the user `who` (a SID): full access to SYSTEM, the Administrators and the user.
   '' for a user named by name, with no SID. */
const sddlOf = (who) => (/^S-1-[0-9-]+$/.test(String(who || '')) || who === '' ? `D:(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;${who})` : '');

/* The task's definition. */
function xmlFor({ id, user, command, args, cwd }) {
  if (!/^[0-9a-f]{16}$/.test(String(id))) throw Object.assign(new Error(`path: ${JSON.stringify(id)} is not an id`), { reason: 'path' });
  const body = (spec, who) => `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
${sddlOf(who) ? `    <SecurityDescriptor>${sddlOf(who)}</SecurityDescriptor>\n` : ''}    <Author>Agent Tower</Author>
    <Description>Starts the background process of Agent Tower when you sign in and every ${INTERVAL_MIN} minutes while none runs, so that its scheduled tasks run with VS Code closed. Agent Tower removes this task once no scheduled task needs it. ${MARK} ${id} spec=${spec}</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>${escaped(who)}</UserId>
    </LogonTrigger>
    <TimeTrigger>
      <Repetition>
        <Interval>PT${INTERVAL_MIN}M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>${START}</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${escaped(who)}</UserId>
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
      <Command>${escaped(command)}</Command>
      <Arguments>${escaped(args)}</Arguments>
      <WorkingDirectory>${escaped(cwd)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`;
  /* The spec leaves the user out: it says what the task does, whoever it runs as, the security descriptor included. */
  return body(dirsOf.hashOf(body('', '')), user);
}

/* The definition as schtasks reads it: UTF-16 little-endian with its byte order mark, lines ending in CR LF. */
const bytesOf = (xml) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml.replace(/\r?\n/g, '\r\n'), 'utf16le')]);

/* The spec word of a definition `xml`, '' when it has none of id `id`. */
function specIn(xml, id) {
  const m = new RegExp(`${MARK} ${id} spec=([0-9a-f]{16})`).exec(String(xml || ''));
  return m ? m[1] : '';
}

/* Whether the definition `xml` says the task is turned off: <Enabled>false</Enabled> among its Settings. */
function disabledIn(xml) {
  const m = /<Settings>([\s\S]*?)<\/Settings>/.exec(String(xml || ''));
  return !!m && /<Enabled>\s*false\s*<\/Enabled>/i.test(m[1].replace(/<IdleSettings>[\s\S]*?<\/IdleSettings>/, ''));
}

/* The user's SID from whoami /user /fo csv /nh ("domain\user","S-1-5-..."), '' when it says none. */
function sidIn(text) {
  const m = /"(S-1-[0-9-]+)"\s*$/m.exec(String(text || ''));
  return m ? m[1] : '';
}

/* The reason for a run `r` of `what` that failed. */
function failureOf(r, what) {
  if (r.error) {
    if (r.error.code === 'ENOENT') return `schtasks-missing: there is no ${what.split(' ')[0]} program`;
    if (r.error.code === 'ETIMEDOUT') return `timeout: ${r.error.message}`;
    return `schtasks-failed: ${what}: ${r.error.message}`;
  }
  const said = String(r.stderr || r.stdout || '').trim().split(/\r?\n/)[0] || `exit ${r.code}`;
  if (/access is denied|0x80070005/i.test(said)) return `denied: ${said}`;
  if (/\bxml\b|malformed|incorrectly formatted|out of range|0x8004131[0-9a-f]|0x80041318/i.test(said)) return `schtasks-xml: ${said}`;
  return `schtasks-failed: ${what}: ${said}`;
}

function entry({ d, launcher, id, env = process.env, home, run = crontab.runCommand, platform = 'win32', file: xmlFile }) {
  const name = taskNameOf(id);
  const accountHome = home === undefined ? (() => { try { return os.userInfo().homedir || ''; } catch (_) { return ''; } })() : home;
  const systemRoot = systemRootOf(env);
  const exe = (n) => path.win32.join(systemRoot, 'System32', n);
  const refused = () => crontab.refusal({ base: d.base, env, home: accountHome, platform, what: 'the task list' });
  const call = async (command, args) => {
    try { return await run(command, args, null); } catch (e) { return { code: null, stdout: '', stderr: '', error: e }; }
  };
  let action = null;
  let bad = '';
  try { action = actionOf({ systemRoot, launcher, id }); xmlFor({ id, user: '', command: action.command, args: action.args, cwd: d.base }); } catch (e) { bad = e.message; }
  /* The spec is the same whoever the user is: the definition's hash with the user left out. */
  const wantSpec = bad ? '' : specIn(xmlFor({ id, user: '', command: action.command, args: action.args, cwd: d.base }), id);

  async function look() {
    const why = bad || refused();
    if (why) return { ok: false, reason: why };
    const r = await call(exe('schtasks.exe'), ['/query', '/tn', name, '/xml']);
    if (r.error) return { ok: false, reason: failureOf(r, 'schtasks /query') };
    if (r.code !== 0) return { ok: true, state: 'absent' };
    const spec = specIn(r.stdout, id);
    if (!spec || spec !== wantSpec) return { ok: true, state: 'partial' };
    return { ok: true, state: disabledIn(r.stdout) ? 'disabled' : 'installed' };
  }

  /* The user the task runs as and is started at the sign-in of: the SID, else DOMAIN\name. */
  async function userOf() {
    const r = await call(exe('whoami.exe'), ['/user', '/fo', 'csv', '/nh']);
    const sid = !r.error && r.code === 0 ? sidIn(r.stdout) : '';
    if (sid) return sid;
    const user = env.USERNAME || (() => { try { return os.userInfo().username; } catch (_) { return ''; } })();
    return user ? (env.USERDOMAIN ? `${env.USERDOMAIN}\\${user}` : user) : '';
  }

  return {
    kind: 'schtasks',
    name,
    action: () => action,
    xml: (user) => xmlFor({ id, user, command: action.command, args: action.args, cwd: d.base }),
    async state() {
      const s = await look();
      return s.ok ? { ok: true, state: s.state } : s;
    },
    async install() {
      const s = await look();
      if (!s.ok) return s;
      if (s.state === 'installed') return { ok: true, changed: false };
      if (s.state === 'disabled') return { ok: false, reason: `disabled: the scheduled task ${name} is turned off in Task Scheduler; Agent Tower leaves it so` };
      const checked = await call(action.powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', launcher, 'check', id]);
      const said = String(checked.stdout || '').trim().split(/\r?\n/).pop() || String(checked.stderr || '').trim().split(/\r?\n/)[0] || '';
      if (checked.error) return { ok: false, reason: `launcher: Windows PowerShell did not run: ${checked.error.code === 'ENOENT' ? `there is no ${action.powershell}` : checked.error.message}` };
      if (checked.code !== 0 || said !== 'ok') return { ok: false, reason: `launcher: Windows PowerShell does not run the launcher here: ${said || `exit ${checked.code}`}` };
      const user = await userOf();
      if (!user) return { ok: false, reason: 'schtasks-failed: the user the task is to run as is not known' };
      const at = xmlFile || path.join(d.run, `autostart-task.${process.pid}.xml`);
      try { privateDir(path.dirname(at)); fs.writeFileSync(at, bytesOf(xmlFor({ id, user, command: action.command, args: action.args, cwd: d.base })), { mode: 0o600 }); } catch (e) { return { ok: false, reason: `schtasks-failed: writing ${at}: ${(e && e.message) || e}` }; }
      let r;
      try { r = await call(exe('schtasks.exe'), ['/create', '/tn', name, '/xml', at, '/f']); } finally { try { fs.unlinkSync(at); } catch (_) { /* gone */ } }
      if (r.error || r.code !== 0) return { ok: false, reason: failureOf(r, 'schtasks /create') };
      return { ok: true, changed: true };
    },
    async remove() {
      const s = await look();
      if (!s.ok) return s;
      if (s.state === 'absent') return { ok: true, changed: false };
      const r = await call(exe('schtasks.exe'), ['/delete', '/tn', name, '/f']);
      if (!r.error && r.code === 0) return { ok: true, changed: true };
      const again = await look();
      if (again.ok && again.state === 'absent') return { ok: true, changed: true };
      return { ok: false, reason: failureOf(r, 'schtasks /delete') };
    },
  };
}

module.exports = { entry, xmlFor, sddlOf, actionOf, bytesOf, specIn, disabledIn, sidIn, failureOf, quotedArg, INTERVAL_MIN, MARK };
