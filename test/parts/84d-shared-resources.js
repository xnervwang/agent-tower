// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * shared/plugin/hooks/resources.py, the command a conversation registers what it made with: what it refuses (status 2,
 * the registration unchanged), a registration of a newer format read only, share and share --move, the switch that
 * turns registering off, and its lock, which is the plans' own plan_lock. A stat's dev and ino are written as text, and a
 * write turns those of an earlier entry that a JavaScript number holds exactly into text.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ID = '5e000000-0000-0000-0000-0000000000a1';
const OTHER = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: resources.py was not run'); return; }
  const hooks = path.join(tmp('resources-hooks'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  const shared = path.join(root, 'shared', 'plugin');
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  fs.copyFileSync(path.join(shared, 'claude', 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));
  const base = fs.realpathSync(tmp('resources'));
  const chatHome = path.join(base, 'chat-home');
  const config = path.join(base, 'claude-config');
  const work = path.join(base, 'work');
  const plans = path.join(base, 'plans');
  for (const d of [work, plans, config]) fs.mkdirSync(d, { recursive: true });
  const plan = path.join(plans, `${ID}.json`);
  const env = { ...process.env, AGENT_TOWER_CHAT_HOME: chatHome, CLAUDE_CONFIG_DIR: config, PYTHONDONTWRITEBYTECODE: '1' };
  const run = (...args) => {
    const r = cp.spawnSync(python, ['-B', path.join(hooks, 'resources.py'), plan, ...args], { cwd: work, env, encoding: 'utf8' });
    return { status: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
  };
  const own = path.join(chatHome, 'resources', 'claude-code', `${ID}.json`);
  const theirs = path.join(chatHome, 'resources', 'codex', `${OTHER}.json`);
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const bytes = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };

  /* ── add ── */
  const data = path.join(base, 'repro-data');
  fs.mkdirSync(data);
  const first = run('add', data, '--note', 'data  for the\nrepro');
  const reg = read(own);
  const st = fs.lstatSync(data, { bigint: true });
  const entry = reg && reg.resources[0];
  /* On Windows Python from 3.12 gives the volume's 64-bit serial number, Node the 32-bit one, its low half. */
  const devOf = (v) => (process.platform === 'win32' && typeof v === 'string' && /^[0-9]+$/.test(v) ? String(BigInt(v) & 0xffffffffn) : v);
  eq([first.status, first.out, reg && reg.format, entry && [entry.path, entry.kind, entry.note, entry.machine, entry.stat && { dev: devOf(entry.stat.dev), ino: entry.stat.ino }]],
    [0, `registered ${data} (dir)`, 1, [data, 'dir', 'data for the repro', os.hostname(), { dev: String(st.dev), ino: String(st.ino) }]],
    'add registers an existing folder in Agent Tower\'s own folder, with its kind guessed, its note on one line, the machine it is on and its lstat, dev and ino as text');
  eq(typeof (entry && entry.added) === 'string' && !Number.isNaN(Date.parse(entry.added)), true, 'and the time it was added');

  const real = path.join(base, 'real-file');
  fs.writeFileSync(real, 'x');
  const linkDir = path.join(base, 'via');
  fs.symlinkSync(base, linkDir);
  const link = path.join(base, 'a-link');
  fs.symlinkSync(real, link);
  const viaLink = run('add', path.join(linkDir, 'a-link'));
  const got = read(own).resources.map((r) => [r.path, r.kind]);
  eq([viaLink.status, got[1]], [0, [link, 'file']],
    'a symbolic link is registered as the link: its folder is resolved and its own name is not');

  /* ── what add refuses ── */
  const before = bytes(own);
  const repo = path.join(base, 'repo');
  const haveGit = cp.spawnSync('git', ['--version']).status === 0;
  const gitIn = (dir, ...args) => cp.spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } });
  const tree = path.join(base, 'repo-wt');
  if (haveGit) {
    fs.mkdirSync(repo);
    gitIn(repo, 'init', '-q');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
    gitIn(repo, 'add', 'a.txt');
    gitIn(repo, 'commit', '-q', '-m', 'a');
    gitIn(repo, 'worktree', 'add', '-q', tree);
  }
  const scratchDir = path.join(config, 'scratch', work.replace(/[^A-Za-z0-9]/g, '-'), ID);
  fs.mkdirSync(scratchDir, { recursive: true });
  const refusals = [
    ['/', 'the root of a file system'],
    [os.homedir(), 'the home folder'],
    [os.tmpdir(), 'the temporary folder itself'],
    [path.join(base, 'not-made-yet'), 'does not exist'],
    [work, 'the working folder'],
    [path.dirname(work), 'the working folder or a folder above it'],
    [scratchDir, 'this conversation\'s scratch folder'],
    [path.dirname(scratchDir), 'this conversation\'s scratch folder or a folder above it'],
    [plans, 'Agent Tower\'s records'],
    [real, 'not a folder', 'dir'],
    [data, 'is a folder', 'file'],
    ...(haveGit ? [[repo, 'main work tree', 'worktree'], [repo, 'main work tree'], [tree, '--kind worktree']] : []),
  ];
  const refused = refusals.map(([p, why, kind]) => { const r = run('add', p, ...(kind ? ['--kind', kind] : [])); return [p, r.status, r.err.includes(why), bytes(own) === before]; });
  eq(refused, refusals.map(([p]) => [p, 2, true, true]),
    'add refuses, with status 2 and a sentence saying why, a root, the home folder, the temporary folder itself, a path not there, the working folder and those above it, the scratch folder and those above it, the plans\' folder, a main work tree, a worktree not given as one and a kind that does not fit; the registration is left as it was');
  if (!haveGit) note('no git here: the worktree cases were not run');
  else {
    const wt = run('add', tree, '--kind', 'worktree');
    const w = read(own).resources.find((r) => r.kind === 'worktree');
    eq([wt.status, w && w.path, w && w.repo && fs.realpathSync(w.repo)], [0, tree, fs.realpathSync(repo)],
      'a linked worktree given --kind worktree is registered with its main work tree as `repo`');
  }

  /* ── drop and list ── */
  const listed = run('list');
  /* Python writes its lines with CRLF to a pipe on Windows. */
  const lines = listed.out.split(/\r?\n/);
  eq([listed.status, lines.length, lines[0]], [0, haveGit ? 3 : 2, `${data} (dir) - data for the repro`],
    'list gives one line for each registered path');
  const dropped = run('drop', link);
  eq([dropped.status, read(own).resources.some((r) => r.path === link), fs.lstatSync(link).isSymbolicLink()], [0, false, true],
    'drop takes a path out of the registration and leaves it on disk');
  eq(run('drop', link).status, 1, 'dropping a path that is not registered changes nothing');

  /* ── share and share --move ── */
  const shared1 = run('share', `codex:${OTHER}`, data);
  const t1 = read(theirs);
  eq([shared1.status, shared1.out, t1 && t1.resources.map((r) => [r.path, r.from]), read(own).resources.some((r) => r.path === data)],
    [0, `shared 1 resource with codex:${OTHER}, kept here too`, [[data, ID]], true],
    'share copies a resource into the other conversation\'s registration, with `from` naming this one, and keeps it here');
  const moved = run('share', `codex:${OTHER}`, '--move');
  const left = read(own);
  eq([moved.status, /^moved \d resources? to codex:/.test(moved.out), left, read(theirs).resources.map((r) => r.path).includes(data)],
    [0, true, null, true], 'share --move hands every resource over, and a registration left empty is removed');
  eq([run('share', ID).status, run('share', 'not a key').status], [1, 1], 'a share with this conversation itself, or with no key, is refused');

  /* ── an earlier entry's numbers ── */
  {
    const big = '9222809086901354497';
    fs.writeFileSync(own, `{"format": 1, "resources": [{"path": ${JSON.stringify(data)}, "kind": "dir", "added": "x", "machine": "m", "stat": {"dev": 2049, "ino": 131074}},
      {"path": ${JSON.stringify(link)}, "kind": "file", "added": "x", "machine": "m", "stat": {"dev": 2049, "ino": ${big}}}]}\n`);
    const again = run('add', real);
    const text = bytes(own) || '';
    const marked = JSON.parse(text.replace(/("(?:dev|ino)":\s*)([0-9]+)/g, '$1"#$2"'));
    const statOf = (p) => (marked.resources.find((r) => r.path === p) || {}).stat;
    eq([again.status, statOf(data), statOf(link), typeof (statOf(real) || {}).ino], [0, { dev: '2049', ino: '131074' }, { dev: '2049', ino: `#${big}` }, 'string'],
      'a write turns an earlier entry\'s numbers that a JavaScript number holds exactly into text, and leaves a larger one as the number it was');
    fs.unlinkSync(own);
  }

  /* ── a newer format is read only ── */
  const newer = JSON.stringify({ format: 2, resources: [{ path: data, kind: 'dir', machine: os.hostname(), added: 'x' }], later: true }) + '\n';
  fs.mkdirSync(path.dirname(own), { recursive: true });
  fs.writeFileSync(own, newer);
  const n1 = run('add', real), n2 = run('drop', data), n3 = run('list');
  eq([n1.status, n2.status, bytes(own) === newer, n3.status, n3.out.includes(`${data} (dir)`), n3.out.includes('read only')],
    [1, 1, true, 0, true, true], 'a registration in a newer format is listed, and add and drop leave it as it was');
  fs.writeFileSync(own, '{ not json');
  eq([run('add', real).status, bytes(own)], [1, '{ not json'], 'one that does not parse is not written over');
  fs.unlinkSync(own);

  /* ── switched off ── */
  fs.writeFileSync(path.join(plans, 'config.json'), JSON.stringify({ resources: false }));
  const off = run('add', real);
  eq([off.status, /switched off/.test(off.err), fs.existsSync(own)], [1, true, false],
    'with the switch off (config.json `resources` false, which the token mode writes) nothing is registered');
  fs.unlinkSync(path.join(plans, 'config.json'));

  /* ── the lock ── */
  const script = `
import json, os, sys, time
sys.path.insert(0, ${JSON.stringify(hooks)})
os.chdir(${JSON.stringify(work)})
import plan_common as C
import resources as R
own = ${JSON.stringify(own)}
os.makedirs(os.path.dirname(own), exist_ok=True)
lock = own + C.LOCK_SUFFIX
os.mkdir(lock)
C.LOCK_WAIT = 0.3
held = R.main([${JSON.stringify(plan)}, "add", ${JSON.stringify(real)}])
there = os.path.exists(own)
old = time.time() - C.LOCK_STALE - 5
os.utime(lock, (old, old))
stale = R.main([${JSON.stringify(plan)}, "add", ${JSON.stringify(real)}])
print(json.dumps([R.plan_lock is C.plan_lock, held, there, stale, os.path.exists(lock), os.path.exists(own)]))
`;
  const r = cp.spawnSync(python, ['-B', '-c', script], { encoding: 'utf8', env });
  let lockGot;
  try { lockGot = JSON.parse(r.stdout.trim().split('\n').pop()); } catch (_) { lockGot = { status: r.status, err: (r.stderr || '').slice(-400) }; }
  eq(lockGot, [true, 1, false, 0, false, true],
    'every write holds plan_common.plan_lock on the registration: a lock held by another refuses with nothing written, one older than LOCK_STALE is taken over and released after');
};
