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
    ['The later messages stay in an archived copy.', 'The later messages stay in an archived copy. The code will be unchanged.']);
  assert.deepEqual(rewinding.choicesOf(['other']), []);
  assert.deepEqual(rewindModesOf(['code', 'x', 'both', 'both', 7]), ['both', 'code'], 'the router keeps the known modes once, in that order');
});

test('the confirmation with a choice lists the files the code choices put back, and leaves those out when there are none or the check failed', () => {
  const all = rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged: { tracked: true, files: FILES }, cwd: '/work/p', subject: 'Add the export' });
  assert.equal(all.message, 'Rewind');
  assert.deepEqual(all.buttons, [
    { mode: 'both', label: 'Code and conversation', description: 'This message and the later ones will be removed.' },
    { mode: 'conversation', label: 'Conversation only', description: 'This message and the later ones will be removed. The code will be unchanged.' },
    { mode: 'code', label: 'Code only', description: 'The conversation will be unchanged.' }]);
  assert.deepEqual(all.detail.split('\n'), [
    'Add the export', '',
    'Code and conversation: This message and the later ones will be removed.',
    'Conversation only: This message and the later ones will be removed. The code will be unchanged.',
    'Code only: The conversation will be unchanged.', '',
    '3 lines will be removed and 3 lines will be added across 2 files:', '  src/a.js', '  notes.txt',
    'These files are replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.',
  ]);
  /* A page that writes each choice's words under it has the detail without their lines (ChatPanel ask). */
  assert.deepEqual(rewinding.withoutChoices(all.detail, all.buttons).split('\n'), [
    'Add the export', '',
    '3 lines will be removed and 3 lines will be added across 2 files:', '  src/a.js', '  notes.txt',
    'These files are replaced or deleted, losing any later edits. Command and agent edits elsewhere stay.',
  ]);
  assert.equal(rewinding.withoutChoices('Code only: The conversation will be unchanged.\n\n1 line will be removed', [{ label: 'Code only' }]), '1 line will be removed',
    'no blank line is left at its start');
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
  /* As a page asks them, the Claude Code panel's new look (ChatPanel ask). */
  const forked = { ...CLAUDE_STAGED, forks: true };
  const page = rewinding.choicePage({ modes: ['both', 'conversation', 'code'], staged: forked, cwd: '/work/p' });
  assert.deepEqual([page.title, page.choices.map((c) => [c.label, c.code, c.picked]), page.buttons], ['Rewind',
    [['Code and conversation', true, true], ['Conversation only', false, false], ['Code only', true, false]], [{ label: 'Rewind' }]],
  'a list, Code and conversation picked, then Rewind');
  assert.match(page.detail, /^\d+ lines? will be removed and \d+ lines? will be added across/, 'the files under the list');
  assert.deepEqual(rewinding.choicePage({ modes: ['both', 'conversation', 'code'], staged: forked, first: true }).choices.map((c) => c.description),
    ['The session will be forked.', 'The session will be forked. The code will be unchanged.', 'The conversation will be unchanged.'], "the first message's words");
  const onlyPage = rewinding.choicePage({ modes: ['both', 'code', 'conversation'], staged: { ...none, forks: true } });
  assert.deepEqual([onlyPage.choices, onlyPage.detail, onlyPage.note, onlyPage.buttons], [[],
    'This rewinds only the conversation, not your files. It continues in this session. The later messages stay in an archived copy.',
    { kind: 'said', text: 'No file checkpoint found for this message.' }, [{ label: 'Rewind' }]], 'the conversation alone: no list, its sentence, the program in a grey box');
  assert.equal(rewinding.choicePage({ modes: ['both', 'code', 'conversation'], staged: { ...none, forks: true }, first: true }).detail,
    'This rewinds only the conversation, not your files. It continues in a new session.');
  /* A conversation that holds work goes on in a fork of itself and is left as it is. */
  assert.equal(rewinding.choicePage({ modes: ['both', 'code', 'conversation'], staged: { ...none, forks: true }, held: true }).detail,
    'This rewinds only the conversation, not your files. It continues in a fork of this session.');
  assert.deepEqual(rewinding.choicePage({ modes: ['both', 'conversation', 'code'], staged: forked, held: true }).choices.map((c) => c.description),
    ['The session will be forked.', 'The session will be forked. The code will be unchanged.', 'The conversation will be unchanged.'], 'and its choices say no archived copy');
  assert.match(rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged: forked, held: true }).detail, /^Conversation only: The session will be forked\. The code will be unchanged\.$/m,
    'in the modal too');
  assert.deepEqual(rewinding.codePage(none), { title: 'Rewind code', detail: '', note: { kind: 'error', text: 'No file checkpoint found for this message.' }, choices: [],
    buttons: [{ label: 'Rewind', disabled: true }] }, "a code rewind the program refuses: its words in a red box and Rewind greyed out, nothing added");
  assert.deepEqual(code.detail.split('\n'), ['No file checkpoint found for this message.'], 'and the modal says no more than the program does');
  assert.deepEqual(rewinding.codePage(CLAUDE_STAGED).buttons, [{ label: 'Rewind' }]);
  assert.equal(rewinding.codePage(CLAUDE_STAGED, { fork: true }).title, 'Fork and rewind');
});

test('files whose backup failed are said in the Claude Code panel\'s words before the counts, in each of the rewind\'s boxes', () => {
  const ONE = '1 file won’t be restored or deleted, because a backup failed.';
  const TWO = '2 files won’t be restored or deleted, because a backup failed.';
  assert.deepEqual([rewinding.backupLines({ skippedForFailedBackup: 1 }), rewinding.backupLines({ skippedForFailedBackup: 2 }), rewinding.backupLines({ skippedForFailedBackup: 0 }), rewinding.backupLines(null)],
    [[ONE], [TWO], [], []]);
  const staged = { ...CLAUDE_STAGED, skippedForFailedBackup: 2 };
  assert.deepEqual(rewinding.fileLines(staged, '/w').slice(0, 2), [TWO, '2 lines will be removed and 4 lines will be added across 4 files:'], 'before the counts');
  assert.deepEqual(rewinding.codePage(staged).detail.split('\n').slice(0, 2), [TWO, '2 lines will be removed and 4 lines will be added across 4 files:'], 'Rewind code to here');
  assert.deepEqual(rewinding.codePage(staged, { fork: true }).detail.split('\n').slice(0, 3), ['A new forked session will be created after rewinding.', '', TWO], 'Fork session and rewind code');
  assert.equal(rewinding.choicePage({ modes: ['both', 'conversation', 'code'], staged: { ...staged, forks: true } }).detail.split('\n')[0], TWO, "/rewind's choices");
  const none = { messageId: 'u2', tracked: true, files: [], modes: ['conversation'], skippedForFailedBackup: 1, forks: true };
  assert.deepEqual(rewinding.choicePage({ modes: ['both', 'conversation', 'code'], staged: none }).detail.split('\n'),
    ['This rewinds only the conversation, not your files. It continues in this session. The later messages stay in an archived copy.', ONE], 'and with the conversation alone to take back');
  assert.deepEqual(rewinding.codePage({ ...none, modes: undefined }).detail.split('\n'), [ONE, 'No edits can be undone from here.', 'Changes by commands and agents aren’t undone.'], 'or with no file to put back');
  const refused = { messageId: 'u2', tracked: false, files: [], error: 'No file checkpoint found for this message.', skippedForFailedBackup: 1 };
  assert.deepEqual([rewinding.codePage(refused).detail, rewinding.codePage(refused).note.text], [ONE, 'No file checkpoint found for this message.'], 'after the program\'s words where it refuses');
  assert.deepEqual(rewinding.codeConfirmation(refused).detail.split('\n'), ['No file checkpoint found for this message.', ONE], 'and in the modals');
  assert.deepEqual(rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged: none }).detail.split('\n').slice(-1), [ONE]);
  assert.ok(!rewinding.fileLines(CLAUDE_STAGED, '/w').some((l) => /backup failed/.test(l)), 'nothing said when every backup was made');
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

test('OpenCode\'s engine: the files listed without staging anything, Code and conversation staging them only once picked, the conversation alone with files false; a module that cannot list them, or says its own modes, is taken as it is', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-rewind-oc-'));
  t.after(() => { fs.rmSync(dir, { recursive: true, force: true }); delete process.env.AGENT_TOWER_CHAT_TEST_BACKEND; });
  /* The module's calls, and a file a staging of 'm1' with the files puts back, as OpenCode does; reading the files a
     rewind would put back (rewindFiles) changes nothing. */
  const write = (name, { own = false, can = true, lists = true, failStage = false, failCommit = false } = {}) => {
    const file = path.join(dir, `${name}.js`);
    fs.writeFileSync(file, `'use strict';\nconst calls = [];\nconst disk = { file: 'new' };\nmodule.exports = { calls, disk, createOpenCode: () => ({
      canRewind: () => ${can},
      ${lists ? `rewindFiles: async (...a) => {
        calls.push(['files', ...a]);
        if (a[1] === 'untracked') return { messageId: a[1], tracked: false, files: [] };
        return { messageId: a[1], tracked: true, files: a[1] === 'm1' ? [{ file: 'a.txt' }] : [] };
      },` : ''}
      rewindStage: async (...a) => {
        calls.push(['stage', ...a]);
        if (${failStage}) throw new Error('OpenCode refused it');
        disk.file = 'new';
        if (!(a[2] && a[2].files === false) && a[1] === 'm1') disk.file = 'old';
        return { messageId: a[1], tracked: !(a[2] && a[2].files === false), files: disk.file === 'old' ? [{ file: 'a.txt', status: 'modified', additions: 1, deletions: 1, patch: '' }] : [] };
      },
      rewindCommit: async (...a) => { calls.push(['commit', ...a]); if (${failCommit}) throw new Error('OpenCode could not commit'); },
      rewindClear: async (...a) => { calls.push(['clear', ...a]); disk.file = 'new'; },
      ${own ? "rewindModes: () => ['conversation', 'code']," : ''}
    }) };\n`);
    return file;
  };
  const load = (file) => {
    process.env.AGENT_TOWER_CHAT_TEST_BACKEND = file;
    delete require.cache[require.resolve('../../../src/engines/opencode')];
    delete require.cache[require.resolve(file)];
    const engine = require('../../../src/engines/opencode').createEngine({});
    return { engine, calls: require(file).calls, disk: require(file).disk };
  };
  const plain = load(write('plain'));
  assert.deepEqual(plain.engine.rewindModes('s'), ['both', 'conversation'], 'OpenCode 2 rewinds the conversation alone too');
  const fresh = () => plain.calls.splice(0);

  /* Rewind session to here: files false, and the file never put back. */
  assert.deepEqual(await plain.engine.rewindStage('s', 'm1', { mode: 'conversation' }), { messageId: 'm1', tracked: false, files: [], conversationOnly: true });
  await plain.engine.rewindCommit('s');
  assert.deepEqual([fresh(), plain.disk.file], [[['stage', 's', 'm1', { files: false }], ['commit', 's']], 'new'], 'staged with files false and committed as it is; the files stay');

  /* The choice: the files listed, nothing staged, the disk as it is. */
  const both = await plain.engine.rewindStage('s', 'm1', { mode: 'both' });
  assert.deepEqual(both, { messageId: 'm1', tracked: true, counted: false, files: [{ file: 'a.txt' }], restored: false, modes: ['both', 'conversation'] });
  assert.deepEqual([fresh(), plain.disk.file], [[['files', 's', 'm1']], 'new'], 'only the files read: OpenCode gets no staging while the user chooses');
  await plain.engine.rewindCommit('s');
  assert.deepEqual([fresh(), plain.disk.file], [[['stage', 's', 'm1'], ['commit', 's']], 'old'], 'Code and conversation stages with the files once picked, then commits');

  /* Conversation only from that choice: staged with files false, then committed; the files never touched. */
  await plain.engine.rewindStage('s', 'm1');
  fresh();
  await plain.engine.rewindCommit('s', { mode: 'conversation' });
  assert.deepEqual([fresh(), plain.disk.file], [[['stage', 's', 'm1', { files: false }], ['commit', 's']], 'new']);

  /* Cancel: OpenCode was staged nothing, so it is told nothing; then nothing to commit. */
  await plain.engine.rewindStage('s', 'm1', { mode: 'both' });
  fresh();
  await plain.engine.rewindClear('s');
  assert.deepEqual(fresh(), [], 'nothing to clear in OpenCode');
  await assert.rejects(plain.engine.rewindCommit('s'), (e) => e.code === 'badRequest');
  assert.deepEqual(fresh(), [], 'nothing reaches OpenCode');

  /* Nothing to put back, and a folder OpenCode keeps no snapshots of: the conversation alone, said why. */
  assert.deepEqual(await plain.engine.rewindStage('s', 'm2', { mode: 'both' }), { messageId: 'm2', tracked: true, counted: false, files: [], restored: false, modes: ['conversation'] });
  const untracked = await plain.engine.rewindStage('s', 'untracked', { mode: 'both' });
  assert.deepEqual([untracked.tracked, untracked.files, untracked.modes], [false, [], ['conversation']]);
  assert.match(untracked.error, /not a git repository, so OpenCode keeps no snapshots of its files/);
  await assert.rejects(plain.engine.rewindCommit('s', { mode: 'both' }), (e) => e.code === 'unsupported', 'not offered, so refused');
  await assert.rejects(plain.engine.rewindStage('s', 'm1', { mode: 'code' }), (e) => e.code === 'unsupported' && /cannot rewind the code alone/.test(e.message));
  assert.deepEqual(fresh(), [['files', 's', 'm2'], ['files', 's', 'untracked']], 'only reads');

  /* A commit that fails once the files are back: they are put as they were again. */
  const failing = load(write('failing', { failCommit: true }));
  await failing.engine.rewindStage('s', 'm1', { mode: 'both' });
  await assert.rejects(failing.engine.rewindCommit('s'), (e) => /could not commit/.test(e.message));
  assert.deepEqual([failing.calls.map((c) => c[0]), failing.disk.file], [['files', 'stage', 'commit', 'clear'], 'new']);

  /* A module that cannot list the files without staging them takes both together, staged at once, as before. */
  const older = load(write('older', { lists: false }));
  assert.deepEqual(older.engine.rewindModes('s'), ['both']);
  assert.deepEqual(await older.engine.rewindStage('s', 'm1', { mode: 'both' }), { messageId: 'm1', tracked: true, files: [{ file: 'a.txt', status: 'modified', additions: 1, deletions: 1, patch: '' }], restored: true });
  await assert.rejects(older.engine.rewindStage('s', 'm1', { mode: 'conversation' }), (e) => e.code === 'unsupported');
  assert.deepEqual(older.calls, [['stage', 's', 'm1']]);

  /* OpenCode 1 rewinds nothing; a module that says its own is taken at its word. */
  assert.deepEqual(load(write('old', { can: false })).engine.rewindModes('s'), []);
  const own = load(write('own', { own: true }));
  assert.deepEqual(own.engine.rewindModes('s'), ['conversation', 'code']);
  await own.engine.rewindStage('s', 'm1', { mode: 'code' });
  assert.deepEqual(own.calls, [['stage', 's', 'm1', { mode: 'code' }]]);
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

test('the panel offers code rewinds once the engine has \'code\' in a message\'s menu for Claude Code, and not in Codex\'s, whose panel has Undo on a change card instead', async () => {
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
  assert.equal(capsOf(cx.panel).codeRewind, '', "Codex's Undo is the change card's own (codex-undo.js)");
  cx.chat.dispose();
  const none = panelSetup({}, 'claude');
  none.panel.fromPage({ type: 'ready' });
  await settle();
  none.chat.setRewindModes(['code']);
  assert.deepEqual([capsOf(none.panel).rewindModes, capsOf(none.panel).codeRewind], [[], ''], 'no rewinder, no offers');
  none.chat.dispose();
});

test('the docs say that an OpenCode rewind left waiting for its confirmation when the window closes stays pending', () => {
  const doc = (f) => fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', f), 'utf8');
  assert.match(doc('opencode.md'), /If the window closes or reloads while a rewind waits for your confirmation, the rewind stays pending in OpenCode\./);
  assert.match(doc('opencode.md'), /A conversation you fork later leaves out the message you were rewinding to and the ones after it\./);
  assert.match(doc('known-limits.md'), /An OpenCode rewind left waiting for your confirmation when the window closes stays pending in OpenCode: \[OpenCode\]\(opencode\.md#opencode-versions\)\./);
});
