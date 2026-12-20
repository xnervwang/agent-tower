// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The LaunchAgent that starts the conversation host on macOS while no VS Code window is open (autostart.js): a
 * property list in ~/Library/LaunchAgents that runs the launcher (launcher.js) when the user logs in and every minute
 * after that. launchd loads the agents of that folder into the user's GUI domain (gui/<uid>) at login and ends them at
 * logout, so on macOS the host starts only once the user has logged in; running before that would take a
 * LaunchDaemon, which needs an administrator, and Agent Tower installs none.
 *
 * For the folder <base> of Agent Tower's files (dirs.js), with <id> its dirs.js hashOf(<base>) as the crontab lines
 * use it, the agent is labelled io.github.xnervwang.agent-tower.autostart.<id> (LABEL_PREFIX), the file being
 * <label>.plist, so that another folder's agent, as on a test machine, is told apart from this one. It says:
 *
 *   ProgramArguments     /bin/sh <base>/bin/start-host launchd <id>: the launcher knows from "launchd" which entry
 *                        to remove when Agent Tower is gone
 *   RunAtLoad            the host starts at login, as @reboot starts it on Linux, rather than a minute later
 *   StartInterval 60     and is started again within a minute when it ends. launchd misses a firing that falls in a
 *                        sleep and does not make it up; the scheduler makes up the runs it missed when it runs again
 *   ProcessType          Interactive: left out, launchd throttles the job's CPU and I/O, and the host it starts is the
 *                        one the windows talk to once they open, which then answers them as slowly
 *   AbandonProcessGroup  the launcher starts the host in its own process group (there is no setsid on macOS) and exits;
 *                        without this launchd ends every process of that group when the launcher exits
 *   StandardOutPath, StandardErrorPath
 *                        run/<host>/launchd.log: what sh says when it cannot run the launcher at all
 *
 * The agent is loaded with `launchctl bootstrap gui/<uid> <file>` and unloaded with `launchctl bootout
 * gui/<uid>/<label>`, rather than with load and unload, which launchctl(1) lists among its legacy subcommands: these
 * name the GUI domain whatever session the caller is in (a window over SSH is not in the GUI session, and load would
 * put the agent in the domain of that session), and they fail when they do not do what they say. Where the user has no
 * GUI session yet (logged in over SSH only), nothing is loaded now: launchd loads the file at the next login, so the
 * entry counts as in place.
 *
 * entry({ d, launcher, id, env, home, uid, run, agentsDir, command, platform, machine }) gives { kind, state(),
 * install(), remove() } as crontab.js entry() does. state() resolves to { ok, state }, the state 'installed' (this
 * build's file, loaded or to be loaded at login), 'absent' (no file, nothing loaded), 'partial' (another file, or one
 * not loaded though the GUI domain is there) or 'disabled' (the user turned it off: it is left so, and installing fails
 * with the reason 'disabled'). Reasons begin with a fixed word: 'launchctl-missing', 'launchctl-failed', 'timeout',
 * 'denied' (the folder or file cannot be written), 'guarded' (crontab.js refusal(): a test, or a HOME or folder that is
 * not the account's) and 'path'.
 *
 * The user turns the agent off in one of two ways, and only one of them leaves a record launchctl reads. launchctl
 * disable writes it into the table `launchctl print-disabled` prints ("<label>" => disabled, or => true before macOS
 * 13). The switch in System Settings > General > Login Items & Extensions (Login Items on earlier releases), where the
 * agent is listed as "sh", the program it runs, is kept by the system's background task management in a store of its
 * own that only an administrator can read (sfltool dumpbtm), and on macOS 27 turning it off only unloads the agent
 * (bootout), writing nothing to that table: the file stays as it was and the agent is no longer loaded. That is also
 * what an agent never loaded yet looks like, which installing loads. To tell the two apart, each time the agent is read
 * back loaded the machine is noted in bin/launchd-loaded (LOADED_FILE, one line "<label> <machine>", the machine as
 * src/schedules/machine.js machineId() names it, which a change of the machine's name does not change): a file of
 * this label that is there, in a GUI domain that is there, not loaded and not in that table, after it was seen loaded
 * on this machine, was turned off, and is 'disabled' too. An agent never seen loaded here is 'partial' as before.
 * Agent Tower forgets what it saw before it unloads the agent itself (install() replacing an earlier file, remove()),
 * so that its own bootout is not taken for the user's; the note goes with the entry, and with the launcher's own
 * removal of it. With no GUI domain (logged in over SSH only) nothing is loaded and nothing is judged: the file waits
 * for the login. Once the user turns the agent on again, launchd loads it and it reads back loaded, the note as it was.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crontab = require('./crontab');
const { privateDir, writeAtomic } = require('./files');

const LABEL_PREFIX = 'io.github.xnervwang.agent-tower.autostart.';
const INTERVAL_S = 60;
const LOG = 'launchd.log';
const LOADED_FILE = 'launchd-loaded';
const LOADED_HEAD = '# agent-tower launchd loaded format=1';
/* A machine as machine.js names it, which a line of LOADED_FILE can hold. */
const MACHINE = /^[A-Za-z0-9:_-]{1,100}$/;

const labelOf = (id) => `${LABEL_PREFIX}${id}`;
const agentsDirOf = (home) => path.join(home, 'Library', 'LaunchAgents');
const loadedFileOf = (d) => path.join(d.base, 'bin', LOADED_FILE);

/* The lines of bin/launchd-loaded's text `text`, as [label, machine]. */
function seenIn(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const m = /^(\S+) (\S+)$/.exec(line);
    if (m && MACHINE.test(m[2])) out.push([m[1], m[2]]);
  }
  return out;
}
const seenText = (lines) => `${[LOADED_HEAD, ...lines.map(([l, m]) => `${l} ${m}`)].join('\n')}\n`;

const escaped = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* The property list's text for the launcher at `launcher`, the id `id` and the log `log`. Throws 'path' for a path a
   property list cannot hold, or an id that is not one. */
function plistFor({ launcher, id, log }) {
  for (const p of [launcher, log]) {
    if (!path.isAbsolute(String(p || '')) || /[\0-\x08\x0b\x0c\x0e-\x1f]/.test(String(p))) throw Object.assign(new Error(`path: ${JSON.stringify(p)} cannot be named in a property list`), { reason: 'path' });
  }
  if (!/^[0-9a-f]{16}$/.test(String(id))) throw Object.assign(new Error(`path: ${JSON.stringify(id)} is not an id`), { reason: 'path' });
  const s = (v) => `<string>${escaped(v)}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	${s(labelOf(id))}
	<key>ProgramArguments</key>
	<array>
		${s('/bin/sh')}
		${s(launcher)}
		${s('launchd')}
		${s(id)}
	</array>
	<key>RunAtLoad</key>
	<true/>
	<key>StartInterval</key>
	<integer>${INTERVAL_S}</integer>
	<key>ProcessType</key>
	<string>Interactive</string>
	<key>AbandonProcessGroup</key>
	<true/>
	<key>StandardOutPath</key>
	${s(log)}
	<key>StandardErrorPath</key>
	${s(log)}
</dict>
</plist>
`;
}

/* Whether launchctl print-disabled's text `text` says the job `label` is turned off ("label" => disabled, or => true
   on releases before macOS 13). */
function disabledIn(text, label) {
  const at = String(text || '').split('\n').find((l) => l.includes(`"${label}"`));
  return !!at && /=>\s*(disabled|true)\b/.test(at);
}

/* The reason for a launchctl run `r` that failed. */
function failureOf(r, what) {
  if (r.error) {
    if (r.error.code === 'ENOENT') return 'launchctl-missing: there is no launchctl program';
    if (r.error.code === 'ETIMEDOUT') return `timeout: ${r.error.message}`;
    return `launchctl-failed: ${what}: ${r.error.message}`;
  }
  const said = String(r.stderr || r.stdout || '').trim().split('\n')[0] || `exit ${r.code}`;
  return `launchctl-failed: ${what}: ${said}`;
}

const uidOf = () => (typeof process.getuid === 'function' ? process.getuid() : null);

/* The reason a file system error `e` gives, writing what `what` names. */
const writeFailure = (e, what) => `${e && (e.code === 'EACCES' || e.code === 'EPERM' || e.code === 'EROFS') ? 'denied' : 'launchctl-failed'}: writing ${what}: ${(e && e.message) || e}`;

function entry({ d, launcher, id, env = process.env, home, uid = uidOf(), run = crontab.runCommand, agentsDir, command = 'launchctl', platform = 'darwin', machine }) {
  const label = labelOf(id);
  const mark = loadedFileOf(d);
  /* This machine, as bin/launchd-loaded names it; '' when it cannot be told. */
  const here = () => {
    let m = '';
    try { m = String(machine === undefined ? require('../schedules/machine').machineId() : (typeof machine === 'function' ? machine() : machine) || ''); } catch (_) { m = ''; }
    return MACHINE.test(m) ? m : '';
  };
  const marks = () => { try { return seenIn(fs.readFileSync(mark, 'utf8')); } catch (_) { return []; } };
  const seenHere = () => { const m = here(); return !!m && marks().some(([l, x]) => l === label && x === m); };
  /* Notes that the agent was read back loaded on this machine. A note that cannot be written leaves the agent's state
     read as before: one not loaded then is partial. */
  const noteSeen = () => {
    const m = here();
    if (!m) return;
    const had = marks();
    if (had.some(([l, x]) => l === label && x === m)) return;
    try { privateDir(path.dirname(mark)); writeAtomic(mark, seenText([...had, [label, m]])); } catch (_) { /* judged as before */ }
  };
  /* Forgets what was seen of the agent, before Agent Tower unloads it itself: on this machine, or with `all` on every
     machine, as removing its file removes it from every machine on this home folder. */
  const forgetSeen = (all = false) => {
    const m = here();
    const had = marks();
    const left = had.filter(([l, x]) => l !== label || (!all && x !== m));
    if (left.length === had.length && !(all && fs.existsSync(mark))) return;
    try { if (left.length) writeAtomic(mark, seenText(left)); else fs.unlinkSync(mark); } catch (_) { /* gone already, or read as before */ }
  };
  const accountHome = home === undefined ? (() => { try { return os.userInfo().homedir || ''; } catch (_) { return ''; } })() : home;
  const dir = agentsDir || agentsDirOf(accountHome || os.homedir());
  const file = path.join(dir, `${label}.plist`);
  const log = path.join(d.run, LOG);
  let want = null;
  let bad = '';
  try { want = plistFor({ launcher, id, log }); } catch (e) { bad = e.message; }
  const domain = `gui/${uid}`;
  const refused = () => crontab.refusal({ base: d.base, env, home: accountHome, platform, what: 'the LaunchAgents folder' });
  const launchctl = async (args) => {
    try { return await run(command, args, null); } catch (e) { return { code: null, stdout: '', stderr: '', error: e }; }
  };

  /* { ok, state, hasDomain, loaded, disabled, off } as the file and launchd have it, `off` saying how the user turned
     it off: 'table' (print-disabled lists it), 'login-items' (not loaded after it was seen loaded here) or ''. */
  async function look() {
    const why = bad || refused();
    if (why) return { ok: false, reason: why };
    if (!Number.isInteger(uid)) return { ok: false, reason: 'launchctl-failed: the user id of this process is not known' };
    let text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (!e || e.code !== 'ENOENT') return { ok: false, reason: `launchctl-failed: reading ${file}: ${(e && e.message) || e}` }; }
    const dom = await launchctl(['print', domain]);
    if (dom.error) return { ok: false, reason: failureOf(dom, `launchctl print ${domain}`) };
    const hasDomain = dom.code === 0;
    let loaded = false, disabled = false;
    if (hasDomain) {
      const job = await launchctl(['print', `${domain}/${label}`]);
      if (job.error) return { ok: false, reason: failureOf(job, `launchctl print ${domain}/${label}`) };
      loaded = job.code === 0;
      const off = await launchctl(['print-disabled', domain]);
      disabled = !off.error && off.code === 0 && disabledIn(off.stdout, label);
    }
    if (loaded && text !== null) noteSeen();
    /* Any file of this label: one an earlier build wrote is turned off as well, and left so. */
    const unloaded = text !== null && hasDomain && !loaded && !disabled && seenHere();
    let state;
    if (text === null && !loaded) state = 'absent';
    else if (text === want && disabled) state = 'disabled';
    else if (text === want && (loaded || !hasDomain)) state = 'installed';
    else if (unloaded) state = 'disabled';
    else state = 'partial';
    return { ok: true, state, hasDomain, loaded, disabled, off: disabled ? 'table' : unloaded ? 'login-items' : '' };
  }

  const turnedOff = (off) => (off === 'login-items'
    ? `disabled: the LaunchAgent ${label} was turned off in System Settings > General > Login Items & Extensions, where it is listed as "sh"; Agent Tower leaves it so`
    : `disabled: the LaunchAgent ${label} is turned off (System Settings > General > Login Items); Agent Tower leaves it so`);

  return {
    kind: 'launchd',
    file,
    label,
    plist: () => want,
    async state() {
      const s = await look();
      return s.ok ? { ok: true, state: s.state } : s;
    },
    async install() {
      const s = await look();
      if (!s.ok) return s;
      if (s.state === 'installed') return { ok: true, changed: false };
      if (s.off) return { ok: false, reason: turnedOff(s.off) };
      try { fs.mkdirSync(dir, { recursive: true, mode: 0o755 }); } catch (e) { return { ok: false, reason: writeFailure(e, dir) }; }
      try { privateDir(d.run); } catch (e) { return { ok: false, reason: writeFailure(e, d.run) }; }
      /* launchd skips a property list that others than its owner can write. */
      try { writeAtomic(file, want, 0o644); } catch (e) { return { ok: false, reason: writeFailure(e, file) }; }
      if (!s.hasDomain) return { ok: true, changed: true };
      /* A loaded agent of an earlier file keeps what that file said until it is loaded again; unloaded here, it is not
         one the user turned off, should loading it again fail. */
      if (s.loaded) { forgetSeen(); await launchctl(['bootout', `${domain}/${label}`]); }
      const r = await launchctl(['bootstrap', domain, file]);
      if (r.error) return { ok: false, reason: failureOf(r, `launchctl bootstrap ${domain}`) };
      if (r.code !== 0) {
        const again = await look();
        if (again.ok && again.state === 'installed') return { ok: true, changed: true };
        if (again.ok && again.off) return { ok: false, reason: turnedOff(again.off) };
        return { ok: false, reason: failureOf(r, `launchctl bootstrap ${domain}`) };
      }
      return { ok: true, changed: true };
    },
    async remove() {
      const s = await look();
      if (!s.ok) return s;
      /* Before the agent is unloaded, so that one this leaves unloaded with its file still there is not read as the
         user's doing. */
      forgetSeen(true);
      if (s.state === 'absent') return { ok: true, changed: false };
      if (s.loaded) {
        const r = await launchctl(['bootout', `${domain}/${label}`]);
        if (r.error) return { ok: false, reason: failureOf(r, `launchctl bootout ${domain}/${label}`) };
        if (r.code !== 0) {
          const again = await look();
          if (!again.ok) return again;
          if (again.loaded) return { ok: false, reason: failureOf(r, `launchctl bootout ${domain}/${label}`) };
        }
      }
      try { fs.unlinkSync(file); } catch (e) { if (!e || e.code !== 'ENOENT') return { ok: false, reason: writeFailure(e, file) }; }
      return { ok: true, changed: true };
    },
  };
}

module.exports = { entry, plistFor, labelOf, agentsDirOf, disabledIn, loadedFileOf, seenIn, LABEL_PREFIX, INTERVAL_S, LOG, LOADED_FILE };
