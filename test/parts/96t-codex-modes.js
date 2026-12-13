// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The modes and per-turn settings of a Codex conversation, against the stand-in app-server with
 * test/fake-codex/modes.js: the context window the meter and the information box give, the approval modes and the
 * sandbox a conversation opened again runs with, plan mode, the IDE's context with a message, and forking or rolling
 * back from a turn.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'modes.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-modes-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-modes-state'), 'state.json');
  const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  /* Each part starts with a stand-in that keeps nothing: every stand-in numbers its threads from the same start. */
  const section = async (name, fn) => { fs.writeFileSync(state, '{}'); try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const engineWith = (opts = {}) => createEngine({ storageDir: opts.storageDir, codexSettings: opts.settings ? () => opts.settings : undefined,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state, ...(opts.env || {}) } }],
    env: process.env });
  const row = (rows, label) => (rows.find((r) => r.label === label) || {}).value;

  await section('the context window', async () => {
    const storageDir = tmp('codex-modes-storage');
    /* Codex reports 95% of the window it is given, here 600,000. */
    const settings = { contextWindow: { 'gpt-test': 600000 } };
    let engine = engineWith({ storageDir, settings });
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      await conv.send('count');
      eq(row(await conv.info(), 'Context'), '1,200 of 570,000 (0%), compacts at 540,000', 'the box gives the window of the model call Codex reported');
      conv.dispose();
    } finally { await engine.dispose(); }

    /* Opened again in another window: Codex sends the count of the conversation's last run as it loads it. */
    fs.writeFileSync(state, JSON.stringify({ [id]: { last: 400000, turns: [] } }));
    engine = engineWith({ storageDir, settings });
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = watch(conv);
      await until(() => evs.some((e) => e.type === 'usage'));
      const u = evs.find((e) => e.type === 'usage') || {};
      eq([u.contextUsed, u.contextWindow, u.compactAt], [250, 570000, 540000],
        'the count Codex sends as it loads the conversation keeps its context in use, with the window Codex works with now rather than the last run\'s');
      eq(row(await conv.info(), 'Context'), '250 of 570,000 (0%), compacts at 540,000', 'and the box says the same window');
      const m = (await engine.listModels()).find((x) => x.id === 'codex/gpt-test');
      eq(m && m.contextWindow, 570000, 'the model list gives the window Codex was seen working with for the model, opened with the window set for it');
      conv.dispose();
    } finally { await engine.dispose(); }
    eq(JSON.parse(fs.readFileSync(path.join(storageDir, 'codex-windows.json'), 'utf8')), { 'gpt-test|600000': 570000 },
      'the window seen for each model and the model_context_window given is kept in the engine\'s storage folder');

    /* Nothing seen for the model as it is opened now (another window set for it): the last run's window, said so. */
    engine = engineWith({ storageDir, settings: { contextWindow: { 'gpt-test': 700000 } } });
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = watch(conv);
      await until(() => evs.some((e) => e.type === 'usage'));
      const u = evs.find((e) => e.type === 'usage') || {};
      eq([u.contextUsed, u.contextWindow, u.compactAt], [250, undefined, undefined], 'a window not known yet is not given at all');
      eq(row(await conv.info(), 'Context'), '250 of 400,000 (0%), as of its last turn, compacts at 378,947', 'the box gives the last run\'s window, saying it is that');
      const m = (await engine.listModels()).find((x) => x.id === 'codex/gpt-test');
      eq(m && m.contextWindow, 0, 'nor does the model list');
      await conv.send('count');
      eq(row(await conv.info(), 'Context'), '1,200 of 665,000 (0%), compacts at 630,000', 'until Codex reports the window in a model call');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  const turnIds = (evs) => evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId);
  const stateOf = (id) => (JSON.parse(fs.readFileSync(state, 'utf8'))[id] || {});
  const turnsOf = (id) => (stateOf(id).turns || []).map((x) => x.id);
  const refusal = async (p) => { try { await p; return null; } catch (e) { return e.message; } };

  await section('forking from a turn and rewinding', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send('count');
      await conv.send('count');
      const [a, b] = turnIds(evs);
      const one = await conv.forkThrough(a);
      const asked = sent('thread/fork').pop() || {};
      eq([asked.threadId, asked.lastTurnId, asked.beforeTurnId, asked.excludeTurns, asked.cwd], [conv.id, a, undefined, true, '/w'],
        'branching from a reply forks the conversation through that reply\'s turn, as Codex\'s panel does');
      eq([turnsOf(one.id), one.title, one.cwd], [[a], 'Fix the parser (2)', '/w'], 'the new conversation has the turns up to that one, and is named as Codex\'s panel names a fork');
      const two = await conv.forkThrough(b);
      eq([turnsOf(two.id), two.title], [[a, b], 'Fix the parser (3)'], 'a second fork takes the number after the highest of the family');
      eq(sent('thread/name/set').map((x) => x.name), ['Fix the parser (2)', 'Fix the parser (3)'], 'Codex keeps the names');

      const before = await engine.forkBefore(conv.id, `u-${b}`);
      const last = sent('thread/fork').pop() || {};
      eq([last.beforeTurnId, last.lastTurnId, turnsOf(before.id), before.title], [b, undefined, [a], 'Fix the parser (4)'],
        'forking before a user message leaves out that message\'s turn and the later ones');
      eq(await refusal(engine.forkBefore(conv.id, 'u-none')), 'Codex has no turn that begins with that message.', 'a message Codex has no turn for is refused');

      eq(await engine.rewindStage(conv.id, `u-${b}`), { messageId: `u-${b}`, tracked: false, files: [] },
        'rewinding to before a message leaves the files as they are, as Codex does, and says so');
      eq(sent('thread/revert').length, 0, 'staging asks Codex nothing');
      await engine.rewindClear(conv.id);
      eq(await refusal(engine.rewindCommit(conv.id)), 'No rewind is staged for this conversation.', 'a cleared rewind cannot be committed');
      await engine.rewindStage(conv.id, `u-${b}`);
      await engine.rewindCommit(conv.id);
      eq([sent('thread/revert').pop(), turnsOf(conv.id)], [{ threadId: conv.id, beforeTurnId: b }, [a]], 'committing drops that message\'s turn and the later ones from the history');
      eq([engine.canForkBefore(), engine.canRewind()], [true, true], 'the engine says it can do both');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('undoing a turn\'s changes', async () => {
    const cp = require('child_process');
    if (cp.spawnSync('git', ['--version']).status !== 0) { bad('git is needed to check undoing a turn\'s changes'); return; }
    const repo = tmp('codex-modes-repo');
    cp.spawnSync('git', ['-c', 'init.defaultBranch=main', 'init', '-q'], { cwd: repo });
    const file = path.join(repo, 'a.txt');
    fs.writeFileSync(file, 'one\n');
    const engine = engineWith();
    try {
      const conv = await engine.createSession(repo, { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send(`change ${file}`);
      const [turn] = turnIds(evs);
      eq([fs.readFileSync(file, 'utf8'), fs.existsSync(`${file}.new`)], ['one\ntwo\n', true], 'the turn changed one file and added another');
      const undone = await conv.undoTurnChanges(turn);
      eq([undone.status, undone.applied, fs.readFileSync(file, 'utf8'), fs.existsSync(`${file}.new`)], ['success', ['a.txt.new', 'a.txt'], 'one\n', false],
        'Undo applies the turn\'s changes in reverse, the newest first, to the working tree');
      const again = await conv.reapplyTurnChanges(turn);
      eq([again.status, again.applied, fs.readFileSync(file, 'utf8'), fs.readFileSync(`${file}.new`, 'utf8')], ['success', ['a.txt', 'a.txt.new'], 'one\ntwo\n', 'new\n'],
        'Reapply applies them again');
      eq(turnsOf(conv.id), [turn], 'neither changes the conversation');
      fs.writeFileSync(file, 'one\nTWO\n');
      const clash = await conv.undoTurnChanges(turn);
      eq([clash.status, clash.applied, clash.conflicts, fs.existsSync(`${file}.new`), fs.readFileSync(file, 'utf8')], ['partial', ['a.txt.new'], ['a.txt'], false, 'one\nTWO\n'],
        'a file changed since stops it there: what was undone before stays undone, and the file that does not apply is named');
      eq(typeof clash.said === 'string' && clash.said.startsWith('Some of the changes were reverted'), true, 'with a sentence for the user');
      conv.dispose();
    } finally { await engine.dispose(); }

    fs.writeFileSync(state, '{}');
    const plain = tmp('codex-modes-plain');
    fs.writeFileSync(path.join(plain, 'a.txt'), 'one\n');
    const other = engineWith();
    try {
      const conv = await other.createSession(plain, { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send(`change ${path.join(plain, 'a.txt')}`);
      const r = await conv.undoTurnChanges(turnIds(evs)[0]);
      eq([r.status, r.said, fs.readFileSync(path.join(plain, 'a.txt'), 'utf8')], ['error', 'Undo needs the files to be in a Git repository.', 'one\ntwo\n'],
        'outside a Git repository nothing is undone, as in Codex\'s panel');
      eq((await conv.undoTurnChanges('no-such-turn')).said, 'Codex has no such turn in this conversation.', 'a turn Codex does not have is refused');
      conv.dispose();
    } finally { await other.dispose(); }
  });

  await section('the title of a fork', async () => {
    const { forkTitle } = require(path.join(dir, 'branching.js'));
    eq([forkTitle('Fix the parser'), forkTitle('Fix the parser (2)'), forkTitle('Fix the parser', ['Fix the parser (5)', 'Other (9)']), forkTitle(''), forkTitle('x'.repeat(70)).length,
      forkTitle('x'.repeat(70)).endsWith('… (2)')],
    ['Fix the parser (2)', 'Fix the parser (3)', 'Fix the parser (6)', '', 60, true],
    'a fork is "<title> (n)", n from 2 and after the highest of its family, at most 60 characters');
  });
};
