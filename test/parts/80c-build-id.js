// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The build id: each package build/pack.sh makes, staged as shared/build/pack-vsix.js stages it, holds build-id.json
 * beside its package.json, naming the commit it was made from and when, so that two packages of one version tell
 * themselves apart; the version stays the x.y.z the marketplaces take. A copy reads its own id (src/build-id.js), and a
 * window shows it: the core's log line as it starts and Show Status (src/host.js), and the chat pages' log line as they
 * activate (chat/index.js). A copy that runs from its source folder has none and says so. The id names a build and does
 * not order two: src/build-order.js still puts two builds of one version that VS Code did not install in no order.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ bad, eq, note, tmp, root }) => {
  const pack = require(path.join(root, 'shared', 'build', 'pack-vsix.js'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const listed = pack.listedIn(root);
  const staged = (name) => {
    const d = tmp(name);
    try { pack.stage(root, d, listed); } catch (e) { bad(`the package could not be staged: ${e.message}`); return ''; }
    return path.join(d, 'extension');
  };
  const recordOf = (ext) => { try { return JSON.parse(fs.readFileSync(path.join(ext, 'build-id.json'), 'utf8')); } catch (_) { return null; } };
  const a = staged('build-id-a');
  const b = staged('build-id-b');
  if (!a || !b) return;
  const ra = recordOf(a) || {}, rb = recordOf(b) || {};
  const head = cp.spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  const commit = head.status === 0 ? head.stdout.trim() : '';
  const ID = /^(?:[0-9a-f]{12}|nocommit)\+?\.\d{8}T\d{9}Z$/;

  // 1. The package holds its build id; the version is the one package.json has.
  eq([fs.existsSync(path.join(a, 'build-id.json')), fs.existsSync(path.join(b, 'build-id.json'))], [true, true],
    'each package build/pack.sh makes holds build-id.json beside its package.json');
  eq([ID.test(String(ra.id)), ID.test(String(rb.id)), String(ra.id).slice(0, 12), ra.commit, typeof ra.dirty, typeof ra.packed],
    [true, true, commit ? commit.slice(0, 12) : 'nocommit', commit || '', 'boolean', 'string'],
    'its id is the commit the package was made from and when it was made, and the record names that commit in full');
  eq(!!ra.id && !!rb.id && ra.id !== rb.id, true, 'two packages made one after the other have different build ids');
  const version = (ext) => { try { return JSON.parse(fs.readFileSync(path.join(ext, 'package.json'), 'utf8')).version; } catch (_) { return null; } };
  eq([version(a), version(b), /^\d+\.\d+\.\d+$/.test(String(version(a)))], [pkg.version, pkg.version, true],
    'and both keep package.json\'s version, the x.y.z the marketplaces take');

  // 2. A copy reads its own id.
  const reader = (dir) => { try { return require(path.join(dir, 'src', 'build-id.js')); } catch (e) { return { id: () => `no src/build-id.js: ${e.message}` }; } };
  eq([reader(a).id(), reader(b).id()], [ra.id || 'none in the package', rb.id || 'none in the package'],
    'a packaged copy reads its own build id, from the folder it runs from');
  if (fs.existsSync(path.join(root, 'build-id.json'))) note('the checkout has a build-id.json of its own (the release makes one there), so its copy is not checked for having none');
  else eq(reader(root).id(), '', 'a copy that runs from its source folder has no build id');

  // 3. The core: its log line as it starts, and Show Status.
  const fakeVs = require(path.join(root, 'test', 'fake-vscode'));
  const core = async (dir) => {
    const { vscode, control } = fakeVs.create();
    const undo = fakeVs.install(vscode);
    fakeVs.fresh(dir);
    const subs = [];
    const context = { subscriptions: subs, globalState: fakeVs.memento(), workspaceState: fakeVs.memento(),
      globalStorageUri: vscode.Uri.file(tmp('build-id-storage')), extensionPath: dir };
    try {
      require(path.join(dir, 'src', 'host.js')).start(context, { appendLine: (l) => control.state.log.push(l), show() {} },
        { noticeDelayMs: 0, home: tmp('build-id-shared'), statusWaitMs: 50 });
      const lines = await control.state.handlers['agentTower.showStatus']();
      return { lines: Array.isArray(lines) ? lines : [], log: control.state.log.slice() };
    } catch (e) {
      return { lines: [], log: [], error: String((e && e.message) || e) };
    } finally {
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      undo();
      fakeVs.fresh(dir);
    }
  };
  const stamp = (r) => (r.packed ? r.packed.replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : '');
  {
    const p = await core(a);
    const at = p.lines.findIndex((l) => l.startsWith('Build: '));
    eq([p.error || '', /^Agent Tower \d+\.\d+\.\d+: protocol 1/.test(p.lines[0] || ''), at, p.lines[at]],
      ['', true, 1, `Build: ${ra.id}, packed from commit ${String(ra.commit).slice(0, 12)}${ra.dirty ? ' with changes not committed' : ''} at ${stamp(ra)}`],
      'Show Status of a packaged copy gives its build id on the line after the version, with the commit and when it was packed');
    eq(p.log.some((l) => l.includes(`started ${pkg.version}, build ${ra.id}, protocol `)), true,
      'and the core\'s log line as it starts names the build id after the version');
  }
  if (!fs.existsSync(path.join(root, 'build-id.json'))) {
    const p = await core(root);
    eq([p.error || '', p.lines[1], p.log.some((l) => / started \d+\.\d+\.\d+, protocol /.test(l))],
      ['', 'Build: none, this copy is not from a package made by build/pack.sh or the release', true],
      'a copy that runs from its source folder says so in Show Status, and its log line as it starts names no build');
  }

  // 4. The chat pages' log line as they activate, in a process of its own on the chat tests' fake VS Code. The process
  // has a shared folder of its own: the chat pages write OpenCode's id to source-ids.json there as they activate, and in
  // the run's shared folder that file would change the id the parts after this one read.
  {
    const home = tmp('build-id-chat-home');
    const bin = tmp('build-id-chat-path');
    const runIds = path.join(process.env.AGENT_WORK_PLAN_HOME || '', 'source-ids.json');
    const hadIds = fs.existsSync(runIds);
    const script = `
      const [fakeAt, ext, backend, home] = process.argv.slice(1);
      const path = require('path'), fs = require('fs');
      const fake = require(fakeAt);
      const { vscode, control } = fake.create();
      fake.install(vscode);
      process.env.AGENT_TOWER_CHAT_HOME = home;
      process.env.AGENT_TOWER_CHAT_TEST_BACKEND = backend;
      const chat = require(path.join(ext, 'chat', 'index.js'));
      const memento = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] }; };
      const chatDir = path.join(ext, 'chat');
      const context = { subscriptions: [], secrets: control.secrets, extensionPath: chatDir, extensionUri: vscode.Uri.file(chatDir),
        globalStorageUri: vscode.Uri.file(path.join(home, 'storage')), globalState: memento(), workspaceState: memento(),
        extension: { packageJSON: JSON.parse(fs.readFileSync(path.join(ext, 'package.json'), 'utf8')), extensionPath: ext } };
      chat.activate(context);
      const end = Date.now() + 20000;
      const tick = () => {
        const lines = control.state.log.filter((l) => /^activated\\b/.test(String(l)));
        if (lines.length || Date.now() > end) {
          console.log(JSON.stringify(lines));
          try { chat.deactivate(); } catch (_) {}
          process.exit(0);
        }
        setTimeout(tick, 50);
      };
      tick();`;
    const r = cp.spawnSync(process.execPath, ['-e', script, path.join(root, 'chat', 'test', 'host', 'fake-vscode.js'), a,
      path.join(root, 'test', 'vscode', 'fake-backend.js'), home],
    { encoding: 'utf8', timeout: 60000, env: { ...process.env, HOME: home, USERPROFILE: home, PATH: bin, AGENT_WORK_PLAN_HOME: path.join(home, 'shared-home') } });
    let lines = null;
    try { lines = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch (_) { lines = null; }
    eq(lines, [`activated ${pkg.version}, build ${ra.id || 'none in the package'}`],
      `the chat pages' log line as they activate names the build id after the version${lines ? '' : ` (the process gave ${JSON.stringify(String(r.stderr || r.stdout || r.error || '').slice(-400))})`}`);
    eq(fs.existsSync(runIds), hadIds, 'and the chat pages leave no source-ids.json in the run\'s shared folder');
  }

  // 5. The release: vsce packs the checkout once build/pack-stage.js has written the build id there, dated by the tagged
  // commit, so that a rerun makes the same package.
  {
    let rel = null;
    try {
      const w = require(path.join(root, 'src', 'build-id.js'));
      rel = [w.write(root, tmp('build-id-release-1'), { atCommit: true }), w.write(root, tmp('build-id-release-2'), { atCommit: true })];
    } catch (e) { rel = null; }
    const ct = cp.spawnSync('git', ['-C', root, 'log', '-1', '--format=%ct', 'HEAD'], { encoding: 'utf8' });
    const at = ct.status === 0 ? new Date(Number(ct.stdout.trim()) * 1000).toISOString() : '';
    eq(rel ? [rel[0].id === rel[1].id, rel[0].packed] : null, [true, at],
      'dated by its commit, a commit makes the same build id each time, as a rerun of the release does');
    const release = fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
    eq([/require\('\.\/build\/pack-stage\.js'\)\.stage\(process\.cwd\(\), process\.cwd\(\), \{ atCommit: true \}\)/.test(release),
      /diff -r -x build-id\.json "\$RUNNER_TEMP\/ours\/extension"/.test(release), pack.ignored(pack.ignoreRules(root), 'build-id.json')],
    [true, true, false],
    'release.yml writes it so before vsce packs, .vscodeignore keeps it in that package, and a copy a registry already has is compared leaving it out');
  }

  // 6. The build id does not order two builds.
  {
    const order = require(path.join(root, 'src', 'build-order.js'));
    const A = order.buildOrder(a), B = order.buildOrder(b);
    const withIds = [{ ...A, build: rb.id, buildId: rb.id }, { ...B, build: ra.id, buildId: ra.id }];
    eq([A, B, order.newerBuild(A, B), order.newerBuild(B, A), order.newerBuild(...withIds), order.newerBuild(withIds[1], withIds[0])],
      [{ version: pkg.version, installed: 0 }, { version: pkg.version, installed: 0 }, false, false, false, false],
      'two packages of one version that VS Code did not install stay in no order (src/build-order.js), whatever their build ids, so neither takes over what the other has in place');
    const stampedA = { ...A, installed: 2000 }, stampedB = { ...B, installed: 1000 };
    eq([order.newerBuild(stampedA, stampedB), order.newerBuild(stampedB, stampedA)], [true, false],
      'with install times the later install is newer, as before');
  }
};
