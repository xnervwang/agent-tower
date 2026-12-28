// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for media/claude-out-hints.js, claude-out-hints.css and their wiring in media/chat.js, which keep some of git's
 * lines in a command's output out of sight on Claude Code and OpenCode pages, as the Claude Code panel's new look does.
 * A git command's warnings about line endings fold into one line above the rest of the output, and git status's advice
 * is left out of a folded output and counted in its "N more lines".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const OH = require('../../media/claude-out-hints.js');
const OL = require('../../media/claude-out-lines.js');
const { OUTPUTS } = require('../../../test/vscode/chat/helper/stand-in-turns/claude-call-outputs.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-hints.css'), 'utf8');
const warning = (f) => `warning: in the working copy of '${f}', LF will be replaced by CRLF the next time Git touches it`;

test('when a git command that touches files first prints more than three line ending warnings, they fold into their count', () => {
  const w = OH.warnings(OUTPUTS.commit.command, OUTPUTS.commit.output);
  assert.deepEqual([w.lines.length, w.words, w.rest], [5, '5 line ending warnings', '[main 1a2b3c4] Add the sums\n 5 files changed, 40 insertions(+)']);
  assert.equal(OH.warnings('git add -A', [1, 2, 3].map((i) => warning(`${i}.js`)).join('\n')), null, 'three or fewer show as they are');
  assert.equal(OH.warnings('npm test', [1, 2, 3, 4].map((i) => warning(`${i}.js`)).join('\n')), null, 'only a git command that touches files');
  assert.ok(OH.warnings('cd repo && git -C sub --no-pager checkout main', [1, 2, 3, 4].map((i) => warning(`${i}.js`)).join('\n')), 'after a cd, and with -C and --no-pager');
  const old = ['warning: LF will be replaced by CRLF in a.js.', 'The file will have its original line endings in your working directory',
    'warning: CRLF will be replaced by LF in b.js.', 'warning: LF will be replaced by CRLF in c.js.', 'warning: LF will be replaced by CRLF in d.js.', 'done'].join('\n');
  const o = OH.warnings('git add .', old);
  assert.deepEqual([o.lines.length, o.words, o.rest], [5, '4 line ending warnings', 'done'], 'with git\'s older wording, the line after a warning goes into the fold but is not counted');
  assert.equal(OH.warnings('git add .', `x\n${[1, 2, 3, 4].map((i) => warning(`${i}.js`)).join('\n')}`), null, 'only warnings it prints first');
});

test('git status\'s advice is left out of a folded output and counted with the hidden lines', () => {
  const text = OL.trimmed(OUTPUTS.status.output);
  const base = OL.foldOf(OUTPUTS.status.command, text);
  assert.deepEqual([base.hidden, base.total], [9, 14], 'the page folds it as a listing');
  const f = OH.fold(OUTPUTS.status.command, text, base);
  assert.deepEqual(f.hints, [2, 4, 5, 8, 10], 'the blank lines and the advice among the lines it shows');
  assert.deepEqual([f.hidden, f.total, f.head.split('\n').length], [7, 14, 12], 'seven lines out of sight, five of them advice among the twelve lines of the head');
  assert.equal(f.rest, '\nno changes added to commit (use "git add" and/or "git commit -a")');
  assert.deepEqual([...OH.hints('git status', ['On branch x', '', 'You are in the middle of a rebase', '  (use "git rebase --continue" ...)'])], [], 'none while git is in the middle of something');
  assert.equal(OH.fold('git log', text, base), base, 'any other command keeps the ordinary fold');
  assert.equal(OH.fold(OUTPUTS.status.command, text, null), null, 'an output that does not fold shows whole');
  const short = ['On branch main', '', 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)',
    '\tmodified:   a.js', '\tmodified:   b.js', '\tmodified:   c.js', '\tmodified:   d.js', '\tmodified:   e.js'];
  assert.equal(OH.fold('git status', short.join('\n'), { head: '', hidden: 1, rest: '', total: short.length }), null, 'with three or fewer lines hidden the output shows whole');
  assert.deepEqual([OH.status(OUTPUTS.status.command, text, base), OH.status('git status', short.join('\n'), { head: '', hidden: 1 })], [true, true], 'a git status with advice that folds has tabs two characters wide, whether it is shown whole or not');
  assert.deepEqual([OH.status('git log', text, base), OH.status(OUTPUTS.status.command, text, null), OH.status(OUTPUTS.status.command, text, { head: '', hidden: 1, tail: '' })], [false, false, false],
    'none for another command, for an output that does not fold, or for one folded over its middle');
});

/* Just enough of a document for hide() and paintWarnings(). */
function fakeDoc() {
  const doc = {
    createElement(tag) {
      const e = {
        tagName: tag.toUpperCase(), ownerDocument: doc, className: '', hidden: false, children: [], parentNode: null, isConnected: true, text: '', listeners: {},
        get classList() { const el = this; const list = () => el.className.split(' ').filter(Boolean); return { contains: (k) => list().includes(k), toggle: (k, on) => { el.className = (on ? [...new Set([...list(), k])] : list().filter((x) => x !== k)).join(' '); } }; },
        set textContent(v) { this.text = String(v); },
        get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this.text; },
        append(...n) { for (const c of n) { this.children.push(c); c.parentNode = this; } },
        before(...n) { const p = this.parentNode; const i = p.children.indexOf(this); p.children.splice(i, 0, ...n); for (const c of n) c.parentNode = p; },
        querySelector(sel) { const k = sel.replace(/^\./, ''); return this.children.find((c) => c.className.split(' ').includes(k)) || null; },
        addEventListener(t, fn) { this.listeners[t] = fn; },
        click() { if (this.listeners.click) this.listeners.click({ stopPropagation() {} }); },
      };
      return e;
    },
  };
  return doc;
}

test('hide() hides the advice among the lines drawn, and shows them again for a fold without it', () => {
  const doc = fakeDoc();
  const pre = doc.createElement('pre');
  for (let i = 0; i < 5; i++) { const l = doc.createElement('span'); l.className = 'out-line'; pre.append(l); }
  OH.hide(pre, { hints: [1, 3] });
  assert.deepEqual(pre.children.map((l) => [l.hidden, l.className]), [[false, 'out-line'], [true, 'out-line out-hint'], [false, 'out-line'], [true, 'out-line out-hint'], [false, 'out-line']]);
  OH.hide(pre, null);
  assert.ok(pre.children.every((l) => !l.hidden));
});

test('paintWarnings() draws the count and Open in editor above the output; pressed, the count shows the warnings and reads Show less', () => {
  const doc = fakeDoc();
  const wrap = doc.createElement('div');
  const pre = doc.createElement('pre');
  wrap.append(pre);
  const entry = { outPre: pre };
  let opened = 0;
  const w = OH.warnings(OUTPUTS.commit.command, OUTPUTS.commit.output);
  OH.paintWarnings(entry, w, () => { opened += 1; });
  const [bar, lines] = wrap.children;
  assert.deepEqual([bar.className, lines.className, wrap.children[2]], ['out-warn', 'out-warn-lines', pre], 'the line and the warnings over the output');
  const [count, open] = bar.children;
  assert.deepEqual([count.className, count.textContent, open.className, open.textContent, lines.hidden], ['out-more', '5 line ending warnings', 'out-open', 'Open in editor', true]);
  count.click();
  assert.deepEqual([count.textContent, lines.hidden, lines.textContent.split('\n').length], ['Show less', false, 5]);
  count.click();
  assert.deepEqual([count.textContent, lines.hidden], ['5 line ending warnings', true]);
  open.click();
  assert.equal(opened, 1);
  OH.paintWarnings(entry, null);
  assert.equal(bar.hidden, true, 'an output with no warnings has no such line');
});

test('chat.js draws them on a Claude Code or OpenCode page only, for a command that did not fail', () => {
  assert.match(PAGE, /const OH = CF && window\.ClaudeOutHints \? window\.ClaudeOutHints : null;\n\s*const warned = OH \? OH\.warnings\(command, result\) : null;\n\s*if \(warned\) result = warned\.rest;/);
  assert.match(PAGE, /const warnsOf = hook\('outWarnings'\);\n\s*if \(warnsOf\) warnsOf\(entry, warned, it\);/);
  assert.match(PAGE, /function outWarnings\(entry, warned, it\) \{\n\s*if \(window\.ClaudeOutHints\) window\.ClaudeOutHints\.paintWarnings\(entry, warned, /);
  assert.match(PAGE, /const base = OH \? OH\.fold\(command, text, CF\.foldOf\(command, text, ps\)\) : CF\.foldOf\(command, text, ps\);/);
  assert.match(PAGE, /fold = fold\.hints \|\| fold\.diff \? null : CF\.unfold\(fold, entry\.outPresses\);/, 'pressing the count of a status whose advice is hidden shows the whole output');
  assert.match(PAGE, /if \(OH\) OH\.hide\(entry\.outPre, fold\);\n\s*if \(OH\) entry\.outPre\.classList\.toggle\('out-status', OH\.status\(command, result, CF\.foldOf\(command, result, ps\)\)\);/);
  assert.match(SHEET, /\.tool-out\.out-lined pre\.out-status \{\n\s*tab-size: 2;/);
  assert.match(SHEET, /\.tool-out \.out-warn \{\n\s*display: flex;[\s\S]*?margin: -2px 0 2px;/);
  assert.match(SHEET, /\.tool-out \.out-line\.out-hint\[hidden\] \{\n\s*display: none;/);
  assert.ok(at('claude-out-hints.js') >= 0 && at('claude-out-hints.js') < at('chat.js'));
  assert.ok(at('claude-out-hints.css') > at('chat.css') && at('claude-out-hints.css') > at('claude-call-marks.css'));
});
