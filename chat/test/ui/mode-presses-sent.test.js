// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Shift+Tab pressed several times on a Codex or an OpenCode page before the host has answered: each press goes to the
 * host, the last one too when it comes back to the mode the host named last, so that the mode the page ends on is the
 * one the conversation is put in. The page's handler of a change of the mode, run on stand-ins: a change is sent, and
 * the mode it sent is then the one the next press is compared with. A Claude Code page numbers its picks
 * (claude-mode-picks.test.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The part of chat.js from `from` up to `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

const HANDLERS = partOf('  for (const [id, sel] of Object.entries(optionSels)) {\n    sel.addEventListener(\'change\'', '  /* ---------- attachments ---------- */');

/* A page of `agent` whose mode the host last named `current`, with OpenCode's own permission modes shown or not
   (`perm`): the messages it sends for the presses that set the mode to each of `presses` in turn, the host answering
   none of them meanwhile. */
function pressed({ agent, perm = false, current, presses }) {
  const sent = [];
  const listeners = {};
  const sel = { value: current, dataset: { current }, addEventListener: (type, fn) => { listeners[type] = fn; } };
  const make = new Function('optionSels', 'perm', 'AGENT', 'MPK', 'CH', 'api', 'modePicksSent', 'modePickAt', 'stepCycle', HANDLERS);
  make({ mode: sel }, { shown: perm }, agent, null, agent === 'Codex' ? {} : null, { postMessage: (m) => sent.push(m) }, 0, 0, undefined);
  for (const v of presses) { sel.value = v; listeners.change(); }
  return { sent, current: sel.dataset.current };
}

test('a Codex page sends every press, the one back to the mode the host named last too', () => {
  const r = pressed({ agent: 'Codex', current: 'ask', presses: ['auto-review', 'ask'] });
  assert.deepEqual(r.sent, [{ type: 'setOption', id: 'mode', value: 'auto-review', inPage: true }, { type: 'setOption', id: 'mode', value: 'ask', inPage: true }]);
  const round = pressed({ agent: 'Codex', current: 'full-access', presses: ['ask', 'auto-review', 'full-access'] });
  assert.deepEqual(round.sent.map((m) => m.value), ['ask', 'auto-review', 'full-access'], 'round the three modes and back');
});

test('an OpenCode page sends every press, with its own permission modes shown and without', () => {
  const shown = pressed({ agent: 'OpenCode', perm: true, current: 'build', presses: ['plan', 'build'] });
  assert.deepEqual(shown.sent, [{ type: 'setPermissionMode', mode: 'plan' }, { type: 'setPermissionMode', mode: 'build' }]);
  const plain = pressed({ agent: 'OpenCode', current: 'build', presses: ['plan', 'build'] });
  assert.deepEqual(plain.sent, [{ type: 'setOption', id: 'mode', value: 'plan' }, { type: 'setOption', id: 'mode', value: 'build' }]);
});

test('the mode sent is the one the next press is compared with: picking it again sends nothing', () => {
  for (const agent of ['Codex', 'OpenCode']) {
    const r = pressed({ agent, perm: agent === 'OpenCode', current: 'a', presses: ['b', 'b'] });
    assert.equal(r.sent.length, 1, agent);
    assert.equal(r.current, 'b', agent);
  }
  assert.equal(pressed({ agent: 'Codex', current: 'a', presses: ['a'] }).sent.length, 0, 'the mode the host named, picked with nothing on its way, is not sent');
});
