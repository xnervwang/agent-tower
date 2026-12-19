// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled prompt that fired, on a Claude Code page, as the Claude Code panel draws it: a box headed by a clock and
 * what fired it ("Scheduled task started", "Loop woke up"), the prompt's words under the head, folded under Show more
 * when long, and no badge; one the program fired without giving its words stays the line that says what fired it. Its
 * words, read back from the transcript once the prompt has fired, take the place of the prompt's empty message. The
 * Codex and OpenCode pages fold a wake-up's prompt to a line as before. /rewind's list, and Edit prompt and retry, take
 * the messages typed into the conversation that have words, as the panel's do.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const LM = require('../../media/line-msg.js');
const X = require('../../media/claude-extras.js');
const VM = require('../../src/ui/view-model.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const EXTRAS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const WOKE = { kind: 'user', wakeup: true, fired: 'Scheduled task started', text: 'Post the count of passing tests.' };

test('on a Claude Code page a scheduled prompt with words keeps its box; the other pages fold it to a line as before', () => {
  assert.equal(LM.lineOf(WOKE, false, true), null, 'a Claude Code page (`mark`) draws its box');
  assert.equal(LM.lineOf(WOKE, true, true), null, 'in Chinese badges too');
  assert.equal(LM.lineOf({ ...WOKE, fired: 'Loop woke up' }, false, true), null, 'a wake-up a ScheduleWakeup set as well');
  const empty = LM.lineOf({ ...WOKE, text: '' }, false, true);
  assert.deepEqual([empty.label, empty.mark], ['Scheduled task started', true], 'without its words, the line that says what fired it');
  const other = LM.lineOf(WOKE);
  assert.deepEqual([other.kind, other.label, other.preview], ['wake', 'Scheduled wake-up', 'Post the count of passing tests.'], 'a Codex or OpenCode page');
});

test('a row whose line went, as a prompt\'s does once its words come, has no line and folds as a message does', () => {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const el = fakeEl('div');
  el.className = 'msg user';
  const entry = { el };
  assert.equal(LM.paint(entry, { ...WOKE, text: '' }, { doc, time: '10:42', mark: true }), true);
  assert.equal(LM.paint(entry, WOKE, { doc, time: '10:42', mark: true }), false);
  assert.equal(entry.lineHead, null);
  assert.doesNotMatch(el.className, /\bline-(?:msg|mark|open)\b/);
  assert.match(PAGE, /const had = !!entry\.lineHead;\n\s*if \(LM\.paint\(entry, item, \{[^\n]*\}\)\) entry\.unfolded = true;\n\s*else if \(had && AGENT === 'Claude Code'\) entry\.unfolded = false;/,
    'the page folds it again: it was shown whole while it was a line');
});

test('its box is the panel\'s box of a prompt nobody typed: the page\'s colour inside a hairline all round, no bar', () => {
  const rule = (sel) => {
    const at = CSS.indexOf(`${sel} {`);
    assert.ok(at >= 0, `no rule for ${sel}`);
    return CSS.slice(at, CSS.indexOf('}', at));
  };
  assert.match(rule('body[data-agent="Claude Code"] #log .msg.user.fired'), /--own-bg: var\(--page-bg\);/);
  const box = rule('body:not(.vscode-high-contrast)[data-agent="Claude Code"] #log .msg.user.fired .user-box');
  assert.match(box, /border: 1px solid color-mix\(in srgb, var\(--at-fg\) 19%, transparent\);/);
  assert.match(box, /padding-left: 11px;/);
  assert.match(rule('body.vscode-high-contrast[data-agent="Claude Code"] #log .msg.user.fired .user-box'), /border-width: 1px;/);
});

test('its words fold as the panel folds a scheduled prompt\'s, past 60px under its head, not by the lines a message you send folds at', () => {
  assert.match(PAGE, /const FIRED_WORDS = 60;\n\s*function firedRoom\(entry\) \{\n\s*if \(AGENT !== 'Claude Code' \|\| !entry\.el\.classList\.contains\('fired'\)\) return 0;/,
    'only a Claude Code page\'s scheduled prompt');
  assert.match(PAGE, /return entry\.meta\.getBoundingClientRect\(\)\.height \+ \(parseFloat\(cs\.marginTop\) \|\| 0\) \+ \(parseFloat\(cs\.marginBottom\) \|\| 0\);/, 'its head, with its margins');
  assert.match(PAGE, /const max = folded \? `\$\{head \? Math\.round\(head \+ FIRED_WORDS\) : foldAt \* line\}px` : '';/, 'folded, the head and 60px of its words show');
});

const claude = (engine, events) => VM.reduceAll([{ type: 'ui.agent', engine }, ...events], null, 1000);
const fire = (text, more = {}) => ({ type: 'userMessage', text, at: 2000, synthetic: true, origin: 'scheduled', wakeup: 'schedule_wakeup', messageId: 'fire-1', ...more });

test('the words a Claude Code prompt\'s record gives later take the place of its empty message, in its turn and at its time', () => {
  const s = claude('claude', [
    { type: 'userMessage', text: 'Fix the loader.', at: 1000, messageId: 'u1' },
    { type: 'turnStart', turnId: 't2', at: 2000, unsolicited: true, origin: 'scheduled' },
    fire(''),
    { type: 'text', delta: 'Twelve tests pass.', at: 2500 },
    fire('Post the count of passing tests.', { at: 2600 }),
  ]);
  const woke = s.items.filter((it) => it.kind === 'user' && it.wakeup);
  assert.equal(woke.length, 1, 'one row for the prompt');
  assert.deepEqual([woke[0].text, woke[0].fired, woke[0].at, woke[0].turn, woke[0].messageId], ['Post the count of passing tests.', 'Scheduled task started', 2000, 't2', 'fire-1']);
  const again = claude('claude', [fire(''), fire('Look again.', { messageId: 'fire-2' })]);
  assert.equal(again.items.filter((it) => it.kind === 'user' && it.wakeup).length, 2, 'a prompt under another id is a row of its own');
});

test('/rewind lists, and Edit prompt and retry takes the last of, the messages typed that have words, as the panel\'s list', () => {
  const list = [
    { id: 'a', text: 'Fix the loader.', at: 1 },
    { id: 'b', text: 'Run the tests.', at: 2 },
    { id: 'c', text: 'Green on main.', at: 3, sender: '' },
    { id: 'd', text: 'The docs build is green.', at: 4, sender: 'job' },
    { id: 'e', text: 'Look at the deploy again.', at: 5, wakeup: true },
    { id: 'f', text: '', at: 6, wakeup: true },
    { id: 'g', text: 'Passes again.', at: 7, origin: 'peer' },
    { id: 'h', text: 'Found it.', at: 8, origin: 'subagent-report', sender: 'subagent' },
    { id: 'i', text: 'Halfway.', at: 9, origin: 'subagent-message', sender: 'subagent' },
    { id: 'j', text: 'Counted 12 files.', at: 10, origin: 'task-notification', sender: 'subagent' },
    { id: 'k', text: '   ', at: 11 },
    { id: 'l', text: 'Still sending.', at: 12, sending: true },
    { id: 'm', text: 'Taken back.', at: 13, hidden: true },
    { id: 'n', text: '/review now', at: 14 },
  ];
  assert.deepEqual(X.typedMessages(list).map((m) => m.id), ['a', 'b', 'c', 'd', 'n'],
    'a supervisor\'s and what Agent Tower passes on stay, as typed records; no scheduled prompt, no other conversation\'s, subagent\'s or task\'s, none empty, unsent or taken back');
  assert.deepEqual(X.typedMessages(null), []);
  assert.match(EXTRAS, /function drawRewind\(\) \{\n\s*const list = typedMessages\(typeof deps\.userMessages === 'function' \? deps\.userMessages\(\) : \[\]\);/);
  assert.match(EXTRAS, /function editLastPrompt\(\) \{\n\s*const list = typedMessages\(typeof deps\.userMessages === 'function' \? deps\.userMessages\(\) : \[\]\);/);
  assert.match(PAGE, /userMessages: \(\) => userEntries\.filter\(\(u\) => u\.item && u\.item\.id\)\.map\(\(u\) => \(\{ id: u\.item\.id, text: String\(u\.item\.text \|\| ''\), at: u\.item\.at,\n\s*wakeup: u\.item\.wakeup === true, origin: u\.item\.origin \|\| '', sender: \(u\.item\.sender && u\.item\.sender\.kind\) \|\| '', sending: u\.item\.sending === true,\n\s*hidden: u\.item\.hidden === true \}\)\),/,
    'the page gives what the list is picked by');
});
