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

test('the extension offers Archive Conversation in the tab menus and the Command Palette, and /archive while Agent Tower can archive', () => {
  const cmd = PKG.contributes.commands.find((c) => c.command === 'agentTower.chat.archiveConversation');
  assert.deepEqual(cmd, { command: 'agentTower.chat.archiveConversation', title: 'Archive Conversation', category: 'Agent Tower', icon: '$(archive)' });
  const where = Object.entries(PKG.contributes.menus).flatMap(([at, list]) => list.filter((m) => m.command === cmd.command).map((m) => [at, m.group || '', m.when]));
  assert.deepEqual(where.map((w) => w[0]).sort(), ['commandPalette', 'editor/title', 'editor/title/context']);
  for (const [at, group, when] of where) {
    assert.match(when, /isWorkspaceTrusted/, `${at} only in a trusted workspace`);
    if (at !== 'commandPalette') assert.equal(group, '1_agentTower.chat@3', `${at}: after Rename and Fork`);
  }
  assert.match(INDEX, /if \(!codex && archiving\.canArchive\(core\)\) list\.push\(\{ name: 'archive', description: 'Archive this conversation in the conversation list', icon: 'archive' \}\);/, 'not on a Codex conversation, as Codex\'s own page has none');
  assert.match(INDEX, /if \(name === 'archive'\) return vscode\.commands\.executeCommand\(`\$\{brand\.prefix\}\.archiveConversation`, entry\.id\);/);
  const body = INDEX.slice(INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`'), INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`') + 900);
  assert.match(body, /archiving\.archiveHere\(core, agent \? agent\.id : ap\.ID, id\)/, "under the source its rows are listed under: Claude Code's, Codex's or this window's OpenCode one");
  assert.doesNotMatch(body, /closeShown|close\(/, 'the tab stays open, as an archived conversation can still run and be opened');
});

test('a Codex conversation is archived once the user says so, in Codex\'s words, and a running turn of it is stopped first', () => {
  const { archiveQuestion } = require('../../src/host/archive-here');
  assert.deepEqual(archiveQuestion('codex', false), { question: 'Archive chat?', detail: 'You can find it later in your archived chats.', button: 'Archive' });
  assert.deepEqual(archiveQuestion('codex', true), { question: 'Stop and archive this chat?',
    detail: 'Archiving will stop any ongoing work. You can find it later in your archived chats.', button: 'Stop and archive' });
  assert.equal(archiveQuestion('claude', true), null, 'another agent\'s is archived at once, as before');
  assert.equal(archiveQuestion('opencode', false), null);
  const body = INDEX.slice(INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`'), INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`') + 900);
  assert.match(body, /const r = await archiveAsked\(id, engine\) \? await archiving\.archiveHere\(core, agent \? agent\.id : ap\.ID, id\) : null;\n\s+if \(!r\) return false;/, 'nothing is archived when the user cancels');
  const asked = INDEX.slice(INDEX.indexOf('const archiveAsked = '), INDEX.indexOf('const archiveAsked = ') + 800);
  assert.match(asked, /if \(\(await showModal\('warning', asked\.question, asked\.detail, asked\.button\)\) !== asked\.button\) return false;/);
  assert.match(asked, /if \(running\) \{ try \{ if \(typeof live\.conversation\.abort === 'function'\) await live\.conversation\.abort\(\);/, 'the turn is stopped before the archive');
});
