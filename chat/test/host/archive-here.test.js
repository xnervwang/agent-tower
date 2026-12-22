// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Archive for a chat tab's conversation (src/host/archive-here.js): what it asks of Agent Tower's archive(), what each
 * answer tells the user, and how the extension offers it (index.js, package.json).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { canArchive, archiveHere, archiveWords } = require('../../src/host/archive-here');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const ID = '01a20000-0000-7000-8000-0000000a0001';

const coreWith = (answer) => {
  const asked = [];
  return { asked, features: ['sessionList', 'archive'], archive: async (arg) => { asked.push(arg); return typeof answer === 'function' ? answer(arg) : answer; } };
};

test('Agent Tower is asked only when it has archive(), for the one conversation and its source', async () => {
  assert.equal(canArchive(null), false);
  assert.equal(canArchive({ features: ['sessionList'], archive: async () => [] }), false, 'not without the feature');
  assert.equal(canArchive({ features: ['archive'] }), false, 'not without the method');
  const core = coreWith([{ sessionId: ID, outcome: 'archived', reason: '' }]);
  assert.equal(canArchive(core), true);
  assert.deepEqual(await archiveHere(core, 'codex', ID), { outcome: 'archived', reason: '' });
  assert.deepEqual(core.asked, [{ sourceId: 'codex', sessionIds: [ID] }]);
});

test("each of Agent Tower's answers comes back as it gave it, and nothing rejects", async () => {
  assert.deepEqual(await archiveHere(coreWith([{ sessionId: ID, outcome: 'notListed', reason: "no open window's session list shows it" }]), 'codex', ID),
    { outcome: 'notListed', reason: "no open window's session list shows it" });
  assert.deepEqual(await archiveHere(coreWith([{ sessionId: ID, outcome: 'refused', reason: 'this window is in Restricted Mode' }]), 'claude-code', ID),
    { outcome: 'refused', reason: 'this window is in Restricted Mode' });
  assert.deepEqual(await archiveHere(coreWith([{ sessionId: ID, outcome: 'later', reason: 'x' }]), 'codex', ID), { outcome: 'refused', reason: 'x' },
    'an outcome this version does not know archived nothing it can tell of');
  assert.equal((await archiveHere(coreWith([]), 'codex', ID)).outcome, 'failed', 'no answer for the conversation');
  assert.deepEqual(await archiveHere(coreWith(() => { throw new Error('the store is locked'); }), 'codex', ID), { outcome: 'failed', reason: 'the store is locked' });
  assert.deepEqual(await archiveHere(null, 'codex', ID), { outcome: 'refused', reason: 'this Agent Tower cannot archive conversations' });
  const none = coreWith([]);
  assert.deepEqual(await archiveHere(none, 'codex', ''), { outcome: 'refused', reason: 'there is no conversation in front to archive' });
  assert.deepEqual(none.asked, [], 'with no conversation nothing is asked');
});

test('the user is told the conversation stays open and where the list shows it, or why it was not archived', () => {
  assert.deepEqual(archiveWords({ outcome: 'archived', reason: '' }, 'Fix the flaky test'),
    { error: false, text: 'Archived "Fix the flaky test". It stays open here, and the conversation list shows it under Archived.' });
  assert.match(archiveWords({ outcome: 'archived', reason: '' }, '').text, /^Archived the conversation\./);
  assert.equal(archiveWords({ outcome: 'archived', reason: '' }, 'x'.repeat(200)).text.split('"')[1].length, 80, 'a long title is cut');
  assert.deepEqual(archiveWords({ outcome: 'refused', reason: 'this window is in Restricted Mode' }, 'T'), { error: false, text: 'Not archived: this window is in Restricted Mode.' });
  assert.deepEqual(archiveWords({ outcome: 'failed', reason: 'the store is locked' }, 'T'), { error: true, text: 'Not archived: the store is locked.' });
});

test('the extension offers Archive Conversation in the tab menus and /archive while Agent Tower can archive, and leaves it out of the Command Palette', () => {
  const cmd = PKG.contributes.commands.find((c) => c.command === 'agentTower.chat.archiveConversation');
  assert.deepEqual(cmd, { command: 'agentTower.chat.archiveConversation', title: 'Archive Conversation', category: 'Agent Tower', icon: '$(archive)' });
  const where = Object.entries(PKG.contributes.menus).flatMap(([at, list]) => list.filter((m) => m.command === cmd.command).map((m) => [at, m.group || '', m.when]));
  assert.deepEqual(where.map((w) => w[0]).sort(), ['commandPalette', 'editor/title', 'editor/title/context']);
  for (const [at, group, when] of where) {
    if (at === 'commandPalette') assert.equal(when, 'false', 'left out of the Command Palette: the tab menus and /archive run it');
    else assert.match(when, /isWorkspaceTrusted/, `${at} only in a trusted workspace`);
    if (at !== 'commandPalette') assert.equal(group, '1_agentTower.chat@3', `${at}: after Rename and Fork`);
  }
  assert.match(INDEX, /if \(!codex && archiving\.canArchive\(core\)\) list\.push\(\{ name: 'archive', description: 'Archive this conversation in the conversation list', icon: 'archive' \}\);/, 'not on a Codex conversation, as Codex\'s own page has none');
  assert.match(INDEX, /if \(name === 'archive'\) return vscode\.commands\.executeCommand\(`\$\{brand\.prefix\}\.archiveConversation`, entry\.id\);/);
  const body = INDEX.slice(INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`'), INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`') + 900);
  assert.match(body, /archiving\.archiveHere\(core, agent \? agent\.id : ap\.ID, id\)/, "under the source its rows are listed under: Claude Code's, Codex's or this window's OpenCode one");
  assert.doesNotMatch(body, /closeShown|close\(/, 'the tab stays open, as an archived conversation can still run and be opened');
});

test('an idle Codex conversation is archived at once, and a running one only once the user says to stop it, in Codex\'s words', () => {
  const { archiveQuestion } = require('../../src/host/archive-here');
  assert.equal(archiveQuestion('codex', false), null, 'an idle one is archived at once, as Codex\'s header does');
  assert.deepEqual(archiveQuestion('codex', true), { question: 'Stop and archive this chat?',
    detail: 'Archiving will stop any ongoing work. You can find it later in your archived chats.', button: 'Stop and archive' });
  assert.equal(archiveQuestion('claude', true), null, 'another agent\'s is archived at once, as before');
  assert.equal(archiveQuestion('opencode', false), null);
  const body = INDEX.slice(INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`'), INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`') + 900);
  assert.match(body, /const r = await archiveAsked\(id, engine\) \? await archiving\.archiveHere\(core, agent \? agent\.id : ap\.ID, id\) : null;\n\s+if \(!r\) return false;/, 'nothing is archived when the user cancels');
  const asked = INDEX.slice(INDEX.indexOf('const archiveAsked = '), INDEX.indexOf('\n  };\n', INDEX.indexOf('const archiveAsked = ')));
  assert.match(asked, /if \(\(await showModal\('warning', asked\.question, asked\.detail, asked\.button\)\) !== asked\.button\) return false;/);
  assert.match(asked, /if \(running\) \{ try \{ if \(typeof live\.conversation\.abort === 'function'\) await live\.conversation\.abort\(\);/, 'the turn is stopped before the archive');
});

const RUNNING = 'Archiving will stop any ongoing work. You can find it later in your archived chats.';

test('a Codex conversation with a wake-up, Codex\'s scheduled task, is asked first in the words of Codex\'s header, an idle one without is not, and a running one is asked to stop either way', () => {
  const { archiveQuestion } = require('../../src/host/archive-here');
  assert.deepEqual(archiveQuestion('codex', false, true), { question: 'Archive chat and remove scheduled task?',
    detail: 'This chat has an active scheduled task. Archiving the chat will also remove it and stop future runs.', button: 'Archive and remove' },
  'an idle one with a wake-up: the question for a scheduled task without a name, as a wake-up has none');
  assert.equal(archiveQuestion('codex', false, false), null, 'an idle one without is archived at once');
  assert.equal(archiveQuestion('codex', false), null, 'nor when the caller does not say');
  assert.deepEqual(archiveQuestion('codex', true, false), { question: 'Stop and archive this chat?', detail: RUNNING, button: 'Stop and archive' }, 'a running one as before');
  assert.deepEqual(archiveQuestion('codex', true, true), { question: 'Stop and archive this chat?',
    detail: 'Archiving will stop ongoing work and remove the scheduled task, preventing future runs. You can find it later in your archived chats.', button: 'Stop and archive' },
  'running with a wake-up: Codex asks the running question and says the task goes too');
  assert.equal(archiveQuestion('claude', false, true), null, 'another agent\'s is archived at once, as before');
  assert.equal(archiveQuestion('opencode', true, true), null);
});

const OTHER = '01a20000-0000-7000-8000-0000000a0009';
const WAKE = { sessionId: ID, prompt: 'Go on with the plan.', everyMinutes: 10, paused: false, open: true, armed: true };
const engineWith = (list, more = {}) => {
  const asked = [];
  return { asked, wakeups: (id) => { asked.push(id); return typeof list === 'function' ? list(id) : list; }, removeWakeup: async () => true, ...more };
};

test('whether a Codex conversation has a wake-up is what the Codex engine\'s wakeups(id) lists for it, and none when it cannot be read or removed', async () => {
  const { hasWakeup } = require('../../src/host/archive-here');
  const eng = engineWith([WAKE]);
  assert.equal(await hasWakeup(eng, ID), true);
  assert.deepEqual(eng.asked, [ID], 'it asks for the one conversation');
  assert.equal(await hasWakeup(engineWith(async () => [WAKE]), ID), true, 'an engine in the conversation host answers with a promise');
  assert.equal(await hasWakeup(engineWith([{ ...WAKE, paused: true, armed: false }]), ID), true, 'a paused one counts, as Codex counts a paused scheduled task');
  assert.equal(await hasWakeup(engineWith([{ ...WAKE, open: false, armed: false }]), ID), true, 'and one no window shows now');
  assert.equal(await hasWakeup(engineWith([]), ID), false, 'none set');
  assert.equal(await hasWakeup(engineWith([{ ...WAKE, sessionId: OTHER }]), ID), false, 'another conversation\'s is not this one\'s');
  assert.equal(await hasWakeup(engineWith([{ ...WAKE, sessionId: ID.toUpperCase() }]), ID), true, 'thread ids in another case are the same thread');
  assert.equal(await hasWakeup(engineWith(() => { throw new Error('gone'); }), ID), false, 'a list that cannot be read is none, as Codex archives at once then');
  assert.equal(await hasWakeup(engineWith(async () => { throw new Error('the host went away'); }), ID), false);
  assert.equal(await hasWakeup(engineWith(null), ID), false);
  assert.equal(await hasWakeup(engineWith([WAKE], { removeWakeup: undefined }), ID), false, 'what cannot be removed is not asked about');
  assert.equal(await hasWakeup({ removeWakeup: async () => true }, ID), false, 'an engine without wake-ups');
  assert.equal(await hasWakeup(null, ID), false, 'no Codex engine');
  const none = engineWith([WAKE]);
  assert.equal(await hasWakeup(none, ''), false, 'no conversation');
  assert.deepEqual(none.asked, [], 'and nothing is asked then');
});

test('a wake-up is removed through the Codex engine, and what went wrong comes back without rejecting', async () => {
  const { removeWakeup } = require('../../src/host/archive-here');
  const removed = [];
  assert.deepEqual(await removeWakeup({ removeWakeup: async (id) => { removed.push(id); return true; } }, ID), { error: '' });
  assert.deepEqual(removed, [ID]);
  assert.deepEqual(await removeWakeup({ removeWakeup: async () => false }, ID), { error: '' }, 'one already gone is no error');
  assert.deepEqual(await removeWakeup({ removeWakeup: () => false }, ID), { error: '' }, 'nor from an engine that answers at once');
  assert.deepEqual(await removeWakeup({ removeWakeup: async () => { throw new Error('the host went away'); } }, ID), { error: 'the host went away' });
  assert.deepEqual(await removeWakeup({ removeWakeup: () => { throw new Error('read-only folder'); } }, ID), { error: 'read-only folder' });
  assert.deepEqual(await removeWakeup(null, ID), { error: 'this Codex cannot remove wake-ups' });
});

test('the archive of a Codex conversation reads its wake-up, asks about it, and removes it once the user says to archive, after a running turn is stopped', () => {
  const at = INDEX.indexOf('const archiveAsked = ');
  const asked = INDEX.slice(at, INDEX.indexOf('\n  };\n', at));
  assert.match(asked, /if \(engine === 'codex' && id\) \{ try \{ codex = backend\.engine\('codex'\); \} catch \(_\) \{ codex = null; \} \}/, 'only a Codex conversation\'s, from the Codex engine');
  assert.match(asked, /const wakeup = await archiving\.hasWakeup\(codex, id\);\n\s+const asked = archiving\.archiveQuestion\(engine, running, wakeup\);/, 'the question knows of the wake-up');
  const confirm = asked.indexOf('!== asked.button) return false;');
  const stop = asked.indexOf('await live.conversation.abort()');
  const remove = asked.indexOf('await archiving.removeWakeup(codex, id)');
  assert.ok(confirm > 0 && stop > confirm && remove > stop, 'removed only once the user says so, after the running turn is stopped');
  assert.match(asked, /if \(wakeup \|\| await archiving\.hasWakeup\(codex, id\)\) \{/, 'the one asked about, or one a running turn set while the question was open');
  assert.match(asked, /if \(gone\.error\) \{ fail\("Couldn't archive the conversation", new Error\(`its wake-up could not be removed: \$\{gone\.error\}`\)\); return false; \}/,
    'a wake-up that cannot be removed leaves the conversation not archived, and the user is told why');
  assert.ok(remove < asked.lastIndexOf('return true;'), 'and before the archive');
});
