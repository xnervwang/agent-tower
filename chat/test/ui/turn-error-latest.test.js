// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what Try again under a failed turn sends and where the failed rows keep their buttons, on a Claude Code or
 * OpenCode page, as the Claude Code panel's new look does: Try again sends "Try again" while every turn so far failed,
 * and the panel's words asking the agent to go on once a turn did not; Copy and the way on stand at rest under the
 * latest failed row only, an earlier one showing Copy while the pointer or the focus is on it and no way on.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};
const GO_ON = 'The server or the connection failed. Continue from where you left off. This doesn\u2019t approve anything new.';

function run(events, engine = 'claude') {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine }, 1);
  for (const ev of events) s = vm.reduce(s, ev, ev.at || 1);
  return s;
}
const failed = (id, text, at) => [{ type: 'turnStart', turnId: id, at }, { type: 'userMessage', text, at },
  { type: 'turnEnd', turnId: id, reason: 'error', error: { kind: 'unavailable', message: 'API Error: Connection refused' }, at: at + 1 }];

test('Try again sends "Try again" while every turn of the conversation failed, as the panel sends it', () => {
  const one = run(failed('t1', 'Reply with the word hello.', 1));
  assert.equal(P.againWords(one.items), 'Try again', 'the first turn failed');
  const two = run([...failed('t1', 'Reply with the word hello.', 1), ...failed('t2', 'Try again', 5)]);
  assert.equal(P.againWords(two.items), 'Try again', 'and so did the one Try again sent');
  assert.notEqual(P.againWords(two.items), 'Reply with the word hello.', 'not the first message once more');
});

test('after a turn that did not fail, Try again sends the panel\'s words asking the agent to go on', () => {
  const s = run([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'Say hi.', at: 1 },
    { type: 'text', delta: 'Hi.', at: 2 }, { type: 'turnEnd', turnId: 't1', reason: 'done', at: 2 },
    ...failed('t2', 'Now say bye.', 5)]);
  assert.ok(s.items.some((it) => it.kind !== 'user' && it.kind !== 'notice' && it.kind !== 'aside' && it.kind !== 'figures'), 'the first turn left a reply');
  assert.equal(P.againWords(s.items), GO_ON);
  assert.equal(P.againWords([{ kind: 'user', turn: 't1', text: 'from a peer', sender: { title: 'x' } },
    { kind: 'notice', turn: 't1', level: 'error', turnError: true, text: 'x' }]), GO_ON, 'a message not of yours is not a failed turn of yours');
  assert.equal(P.againWords([]), 'Try again');
});

test('the latest failed row is the one no reply, step or message of yours follows', () => {
  const rows = (...r) => r.map((x) => ({ fail: x === 'f', later: x !== '-' }));
  assert.equal(P.latestFailure(rows('u', 'f', 'u', 'f')), 3, 'the second failure, not the first');
  assert.equal(P.latestFailure(rows('u', 'f', '-')), 1, 'a row that is not a message (the working line) does not count');
  assert.equal(P.latestFailure(rows('u', 'f', 'u')), -1, 'once you sent another message, no failure is the latest');
  assert.equal(P.latestFailure(rows('u', 'r')), -1);
  assert.equal(P.latestFailure([]), -1);
});

test('the failed row\'s Try again and Copy error under a system line send what againWords gives, with its hover', () => {
  const fill = body('fillTurnError');
  assert.match(fill, /const asked = P\.againWords\(ordered\.map\(\(x\) => x\.item\)\);/, 'Try again sends what againWords gives');
  assert.doesNotMatch(fill, /P\.turnMessage\(userEntries\.map\(\(u\) => u\.item\), entry\.item && entry\.item\.turn\)/, 'not the turn\'s message once more');
  assert.match(fill, /entry\.fail\.again\.title = asked === P\.AGAIN_WORDS \? '' : `Sends \\u201c\$\{asked\}\\u201d`;/, 'with the hover the panel gives it');
  const acts = body('errorActions');
  assert.match(acts, /api\.postMessage\(\{ type: 'send', text: P\.againWords\(ordered\.map\(\(x\) => x\.item\)\) \}\)/);
});

test('markLines marks the latest failed row, and only it keeps Copy, Bookmark and the way on at rest', () => {
  assert.match(body('markLines'), /const latest = P\.latestFailure\(kids\.map\(\(n\) => \{[\s\S]*?\}\)\);\n\s*for \(const n of kids\) if \(n\.classList\.contains\('turn-error'\)\) n\.classList\.toggle\('last-fail', n === kids\[latest\]\);/);
  assert.match(CSS, /\nbody:not\(\[data-agent="Codex"\]\) \.turn-error:not\(\.last-fail\) \.error-way \{\n\s*display: none;\n\}/);
  assert.match(CSS, /\nbody:not\(\[data-agent="Codex"\]\) \.turn-error:not\(\.last-fail\) :is\(\.error-copy, \.error-bookmark\) \{\n\s*opacity: 0;\n\}/);
  /* Under an earlier failed row they show with the pointer or the focus on it, or at rest once it is bookmarked. */
  assert.match(CSS, /\nbody:not\(\[data-agent="Codex"\]\) \.turn-error:not\(\.last-fail\):is\(:hover, :focus-within\) :is\(\.error-copy, \.error-bookmark\),\nbody:not\(\[data-agent="Codex"\]\) \.turn-error:not\(\.last-fail\):has\(\.error-bookmark\.on\) :is\(\.error-copy, \.error-bookmark\) \{\n\s*opacity: 1;\n\}/);
});
