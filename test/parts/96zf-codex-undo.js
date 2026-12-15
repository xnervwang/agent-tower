// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Taking back what a Codex turn changed in the files, against the stand-in app-server with test/fake-codex/undo.js and
 * a git repository of its own: the rewind's modes, the files put back for one turn or from one on, what Codex's
 * conversation keeps, clearing a staged rewind, git's refusals in the words of Codex's panel, a folder outside git, and
 * the router passing the rewind's options on.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { execFileSync } = require('child_process');

module.exports = async ({ eq, bad, note, tmp, root, wait }) => {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch (_) { note('96zf: git is not installed here, so files cannot be put back'); return; }
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'undo.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-undo-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-undo-state'), 'state.json');
  const home = tmp('codex-undo-home');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const engineWith = () => createEngine({ home, channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_UNDO_STATE: state } }], env: process.env });
  const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: path.join(home, 'no-gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
    { cwd, env: gitEnv, encoding: 'utf8' });
  const readAll = (ws) => {
    const out = {};
    const walk = (d) => {
      for (const n of fs.readdirSync(d).sort()) {
        if (n === '.git') continue;
        const p = path.join(d, n);
        if (fs.statSync(p).isDirectory()) walk(p); else out[path.relative(ws, p).split(path.sep).join('/')] = fs.readFileSync(p, 'utf8');
      }
    };
    walk(ws);
    return out;
  };
  /* A folder with three files, committed when `repo`. */
  const folder = (name, repo = true) => {
    const ws = tmp(name);
    fs.writeFileSync(path.join(ws, 'a.txt'), 'one\ntwo\nthree\n');
    fs.writeFileSync(path.join(ws, 'c.txt'), 'sea\nsea two\n');
    fs.mkdirSync(path.join(ws, 'sub'));
    fs.writeFileSync(path.join(ws, 'sub', 'd.txt'), 'dee\n');
    if (repo) { git(ws, 'init', '-q'); git(ws, 'add', '-A'); git(ws, 'commit', '-qm', 'base'); }
    return ws;
  };
  const edit = (plan) => `edit ${JSON.stringify(plan)}`;
  /* One turn: a.txt changed, new.txt added and c.txt removed in one fileChange item, then a.txt again and sub/d.txt moved
     to sub/e.txt in a second one, as two apply_patch calls of one turn. */
  const BIG_TURN = edit({ batches: [
    [{ path: 'a.txt', kind: 'update', diff: '@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n', content: 'one\nTWO\nthree\n' },
      { path: 'new.txt', kind: 'add', content: 'hello\nworld\n' }, { path: 'c.txt', kind: 'delete' }],
    [{ path: 'a.txt', kind: 'update', diff: '@@ -2,2 +2,2 @@\n TWO\n-three\n+THREE\n', content: 'one\nTWO\nTHREE\n' },
      { path: 'sub/d.txt', kind: 'update', move: 'sub/e.txt', diff: '@@ -1 +1 @@\n-dee\n+DEE\n', content: 'DEE\n' }],
  ] });
  const LATER_TURN = edit({ batches: [[{ path: 'b.txt', kind: 'add', content: 'bee\n' }]] });
  const ORIGINAL = { 'a.txt': 'one\ntwo\nthree\n', 'c.txt': 'sea\nsea two\n', 'sub/d.txt': 'dee\n' };
  const AFTER_BIG = { 'a.txt': 'one\nTWO\nTHREE\n', 'new.txt': 'hello\nworld\n', 'sub/e.txt': 'DEE\n' };
  const users = (evs) => evs.filter((e) => e.type === 'userMessage');
  const section = async (name, fn) => {
    fs.writeFileSync(state, '{}');
    fs.writeFileSync(log, '');
    const engine = engineWith();
    try { await fn(engine); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
  };
  const refusalOf = async (p) => { try { await p; return null; } catch (e) { return e; } };

  await section('the modes a conversation can be rewound with', async (engine) => {
    const inRepo = await engine.createSession(folder('undo-modes-repo'), { model: 'codex/gpt-test' });
    const outside = await engine.createSession(folder('undo-modes-plain', false), { model: 'codex/gpt-test' });
    eq([engine.rewindModes(inRepo.id), engine.rewindModes(outside.id), engine.rewindModes('01a3ffff-0000-7000-8000-00000000dead')],
      [['both', 'code', 'conversation'], ['conversation'], ['conversation']],
      'a conversation in a git repository can take back its files, its conversation or both; one outside git, or not open here, its conversation alone');
    inRepo.dispose();
    outside.dispose();
  });

  await section('a folder is in a git repository when git says so', async (engine) => {
    const { insideGitRepo, workTreeOf } = require(path.join(dir, 'turn-patch.js'));
    const topOf = (d, env = {}) => { try { return fs.realpathSync(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: d, env: { ...gitEnv, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch (_) { return ''; } };
    const gitSays = (d, env = {}) => !!topOf(d, env);
    const plain = (name) => { const d = tmp(name); fs.writeFileSync(path.join(d, 'a.txt'), 'x\n'); return d; };
    const emptyDir = plain('git-empty-dir');
    fs.mkdirSync(path.join(emptyDir, '.git'));
    const badFile = plain('git-bad-file');
    fs.writeFileSync(path.join(badFile, '.git'), 'not a pointer to anything\n');
    const goneFile = plain('git-gone-file');
    fs.writeFileSync(path.join(goneFile, '.git'), `gitdir: ${path.join(goneFile, 'nowhere')}\n`);
    const separate = plain('git-separate');
    git(separate, 'init', '-q', `--separate-git-dir=${path.join(tmp('git-separate-dir'), 'repo.git')}`);
    const main = folder('git-main');
    const linked = path.join(tmp('git-linked'), 'tree');
    git(main, 'worktree', 'add', '-q', linked);
    const cases = [['an empty .git folder', emptyDir], ['a .git file that names nothing', badFile], ['a .git file whose folder is gone', goneFile],
      ['a .git file of git init --separate-git-dir', separate], ['a linked work tree', linked], ['a folder inside a repository', path.join(main, 'sub')]];
    eq(cases.map(([what, d]) => [what, insideGitRepo(d, gitEnv)]), cases.map(([what, d]) => [what, gitSays(d)]),
      'each folder is in a repository exactly when git finds one for it, without running git');
    eq(cases.map(([, d]) => insideGitRepo(d, gitEnv)), [false, false, false, true, true, true], 'an empty .git folder and a broken .git file are not repositories');
    eq(cases.map(([, d]) => workTreeOf(d, gitEnv)), cases.map(([, d]) => topOf(d)), 'and the work tree it finds is the one git names, where undoing applies the patches');
    const ceiling = { GIT_CEILING_DIRECTORIES: main };
    eq([insideGitRepo(path.join(main, 'sub'), { ...gitEnv, ...ceiling }), gitSays(path.join(main, 'sub'), ceiling)], [false, false], 'git looks no higher than GIT_CEILING_DIRECTORIES');
    const conv = await engine.createSession(emptyDir, { model: 'codex/gpt-test' });
    eq(engine.rewindModes(conv.id), ['conversation'], 'a conversation in a folder with an empty .git folder rewinds its conversation alone');
    conv.dispose();
  });

  await section('undoing the files of the last turn, as the card under its edits does', async (engine) => {
    const ws = folder('undo-last');
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send(BIG_TURN);
    eq(readAll(ws), AFTER_BIG, 'the turn changed, added, removed and moved files');
    const live = evs.filter((e) => e.type === 'other' && e.kind === 'turn/diff/updated').pop() || {};
    const turnId = evs.filter((e) => e.type === 'turnStart').pop().turnId;
    eq([live.id, live.turnId], [`diff:${turnId}`, turnId], 'the row of the files a turn changed names its turn');
    const message = `u-${turnId}`;
    const check = await engine.rewindCheck(conv.id, message, { mode: 'code', scope: 'turn' });
    eq([check.ok, check.why, check.files.map((f) => f.file)], [true, '', ['a.txt', 'new.txt', 'c.txt', 'sub/d.txt', 'sub/e.txt']], 'checking first says the files can be put back, and which');
    eq(readAll(ws), AFTER_BIG, 'checking changes nothing');
    const staged = await engine.rewindStage(conv.id, message, { mode: 'code', scope: 'turn' });
    eq(readAll(ws), ORIGINAL, 'staging puts every file back as it was before the turn, the moved one under its old name');
    eq(git(ws, 'status', '--porcelain'), '', 'and git finds nothing changed');
    eq([staged.messageId, staged.tracked, staged.files.map((f) => [f.file, f.status, f.additions, f.deletions])],
      [message, true, [['a.txt', 'modified', 2, 2], ['new.txt', 'deleted', 0, 2], ['c.txt', 'added', 2, 0], ['sub/d.txt', 'added', 1, 1], ['sub/e.txt', 'deleted', 0, 0]]],
      'it says what it did to each file: brought back, removed or changed back, with the lines it added and removed');
    const a = staged.files.find((f) => f.file === 'a.txt').patch;
    eq([a.includes('--- a/a.txt\n+++ b/a.txt\n@@ -2,2 +2,2 @@\n TWO\n-THREE\n+three'), a.includes('@@ -1,3 +1,3 @@\n one\n-TWO\n+two\n three')], [true, true],
      'and each file\'s patch is the one undoing applied, newest change first');
    eq(staged.files.find((f) => f.file === 'sub/d.txt').patch, 'diff --git a/sub/e.txt b/sub/d.txt\n--- a/sub/e.txt\n+++ b/sub/d.txt\n@@ -1 +1 @@\n-DEE\n+dee\n',
      'a moved file\'s patch moves it back, without the note of its new path Codex writes after the hunks');
    await engine.rewindCommit(conv.id);
    eq([sent('thread/revert').length, (await conv.history()).filter((e) => e.type === 'userMessage').length, readAll(ws)], [0, 1, ORIGINAL],
      'committing keeps the files as they are and drops nothing from the conversation: Codex keeps no record of the undo, as with Codex\'s own panel');
    const replay = (await conv.history()).filter((e) => e.type === 'other' && e.kind === 'turn/diff/updated');
    eq(replay.map((e) => e.turnId), [turnId], 'the replayed row of the files a turn changed names its turn too');
    const again = await engine.rewindStage(conv.id, turnId, { mode: 'code', scope: 'turn', reapply: true });
    await engine.rewindCommit(conv.id);
    eq([readAll(ws), again.files.map((f) => [f.file, f.status])], [AFTER_BIG, [['a.txt', 'modified'], ['new.txt', 'added'], ['c.txt', 'deleted'], ['sub/d.txt', 'deleted'], ['sub/e.txt', 'added']]],
      'the card\'s Reapply, by the turn\'s id, applies the turn\'s changes again and says what it did to each file');
    const twice = await refusalOf(engine.rewindStage(conv.id, turnId, { mode: 'code', scope: 'turn', reapply: true }));
    eq([twice && twice.message, twice && twice.detail && twice.detail.split('\n')[0]], ['No changes reapplied', 'There were issues reapplying some files'],
      'applying them again once more is refused in the words of Codex\'s panel for reapplying');
    const both = await refusalOf(engine.rewindStage(conv.id, turnId, { mode: 'both', reapply: true }));
    eq(both && both.code, 'unsupported', 'only the files are applied again');
    conv.dispose();
  });

  await section('clearing a staged rewind applies the files again', async (engine) => {
    const ws = folder('undo-clear');
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send(BIG_TURN);
    const turnId = evs.filter((e) => e.type === 'turnStart').pop().turnId;
    await engine.rewindStage(conv.id, `u-${turnId}`, { mode: 'code', scope: 'turn' });
    const twice = await refusalOf(engine.rewindStage(conv.id, `u-${turnId}`, { mode: 'code' }));
    eq(twice && twice.message, 'Another rewind of this conversation is waiting to be committed or cleared.', 'a second rewind waits for the first to be committed or cleared');
    await engine.rewindClear(conv.id);
    eq(readAll(ws), AFTER_BIG, 'clearing puts the turn\'s changes back on the files');
    const gone = await refusalOf(engine.rewindCommit(conv.id));
    eq(gone && gone.message, 'No rewind is staged for this conversation.', 'and leaves nothing staged');
    conv.dispose();
  });

  await section('from one turn on, and that turn alone', async (engine) => {
    const ws = folder('undo-range');
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send(BIG_TURN);
    await conv.send('just talk');
    await conv.send(LATER_TURN);
    const turns = evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId);
    const first = `u-${turns[0]}`;
    await engine.rewindStage(conv.id, first, { mode: 'code', scope: 'turn' });
    eq(readAll(ws), { 'a.txt': ORIGINAL['a.txt'], 'b.txt': 'bee\n', 'c.txt': ORIGINAL['c.txt'], 'sub/d.txt': ORIGINAL['sub/d.txt'] }, 'the card\'s Undo under an earlier turn takes back that turn alone');
    await engine.rewindClear(conv.id);
    await engine.rewindStage(conv.id, first, { mode: 'code' });
    eq(readAll(ws), ORIGINAL, 'rewinding the code to before a message takes back that turn and every later one');
    await engine.rewindCommit(conv.id);
    eq([sent('thread/revert').length, users(await conv.history()).length], [0, 3], 'without touching the conversation');
    conv.dispose();
  });

  await section('the code and the conversation together', async (engine) => {
    const ws = folder('undo-both');
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send('first');
    await conv.send(BIG_TURN);
    await conv.send(LATER_TURN);
    const turns = evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId);
    const staged = await engine.rewindStage(conv.id, `u-${turns[1]}`, { mode: 'both' });
    eq([readAll(ws), sent('thread/revert').length, staged.files.length], [ORIGINAL, 0, 6], 'staging puts the files back and leaves the conversation until commit');
    await engine.rewindCommit(conv.id);
    eq(sent('thread/revert').pop(), { threadId: conv.id, beforeTurnId: turns[1] }, 'committing has Codex drop that message\'s turn and every later one');
    eq(users(await conv.history()).map((e) => e.text), ['first'], 'and the conversation read again ends before it');
    const plain = await engine.rewindStage(conv.id, `u-${turns[0]}`);
    eq([plain.tracked, plain.files], [false, []], 'without a mode it rewinds the conversation alone, as before');
    await engine.rewindClear(conv.id);
    conv.dispose();
  });

  await section('git refuses: the file was changed again since', async (engine) => {
    const ws = folder('undo-conflict');
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send(edit({ batches: [[{ path: 'a.txt', kind: 'update', diff: '@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n', content: 'one\nTWO\nthree\n' }]] }));
    const turnId = evs.filter((e) => e.type === 'turnStart').pop().turnId;
    fs.writeFileSync(path.join(ws, 'a.txt'), 'one\nTWO, and more\nthree\n');
    const err = await refusalOf(engine.rewindStage(conv.id, `u-${turnId}`, { mode: 'code', scope: 'turn' }));
    eq([err && err.code, err && err.message, err && err.detail], ['rewindFailed', 'No changes reverted', 'There were issues reverting some files\n\nSkipped (1):\n  a.txt'],
      'a line changed again after the turn is refused in the words of Codex\'s panel, naming the file git skipped');
    eq([err && err.result && err.result.status, err && err.result && err.result.skippedPaths], ['error', ['a.txt']], 'with git\'s answer');
    eq(fs.readFileSync(path.join(ws, 'a.txt'), 'utf8'), 'one\nTWO, and more\nthree\n', 'and the file is left as the user changed it');
    const again = await engine.rewindStage(conv.id, `u-${turnId}`);
    eq(again.tracked, false, 'nothing stays staged, so the conversation can still be rewound');
    await engine.rewindClear(conv.id);
    conv.dispose();
  });

  await section('a later patch of the turn put back first and then applied again when an earlier one fails', async (engine) => {
    const ws = folder('undo-atomic');
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send(edit({ batches: [
      [{ path: 'a.txt', kind: 'update', diff: '@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n', content: 'one\nTWO\nthree\n' }],
      [{ path: 'sub/d.txt', kind: 'update', diff: '@@ -1 +1 @@\n-dee\n+DEE\n', content: 'DEE\n' }],
    ] }));
    const turnId = evs.filter((e) => e.type === 'turnStart').pop().turnId;
    fs.writeFileSync(path.join(ws, 'a.txt'), 'changed by hand\n');
    const err = await refusalOf(engine.rewindStage(conv.id, `u-${turnId}`, { mode: 'code', scope: 'turn' }));
    eq([err && err.message, fs.readFileSync(path.join(ws, 'sub', 'd.txt'), 'utf8')], ['No changes reverted', 'DEE\n'],
      'the last patch, put back before the first one failed, is applied again: the files stay as they were');
    conv.dispose();
  });

  await section('a folder outside git', async (engine) => {
    const ws = folder('undo-plain', false);
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send(BIG_TURN);
    const message = `u-${evs.filter((e) => e.type === 'turnStart').pop().turnId}`;
    eq(await engine.rewindCheck(conv.id, message, { mode: 'code' }), { ok: false, why: 'notGitRepo', files: [] }, 'checking says its files cannot be put back outside git');
    const err = await refusalOf(engine.rewindStage(conv.id, message, { mode: 'code' }));
    eq([err && err.code, err && err.message, err && err.detail], ['rewindFailed', 'Undo requires a Git repository', 'This action only works when running in a Git repository.'],
      'staging is refused in the words of Codex\'s panel');
    eq(readAll(ws), AFTER_BIG, 'and touches nothing');
    conv.dispose();
  });

  await section('a file outside the repository, a running turn, a fork with the files', async (engine) => {
    const ws = folder('undo-edges');
    const conv = await engine.createSession(ws, { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    const outsideName = `../${path.basename(tmp('undo-outside'))}/x.txt`;
    await conv.send(edit({ batches: [[{ path: outsideName, kind: 'add', content: 'x\n' }]] }));
    const message = `u-${evs.filter((e) => e.type === 'turnStart').pop().turnId}`;
    eq((await engine.rewindCheck(conv.id, message, { mode: 'code' })).why, 'outsideRepo', 'a turn that changed a file outside the repository cannot be undone');
    const err = await refusalOf(engine.rewindStage(conv.id, message, { mode: 'code' }));
    eq([err && err.message, err && err.why], ['Failed to revert changes', 'outsideRepo'], 'and staging it is refused');
    const fork = await refusalOf(engine.forkBefore(conv.id, message, { code: true }));
    eq(fork && fork.code, 'unsupported', 'a fork does not put the files back: it would change the folder its source works in');
    const holding = conv.send('hold');
    await until(() => conv.status === 'working');
    eq((await engine.rewindCheck(conv.id, message, { mode: 'code' })).why, 'running', 'while a turn runs the files of that turn and later ones are not put back');
    const busy = await refusalOf(engine.rewindStage(conv.id, message, { mode: 'code' }));
    eq(busy && busy.message, 'Stop the turn or wait for it to end before rewinding.', 'staging is refused then');
    const card = await engine.rewindCheck(conv.id, message, { mode: 'code', scope: 'turn' });
    const cardStage = await refusalOf(engine.rewindStage(conv.id, message, { mode: 'code', scope: 'turn' }));
    eq([card.why, cardStage && cardStage.message, cardStage && cardStage.why], ['outsideRepo', 'Failed to revert changes', 'outsideRepo'],
      'the Undo of one turn\'s card is judged as it would be with no turn running, as Codex\'s card is: here refused only for the file outside the repository');
    conv.abort();
    await holding;
    conv.dispose();
  });

  /* The router passes the options on, and asks each engine for its modes. */
  {
    const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
    const calls = [];
    const engines = {
      opencode: { label: 'OpenCode', canRewind: () => true, async rewindStage(...a) { calls.push(['opencode', ...a]); return {}; }, async listSessions() { return []; } },
      codex: { label: 'Codex', owns: (id) => id.startsWith('cx-'), canRewind: () => true, rewindModes: () => ['both', 'code', 'conversation'],
        async rewindStage(...a) { calls.push(['codex', ...a]); return {}; }, async rewindCheck(...a) { calls.push(['check', ...a]); return { ok: true }; },
        async forkBefore(...a) { calls.push(['fork', ...a]); return { id: 'cx-2' }; }, async listSessions() { return []; } },
    };
    const b = createBackend({ engines: { opencode: {}, codex: {} }, loadEngine: (id) => ({ createEngine: () => engines[id] }) });
    await b.rewindStage('cx-1', 'm1', { mode: 'code', scope: 'turn' });
    await b.rewindStage('oc-1', 'm2');
    await b.rewindCheck('cx-1', 'm1', { mode: 'both' });
    await b.forkBefore('cx-1', 'm1', { code: true });
    eq(calls, [['codex', 'cx-1', 'm1', { mode: 'code', scope: 'turn' }], ['opencode', 'oc-1', 'm2'], ['check', 'cx-1', 'm1', { mode: 'both' }], ['fork', 'cx-1', 'm1', { code: true }]],
      'the router passes a rewind\'s and a fork\'s options on to the engine, and none when none are given');
    eq([await b.rewindModes('cx-1'), await b.rewindModes('oc-1')], [['both', 'conversation', 'code'], ['conversation']],
      'and gives each engine\'s modes in the contract\'s order, the conversation alone from one that can rewind without saying');
  }
};
