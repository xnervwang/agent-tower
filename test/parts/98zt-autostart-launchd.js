// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The LaunchAgent that starts the conversation host on macOS (src/agent-host/launchd.js): what its property list says,
 * word for word; that installing writes it to the LaunchAgents folder and loads it into the GUI domain once, however
 * often it is asked; that removing unloads it and leaves nothing; an earlier build's agent replaced and loaded again;
 * no GUI session (the file waits for the next login); an agent the user turned off left so, with launchctl disable or
 * in Login Items & Extensions, which only unloads it and which bin/launchd-loaded tells from an agent not loaded yet;
 * what launchctl's failures say; and the refusal that keeps a test, or any run whose HOME or folder is not the
 * account's, off the user's LaunchAgents before launchctl runs at all. launchctl here is a stand-in kept in memory;
 * nothing runs the real one.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const LD = require(path.join(root, 'src', 'agent-host', 'launchd.js'));
  const C = require(path.join(root, 'src', 'agent-host', 'crontab.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const ID = '0123456789abcdef';
  const UID = 501;

  eq(LD.plistFor({ launcher: '/Users/someone/.agent-tower/bin/start-host', id: ID, log: '/Users/someone/.agent-tower/run/mac/launchd.log' }), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>io.github.xnervwang.agent-tower.autostart.0123456789abcdef</string>
	<key>ProgramArguments</key>
	<array>
		<string>/bin/sh</string>
		<string>/Users/someone/.agent-tower/bin/start-host</string>
		<string>launchd</string>
		<string>0123456789abcdef</string>
	</array>
	<key>RunAtLoad</key>
	<true/>
	<key>StartInterval</key>
	<integer>60</integer>
	<key>ProcessType</key>
	<string>Interactive</string>
	<key>AbandonProcessGroup</key>
	<true/>
	<key>StandardOutPath</key>
	<string>/Users/someone/.agent-tower/run/mac/launchd.log</string>
	<key>StandardErrorPath</key>
	<string>/Users/someone/.agent-tower/run/mac/launchd.log</string>
</dict>
</plist>
`, 'the property list: labelled by the folder\'s id, it runs the launcher through /bin/sh at login and every 60 seconds, unthrottled, '
    + 'leaves the host it starts running, and writes what sh says under run/<host>/');
  eq(LD.plistFor({ launcher: '/Users/a & b/<x>/.agent-tower/bin/start-host', id: ID, log: '/l' }).includes('<string>/Users/a &amp; b/&lt;x&gt;/.agent-tower/bin/start-host</string>'), true,
    'a path with &, < or > in it is escaped for the property list');
  for (const [o, what] of [[{ launcher: 'relative/start-host', id: ID, log: '/l' }, 'a relative launcher'], [{ launcher: '/a\x01b', id: ID, log: '/l' }, 'a control character'],
    [{ launcher: '/a', id: 'not-an-id', log: '/l' }, 'an id that is not one']]) {
    let reason = '';
    try { LD.plistFor(o); } catch (e) { reason = e.reason; }
    eq(reason, 'path', `${what} cannot be named in a property list`);
  }
  eq([LD.disabledIn('disabled services = {\n\t"com.apple.x" => enabled\n\t"io.github.xnervwang.agent-tower.autostart.0123456789abcdef" => disabled\n}\n', LD.labelOf(ID)),
    LD.disabledIn('\t"io.github.xnervwang.agent-tower.autostart.0123456789abcdef" => true\n', LD.labelOf(ID)),
    LD.disabledIn('\t"io.github.xnervwang.agent-tower.autostart.0123456789abcdef" => enabled\n', LD.labelOf(ID)),
    LD.disabledIn('\t"io.github.xnervwang.agent-tower.autostart.fedcba9876543210" => disabled\n', LD.labelOf(ID))],
  [true, true, false, false], 'launchctl print-disabled: "<label>" => disabled (or => true before macOS 13) turns this agent off, another label\'s line does not');

  /* launchctl kept in memory: whether the GUI domain is there, which labels are loaded from which text, which are off. */
  const stand = ({ domain = true, disabled = false, failBootstrap = '', failBootout = '', missing = false, slow = false } = {}) => {
    const loaded = new Map();
    const calls = [];
    const s = { loaded, calls, domain, disabled };
    s.run = async (command, args) => {
      calls.push([command, ...args]);
      if (missing) return { code: null, stdout: '', stderr: '', error: Object.assign(new Error(`spawn ${command} ENOENT`), { code: 'ENOENT' }) };
      if (slow) return { code: null, stdout: '', stderr: '', error: Object.assign(new Error(`${command} ${args.join(' ')} took longer than 15000 ms`), { code: 'ETIMEDOUT' }) };
      const [verb, a, b] = args;
      const dom = `gui/${UID}`;
      if (verb === 'print' && a === dom) return s.domain ? { code: 0, stdout: `${dom} = {\n}\n`, stderr: '' } : { code: 113, stdout: '', stderr: 'Could not find domain for user gui: 501\n' };
      if (verb === 'print' && a.startsWith(`${dom}/`)) return loaded.has(a.slice(dom.length + 1)) ? { code: 0, stdout: `${a} = {\n}\n`, stderr: '' } : { code: 113, stdout: '', stderr: `Could not find service "${a.slice(dom.length + 1)}" in domain for user gui: 501\n` };
      if (verb === 'print-disabled') return { code: 0, stdout: `disabled services = {\n\t"${LD.labelOf(ID)}" => ${s.disabled ? 'disabled' : 'enabled'}\n}\n`, stderr: '' };
      if (verb === 'bootstrap') {
        if (failBootstrap) return { code: 5, stdout: '', stderr: `${failBootstrap}\n` };
        const text = fs.readFileSync(b, 'utf8');
        const label = /<key>Label<\/key>\s*<string>([^<]+)<\/string>/.exec(text)[1];
        if (loaded.has(label)) return { code: 5, stdout: '', stderr: 'Bootstrap failed: 5: Input/output error\n' };
        loaded.set(label, text);
        return { code: 0, stdout: '', stderr: '' };
      }
      if (verb === 'bootout') {
        if (failBootout) return { code: 1, stdout: '', stderr: `${failBootout}\n` };
        const label = a.slice(dom.length + 1);
        if (!loaded.delete(label)) return { code: 3, stdout: '', stderr: 'Boot-out failed: 3: No such process\n' };
        return { code: 0, stdout: '', stderr: '' };
      }
      return { code: 64, stdout: '', stderr: 'Unrecognized subcommand\n' };
    };
    return s;
  };
  /* A home of its own with a folder of Agent Tower's files in it; the environment of a test machine. */
  const world = (name, standIn, more = {}) => {
    const home = path.join(tmp(name), 'home');
    const d = dirsOf.dirs(path.join(home, '.agent-tower'));
    const launcher = path.join(d.base, 'bin', 'start-host');
    const e = LD.entry({ d, launcher, id: ID, env: { HOME: home, [C.TEST_MACHINE]: '1' }, home, uid: UID, run: standIn.run, ...more });
    return { home, d, launcher, e, file: path.join(home, 'Library', 'LaunchAgents', `${LD.labelOf(ID)}.plist`) };
  };
  const verbs = (s) => s.calls.map((c) => c[1]).filter((v) => v === 'bootstrap' || v === 'bootout');

  {
    const s = stand();
    const w = world('launchd-on-off', s);
    eq(await w.e.state(), { ok: true, state: 'absent' }, 'with no file and nothing loaded, the entry is absent');
    const first = await w.e.install();
    const text = fs.readFileSync(w.file, 'utf8');
    const mode = fs.statSync(w.file).mode & 0o022;
    eq([first, text === w.e.plist(), mode, w.e.file, [...s.loaded.keys()], s.calls.find((c) => c[1] === 'bootstrap')],
      [{ ok: true, changed: true }, true, 0, w.file, [LD.labelOf(ID)], ['launchctl', 'bootstrap', `gui/${UID}`, w.file]],
      'installing writes the property list to ~/Library/LaunchAgents/<label>.plist, writable by its owner only, and loads it into gui/<uid> with bootstrap');
    eq(fs.existsSync(w.d.run), true, 'the folder its log goes to is made');
    const again = await w.e.install();
    eq([await w.e.state(), again, verbs(s)], [{ ok: true, state: 'installed' }, { ok: true, changed: false }, ['bootstrap']], 'installing again loads nothing again and writes nothing');
    const gone = await w.e.remove();
    eq([gone, fs.existsSync(w.file), [...s.loaded.keys()], verbs(s), s.calls.find((c) => c[1] === 'bootout')],
      [{ ok: true, changed: true }, false, [], ['bootstrap', 'bootout'], ['launchctl', 'bootout', `gui/${UID}/${LD.labelOf(ID)}`]],
      'removing unloads it with bootout gui/<uid>/<label> and deletes the file: nothing of it is left');
    eq([await w.e.remove(), await w.e.state(), verbs(s).length], [{ ok: true, changed: false }, { ok: true, state: 'absent' }, 2], 'removing again does nothing');
  }

  {
    const s = stand({ domain: false });
    const w = world('launchd-no-gui', s);
    const r = await w.e.install();
    eq([r, fs.readFileSync(w.file, 'utf8') === w.e.plist(), verbs(s), await w.e.state()], [{ ok: true, changed: true }, true, [], { ok: true, state: 'installed' }],
      'with no GUI session (logged in over SSH only) the file is written and nothing is loaded: launchd loads it at the next login, so it is in place');
    eq([await w.e.remove(), fs.existsSync(w.file), verbs(s)], [{ ok: true, changed: true }, false, []], 'and removing it then deletes the file and unloads nothing');
  }

  {
    const s = stand();
    const w = world('launchd-earlier', s);
    fs.mkdirSync(path.dirname(w.file), { recursive: true });
    const earlier = w.e.plist().replace('<integer>60</integer>', '<integer>300</integer>');
    fs.writeFileSync(w.file, earlier);
    s.loaded.set(LD.labelOf(ID), earlier);
    eq((await w.e.state()).state, 'partial', 'an earlier build\'s agent, loaded, is partial');
    const r = await w.e.install();
    eq([r, fs.readFileSync(w.file, 'utf8') === w.e.plist(), s.loaded.get(LD.labelOf(ID)) === w.e.plist(), verbs(s)], [{ ok: true, changed: true }, true, true, ['bootout', 'bootstrap']],
      'it is replaced, unloaded and loaded again, so that launchd runs what this build wrote');
    const s2 = stand();
    const w2 = world('launchd-not-loaded', s2);
    fs.mkdirSync(path.dirname(w2.file), { recursive: true });
    fs.writeFileSync(w2.file, w2.e.plist());
    eq([(await w2.e.state()).state, await w2.e.install(), verbs(s2)], ['partial', { ok: true, changed: true }, ['bootstrap']],
      'this build\'s file not loaded though the GUI domain is there is partial, and installing loads it');
    const s3 = stand();
    const w3 = world('launchd-loaded-no-file', s3);
    s3.loaded.set(LD.labelOf(ID), 'whatever');
    eq([(await w3.e.state()).state, await w3.e.remove(), [...s3.loaded.keys()]], ['partial', { ok: true, changed: true }, []], 'an agent loaded with its file gone is unloaded when the entry goes');
  }

  {
    const s = stand({ disabled: true });
    const w = world('launchd-disabled', s);
    fs.mkdirSync(path.dirname(w.file), { recursive: true });
    fs.writeFileSync(w.file, w.e.plist());
    const r = await w.e.install();
    eq([(await w.e.state()).state, r.ok, r.reason.split(':')[0], verbs(s)], ['disabled', false, 'disabled', []],
      'an agent the user turned off in Login Items is disabled: installing fails with that reason and does not load it behind the user\'s back');
    eq([await w.e.remove(), fs.existsSync(w.file)], [{ ok: true, changed: true }, false], 'it is still removed when the entry is not wanted');
    const s2 = stand({ disabled: true });
    const w2 = world('launchd-disabled-fresh', s2);
    const r2 = await w2.e.install();
    eq([r2.ok, r2.reason.split(':')[0], fs.existsSync(w2.file)], [false, 'disabled', false], 'nor is a new file written for a label the user turned off');
  }

  {
    /* Turned off in System Settings > General > Login Items & Extensions, which on macOS 27 only unloads the agent:
       the file stays, print-disabled says nothing. What tells it from an agent not loaded yet is bin/launchd-loaded. */
    const MAC = 'platform-uuid:0123456789abcdef0123456789abcdef';
    const OTHER = 'platform-uuid:fedcba9876543210fedcba9876543210';
    const s = stand();
    const w = world('launchd-login-items', s, { machine: MAC });
    const mark = LD.loadedFileOf(w.d);
    await w.e.install();
    const was = fs.existsSync(mark);
    const back = await w.e.state();
    const noted = fs.readFileSync(mark, 'utf8');
    const mode = fs.statSync(mark).mode & 0o077;
    eq([was, back, noted, mode, LD.seenIn(noted)], [false, { ok: true, state: 'installed' }, `# agent-tower launchd loaded format=1\n${LD.labelOf(ID)} ${MAC}\n`, 0, [[LD.labelOf(ID), MAC]]],
      'an agent read back loaded, as reconcile reads it after installing, notes this machine in bin/launchd-loaded, by its machine id, readable by its owner only');
    const at = fs.statSync(mark).mtimeMs;
    await w.e.state();
    eq(fs.statSync(mark).mtimeMs, at, 'read back loaded again, the note is not written again');

    s.loaded.delete(LD.labelOf(ID));
    const r = await w.e.install();
    eq([await w.e.state(), r.ok, r.reason, verbs(s), fs.readFileSync(w.file, 'utf8') === w.e.plist()],
      [{ ok: true, state: 'disabled' }, false, `disabled: the LaunchAgent ${LD.labelOf(ID)} was turned off in System Settings > General > Login Items & Extensions, where it is listed as "sh"; Agent Tower leaves it so`,
        ['bootstrap'], true],
      'its file there, the GUI domain there, not loaded and not in print-disabled after it was seen loaded here: the user turned it off, it is disabled, '
        + 'and installing fails with that reason and does not load it again');
    const view = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
    eq(view.entryLine({ state: 'failed', reason: r.reason, wanted: true, needed: true, consent: true }, 'darwin'),
      { tone: 'bad', text: `Tasks run only while VS Code is open: the LaunchAgent ${LD.labelOf(ID)} was turned off in System Settings > General > Login Items & Extensions, where it is listed as "sh"; Agent Tower leaves it so.`, act: 'entryRetry', label: 'Try Again' },
      'the view says so in red, with Try Again for once the user turns it on there');

    const renamed = LD.entry({ d: dirsOf.dirs(w.d.base, 'darwin', 'renamed-air'), launcher: w.launcher, id: ID, env: { HOME: w.home, [C.TEST_MACHINE]: '1' }, home: w.home, uid: UID, run: s.run, machine: MAC });
    eq([(await renamed.state()).state, (await renamed.install()).ok, verbs(s)], ['disabled', false, ['bootstrap']], 'with the machine renamed, as a Mac is by the network it joins, it is still told turned off');
    const other = LD.entry({ d: w.d, launcher: w.launcher, id: ID, env: { HOME: w.home, [C.TEST_MACHINE]: '1' }, home: w.home, uid: UID, run: stand().run, machine: OTHER });
    eq((await other.state()).state, 'partial', 'on another machine of this home folder, which never saw it loaded, it is partial as before');

    s.domain = false;
    eq((await w.e.state()).state, 'installed', 'with no GUI session (logged in over SSH only) nothing is judged: the file waits for the login');
    s.domain = true;

    s.loaded.set(LD.labelOf(ID), fs.readFileSync(w.file, 'utf8'));
    eq([await w.e.state(), fs.readFileSync(mark, 'utf8')], [{ ok: true, state: 'installed' }, noted], 'turned on again there, launchd loads it: it reads back loaded, the note as it was');

    s.loaded.delete(LD.labelOf(ID));
    eq([await w.e.remove(), fs.existsSync(w.file), fs.existsSync(mark), verbs(s)], [{ ok: true, changed: true }, false, false, ['bootstrap']],
      'not wanted, one turned off is still removed: its file and the note go, and nothing is unloaded');
  }

  {
    const MAC = 'platform-uuid:0123456789abcdef0123456789abcdef';
    const s = stand();
    const w = world('launchd-login-items-earlier', s, { machine: MAC });
    fs.mkdirSync(path.dirname(w.file), { recursive: true });
    const earlier = w.e.plist().replace('<integer>60</integer>', '<integer>300</integer>');
    fs.writeFileSync(w.file, earlier);
    s.loaded.set(LD.labelOf(ID), earlier);
    eq((await w.e.state()).state, 'partial', 'an earlier build\'s agent, loaded, is partial, and is seen loaded here');
    s.loaded.delete(LD.labelOf(ID));
    const r = await w.e.install();
    eq([(await w.e.state()).state, r.reason.split(':')[0], fs.readFileSync(w.file, 'utf8') === earlier, verbs(s)], ['disabled', 'disabled', true, []],
      'turned off then, it is disabled as well: its file is not replaced and nothing is loaded');

    const s2 = stand({ failBootstrap: 'Bootstrap failed: 5: Input/output error' });
    const w2 = world('launchd-own-bootout', s2, { machine: MAC });
    fs.mkdirSync(path.dirname(w2.file), { recursive: true });
    fs.writeFileSync(w2.file, earlier);
    s2.loaded.set(LD.labelOf(ID), earlier);
    await w2.e.state();
    const r2 = await w2.e.install();
    eq([r2.reason.split(':')[0], verbs(s2), (await w2.e.state()).state, LD.seenIn(fs.existsSync(LD.loadedFileOf(w2.d)) ? fs.readFileSync(LD.loadedFileOf(w2.d), 'utf8') : '')],
      ['launchctl-failed', ['bootout', 'bootstrap'], 'partial', []],
      'replacing an earlier loaded agent, Agent Tower unloads it itself and forgets it was seen loaded first: a bootstrap that fails then is launchctl-failed and partial, not turned off');
  }

  if (typeof process.getuid === 'function' && process.getuid() === 0) note('a note in bin/ that cannot be written is checked where the suite does not run as root');
  else if (process.platform === 'win32') note('a note in bin/ that cannot be written is checked where folders have POSIX modes');
  else {
    const s = stand();
    const w = world('launchd-note-denied', s, { machine: 'platform-uuid:0123456789abcdef0123456789abcdef' });
    const bin = path.dirname(LD.loadedFileOf(w.d));
    fs.mkdirSync(bin, { recursive: true });
    fs.chmodSync(bin, 0o500);
    try {
      const r = await w.e.install();
      s.loaded.delete(LD.labelOf(ID));
      eq([r, fs.existsSync(LD.loadedFileOf(w.d)), (await w.e.state()).state], [{ ok: true, changed: true }, false, 'partial'],
        'a note that cannot be written does not keep the agent from being installed, and one not loaded then is partial, as before');
    } finally { fs.chmodSync(bin, 0o700); }
  }
  eq(LD.seenIn('# agent-tower launchd loaded format=1\nlabel-a platform-uuid:00\nnot a line at all\nlabel-b has space\nlabel-c bad/char\n\n'),
    [['label-a', 'platform-uuid:00']], 'bin/launchd-loaded: only "<label> <machine>" lines are read');

  {
    const s = stand({ failBootstrap: 'Bootstrap failed: 5: Input/output error' });
    const w = world('launchd-bootstrap-fails', s);
    const r = await w.e.install();
    eq(r, { ok: false, reason: `launchctl-failed: launchctl bootstrap gui/${UID}: Bootstrap failed: 5: Input/output error` }, 'a bootstrap that fails is launchctl-failed with what it said');
    const s2 = stand();
    const w2 = world('launchd-bootstrap-raced', s2);
    /* Another window loads the same file between this one's look and its bootstrap. */
    const inner = s2.run;
    s2.run = async (c, a) => {
      if (a[0] === 'bootstrap') s2.loaded.set(LD.labelOf(ID), fs.readFileSync(a[2], 'utf8'));
      return inner(c, a);
    };
    eq([await w2.e.install(), await w2.e.state()], [{ ok: true, changed: true }, { ok: true, state: 'installed' }],
      'a bootstrap that fails because the same agent was just loaded (Input/output error) is no failure: it is read back as in place');
    const s3 = stand({ failBootout: 'Boot-out failed: 1: Operation not permitted' });
    const w3 = world('launchd-bootout-fails', s3);
    await w3.e.install();
    eq([await w3.e.remove(), fs.existsSync(w3.file)], [{ ok: false, reason: `launchctl-failed: launchctl bootout gui/${UID}/${LD.labelOf(ID)}: Boot-out failed: 1: Operation not permitted` }, true],
      'a bootout that fails while the agent stays loaded is a failure, and the file stays for the next try');
    const missing = await world('launchd-missing', stand({ missing: true })).e.state();
    const slow = await world('launchd-slow', stand({ slow: true })).e.install();
    eq([missing.reason.split(':')[0], slow.reason.split(':')[0]], ['launchctl-missing', 'timeout'], 'no launchctl program is launchctl-missing, one that hangs is timeout');
    const nouid = await world('launchd-no-uid', stand(), { uid: null }).e.state();
    eq(nouid.reason.split(':')[0], 'launchctl-failed', 'with no user id there is no GUI domain to name');
  }

  if (typeof process.getuid === 'function' && process.getuid() === 0) note('a LaunchAgents folder that refuses writes is checked where the suite does not run as root');
  else if (process.platform === 'win32') note('a LaunchAgents folder that refuses writes is checked where folders have POSIX modes');
  else {
    const s = stand();
    const w = world('launchd-denied', s);
    fs.mkdirSync(path.dirname(w.file), { recursive: true });
    fs.chmodSync(path.dirname(w.file), 0o500);
    try {
      const r = await w.e.install();
      eq([r.ok, r.reason.split(':')[0], verbs(s)], [false, 'denied', []], 'a LaunchAgents folder that cannot be written (as a device manager can make it) is denied, and nothing is loaded');
    } finally { fs.chmodSync(path.dirname(w.file), 0o755); }
  }

  {
    /* The refusal: launchctl must never be run where it is refused. */
    const HOME = '/Users/someone';
    const tryWith = async (o) => {
      const s = stand();
      const e = LD.entry({ d: dirsOf.dirs(`${HOME}/.agent-tower`), launcher: `${HOME}/.agent-tower/bin/start-host`, id: ID, home: HOME, uid: UID, run: s.run,
        agentsDir: path.join(tmp('launchd-guard'), 'LaunchAgents'), ...o });
      const r = await e.state();
      return [r.ok, (r.reason || '').split(':')[0], s.calls.length];
    };
    eq(await tryWith({ env: { HOME } }), [true, '', 3], 'with the account\'s HOME and its ~/.agent-tower, launchctl is asked');
    eq(await tryWith({ env: { HOME, NODE_TEST_CONTEXT: 'child-v8', [C.TEST_MACHINE]: '1' } }), [false, 'guarded', 0], 'in a process a test runner started it is not, flag or not');
    eq(await tryWith({ env: { HOME: '/tmp/a-test-home' } }), [false, 'guarded', 0], 'with another HOME, as a test sets, it is not');
    eq(await tryWith({ env: { HOME }, d: dirsOf.dirs('/tmp/a-test-base') }), [false, 'guarded', 0], 'for a folder other than ~/.agent-tower it is not');
    eq(await tryWith({ env: { HOME: '/tmp/a-test-home', [C.TEST_MACHINE]: '1' }, d: dirsOf.dirs('/tmp/a-test-base') }), [true, '', 3], 'AGENT_TOWER_TEST_MACHINE=1 lets a test machine through');
    const s = stand();
    const r = await LD.entry({ d: dirsOf.dirs(path.join(tmp('launchd-suite'), '.agent-tower')), launcher: '/x/bin/start-host', id: ID, uid: UID, run: s.run }).install();
    eq([r.ok, r.reason.split(':')[0], s.calls.length], [false, 'guarded', 0], 'in this suite\'s own environment the user\'s LaunchAgents are refused before launchctl runs');
  }
};
