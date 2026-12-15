// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the chat page draws on a Codex conversation's page as Codex Plus draws it, where the shared page's
 * code decides it: the frame of the user's messages, the line of a folded notice and how it opens, a wake-up's badge,
 * a long message's fold, the buttons on the user's messages and a subagent's rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* The declarations of the rule with exactly `selector`, '' for none. */
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('}', at));
};

test("with agentTower.chat.userMessageEdge on, a Codex page's own messages have only the bar down their left edge, as Codex Plus draws them, and a high contrast theme keeps the frame", () => {
  assert.match(rule('body .msg.user .user-box'), /border-top-width: 0;\s*border-right-width: 0;\s*border-bottom-width: 0;/, 'no top, right or bottom line on any agent\'s page');
  assert.doesNotMatch(CSS, /body:not\(\[data-agent="Codex"\]\) \.msg\.user \.user-box \{[^}]*border-top-width: 0;/, 'not only on the other agents\' pages');
  assert.match(rule('body:not([data-agent="Codex"]) .msg.user .user-box'), /border-radius: var\(--at-radius\);/, 'the large corners stay the Claude Code panel\'s new look');
  assert.match(rule('body.vscode-high-contrast .msg.user .user-box'), /border-width: 1px 1px 1px 3px;/);
});

test("on a Codex page a notice's folded line keeps all its words, cut by the page's width, as Codex Plus cuts it", () => {
  const O = require('../../media/agent-own.js');
  const long = 'x'.repeat(300);
  assert.equal(O.asideLine({ label: 'Agent Tower notice', line: long }), `Agent Tower notice: ${long}`, 'no "…" of the page\'s own after 200 characters');
  assert.equal(O.asideLine({ label: 'Hook feedback', text: long }), `Hook feedback: ${'x'.repeat(200)}…`, 'a line other pages fold to keeps its cut');
  assert.match(rule('body[data-agent="Codex"] #log .sys-line > summary'), /white-space: nowrap;\s*overflow: hidden;\s*text-overflow: ellipsis;/);
});

test("on a Codex page a notice opened shows its whole text in place of its line, and a click on the text folds it again, as Codex Plus's bubble does", () => {
  assert.match(rule('body[data-agent="Codex"] #log details.sys-line[open] > summary'), /display: none;/);
  assert.match(PAGE, /const sysText = AGENT === 'Codex' \? target\.closest\('details\.sys-line\[open\] > \.aside-text'\) : null;\n\s*if \(sysText && \(!window\.getSelection\(\) \|\| window\.getSelection\(\)\.isCollapsed\)\) \{\n\s*sysText\.parentElement\.open = false;/);
});

test("on a Codex page a wake-up's badge heads the message on a line of its own, a pill in Codex Plus's greys with no hover, as Codex Plus draws it", () => {
  assert.match(PAGE, /if \(AGENT === 'Codex'\) \{\n\s*if \(entry\.body\.firstChild !== entry\.wake\) entry\.body\.prepend\(entry\.wake\);\n\s*entry\.wake\.removeAttribute\('title'\);/,
    'the first thing in the message, with no hover');
  const pill = rule('body[data-agent="Codex"] .msg.user .bubble > .wake-badge');
  for (const d of ['display: block;', 'margin: 0 0 6px;', 'padding: 0 9px;', 'font-size: 0.85em;', 'line-height: 1.6;', 'border: 1px solid #6b7280;', 'background: #2d2f33;', 'color: #d4d4d8;', 'border-radius: 9999px;']) {
    assert.ok(pill.includes(d), d);
  }
  const light = rule('body.vscode-light[data-agent="Codex"] .msg.user .bubble > .wake-badge');
  assert.match(light, /border-color: #9ca3af;[\s\S]*background: #eef0f3;[\s\S]*color: #374151;/);
  assert.match(CSS, /body\.vscode-high-contrast\[data-agent="Codex"\] \.msg\.user \.bubble > \.wake-badge,\nbody\.vscode-high-contrast-light\[data-agent="Codex"\] \.msg\.user \.bubble > \.wake-badge \{\n\s*border-color: var\(--vscode-contrastBorder\);\n\s*background: transparent;\n\s*color: var\(--vscode-foreground\);/);
});

test("Show more and Show less end with a down arrow on a Codex page, turned over on Show less, for Codex Plus's fold; other pages draw none", () => {
  assert.match(PAGE, /const b = el\('button', cls\);\n\s*b\.append\(document\.createTextNode\(text\), icon\('chevron-down'\)\);/, 'the words, then the arrow');
  assert.match(rule('.msg.user .fold-more .codicon, .msg.user .fold-less .codicon'), /display: none;/);
  assert.match(rule('body[data-agent="Codex"] .msg.user .fold-more .codicon, body[data-agent="Codex"] .msg.user .fold-less .codicon'), /display: inline-block;/);
  assert.match(rule('body[data-agent="Codex"] .msg.user .fold-less .codicon'), /transform: rotate\(180deg\);/);
});

test("on a Codex page your messages have Copy message, its icon alone, which copies the message's words and says Copied, as Codex's own page has it", () => {
  assert.match(PAGE, /entry\.copyMsgBtn = el\('button', 'fork copy-msg'\);\n\s*entry\.copyMsgBtn\.type = 'button';\n\s*entry\.copyMsgBtn\.append\(icon\('copy'\)\);\n\s*entry\.copyMsgBtn\.hidden = AGENT !== 'Codex';/);
  assert.match(PAGE, /const copyWords = \(words\) => \{ entry\.copyMsgBtn\.title = words; entry\.copyMsgBtn\.setAttribute\('aria-label', words\); \};\n\s*copyWords\('Copy message'\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'copy', text: \(entry\.item && entry\.item\.text\) \|\| '' \}\);\n\s*copyWords\('Copied'\);/);
  assert.match(PAGE, /actions\.append\(entry\.copyMsgBtn, entry\.editBtn, entry\.forkBtn, entry\.rewindBtn, entry\.menuBtn\);/, 'before Edit message, as there');
});

test("a subagent's view keeps each change of its state as an event of its own, for a Codex page to draw a row per event as Codex's page does", () => {
  const vm = require('../../src/ui/view-model');
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'subagent', childId: 'th_1', title: 'Verify totals', status: 'running', at: 2 },
    { type: 'subagent', childId: 'th_1', title: 'Verify totals', status: 'running', at: 3, event: { type: 'text', delta: 'checking' } },
    { type: 'subagent', childId: 'th_1', title: '', status: 'done', at: 4 },
  ], s, 10);
  const card = vm.toView(s).items.find((i) => i.kind === 'subagent');
  assert.deepEqual(card.events, [{ status: 'running', at: 2 }, { status: 'done', at: 4 }], 'a start and an end, not the step between');
  let many = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  for (let i = 0; i < 30; i++) many = vm.reduce(many, { type: 'subagent', childId: 'th_2', title: 'Loop', status: i % 2 ? 'done' : 'running', at: i + 1 }, 100);
  assert.equal(vm.toView(many).items.find((i) => i.kind === 'subagent').events.length, 20, 'the latest 20');
});

test("a Codex sub-agent interrupted or not found has ended, and a message one sent is an item of its own that leaves its state as it was", () => {
  const vm = require('../../src/ui/view-model');
  const run = (events) => vm.toView(vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, ...events], vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 10)).items;
  const start = { type: 'subagent', childId: 'th_1', title: 'Verify totals', status: 'running', at: 2 };
  for (const status of ['interrupted', 'unavailable']) {
    const card = run([start, { type: 'subagent', childId: 'th_1', title: 'Verify totals', status, at: 3 }]).find((i) => i.kind === 'subagent');
    assert.deepEqual([card.status, card.said, card.ended], [status, status, 3], `${status} is an end`);
  }
  const items = run([start, { type: 'subagent', childId: 'th_1', title: 'Verify totals', sent: true, at: 3 }]).filter((i) => i.kind === 'subagent');
  assert.equal(items.length, 2, 'a card and the message line');
  assert.deepEqual([items[0].status, items[0].said, items[0].events.length], ['running', 'running', 1], 'the card as it was');
  assert.deepEqual([items[1].childId, items[1].title, items[1].said], ['th_1', 'Verify totals', 'message']);
  const parent = run([{ type: 'subagent', childId: 'th_9', title: '', sent: true, at: 3 }]).filter((i) => i.kind === 'subagent');
  assert.deepEqual(parent.map((i) => [i.said, i.title]), [['message', '']], 'one to a sub-agent not seen yet is the line alone');
  const C = require('../../media/composer.js');
  assert.deepEqual(C.subagentViews(parent), [], 'the line lists no sub-agent of its own in the filter');
  assert.deepEqual(C.subagentViews(items).map((v) => [v.childId, v.status]), [['th_1', 'running']], 'nor changes the state of one listed');
  assert.match(PAGE, /if \(!it \|\| \(it\.kind !== 'tool' && it\.kind !== 'subagent'\) \|\| it\.said === 'message'\) continue;/, 'a name links to its card, not to the line');
});

test("what Codex Plus's audit asked of these messages the group chat already does on a Codex page too", () => {
  const vm = require('../../src/ui/view-model');
  const P = require('../../media/chat.js');
  const codex = (events) => vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 10)).items;
  /* Another conversation's message, a supervisor's too, shows all its lines, a long one folded at foldedMessageLines as
     yours are; no › on its first line. */
  assert.doesNotMatch(PAGE, /peer-toggle|peerOpen/);
  /* A hand-off is what its conversation wrote, a message of that conversation, not a folded line. */
  const handoff = 'Handoff from "Night desk" (opencode:ses_2), passed on by Agent Tower. It is not a message from the user. What it wrote:\nLook at the build.';
  const [h] = codex([{ type: 'userMessage', text: handoff, at: 1 }]);
  assert.deepEqual([h.kind, h.text, h.sender && h.sender.title, h.system], ['user', 'Look at the build.', 'Night desk', undefined]);
  /* The supervisor's badge and its link are gone: a relayed message is the user's, with Relayed by <name> under it. */
  assert.doesNotMatch(PAGE, /打开主管对话|Open the supervisor ↗|Instruction from supervisor/);
  /* The supervisor goes by its title in the list now, the line's only while the list has none, drawn again as the list changes. */
  assert.match(PAGE, /const w = P\.relayWords\(lang, P\.senderName\(sup, titleBy\) \|\| sup\.title, AGENT\);/);
  assert.match(PAGE, /for \(const entry of nodes\.values\(\)\) if \(entry\.sup\) paintSupervisor\(entry\);/);
  assert.equal(P.senderName({ sourceId: 'codex', sessionId: 'S1', title: 'Old name' }, new Map([['codex:s1', 'New name']])), 'New name');
});

test("userMessageColor takes a theme colour, var(--vscode-…), as Agent Tower's setting says, where Codex Plus takes none: kept on purpose", () => {
  const { ownColor } = require('../../src/ui/chat-panel');
  assert.equal(ownColor('var(--vscode-charts-green)'), 'var(--vscode-charts-green)');
  const P = require('../../media/chat.js');
  assert.equal(P.ownColor('var(--vscode-charts-green)'), 'var(--vscode-charts-green)');
});

test("drawing a plan card again keeps the classes Codex's page put on it, so it does not go back to chat.js's look until Codex's page paints it", () => {
  const at = PAGE.indexOf('function fillPlan(entry, item) {');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(body, /const own = \[\.\.\.entry\.el\.classList\]\.filter\(\(c\) => c\.startsWith\('cx-'\)\);\n\s*entry\.el\.className = `plan-card tl state-\$\{item\.state\}`;\n\s*if \(own\.length\) entry\.el\.classList\.add\(\.\.\.own\);/);
});

test("a Codex command's card has Copy command at the top right of the line it ran, under the pointer, copying the command as the line shows it", () => {
  assert.match(PAGE, /entry\.inCopy = el\('button', 'in-copy'\);\n\s*entry\.inCopy\.type = 'button';\n\s*entry\.inCopy\.title = 'Copy command';\n\s*entry\.inCopy\.setAttribute\('aria-label', 'Copy command'\);/);
  assert.match(PAGE, /const line = typeof entry\.inputText === 'string' && entry\.inputText\.startsWith\('\$ '\) \? entry\.inputText\.slice\(2\) : P\.commandOf\(entry\.item && entry\.item\.input\);\n\s*if \(!line\) return;\n\s*api\.postMessage\(\{ type: 'copy', text: line \}\);/);
  assert.match(PAGE, /entry\.inBox\.append\(entry\.inCopy\);/);
  assert.match(PAGE, /if \(entry\.inCopy\) entry\.inCopy\.hidden = AGENT !== 'Codex' \|\| !entry\.copyCmd \|\| entry\.copyCmd\.hidden;/, 'only on a Codex page, and only for a command');
  assert.match(rule('body[data-agent="Codex"] .tool-row.tool-in'), /position: relative;/);
  assert.match(rule('.in-copy'), /position: absolute;\n\s*top: 2px;\n\s*right: 10px;[\s\S]*opacity: 0;/);
  assert.match(CSS, /\n\.tool-in:hover \.in-copy,\n\.in-copy:focus-visible \{\n\s*opacity: 1;\n\}/);
});
