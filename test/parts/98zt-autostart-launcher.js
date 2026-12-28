// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The launcher (src/agent-host/launcher.js), run by sh as its crontab lines run it, in a folder of Agent Tower's files
 * made under the suite's temporary folder: it leaves a running host alone, judged with no Node from the host's lock and
 * state files and /proc; it starts none while the user stopped the host; it starts the host as launch.js does, with
 * the Node under runtime/ or one on PATH, in a session of its own; it logs a lasting problem once; and with Agent Tower
 * uninstalled it removes its own crontab lines and itself. The crontab here is the file stand-in, or a stand-in
 * program first on a PATH that holds no real crontab, and the launcher's refusal to run the real one is checked too.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the sh launcher runs on Linux and macOS'); return; }
  const A = require(path.join(root, 'src', 'agent-host', 'autostart.js'));
  const L = require(path.join(root, 'src', 'agent-host', 'launcher.js'));
  const C = require(path.join(root, 'src', 'agent-host', 'crontab.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const HASH = '0123456789abcdef';

  /* The programs the launcher runs, linked into one folder from the system's own, with neither node nor crontab. */
  const tools = tmp('launcher-tools');
  for (const t of ['uname', 'sed', 'cut', 'getconf', 'cat', 'wc', 'mv', 'date', 'tail', 'mkdir', 'grep', 'head', 'rm', 'setsid', 'nohup', 'id', 'getent', 'sleep', 'readlink', 'touch', 'pwd']) {
    const at = ['/usr/bin', '/bin', '/usr/sbin', '/sbin'].map((d) => path.join(d, t)).find((p) => fs.existsSync(p));
    if (at) fs.symlinkSync(at, path.join(tools, t));
  }
  const noLocalNode = !fs.existsSync('/usr/local/bin/node');
  /* The programs above, with a uname that gives `nodename` as the machine's name, as one does once DHCP renamed it. */
  const toolsNamed = (nodename) => {
    const bin = tmp(`launcher-tools-${nodename}`);
    for (const t of fs.readdirSync(tools)) if (t !== 'uname') fs.symlinkSync(fs.readlinkSync(path.join(tools, t)), path.join(bin, t));
    fs.writeFileSync(path.join(bin, 'uname'), `#!/bin/sh\ncase $1 in -n) echo ${nodename} ;; *) exec ${fs.readlinkSync(path.join(tools, 'uname'))} "$@" ;; esac\n`, { mode: 0o755 });
    return bin;
  };

  /* A stand-in for Node that writes down how it was started, then says a line on its output and exits. */
  const recorder = (file, rec, version = 'v22.3.0') => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh
if [ "$1" = --version ]; then echo ${version}; exit 0; fi
{
  echo "pid=$$"
  for a in "$@"; do echo "arg=$a"; done
  echo "cwd=$(pwd)"
  echo "stdin=$(readlink /proc/$$/fd/0)"
  s=$(cat /proc/$$/stat); s=\${s##*') '}; set -- $s
  echo "sid=$4"
  echo "node=$0"
} > ${JSON.stringify(`${rec}.part`)}
mv ${JSON.stringify(`${rec}.part`)} ${JSON.stringify(rec)}
echo "the host says hello"
`, { mode: 0o755 });
  };

  const ID = 'xnervwang.agent-tower';
  /* A copy of the host as install() leaves it: main.js, a file beside it, and the MANIFEST.json that lists both. */
  const copyAt = (main, body = '// the copy\n') => {
    const dir = path.resolve(main, '..', '..', '..');
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, body);
    fs.writeFileSync(path.join(dir, 'package.json'), '{}\n');
    const hash = path.basename(dir).slice(-12);
    fs.writeFileSync(path.join(dir, 'MANIFEST.json'), JSON.stringify({ version: '2.0.0', hash, files: ['package.json', 'src/agent-host/main.js'], takes: {} }, null, 1));
    return dir;
  };
  /* A folder of Agent Tower's files under a home of its own, as the host and a window leave it. */
  const world = (name, { extension = true, build = true, copy = true, runtime = true, spaces = false } = {}) => {
    const top = tmp(name);
    const home = path.join(top, spaces ? 'a home' : 'home');
    const base = path.join(home, '.agent-tower');
    const d = dirsOf.dirs(base);
    fs.mkdirSync(d.run, { recursive: true });
    L.install(d);
    if (extension) fs.mkdirSync(path.join(home, '.vscode-server', 'extensions', `${ID}-2.0.0`), { recursive: true });
    const main = path.join(d.host, '2.0.0-abcdef012345', 'src', 'agent-host', 'main.js');
    if (copy) copyAt(main);
    if (build) fs.writeFileSync(path.join(d.run, 'build.json'), `${JSON.stringify({ build: 'abcdef012345', at: 1, main, installed: 1, version: '2.0.0' })}\n`);
    const rec = path.join(top, 'started');
    const node = path.join(d.runtime, HASH, 'node');
    if (runtime) {
      recorder(node, rec);
      fs.writeFileSync(path.join(d.runtime, 'index.json'), JSON.stringify({ '/vscode-server/bin/node|100|200': HASH }));
    }
    const table = path.join(top, 'crontab.txt');
    const id = A.idOf(d);
    const lines = C.linesFor({ launcher: L.pathOf(d), id });
    return { top, home, base, d, main, rec, node, table, id, lines, launcher: L.pathOf(d), logFile: path.join(d.run, 'launcher.log') };
  };
  const launch = (w, { env = {}, shell = '/bin/sh', args = ['minute', w.id], path: p = tools } = {}) =>
    cp.spawnSync(shell, [w.launcher, ...args], { env: { PATH: p, HOME: w.home, [A.TABLE_FILE]: w.table, ...env }, encoding: 'utf8', cwd: w.top });
  const logged = (w) => { try { return fs.readFileSync(w.logFile, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')); } catch (_) { return []; } };
  const words = (w) => logged(w).map((l) => l[1]);
  const recorded = async (w, ms = 5000) => {
    for (let t = 0; t < ms; t += 50) {
      if (fs.existsSync(w.rec)) return fs.readFileSync(w.rec, 'utf8').split('\n').filter(Boolean);
      await wait(50);
    }
    return null;
  };

  const shells = ['/bin/sh', ...['/usr/bin/ksh', '/usr/bin/dash', '/bin/dash'].filter((s) => fs.existsSync(s))];
  for (const shell of shells) {
    const w = world(`launcher-start-${path.basename(shell)}`);
    fs.writeFileSync(path.join(w.d.run, 'host.log'), 'earlier lines\n');
    const r = launch(w, { shell });
    const rec = await recorded(w);
    const pid = rec && rec[0].slice(4);
    for (let t = 0; t < 2000 && !/hello/.test(fs.readFileSync(path.join(w.d.run, 'host.log'), 'utf8')); t += 50) await wait(50);
    const line = logged(w)[0] || [];
    eq([r.status, rec && rec.slice(1), fs.readFileSync(path.join(w.d.run, 'host.log'), 'utf8'), line.slice(1), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(line[0] || '')],
      [0, [`arg=${w.main}`, 'arg=--home', `arg=${w.base}`, `cwd=${w.base}`, 'stdin=/dev/null', `sid=${pid}`, `node=${w.node}`],
        'earlier lines\nthe host says hello\n', ['started', `pid=${pid} via=minute main=${w.main} node=${w.node}`], true],
      `${shell}: with no host running, the launcher starts the copy build.json names with the Node under runtime/ and --home <base>, from <base>, `
      + 'with no input, in a session of its own, its output after the host log\'s, and logs the start with the host\'s pid');
  }

  {
    const w = world('launcher-host-name');
    launch(w);
    await recorded(w);
    eq([path.basename(path.dirname(w.logFile)), fs.existsSync(w.logFile)], [dirsOf.hostName(), true], 'the launcher\'s log is under run/<host>/, named as dirs.js hostName() names this machine');
  }

  /* A host's state files: the process named in them, with the time it wrote down. */
  const stateOf = (pid, startedAt) => `${JSON.stringify({ format: 1, instanceId: 'a1b2c3d4e5f60718', pid, version: '2.0.0', protocol: 1, startedAt, at: startedAt,
    conversations: { 'claude:x': { engine: 'claude', id: 'x', title: '"pid":1 "startedAt":9', state: 'stopped' } } })}\n`;
  const hosting = (w, pid, startedAt, where = 'state') => {
    if (where === 'state') {
      const dir = path.join(w.d.instances, 'a1b2c3d4e5f60718');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'state.json'), stateOf(pid, startedAt));
    } else {
      fs.mkdirSync(w.d.lock, { recursive: true });
      fs.writeFileSync(path.join(w.d.lock, 'instance.json'), JSON.stringify({ instanceId: 'a1b2c3d4e5f60718', pid, at: startedAt }));
    }
  };
  {
    /* A stand-in host: Node running a main.js of src/agent-host that waits. */
    const top = tmp('launcher-host-process');
    const main = path.join(top, 'host', 'src', 'agent-host', 'main.js');
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, 'setTimeout(() => {}, 60000);\n');
    const host = cp.spawn(process.execPath, [main], { stdio: 'ignore' });
    const other = cp.spawn('/bin/sleep', ['60'], { stdio: 'ignore' });
    try {
      await wait(200);
      const runs = async (name, pid, at, where) => {
        const w = world(name);
        hosting(w, pid, at, where);
        launch(w);
        return [words(w), !!(await recorded(w, words(w).includes('started') ? 5000 : 0))];
      };
      const now = Date.now();
      eq(await runs('launcher-host-runs', host.pid, now), [[], false], 'a host whose state file names its live process: nothing starts and nothing is logged');
      eq(await runs('launcher-host-locks', host.pid, now, 'lock'), [[], false], 'a host that holds the lock while it starts: nothing starts');
      eq(await runs('launcher-host-reused', host.pid, now - 2 * 3600 * 1000), [['started'], true],
        'a live process that began well after the time its state file wrote down took the id over: the host is started');
      eq(await runs('launcher-host-not-host', other.pid, now), [['started'], true], 'a live process that runs no main.js of src/agent-host is not the host');
      const gone = cp.spawnSync('/bin/sh', ['-c', 'echo $$']).stdout.toString().trim();
      eq(await runs('launcher-host-dead', Number(gone), now), [['started'], true], 'a process that is gone: the host is started');
    } finally {
      host.kill('SIGKILL');
      other.kill('SIGKILL');
    }
  }

  {
    const w = world('launcher-stopped');
    fs.writeFileSync(w.d.stopped, '{"at":1}\n');
    eq([launch(w).status, words(w), !!(await recorded(w, 0))], [0, [], false], 'with stopped.json there (the user stopped the host) nothing starts');
  }

  {
    const w = world('launcher-no-build', { build: false });
    launch(w);
    launch(w);
    eq(logged(w).map((l) => l.slice(1)), [['no-build', `${w.d.run}/build.json names no host to start`]], 'with no build.json: one line, however many runs');
    fs.writeFileSync(path.join(w.d.run, 'build.json'), JSON.stringify({ build: 'x', main: path.join(w.base, 'host', 'gone', 'src', 'agent-host', 'main.js') }));
    launch(w);
    launch(w);
    eq(words(w), ['no-build', 'no-copy'], 'a copy that is not there is the next problem, logged once');
    fs.writeFileSync(path.join(w.d.run, 'build.json'), '{"build":"x","main":"/a\\"b/src/agent-host/main.js"}');
    launch(w);
    eq(words(w).slice(-1), ['no-build'], 'a main with an escape in it is not read');
  }

  {
    /* The copy build.json names, as install() left it and as a cleaner, a scanner or a kill mid-copy can leave it. */
    const copyDir = (w) => path.join(w.d.host, '2.0.0-abcdef012345');
    const manifest = (w) => path.join(copyDir(w), 'MANIFEST.json');
    const notWhole = (w) => [['no-copy', `${copyDir(w)} is not a whole copy: a file its MANIFEST.json lists is gone`]];
    for (const [name, spoil, why] of [
      ['lost-file', (w) => fs.unlinkSync(path.join(copyDir(w), 'package.json')), 'a file its MANIFEST.json lists is gone'],
      ['no-manifest', (w) => fs.unlinkSync(manifest(w)), 'it has no MANIFEST.json'],
      ['other-build', (w) => fs.writeFileSync(manifest(w), JSON.stringify({ version: '2.0.0', hash: 'fedcba987654', files: ['src/agent-host/main.js'] })), 'its MANIFEST.json is another build\'s'],
      ['outside', (w) => fs.writeFileSync(manifest(w), JSON.stringify({ version: '2.0.0', hash: 'abcdef012345', files: ['src/agent-host/main.js', '../2.0.0-abcdef012345/package.json'] })), 'its MANIFEST.json lists a file outside it'],
    ]) {
      const w = world(`launcher-copy-${name}`);
      spoil(w);
      launch(w);
      launch(w);
      eq([logged(w).map((l) => l.slice(1)), !!(await recorded(w, 0))], [notWhole(w), false],
        `a copy whose main.js is there but ${why} is not started, and that is logged once: the next window installs the copy again`);
    }
    const flat = world('launcher-copy-flat-manifest');
    fs.writeFileSync(manifest(flat), JSON.stringify({ version: '2.0.0', hash: 'abcdef012345', files: ['package.json', 'src/agent-host/main.js'], takes: {} }));
    launch(flat);
    eq((await recorded(flat) || []).slice(1, 2), [`arg=${flat.main}`], 'a MANIFEST.json on one line is read as well as one install() writes over several');
    const pre = world('launcher-copy-prerelease', { copy: false, build: false });
    const main = path.join(pre.d.host, '2.1.0-beta.1-abcdef012345', 'src', 'agent-host', 'main.js');
    copyAt(main);
    fs.writeFileSync(path.join(pre.d.run, 'build.json'), JSON.stringify({ build: 'abcdef012345', main }));
    launch(pre);
    eq((await recorded(pre) || []).slice(1, 2), [`arg=${main}`], 'the copy of a version with a hyphen in it (2.1.0-beta.1) starts: its build is what follows the last hyphen');
  }

  if (!noLocalNode) note('the launcher with no Node is checked where /usr/local/bin has no node');
  else {
    const w = world('launcher-no-node', { runtime: false });
    launch(w);
    eq(logged(w).map((l) => l.slice(1)), [['no-node', `no Node under ${w.d.run}/runtime or ${w.base}/runtime, none noted in ${w.d.run}/host-node, nor a Node 20 or later on PATH`]],
      'no Node under runtime/, none noted and none on PATH: no-node');
  }

  {
    const w = world('launcher-path-node', { runtime: false });
    const old = path.join(w.top, 'old-bin', 'node');
    const fresh = path.join(w.top, 'bin', 'node');
    recorder(old, w.rec, 'v18.19.0');
    recorder(fresh, w.rec);
    launch(w, { path: `${path.dirname(old)}:${tools}:${path.dirname(fresh)}` });
    const rec = await recorded(w);
    eq(rec && rec.slice(-1), [`node=${fresh}`], 'with no Node under runtime/, the first Node 20 or later on PATH starts the host, an older one passed over');
  }

  {
    const w = world('launcher-newest-runtime');
    const other = path.join(w.d.runtime, 'fedcba9876543210', 'node');
    recorder(other, w.rec);
    fs.writeFileSync(path.join(w.d.runtime, 'index.json'), JSON.stringify({ '/old|1|2': HASH, '/new|1|3': 'fedcba9876543210', '/bad|1|4': 'nothex' }));
    const past = new Date(Date.now() - 3600 * 1000);
    fs.utimesSync(w.node, past, past);
    launch(w);
    const rec = await recorded(w);
    eq(rec && rec.slice(-1), [`node=${other}`], 'of two Nodes runtime/index.json names, the newer starts the host');
  }

  for (const [name, under] of [['launcher-machine-runtime', (w) => path.join(w.d.run, 'runtime')], ['launcher-shared-runtime', (w) => path.join(w.base, 'runtime')]]) {
    const w = world(name, { runtime: false });
    const dir = under(w);
    const node = path.join(dir, 'fedcba9876543210', 'node');
    recorder(node, w.rec);
    fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ '/vscode-server/bin/node|100|200': 'fedcba9876543210' }));
    launch(w);
    const rec = await recorded(w);
    eq(rec && rec.slice(-1), [`node=${node}`], name === 'launcher-machine-runtime' ? 'a Node copied under run/<host>/runtime, each machine\'s own, starts the host'
      : 'as does one under <base>/runtime, where builds that shared one copy among the machines put it');
  }
  {
    const w = world('launcher-both-runtimes', { runtime: false });
    const mine = path.join(w.d.run, 'runtime', 'fedcba9876543210', 'node');
    const shared = path.join(w.base, 'runtime', '0123456789abcdef', 'node');
    recorder(mine, w.rec);
    recorder(shared, w.rec);
    fs.writeFileSync(path.join(w.d.run, 'runtime', 'index.json'), JSON.stringify({ '/a|1|2': 'fedcba9876543210' }));
    fs.writeFileSync(path.join(w.base, 'runtime', 'index.json'), JSON.stringify({ '/b|1|2': '0123456789abcdef' }));
    const past = new Date(Date.now() - 3600 * 1000);
    fs.utimesSync(mine, past, past);
    launch(w);
    const rec = await recorded(w);
    eq(rec && rec.slice(-1), [`node=${mine}`], 'with both, this machine\'s own is taken, however old');
  }

  /* Agent Tower uninstalled with its hook not run: the launcher removes its lines from the table and itself. */
  const otherLines = C.linesFor({ launcher: '/srv/elsewhere/.agent-tower/bin/start-host', id: 'fedcba9876543210' });
  const user = `MAILTO=someone@example.com\n0 3 * * * /usr/bin/backup\n${otherLines[0]}\n${otherLines[1]}\n`;
  const removal = async (name, setUp = () => {}, o = {}) => {
    const w = world(name, o);
    fs.writeFileSync(w.table, C.withLines(user, w.id, w.lines));
    fs.writeFileSync(L.dirsFileOf(w.d), '/nowhere/extensions\n');
    setUp(w);
    const r = launch(w, o.launch || {});
    return { w, r, table: fs.readFileSync(w.table, 'utf8'), there: fs.existsSync(w.launcher), list: fs.existsSync(L.dirsFileOf(w.d)), words: words(w),
      started: !!(await recorded(w, words(w).includes('started') ? 5000 : 0)) };
  };
  {
    const g = await removal('launcher-uninstalled', () => {}, { extension: false });
    eq([g.table, g.there, g.list, g.words, logged(g.w)[0][2], g.started], [user, false, false, ['removed'], 'no editor keeps a copy of Agent Tower', false],
      'no copy of Agent Tower in any editor\'s extensions folder: the launcher removes its own lines, leaving the rest byte for byte, then itself and its list, and starts nothing');
    const obsolete = await removal('launcher-obsolete', (w) => fs.writeFileSync(path.join(w.home, '.vscode-server', 'extensions', '.obsolete'), JSON.stringify({ [`${ID}-2.0.0`]: true })));
    eq([obsolete.table, obsolete.there, obsolete.words], [user, false, ['removed']], 'a copy its editor marked for deletion (.obsolete) is no copy');
    const deleting = await removal('launcher-vsctmp', (w) => fs.renameSync(path.join(w.home, '.vscode-server', 'extensions', `${ID}-2.0.0`), path.join(w.home, '.vscode-server', 'extensions', `${ID}-2.0.0.x1y2.vsctmp`)));
    eq([deleting.there, deleting.words], [false, ['removed']], 'nor is one its editor is deleting (.vsctmp)');
    const listed = await removal('launcher-listed-dir', (w) => {
      const custom = path.join(w.top, 'custom-extensions');
      fs.mkdirSync(path.join(custom, `${ID}-2.0.0`), { recursive: true });
      fs.writeFileSync(L.dirsFileOf(w.d), `/nowhere/extensions\n${custom}\n`);
    }, { extension: false });
    eq([listed.there, listed.words, listed.started], [true, ['started'], true], 'a copy in an extensions folder a window ran from (bin/extension-dirs) keeps the launcher');
    const env = await (async () => {
      const w = world('launcher-env-dir', { extension: false });
      const custom = path.join(w.top, 'from-env');
      fs.mkdirSync(path.join(custom, `${ID}-2.1.0-linux-x64`), { recursive: true });
      fs.writeFileSync(w.table, C.withLines('', w.id, w.lines));
      launch(w, { env: { VSCODE_EXTENSIONS: custom } });
      return [fs.existsSync(w.launcher), words(w)];
    })();
    eq(env, [true, ['started']], 'as does one in VSCODE_EXTENSIONS');

    /* Uninstalled with `code --uninstall-extension` while VS Code was closed: the folder stays and nothing is marked in
       .obsolete; only the lists of what each profile has installed leave it out (src/agent-host/profile-lists.js). The
       copy is in ~/.vscode-server/extensions, whose editor keeps its user data in ~/.vscode-server/data. */
    const exts = (w) => path.join(w.home, '.vscode-server', 'extensions');
    const entryOf = (folder, id = ID, version = '2.0.0') => ({ identifier: { id, uuid: '00000000-0000-4000-8000-000000000001' }, version,
      location: { $mid: 1, path: `${exts({ home: '/home/someone' })}/${folder}`, scheme: 'file' }, relativeLocation: folder, metadata: { installedTimestamp: 1 } });
    const other = entryOf('someone.other-1.0.0', 'someone.other', '1.0.0');
    const lists = (w, own, profiles = {}) => {
      fs.mkdirSync(path.join(w.home, '.vscode-server', 'data', 'User'), { recursive: true });
      if (own !== undefined) fs.writeFileSync(path.join(exts(w), 'extensions.json'), typeof own === 'string' ? own : JSON.stringify(own));
      for (const [p, l] of Object.entries(profiles)) {
        const f = path.join(w.home, '.vscode-server', 'data', 'User', 'profiles', p, 'extensions.json');
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, typeof l === 'string' ? l : JSON.stringify(l, null, '\t'));
      }
    };
    const cli = await removal('launcher-cli-uninstalled', (w) => lists(w, [other]));
    eq([cli.table, cli.there, cli.list, cli.words, cli.started], [user, false, false, ['removed'], false],
      'a copy whose folder is there but that no profile lists (code --uninstall-extension run with VS Code closed) is no copy: the launcher removes its lines and itself');
    const emptied = await removal('launcher-cli-empty', (w) => lists(w, '[]'));
    eq([emptied.there, emptied.words], [false, ['removed']], 'nor is one when the list is left empty, as the command line leaves it');
    const own = await removal('launcher-cli-listed', (w) => lists(w, [other, entryOf(`${ID}-2.0.0`)]));
    eq([own.there, own.words, own.started], [true, ['started'], true], 'a copy the default profile lists keeps the launcher');
    const profile = await removal('launcher-cli-profile', (w) => lists(w, [other], { '-5f4a1b2c': [other, entryOf(`${ID}-2.0.0`)], '7d1e9a': [] }));
    eq([profile.there, profile.words], [true, ['started']], 'as does one another profile lists while the default profile\'s list leaves it out: the profiles share one extensions folder');
    const byKey = await removal('launcher-cli-key', (w) => lists(w, [{ identifier: { id: ID }, version: '2.0.0', location: { $mid: 1, path: '/elsewhere/folder', scheme: 'file' } }]));
    eq([byKey.there, byKey.words], [true, ['started']], 'and one a list names by its extension and version, as VS Code keys what is installed');
    const elsewhere = await removal('launcher-cli-other-version', (w) => lists(w, [entryOf(`${ID}-1.9.0`, ID, '1.9.0')]));
    eq([elsewhere.there, elsewhere.words], [false, ['removed']], 'a list naming another version of it does not keep this copy');
    for (const [name, text, what] of [['cut', '[{"identifier":{"id":"someone.other"},"version":"1.0', 'cut short, as one being written'],
      ['object', '{"identifier":{"id":"someone.other"}}', 'that is not an array'], ['entries', '[{"name":"someone.other"}]', 'of entries VS Code does not write']]) {
      const u = await removal(`launcher-cli-${name}`, (w) => lists(w, text));
      eq([u.there, u.words, (logged(u.w)[0] || [])[2]], [true, ['unsure', 'started'], `${exts(u.w)}/extensions.json cannot be read as VS Code writes it: ${ID}-2.0.0 counts as installed`],
        `a list ${what} counts the copy as installed, and the launcher logs that it could not tell`);
    }
    const unread = await removal('launcher-cli-no-list', (w) => lists(w, undefined));
    eq([unread.there, unread.words], [true, ['unsure', 'started']], 'as does a default profile\'s list that is not there');
    const badProfile = await removal('launcher-cli-bad-profile', (w) => lists(w, [other], { a1: [other], b2: '[{"identifier":' }));
    eq([badProfile.there, badProfile.words, (logged(badProfile.w)[0] || [])[2]],
      [true, ['unsure', 'started'], `${path.join(badProfile.w.home, '.vscode-server', 'data', 'User', 'profiles', 'b2', 'extensions.json')} cannot be read as VS Code writes it: ${ID}-2.0.0 counts as installed`],
      'and another profile\'s list that cannot be read');
    const noData = await removal('launcher-cli-no-user-data', (w) => fs.writeFileSync(path.join(exts(w), 'extensions.json'), '[]'));
    eq([noData.there, noData.words], [true, ['started']], 'with no user data folder where the editor keeps it, the lists are not read: the folder counts, and nothing is logged');
    const custom = await removal('launcher-cli-custom-dir', (w) => {
      const dir = path.join(w.top, 'custom-extensions');
      fs.mkdirSync(path.join(dir, `${ID}-2.0.0`), { recursive: true });
      fs.writeFileSync(path.join(dir, 'extensions.json'), '[]');
      fs.mkdirSync(path.join(w.home, '.vscode-server', 'data', 'User'), { recursive: true });
      fs.writeFileSync(L.dirsFileOf(w.d), `${dir}\n`);
    }, { extension: false });
    eq([custom.there, custom.words], [true, ['started']], 'an extensions folder of no editor under the home (one a window ran from, --extensions-dir) is judged by its folder and .obsolete alone');

    const bare = await removal('launcher-nothing-left', () => {}, { copy: false, runtime: false });
    launch(bare.w);
    if (!noLocalNode) note('the launcher with neither a copy nor a Node is checked where /usr/local/bin has no node');
    else {
      eq([bare.table === user, bare.there, logged(bare.w).map((l) => l.slice(1))], [false, true, [['nothing-to-start', `neither the host's copy nor a Node is left in ${bare.w.d.run}`]]],
        'neither the host\'s copy nor a Node left while an editor keeps Agent Tower: the launcher keeps its lines and itself, and logs it once for the window to tell');
    }
    const stopped = await removal('launcher-uninstalled-stopped', (w) => fs.writeFileSync(w.d.stopped, '{"at":1}\n'), { extension: false });
    eq([stopped.there, stopped.words], [false, ['removed']], 'a stopped host does not keep the lines of an uninstalled Agent Tower');
    const renamed = await removal('launcher-renamed-uninstalled', (w) => {
      L.install(w.d, { node: { command: '/nowhere/node', env: {} } });
      fs.mkdirSync(path.join(w.base, 'run', 'renamed-box'), { recursive: true });
      fs.writeFileSync(path.join(w.base, 'run', 'renamed-box', 'host-node'), L.nodeText({ command: '/nowhere/other', env: {} }));
    }, { extension: false, launch: { path: toolsNamed('renamed-box') } });
    const renamedLog = path.join(renamed.w.base, 'run', 'renamed-box', 'launcher.log');
    eq([renamed.table, renamed.there, fs.readFileSync(renamedLog, 'utf8').split('\t').slice(1), fs.existsSync(L.nodeFileOf(renamed.w.d)),
      fs.existsSync(path.join(renamed.w.base, 'run', 'renamed-box', 'host-node')), fs.existsSync(L.runFileOf(renamed.w.d))],
    [user, false, ['removed', 'no editor keeps a copy of Agent Tower\n'], false, false, false],
    'with the machine renamed and no copy of Agent Tower left, the launcher still removes its lines and itself, logs it under the new name, and removes the Node noted under either name and the note of the old one');
  }

  {
    /* The machine's name changed since its entry was made: uname -n names a folder under run/ that no window has used,
       with no build.json. The entry noted the old one (bin/run-folder). */
    const NEW = 'renamed-box';
    const renamed = (name, setUp = () => {}, o = {}) => {
      const w = world(name, o);
      fs.writeFileSync(w.table, C.withLines(user, w.id, w.lines));
      L.install(w.d);
      setUp(w);
      const r = launch(w, { path: toolsNamed(NEW) });
      const now = path.join(w.base, 'run', NEW);
      const log = (() => { try { return fs.readFileSync(path.join(now, 'launcher.log'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t').slice(1)); } catch (_) { return []; } })();
      return { w, r, now, log, table: fs.readFileSync(w.table, 'utf8'), there: fs.existsSync(w.launcher) };
    };
    const a = renamed('launcher-renamed-start');
    const rec = await recorded(a.w);
    for (let t = 0; t < 2000 && !fs.existsSync(path.join(a.now, 'host.log')); t += 50) await wait(50);
    eq([fs.readFileSync(L.runFileOf(a.w.d), 'utf8'), a.table.includes(a.w.lines[1]), a.there, rec && rec.slice(1, 4), rec && rec.slice(-1), a.log.map((l) => l[0]), fs.existsSync(path.join(a.now, 'host.log'))],
      [`# agent-tower run folder format=1\nname=${dirsOf.hostName()}\n`, true, true, [`arg=${a.w.main}`, 'arg=--home', `arg=${a.w.base}`], [`node=${a.w.node}`], ['started'], true],
      'renamed: with no build.json under the new name, the launcher starts the copy and the Node copied under the folder the entry noted, keeps its lines, and logs the start and the host\'s output under the new name');
    const none = renamed('launcher-renamed-no-note', (w) => fs.unlinkSync(L.runFileOf(w.d)));
    eq([none.there, none.table.includes(none.w.lines[1]), none.log.map((l) => l[0]), !!(await recorded(none.w, 0))], [true, true, [noLocalNode ? 'nothing-to-start' : 'no-build'], false],
      'with no folder noted, no other machine\'s folder is looked in: nothing starts, and the entry stays');
    const own = renamed('launcher-renamed-own-build', (w) => {
      const main = path.join(w.base, 'run', NEW, 'host', '2.1.0-fedcba987654', 'src', 'agent-host', 'main.js');
      copyAt(main, '// the copy a window of the new name claimed\n');
      fs.writeFileSync(path.join(w.base, 'run', NEW, 'build.json'), JSON.stringify({ build: 'fedcba987654', main }));
    });
    const ownRec = await recorded(own.w);
    eq([ownRec && ownRec[1], ownRec && ownRec.slice(-1)], [`arg=${path.join(own.w.base, 'run', NEW, 'host', '2.1.0-fedcba987654', 'src', 'agent-host', 'main.js')}`, [`node=${own.w.node}`]],
      'once a window has claimed a build under the new name, that one starts, with the Node of the folder noted found after this one\'s');
    const stopped = renamed('launcher-renamed-stopped', (w) => fs.writeFileSync(w.d.stopped, '{"at":1}\n'));
    eq([stopped.log, !!(await recorded(stopped.w, 0)), stopped.there], [[], false, true], 'a stop the user made under the old name holds: nothing starts');
    const host = tmp('launcher-renamed-host-process');
    const main = path.join(host, 'host', 'src', 'agent-host', 'main.js');
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, 'setTimeout(() => {}, 60000);\n');
    const live = cp.spawn(process.execPath, [main], { stdio: 'ignore' });
    try {
      await wait(200);
      const running = renamed('launcher-renamed-host-runs', (w) => hosting(w, live.pid, Date.now()));
      eq([running.log, !!(await recorded(running.w, 0))], [[], false], 'a host started before the rename runs on in the old folder: nothing starts and nothing is logged');
    } finally {
      live.kill('SIGKILL');
    }
  }

  {
    /* What the window tells of it (src/scheduled-tasks/summary.js). */
    const S = require(path.join(root, 'src', 'scheduled-tasks', 'summary.js'));
    const file = path.join(tmp('launcher-summary'), 'launcher.log');
    fs.writeFileSync(file, '2026-12-20T18:59:12Z\tnothing-to-start\tneither the host\'s copy nor a Node is left in /h/.agent-tower/run/box\n');
    const news = S.launcherNews(file, 0);
    eq([news.problems.map((p) => p.word), S.launcherText(news, 'darwin')], [['nothing-to-start'],
      'While VS Code was closed, the launcher that starts the background process found neither a build of Agent Tower nor a Node to start it with (neither the host\'s copy nor a Node is left in /h/.agent-tower/run/box), so scheduled tasks may not have run.'],
    'the window\'s summary counts nothing-to-start as a problem and says it');
  }

  {
    /* The real crontab's path: a stand-in program first on a PATH that holds no real crontab. */
    const spy = (w, { fail = false, none = false } = {}) => {
      const bin = path.join(w.top, 'spy');
      const calls = path.join(w.top, 'crontab-calls');
      const tbl = path.join(w.top, 'spy-table');
      if (!none) fs.writeFileSync(tbl, C.withLines(user, w.id, w.lines));
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, 'crontab'), `#!/bin/sh
echo "$*" >> ${JSON.stringify(calls)}
case $1 in
  -l) if [ -f ${JSON.stringify(tbl)} ]; then cat ${JSON.stringify(tbl)}; else echo "no crontab for someone" >&2; exit 1; fi ;;
  -r) rm -f ${JSON.stringify(tbl)} ;;
  -) ${fail ? 'echo "crontab: refused" >&2; exit 1' : `cat > ${JSON.stringify(tbl)}`} ;;
esac
`, { mode: 0o755 });
      const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
      return { path: `${bin}:${tools}`, calls: () => (read(calls) || '').split('\n').filter(Boolean), table: () => read(tbl) };
    };
    const real = (name, env, opts) => {
      const w = world(name, { extension: false });
      const s = spy(w, opts);
      const r = cp.spawnSync('/bin/sh', [w.launcher, 'minute', w.id], { env: { PATH: s.path, HOME: w.home, ...env }, encoding: 'utf8' });
      return { w, s, r, there: fs.existsSync(w.launcher), log: logged(w).map((l) => l.slice(1)) };
    };
    const t1 = real('launcher-guard-runner', { NODE_TEST_CONTEXT: 'child-v8', [C.TEST_MACHINE]: '1' });
    eq([t1.s.calls(), t1.there, t1.log], [[], true, [['remove-failed', 'a test runner started this launcher (NODE_TEST_CONTEXT): the crontab is left alone']]],
      'in a process a test runner started, the launcher does not run crontab at all, flag or not, and keeps itself');
    const t2 = real('launcher-guard-home', {});
    eq([t2.s.calls(), t2.there, t2.log], [[], true, [['remove-failed', 'HOME is not the account\'s home folder: the crontab is left alone']]],
      'with a HOME that is not the account\'s, as a test sets, it does not run crontab either');
    const t3 = real('launcher-guard-flag', { [C.TEST_MACHINE]: '1' });
    eq([t3.s.calls(), t3.s.table(), t3.there, t3.log.map((l) => l[0])], [['-l', '-'], user, false, ['removed']],
      'on a test machine (AGENT_TOWER_TEST_MACHINE=1) it reads the crontab, writes it back without its own lines and keeps every other, then removes itself');
    const t4 = real('launcher-guard-none', { [C.TEST_MACHINE]: '1' }, { none: true });
    eq([t4.s.calls(), t4.s.table(), t4.there], [['-l'], null, false], 'with no crontab at all it writes nothing');
    const t5 = real('launcher-guard-fails', { [C.TEST_MACHINE]: '1' }, { fail: true });
    eq([t5.s.calls(), t5.there, t5.log], [['-l', '-'], true, [['remove-failed', 'crontab: crontab: refused']]], 'a crontab that refuses the write is logged, and the launcher stays to try again');
    const only = (() => {
      const w = world('launcher-guard-only', { extension: false });
      const s = spy(w, { none: true });
      fs.writeFileSync(path.join(w.top, 'spy-table'), C.withLines('', w.id, w.lines));
      cp.spawnSync('/bin/sh', [w.launcher, 'minute', w.id], { env: { PATH: s.path, HOME: w.home, [C.TEST_MACHINE]: '1' }, encoding: 'utf8' });
      return [s.calls(), s.table()];
    })();
    eq(only, [['-l', '-r'], null], 'a crontab that held only its lines is removed (crontab -r)');
  }

  {
    const w = world('launcher-rotate', { build: false });
    fs.writeFileSync(w.logFile, `${'x'.repeat(70000)}\n`);
    launch(w);
    eq([fs.statSync(`${w.logFile}.1`).size, words(w)], [70001, ['no-build']], 'past 64 KiB the log is moved to launcher.log.1 and begins again');
  }

  {
    const w = world('launcher-calls');
    const relative = cp.spawnSync('/bin/sh', [path.relative(w.top, w.launcher), 'minute', w.id], { cwd: w.top, env: { PATH: tools, HOME: w.home }, encoding: 'utf8' });
    const badId = launch(w, { args: ['minute', 'not-an-id'] });
    const shortId = launch(w, { args: ['minute', 'abc'] });
    eq([relative.status, badId.status, shortId.status, words(w)], [64, 64, 64, []], 'run by a relative path or without its id, the launcher does nothing and exits 64');
  }

  {
    /* The line cron runs, its command as cron hands it to sh, in a home whose path has a space. */
    const w = world('launcher-cron-line', { spaces: true });
    const command = Buffer.from(w.lines[1], 'latin1').toString('utf8').replace(/^\* \* \* \* \* /, '').replace(/\\%/g, '%');
    const r = cp.spawnSync('/bin/sh', ['-c', command], { env: { PATH: tools, HOME: w.home, [A.TABLE_FILE]: w.table }, encoding: 'utf8' });
    const rec = await recorded(w);
    eq([r.status, rec && rec.slice(1, 4)], [0, [`arg=${w.main}`, 'arg=--home', `arg=${w.base}`]], 'the minute line, run by sh as cron runs it, starts the host');
    const boot = Buffer.from(w.lines[0], 'latin1').toString('utf8').replace(/^@reboot /, '');
    eq(boot.startsWith(`/bin/sh '${w.launcher}' boot ${w.id} `), true, 'the boot line runs the same launcher');
  }
};
