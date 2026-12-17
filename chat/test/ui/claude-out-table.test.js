// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for media/claude-out-table.js, claude-out-table.css and their wiring in media/chat.js, which draw a folder
 * listing that PowerShell printed in a command's box on Claude Code and OpenCode pages, as the Claude Code panel's new
 * look does. The listing's lines are split into columns, and a narrow box leaves a column out. The line naming the
 * folder may wrap after a part of its path, and two blank lines in a row take half a row each.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const OT = require('../../media/claude-out-table.js');
const OL = require('../../media/claude-out-lines.js');
const { OUTPUTS } = require('../../../test/vscode/chat/helper/stand-in-turns/claude-call-outputs.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-table.css'), 'utf8');
const LINES = OL.trimmed(OUTPUTS.listing.output).split('\n');

test('table() splits a listing\'s lines into columns and measures them', () => {
  const t = OT.table(LINES);
  assert.deepEqual([t.all, t.written, t.lengths], [59, 36, 6], 'the names start at 49, the longest " notes.txt"');
  assert.deepEqual(t.rows.map((r) => (r ? r.name : null)), [null, null, ' Name', ' ----', ' sum.js', ' table.js', ' notes.txt']);
  assert.deepEqual(t.rows[4], { mode: '-a---  ', written: '        12/1/2026  10:00 AM', length: '            120', name: ' sum.js', rest: '' });
  assert.equal(OT.table(OUTPUTS.status.output.split('\n')), null, 'an output with no listing has none');
  assert.equal(OT.table(LINES.slice(0, 4)), null, 'nor one whose rows have no time');
  assert.equal(OT.table([...LINES, '-a---  oops']), null, 'nor one with a line that starts like a listed line but is not a row');
  const wide = OT.table([...LINES.slice(0, 5), `${LINES[4].slice(0, 49)} \u8868.txt`]);
  assert.equal(wide.all, 49 + 7, 'a wide character counts as two');
  const long = OT.table([...LINES.slice(0, 5), `${LINES[4].slice(0, 49)} ${'n'.repeat(80)}`]);
  assert.equal(long.all, 49 + OT.NAME_MOST, 'a name counts for at most sixty characters');
  const rest = OT.rowOf(`${LINES[4].slice(0, 49)} a.js   `);
  assert.deepEqual([rest.name, rest.rest], [' a.js', '   '], 'the spaces after a name are kept apart');
  assert.ok(OT.rowOf(`${' '.repeat(50)}rest-of-a-long-name.txt`), 'the rest of a long name on a line of its own');
});

/* Just enough of a document for paint(). */
function fakeDoc() {
  const doc = {
    createElement(tag) {
      const e = {
        tagName: tag.toUpperCase(), ownerDocument: doc, className: '', children: [], text: '', props: {},
        style: { setProperty(k, v) { e.props[k] = v; }, removeProperty(k) { delete e.props[k]; } },
        get classList() {
          const list = () => e.className.split(' ').filter(Boolean);
          const set = (l) => { e.className = l.join(' '); };
          return { contains: (k) => list().includes(k), add: (k) => set([...new Set([...list(), k])]), remove: (k) => set(list().filter((x) => x !== k)),
            toggle: (k, on) => set(on ? [...new Set([...list(), k])] : list().filter((x) => x !== k)) };
        },
        set textContent(v) { e.text = String(v); e.children = []; },
        get textContent() { return e.children.length ? e.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : e.text; },
        append(...n) { e.children.push(...n); },
        replaceChildren(...n) { e.children = n; },
      };
      return e;
    },
  };
  return doc;
}

function box(lines) {
  const doc = fakeDoc();
  const pre = doc.createElement('pre');
  lines.forEach((l, i) => { const s = doc.createElement('span'); s.className = 'out-line'; s.textContent = i < lines.length - 1 ? `${l}\n` : l; pre.append(s); });
  return pre;
}

test('paint() draws each row in its columns with the widths set on the box\'s text, and puts the lines back when turned off', () => {
  const pre = box(LINES);
  OT.paint(pre, true);
  assert.deepEqual([pre.className, pre.props], ['out-table', { '--all': '59ch', '--written': '36ch', '--lengths': '6ch' }]);
  const row = pre.children[4];
  assert.equal(row.className, 'out-line out-listed');
  assert.deepEqual(row.children.map((c) => (typeof c === 'string' ? c : `${c.className}:${c.textContent}`)),
    ['-a---  ', 'out-written:        12/1/2026  10:00 AM         ', 'out-length:   120', ' sum.js', '\n']);
  assert.equal(pre.textContent, `${LINES.join('\n')}`, 'its text is unchanged');
  assert.equal(pre.children[0].className, 'out-line out-folder', 'the line naming the folder');
  OT.paint(pre, true);
  assert.equal(row.children.length, 5, 'painted again, the row is split into columns only once');
  OT.paint(pre, false);
  assert.deepEqual([pre.className, pre.props, row.className, row.children.length, row.textContent], ['', {}, 'out-line', 0, `${LINES[4]}\n`]);
  const other = box(OUTPUTS.status.output.split('\n'));
  OT.paint(other, true);
  assert.equal(other.className, '', 'an output that is not a listing gets no table');
});

test('the line naming the folder may wrap after a part of its path, and two blank lines in a row take half a row each', () => {
  const folder = '    Directory: C:\\Users\\someone\\projects\\src';
  const pre = box(['', '', folder, '', ...LINES.slice(2)]);
  OT.paint(pre, true);
  const line = pre.children[2];
  assert.deepEqual(line.children.map((c) => (typeof c === 'string' ? c : '|')).join('').split('|'), ['    Directory: C:\\Users\\', 'someone\\', 'projects\\', 'src\n'],
    'after a separator with three characters before it and three after, which rules out the one after the drive');
  assert.deepEqual(pre.children.slice(0, 4).map((s) => s.className), ['out-line out-half', 'out-line out-half', 'out-line out-folder', 'out-line'], 'one blank line keeps its row');
});

test('chat.js draws a listing, but not a diff, in its columns until its count is pressed; the sheet leaves a column out of a narrow box', () => {
  assert.match(PAGE, /if \(window\.ClaudeOutTable\) window\.ClaudeOutTable\.paint\(entry\.outPre, !diffKinds && !entry\.outAll && !entry\.outPresses\);/);
  assert.ok(PAGE.indexOf('window.ClaudeOutTable.paint(') > PAGE.indexOf('window.ClaudeOutDiff.paint('), 'after the page has drawn the lines');
  assert.match(SHEET, /pre\.out-table \.out-line > :is\(\.out-written, \.out-length\) \{\n\s*--out: 999px - round\(down, 100% - var\(--needs\), 1px\) \* 999;\n\s*margin-right: clamp\(0px, var\(--out\), 7ch\);\n\s*margin-left: calc\(-1 \* clamp\(0px, var\(--out\), var\(--width\) \+ 7ch\)\);/);
  assert.match(SHEET, /\.out-line > \.out-written \{\n\s*--needs: var\(--all\);\n\s*--width: var\(--written\);/);
  assert.match(SHEET, /\.out-line > \.out-length \{\n\s*--needs: \(var\(--all\) - var\(--written\)\);\n\s*--width: var\(--lengths\);/);
  assert.match(SHEET, /\.out-line\.out-folder \{\n\s*white-space: pre-wrap;\n\s*overflow-wrap: anywhere;\n\s*text-indent: -6ch;\n\s*padding-left: 6ch;/);
  assert.match(SHEET, /\.out-line\.out-half \{\n\s*line-height: 0\.5lh;/);
  assert.ok(at('claude-out-table.js') >= 0 && at('claude-out-table.js') < at('chat.js'));
  assert.ok(at('claude-out-table.css') > at('chat.css') && at('claude-out-table.css') > at('claude-out-lines.css'));
});
