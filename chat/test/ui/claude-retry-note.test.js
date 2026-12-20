// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The working line while Claude Code retries a model call, as the Claude Code panel's new look writes its spinner row
 * and the note under it: the mapper takes the attempts the program allows and why it retries from its api_retry
 * message (src/engines/claude/mapper.js retryReason), the view model keeps them (src/ui/view-model.js), and the page
 * writes "No answer from the server" on the row and "Retrying in 15s · attempt 7 of 15" under it (media/retry-note.js,
 * retry-note.css, chat.js renderStatus).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../../../src/engines/claude/mapper.js');
const vm = require('../../src/ui/view-model');
const RN = require('../../media/retry-note.js');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '../../media');
const CSS = fs.readFileSync(path.join(MEDIA, 'retry-note.css'), 'utf8');
const CHAT = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const T = '2026-03-04T05:06:07.000Z';
const AT = Date.parse(T);

const retryOf = (...msgs) => {
  const m = M.createMapper({ now: () => AT });
  const out = [];
  for (const msg of msgs) out.push(...m.feed(msg));
  return out.filter((e) => e.type === 'retry');
};
const msg = (o) => ({ type: 'system', subtype: 'api_retry', timestamp: T, ...o });

test('an api_retry message gives the attempts the program allows and why it retries', () => {
  const [ev] = retryOf(msg({ attempt: 7, max_retries: 15, retry_delay_ms: 15000, error_status: null, error: 'unknown',
    no_response: { waited_ms: 60000, retry_wait_ms: 60000 } }));
  assert.equal(ev.attempt, 7);
  assert.equal(ev.maxAttempts, 15);
  assert.equal(ev.waitMs, 15000);
  assert.equal(ev.reason, 'noAnswer');
  assert.equal(ev.hears, undefined, 'the program has not said it sends requests');
  const [later] = retryOf({ type: 'system', subtype: 'status', status: 'requesting' }, msg({ attempt: 1, max_retries: 10, retry_delay_ms: 500, error_status: 529, error: 'overloaded' }));
  assert.equal(later.reason, 'overloaded');
  assert.equal(later.hears, true, 'once it said it sends a request');
  const [none] = retryOf(msg({ attempt: 1, retry_delay_ms: 500 }));
  assert.equal('maxAttempts' in none, false);
  assert.equal('reason' in none, false);
});

test('why a call is retried, as the panel names it', () => {
  const r = (o) => M.retryReason({ attempt: 1, max_retries: 10, error_status: null, error: 'unknown', ...o });
  assert.equal(r({ error: 'overloaded', error_status: 529 }), 'overloaded');
  assert.equal(r({ error: 'server_error', error_status: 503 }), 'serverError');
  assert.equal(r({ error_status: 500 }), 'serverError');
  assert.equal(r({ no_response: { waited_ms: 1 } }), 'noAnswer');
  assert.equal(r({ attempt: 2 }), '', 'a failed connection with no status is not named before the third attempt');
  assert.equal(r({ attempt: 3 }), 'noAnswer');
  assert.equal(r({ attempt: 1, max_retries: 1 }), 'noAnswer', 'or before the last attempt the program allows');
  assert.equal(r({ attempt: 5, max_retries: undefined }), '', 'and not without the number of attempts');
  assert.equal(r({ attempt: 5, error: 'rate_limit', error_status: 429 }), '', 'a rate limit is not named');
  assert.equal(r({ attempt: 5, error_status: undefined }), '', 'nor a failure whose status the program left out');
});

test('the view model keeps the reason, the attempts allowed and whether the program says when it sends', () => {
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: AT }, AT);
  s = vm.reduce(s, { type: 'retry', attempt: 7, waitMs: 15000, maxAttempts: 15, reason: 'noAnswer', hears: true, at: AT }, AT);
  const r = vm.head(s).retry;
  assert.equal(r.attempt, 7);
  assert.equal(r.maxAttempts, 15);
  assert.equal(r.reason, 'noAnswer');
  assert.equal(r.hears, true);
  s = vm.reduce(s, { type: 'retry', attempt: 1, waitMs: 500, at: AT }, AT);
  assert.equal('reason' in vm.head(s).retry, false);
  assert.equal('hears' in vm.head(s).retry, false);
});

test('the note under the row: the time left, the attempt and of how many', () => {
  const r = { at: 1000, waitMs: 15000, attempt: 7, maxAttempts: 15 };
  assert.equal(RN.noteWords(r, 1000), 'Retrying in 15s · attempt 7 of 15');
  assert.equal(RN.noteWords(r, 1500), 'Retrying in 15s · attempt 7 of 15', 'the seconds left are rounded up');
  assert.equal(RN.noteWords(r, 16000), 'Retrying · attempt 7 of 15', 'no time once it is due');
  assert.equal(RN.noteWords({ ...r, attempt: 16 }, 1000), 'Retrying in 15s · attempt 16', 'no "of" past the attempts allowed');
  assert.equal(RN.noteWords({ at: 0, waitMs: 4000, attempt: 2 }, 0), 'Retrying in 4s · attempt 2', 'nor without them');
  assert.equal(RN.noteWords({ at: 0, waitMs: 90000, attempt: 1, maxAttempts: 10 }, 0), 'Retrying in 1m 30s · attempt 1 of 10');
  assert.equal(RN.waitWords(2 * 3600 * 1000 + 5 * 60000), '2h 5m');
  assert.equal(RN.waitWords(59000), '59s');
});

test('the row names the reason with its dots still until 2 seconds after the retry is due', () => {
  const r = { at: 0, waitMs: 10000, attempt: 3, maxAttempts: 10, reason: 'noAnswer' };
  assert.deepEqual(RN.reasonOf(r, 0), { words: 'No answer from the server', warns: true, still: true });
  assert.deepEqual(RN.reasonOf(r, 11999), { words: 'No answer from the server', warns: true, still: true });
  assert.equal(RN.lapsed(r, 11999), false);
  assert.equal(RN.lapsed(r, 12000), true, 'a program that does not say when it sends has sent it by then');
  assert.equal(RN.reasonOf(r, 12000), null);
  assert.deepEqual(RN.reasonOf({ ...r, hears: true }, 12000), { words: 'No answer from the server', warns: true, still: false },
    'one that says when it sends keeps the reason, its dots moving');
  assert.equal(RN.lapsed({ ...r, hears: true }, 60000), false);
  assert.equal(RN.overAt(r), 12000, 'when it is over');
  assert.equal(RN.overAt({ ...r, hears: true }), Infinity);
  assert.equal(RN.overAt(null), Infinity);
  assert.deepEqual(RN.reasonOf({ ...r, reason: 'overloaded' }, 0), { words: 'Server overloaded', warns: false, still: true });
  assert.deepEqual(RN.reasonOf({ ...r, reason: 'serverError' }, 0), { words: 'Server error', warns: false, still: true });
  assert.equal(RN.reasonOf({ ...r, reason: undefined }, 0), null);
  assert.equal(RN.reasonOf({ ...r, reason: 'toString' }, 0), null);
});

test('a screen reader is told when a retry begins and when its reason changes', () => {
  const kept = { attempt: Infinity, reason: '' };
  const r = { at: 0, waitMs: 4000, attempt: 1, maxAttempts: 10 };
  assert.equal(RN.speech(kept, r), 'Retrying · attempt 1 of 10');
  assert.equal(RN.speech(kept, r), '');
  assert.equal(RN.speech(kept, { ...r, attempt: 2 }), '');
  assert.equal(RN.speech(kept, { ...r, attempt: 3, reason: 'noAnswer' }), 'No answer from the server. Retrying · attempt 3 of 10');
  assert.equal(RN.speech(kept, { ...r, attempt: 4, reason: 'noAnswer' }), '');
  assert.equal(RN.speech(kept, null), '');
  assert.equal(RN.speech(kept, { ...r, attempt: 4 }), 'Retrying · attempt 4 of 10', 'a retry after none begins again');
});

/* Just enough of an element for paint(). */
function fakeLine() {
  const kids = [];
  const attrs = new Map();
  const doc = { createElement: () => ({ className: '', textContent: '', remove() { const i = kids.indexOf(this); if (i >= 0) kids.splice(i, 1); } }) };
  return {
    kids, dataset: {}, ownerDocument: doc,
    get lastElementChild() { return kids[kids.length - 1] || null; },
    appendChild(n) { const i = kids.indexOf(n); if (i >= 0) kids.splice(i, 1); kids.push(n); return n; },
    querySelector(sel) { const m = /^:scope > \.([\w-]+)$/.exec(sel); assert.ok(m, sel); return kids.find((k) => k.className === m[1]) || null; },
    toggleAttribute(a, on) { if (on) attrs.set(a, ''); else attrs.delete(a); },
    setAttribute(a, v) { attrs.set(a, v); },
    removeAttribute(a) { attrs.delete(a); },
    hasAttribute: (a) => attrs.has(a),
  };
}

test('paint marks the line and puts the note last, and takes them away with the retry', () => {
  const el = fakeLine();
  const words = { className: 'st-word', textContent: 'Clauding…' };
  const time = { className: 'st-time', textContent: '12s', hidden: false };
  el.appendChild(words);
  el.appendChild(time);
  const r = { at: 0, waitMs: 15000, attempt: 7, maxAttempts: 15, reason: 'noAnswer' };
  RN.paint(el, r, 0);
  assert.equal(el.dataset.retry, 'warns');
  assert.equal(words.textContent, 'No answer from the server', 'the reason in the word\'s place');
  assert.equal(time.hidden, true, 'and no time after it');
  assert.ok(el.hasAttribute('data-retry-still') && el.hasAttribute('data-retry-note'));
  assert.equal(el.lastElementChild.className, 'st-note');
  assert.equal(el.lastElementChild.textContent, 'Retrying in 15s · attempt 7 of 15');
  const note = el.lastElementChild;
  el.appendChild({ className: 'focus-clock' });
  RN.paint(el, { ...r, reason: 'serverError', hears: true }, 18000);
  assert.equal(el.lastElementChild, note, 'the same note, moved back to the end');
  assert.equal(el.dataset.retry, 'quiet');
  assert.ok(!el.hasAttribute('data-retry-still'), 'its dots move 2 seconds after it was due');
  words.textContent = 'Clauding…';
  time.hidden = false;
  RN.paint(el, { ...r, reason: undefined }, 0);
  assert.equal(el.dataset.retry, undefined, 'no reason, no data-retry');
  assert.ok(words.textContent === 'Clauding…' && time.hidden === false, 'and the word and the time as the line has them');
  assert.ok(el.hasAttribute('data-retry-note'));
  RN.paint(el, null, 0);
  assert.ok(!el.kids.includes(note) && !el.hasAttribute('data-retry-note') && !el.hasAttribute('data-retry-still'));
});

test('the page paints its working line with it on a Claude Code or OpenCode page, and no longer writes the old line', () => {
  assert.ok(at('retry-note.js') >= 0 && at('retry-note.js') < at('chat.js'), 'loaded before chat.js');
  assert.ok(at('retry-note.css') > at('chat.css') && at('retry-note.css') > at('claude-look.css') && at('retry-note.css') < at('claude-view-under.css'));
  assert.match(CHAT, /const RN = AGENT !== 'Codex' && window\.ChatRetryNote \? window\.ChatRetryNote : null;/);
  assert.match(CHAT, /RN\.lapsed\(head\.retry, now\)/);
  /* The note goes when the retry is over, in a redraw timed for it, not at the next tick of the once-a-second clock. */
  assert.match(CHAT, /RN\.lapsed\(head\.retry, now\) \? null : head\.retry;\n\s*redrawAt\(r \? RN\.overAt\(r\) - now : Infinity\);/);
  assert.match(CHAT, /RN\.paint\(statusEl, null, 0\); \}\n\s*redrawAt\(Infinity\);/, 'and none is left set once no turn runs');
  assert.match(CHAT, /retryTimer = setTimeout\(\(\) => \{ retryTimer = 0; renderStatus\(\); \}, Math\.min\(Math\.max\(0, ms\) \+ 10, 0x7fffffff\)\);/);
  assert.match(CHAT, /paintFocusClock\(right\);\n[^\n]*\n\s*if \(RN\) RN\.paint\(statusEl, r, now\);/, 'after the line\'s own words');
  assert.doesNotMatch(CHAT, /Retrying, attempt/);
  assert.doesNotMatch(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'), /#status\.retry\b/);
});

const ruleOf = (sel) => {
  const i = CSS.indexOf(`${sel} {`);
  assert.ok(i >= 0, `a rule for ${sel}`);
  return CSS.slice(i, CSS.indexOf('}', i));
};

test('the note is in the quiet ink at 12/13 of the chat\'s size, lined up with the row\'s words, on a line of its own', () => {
  assert.match(ruleOf('body:not([data-agent="Codex"]) #status[data-retry-note]'), /flex-wrap: wrap;/);
  const note = ruleOf('body:not([data-agent="Codex"]) #status > .st-note');
  for (const d of ['flex: 0 0 100%;', 'padding-left: 20px;', 'color: var(--cc-quiet);', 'font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13);',
    'font-variant-numeric: tabular-nums;']) assert.ok(note.includes(d), d);
  const dots = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
  assert.match(dots, /#status \.st-dots \{[^}]*width: 13px;[^}]*margin-right: 7px;/, 'the dots and the room after them make the 20px');
});

test('the row\'s dots take the quiet ink, or the warning colour with the words in the strong ink, and stand still', () => {
  assert.match(ruleOf('body:not([data-agent="Codex"]) #status.working[data-retry]'), /--st-dots: var\(--cc-quiet\);/);
  assert.match(ruleOf('body:not([data-agent="Codex"]) #status.working[data-retry="warns"]'), /--st-dots: var\(--cc-warning-mark\);/);
  assert.match(ruleOf('body:not([data-agent="Codex"]) #status.working[data-retry="warns"] > .st-word'), /color: var\(--cc-ink-strong\);/);
  assert.match(ruleOf('body:not([data-agent="Codex"]) #status[data-retry-still] .st-dots i'), /animation: none;/);
});
