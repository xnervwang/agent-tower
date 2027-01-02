// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-clear.js, Clear session on a Claude Code page: the new conversation that takes the page's
 * place, in the sidebar's view or a tab of the same group, its folder and channel, the old tab closed, the question
 * while a turn runs or waits for an answer, and the page command the extension gives a Claude Code page alone.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createClaudeClear, ANSWER } = require('../../src/host/claude-clear');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const conversation = (over = {}) => ({ id: 'conv-41', cwd: '/w/project', options: () => [{ id: 'mode', value: 'default' }, { id: 'channel', value: 'Work' }], ...over });
const tab = () => { const p = { viewColumn: 2, disposed: 0, dispose() { p.disposed++; } }; return p; };

function setup({ state = null, answer = ANSWER, host = false, made = 'conv-42' } = {}) {
  const asked = [];
  const created = [];
  const vscode = { window: { showWarningMessage: async (m, o, ...b) => { asked.push([m, o, b]); return answer; } } };
  const c = createClaudeClear({ vscode, snapshot: () => state, asking: (s) => s.activity === 'waiting' && !(s.waitingFor && s.waitingFor.afterTurn),
    goesOn: () => host, create: async (o) => { created.push(o); return made; } });
  return { c, asked, created };
}

test('in a tab a new Claude Code conversation opens in the same group, folder and channel, and the old tab closes; nothing is asked while idle', async () => {
  const s = setup({ state: { activity: 'stopped' } });
  const p = tab();
  assert.equal(await s.c.clear(conversation(), p), true);
  assert.deepEqual(s.created, [{ engine: 'claude', where: 'tab', folder: '/w/project', waits: true, channel: 'Work', viewColumn: 2 }]);
  assert.equal(p.disposed, 1);
  assert.deepEqual(s.asked, []);
});

test('in the sidebar the new one takes the view, and the view is not closed', async () => {
  const s = setup();
  const p = { inSidebar: true, viewColumn: undefined, disposed: 0, dispose() { this.disposed++; } };
  assert.equal(await s.c.clear(conversation({ options: () => [] }), p), true);
  assert.deepEqual(s.created, [{ engine: 'claude', where: 'sidebar', folder: '/w/project', waits: true }]);
  assert.equal(p.disposed, 0);
});

test('while the turn runs or waits for an answer it asks first; declined, nothing changes', async () => {
  let s = setup({ state: { activity: 'working' }, answer: null });
  let p = tab();
  assert.equal(await s.c.clear(conversation(), p), false);
  assert.deepEqual(s.asked, [['Start a new session?', { modal: true, detail: 'Claude is still working in this session. Starting a new session here stops it.' }, [ANSWER]]]);
  assert.deepEqual([s.created, p.disposed], [[], 0]);

  s = setup({ state: { activity: 'waiting', waitingFor: { kind: 'permission' } }, host: true });
  p = tab();
  assert.equal(await s.c.clear(conversation(), p), true);
  assert.equal(s.asked[0][1].detail, 'This session is waiting for your answer. It goes on in the background, and Resume session opens it again.');
  assert.equal(p.disposed, 1);

  s = setup({ state: { activity: 'waiting', waitingFor: { kind: 'question', afterTurn: true } } });
  assert.equal(await s.c.clear(conversation(), tab()), true);
  assert.deepEqual(s.asked, [], 'a question left after the turn holds no turn');
});

test('a new conversation that did not open leaves the tab as it is', async () => {
  const s = setup({ made: '' });
  const p = tab();
  assert.equal(await s.c.clear(conversation(), p), false);
  assert.equal(p.disposed, 0);
});

test('the extension gives a Claude Code page alone its /clear, standing in for the program\'s', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /if \(engine === 'claude'\) list\.push\(\{ name: 'clear', description: 'Start a new session', icon: 'clear-all', over: true, aliases: \['reset'\] \}\);/);
  assert.match(index, /if \(name === 'clear' && conv\.engine === 'claude'\) return claudeClear\.clear\(conv, panel, text\);/);
});

test('with words after /clear they are not sent: the old conversation is named after them, and the new page says so', async () => {
  const calls = [];
  const vscode = { window: { showWarningMessage: async () => ANSWER } };
  const c = createClaudeClear({ vscode, snapshot: () => ({ activity: 'stopped' }), create: async (o) => { calls.push(['create', o.where]); return 'conv-42'; },
    rename: async (id, t) => { calls.push(['rename', id, t]); }, noteOn: (id, t, words) => { calls.push(['note', id, t, words]); } });
  assert.equal(await c.clear(conversation(), tab(), '  hello there '), true);
  assert.deepEqual(calls, [['rename', 'conv-41', 'hello there'], ['create', 'tab'],
    ['note', 'conv-42', 'The text after /clear wasn’t sent. It’s now the name of the earlier session in Session history.', 'hello there']]);
  calls.length = 0;
  assert.equal(await c.clear(conversation(), tab()), true);
  assert.deepEqual(calls, [['create', 'tab']], 'without words nothing is renamed and nothing said');
});

test('the manual\'s row for /clear tells what becomes of words typed after it, and quotes the line the new page shows', () => {
  const { NOTE } = require('../../src/host/claude-clear');
  const docs = fs.readFileSync(path.join(ROOT, '..', 'docs', 'claude.md'), 'utf8');
  const row = docs.split('\n').find((l) => l.startsWith('| `/clear`'));
  assert.ok(row, 'the manual has a row for /clear');
  assert.match(row, /text you type after `\/clear` isn't sent/i, 'says the words are not sent');
  assert.match(row, /becomes the name of the conversation you leave/, 'and that they rename the conversation left');
  assert.ok(row.includes(`\`${NOTE}\``), 'quoting the line the new page shows, as the host writes it');
});

test('a Claude Code page takes /clear with words after it as Clear session with those words, and the host passes them on', () => {
  const page = chatText.script();
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(page, /const clearWords = AGENT === 'Claude Code' \? \/\^\\\/clear\\s\+\(\\S\[\\s\\S\]\*\)\$\/\.exec\(text\.trim\(\)\) : null;/);
  assert.match(page, /api\.postMessage\(\{ type: 'pageCommand', name: 'clear', text: clearWords\[1\] \}\);/);
  assert.match(index, /if \(name === 'clear' && conv\.engine === 'claude'\) return claudeClear\.clear\(conv, panel, text\);/);
  assert.match(index, /rename: \(id, t\) => renameConversation\(id, t\),/);
  assert.match(index, /noteOn: async \(id, text, words\) => \{/);
  assert.match(index, /if \(chat\) chat\.clearedLines\(words, text\);/);
});
