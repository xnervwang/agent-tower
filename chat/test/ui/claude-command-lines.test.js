// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A shell command of several lines folded by its lines in its call's box on a Claude Code or OpenCode page
 * (media/claude-command-fold.js and its sheet), as the Claude Code panel's new look folds it: each line two rows at
 * most; more than five lines show the first three and a count of the others with Open in editor; the lines after a
 * here-document stay under the count; each press of the count shows more of them, then Show less folds them again.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CF = require('../../media/claude-command-fold.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-fold.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const rule = (sel) => {
  const i = CSS.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i));
};
const lines = (n, word = 'echo line') => Array.from({ length: n }, (_, i) => `${word}-${i + 1}`);
/* A script written to a file with a here-document and run, as models often run one. */
const DOC = ["cat > /tmp/check.py << 'EOF'", ...lines(10, 'print'), 'EOF', 'python3 /tmp/check.py'];

test('a command of several lines folds by its lines once its box opens on a click: over 120 characters or over three lines', () => {
  assert.equal(CF.opens('a\nb\nc'), false);
  assert.equal(CF.opens('a\nb\nc\n'), true, 'a break at its end makes a fourth line, as the panel counts them');
  assert.equal(CF.opens('x'.repeat(121)), true);
  assert.equal(CF.takesLines('a\nb\nc\nd'), true);
  assert.equal(CF.takesLines('echo one\necho two'), false);
  assert.equal(CF.takesLines(`echo ${'x'.repeat(120)}\necho two`), true);
  assert.equal(CF.takesLines('x'.repeat(200)), false, 'a command of one line folds by its rows instead');
  assert.equal(CF.takesLines('x'.repeat(200) + '\n\n'), false, 'blank lines at its end do not make it several');
});

test('more than five lines show the first three, blank ones at their end left out, and count the others', () => {
  const p = CF.planOf(lines(12), null, null);
  assert.deepEqual([p.head, p.mid, p.tail, p.fold], [3, 0, 12, null]);
  assert.deepEqual(p.foot, { count: '9 more lines', less: false, ifCut: false });
  const five = CF.planOf(lines(5), null, null);
  assert.equal(five.head, 5, 'five lines show whole');
  assert.equal(five.foot, null, 'and short ones have no row under them');
  const gap = CF.planOf(['echo a', 'echo b', '', 'echo c', 'echo d', 'echo e', 'echo f'], null, null);
  assert.equal(gap.head, 2, 'a blank line at the end of the three is left out');
  assert.equal(gap.foot.count, '5 more lines');
  assert.equal(CF.countWords(1), '1 more line');
  assert.equal(CF.countWords(1234), '1,234 more lines');
  assert.equal(CF.countWords(0), 'Show more');
});

test('five lines or fewer with a line over 24 characters have Show more under them, shown only while their rows are cut', () => {
  const p = CF.planOf(['echo short', `echo ${'x'.repeat(30)}`], null, null);
  assert.deepEqual(p.foot, { count: 'Show more', less: false, ifCut: true });
  const cut = (rows) => CF.cutRows(rows.map((n, i) => ({ hidden: false, dataset: i === 2 ? { starts: '' } : {}, scrollWidth: 100, clientWidth: 100, scrollHeight: n * 16.5 })), 16.5);
  assert.equal(cut([1, 2]), 0, 'two rows a line hide nothing');
  assert.equal(cut([3, 2]), 1, 'one row hidden: it shows with them');
  assert.equal(cut([3, 3]), 2);
  assert.equal(cut([1, 1, 4]), 0, 'a line that starts a statement shows four');
  assert.equal(CF.cutRows([{ hidden: false, dataset: {}, scrollWidth: 300, clientWidth: 100, scrollHeight: 16.5 }], 16.5), Infinity, 'a line past the box\'s side');
});

test('a shell command is read for its statements and here-documents, or not at all when it cannot be read through', () => {
  const s = CF.script(DOC);
  assert.deepEqual([...s.starts], [0, 12]);
  assert.equal(s.lastEnd, 11, 'the line with EOF ends the here-document');
  assert.equal(CF.script(['cat <<EOF | sort', 'b', 'a', 'EOF', 'echo sorted']).lastEnd, 3, 'its lines start after the line its command is on');
  assert.equal(CF.script(['cat <<-\'X\'', '\tbody', '\tX', 'ls']).lastEnd, 2, '<<- takes the tabs before its end word');
  assert.equal(CF.script(['cat <<<"one"', 'ls']).lastEnd, -1, 'a here-string is not a here-document');
  assert.deepEqual([...CF.script(['for x in a b; do', '  echo "$x"', 'done', 'ls']).starts], [0, 3], 'inside a block no statement starts');
  assert.deepEqual([...CF.script(['a && \\', '  b', 'c |', '  d', 'e']).starts], [0, 2, 4], 'nor on a line a backslash or a join goes on to');
  assert.equal(CF.script(['case x in a) ;; esac']), null);
  assert.equal(CF.script(['f() { echo; }']), null);
  assert.equal(CF.script(['coproc cat']), null);
  assert.equal(CF.script(['echo $(date', '+%s']), null, 'a bracket not closed');
  assert.equal(CF.script(['echo `date', '+%s']), null, 'nor a backquote');
  assert.equal(CF.script(['echo "open', 'quote']), null);
  assert.equal(CF.script(['cat <<EOF', 'no end']), null);
  assert.equal(CF.script(['cat <<EOF', 'goes on \\', 'EOF']), null, 'an unquoted here-document line ending in a backslash');
  assert.equal(CF.script(lines(500, 'echo a-long-line-of-words')), null, 'over 4000 characters');
});

test('the lines after the last here-document stay under the count, from the first that is not only a closing word', () => {
  assert.equal(CF.tailFrom(DOC, CF.script(DOC)), 12);
  assert.equal(CF.tailFrom(lines(12), CF.script(lines(12))), 12, 'none without a here-document');
  const closing = ['if true; then', "cat <<'EOF'", ...lines(8, 'body'), 'EOF', 'fi', 'echo after'];
  assert.equal(CF.tailFrom(closing, CF.script(closing)), 12, 'fi is passed over');
  const many = ["cat <<'EOF'", ...lines(8, 'body'), 'EOF', ...lines(6, 'echo after')];
  assert.equal(CF.tailFrom(many, CF.script(many)), many.length - 3, 'three of them at most');
  const p = CF.planOf(DOC, CF.script(DOC), null);
  assert.deepEqual([p.head, p.mid, p.tail], [3, 0, 12]);
  assert.deepEqual(p.fold, { count: '9 more lines', less: false, ifCut: false }, 'the count is between the lines');
  assert.equal(p.foot, null, 'and no row under them while some are hidden');
  assert.deepEqual([...p.starts], [0, 12], 'the statements are marked once lines stay under the count');
  const one = ["cat <<'EOF'", 'a', 'b', 'EOF', 'x', 'y'];
  const q = CF.planOf(one, CF.script(one), null);
  assert.deepEqual([q.head, q.tail, q.fold], [4, 4, null], 'a single line between them shows rather than a count of it');
});

test('each press of the count shows more lines, forty rows, then a hundred and twenty, and all once three are left', () => {
  assert.deepEqual([1, 2, 3].map(CF.stepRows), [40, 120, 280]);
  const big = lines(200);
  const at = (more) => CF.planOf(big, null, { more, columns: 80, sharers: 1 });
  assert.deepEqual([at(1).mid, at(1).foot], [40, { count: '157 more lines', less: true, ifCut: false }]);
  assert.deepEqual([at(2).mid, at(2).foot.count], [120, '77 more lines']);
  assert.deepEqual([at(3).mid, at(3).foot], [197, { count: null, less: true, ifCut: false }], 'all shown: Show less alone');
  assert.equal(CF.revealed(lines(43), { more: 1, columns: 80, sharers: 1 }), 43, 'three left over show too');
  assert.equal(CF.revealed(lines(20, 'x'.repeat(400)), { more: 1, columns: 80, sharers: 1 }), 7, 'a line counts the rows it takes');
  const d = CF.planOf(DOC, CF.script(DOC), { more: 1, columns: 80, sharers: 1 });
  assert.deepEqual([d.mid, d.fold], [9, null], 'once the lines between show, the count between them goes');
  assert.deepEqual(d.foot, { count: null, less: true, ifCut: true }, 'and the row under them has Show less');
});

test('a line too long for its share of the rows shows that share, and a press then still says Show more', () => {
  assert.equal(CF.columnsOf(600, 11.05), 88);
  assert.equal(CF.columnsOf(0, 11), 40, 'a box not laid out counts forty');
  assert.equal(CF.sharersOf([...lines(3), 'x'.repeat(900), 'y'.repeat(900)], 80), 2);
  assert.equal(CF.sharersOf(lines(3), 80), 1);
  assert.equal(CF.sharersOf(lines(9, 'z'.repeat(900)), 80), 4, 'four at most');
  const open = { more: 1, columns: 40, sharers: 2 };
  assert.equal(CF.capRows(open), 20);
  assert.equal(CF.tooLong('x'.repeat(801), open), true);
  assert.equal(CF.tooLong('x'.repeat(800), open), false);
  const p = CF.planOf(['echo a', `echo ${'x'.repeat(2000)}`], null, open);
  assert.deepEqual(p.foot, { count: 'Show more', less: true, ifCut: true });
});

/* Just enough of a page for paint() on a command of lines: elements and text nodes in a tree, classes, data, a style of
   custom properties, click listeners and the focus. A row block is as tall as its text at 40 characters a row of
   16.5px. */
function fakePage() {
  let focused = null;
  const frames = [];
  const win = {
    getComputedStyle: () => ({ lineHeight: '16.5px', paddingTop: '3px', paddingBottom: '3px', paddingLeft: '30px', paddingRight: '4px', fontSize: '11px' }),
    requestAnimationFrame: (fn) => frames.push(fn),
    ResizeObserver: class { observe() {} },
  };
  const doc = { defaultView: win, get activeElement() { return focused; } };
  const link = (parent, kids) => {
    kids.forEach((k, i) => { k.parentNode = parent; k.previousSibling = kids[i - 1] || null; k.nextSibling = kids[i + 1] || null; });
  };
  const text = (data) => ({ nodeType: 3, data, parentNode: null, get textContent() { return this.data; } });
  const make = (tag) => {
    const classes = new Set();
    const props = new Map();
    const listeners = {};
    const e = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      ownerDocument: doc,
      dataset: {},
      childNodes: [],
      parentNode: null,
      hidden: false,
      type: '',
      get firstChild() { return e.childNodes[0] || null; },
      get children() { return e.childNodes.filter((k) => k.nodeType === 1); },
      get textContent() { return e.childNodes.map((k) => k.textContent).join(''); },
      set textContent(v) { e.replaceChildren(String(v)); },
      get className() { return [...classes].join(' '); },
      set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        toggle: (c, on) => { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); },
        contains: (c) => classes.has(c),
      },
      style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k), getPropertyValue: (k) => props.get(k) || '' },
      get isConnected() { return true; },
      get scrollHeight() { return Math.max(1, Math.ceil(e.textContent.length / 40)) * 16.5; },
      scrollWidth: 0,
      clientWidth: 400,
      contains: (n) => { for (let x = n; x; x = x.parentNode) if (x === e) return true; return false; },
      append: (...n) => {
        const add = n.map((k) => (typeof k === 'string' ? text(k) : k));
        for (const k of add) if (k.parentNode && k.parentNode !== e) k.parentNode.childNodes = k.parentNode.childNodes.filter((x) => x !== k);
        e.childNodes = [...e.childNodes.filter((x) => !add.includes(x)), ...add];
        link(e, e.childNodes);
      },
      replaceChildren: (...n) => { e.childNodes = []; e.append(...n); },
      insertBefore: (n, ref) => {
        if (n.parentNode) { n.parentNode.childNodes = n.parentNode.childNodes.filter((x) => x !== n); link(n.parentNode, n.parentNode.childNodes); }
        const kids = e.childNodes.filter((x) => x !== n);
        const i = kids.indexOf(ref);
        kids.splice(i < 0 ? kids.length : i, 0, n);
        e.childNodes = kids;
        link(e, kids);
      },
      addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
      click: () => { for (const fn of listeners.click || []) fn({ stopPropagation() {}, detail: 1 }); },
      focus: () => { focused = e; },
    };
    return e;
  };
  doc.createElement = make;
  const box = make('div');
  const pre = make('pre');
  box.append(pre);
  return { win, doc, box, pre, frames, text, focused: () => focused };
}
const shownRows = (page) => page.pre.children.filter((r) => r.className === 'cmd-row' && !r.hidden).map((r) => r.textContent);

test('a command of many lines shows three, then a press shows the others under Show less, and Show less folds them', () => {
  const page = fakePage();
  const cmd = lines(12).join('\n');
  page.pre.textContent = cmd;
  const entry = { inBox: page.box, inPre: page.pre };
  const opened = [];
  CF.paint(entry, cmd, { win: page.win, open: () => opened.push('command') });
  assert.ok(page.box.classList.contains('cmd-folds') && page.box.classList.contains('cmd-lines'));
  assert.equal(entry.cmdRows.length, 12, 'each line in a row block of its own');
  assert.equal(page.pre.childNodes.length, 12, 'with nothing between them');
  assert.deepEqual(shownRows(page), lines(3));
  const [more, less, open] = entry.cmdFoot.children;
  assert.equal(entry.cmdFoot.parentNode, page.box);
  assert.deepEqual([entry.cmdFoot.hidden, more.hidden, more.textContent, less.hidden], [false, false, '9 more lines', true]);
  assert.ok(CF.folds(entry), 'a click on its words opens the command');
  more.click();
  assert.deepEqual(shownRows(page), lines(12));
  assert.ok(page.box.classList.contains('cmd-open'));
  assert.deepEqual([more.hidden, less.hidden], [true, false]);
  assert.equal(page.focused(), less, 'the focus goes to Show less once the count is hidden');
  less.click();
  assert.deepEqual(shownRows(page), lines(3));
  assert.ok(!page.box.classList.contains('cmd-open'));
  assert.equal(page.focused(), more);
  open.click();
  assert.deepEqual(opened, ['command']);
});

test('a press of a count that leaves lines hidden keeps the count, with Show less after it', () => {
  const page = fakePage();
  const cmd = lines(200).join('\n');
  page.pre.textContent = cmd;
  const entry = { inBox: page.box, inPre: page.pre };
  CF.paint(entry, cmd, { win: page.win });
  const [more, less] = entry.cmdFoot.children;
  more.click();
  assert.equal(shownRows(page).length, 3 + 40);
  assert.deepEqual([more.hidden, more.textContent, less.hidden], [false, '157 more lines', false]);
  assert.equal(page.focused(), more, 'the count keeps the focus');
  assert.deepEqual(entry.cmdUnfolded, { more: 1, columns: 53, sharers: 1 }, 'its rows counted at the box\'s width');
  more.click();
  assert.equal(shownRows(page).length, 3 + 120);
  CF.paint(entry, cmd, { win: page.win });
  assert.equal(shownRows(page).length, 3 + 120, 'drawn again with the same command, it stays as it was');
  less.click();
  assert.equal(shownRows(page).length, 3);
});

test('the lines after a here-document stay under a count between the lines, which goes once they all show', () => {
  const page = fakePage();
  const cmd = DOC.join('\n');
  page.pre.textContent = cmd;
  const entry = { inBox: page.box, inPre: page.pre };
  CF.paint(entry, cmd, { win: page.win });
  assert.deepEqual(shownRows(page), [...DOC.slice(0, 3), DOC[12]]);
  const mid = entry.cmdMid;
  assert.equal(mid.className, 'cmd-mid');
  assert.equal(mid.parentNode, page.pre, 'the count is a row between the lines');
  assert.equal(mid.nextSibling, entry.cmdRows[12], 'over the line kept under it');
  assert.deepEqual([mid.hidden, mid.children[0].textContent, mid.children[1].hidden], [false, '9 more lines', true]);
  assert.equal(entry.cmdFoot.hidden, true, 'no row under the box meanwhile');
  assert.equal(entry.cmdRows[12].dataset.starts, '', 'the line kept starts a statement');
  assert.equal(entry.cmdRows[0].dataset.starts, undefined, 'the first has the box\'s own "$ "');
  mid.children[0].click();
  assert.equal(shownRows(page).length, DOC.length);
  assert.equal(mid.hidden, true);
  assert.deepEqual([entry.cmdFoot.hidden, entry.cmdMore.hidden, entry.cmdLess.hidden], [false, true, false], 'Show less under the box');
  assert.equal(page.focused(), entry.cmdLess);
  entry.cmdLess.click();
  assert.equal(mid.hidden, false);
  assert.equal(page.focused(), mid.children[0], 'back on the count');
});

test('a short command of a few lines has Show more under it only while its lines are cut, a single row being shown', () => {
  const page = fakePage();
  const cmd = `echo one\necho ${'x'.repeat(100)}\necho three`;
  page.pre.textContent = cmd;
  const entry = { inBox: page.box, inPre: page.pre };
  CF.paint(entry, cmd, { win: page.win });
  assert.deepEqual([entry.cmdFoot.hidden, entry.cmdMore.textContent], [true, 'Show more'], '105 characters take three rows: one hidden, shown');
  assert.equal(page.pre.style.getPropertyValue('--spare'), '1');
  assert.ok(page.box.classList.contains('cmd-spare'));
  const longer = `echo one\necho ${'x'.repeat(150)}\necho three`;
  page.pre.textContent = longer;
  CF.paint(entry, longer, { win: page.win });
  assert.equal(entry.cmdFoot.hidden, false, 'two rows hidden: Show more');
  assert.equal(page.pre.style.getPropertyValue('--spare'), '0');
});

test('a line too long for its share of the rows is held to that share once unfolded, and let go once folded', () => {
  const page = fakePage();
  const cmd = ['echo a', `echo ${'x'.repeat(3000)}`, ...lines(6)].join('\n');
  page.pre.textContent = cmd;
  const entry = { inBox: page.box, inPre: page.pre };
  CF.paint(entry, cmd, { win: page.win });
  const long = entry.cmdRows[1];
  assert.equal(long.style.getPropertyValue('--rows'), '', 'folded, it shows its two rows');
  entry.cmdMore.click();
  assert.deepEqual(entry.cmdUnfolded, { more: 1, columns: 53, sharers: 1 });
  assert.equal(long.style.getPropertyValue('--rows'), '40', 'forty rows of 53 characters hold 2120 of its 3005');
  assert.equal(entry.cmdRows[0].style.getPropertyValue('--rows'), '', 'a short line shows all of its rows');
  assert.deepEqual([entry.cmdMore.hidden, entry.cmdMore.textContent, entry.cmdLess.hidden], [false, 'Show more', false], 'Show more is left for the rest of it');
  entry.cmdLess.click();
  assert.equal(long.style.getPropertyValue('--rows'), '');
});

test('the rows are made from what the page wrote, its program words kept, and put back once the command is short', () => {
  const page = fakePage();
  const prog = page.doc.createElement('span');
  prog.dataset.part = 'program';
  prog.append('echo');
  page.pre.replaceChildren(prog, ' a\n', 'echo b\n\necho d\necho e\necho f\n');
  page.pre.wordsFirst = prog;
  const entry = { inBox: page.box, inPre: page.pre };
  const cmd = 'echo a\necho b\n\necho d\necho e\necho f\n';
  CF.paint(entry, cmd, { win: page.win });
  assert.equal(entry.cmdRows.length, 6, 'the break at its end makes no row');
  assert.equal(entry.cmdRows[0].firstChild, prog);
  assert.equal(page.pre.wordsFirst, entry.cmdRows[0], 'ClaudeShellWords keeps the rows as what it wrote');
  assert.equal(entry.cmdRows[2].dataset.blank, '');
  CF.paint(entry, 'ls', { win: page.win });
  assert.ok(!page.box.classList.contains('cmd-folds') && !page.box.classList.contains('cmd-lines'));
  assert.equal(page.pre.textContent, 'echo a\necho b\n\necho d\necho e\necho f');
  assert.equal(page.pre.firstChild, prog);
});

test('chat.js folds by lines with the shell named, and a folded command\'s box opens whatever it shows', () => {
  assert.match(PAGE, /CFD\.paint\(entry, shownInput\(entry, item\.input\), \{ win: window, bash: item\.name !== 'PowerShell', open: /);
  assert.match(PAGE, /P\.partCut\(\[\.\.\.box\.querySelectorAll\('pre, \.out-line'\)\], \(part === 'input' && !!CFD && CFD\.folds\(entry\)\)\n(?:\s*\|\| \(part === 'output' && typeof WS !== 'undefined'[^\n]*\n)?(?:\s*\|\| \(part === 'output' && typeof TN !== 'undefined'[^\n]*\n)?\s*\|\| part === 'output' && /,
    'the cases for a web search\'s box (claude-web-search.js) and an EnterWorktree box (claude-tool-names.js) may come between');
});

test('the lines of a folded command take the Claude Code panel\'s look', () => {
  const pre = rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-folds.cmd-lines pre');
  for (const d of ['display: block;', '-webkit-line-clamp: none;', 'max-height: none;', 'overflow: hidden;', 'padding-left: calc(4px + 2ch);']) assert.ok(pre.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines pre::before'), /position: absolute;\s*top: auto;\s*left: 4px;/);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines.cmd-open pre'), /--rows: 99999;/);
  const row = rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines pre > .cmd-row');
  for (const d of ['display: -webkit-box;', '-webkit-box-orient: vertical;', '-webkit-line-clamp: calc(var(--rows, 2) + var(--spare, 0));', 'overflow: hidden;',
    'margin-left: -2.25ch;', 'padding-left: 2.25ch;']) assert.ok(row.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines pre > .cmd-row[data-starts]'), /-webkit-line-clamp: calc\(var\(--rows, 4\) \+ var\(--spare, 0\)\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines pre > .cmd-row[data-starts]::before'), /content: "\$" \/ "";[\s\S]*left: \.25ch;/);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines pre > .cmd-row::after'), /mask: var\(--wrap-mark\) 0 0 \/ 100% 1lh repeat-y;/);
  const mid = rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines pre > .cmd-mid');
  for (const d of ['display: flex;', 'align-items: center;', 'column-gap: 8px;', 'margin: 1px 0 2px;', 'font-size: inherit;', 'user-select: none;']) assert.ok(mid.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-lines pre > .cmd-mid::after'), /flex: 1;\s*margin-left: -6px;\s*border-top: 1px solid var\(--at-hairline\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .cmd-mid > .cmd-more'), /margin-block: -1px;\s*padding-block: 0;/);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-spare pre'), /padding-bottom: 3px;/);
  assert.match(rule('body:not([data-agent="Codex"]).vscode-high-contrast :is(.cmd-foot, .cmd-mid) > .cmd-open'), /color: var\(--cc-primary, var\(--vscode-foreground\)\);/,
    'Open in editor in the text\'s colour in a high contrast theme');
});
