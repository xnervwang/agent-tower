// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a Codex conversation's page draws its calls as the other agents' pages draw them, the Claude Code panel's
 * new look: each call a row of its own with the new look's dot and time line, a command's card as `$ ` and the command
 * with what it printed, No output and the exit code at the row's end, a long output folded to its first lines with Open
 * in editor, an edit's lines side by side and the line joining the steps of a turn; a Codex call named by its kind of
 * call (Shell, Edit, Update plan, Agent) and its command without the shell's wrapper; a plan update drawn with its list;
 * no line gathering a turn's calls; a sub-agent's row keeping the shared box with a button that opens its own
 * conversation; and a message from another conversation keeping its sender on the line over its box and a
 * supervisor's line under it. What only Codex has on those rows (Copy output, a stopped command's Stopped end, why a
 * change shows no lines, the everyday detail mode) stays.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const PAGE = chatText.script();
const CSS = chatText.style();
const TL = read('codex-timeline.js');
const TL_CSS = read('codex-timeline.css');
const COMPOSER = read('codex-composer.js');
const CM = read('codex-messages.js');
const CM_CSS = read('codex-messages.css');
const CT = require('../../media/codex-timeline.js');

/* The rules of a stylesheet from the comment that opens them up to the one that opens the next. */
const section = (css, head, next) => { const a = css.indexOf(head); assert.ok(a >= 0, head); const b = css.indexOf(next, a + head.length); assert.ok(b > a, next); return css.slice(a, b); };

test("a Codex call's row is drawn as the other agents' calls are: the new look's command card, exit code, No output and long output on every page", () => {
  assert.match(PAGE, /\n\s*const ccShell = P\.isShell\(item\.name\) && prompt == null;/, 'a command opens as the Claude Code panel shows one');
  assert.match(PAGE, /\n\s*entry\.exitAtEnd = code != null;/, 'its exit code ends its row');
  assert.match(PAGE, /Codex: \/\^\$\/ \}\);/, 'a command that printed nothing says No output');
  assert.match(PAGE, /const silentWords = P\.isShell\(item\.name\) \? SILENT_SHELL\[AGENT\] : null;/);
  assert.match(PAGE, /const shut = P\.isShell\(item\.name\) && !named && prompt == null && !asking;/, 'closed while its permission request waits');
  assert.match(PAGE, /const foldOf = \(text\) => \{\n\s*if \(!CF\) return P\.headFold\(text\);\n\s*const base = OH \? OH\.fold\(command, text, CF\.foldOf\(command, text, ps\)\) : CF\.foldOf\(command, text, ps\);\n\s*return diffKinds \? OD\.fold\(command, text, base\) : base;\n\s*\};[\s\S]{0,1200}let fold = shell && !entry\.outAll && !live \? foldOf\(result\) : null;/, 'a long output folded to its first lines, with Open in editor');
  assert.match(PAGE, /const split = SIDES \? \(\) => SIDES\.of\(entry\.diffBox, change\) : \(\) => false;/, "an edit's lines side by side where its box is wide enough");
  assert.match(PAGE, /const draw = \(\) => drawChange\(entry\.diffBox, change, split\(\)[,)]/);
  assert.match(PAGE, /\(!!change && item\.state === 'done'\)/, 'a change that went through shows only its lines');
  assert.ok(!/NEW_LOOK && (?:row|P\.isShell|!!change)/.test(PAGE), 'none of it kept from a Codex page');
  const rows = section(CSS, '/* ---------- the rest of the new look, on every page ---------- */', '/* An open request or question over the message box');
  assert.ok(!/data-look="(?:codex|panel)"/.test(rows), 'the new look\'s call rows, on every page');
  assert.ok(!/O\.commandEnd|O\.commandFooter/.test(PAGE), "no Success or Exit code line of Codex's own under the output");
});

test("the steps of a Codex turn are joined by the new look's line, each a row of its own with its dot and time line, no line gathering them", () => {
  const marks = /function markLines\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(marks, /if \(row && !n\.classList\.contains\('reply'\)\) steps\.push\(n\);/);
  assert.ok(!marks.includes('NEW_LOOK'), 'on every page');
  assert.match(marks, /!\(b\.contains\('cx-tl'\) && n\.classList\.contains\('cx-unshown'\)\) && !n\.classList\.contains\('cx-in-banner'\)/,
    "a row Codex's page puts away, as in a stopped turn, does not cut the line");
  assert.match(PAGE, /menuOpen: \(\) => !!menu, lines: \(\) => markLines\(\) \}\)/, 'the timeline part redraws the line after a repaint of its own');
  assert.match(PAGE, /picked\.push\(f\); \}, lines: \(\) => markLines\(\) \}\)/, 'and so does the composer part');
  for (const [name, src] of [['timeline', TL], ['composer', COMPOSER]]) {
    assert.match(src, /function repaint\(\) \{\n {6}paintTimeline\(\);\n {6}if \(typeof deps\.lines === 'function'\) deps\.lines\(\);\n {4}\}/, `${name}: repaint redraws the line`);
    assert.equal((src.match(/[^\w.]paintTimeline\(\);/g) || []).length, 1, `${name}: its own repaints go through repaint`);
  }
  assert.ok(!/body\.cx-tl #log [^{]*\.tl::before[^{]*\{\s*display: none;/.test(TL_CSS), "a Codex row keeps the dot and the line down the left");
  assert.ok(!/body\.cx-tl #log \.tool\.cx-call > \.meta/.test(TL_CSS), 'and its time line');
  assert.equal(CT.activityGroups, undefined, 'no group of calls');
  assert.equal(CT.repeatRuns, undefined, 'no run of calls');
  assert.ok(!TL.includes('cx-group-line') && !TL.includes('cx-rep-line'), 'no line over them');
});

test('a Codex call is named by its kind of call, a read, a search or a listing by what it did, a command without the shell round it', () => {
  assert.match(PAGE, /const CODEX_CALL_NAMES = Object\.freeze\(\{ shell: 'Shell', apply_patch: 'Edit', todowrite: 'Update plan', websearch: 'Web search', read: 'Read', task: 'Agent',/);
  assert.match(PAGE, /entry\.name\.textContent = asking \? 'Question' : named \? named\.name : callName\(item\);/);
  assert.match(PAGE, /O\.callHead\(item\)/, 'a read, a search or a listing by what Codex read it as');
  assert.equal(CT.callWords, undefined, "no words of Codex's own over the row");
  assert.match(TL, /if \(entry\.name\.textContent === 'Shell' && entry\.summary\.textContent !== line\) \{ entry\.summary\.textContent = line; entry\.summary\.title = line; \}/,
    'a command without the shell round it');
  assert.equal(CT.unshown({ kind: 'tool', name: 'todowrite' }), false, 'a plan update is a row with its list');
});

test("a Codex sub-agent's row keeps the shared box, and a button on it opens the sub-agent's own conversation", () => {
  assert.ok(!TL.includes('cx-child-line'), "no line of Codex's own in its place");
  assert.ok(!TL_CSS.includes('.tool.cx-child > :not(.cx-child-line)'), 'nothing put away');
  assert.match(TL, /const b = el\('button', 'tool-act cx-child-open'\);/);
  assert.match(TL, /deps\.api\.postMessage\(\{ type: 'openConversation', sourceId: 'codex', sessionId: id \}\);/);
});

test("a message from another conversation keeps its sender on the line over its box and a supervisor's line under it, on a Codex page too", () => {
  assert.ok(!CM.includes("el('div', 'cx-head')"), 'no line of its own at the top of the box');
  assert.ok(!CM_CSS.includes('.cx-head'), 'nor its look');
  assert.ok(!CM_CSS.includes('body[data-look="codex"] .msg.user.supervisor'), "a supervisor's message in the colours every page gives it");
  assert.match(PAGE, /entry\.box\.before\(entry\.meta\);\n\s*entry\.meta\.prepend\(box\);/, "the sender's name on the line over the box");
  assert.match(PAGE, /entry\.box\.after\(box\);/, "the supervisor's line under it");
});

test("what only Codex has on a call's row stays: Copy output, a stopped command's Stopped end, why a change shows no lines, the everyday detail mode", () => {
  const tool = /    function paintTool\(entry, item\) \{([\s\S]*?)\n    \}\n/.exec(TL)[1];
  assert.match(tool, /copyOutput\(entry, item\)/);
  assert.match(tool, /put\(entry\.endWords, STOPPED_END\);/);
  assert.match(tool, /paintEmptyDiff\(entry, item\)/);
  assert.match(tool, /const noOpen = prose\(\) && \(shell \|\| item\.name === 'apply_patch'\);/);
  assert.ok(!/markIcon|callWords|putSummary|paintStats|\btip\(/.test(tool), "nothing of Codex's own row: no icon, no words, no counts, no tips");
});

test("a call that waits for your answer has the blue ringed dot of the Claude Code panel on a Codex page too", () => {
  assert.match(CSS, /body\[data-look="codex"\] \.tl\.state-running\.waiting::before, body\[data-look="codex"\] \.tool\.asking::before \{\n\s*background: var\(--at-theme-focus, var\(--vscode-focusBorder\)\);/);
});
