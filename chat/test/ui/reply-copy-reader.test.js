// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what a screen reader hears when the Copy under a reply is pressed (media/chat.js), on each agent's page.
 * A page whose button has the Claude Code panel's words, a Claude Code or a Codex page, keeps the button's name while
 * it shows the check and says Copied to clipboard, as the panel does; an OpenCode page's button is named Copied for that
 * time and says nothing besides. The page's own lines are run: its words for the button and what a click on it does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { el, icon } = require('./codex-fake-page.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const line = (re) => { const m = re.exec(PAGE); assert.ok(m, String(re)); return m[0]; };
/* The button's words, from the hook the page has (opencode-chat.js replyCopy on an OpenCode page). */
const WORDS = line(/\n {2}const replyCopy = hook\('replyCopy'\);\n {2}const REPLY_COPY = [^\n]*\n/);
/* The click's branch for the Copy button, up to the one for Bookmark. */
const CLICK = line(/\n( *)if \(act\.classList\.contains\('reply-copy'\)\) \{\n[\s\S]*?\n\1\} else toggleMark\(entry\);\n/);

/* The Copy button of `agent`'s page pressed once: { name, title, said, sent } while it shows the check, and the name
   it has again once its time is up. */
function press(agent) {
  const act = el('button', 'reply-act reply-copy');
  const said = [];
  const sent = [];
  const timers = [];
  const run = new Function('AGENT', 'hook', 'act', 'entry', 'api', 'icon', 'sayToReader', 'toggleMark', 'setTimeout',
    `${WORDS} act.title = REPLY_COPY; act.setAttribute('aria-label', REPLY_COPY_NAME); ${CLICK}`);
  run(agent, pageHook({ AGENT: agent }), act, { item: { id: 'r-1', text: 'The answer.' } }, { postMessage: (m) => sent.push(m) }, icon, (w) => said.push(w), () => assert.fail('not Bookmark'),
    (fn, ms) => timers.push({ fn, ms }));
  const shown = { name: act.getAttribute('aria-label'), title: act.title, copied: act.classList.contains('copied'), said, sent, ms: timers.map((t) => t.ms) };
  for (const t of timers) t.fn();
  return { ...shown, after: act.getAttribute('aria-label') };
}

test('on a Claude Code page the Copy under a reply keeps its name and tells a screen reader Copied to clipboard', () => {
  const p = press('Claude Code');
  assert.deepEqual(p.sent, [{ type: 'copy', text: 'The answer.' }]);
  assert.equal(p.copied, true);
  assert.equal(p.name, 'Copy response to clipboard');
  assert.deepEqual(p.said, ['Copied to clipboard']);
  assert.deepEqual(p.ms, [2000]);
  assert.equal(p.after, 'Copy response to clipboard');
});

test('a Codex page, whose Copy has the Claude Code panel\'s words, tells a screen reader the same', () => {
  const p = press('Codex');
  assert.equal(p.name, 'Copy response to clipboard', 'the name stays while it shows the check');
  assert.deepEqual(p.said, ['Copied to clipboard'], 'so the reader is told it copied');
  assert.deepEqual(p.ms, [2000]);
});

test("an OpenCode page's Copy is named Copied while it shows the check and says nothing besides", () => {
  const p = press('OpenCode');
  assert.equal(p.name, 'Copied');
  assert.equal(p.title, 'Copied');
  assert.deepEqual(p.said, []);
  assert.deepEqual(p.ms, [1500]);
  assert.equal(p.after, 'Copy the reply');
});
