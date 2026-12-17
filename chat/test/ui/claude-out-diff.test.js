// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for media/claude-out-diff.js, claude-out-diff.css and their wiring in media/chat.js, which draw a unified diff
 * that a command printed in its output box on Claude Code and OpenCode pages, as the Claude Code panel's new look does.
 * Each line is marked by its kind, the + or - at the start of a hunk's line is set apart, and the lines about the file
 * between the diff's first line and its hunk fold under a count.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const OD = require('../../media/claude-out-diff.js');
const OL = require('../../media/claude-out-lines.js');
const CD = require('../../media/claude-card-diff.js');
const { OUTPUTS } = require('../../../test/vscode/chat/helper/stand-in-turns/claude-call-outputs.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-diff.css'), 'utf8');
const LINES = OUTPUTS.diff.output.split('\n');

test('kinds() labels the lines about the file and the hunk header, and each line of the hunk by its sign', () => {
  assert.deepEqual(OD.kinds(OUTPUTS.diff.command, LINES),
    ['about', 'about', 'about', 'about', 'about', 'same', 'removed', 'added', 'same', 'same', 'same', 'same']);
  assert.equal(OD.kinds('git diff --word-diff', LINES), null, 'a diff of words has none');
  assert.equal(OD.kinds('git log', ['commit 1a2b3c4', 'Author: someone', '', '    Add the sums']), null, 'an output with no hunk has none');
  const two = ['commit 1a2b3c4', '', '    Add', '', 'diff --git a/x b/x', 'index 1..2 100644', '--- a/x', '+++ b/x', '@@ -1 +1,2 @@', ' a', '+b', 'more words'];
  const k2 = OD.kinds('git show', two);
  assert.deepEqual(two.map((_, i) => k2[i] || '-'),
    ['-', '-', '-', '-', 'about', 'about', 'about', 'about', 'about', 'same', 'added', '-'], 'a line after the hunk\'s counted lines is not part of it');
  const off = ['@@ -1,2 +1,2 @@', '-a', '\\ No newline at end of file', '+b', ' c'];
  assert.deepEqual(OD.kinds('git diff', off), ['about', 'removed', 'same', 'added', 'same'], 'git\'s note about a missing newline does not count toward the hunk\'s counts');
});

test('fold() keeps the first line and the hunk in sight and folds the four lines about the file between them', () => {
  const text = OL.trimmed(OUTPUTS.diff.output);
  const base = OL.foldOf(OUTPUTS.diff.command, text);
  const f = OD.fold(OUTPUTS.diff.command, text, base);
  assert.deepEqual([f.head, f.hidden, f.total, f.diff], ['diff --git a/src/sum.js b/src/sum.js', 4, 12, true]);
  assert.equal(f.rest, LINES.slice(1, 5).join('\n'));
  assert.equal(f.tail, LINES.slice(5).join('\n'), 'the hunk from the line before its first change');
  assert.deepEqual(OD.drawn(f, LINES.length), [0, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(OD.fold('git status', OUTPUTS.status.output, base), base, 'an output with no hunk keeps the ordinary fold');
  assert.equal(OD.fold('git diff --word-diff', text, base), base, 'a diff of words keeps the ordinary fold too');
  assert.equal(OD.fold('git diff', LINES.slice(0, 8).join('\n'), null), null, 'eight lines or fewer show whole');
  const long = [...LINES.slice(0, 5), ...Array.from({ length: 20 }, (_, i) => ` line ${i}`), '-a', '+b'];
  assert.equal(OD.fold('git diff', long.join('\n'), base), base, 'a hunk longer than the box can show is left to the page\'s fold');
  const two = ['diff --git a/x b/x', 'index 1..2 100644', '--- a/x', '+++ b/x', '@@ -1 +1 @@', '-a', '+b', 'diff --git a/y b/y', 'index 3..4 100644', '--- a/y', '+++ b/y', '@@ -1 +1 @@', '-c', '+d'];
  assert.equal(OD.fold('git diff', two.join('\n'), base), base, 'a diff of two files is left to the page\'s fold');
});

test('marked() gives the characters of a removed or added line that differ from the line it is paired with', () => {
  const k = OD.kinds(OUTPUTS.diff.command, LINES);
  assert.deepEqual([...OD.marked(LINES, k, CD.marksOf)], [[7, [[15, 17]]]], '".0" in "+  let total = 0.0;", nothing in the line it was');
  const noted = ['@@ -1,2 +1,2 @@', '-let a = 1;', '\\ No newline at end of file', '+let a = 2;', ' b'];
  assert.deepEqual([...OD.marked(noted, OD.kinds('git diff', noted), CD.marksOf)], [[1, [[8, 9]]], [3, [[8, 9]]]], 'git\'s note on a missing newline between them');
  const far = ['@@ -1 +1 @@', '-one thing', '+something else entirely'];
  assert.deepEqual([...OD.marked(far, OD.kinds('git diff', far), CD.marksOf)], [], 'two lines not alike have none');
  const long = ['@@ -1 +1 @@', `-${'a'.repeat(OD.MARKED_MOST)}1`, `+${'a'.repeat(OD.MARKED_MOST)}2`];
  assert.deepEqual([...OD.marked(long, OD.kinds('git diff', long), CD.marksOf)], [], 'and none for lines over 500 characters');
  assert.deepEqual([...OD.marked(LINES, k, null)], [], 'and none without the page\'s marks');
});

test('drawn() lists the lines a fold shows, all of them for no fold', () => {
  assert.deepEqual(OD.drawn(null, 3), [0, 1, 2]);
  assert.deepEqual(OD.drawn({ head: 'a\nb', hidden: 5 }, 7), [0, 1], 'a listing\'s fold shows its first lines');
  assert.deepEqual(OD.drawn({ head: 'a', hidden: 3, tail: 'e\nf' }, 6), [0, 4, 5], 'for a fold over the middle, its first and last lines');
});

/* Just enough of a document for paint(). */
function fakeDoc() {
  const doc = {
    createElement(tag) {
      const e = {
        tagName: tag.toUpperCase(), ownerDocument: doc, className: '', children: [], attrs: {}, text: '', props: {},
        style: { setProperty(k, v) { e.props[k] = v; } },
        get classList() { const list = () => e.className.split(' ').filter(Boolean); return { contains: (k) => list().includes(k), toggle: (k, on) => { e.className = (on ? [...new Set([...list(), k])] : list().filter((x) => x !== k)).join(' '); } }; },
        set textContent(v) { e.text = String(v); e.children = []; },
        get textContent() { return e.children.length ? e.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : e.text; },
        append(...n) { e.children.push(...n); },
        replaceChildren(...n) { e.children = n; },
        hasAttribute: (k) => k in e.attrs,
        getAttribute: (k) => (k in e.attrs ? e.attrs[k] : null),
        setAttribute(k, v) { e.attrs[k] = String(v); },
        removeAttribute(k) { delete e.attrs[k]; },
        querySelector(sel) { const k = sel.replace(/^\./, ''); return e.children.find((c) => typeof c !== 'string' && c.className.split(' ').includes(k)) || null; },
      };
      return e;
    },
  };
  return doc;
}

test('paint() marks each drawn line by its kind and sets a hunk line\'s sign apart, with a hanging indent for its wrapped words', () => {
  const doc = fakeDoc();
  const pre = doc.createElement('pre');
  const f = OD.fold(OUTPUTS.diff.command, OUTPUTS.diff.output, null);
  for (const i of OD.drawn(f, LINES.length)) { const s = doc.createElement('span'); s.className = 'out-line'; s.textContent = `${LINES[i]}\n`; pre.append(s); }
  const k = OD.kinds(OUTPUTS.diff.command, LINES);
  OD.paint(pre, LINES, k, f, CD.marksOf);
  assert.deepEqual(pre.children.map((s) => s.getAttribute('data-diff-line')), ['about', 'same', 'removed', 'added', 'same', 'same', 'same', 'same']);
  const added = pre.children[3];
  assert.deepEqual(added.children.map((c) => (typeof c === 'string' ? c : `${c.className}:${c.textContent}`)), ['diff-sign:+', '  let total = 0', 'diff-word:.0', ';\n'], 'the characters it changed are set apart');
  assert.equal(pre.className, 'out-diff', 'the box\'s text reaches its edges');
  const [, first, removed] = pre.children;
  assert.deepEqual([first.props['--hang'], removed.props['--hang']], ['5ch', '7ch'], 'five characters and the two spaces the words start with');
  assert.deepEqual([removed.children[0].className, removed.children[0].textContent, removed.textContent], ['diff-sign', '-', '-  let total = 0;\n']);
  assert.equal(pre.children[0].querySelector('.diff-sign'), null, 'a line about the file keeps its words');
  OD.paint(pre, LINES, k, f);
  assert.equal(removed.children.length, 2, 'painted again, a line keeps one sign');
  OD.paint(pre, LINES, null, f);
  assert.ok(pre.children.every((s) => !s.hasAttribute('data-diff-line')), 'no kinds take the marks away');
  assert.equal(pre.className, '');
  const tab = doc.createElement('pre');
  const deep = doc.createElement('span');
  deep.className = 'out-line';
  deep.textContent = '+\t\t\t\t\tx\n';
  tab.append(deep);
  OD.paint(tab, ['+\t\t\t\t\tx'], ['added'], null);
  assert.equal(deep.props['--hang'], '13ch', 'a tab two characters, eight at most');
});

test('chat.js marks a diff a listing command printed on a Claude Code or OpenCode page only, and pressing its count shows the whole diff', () => {
  assert.match(PAGE, /const OD = CF && window\.ClaudeOutDiff && OL\.listsOnly\(command, true\) \? window\.ClaudeOutDiff : null;\n\s*const diffKinds = OD \? OD\.kinds\(command, result\.split\('\\n'\)\) : null;/);
  assert.match(PAGE, /return diffKinds \? OD\.fold\(command, text, base\) : base;/);
  assert.match(PAGE, /if \(fold && CF && entry\.outPresses && \(!fold\.tail \|\| fold\.diff\)\) \{ fold = fold\.hints \|\| fold\.diff \? null : CF\.unfold/);
  assert.match(PAGE, /if \(window\.ClaudeOutDiff\) window\.ClaudeOutDiff\.paint\(entry\.outPre, result\.split\('\\n'\), diffKinds, fold, window\.ClaudeCardDiff && window\.ClaudeCardDiff\.marksOf\);/);
  assert.match(SHEET, /body\.vscode-light:not\(\[data-agent="Codex"\]\) \.tool-out \.out-line\[data-diff-line\]:not\(\[data-diff-line="about"\]\) \{\n\s*-webkit-text-fill-color: oklab\(from currentColor min\(l, 0\.48\) a b \/ alpha\);/);
  assert.match(SHEET, /body\.vscode-dark:not\(\[data-agent="Codex"\]\) \.tool-out \.out-line:is\(\[data-diff-line="added"\], \[data-diff-line="removed"\]\) \{\n\s*-webkit-text-fill-color: oklab\(from currentColor max\(l, 0\.78\) calc\(a \* min\(1, 0\.15 \/ hypot\(a, b\)\)\) calc\(b \* min\(1, 0\.15 \/ hypot\(a, b\)\)\) \/ alpha\);/);
  assert.match(SHEET, /\.out-line\[data-diff-line\] > \.diff-word \{\n\s*border-radius: 2px;\n\s*background: var\(--word, none\);\n\s*color: var\(--at-ink-strong\);/);
  assert.match(SHEET, /\[data-diff-line="added"\] \{\n\s*--sign: var\(--cc-added-text\);\n\s*--word: var\(--cc-word-add\);/);
  assert.match(SHEET, /\[data-diff-line="removed"\] \{\n\s*--sign: var\(--cc-removed-text\);\n\s*--word: var\(--cc-word-del\);/);
  assert.match(PAGE, /window\.ClaudeOutLines\.less\(entry, !!CF && !tailed && !live && \(\(!!entry\.outAll && !!foldOf\(result\) && !foldOf\(result\)\.diff\)/, 'a diff shown whole gets the foot\'s Show less instead of the one above a listing');
  assert.match(SHEET, /\.tool\.cc-shell > \.tool-body > \.tool-out\.out-lined pre\.out-diff \{\n\s*margin-inline: -6px;\n\s*padding-inline: 10px;/);
  assert.match(SHEET, /\.out-line:is\(\[data-diff-line="added"\], \[data-diff-line="removed"\]\):not\(\.out-wraps\) \{\n\s*display: -webkit-box;\n\s*-webkit-box-orient: vertical;\n\s*-webkit-line-clamp: 2;\n\s*white-space: pre-wrap;\n\s*overflow-wrap: anywhere;/);
  assert.match(SHEET, /body:not\(\[data-agent="Codex"\]\) \.tool-out \.out-line\[data-diff-line="added"\] \{\n\s*--sign: var\(--cc-added-text\);\n\s*--word: var\(--cc-word-add\);\n\s*background: var\(--at-diff-add-bg\);/);
  assert.match(SHEET, /body:not\(\[data-agent="Codex"\]\) \.tool-out \.out-line\[data-diff-line="removed"\] \{\n\s*--sign: var\(--cc-removed-text\);\n\s*--word: var\(--cc-word-del\);\n\s*background: var\(--at-diff-del-bg\);/);
  assert.match(SHEET, /\.out-line\[data-diff-line\]:not\(\[data-diff-line="about"\]\) \{\n\s*margin-inline: -10px;\n\s*padding-inline: calc\(10px \+ var\(--hang\)\) 10px;\n\s*text-indent: calc\(-1 \* var\(--hang\)\);/);
  assert.ok(at('claude-out-diff.js') >= 0 && at('claude-out-diff.js') < at('chat.js'));
  assert.ok(at('claude-out-diff.css') > at('chat.css') && at('claude-out-diff.css') > at('claude-out-lines.css'));
});
