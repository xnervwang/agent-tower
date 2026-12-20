// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the thinking rows of a Claude Code or OpenCode page, drawn as the Claude Code panel's new look draws them:
 * shown, folded, written "Thinking…" while they run and "Thought for Ns" or "Thought" after, Ctrl+O opening or closing
 * them all; and the folded lines of notices, hook feedback and subagent reports shown with them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('a thinking row says Thinking… while it runs, then Thought for Ns when how long is known, else Thought', () => {
  assert.equal(P.thoughtLabel(true, 4000), 'Thinking…');
  assert.equal(P.thoughtLabel(false, 4300), 'Thought for 4s');
  assert.equal(P.thoughtLabel(false, 4600), 'Thought for 5s');
  assert.equal(P.thoughtLabel(false, 120), 'Thought for 1s', 'at least a second, as the panel writes it');
  assert.equal(P.thoughtLabel(false, 0), 'Thought for 1s');
  assert.equal(P.thoughtLabel(false, null), 'Thought');
  assert.equal(P.thoughtLabel(false, -5), 'Thought', 'a time that went backwards says nothing of how long');
  assert.equal(P.thoughtLabel(false, NaN), 'Thought');
});

test('Ctrl+O, with no other key, opens every thinking row, or closes them once all are open: anywhere on a Claude Code or OpenCode page, with the focus out of a text field on a Codex page', () => {
  const body = { tagName: 'BODY' };
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'o' }, body), true);
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'O' }, body), true);
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'щ', keyCode: 79 }, body), true, 'by its key code where the keyboard layout gives another character, as Claude Code\'s panel does');
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'o' }, { tagName: 'TEXTAREA' }), false, 'typing in a Codex page\'s message box');
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'o' }, { tagName: 'DIV', isContentEditable: true }), false);
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'o' }, { tagName: 'TEXTAREA' }, true), true, 'also in the message box of a Claude Code or OpenCode page, where the panel takes it too');
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'o' }, { tagName: 'DIV', isContentEditable: true }, true), true);
  assert.equal(P.thoughtsKey({ metaKey: true, key: 'o' }, body), false, 'Ctrl alone, on macOS too, as the panel checks');
  assert.equal(P.thoughtsKey({ ctrlKey: true, shiftKey: true, key: 'o' }, body), false);
  assert.equal(P.thoughtsKey({ ctrlKey: true, altKey: true, key: 'o' }, body), false);
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'p' }, body), false);
  assert.equal(P.thoughtsKey({ ctrlKey: true, key: 'o', defaultPrevented: true }, body), false);
  assert.equal(P.thoughtsOpen([true, false, true]), true, 'one is closed: all open');
  assert.equal(P.thoughtsOpen([false, false]), true);
  assert.equal(P.thoughtsOpen([true, true]), false, 'all are open: all close');
  assert.match(PAGE, /const THOUGHT_ROWS = 'details\.reasoning:not\(\.aside\):not\(\.other-raw\)';/);
  assert.match(PAGE, /const thoughtsAnywhere = AGENT !== 'Codex';\n\s*if \(P\.thoughtsKey\(e, document\.activeElement, thoughtsAnywhere\)\) \{\n\s*const rows = \[\.\.\.log\.querySelectorAll\(THOUGHT_ROWS\)\];\n\s*if \(thoughtsAnywhere\) \{ e\.preventDefault\(\); keyThoughts\(rows\); return; \}\n\s*if \(rows\.length\) \{ e\.preventDefault\(\); const open = P\.thoughtsOpen\(rows\.map\(\(r\) => r\.open\)\); for \(const r of rows\) r\.open = open; \}/,
    'the page sets every thinking row, and only those, from it, on every agent\'s page; a Claude Code or OpenCode page takes the key with no row too, as the panel does, and keeps what it set for the rows to come (thoughts-after-ctrl-o.test.js)');
  assert.match(PAGE, /\n\s*summary\.title = 'Ctrl\+O opens or closes all thoughts\.';/, 'each row names the key over it');
});

test('a Claude Code page shows its thinking rows and its folded notice lines', () => {
  assert.doesNotMatch(CSS, /body\[data-agent="Claude Code"\] details\.reasoning[^{]*\{\s*display: none;/, 'no rule hides them');
  assert.ok(!PAGE.includes("n.matches('details.reasoning')"), 'they join the line down the reply as the other rows do');
  assert.match(PAGE, /entry\.label = el\('span', 'label', 'Thinking'\);\n\s*summary\.append\(entry\.time, entry\.label\);/);
});

test('the page writes a row again when the next row of its turn comes or the turn ends, and only a row it saw run gets a time', () => {
  assert.match(PAGE, /if \(item\.kind === 'reasoning'\) paintThought\(entry\);/);
  assert.match(PAGE, /fill\(entry, item\);\n\s*\} catch \(err\) \{\n\s*turnBroke\(item, err\);\n\s*return;\n\s*\}\n\s*if \(brokenTurns\.has\(brokenKey\(item\)\)\) hideTurn\(brokenKey\(item\)\);\n\s*if \(thinking\.size\) paintThinking\(item\.at\);\n\s*\}/, 'a row after it ends it at that row\'s time');
  assert.match(PAGE, /if \(h\.status === 'idle'\) turnEnded\(\);\n\s*if \(thinking\.size\) paintThinking\(hostNow\(\)\);/, 'and so does a change of status');
  assert.match(PAGE, /if \(running\) \{ if \(!resetting\) entry\.thoughtLive = true; thinking\.add\(entry\); \}/, 'a replayed row is not one it saw run');
  assert.match(PAGE, /const ms = typeof item\.durationMs === 'number' \? item\.durationMs\n\s*: entry\.thoughtLive && entry\.thoughtEnd != null && typeof item\.at === 'number' \? entry\.thoughtEnd - item\.at : null;/,
    'the time the agent gives comes first');
  assert.match(PAGE, /put\(entry\.label, P\.thoughtLabel\(running, ms\)\);/);
});

test('a reasoning event that says how long the model thought gives its row that time', () => {
  const vm = require('../../src/ui/view-model');
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  for (const ev of [{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'reasoning', delta: 'Let me see.' }, { type: 'reasoning', delta: ' Done.', durationMs: 4200 }]) s = vm.reduce(s, ev, 2);
  const r = s.items.find((i) => i.kind === 'reasoning');
  assert.deepEqual([r.text, r.durationMs], ['Let me see. Done.', 4200]);
  let t = vm.reduce(vm.initialState(), { type: 'turnStart', turnId: 't1', at: 1 });
  t = vm.reduce(t, { type: 'reasoning', delta: 'Hm.' }, 2);
  assert.equal(t.items.find((i) => i.kind === 'reasoning').durationMs, undefined, 'none given: none kept');
  assert.equal(P.thoughtLabel(false, r.durationMs), 'Thought for 4s');
});

test("a thinking row has its time, its delay after your message and the model before its words; so do your messages and their pinned copy", () => {
  const vm = require('../../src/ui/view-model.js');
  const st = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-sonnet-5-5', effort: 'medium' },
    { type: 'reasoning', delta: 'Let me see', at: 1100 }, { type: 'reasoning', delta: ' more', at: 1200 }], vm.initialState(), 1300);
  const row = st.items.find((it) => it.kind === 'reasoning');
  assert.equal(row.rowModel, 'sonnet-5-5 medium', "the turn's model with its effort, taken once");
  assert.ok(PAGE.includes("if (item.kind === 'reasoning') thoughtModelInto(entry, item);"), 'on every agent\'s page');
  assert.ok(PAGE.includes("entry.rowModel = el('span', 'call-figures');\n      entry.label.before(entry.rowModel);"), 'between the delay and the words');
  assert.match(CSS, /\nbody details\.reasoning > summary > \.call-figures \{\n\s*margin-right: 8px;/);
  assert.ok(!/body:not\(\[data-agent="Codex"\]\) \.msg\.user:not\(\.peer\) \.meta \.time/.test(CSS), "your messages' times are not hidden");
  assert.ok(!/details\.reasoning\.tl > summary > :is\(\.time, \.elapsed\)/.test(CSS), "nor a thinking row's");
  assert.ok(PAGE.includes('if (pinText.dataset.time !== at) pinText.dataset.time = at;'), "the pinned copy's words carry its time");
  assert.match(CSS, /\nbody:not\(\[data-off~="timestamps"\]\) #pinned:not\(\.peer\) \.pinned-text::before \{\n\s*content: attr\(data-time\);/,
    "the pinned copy's time at the start of its first line, the words wrapping under it");
});

test("the pinned copy's time leaves its first line as high as the others, as your messages' times in the log do", () => {
  /* In a smaller monospace font on the words' line height, the time's line is taller than the words' wherever the two
     fonts sit differently on the baseline (Consolas beside Segoe UI on Windows), and the pinned copy's two lines with
     it. */
  const at = CSS.indexOf('\nbody:not([data-off~="timestamps"]) #pinned:not(.peer) .pinned-text::before {');
  assert.ok(at >= 0, "chat.css has the rule of the pinned copy's time");
  const body = CSS.slice(at, CSS.indexOf('}', at));
  assert.match(body, /\n\s*font-size: var\(--at-stamp-size\);/, "in the times' smaller font");
  assert.match(body, /\n\s*line-height: 1;/, 'on a line of its own font size, inside the line of the words');
});

test("the pinned copy's time is its own inline box, so a line can break between the time and the words", () => {
  /* With the time drawn as text run on into the words, nothing between them could end a line, and a pin too narrow for
     the time and the first word on one line cut that word after a letter or two ("16:26:54 R" over "eply fro…"). */
  const sel = '\nbody:not([data-off~="timestamps"]) #pinned:not(.peer) .pinned-text::before {';
  const at = CSS.indexOf(sel);
  const body = CSS.slice(at, CSS.indexOf('}', at));
  assert.match(body, /\n {2}content: attr\(data-time\);\n {2}display: inline-block;\n/, 'an inline-block, like the time of your message in the log');
  assert.match(CSS, /\nbody:not\(\[data-off~="timestamps"\]\) #pinned:not\(\.peer\) \.pinned-text\[data-time=""\]::before \{\n {2}display: inline;\n\}/,
    'with an empty time it is inline, not a box, which would leave the first line empty above a word too long for it');
  const MEDIA = path.join(__dirname, '..', '..', 'media');
  for (const f of fs.readdirSync(MEDIA).filter((n) => n.endsWith('.css'))) {
    const text = fs.readFileSync(path.join(MEDIA, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of text.matchAll(/([^{}]*\.pinned-text[^{}]*::before[^{}]*)\{([^}]*)\}/g)) {
      if (!/\bdisplay\s*:/.test(m[2])) continue;
      const head = m[1].trim().replace(/\s+/g, ' ');
      assert.ok(f === 'chat.css' && (head.endsWith('.pinned-text::before') || head.endsWith('.pinned-text[data-time=""]::before')), `${f}: ${head} sets how the time is drawn`);
    }
  }
});
