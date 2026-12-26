// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/resources.js, what conversations registered as their own: which items a deletion ticks by default and which it
 * cannot tick at all, how each kind is removed (a worktree only by git worktree remove, without --force or a shell; a
 * link as the link; into the system's trash, else Agent Tower's, else deleted outright and said so), the trash emptied
 * after seven days, and the registration's own edits under the plans' lock rule, each that took something out told to
 * onDidChange.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const A = '5e000000-0000-0000-0000-0000000000c1';
const B = '5e000000-0000-0000-0000-0000000000c2';
const DAY = 86400e3;

module.exports = async ({ eq, note, tmp, root }) => {
  const R = require(path.join(root, 'src', 'resources.js'));
  const base = fs.realpathSync(tmp('res-module'));
  const home = path.join(base, 'chat-home');
  const temp = path.join(base, 'temp');
  const elsewhere = path.join(base, 'elsewhere');
  for (const d of [home, temp, elsewhere]) fs.mkdirSync(d, { recursive: true });
  const ME = 'this-machine';
  const calls = [];
  const execFile = (file, args, opts, cb) => { calls.push([file, args, opts]); return cp.execFile(file, args, opts, cb); };
  const make = (over = {}) => R.createResources({ home: () => home, hostname: () => ME, tmpdirs: () => [temp], uid: () => 'u', execFile, ...over });
  const st = (p) => { const s = fs.lstatSync(p); return { dev: s.dev, ino: s.ino }; };
  const entry = (p, kind, more = {}) => ({ path: p, kind, added: '2026-12-20T02:10:00+00:00', machine: ME, stat: st(p), ...more });
  const register = (sourceId, sessionId, list, format = 1) => {
    const f = path.join(home, 'resources', sourceId, `${sessionId}.json`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ format, resources: list }));
    return f;
  };
  const git = (dir, ...args) => cp.spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } });
  const haveGit = cp.spawnSync('git', ['--version']).status === 0;

  /* ── which items are ticked ── */
  const scratch = path.join(base, 'scratch', 'proj', A);
  fs.mkdirSync(scratch, { recursive: true });
  const data = path.join(temp, 'data');
  fs.mkdirSync(data);
  const out = path.join(temp, 'out.csv');
  fs.writeFileSync(out, 'x');
  /* A path whose inode is not the one registered: something else is there now. */
  const swapped = path.join(temp, 'swapped');
  fs.writeFileSync(swapped, 'new');
  const swappedStat = { dev: st(swapped).dev, ino: st(swapped).ino + 7919 };
  const away = path.join(elsewhere, 'notes');
  fs.mkdirSync(away);
  const theirs = path.join(temp, 'theirs');
  fs.mkdirSync(theirs);
  const shared = path.join(temp, 'shared');
  fs.mkdirSync(shared);
  const gone = path.join(temp, 'gone');
  const workspace = path.join(temp, 'ws-parent');
  fs.mkdirSync(path.join(workspace, 'ws'), { recursive: true });
  let tree = '', repo = '';
  if (haveGit) {
    repo = path.join(base, 'repo');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
    git(repo, 'add', 'a.txt');
    git(repo, 'commit', '-q', '-m', 'a');
    tree = path.join(base, 'repo-wt');
    git(repo, 'worktree', 'add', '-q', tree);
  }
  register('claude-code', A, [
    entry(data, 'dir'), entry(out, 'file'), Object.assign(entry(swapped, 'file'), { stat: swappedStat }), entry(away, 'dir'),
    entry(theirs, 'dir', { machine: 'another-machine' }), entry(shared, 'dir'), { path: gone, kind: 'dir', machine: ME, stat: { dev: 1, ino: 1 } },
    entry(workspace, 'dir'), ...(haveGit ? [entry(tree, 'worktree', { repo })] : []),
  ]);
  register('codex', B, [entry(shared, 'dir', { from: A })]);
  const res = make();
  const [plan] = await res.plan([{ sourceId: 'claude-code', sessionId: A, scratch: [scratch] }], { workspace: [path.join(workspace, 'ws')] });
  const by = Object.fromEntries(plan.items.map((i) => [path.basename(i.path), [i.kind, i.picked, i.locked, i.why]]));
  eq(by, {
    [A]: ['scratch', true, false, ''],
    data: ['dir', true, false, ''],
    'out.csv': ['file', true, false, ''],
    swapped: ['file', false, false, 'changed since it was registered'],
    notes: ['dir', false, false, 'outside the temporary folder'],
    theirs: ['dir', false, true, 'made on another-machine'],
    shared: ['dir', false, true, 'another conversation also holds it'],
    gone: ['dir', false, true, 'no longer there'],
    'ws-parent': ['dir', false, false, 'a workspace folder is in it'],
    ...(haveGit ? { 'repo-wt': ['worktree', true, false, ''] } : {}),
  }, 'ticked by default: the scratch folder, the worktree, and what is in the temporary folder; not ticked: one changed since, one outside it, one holding a workspace folder; locked: one another machine made, one another conversation holds, and one no longer there');
  eq([plan.items.find((i) => i.path === shared).holders.map((h) => h.key), plan.items.find((i) => i.path === gone).missing], [[`codex:${B}`], true],
    'the item another conversation holds names that conversation, and the missing one says it is missing');
  const both = await res.plan([{ sourceId: 'claude-code', sessionId: A }, { sourceId: 'codex', sessionId: B }]);
  eq(both[0].items.find((i) => i.path === shared).locked, false, 'two conversations deleted together do not hold a resource from each other');
  eq(res.checked([plan]).map((i) => path.basename(i.path)).sort(), [A, 'data', ...(haveGit ? ['repo-wt'] : []), 'out.csv'].sort(),
    'checked() is what a deletion nobody confirms removes: the ticked items only');
  if (haveGit) {
    git(repo, 'worktree', 'remove', '--force', tree);
    git(repo, 'worktree', 'prune');
    fs.mkdirSync(tree);
    register('claude-code', A, [entry(tree, 'worktree', { repo })]);
    const again = await make().plan([{ sourceId: 'claude-code', sessionId: A }]);
    const w = again[0].items.find((i) => i.kind === 'worktree');
    eq([w.picked, w.why], [false, 'git no longer lists it as a worktree'], 'a worktree git no longer lists is not ticked');
    fs.rmdirSync(tree);
  } else note('no git here: the worktree cases were not run');

  /* ── a folder named in two ways ──
     On Windows a folder has a short name as well (C:\Users\RUNNER~1 for C:\Users\runneradmin), which the temporary
     folder often comes as. Node's fs.realpathSync leaves that name as it is, while fs.realpathSync.native and git give
     the long one. Here a link stands for the short name, and fs.realpathSync leaves paths through it as they are. */
  if (haveGit) {
    const long = path.join(base, 'longer-name');
    const alias = path.join(base, 'LONGER~1');
    fs.mkdirSync(path.join(long, 'tmp'), { recursive: true });
    fs.symlinkSync(long, alias, 'dir');
    const repo2 = path.join(long, 'repo');
    fs.mkdirSync(repo2);
    git(repo2, 'init', '-q');
    fs.writeFileSync(path.join(repo2, 'a.txt'), 'a');
    git(repo2, 'add', 'a.txt');
    git(repo2, 'commit', '-q', '-m', 'a');
    git(repo2, 'worktree', 'add', '-q', path.join(long, 'wt'));
    const kept = path.join(long, 'tmp', 'kept');
    fs.mkdirSync(kept);
    register('claude-code', A, [entry(path.join(alias, 'wt'), 'worktree', { repo: repo2 }), entry(kept, 'dir')]);
    const realJs = fs.realpathSync;
    const short = (p) => { const s = path.resolve(String(p)); return s === alias || s.startsWith(alias + path.sep); };
    fs.realpathSync = Object.assign((p, ...rest) => (short(p) ? path.resolve(String(p)) : realJs(p, ...rest)), { native: realJs.native });
    let named = null;
    try { [named] = await make({ tmpdirs: () => [path.join(alias, 'tmp')] }).plan([{ sourceId: 'claude-code', sessionId: A }]); } finally { fs.realpathSync = realJs; }
    const two = Object.fromEntries((named ? named.items : []).map((i) => [path.basename(i.path), [i.picked, i.why]]));
    eq(two, { wt: [true, ''], kept: [true, ''] },
      'a worktree registered by the short name of its folder is the one git lists by the long name, and a folder under the long name is in a temporary folder given by the short name');
    git(repo2, 'worktree', 'remove', '--force', path.join(long, 'wt'));
  }

  /* ── removing ── */
  {
    const gitCalls = () => calls.filter((c) => c[0] === 'git' && c[1].includes('remove'));
    if (haveGit) {
      const wt = path.join(base, 'wt-clean');
      git(repo, 'worktree', 'add', '-q', wt);
      const dirty = path.join(base, 'wt-dirty');
      git(repo, 'worktree', 'add', '-q', dirty);
      fs.writeFileSync(path.join(dirty, 'untracked.txt'), 'u');
      const r1 = await make().remove({ path: wt, kind: 'worktree', entry: entry(wt, 'worktree', { repo }) });
      const r2 = await make().remove({ path: dirty, kind: 'worktree', entry: entry(dirty, 'worktree', { repo }) });
      const used = gitCalls().slice(-2);
      eq([r1.outcome, fs.existsSync(wt), r2.outcome, fs.existsSync(path.join(dirty, 'untracked.txt')), /untracked|modified/.test(r2.reason)],
        ['removed', false, 'kept', true, true], 'a worktree is removed by git, and one with an untracked file is kept with git\'s reason');
      eq(used.map(([, args, opts]) => [args, !!(opts && opts.shell)]), [[['-C', repo, 'worktree', 'remove', wt], false], [['-C', repo, 'worktree', 'remove', dirty], false]],
        'the only command is git -C <repo> worktree remove <path>: no --force, and no shell');
    }
    const target = path.join(elsewhere, 'target');
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, 'keep.txt'), 'k');
    const link = path.join(temp, 'link-to-target');
    fs.symlinkSync(target, link);
    const r3 = await make().remove({ path: link, kind: 'dir', entry: entry(link, 'dir') });
    eq([r3.outcome, r3.how, fs.existsSync(link), fs.existsSync(path.join(target, 'keep.txt'))], ['removed', 'link', false, true],
      'a registered link is removed as the link, and what it points to stays');
    const holder = path.join(temp, 'holder');
    fs.mkdirSync(holder);
    fs.symlinkSync(target, path.join(holder, 'inner-link'));
    const thrown = [];
    const r4 = await make({ systemTrash: async (p) => { thrown.push(p); throw new Error('no trash in a remote window'); } }).remove({ path: holder, kind: 'dir', entry: entry(holder, 'dir') });
    const trash = path.join(temp, '.agent-tower-trash-u');
    const slots = fs.existsSync(trash) ? fs.readdirSync(trash) : [];
    eq([r4.outcome, r4.how, thrown, fs.existsSync(holder), slots.length, slots.length && fs.lstatSync(path.join(trash, slots[0], 'holder', 'inner-link')).isSymbolicLink(),
      fs.existsSync(path.join(target, 'keep.txt'))], ['removed', 'Agent Tower trash', [holder], false, 1, true, true],
    'with no system trash a folder goes whole into Agent Tower\'s trash in its temporary folder, its links moved as links and what they point to left alone');
    const own = path.join(temp, 'own-trash');
    fs.mkdirSync(own);
    const r5 = await make({ systemTrash: async (p) => fs.renameSync(p, path.join(base, 'system-trash-' + path.basename(p))) }).remove({ path: own, kind: 'dir', entry: entry(own, 'dir') });
    eq([r5.how, fs.existsSync(path.join(base, 'system-trash-own-trash'))], ['system trash', true], 'the system\'s trash is tried first');
    const far = path.join(elsewhere, 'far');
    fs.mkdirSync(far);
    const said = [];
    const exdev = () => { throw Object.assign(new Error('cross-device link not permitted'), { code: 'EXDEV' }); };
    const [r6] = await make({ rename: exdev, say: (l) => said.push(l) }).removeAll([{ path: far, kind: 'dir', entry: entry(far, 'dir'), locked: false }]);
    eq([r6.outcome, r6.how, fs.existsSync(far), said.some((l) => l.includes(`"${far}" was deleted outright`))], ['removed', 'deleted outright', false, true],
      'with no trash on its file system it is deleted outright, and the output channel says so');
    const moved = path.join(temp, 'moved');
    fs.writeFileSync(moved, 'b');
    const was = entry(moved, 'file', { stat: { dev: st(moved).dev, ino: st(moved).ino + 7919 } });
    const said2 = [];
    const [r7] = await make({ say: (l) => said2.push(l) }).removeAll([{ path: moved, kind: 'file', entry: was }]);
    eq([r7.outcome, fs.existsSync(moved), said2], ['kept', true, [`resources: kept "${moved}": it changed since it was registered`]],
      'one replaced since it was registered is kept, with a line in the output channel');
  }

  /* ── the trash is emptied after seven days ── */
  {
    const t = 1000 * DAY;
    const trash = path.join(home, 'trash');
    fs.mkdirSync(path.join(trash, `${t - 8 * DAY}-1-1`), { recursive: true });
    fs.mkdirSync(path.join(trash, `${t - 2 * DAY}-1-2`), { recursive: true });
    const n = make({ now: () => t }).purgeTrash();
    eq([n, fs.readdirSync(trash)], [1, [`${t - 2 * DAY}-1-2`]], 'purgeTrash() removes what went into the trash more than seven days ago');
  }

  /* ── the registration's own edits ── */
  {
    const f = register('opencode', 'ses_df3c20000ffeFakeSession0c3', [entry(data, 'dir'), entry(out, 'file')]);
    const r = make();
    let told = 0;
    r.onDidChange(() => { told++; });
    eq(await r.unregister('opencode-plus', 'ses_df3c20000ffeFakeSession0c3', [out]), 1, 'unregister takes a path out, under either of OpenCode\'s ids');
    eq([JSON.parse(fs.readFileSync(f, 'utf8')).resources.map((x) => x.path), fs.existsSync(out)], [[data], true], 'and leaves the path on disk');
    const newer = register('codex', '5e000000-0000-0000-0000-0000000000c4', [entry(data, 'dir')], 2);
    const before = fs.readFileSync(newer, 'utf8');
    let refused = '';
    try { await r.unregister('codex', '5e000000-0000-0000-0000-0000000000c4', [data]); } catch (e) { refused = e.message; }
    await r.forget('codex', '5e000000-0000-0000-0000-0000000000c4');
    eq([!!refused, fs.readFileSync(newer, 'utf8') === before], [true, true], 'a registration in a newer format is neither changed nor removed');
    const left = register('codex', '5e000000-0000-0000-0000-0000000000c5', [entry(data, 'dir')]);
    eq(await r.unregister('codex', '5e000000-0000-0000-0000-0000000000c5', [out]), 0, 'unregister of a path a registration does not hold changes nothing');
    await r.forget('codex', '5e000000-0000-0000-0000-0000000000c5');
    eq([told, fs.existsSync(left)], [2, false],
      'onDidChange is told of each edit that took something out, the unregister above and this forget, and not of one that changed nothing or was refused');
    const lock = `${f}.lock`;
    fs.mkdirSync(lock);
    let held = '';
    try { await make({ lockWaitMs: 200 }).unregister('opencode', 'ses_df3c20000ffeFakeSession0c3', [data]); } catch (e) { held = e.message; }
    const old = (Date.now() - R.LOCK_STALE_MS - 5000) / 1000;
    fs.utimesSync(lock, old, old);
    const taken = await make().unregister('opencode', 'ses_df3c20000ffeFakeSession0c3', [data]);
    eq([/still held/.test(held), taken, fs.existsSync(lock), fs.existsSync(f)], [true, 1, false, false],
      'a write waits for <file>.lock as plan_lock does: one held fresh refuses, one older than ten seconds is taken; the registration left empty goes');
    eq([R.LOCK_STALE_MS, R.LOCK_WAIT_MS], [10000, 11000], 'with the plans\' times: stale after 10 s, given up after 11 s');
  }
  eq([R.sizeLabel({ bytes: 1.2 * 1024 ** 3, capped: false }), R.sizeLabel({ bytes: 3.1 * 1024 ** 3, capped: true }), R.sizeLabel({ bytes: 34 * 1024 ** 2 })],
    ['1.2 GB', '≥ 3.1 GB', '34 MB'], 'sizes read as the confirmation writes them, with ≥ where counting stopped early');
  const big = path.join(temp, 'big');
  fs.mkdirSync(big);
  for (let i = 0; i < 30; i++) fs.writeFileSync(path.join(big, `f${i}`), 'xx');
  const [full, cut] = await Promise.all([make().sizeOf(big), make().sizeOf(big, { maxEntries: 10 })]);
  eq([full, cut.capped, cut.bytes < full.bytes], [{ bytes: 60, capped: false }, true, true], 'sizeOf() counts a folder, and stops at its limit saying so');
};
