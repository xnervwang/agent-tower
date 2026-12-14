// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a rewind can take back (src/engines/contract.js rewindModes) on its way from an engine to the page: the words
 * of the confirmations (src/host/rewind.js), the router's answer for an engine with rewindModes() and for one without,
 * the options it passes on, OpenCode's engine, the chat's backend, and the chat panel's offers and messages.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const rewinding = require('../../src/host/rewind');
const { createBackend: createChatBackend } = require('../../src/host/backend');
const { createBackend: createRouter, rewindModesOf } = require('../../../src/engines/index');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const FILES = [{ file: '/work/p/src/a.js', status: 'modified', additions: 3, deletions: 1 }, { file: 'notes.txt', status: 'added', additions: 0, deletions: 2 }];

test('the choices are Claude Code\'s, in its order, and say whether the conversation forks or loses its later messages', () => {
  assert.deepEqual(rewinding.choicesOf(['code', 'conversation', 'both']).map((c) => [c.mode, c.label, c.description]), [
    ['both', 'Code and conversation', 'This message and the later ones will be removed.'],
    ['conversation', 'Conversation only', 'This message and the later ones will be removed. The code will be unchanged.'],
    ['code', 'Code only', 'The conversation will be unchanged.'],
  ]);
  assert.deepEqual(rewinding.choicesOf(['both', 'conversation'], { forks: true }).map((c) => c.description),
    ['The session will be forked.', 'The session will be forked. The code will be unchanged.']);
  assert.deepEqual(rewinding.choicesOf(['other']), []);
  assert.deepEqual(rewindModesOf(['code', 'x', 'both', 'both', 7]), ['both', 'code'], 'the router keeps the known modes once, in that order');
});

test('the confirmation with a choice lists the files the code choices put back, and leaves those out when there are none or the check failed', () => {
  const all = rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged: { tracked: true, files: FILES }, cwd: '/work/p', subject: 'Add the export' });
  assert.equal(all.message, 'Rewind');
  assert.deepEqual(all.buttons, [{ mode: 'both', label: 'Code and conversation' }, { mode: 'conversation', label: 'Conversation only' }, { mode: 'code', label: 'Code only' }]);
  assert.deepEqual(all.detail.split('\n'), [
    'Add the export', '',
    'Code and conversation: This message and the later ones will be removed.',
    'Conversation only: This message and the later ones will be removed. The code will be unchanged.',
    'Code only: The conversation will be unchanged.', '',
    '3 lines will be removed and 3 lines will be added across 2 files:', '  src/a.js', '  notes.txt',
    'These files are replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.',
  ]);
  const none = rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged: { tracked: true, files: [] } });
  assert.deepEqual(none.buttons.map((b) => b.mode), ['conversation'], 'no file to put back: only the conversation');
  const untracked = rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged: { tracked: false, files: FILES } });
  assert.deepEqual(untracked.buttons.map((b) => b.mode), ['conversation']);
  const failed = rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged: null, error: 'Couldn’t check the code changes: busy' });
  assert.deepEqual(failed.buttons.map((b) => b.mode), ['conversation']);
  assert.match(failed.detail, /Couldn’t check the code changes: busy/);
  assert.deepEqual(rewinding.choiceConfirmation({ modes: ['code'], staged: null }).buttons, [], 'nothing to offer when only code was possible');
});

test('Rewind code to here and Fork session and rewind code say what goes back, and offer nothing to confirm when nothing would', () => {
  const code = rewinding.codeConfirmation({ tracked: true, files: [FILES[0]] }, { cwd: '/work/p' });
  assert.deepEqual([code.message, code.button], ['Rewind code', 'Rewind']);
  assert.deepEqual(code.detail.split('\n'), ['1 line will be removed and 3 lines will be added across 1 file:', '  src/a.js',
    'This file is replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.']);
  const nothing = rewinding.codeConfirmation({ tracked: true, files: [] });
  assert.deepEqual([nothing.button, nothing.detail], ['', 'No edits can be undone from here.\nChanges by commands and agents aren’t undone.']);
  const fork = rewinding.codeConfirmation({ tracked: true, files: [] }, { fork: true });
  assert.deepEqual([fork.message, fork.button, fork.detail.split('\n')[0]], ['Fork and rewind', 'Fork and rewind', 'A new forked session will be created after rewinding.'],
    'a fork is still made with no file to put back');
  assert.equal(rewinding.codeConfirmation({ tracked: false, files: FILES }).button, '', 'nothing when the engine keeps no copies of the files');
  assert.equal(rewinding.CHECKING, 'Checking code changes\u2026');
});

/* A staging as Claude Code's engine answers it: its totals, the modes commit can take, and files it leaves alone. */
const CLAUDE_STAGED = {
  messageId: 'u2', tracked: true, insertions: 4, deletions: 2, modes: ['both', 'code', 'conversation'],
  files: [{ file: 'notes.txt', status: 'modified', additions: 1, deletions: 1, patch: '' }, { file: 'extra.txt', status: 'deleted', additions: 0, deletions: 1, patch: '' },
    { file: 'link.txt', status: 'skipped', additions: 0, deletions: 0, patch: '' }, { file: 'gone.bin', status: 'unknown', additions: 9, deletions: 9, patch: '' }],
};

test('a staging of Claude Code\'s engine: its totals, files left alone said as such, the choices its modes allow, and its reason when it has no copy', () => {
  assert.deepEqual(rewinding.fileLines(CLAUDE_STAGED, '/w'), [
    '2 lines will be removed and 4 lines will be added across 4 files:', '  notes.txt', '  extra.txt', '  link.txt (left as it is)', '  gone.bin (cannot be restored)',
    'These files are replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.',
  ], 'the engine\'s totals, not the files\' lines added up');
  const { insertions, deletions, ...noTotals } = CLAUDE_STAGED;
  assert.match(rewinding.fileLines(noTotals)[0], /^2 lines will be removed and 1 line will be added across 4 files:$/, 'without totals, those of the files it changes');
  assert.deepEqual([rewinding.STATUS.skipped, rewinding.STATUS.unknown], ['left as it is', 'cannot be restored']);
  const all = rewinding.choiceConfirmation({ modes: ['both', 'code', 'conversation'], staged: CLAUDE_STAGED });
  assert.deepEqual(all.buttons.map((b) => b.mode), ['both', 'conversation', 'code']);
  /* No checkpoint: the program's reason, and the conversation alone. */
  const none = { messageId: 'u2', tracked: false, files: [], insertions: 0, deletions: 0, modes: ['conversation'], error: 'No file checkpoint found for this message.' };
  const alone = rewinding.choiceConfirmation({ modes: ['both', 'code', 'conversation'], staged: none });
  assert.deepEqual([alone.buttons.map((b) => b.mode), alone.detail.split('\n')],
    [['conversation'], ['Conversation only: This message and the later ones will be removed. The code will be unchanged.', '', 'No file checkpoint found for this message.']]);
  const code = rewinding.codeConfirmation(none);
  assert.deepEqual([code.button, code.detail.split('\n')[0]], ['', 'No file checkpoint found for this message.']);
  /* Files listed but no mode that puts them back: nothing to confirm for Rewind code to here. */
  assert.equal(rewinding.codeConfirmation({ ...CLAUDE_STAGED, modes: ['conversation'] }).button, '');
  assert.equal(rewinding.codeConfirmation(CLAUDE_STAGED).button, 'Rewind');
  /* A failed staging is said in the engine's own words. */
  const failed = rewinding.choiceConfirmation({ modes: ['both', 'code', 'conversation'], staged: null, error: 'Couldn\u2019t rewind code: The program stopped.' });
  assert.deepEqual(failed.detail.split('\n').slice(-1), ['Couldn\u2019t rewind code: The program stopped.']);
});

/* An engine for the router with the calls a rewind uses, recording them. */
function fakeEngine(id, calls, extra = {}) {
  return {
    id, label: id, listSessions: async () => [{ id: `${id}-1`, title: '', cwd: '/w', status: 'idle' }], owns: (x) => x.startsWith(`${id}-`),
    canRewind: () => true, canForkBefore: () => true,
    rewindStage: async (...a) => { calls.push(['rewindStage', ...a]); return { messageId: a[1], tracked: true, files: [] }; },
    rewindCommit: async (...a) => { calls.push(['rewindCommit', ...a]); return extra.commit; },
    rewindClear: async (...a) => { calls.push(['rewindClear', ...a]); },
    forkBefore: async (...a) => { calls.push(['forkBefore', ...a]); return { id: `${id}-9`, cwd: '/w' }; },
    dispose: async () => {},
    ...extra.own,
  };
}

test('the router: an engine\'s rewindModes(), or the conversation alone from one that can rewind without saying, and the options passed on as given', async () => {
  const calls = [];
  const router = createRouter({
    engines: { opencode: {}, claude: {}, codex: {} },
    loadEngine: (id) => ({ createEngine: () => fakeEngine(id, calls, id === 'claude' ? { own: { rewindModes: async () => ['code', 'both', 'conversation', 'x'] }, commit: { id: 'claude-5', cwd: '/w' } }
      : id === 'codex' ? { own: { canRewind: () => false } } : {}) }),
  });
  await router.listSessions();
  assert.deepEqual(await router.rewindModes('claude-1'), ['both', 'conversation', 'code']);
  assert.deepEqual(await router.rewindModes('opencode-1'), ['conversation'], 'an engine without rewindModes() that can rewind');
  assert.deepEqual(await router.rewindModes('codex-1'), [], 'one that cannot');
  await router.rewindStage('claude-1', 'm1', { mode: 'code', turnId: 't1' });
  await router.rewindStage('opencode-1', 'm2');
  await router.forkBefore('claude-1', 'm1', { code: true });
  await router.forkBefore('opencode-1', 'm2');
  assert.deepEqual(calls, [['rewindStage', 'claude-1', 'm1', { mode: 'code', turnId: 't1' }], ['rewindStage', 'opencode-1', 'm2'],
    ['forkBefore', 'claude-1', 'm1', { code: true }], ['forkBefore', 'opencode-1', 'm2']]);
  assert.deepEqual(await router.rewindCommit('claude-1'), { id: 'claude-5', cwd: '/w', engine: 'claude' });
  await router.rewindCommit('claude-1', { mode: 'conversation' });
  assert.deepEqual(calls.slice(-2), [['rewindCommit', 'claude-1'], ['rewindCommit', 'claude-1', { mode: 'conversation' }]], 'the mode a commit names is passed on');
  assert.equal(router.engineOf('claude-5'), 'claude', 'the conversation a commit goes on in is the same engine\'s');
  assert.equal(await router.rewindCommit('opencode-1'), undefined);
});

test('OpenCode\'s engine: both together where it can rewind, staged files already back, and the other two refused; a module that says its own is taken at its word', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-rewind-oc-'));
  t.after(() => { fs.rmSync(dir, { recursive: true, force: true }); delete process.env.AGENT_TOWER_CHAT_TEST_BACKEND; });
  const write = (name, own) => {
    const file = path.join(dir, `${name}.js`);
    fs.writeFileSync(file, `'use strict';\nconst calls = [];\nmodule.exports = { calls, createOpenCode: () => ({
      canRewind: () => true,
      rewindStage: async (...a) => { calls.push(a); return { messageId: a[1], tracked: a[1] !== 'untracked', files: [] }; },
      ${own ? "rewindModes: () => ['conversation', 'code']," : ''}
    }) };\n`);
    return file;
  };
  const load = (file) => {
    process.env.AGENT_TOWER_CHAT_TEST_BACKEND = file;
    delete require.cache[require.resolve('../../../src/engines/opencode')];
    return { engine: require('../../../src/engines/opencode').createEngine({}), calls: require(file).calls };
  };
  const plain = load(write('plain', false));
  assert.deepEqual(plain.engine.rewindModes('s'), ['both']);
  assert.deepEqual(await plain.engine.rewindStage('s', 'm1', { mode: 'both' }), { messageId: 'm1', tracked: true, files: [], restored: true });
  assert.deepEqual(await plain.engine.rewindStage('s', 'untracked'), { messageId: 'untracked', tracked: false, files: [], restored: false }, 'outside git nothing was restored');
  await assert.rejects(plain.engine.rewindStage('s', 'm1', { mode: 'code' }), (e) => e.code === 'unsupported' && /cannot rewind the code alone/.test(e.message));
  assert.deepEqual(plain.calls, [['s', 'm1'], ['s', 'untracked']], 'OpenCode gets no mode');
  const own = load(write('own', true));
  assert.deepEqual(own.engine.rewindModes('s'), ['conversation', 'code']);
  await own.engine.rewindStage('s', 'm1', { mode: 'code' });
  assert.deepEqual(own.calls, [['s', 'm1', { mode: 'code' }]]);
});

test('the chat\'s backend: the router\'s modes, what canRewind() implies without the call, and none when it fails', async () => {
  const withModes = createChatBackend({ load: () => ({ createBackend: () => ({ rewindModes: async (id) => (id === 'bad' ? Promise.reject(new Error('gone')) : ['both']) }) }) });
  assert.deepEqual(await withModes.rewindModes('a'), ['both']);
  assert.deepEqual(await withModes.rewindModes('bad'), []);
  const older = createChatBackend({ load: () => ({ createBackend: () => ({ canRewind: (id) => id === 'yes' }) }) });
  assert.deepEqual([await older.rewindModes('yes'), await older.rewindModes('no')], [['conversation'], []]);
  const passed = [];
  const b = createChatBackend({ load: () => ({ createBackend: () => ({ rewindStage: async (...a) => { passed.push(a); }, rewindCommit: async (...a) => { passed.push(a); },
    forkBefore: async (...a) => { passed.push(a); return { id: 'f' }; } }) }) });
  await b.rewindStage('s', 'm', { mode: 'code' });
  await b.rewindStage('s', 'm');
  await b.forkBefore('s', 'm', { code: true });
  await b.forkBefore('s', 'm');
  await b.rewindCommit('s', { mode: 'code' });
  await b.rewindCommit('s');
  assert.deepEqual(passed, [['s', 'm', { mode: 'code' }], ['s', 'm'], ['s', 'm', { code: true }], ['s', 'm'], ['s', { mode: 'code' }], ['s']]);
});

function panelSetup(extra = {}, engine = 'claude') {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, ...extra });
  return { vscode, panel, conversation, chat };
}
const capsOf = (panel) => panel.posted.filter((m) => m.type === 'caps').pop();

test('the panel offers code rewinds once the engine has \'code\': in a message\'s menu for Claude Code, as Undo on a change card for Codex', async () => {
  const asked = [];
  const forks = [];
  const { panel, chat, conversation } = panelSetup({ rewind: (target, how) => { asked.push([target.ordinal, how]); return true; }, forkFrom: (target) => { forks.push(target); } });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual([capsOf(panel).rewindModes, capsOf(panel).codeRewind], [[], ''], 'nothing until the engine says');
  chat.setRewindModes(['code', 'both', 'conversation', 'nope']);
  assert.deepEqual([capsOf(panel).rewindModes, capsOf(panel).codeRewind], [['both', 'conversation', 'code'], 'menu']);
  conversation.emit({ type: 'turnStart', turnId: 't1', at: 10 });
  conversation.emit({ type: 'userMessage', text: 'first', at: 10, messageId: 'u1' });
  conversation.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  const first = chat.state.items.find((i) => i.kind === 'user');
  panel.fromPage({ type: 'rewind', itemId: first.id, mode: 'code' });
  panel.fromPage({ type: 'rewind', itemId: first.id });
  panel.fromPage({ type: 'forkFrom', itemId: first.id, code: true });
  await settle(5);
  assert.deepEqual(asked, [[0, { mode: 'code' }], [0, undefined]]);
  assert.equal(forks[0].code, true);
  chat.setRewindModes(['conversation']);
  assert.equal(capsOf(panel).codeRewind, '');
  panel.fromPage({ type: 'rewind', itemId: first.id, mode: 'code' });
  panel.fromPage({ type: 'forkFrom', itemId: first.id, code: true });
  await settle(5);
  assert.deepEqual(asked[2], [0, undefined], "a page asking for 'code' the engine no longer offers gets the rewind it has");
  assert.equal(forks[1].code, undefined);
  chat.dispose();
  const cx = panelSetup({ rewind: () => true }, 'codex');
  cx.panel.fromPage({ type: 'ready' });
  await settle();
  cx.chat.setRewindModes(['conversation', 'code']);
  assert.equal(capsOf(cx.panel).codeRewind, 'undo');
  cx.chat.dispose();
  const none = panelSetup({}, 'claude');
  none.panel.fromPage({ type: 'ready' });
  await settle();
  none.chat.setRewindModes(['code']);
  assert.deepEqual([capsOf(none.panel).rewindModes, capsOf(none.panel).codeRewind], [[], ''], 'no rewinder, no offers');
  none.chat.dispose();
});

test('Undo on a change card rewinds the code of its turn, named by its user message, and tells the page; not while a turn runs', async () => {
  const asked = [];
  let answer = true;
  const { panel, chat, conversation, vscode } = panelSetup({ rewind: (target, how) => { asked.push([target, how]); if (answer instanceof Error) throw answer; return answer; } }, 'codex');
  panel.fromPage({ type: 'ready' });
  await settle();
  chat.setRewindModes(['conversation', 'code']);
  conversation.emit({ type: 'turnStart', turnId: 'turn-a', at: 10 });
  conversation.emit({ type: 'userMessage', text: 'edit it', at: 10, messageId: 'u-a' });
  conversation.emit({ type: 'other', kind: 'turn/diff/updated', id: 'diff-a', title: 'Changes', detail: { files: [{ path: '/w/a.js', added: 1, removed: 0 }] }, at: 11 });
  conversation.emit({ type: 'turnEnd', turnId: 'turn-a', reason: 'endTurn', at: 20 });
  const card = chat.state.items.find((i) => i.kind === 'other');
  assert.ok(card && card.turn, 'the change card belongs to its turn');
  panel.fromPage({ type: 'undoTurn', itemId: card.id });
  await settle(10);
  assert.deepEqual(asked.map(([t, how]) => [t.messageId, t.text, how]), [['u-a', 'edit it', { mode: 'code', turnId: card.turn, undo: true }]]);
  const undone = () => { const m = panel.posted.filter((x) => x.type === 'undone').pop(); return m && { itemId: m.itemId, ok: m.ok }; };
  assert.deepEqual(undone(), { itemId: card.id, ok: true });
  answer = new Error('Undo requires a Git repository. This action only works when running in a Git repository.');
  panel.fromPage({ type: 'undoTurn', itemId: card.id });
  await settle(10);
  assert.deepEqual(undone(), { itemId: card.id, ok: false });
  assert.match(vscode.rec.errors.pop(), /Undo requires a Git repository/);
  panel.fromPage({ type: 'undoTurn', itemId: 'i999' });
  conversation.emit({ type: 'turnStart', turnId: 'turn-b', at: 30 });
  panel.fromPage({ type: 'undoTurn', itemId: card.id });
  await settle(10);
  assert.equal(asked.length, 2, 'no rewind for an unknown card, nor while a turn runs');
  assert.match(vscode.rec.errors.pop(), /before undoing its changes/);
  chat.dispose();
});
