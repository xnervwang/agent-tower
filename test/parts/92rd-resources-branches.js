// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A deletion's local branch of each registered worktree (src/resources.js branchItem(), with src/session-list.js), in
 * repositories made here: the branch follows its worktree in the list, ticked by default when its content is in the
 * default branch (an ancestor, a squash merge, a cherry-picked deletion, or only in the upstream) and not otherwise,
 * with the reason; none for a detached HEAD; one also checked out in another worktree, the default branch itself and
 * one no longer there cannot be ticked. The default branch is the one origin/HEAD names before main. Removing takes the
 * worktree out first and the branch only when the worktree went, by git branch -D alone, never one that moved since the
 * list was made, and leaves the remote's branches as they are. The Resources view's plan lists no branch.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const A = '5e000000-0000-0000-0000-0000000000e1';
const B = '5e000000-0000-0000-0000-0000000000e2';
const DAY = 24 * 3600e3;
const MIN = 60e3;
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };

module.exports = async ({ eq, note, tmp, root }) => {
  if (cp.spawnSync('git', ['--version']).status !== 0) { note('no git here: the branch cases were not run'); return; }
  const R = require(path.join(root, 'src', 'resources.js'));
  const ME = 'this-machine';
  /* git in `dir`, for making the repositories: throws when git refuses, so that a case is never built half. */
  const run = (dir, ...args) => {
    const r = cp.spawnSync('git', ['-C', dir, '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: ENV });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')} in ${dir}: ${r.stderr || r.error}`);
    return r.stdout.trim();
  };
  const has = (dir, ref) => cp.spawnSync('git', ['-C', dir, 'rev-parse', '--verify', '-q', ref], { encoding: 'utf8', env: ENV }).status === 0;
  const commit = (dir, files, msg) => {
    for (const [f, text] of Object.entries(files)) { if (text === null) fs.rmSync(path.join(dir, f)); else fs.writeFileSync(path.join(dir, f), text); }
    run(dir, 'add', '-A');
    run(dir, 'commit', '-q', '-m', msg);
    return run(dir, 'rev-parse', 'HEAD');
  };
  const init = (dir, branch) => { fs.mkdirSync(dir, { recursive: true }); run(dir, 'init', '-q'); run(dir, 'symbolic-ref', 'HEAD', `refs/heads/${branch}`); };
  const st = (p) => { const s = fs.lstatSync(p); return { dev: s.dev, ino: s.ino }; };
  const entry = (p, repo) => ({ path: p, kind: 'worktree', added: '2026-12-20T02:10:00+00:00', machine: ME, stat: st(p), repo });

  /* ── the module: which branches are offered, and which ticked ── */
  {
    const base = fs.realpathSync(tmp('res-branches'));
    const home = path.join(base, 'chat-home');
    fs.mkdirSync(home);
    const calls = [];
    const execFile = (file, args, opts, cb) => { calls.push([file, args, opts]); return cp.execFile(file, args, opts, cb); };
    const said = [];
    const make = () => R.createResources({ home: () => home, hostname: () => ME, tmpdirs: () => [path.join(base, 'temp')], uid: () => 'u', execFile, say: (l) => said.push(l) });
    const register = (sessionId, list) => {
      const f = path.join(home, 'resources', 'claude-code', `${sessionId}.json`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify({ format: 1, resources: list }));
    };

    /* A clone of a bare remote whose HEAD is main: origin/HEAD is origin/main, and main's upstream origin/main. */
    const remote = path.join(base, 'remote.git');
    fs.mkdirSync(remote);
    run(remote, 'init', '-q', '--bare');
    run(remote, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    const seed = path.join(base, 'seed');
    init(seed, 'main');
    commit(seed, { 'a.txt': 'a', 'd.txt': 'd', 'e.txt': 'e' }, 'start');
    run(seed, 'remote', 'add', 'origin', remote);
    run(seed, 'push', '-q', 'origin', 'main');
    const repo = path.join(base, 'repo');
    run(base, 'clone', '-q', remote, repo);
    const wt = (name, ...how) => { const p = path.join(base, `wt-${name}`); run(repo, 'worktree', 'add', '-q', ...how, p); return p; };
    const merged = wt('merged', '-b', 'merged');
    commit(merged, { 'm.txt': 'm' }, 'merged');
    run(merged, 'push', '-q', 'origin', 'merged');
    const squash = wt('squash', '-b', 'squash');
    commit(squash, { 's.txt': 's' }, 's');
    commit(squash, { 'a.txt': 'a2' }, 'a2');
    const upstream = wt('upstream', '-b', 'upstream');
    commit(upstream, { 'u.txt': 'u' }, 'u');
    const open = wt('open', '-b', 'open');
    commit(open, { 'o.txt': 'o', 'a.txt': 'open' }, 'open');
    const deleted = wt('deleted', '-b', 'deleted');
    const del = commit(deleted, { 'd.txt': null }, 'drop d');
    const keptFile = wt('kept-file', '-b', 'kept-file');
    commit(keptFile, { 'e.txt': null }, 'drop e');
    const detached = wt('detached', '--detach');
    const twiceA = wt('twice-a', '-b', 'twice');
    const twiceB = path.join(base, 'wt-twice-b');
    run(repo, 'worktree', 'add', '-q', '-f', twiceB, 'twice');
    const unborn = wt('unborn', '--detach');
    run(unborn, 'checkout', '-q', '--orphan', 'unborn');
    const ws = wt('ws', '-b', 'ws');
    fs.mkdirSync(path.join(ws, 'inner'));
    const dirty = wt('dirty', '-b', 'dirty');
    fs.writeFileSync(path.join(dirty, 'untracked.txt'), 'u');
    const moved = wt('moved', '-b', 'moved');
    /* Into main: merged as a merge, squash as one squashed commit, the deletion of d.txt cherry-picked. */
    run(repo, 'merge', '-q', '--no-ff', '--no-edit', 'merged');
    run(repo, 'merge', '-q', '--squash', 'squash');
    run(repo, 'commit', '-q', '-m', 'squash');
    run(repo, 'cherry-pick', del);
    run(repo, 'push', '-q', 'origin', 'main');
    /* Into origin/main only: the same u.txt, pushed from elsewhere and fetched. */
    run(seed, 'pull', '-q', '--no-rebase', 'origin', 'main');
    commit(seed, { 'u.txt': 'u' }, 'u elsewhere');
    run(seed, 'push', '-q', 'origin', 'main');
    run(repo, 'fetch', '-q', 'origin');

    /* origin/HEAD names trunk, though a local main is there too; trunk is checked out in a worktree of its own. */
    const remoteN = path.join(base, 'remote-n.git');
    fs.mkdirSync(remoteN);
    run(remoteN, 'init', '-q', '--bare');
    const repoN = path.join(base, 'repo-n');
    init(repoN, 'trunk');
    commit(repoN, { 'a.txt': 'a' }, 'start');
    run(repoN, 'branch', 'main');
    run(repoN, 'remote', 'add', 'origin', remoteN);
    run(repoN, 'push', '-q', '-u', 'origin', 'trunk');
    run(repoN, 'remote', 'set-head', 'origin', 'trunk');
    const featureN = path.join(base, 'wt-n-feature');
    run(repoN, 'worktree', 'add', '-q', '-b', 'feature', featureN);
    const f = commit(featureN, { 'f.txt': 'f' }, 'f');
    run(repoN, 'cherry-pick', f);
    run(repoN, 'checkout', '-q', '-b', 'side');
    const trunkN = path.join(base, 'wt-n-trunk');
    run(repoN, 'worktree', 'add', '-q', trunkN, 'trunk');
    /* No origin, and neither main nor master. */
    const repoM = path.join(base, 'repo-m');
    init(repoM, 'dev');
    commit(repoM, { 'a.txt': 'a' }, 'start');
    const topicM = path.join(base, 'wt-m-topic');
    run(repoM, 'worktree', 'add', '-q', '-b', 'topic', topicM);
    commit(topicM, { 't.txt': 't' }, 't');

    const trees = [merged, squash, upstream, open, deleted, keptFile, detached, twiceA, unborn, ws, dirty, moved];
    register(A, [...trees.map((p) => entry(p, repo)), entry(featureN, repoN), entry(trunkN, repoN), entry(topicM, repoM)]);
    const res = make();
    const [plan] = await res.plan([{ sourceId: 'claude-code', sessionId: A }], { workspace: [path.join(ws, 'inner')], branches: true });
    const name = (i) => (i.kind === 'branch' ? i.path : path.basename(i.path));
    eq(plan.items.map(name), ['wt-merged', 'branch merged', 'wt-squash', 'branch squash', 'wt-upstream', 'branch upstream', 'wt-open', 'branch open',
      'wt-deleted', 'branch deleted', 'wt-kept-file', 'branch kept-file', 'wt-detached', 'wt-twice-a', 'branch twice', 'wt-unborn', 'branch unborn',
      'wt-ws', 'branch ws', 'wt-dirty', 'branch dirty', 'wt-moved', 'branch moved', 'wt-n-feature', 'branch feature', 'wt-n-trunk', 'branch trunk',
      'wt-m-topic', 'branch topic'],
    'each worktree is followed by the local branch checked out in it, and one with a detached HEAD by none');
    const by = Object.fromEntries(plan.items.filter((i) => i.kind === 'branch').map((i) => [i.branch, [i.picked, i.locked, i.missing, i.why, i.merged]]));
    eq(by, {
      merged: [true, false, false, '', 'main'],
      squash: [true, false, false, '', 'main'],
      upstream: [true, false, false, '', 'origin/main'],
      open: [false, false, false, '2 files differ from main', ''],
      deleted: [true, false, false, '', 'main'],
      'kept-file': [false, false, false, '1 file differs from main', ''],
      twice: [false, true, false, `also checked out in ${twiceB}`, ''],
      unborn: [false, true, true, 'no longer there', ''],
      ws: [false, false, false, 'its worktree is not ticked', 'main'],
      dirty: [true, false, false, '', 'main'],
      moved: [true, false, false, '', 'main'],
      feature: [true, false, false, '', 'trunk'],
      trunk: [false, true, false, 'it is the default branch', ''],
      topic: [false, false, false, 'no default branch to compare it with', ''],
    }, 'ticked: merged, squash-merged, merged into the upstream only, a cherry-picked deletion, ones with no commits of their own, and one in the branch origin/HEAD names; '
      + 'not ticked, with the reason: files that differ (a file the branch deleted counts when main still has it), a worktree not ticked, no default branch; '
      + 'not to be ticked: one also checked out elsewhere, one no longer there, the default branch itself');
    eq([plan.items.find((i) => i.path === ws).picked, (plan.items.find((i) => i.branch === 'merged') || {}).worktree === plan.items.find((i) => i.path === merged)],
      [false, true], 'the branch item knows its worktree\'s item; one under a worktree holding a workspace folder is not ticked though it is merged');
    const [view] = await make().plan([{ sourceId: 'claude-code', sessionId: A }], { workspace: [path.join(ws, 'inner')] });
    eq(view.items.some((i) => i.kind === 'branch'), false, 'without branches, as the Resources view asks, no branch is listed');

    /* What the user leaves ticked: the defaults, less kept-file's worktree, with open's and kept-file's branches, branches first. */
    commit(moved, { 'late.txt': 'l' }, 'late');
    const pick = res.checked([plan]).filter((i) => i.path !== keptFile);
    pick.push(...plan.items.filter((i) => i.branch === 'open' || i.branch === 'kept-file'));
    const before = calls.length;
    const out = await res.removeAll([...pick].reverse());
    const byKey = (o) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => x.localeCompare(y)));
    const branchOut = byKey(Object.fromEntries(out.filter((r) => r.path.startsWith('branch ')).map((r) => [r.path.slice(7), [r.outcome, r.reason]])));
    eq(branchOut, byKey({
      merged: ['removed', ''], squash: ['removed', ''], upstream: ['removed', ''], open: ['removed', ''], deleted: ['removed', ''], feature: ['removed', ''],
      'kept-file': ['kept', 'its worktree was not removed'], dirty: ['kept', 'its worktree was not removed'], moved: ['kept', 'it moved since the list was made'],
    }), 'a branch goes after its worktree, ticked or not by default; it stays when its worktree was not ticked or was kept by git, or when it moved since the list was made');
    const locals = ['merged', 'squash', 'upstream', 'open', 'deleted', 'kept-file', 'twice', 'ws', 'dirty', 'moved'].map((b) => [b, has(repo, `refs/heads/${b}`)]);
    eq(locals, [['merged', false], ['squash', false], ['upstream', false], ['open', false], ['deleted', false], ['kept-file', true], ['twice', true], ['ws', true], ['dirty', true], ['moved', true]],
      'the local branches removed are gone, the others stay');
    eq([has(repoN, 'refs/heads/feature'), has(repoN, 'refs/heads/trunk'), has(repoM, 'refs/heads/topic'), fs.existsSync(merged), fs.existsSync(keptFile), fs.existsSync(path.join(dirty, 'untracked.txt'))],
      [false, true, true, false, true, true], 'in the other repositories too; the worktree not ticked and the one with an untracked file stay');
    eq([has(remote, 'refs/heads/merged'), has(repo, 'refs/remotes/origin/merged'), has(repoN, 'refs/remotes/origin/trunk')], [true, true, true],
      'the remote\'s branches and the remote-tracking ones are as they were');
    const branchCalls = calls.slice(before).filter((c) => c[1].includes('branch'));
    eq(branchCalls.map(([file, args, opts]) => [file, args, !!(opts && opts.shell), opts.timeout > 0]).sort((x, y) => String(x[1]).localeCompare(String(y[1]))),
      [[repo, 'deleted'], [repo, 'merged'], [repo, 'open'], [repo, 'squash'], [repo, 'upstream'], [repoN, 'feature']].map(([r, b]) => ['git', ['-C', r, 'branch', '-D', '--', b], false, true])
        .sort((x, y) => String(x[1]).localeCompare(String(y[1]))),
    'a branch is deleted only by git -C <repo> branch -D -- <name>, with a timeout and no shell');
    eq(calls.slice(before).filter((c) => c[1].some((a) => ['push', 'fetch', 'remote', 'update-ref'].includes(a))).length, 0, 'and nothing else that writes a ref or touches a remote is run');
    eq(said.filter((l) => l.startsWith('resources: kept "branch ')).sort(), [
      'resources: kept "branch dirty": its worktree was not removed', 'resources: kept "branch kept-file": its worktree was not removed',
      'resources: kept "branch moved": it moved since the list was made',
    ], 'the output channel says why each branch kept stays');
  }

  /* ── deleting conversations: the confirmation's rows, and a deletion with no list ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const L = require(path.join(root, 'src', 'session-list.js'));
    const base = fs.realpathSync(tmp('del-branches'));
    const home = path.join(base, 'chat-home');
    fs.mkdirSync(home);
    const resources = R.createResources({ home: () => home, hostname: () => ME, tmpdirs: () => [path.join(base, 'temp')], uid: () => 'u' });
    const reg = (sessionId, list) => {
      const file = path.join(home, 'resources', 'codex', `${sessionId}.json`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ format: 1, resources: list }));
    };
    const remote = path.join(base, 'remote.git');
    fs.mkdirSync(remote);
    run(remote, 'init', '-q', '--bare');
    run(remote, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    const repo = path.join(base, 'repo');
    init(repo, 'main');
    commit(repo, { 'a.txt': 'a' }, 'start');
    run(repo, 'remote', 'add', 'origin', remote);
    run(repo, 'push', '-q', '-u', 'origin', 'main');
    const wt = (name) => { const p = path.join(base, `wt-${name}`); run(repo, 'worktree', 'add', '-q', '-b', name, p); return p; };
    const done = wt('done');
    commit(done, { 'b.txt': 'b' }, 'b');
    run(done, 'push', '-q', 'origin', 'done');
    const wip = wt('wip');
    commit(wip, { 'w.txt': 'w' }, 'w');
    const done2 = wt('done2');
    const wip2 = wt('wip2');
    commit(wip2, { 'w2.txt': 'w' }, 'w2');
    run(repo, 'merge', '-q', '--squash', 'done');
    run(repo, 'commit', '-q', '-m', 'done');
    reg(A, [entry(done, repo), entry(wip, repo)]);
    reg(B, [entry(done2, repo), entry(wip2, repo)]);

    let clock = 400 * DAY;
    const now0 = clock;
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const s = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'temporary'], calls: [], made: '',
      sessions: [{ sessionId: A, title: 'Conv A', cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }],
      listSessions: async () => ({ sessions: s.sessions.slice(), cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: true, own: [] },
      sessionForTab: (t) => (t && t.input && t.input.source === 'codex' ? t.input.sid : null),
      describeDeletion: async (ids) => ids.map((id) => ({ sessionId: id, what: 'the rollout (1 KB)', scratch: [] })),
      runSessionAction: async (action, ids, args) => {
        s.calls.push([action, ids, args]);
        if (action === 'create') return { results: [{ sessionId: s.made, outcome: 'done' }] };
        if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId));
        return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) };
      } };
    const list = L.createSessionList({ vscode, registry: { entries: [{ id: 'codex', source: s }], get: () => s }, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(base, 'shared', n), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({ tempMinutes: 10 }), say: () => {}, resources },
    { now: () => clock, since: now0 - 300 * DAY });
    let qp = null;
    control.state.onQuickPick = (q) => { qp = q; q.confirm(); };
    await list.refresh();
    eq(await list.act('delete', [JSON.stringify(['codex', A])]), 'done', 'Delete... deletes the conversation');
    const rows = qp.items.filter((i) => i.kind !== -1).map((i) => [i.label, i.description.replace(/^worktree · [^·]+ · /, 'worktree · <size> · '), i.picked, i.locked]);
    eq(rows, [
      [rows[0][0], 'conversation · Codex: the rollout (1 KB)', true, false],
      [done, 'worktree · <size> · made by this conversation', true, false],
      ['branch done', 'local branch · merged into main', true, false],
      [wip, 'worktree · <size> · made by this conversation', true, false],
      ['branch wip', 'local branch · 1 file differs from main', false, false],
    ], 'the confirmation lists each worktree\'s branch under it: the one squash-merged into main ticked, the other not, saying how many files differ');
    eq([fs.existsSync(done), fs.existsSync(wip), has(repo, 'refs/heads/done'), has(repo, 'refs/heads/wip'), has(remote, 'refs/heads/done'), has(repo, 'refs/remotes/origin/done')],
      [false, false, false, true, true, true], 'confirmed, both worktrees go and the merged branch with its worktree; the other branch, and the remote\'s, stay');

    /* A temporary conversation is deleted with no list: what is ticked by default goes. */
    s.made = B;
    await list.create('codex', 'tab', '', { temporary: true });
    s.sessions.push({ sessionId: B, title: 'Scratch', cwd: '/w', activity: 'stopped', createdAt: now0, lastActiveAt: now0, lastUserAt: now0, lastReplyAt: now0 });
    control.setTabs([{ label: B, input: { source: 'codex', sid: B } }], 0);
    await list.refresh({ relist: true });
    control.answer('Temporary conversation "Scratch" was closed', undefined);
    control.setTabs([], 0);
    clock = now0 + MIN;
    await list.refresh();
    clock = now0 + 12 * MIN;
    await list.refresh();
    const shown = control.state.quickPicks.length;
    await list.deleteDueTemps();
    eq([s.calls.filter((c) => c[0] === 'delete').length, control.state.quickPicks.length - shown, fs.existsSync(done2), fs.existsSync(wip2), has(repo, 'refs/heads/done2'), has(repo, 'refs/heads/wip2')],
      [2, 0, false, false, false, true], 'a temporary conversation deleted with no list loses its worktrees and the branch merged into main, and keeps the one that is not');
    list.dispose();
  }
};
