// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a Codex conversation's page draws what the three agents' pages share as the Claude Code panel's new look
 * draws it, as the other agents' pages do: your message's box with its time at the start of its words, a reasoning
 * summary as a thinking row (Thought for Ns), the working line with its dots at the log's end, a turn's work left in
 * the log under no Worked for line, a reply's time on the line below its words, a code block's language named at its
 * top left, an image that cannot be shown saying why, a reply's buttons always shown, the messages sent while a turn
 * runs at the end of the log (Codex's own queue drawn as queued boxes), the idle box reading Ask Codex with its /
 * button, the / and @ lists' widths, the message box with no line over its buttons and the model's name with no fill, a
 * click in the log's empty room focusing the log, named Conversation for screen readers as on the official Codex panel,
 * and a failed or stopped turn's own rows. What only Codex has (a code block's Wrap button, Steer, Turn off queueing)
 * stays.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const PAGE = chatText.script();
const CSS = chatText.style();
const TL = read('codex-timeline.js');
const TL_CSS = read('codex-timeline.css');
const CM = read('codex-messages.js');
const CM_CSS = read('codex-messages.css');

test('your message is the shared box with its time at the start of its words, what went with it above them', () => {
  assert.match(PAGE, /box\.append\(entry\.att, fold, entry\.less\);/);
  assert.ok(!PAGE.includes('box.append(fold, entry.less, entry.att)'), 'no order of its own on a Codex page');
  assert.ok(!CM.includes('entry.el.prepend(entry.meta)'), 'its time is not taken out of the box');
  assert.ok(!CM_CSS.includes('body[data-look="codex"] .msg.user:not(.queued-msg) .user-box'), 'no bubble at the right');
  assert.match(CSS, /\n\.msg\.user \.user-box \{\n\s*border-radius: var\(--at-radius\);/, 'the new look\'s large corners');
});

test('a reasoning summary is a thinking row that says Thought for Ns, as on the other pages', () => {
  assert.equal(CT.unshown({ kind: 'reasoning', id: 'r1' }), false);
  assert.match(PAGE, /function paintThought\(entry\) \{\n\s*if \(!entry\.label \|\| !entry\.item\) return;/);
  assert.match(PAGE, /if \(item\.kind === 'reasoning'\) thoughtModelInto\(entry, item\);/);
  assert.ok(!PAGE.includes('CT.paintReasoning'), 'no Codex heading in its place');
  assert.ok(!/body\.cx-tl #log [^{]*\.tl::before[^{]*\{\s*display: none;/.test(TL_CSS), 'with the new look\'s dot, as every row of the log has it');
});

test('the working line has the new look\'s dots and word at the log\'s end, and no Thinking line of Codex\'s stands for it', () => {
  assert.match(CSS, /\nbody #status\.working \{/);
  assert.match(CSS, /\nbody #log > #status \{/);
  assert.ok(!PAGE.includes('QUEUE_IN_LOG'), 'in the log on every page');
  assert.ok(!PAGE.includes("const lead = head.turnStartedAt ? `${word} · ${seconds(hostNow() - head.turnStartedAt)}` : word;"), 'no line of its own');
  assert.ok(!TL_CSS.includes('#status.working'), 'nothing puts it away');
  assert.ok(!TL.includes('cx-think-line'), 'no Thinking line');
});

test('a turn\'s work stays in the log with no Worked for line, and its reply\'s time is on the line below the reply\'s words', () => {
  assert.ok(!TL.includes('cx-work-line') && !TL.includes('workFolds'), 'no Worked for line, nor the folds it held');
  assert.match(CSS, /\nbody \.msg\.reply\.tl:not\(\.remark\) > \.meta \{\n\s*float: none;\n\s*display: block;/);
  assert.ok(!TL.includes("el('div', 'cx-day')"), 'no separator of Codex\'s between messages far apart');
  assert.match(PAGE, /if \(day !== last && last\) \{/, 'the date line where the day changes');
});

test('a code block\'s head is named at its top left as the new look names it; only the Wrap button is Codex\'s own', () => {
  assert.match(PAGE, /const langName = X\.codeLangName\(lang \? lang\[1\] : '', code \? code\.textContent : ''\);/);
  assert.match(CSS, /\n\.code > \.code-lang \{\n\s*top: 6px;\n\s*left: 10px;/);
  assert.match(PAGE, /if \(LOOK === 'codex'\) addWrapButton\(wrap, !unwrappedBlocks\.has\(block\+\+\)\);/);
});

test('an image a reply\'s page cannot show says why, and a reply\'s buttons show as on the other pages', () => {
  assert.match(PAGE, /else img\.replaceWith\(imageNote\(src, got\.reason\)\);/);
  assert.ok(!PAGE.includes('imageBlank'));
  assert.ok(CSS.includes('\nbody[data-agent] .msg.reply > .reply-acts > .reply-act {\n  opacity: 0;\n}'), 'shown at rest only under the last reply, as on the other pages and under Codex\'s latest turn');
});

test('the messages sent while a turn runs wait at the end of the log, Codex\'s own queue as queued boxes with Steer among their buttons', () => {
  const paint = /function paintAgentQueue\(q\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /const row = relayed \|\| el\('div', 'msg user queued-msg'\);/);
  assert.match(paint, /row\.append\(box, el\('span', 'queued-state', W\.label\), acts\);/);
  assert.match(paint, /act\('steer', 'arrow-up', W\.steer, /, 'Steer stays, Codex\'s own');
  assert.match(PAGE, /const rows = \[\.\.\.heldRows\(\{ \.\.\.h, held \}\), \.\.\.queued\.map\(\(q\) => \(\{ key: queuedRowKey\('queued', q, q\.at \? stamp\(q\.at\) : ''\), said: true, draw: \(\) => queuedBox\(q\) \}\)\)\];/);
});

test('the idle box reads Ask Codex, with the / button, and the / and @ lists as wide as the new look draws them', () => {
  assert.match(PAGE, /if \(!busy\) input\.placeholder = AGENT === 'Claude Code' \? 'Ask Claude' : `Ask \$\{AGENT\}`;/);
  assert.match(PAGE, /slashBtn\.hidden = !anyCommand;/);
  assert.match(CSS, /\n#menu\[data-kind="slash"\] \{\n\s*--menu-widest: 44em;/);
  assert.match(CSS, /\n#menu\[data-kind="at"\] \{\n\s*--menu-widest: 56em;/);
});

test('the message box has no line over its buttons and the model\'s name has no fill', () => {
  const tools = /\n#tools \{([^}]*)\}/.exec(CSS)[1];
  assert.match(tools, /padding: 0 5px 5px;/);
  assert.doesNotMatch(tools, /border-top/);
  assert.match(CSS, /\n\.model-pill \{\n\s*padding: 0 4px;\n\s*background: transparent;\n\}/);
  assert.ok(!CSS.includes('ring-label'), 'no share beside the ring');
});

test('a click in the log\'s empty room focuses the log, and a failed or stopped turn ends with the new look\'s rows', () => {
  assert.match(PAGE, /\n  log\.tabIndex = 0;\n  log\.setAttribute\('role', 'region'\);\n  log\.setAttribute\('aria-label', LOOK === 'codex' \? 'Conversation' :/, "the log, Conversation as on Codex's panel");
  assert.match(PAGE, /if \(item\.turnError === true && item\.system !== true\) fillTurnError\(entry, item\);/);
  assert.match(PAGE, /if \(item\.reason !== 'aborted' \|\| stoppedCallEnds\(item\.turn\)\) \{/);
  assert.match(PAGE, /const x = exited && typeof exited === 'object' \? exited : null;/, 'the box of a program that quit');
  assert.ok(!TL_CSS.includes('cx-error-card'), 'no card of Codex\'s for a failed turn');
});
