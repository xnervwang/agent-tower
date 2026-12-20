// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The messages typed in Codex conversations, which Up brings back in the message box of a new Codex conversation
   (src/host/prompt-recall.js, src/host/codex-chrome.js, media/codex-chrome.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('../ui/page-text');
const R = require('../../src/host/prompt-recall');
const host = require('../../src/host/codex-chrome');
const supervisorLine = require('../../../src/supervisor-line');

/* A global state that counts its writes; a key written undefined is removed, as in VS Code. */
const memoOf = (init = {}) => {
  const m = new Map(Object.entries(init));
  const memo = { updates: 0, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { memo.updates += 1; if (v === undefined) m.delete(k); else m.set(k, v); }, m };
  return memo;
};
/* Timers run by hand: run() fires the ones set so far. */
const timersOf = () => {
  const set = [];
  return { set, setTimeout: (fn, ms) => { const t = { fn, ms, off: false }; set.push(t); return t; }, clearTimeout: (t) => { if (t) t.off = true; },
    run() { for (const t of set.splice(0)) if (!t.off) t.fn(); } };
};
const tick = () => new Promise((res) => setImmediate(res));
const WAKE = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\nlook again';
const SUPERVISED = `${supervisorLine.firstLine({ title: 'Lead', key: 'claude-code:11111111-2222-4333-8444-555555555555' })}\nRun the tests.`;
const OLD = 'agentTower.chat.codexPromptHistory';

test('Codex keeps one list of its own across all folders, newest last and at most MAX.codex long; a message sent again moves to the end', async () => {
  const memo = memoOf();
  const r = R.createPromptRecall({ memo, file: '', timers: timersOf() });
  r.record('codex', 'Fix the parser', '/a');
  r.record('codex', 'Add a test', '/b');
  r.record('codex', 'Fix the parser', '/b');
  r.record('codex', '   ', '/a');
  r.record('claude', 'a Claude Code one', '/a');
  r.record('opencode', 'an OpenCode one', '/a');
  assert.deepEqual(await r.list('codex', '/a'), ['Add a test', 'Fix the parser'], 'messages from all folders; a repeat moves to the end; a blank message is not kept');
  assert.deepEqual(await r.list('claude', '/a'), ['a Claude Code one'], 'not the Codex messages');
  assert.deepEqual(await r.list('opencode', '/a'), ['an OpenCode one'], 'not the Codex messages');
  await r.flush();
  assert.equal(R.KEYS.codex, 'agentTower.chat.codexPromptRecall');
  assert.equal(new Set([R.KEYS.claude, R.KEYS.opencode, R.KEYS.codex, OLD]).size, 4, 'a new key, not the old one');
  assert.deepEqual(memo.m.get(R.KEYS.codex), ['Add a test', 'Fix the parser']);
  assert.equal(R.MAX.codex, 100);
  let many = [];
  for (let n = 0; n < R.MAX.codex + 7; n++) many = R.withEntry('codex', many, `m${n}`);
  assert.deepEqual([many.length, many[0]], [R.MAX.codex, 'm7']);
  assert.equal(R.withEntry('codex', [], 'x'.repeat(25000))[0].length, 20000, 'a long message is cut at 20000 characters, as before');
});

test("only messages the user typed in a Codex conversation are kept; messages from a wake-up, a supervisor, another conversation or the extension itself are not", async () => {
  const memo = memoOf();
  const r = R.createPromptRecall({ memo, file: '', timers: timersOf() });
  for (const ev of [
    { type: 'userMessage', text: 'typed by hand', at: 1 },
    { type: 'userMessage', text: 'added', at: 1, synthetic: true },
    { type: 'userMessage', text: 'from another', at: 1, sender: { sessionId: 'x' } },
    { type: 'userMessage', text: WAKE, at: 1 },
    { type: 'userMessage', text: SUPERVISED, at: 1 },
    { type: 'assistantText', text: 'a reply', at: 1 },
  ]) r.recordEvent('codex', ev, '/a');
  assert.deepEqual(await r.list('codex', '/a'), ['typed by hand']);
});

test('twenty Codex messages sent in a row reach the global state in one write after FLUSH_MS, and this window can list them before that', async () => {
  const memo = memoOf();
  const timers = timersOf();
  const r = R.createPromptRecall({ memo, file: '', timers });
  for (let n = 1; n <= 20; n++) r.recordEvent('codex', { type: 'userMessage', text: `message ${n}`, at: n }, '/a');
  assert.equal(memo.updates, 0, 'nothing is written as the messages come');
  assert.equal((await r.list('codex', '/a')).length, 20, 'listed in this window before the write');
  assert.deepEqual([timers.set.length, timers.set[0] && timers.set[0].ms], [1, R.FLUSH_MS], 'one timer for them all');
  timers.run();
  await tick();
  assert.equal(memo.updates, 1, 'twenty messages, one write');
  assert.equal(memo.m.get(R.KEYS.codex).length, 20);
});

test('the first read moves the Codex messages stored under the old key into the new list, leaving out wake-ups and supervisors, and removes the old key', async () => {
  const memo = memoOf({ [OLD]: ['old one', WAKE, 'old two', SUPERVISED, 'again', 7], [R.KEYS.codex]: ['again', 'newer'] });
  const r = R.createPromptRecall({ memo, file: '', timers: timersOf() });
  assert.deepEqual(await r.list('codex', '/a'), ['old one', 'old two', 'again', 'newer'], 'old messages first; a message in both lists appears once, at its place in the new list');
  await tick();
  assert.equal(memo.m.has(OLD), false, 'the old key is removed');
  assert.deepEqual(memo.m.get(R.KEYS.codex), ['old one', 'old two', 'again', 'newer']);
  assert.equal(memo.updates, 2, 'the new list written once and the old key removed once');
  await r.list('codex', '/a');
  await r.flush();
  await tick();
  assert.equal(memo.updates, 2, 'nothing more to take in or write');
  assert.deepEqual(await r.list('claude', '/a'), [], 'not taken into the Claude Code list');
  assert.deepEqual(await r.list('opencode', '/a'), [], 'nor into the OpenCode one');
  /* A window still running the older extension keeps writing the old key; those messages are moved over too. */
  memo.m.set(OLD, ['from a window not reloaded yet']);
  assert.ok((await r.list('codex', '/a')).includes('from a window not reloaded yet'));
  await tick();
  assert.equal(memo.m.has(OLD), false);
  const empty = memoOf({ [OLD]: [] });
  await R.createPromptRecall({ memo: empty, file: '' }).list('codex', '/a');
  await tick();
  assert.deepEqual([empty.m.has(OLD), empty.m.has(R.KEYS.codex), empty.updates], [false, false, 1], 'an empty old list is only removed');
});

test("a Codex page gets the list from the window's memory as it loads and after each message typed in its conversation, not from the global state", async () => {
  const memo = memoOf();
  const r = R.createPromptRecall({ memo, file: '', timers: timersOf() });
  const listeners = [];
  const conversation = { id: 'th-1', cwd: '/w', on: (fn) => { listeners.push(fn); return () => {}; } };
  /* The window's own listener comes first: chat/index.js adds it as it makes the conversation. */
  conversation.on((ev) => r.recordEvent('codex', ev, conversation.cwd));
  const posts = [];
  const c = host.createCodexChrome({ conversation, engine: () => null, post: (m) => { if (m.type === 'cxChromePrompts') posts.push(m.texts); }, vscode: {}, memo,
    prompts: () => r.list('codex', conversation.cwd) });
  r.record('codex', 'from another conversation', '/elsewhere');
  c.ready();
  await tick();
  assert.deepEqual(posts.pop(), ['from another conversation'], 'as it loads');
  for (const fn of listeners) fn({ type: 'userMessage', text: 'typed here', at: 1 });
  await tick();
  assert.deepEqual(posts.pop(), ['from another conversation', 'typed here'], 'after a message is typed in its conversation');
  for (const fn of listeners) fn({ type: 'userMessage', text: WAKE, at: 2 });
  await tick();
  assert.deepEqual(posts.pop(), ['from another conversation', 'typed here'], "a wake-up's message is not among them");
  assert.equal(memo.updates, 0, "nothing was written: the page had them from the window's memory");
  c.dispose();
});

test('the window records each Codex conversation\'s messages in the same list and gives it to the Codex pages; the page takes it as before', () => {
  const src = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');
  const index = src('index.js');
  assert.match(index, /const PROMPT_KINDS = Object\.freeze\(Object\.keys\(PROMPT_KEYS\)\);/);
  assert.ok(Object.keys(require('../../src/host/prompt-recall').KEYS).includes('codex'), "Codex is one of the agents whose typed messages are kept");
  assert.match(index, /if \(PROMPT_KINDS\.includes\(inner\.engine\)\) \{ const kind = inner\.engine; conv\.on\(\(ev\) => recall\.recordEvent\(kind, ev, conv\.cwd\)\); \}/,
    'the window records each message typed in a Codex conversation as it arrives, including the first message of a new conversation');
  assert.match(index, /createCodexComposer\(\{[^]*?prompts: \(\) => recall\.list\('codex', conv\.cwd\)[^]*?\}\) : null;/);
  assert.match(src('src', 'host', 'codex-composer.js'), /createCodexChrome\(\{ conversation, engine, post: say, vscode, log, memo, prompts, /);
  const chrome = src('src', 'host', 'codex-chrome.js');
  assert.match(chrome, /if \(typed\(ev\)\) Promise\.resolve\(\)\.then\(sendPrompts\);/, 'each typed message sends the page the list again');
  assert.match(chrome, /sendTurnExtras\(\);\n\s*sendPrompts\(\);/, 'the page gets the list when it loads');
  assert.doesNotMatch(chrome + index, /codex-prompt-history|createPromptHistory|codexPrompts/, 'the old list is gone');
  assert.equal(fs.existsSync(path.join(__dirname, '..', '..', 'src', 'host', 'codex-prompt-history.js')), false);
  /* The page: Up in a conversation with no message of its own goes through the list, then its own (as before). */
  const page = chatText.script();
  assert.match(page, /const before = none && LOOK === 'codex' && CH && typeof CH\.prompts === 'function' \? CH\.prompts\(\) : \[\];\n\s*return before\.length \? \[\.\.\.before, \.\.\.ownTexts\(\)\]\.slice\(-200\) : ownTexts\(\);/);
  assert.match(src('media', 'codex-chrome.js'), /else if \(m\.type === 'cxChromePrompts'\) prompts = \(Array\.isArray\(m\.texts\) \? m\.texts : \[\]\)\.filter\(\(t\) => typeof t === 'string'\)\.slice\(-100\)\.map\(\(t\) => t\.slice\(0, 20000\)\);/);
});
