// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The log as the agents' panels' list of messages (media/chat.js, chat.css): a region named for the session,
 * Conversation on Codex's page, that a click on its empty room or Tab gives the focus to, with no ring, and no handler
 * of the page's that moves that focus on to the message box. Enter with the focus on it answers the request waiting,
 * as both panels do.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const slice = (from, to) => {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim().slice(0, 50)}`);
  return PAGE.slice(a, b);
};

test('the log is a region named for the session that a click on its empty room gives the focus to, with no ring', () => {
  assert.match(PAGE, /\n {2}log\.tabIndex = 0;\n {2}log\.setAttribute\('role', 'region'\);\n {2}log\.setAttribute\('aria-label', AGENT === 'Codex' \? 'Conversation' : `\$\{AGENT\} session`\);\n/,
    "Claude Code session, OpenCode session, or Conversation on Codex's page, in the order of Tab");
  assert.match(CSS, /\n#log:focus \{\n {2}outline: none;\n\}\n/, 'no ring, as on both panels');
});

test('no click on the log moves its focus on to the message box', () => {
  const handlers = [];
  const re = /\n {2}log\.addEventListener\('click', /g;
  for (let m; (m = re.exec(PAGE));) {
    const end = PAGE.indexOf('\n  });\n', m.index);
    const line = PAGE.indexOf('\n', m.index + 1);
    handlers.push(PAGE.slice(m.index, PAGE.slice(m.index, line).trim().endsWith(');') ? line : end));
  }
  assert.ok(handlers.length >= 1, 'the page has click handlers on the log');
  for (const h of handlers) assert.ok(!/\binput\.focus\(/.test(h), `no handler focuses the box: ${h.trim().slice(0, 60)}`);
  assert.ok(!PAGE.includes('const LOG_CONTROLS'), 'no list of what a click on the log may leave the focus on');
});

test('Enter with the focus on the log answers the request waiting, as from nowhere on the page', () => {
  assert.match(PAGE, /const active = document\.activeElement === log \? document\.body : document\.activeElement;\n\s*if \(!RC\.entersAnswer\(e, \{ active, box: input, body: document\.body, listOpen: !!menu \}\)\) return;/,
    "Claude Code's page: its card's lit answer, as from nowhere");
  assert.match(PAGE, /const at = document\.activeElement;\n\s*const on = openPermission\(at === log \? undefined : at\);\n\s*if \(on && \(at === log \? !menu && !on\.el\.classList\.contains\('folded'\) : P\.enterAnswers\(at, input, on\.el, !!menu\)\) && answerFirst\(on\)\) \{ e\.preventDefault\(\); return; \}/,
    'the other pages: the oldest request waiting, unless its card is folded');
  assert.match(PAGE, /if \(ask && !typing && \(at === document\.body \|\| at === log \|\| ask\.el\.contains\(at\)\) && can\) \{ e\.preventDefault\(\); answerAsk\(ask, true\); return; \}/,
    "the answer picked on Claude Code's question card");
});

