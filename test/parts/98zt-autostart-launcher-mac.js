// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sh launcher (src/agent-host/launcher.js) where it runs on macOS, run on this machine with a stand-in uname that
 * says Darwin: it tells a running host from ps (macOS has no /proc), both with this machine's ps and with a stand-in
 * that prints what macOS's ps prints; run by its LaunchAgent ("launchd") with Agent Tower uninstalled it removes the
 * agent's file and itself and unloads the agent last, and keeps off the user's LaunchAgents where crontab.js refusal()
 * would, reading the account's home from Directory Services (a stand-in dscl); it starts the host with nohup where
 * there is no setsid; and on every system it takes the Node a window noted in run/<host>/host-node where no copy is
 * under runtime/, VS Code's program with ELECTRON_RUN_AS_NODE=1 among them. launchctl and dscl are stand-ins; nothing
 * here runs the real ones or touches the user's LaunchAgents.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the sh launcher runs on Linux and macOS'); return; }
  const L = require(path.join(root, 'src', 'agent-host', 'launcher.js'));
  const LD = require(path.join(root, 'src', 'agent-host', 'launchd.js'));
  const A = require(path.join(root, 'src', 'agent-host', 'autostart.js'));
  const C = require(path.join(root, 'src', 'agent-host', 'crontab.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const ID = 'xnervwang.agent-tower';
  const HASH = '0123456789abcdef';
  const which = (t) => ['/usr/bin', '/bin', '/usr/sbin', '/sbin'].map((d) => path.join(d, t)).find((p) => fs.existsSync(p));
  const realUname = which('uname');
  const realPs = which('ps');

  /* The programs the launcher runs, without node, crontab, setsid or uname; `uname` says Darwin, launchctl and dscl
     write down how they were called. */
  const toolsOf = (name, { ps = 'real', setsid = false, dsclHome = '', nodename = '' } = {}) => {
    const bin = tmp(name);
    for (const t of ['sed', 'cut', 'getconf', 'cat', 'wc', 'mv', 'date', 'tail', 'mkdir', 'grep', 'head', 'rm', 'nohup', 'id', 'sleep', 'readlink', 'touch', 'pwd', ...(setsid ? ['setsid'] : [])]) {
      const at = which(t);
      if (at) fs.symlinkSync(at, path.join(bin, t));
    }
    const calls = path.join(bin, 'calls');
    /* With `nodename`, uname -n gives that name, as a Mac's does once a network's DHCP has named it. */
    fs.writeFileSync(path.join(bin, 'uname'), `#!/bin/sh\ncase $1 in -s) echo Darwin ;;${nodename ? ` -n) echo ${nodename} ;;` : ''} *) exec ${realUname} "$@" ;; esac\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'launchctl'), `#!/bin/sh\necho "launchctl $*" >> ${JSON.stringify(calls)}\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'crontab'), `#!/bin/sh\necho "crontab $*" >> ${JSON.stringify(calls)}\nexit 1\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'dscl'), `#!/bin/sh\necho "dscl $*" >> ${JSON.stringify(calls)}\n${dsclHome ? `echo "NFSHomeDirectory: ${dsclHome}"` : 'exit 56'}\n`, { mode: 0o755 });
    if (ps === 'real' && realPs) fs.symlinkSync(realPs, path.join(bin, 'ps'));
    else if (ps && typeof ps === 'object') {
      /* macOS's ps for the processes `ps` lists: pid -> "etime command". */
      const rows = Object.entries(ps).map(([pid, line]) => `  ${pid}) echo ${JSON.stringify(line)} ;;`).join('\n');
      fs.writeFileSync(path.join(bin, 'ps'), `#!/bin/sh\necho "ps $*" >> ${JSON.stringify(calls)}\nfor a in "$@"; do p=$a; done\ncase $p in\n${rows}\n  *) exit 1 ;;\nesac\n`, { mode: 0o755 });
    }
    return { bin, calls: () => { try { return fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } } };
  };

  /* A stand-in for Node that writes down how it was started and exits. */
  const recorder = (file, rec, version = 'v22.3.0') => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh
if [ "$1" = --version ]; then echo ${version}; exit 0; fi
{
  for a in "$@"; do echo "arg=$a"; done
  echo "electron=$ELECTRON_RUN_AS_NODE"
  echo "node=$0"
} > ${JSON.stringify(`${rec}.part`)}
mv ${JSON.stringify(`${rec}.part`)} ${JSON.stringify(rec)}
`, { mode: 0o755 });
  };
  const world = (name, { extension = true, runtime = false } = {}) => {
    const top = tmp(name);
    const home = path.join(top, 'home');
    const base = path.join(home, '.agent-tower');
    const d = dirsOf.dirs(base);
    fs.mkdirSync(d.run, { recursive: true });
    L.install(d);
    if (extension) fs.mkdirSync(path.join(home, '.vscode', 'extensions', `${ID}-2.0.0-darwin-arm64`), { recursive: true });
    const main = path.join(d.host, '2.0.0-abcdef012345', 'src', 'agent-host', 'main.js');
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, '// the copy\n');
    /* The MANIFEST.json install() leaves beside it, without which the launcher does not take it for a whole copy. */
    fs.writeFileSync(path.join(d.host, '2.0.0-abcdef012345', 'MANIFEST.json'),
      JSON.stringify({ version: '2.0.0', hash: 'abcdef012345', files: ['src/agent-host/main.js'], takes: {} }, null, 1));
    fs.writeFileSync(path.join(d.run, 'build.json'), JSON.stringify({ build: 'abcdef012345', main }));
    const rec = path.join(top, 'started');
    const node = path.join(d.runtime, HASH, 'node');
    if (runtime) {
      recorder(node, rec);
      fs.writeFileSync(path.join(d.runtime, 'index.json'), JSON.stringify({ '/x|1|2': HASH }));
    }
    const id = A.idOf(d);
    const plist = path.join(home, 'Library', 'LaunchAgents', `${LD.labelOf(id)}.plist`);
    fs.mkdirSync(path.dirname(plist), { recursive: true });
    fs.writeFileSync(plist, LD.plistFor({ launcher: L.pathOf(d), id, log: path.join(d.run, LD.LOG) }));
    return { top, home, base, d, main, rec, node, id, plist, launcher: L.pathOf(d), logFile: L.logOf(d) };
  };
  const run = (w, tools, { env = {}, via = 'launchd' } = {}) => cp.spawnSync('/bin/sh', [w.launcher, via, w.id], { env: { PATH: tools.bin, HOME: w.home, ...env }, encoding: 'utf8', cwd: w.top });
  const wordsIn = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t').slice(1)); } catch (_) { return []; } };
  const words = (w) => wordsIn(w.logFile);
  const recorded = async (w, ms = 5000) => {
    for (let t = 0; t < ms; t += 50) {
      if (fs.existsSync(w.rec)) return fs.readFileSync(w.rec, 'utf8').split('\n').filter(Boolean);
      await wait(50);
    }
    return null;
  };
  const hosting = (w, pid, startedAt) => {
    const dir = path.join(w.d.instances, 'a1b2c3d4e5f60718');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'state.json'), `${JSON.stringify({ format: 1, pid, startedAt, conversations: {} })}\n`);
  };

  if (!realPs) note('the launcher\'s ps check with this machine\'s ps is checked where there is a ps');
  else {
    /* A stand-in host: Node running a main.js of src/agent-host that waits; ps tells the launcher about it. */
    const top = tmp('mac-host-process');
    const main = path.join(top, 'host', 'src', 'agent-host', 'main.js');
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, 'setTimeout(() => {}, 60000);\n');
    const host = cp.spawn(process.execPath, [main], { stdio: 'ignore' });
    const other = cp.spawn('/bin/sleep', ['60'], { stdio: 'ignore' });
    try {
      await wait(300);
      const runs = async (name, pid, at) => {
        const w = world(name, { runtime: true });
        hosting(w, pid, at);
        const tools = toolsOf(`${name}-tools`);
        run(w, tools);
        return [words(w).map((x) => x[0]), !!(await recorded(w, words(w).length ? 5000 : 0))];
      };
      const now = Date.now();
      eq(await runs('mac-host-runs', host.pid, now), [[], false], 'on macOS, a host whose state file names its live process, as ps shows it: nothing starts');
      eq(await runs('mac-host-reused', host.pid, now - 2 * 3600 * 1000), [['started'], true], 'one ps says began well after the time written down took the id over: the host is started');
      eq(await runs('mac-host-other', other.pid, now), [['started'], true], 'a live process ps shows running no main.js of src/agent-host is not the host');
      const gone = Number(cp.spawnSync('/bin/sh', ['-c', 'echo $$']).stdout.toString().trim());
      eq(await runs('mac-host-gone', gone, now), [['started'], true], 'a process ps does not know: the host is started');
    } finally {
      host.kill('SIGKILL');
      other.kill('SIGKILL');
    }
  }

  {
    /* macOS's ps prints etime as [[dd-]hh:]mm:ss. */
    const now = Date.now();
    /* [name, etime, how long before now the state file says the host began (seconds), whether it is the host]: the
       last one's file says two hours before ps puts the start. */
    const cases = [
      ['days', '3-04:05:06', 3 * 86400 + 4 * 3600 + 5 * 60 + 6, true],
      ['hours', '01:00:07', 3607, true],
      ['zeros', '08:09', 489, true],
      ['began-later', '08:09', 489 + 7200, false],
    ];
    for (const [name, etime, back, alive] of cases) {
      const w = world(`mac-etime-${name}`, { runtime: true });
      hosting(w, 4242, now - back * 1000);
      const tools = toolsOf(`mac-etime-${name}-tools`, { ps: { 4242: `${etime} /Applications/Code.app/node ${w.main} --home ${w.base}` } });
      run(w, tools);
      const started = !!(await recorded(w, words(w).length ? 5000 : 0));
      eq([started, tools.calls().filter((c) => c.startsWith('ps ')).slice(0, 1)], [!alive, ['ps -ww -o etime= -o command= -p 4242']],
        alive ? `ps's elapsed time ${etime} that puts the start at the time written down is the host: nothing starts` : 'a start well after the time written down is not the host: it is started');
    }
    const w = world('mac-etime-unreadable', { runtime: true });
    hosting(w, 4242, now);
    const tools = toolsOf('mac-etime-unreadable-tools', { ps: { 4242: `?? /n ${w.main}` } });
    run(w, tools);
    eq(!!(await recorded(w, 300)), false, 'an elapsed time ps prints that cannot be read leaves the process taken for the host it runs as');
  }

  {
    /* Agent Tower uninstalled with its hook not run, the launcher run by its LaunchAgent. */
    const removal = (name, { env = {}, dsclHome = null } = {}) => {
      const w = world(name, { extension: false });
      fs.writeFileSync(L.dirsFileOf(w.d), '/nowhere/extensions\n');
      fs.writeFileSync(L.nodeFileOf(w.d), 'command=/nowhere/node\n');
      fs.writeFileSync(LD.loadedFileOf(w.d), `# agent-tower launchd loaded format=1\n${LD.labelOf(w.id)} platform-uuid:00\n`);
      const tools = toolsOf(`${name}-tools`, { dsclHome: dsclHome === null ? w.home : dsclHome });
      const r = run(w, tools, { env });
      return { w, r, tools, plist: fs.existsSync(w.plist), launcher: fs.existsSync(w.launcher), dirs: fs.existsSync(L.dirsFileOf(w.d)), noted: fs.existsSync(L.nodeFileOf(w.d)), words: words(w),
        seen: fs.existsSync(LD.loadedFileOf(w.d)) };
    };
    const uid = String(process.getuid());
    const g = removal('mac-uninstalled', { env: { [C.TEST_MACHINE]: '1' } });
    eq([g.r.status, g.plist, g.launcher, g.dirs, g.noted, g.seen, g.words, g.tools.calls().filter((c) => !c.startsWith('dscl'))],
      [0, false, false, false, false, false, [['removed', 'no editor keeps a copy of Agent Tower']], [`launchctl bootout gui/${uid}/${LD.labelOf(g.w.id)}`]],
      'no copy of Agent Tower left: the launcher deletes its LaunchAgent\'s file, itself, its list, the note that the agent was loaded and the noted Node, logs it, '
        + 'then unloads the agent with bootout, the last thing it does; the crontab is not touched');
    const own = removal('mac-uninstalled-own-home');
    eq([own.plist, own.launcher, own.words.map((x) => x[0]), own.tools.calls()],
      [false, false, ['removed'], [`dscl . -read /Users/${require('os').userInfo().username} NFSHomeDirectory`, `launchctl bootout gui/${uid}/${LD.labelOf(own.w.id)}`]],
      'with no test machine flag, the account\'s home as Directory Services gives it (dscl) is HOME: the agent goes');
    const other = removal('mac-uninstalled-other-home', { dsclHome: '/Users/someone-else' });
    eq([other.plist, other.launcher, other.words, other.tools.calls().filter((c) => !c.startsWith('dscl'))],
      [true, true, [['remove-failed', 'HOME is not the account\'s home folder: the LaunchAgent is left alone']], []],
      'with a HOME that is not the account\'s, as a test sets, it leaves the LaunchAgent and itself alone and unloads nothing');
    const unknown = removal('mac-uninstalled-no-dscl', { dsclHome: '' });
    eq([unknown.plist, unknown.words], [true, [['remove-failed', 'the account\'s home folder is not known: the LaunchAgent is left alone']]], 'nor where the account\'s home is not known');
    const runner = removal('mac-uninstalled-runner', { env: { NODE_TEST_CONTEXT: 'child-v8', [C.TEST_MACHINE]: '1' } });
    eq([runner.plist, runner.tools.calls()], [true, []], 'nor in a process a test runner started, flag or not');
    const table = removal('mac-uninstalled-table', { env: { [A.TABLE_FILE]: path.join(tmp('mac-table'), 'crontab.txt') } });
    eq([table.plist, table.launcher, table.tools.calls()], [true, false, []], 'with the stand-in table of autostart.js set, that is the entry it removes, and launchctl is not run');
  }

  {
    /* The machine's name changed since the entry was made (a Mac's uname -n follows the network it is on): the launcher
       looks under run/<the new name>/, which no window has used, and the entry noted the old one (bin/run-folder). */
    const NEW = 'renamed-air';
    const w = world('mac-renamed-uninstalled', { extension: false });
    L.install(w.d, { node: { command: '/nowhere/node', env: {} } });
    const tools = toolsOf('mac-renamed-uninstalled-tools', { nodename: `${NEW}.lan`, dsclHome: w.home });
    run(w, tools, { env: { [C.TEST_MACHINE]: '1' } });
    eq([fs.existsSync(w.plist), fs.existsSync(w.launcher), wordsIn(path.join(w.base, 'run', NEW, 'launcher.log')), tools.calls().filter((c) => c.startsWith('launchctl')),
      fs.existsSync(L.nodeFileOf(w.d)), fs.existsSync(L.runFileOf(w.d)), fs.existsSync(path.join(w.d.run, 'build.json'))],
    [false, false, [['removed', 'no editor keeps a copy of Agent Tower']], [`launchctl bootout gui/${process.getuid()}/${LD.labelOf(w.id)}`], false, false, true],
    'with the machine renamed and no copy of Agent Tower left, the launcher still removes its LaunchAgent and itself, logs it under the new name, '
      + 'and removes the Node noted under the old name and the note, leaving the rest of the old folder');

    const s = world('mac-renamed-start');
    const helper = path.join(s.top, 'Visual Studio Code.app', 'Contents', 'MacOS', 'Code Helper (Plugin)');
    recorder(helper, s.rec);
    L.install(s.d, { node: { command: helper, env: { ELECTRON_RUN_AS_NODE: '1' } } });
    const st = toolsOf('mac-renamed-start-tools', { nodename: `${NEW}.lan` });
    run(s, st);
    const rec = await recorded(s);
    const log = wordsIn(path.join(s.base, 'run', NEW, 'launcher.log'));
    eq([fs.existsSync(s.plist), fs.existsSync(s.launcher), rec && rec.slice(0, 3), rec && rec.slice(-2), log.map((x) => x[0]), !!log[0] && log[0][1].startsWith('pid='),
      !!log[0] && log[0][1].includes(' via=launchd '), st.calls().filter((c) => c.startsWith('launchctl'))],
    [true, true, [`arg=${s.main}`, 'arg=--home', `arg=${s.base}`], ['electron=1', `node=${helper}`], ['started'], true, true, []],
    'renamed, with the build and VS Code\'s program noted under the old name: the launcher keeps its LaunchAgent, starts the host with them all the same, and logs started under the new name');

    const n = world('mac-nothing-left');
    fs.unlinkSync(path.join(n.d.run, 'build.json'));
    const nt = toolsOf('mac-nothing-left-tools', { dsclHome: n.home });
    run(n, nt, { env: { [C.TEST_MACHINE]: '1' } });
    run(n, nt, { env: { [C.TEST_MACHINE]: '1' } });
    if (fs.existsSync('/usr/local/bin/node')) note('the launcher with neither a copy nor a Node is checked where /usr/local/bin has no node');
    else {
      eq([fs.existsSync(n.plist), fs.existsSync(n.launcher), words(n), nt.calls().filter((c) => !c.startsWith('dscl'))],
        [true, true, [['nothing-to-start', `neither the host's copy nor a Node is left in ${n.d.run}`]], []],
        'neither the host\'s copy nor a Node is found while an editor keeps Agent Tower: the LaunchAgent stays, nothing is unloaded, and the problem is logged once for the window to tell');
    }
  }

  {
    /* bin/run-folder: the name of run/<host> the entry was made from (noteRun). */
    const d = dirsOf.dirs(path.join(tmp('note-run'), '.agent-tower'));
    fs.mkdirSync(d.run, { recursive: true });
    L.install(d);
    const before = fs.existsSync(L.runFileOf(d));
    fs.writeFileSync(path.join(d.run, 'build.json'), '{}\n');
    const first = L.install(d);
    const text = fs.readFileSync(L.runFileOf(d), 'utf8');
    const mode = fs.statSync(L.runFileOf(d)).mode & 0o077;
    const again = L.install(d);
    const renamed = dirsOf.dirs(d.base, process.platform, 'renamed-air');
    fs.mkdirSync(renamed.run, { recursive: true });
    const there = L.install(renamed);
    eq([before, first.changed, text, mode, again.changed, there.changed, L.notedRun(renamed)],
      [false, true, `# agent-tower run folder format=1\nname=${path.basename(d.run)}\n`, 0, false, false, path.basename(d.run)],
      'install() notes the name of run/<host> once a build.json is in it, readable by its owner only, once; from a folder of another name with no build.json, as a host the launcher started there, it keeps the name noted');
    fs.writeFileSync(path.join(renamed.run, 'build.json'), '{}\n');
    L.install(renamed);
    eq(L.notedRun(d), 'renamed-air', 'once a window has claimed a build under the new name, that name is noted');
    fs.writeFileSync(L.runFileOf(d), '# agent-tower run folder format=1\nname=../elsewhere\n');
    eq(L.notedRun(d), '', 'a name that is not one dirs.js makes is not read');
    const win = dirsOf.dirs(path.join(tmp('note-run-win'), '.agent-tower'), 'win32');
    fs.mkdirSync(win.run, { recursive: true });
    fs.writeFileSync(path.join(win.run, 'build.json'), '{}\n');
    L.install(win, { platform: 'win32' });
    eq(fs.existsSync(L.runFileOf(win)), false, 'on Windows nothing is noted: start-host.json names run/<host> itself');
  }

  {
    /* reconcile() removing the entry after the machine was renamed, as the uninstall hook or the last task gone does. */
    const d = dirsOf.dirs(path.join(tmp('reconcile-renamed'), 'home', '.agent-tower'));
    fs.mkdirSync(d.run, { recursive: true });
    fs.writeFileSync(path.join(d.run, 'build.json'), '{}\n');
    const b = A.fake({ d });
    const on = await A.reconcile({ wanted: true, backend: b, d, node: { command: '/usr/local/bin/node', env: {} } });
    const renamed = dirsOf.dirs(d.base, process.platform, 'renamed-air');
    fs.mkdirSync(renamed.run, { recursive: true });
    fs.writeFileSync(L.nodeFileOf(renamed), L.nodeText({ command: '/opt/homebrew/bin/node', env: {} }));
    const table = b.table.text;
    const off = await A.reconcile({ wanted: false, backend: A.fake({ d: renamed, text: table }), d: renamed });
    eq([on.state, off, fs.existsSync(L.nodeFileOf(d)), fs.existsSync(L.nodeFileOf(renamed)), fs.existsSync(L.runFileOf(d)), fs.existsSync(L.pathOf(d))],
      ['installed', { state: 'absent', reason: null, changed: true }, true, true, true, false],
      'not wanted, under a new name, as when its last task is paused: the launcher goes, and the Nodes noted under either name and the name noted stay for the entry made again, which a host may make with no Node to note');
    const hook = await A.reconcile({ wanted: false, force: true, backend: A.fake({ d: renamed, text: table }), d: renamed });
    eq([hook.state, fs.existsSync(L.nodeFileOf(d)), fs.existsSync(L.nodeFileOf(renamed)), fs.existsSync(L.runFileOf(d)), fs.existsSync(path.join(d.run, 'build.json')), fs.existsSync(path.dirname(L.pathOf(d)))],
      ['absent', false, false, false, true, false],
      'forced, as the uninstall hook does: the Node noted under the name noted goes with the one under the new name, then bin/run-folder and bin/; the rest of the old folder stays');
  }

  {
    const w = world('mac-nohup', { runtime: true });
    const tools = toolsOf('mac-nohup-tools');
    run(w, tools);
    const rec = await recorded(w);
    eq([rec && rec.slice(0, 3), words(w).map((x) => x[0])], [[`arg=${w.main}`, 'arg=--home', `arg=${w.base}`], ['started']], 'with no setsid, as on macOS, the host is started with nohup');
  }

  {
    /* The Node a window noted, on any system. */
    const noted = async (name, { text, runtime = false, onPath = false, setsid = true } = {}) => {
      const w = world(name, { runtime });
      const tools = toolsOf(`${name}-tools`, { setsid });
      const mine = path.join(w.top, 'Visual Studio Code.app', 'Contents', 'MacOS', 'Code Helper (Plugin)');
      recorder(mine, w.rec);
      fs.writeFileSync(L.nodeFileOf(w.d), text(mine));
      if (onPath) recorder(path.join(tools.bin, 'node'), w.rec);
      run(w, tools);
      const rec = await recorded(w);
      return { w, mine, tools, rec: rec && rec.slice(-2) };
    };
    const a = await noted('noted-electron', { text: (m) => L.nodeText({ command: m, env: { ELECTRON_RUN_AS_NODE: '1' } }) });
    eq(a.rec, ['electron=1', `node=${a.mine}`], 'with no copy under runtime/, the program noted in run/<host>/host-node starts the host, as Node when it is VS Code\'s (ELECTRON_RUN_AS_NODE=1)');
    const b = await noted('noted-plain', { text: (m) => L.nodeText({ command: m, env: {} }), onPath: true });
    eq(b.rec, ['electron=', `node=${b.mine}`], 'a noted Node is taken before one on the launcher\'s PATH, which may not be the window\'s');
    const c = await noted('noted-runtime', { text: (m) => L.nodeText({ command: m, env: {} }), runtime: true });
    eq(c.rec, ['electron=', `node=${c.w.node}`], 'a copy under runtime/ is taken before it');
    const e = await noted('noted-gone', { text: () => 'command=/nowhere/node\nelectron=1\n', onPath: true });
    eq(e.rec, ['electron=', `node=${path.join(e.tools.bin, 'node')}`], 'a noted program that is not there is passed over for one on PATH, and not as VS Code\'s');
  }

  {
    const d = dirsOf.dirs(path.join(tmp('note-node'), '.agent-tower'));
    const electron = L.nodeText({ command: '/Applications/Visual Studio Code.app/Contents/MacOS/Electron', env: { ELECTRON_RUN_AS_NODE: '1' } });
    eq([electron, L.nodeText({ command: '/usr/local/bin/node', env: {} }), L.nodeText({ command: 'node', env: {} }), L.nodeText({ command: '/a\nb', env: {} }), L.nodeText(null)],
      ['# agent-tower host node format=1\ncommand=/Applications/Visual Studio Code.app/Contents/MacOS/Electron\nelectron=1\n', '# agent-tower host node format=1\ncommand=/usr/local/bin/node\n', '', '', ''],
      'the noted Node: its path and whether it is VS Code\'s program, run as Node; nothing for a path that is not absolute or holds a line break');
    const first = L.install(d, { node: { command: '/usr/local/bin/node', env: {} } });
    const again = L.install(d, { node: { command: '/usr/local/bin/node', env: {} } });
    const none = L.install(d, { node: null });
    eq([first.changed, again.changed, none.changed, fs.readFileSync(L.nodeFileOf(d), 'utf8'), fs.statSync(L.nodeFileOf(d)).mode & 0o077],
      [true, false, false, '# agent-tower host node format=1\ncommand=/usr/local/bin/node\n', 0], 'install() notes it under run/<host>/, readable by its owner only, once; with none to note it keeps what is there');
    L.remove(d);
    eq([fs.existsSync(L.pathOf(d)), fs.readFileSync(L.nodeFileOf(d), 'utf8')], [false, '# agent-tower host node format=1\ncommand=/usr/local/bin/node\n'],
      'remove() takes the launcher away and leaves the noted Node, which the entry made again needs when the host makes it, with no Node of a window to note');
    L.remove(d, process.platform, { notes: true });
    eq(fs.existsSync(L.nodeFileOf(d)), false, 'and with notes (the uninstall hook) it takes the noted Node too');

    /* The Node to note only where none that is there is noted: the host's own, when the host makes the entry. */
    const s = dirsOf.dirs(path.join(tmp('spare-node'), '.agent-tower'));
    const real = path.join(tmp('spare-node-bin'), 'node');
    fs.writeFileSync(real, '#!/bin/sh\n', { mode: 0o755 });
    const spare = { command: '/opt/host/bin/node', env: {} };
    const put = L.install(s, { spareNode: spare });
    eq([put.changed, fs.readFileSync(L.nodeFileOf(s), 'utf8')], [true, L.nodeText(spare)], 'with no Node noted, install() notes the spare one');
    L.install(s, { node: { command: real, env: {} } });
    const kept = L.install(s, { spareNode: spare });
    eq([kept.changed, fs.readFileSync(L.nodeFileOf(s), 'utf8')], [false, L.nodeText({ command: real, env: {} })], 'a Node that is there, noted by a window, is not replaced by the spare one');
    fs.writeFileSync(L.nodeFileOf(s), L.nodeText({ command: '/nowhere/node', env: {} }));
    eq([L.install(s, { spareNode: spare }).changed, fs.readFileSync(L.nodeFileOf(s), 'utf8')], [true, L.nodeText(spare)], 'one that is not there is');
    eq(L.install(s, { node: { command: real, env: {} }, spareNode: spare }).changed && fs.readFileSync(L.nodeFileOf(s), 'utf8'), L.nodeText({ command: real, env: {} }),
      'given both, the Node to note is noted, and the spare one is not needed');
  }
};
