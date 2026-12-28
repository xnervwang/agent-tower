// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the foot under a long command output on Claude Code and OpenCode pages, drawn like a Bash row's foot in
 * the Claude Code panel's new look (media/claude-out-fold.css, claude-out-tail.css).
 *
 * The caret after a count, Show more and Show less is a 12px shape in the colour of the words, 3px after them, its
 * middle .3em above their baseline; it points up on Show less. The foot sits 3px under the last line of a shell call's box.
 * Its buttons share one baseline, 10px apart, and Open in editor sits at the right end of their line or on the next
 * line straight under the count; once the output is unfolded, the foot's lines are 8px apart. A button that folds or
 * unfolds the output reaches 4px above and below its words and starts 8px before them. On the fold row, Open in editor
 * stays at the right when it moves onto a line of its own. In a command of a few lines, the lines after the first
 * start under the first line's words, and the ↳ of a wrapped command is level with its row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const FOLD = rulesOf(read('claude-out-fold.css'));
const TAIL = rulesOf(read('claude-out-tail.css'));
const LESS = rulesOf(read('claude-out-less.css'));
const ROWS = rulesOf(read('claude-row-look.css'));
const MARKS = rulesOf(read('claude-call-marks.css'));
const PAGES = 'body[data-look="panel"]';

/* Whether rule `a`, in a sheet loaded at `aAt`, wins over rule `b` in one loaded at `bAt`: the more specific rule
   wins, and on a tie the one loaded later. */
const wins = (a, aAt, b, bAt) => { const c = compare(specificity(a), specificity(b)); return c > 0 || (c === 0 && aAt > bAt); };

test('the arrow after a count, Show more and Show less is a 12px caret drawn in the words\' colour, not the icon font\'s', () => {
  const sel = `${PAGES} .tool-out :is(.out-more, .out-less)::after`;
  const d = of(FOLD, sel);
  assert.equal(d.content, '"" / ""', 'no glyph, and nothing read out');
  assert.equal(d.display, 'inline-block');
  assert.equal(d['--cc-out-caret'], 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)', '1px less than the chat\'s size, rounded down to an even number: 12px at 13px');
  assert.equal(d.width, 'var(--cc-out-caret)');
  assert.equal(d.height, 'var(--cc-out-caret)');
  assert.equal(d.margin, '0 1px 0 3px', '3px after the words, 1px before the button\'s end');
  assert.equal(d['vertical-align'], 'round(.3em - var(--cc-out-caret) / 2, 1px)', 'its middle .3em above the words\' baseline');
  assert.equal(d.background, 'currentColor', 'in the words\' colour, under the pointer too');
  assert.equal(d.mask, 'var(--cc-out-caret-sign) center / 100% 100% no-repeat');
  assert.equal(d.font, 'inherit', 'its em is the size of the words, so the icon font\'s 12px does not apply');
  /* The panel's small carets from claude-panel-icons.css, drawn with lines 1.67 wide in a 16-unit box and round ends;
     claude-panel-icons.test.js checks the drawings. */
  assert.equal(d['--cc-out-caret-sign'], 'var(--cc-sign-caret-down-small)', 'a caret pointing down');
  const up = of(FOLD, `${PAGES} .tool-out .out-less::after`)['--cc-out-caret-sign'];
  assert.equal(up, 'var(--cc-sign-caret-up-small)', 'pointing up on Show less');
  assert.equal(of(FOLD, `${PAGES} .tool-out .out-more.out-foot-less::after`)['--cc-out-caret-sign'], up, 'it points up on the Show less under a whole output too');
  assert.equal(of(FOLD, `${PAGES} .tool-out :is(.out-more, .out-less)`).display, 'inline-block', 'the button sets its words and the caret on one line');
  assert.match(read('claude-out-fold.css'), /@media \(forced-colors: active\) \{\s*body\[data-look="panel"\] \.tool-out :is\(\.out-more, \.out-less\)::after \{\s*forced-color-adjust: none;\s*background: ButtonText;/);
});

test('the caret\'s rules win over the icon font\'s arrows they replace', () => {
  assert.ok(at('claude-out-fold.css') > at('chat.css') && at('claude-out-fold.css') > at('claude-row-look.css'));
  assert.ok(wins(`${PAGES} .tool-out :is(.out-more, .out-less)::after`, at('claude-out-fold.css'), '.out-more::after', at('chat.css')), 'this wins over chat.css\'s glyph');
  assert.ok(wins(`${PAGES} .tool-out .out-more.out-foot-less::after`, at('claude-out-fold.css'), 'body[data-agent] .out-more.out-foot-less::after', at('claude-out-less.css')),
    'over claude-out-less.css\'s glyph for the Show less under a whole output, which a Codex page keeps');
  assert.equal(of(TAIL, 'body[data-look="panel"] .tool-out .out-less::after').content, undefined, 'claude-out-tail.css writes no glyph for Show less');
  assert.equal(of(TAIL, 'body[data-look="panel"] .tool-out .out-less').display, 'inline-block', 'and Show less is not laid out as two items');
  assert.equal(of(LESS, 'body[data-agent] .out-more.out-foot-less::after').content, "'\\eab7' / ''");
});

test('under a shell call\'s box the foot sits on one baseline 3px below the box, with Open in editor at the right end of its line', () => {
  const FOOT = `${PAGES} .tool.cc-shell .tool-out.out-lined .out-foot:not(.out-midrow)`;
  const f = of(FOLD, FOOT);
  assert.equal(f['align-items'], 'baseline');
  assert.equal(f['column-gap'], '10px');
  assert.equal(f['row-gap'], '0', 'Open in editor on a line of its own straight under the count');
  assert.equal(f['margin-top'], undefined, 'the 3px is only for a foot that shows a button');
  assert.equal(of(FOLD, `${FOOT}:has(> :not([hidden]))`)['margin-top'], '3px', 'a foot with a visible button sits 3px under the box; one whose buttons are in the fold\'s row adds no space');
  assert.equal(of(FOLD, `${PAGES} .tool.cc-shell .tool-out.out-lined:is(.out-unfolded, .out-whole, .out-tailed) .out-foot:not(.out-midrow)`)['row-gap'], '8px', '8px between its lines once unfolded');
  const b = of(FOLD, `${FOOT} > :is(.out-more, .out-less)`);
  assert.equal(b.margin, '-4px 0 -4px -4px', '4px over and under the words; the foot starts 4px before them');
  assert.equal(b.padding, '3px 5px 3px 7px', 'the box from 8px before the words, inside its 1px edge');
  assert.equal(of(FOLD, `${FOOT} > .out-open`)['margin-top'], '0');
  assert.ok(wins(`${FOOT} > .out-open`, at('claude-out-fold.css'), `${PAGES} .tool.cc-shell .out-open`, at('claude-row-look.css')), 'this wins over the shell box\'s rule that puts 3px above Open in editor');
  assert.equal(of(ROWS, 'body[data-agent] .tool.cc-shell .out-open')['margin-top'], '3px');
  assert.ok(wins(`${FOOT} > :is(.out-more, .out-less)`, at('claude-out-fold.css'), `${PAGES} .tool.cc-shell .out-more`, at('claude-row-look.css')), 'and over the shell box\'s rule for the count');
  assert.ok(wins(`${FOOT} > :is(.out-more, .out-less)`, at('claude-out-fold.css'), 'body[data-agent="Claude Code"] .tool-out .out-less', at('claude-out-tail.css')), 'and over Show less\'s own padding');
  assert.equal(of(rulesOf(chatText.style()), '.out-open').margin, '0 4px 0 auto', 'Open in editor keeps its auto margin at the left');
});

test('the fold row\'s Open in editor stays at the right when it goes onto a line of its own', () => {
  const d = of(FOLD, `${PAGES} .tool-out.out-lined .out-fold > .out-open`);
  assert.equal(d.margin, '0 0 0 auto');
  assert.equal(d.order, '1');
});

test('in a command of a few lines the lines after the first start under the first line\'s words, and the ↳ is level with its row', () => {
  const pre = of(MARKS, 'body[data-agent] .tool.cc-shell .tool-in:not(.cmd-lines) pre');
  assert.equal(pre['padding-left'], 'calc(4px + 2ch)');
  assert.equal(pre['text-indent'], '-2ch', 'the "$ " hangs in the 2ch before the words on the first line only');
  assert.equal(of(rulesOf(chatText.style()), '.tool.cc-shell .tool-in pre::before').content, "'$ '");
  const mark = of(MARKS, 'body[data-agent] .tool.cc-shell .tool-in.one-line pre::after');
  assert.deepEqual([mark.top, mark.bottom, mark.left, mark.width], ['1lh', '0', 'calc(4px - .25ch)', '1.5ch'], 'from 2.25ch before the words, on the rows after the first');
  assert.equal(of(ROWS, 'body[data-agent] .tool.cc-shell .tool-row pre').padding, '0 4px', 'the pre has nothing over its first row');
});

/* Where the panel breaks a wrapped command on a Claude Code page (breaks() in media/claude-shell-words.js, its rule in
   claude-call-marks.css): a hyphenated word stays on one row, up to 12 characters on each side of its hyphen, and in a
   line with a run of 20 or more non-blank characters a row may break after a slash that has three characters on each
   side. */
const SW = require('../../media/claude-shell-words.js');

test('a command\'s hyphenated word is kept whole, or in pieces of the panel\'s size, and a path may break after a slash', () => {
  assert.deepEqual(SW.breaks('cat /nonexistent/k8scc-missing.txt'),
    [{ text: 'cat /nonexistent/' }, { text: 'k8scc-missing.txt', word: true }], 'no break after a slash without three characters before and after it');
  assert.deepEqual(SW.breaks('echo first-line && echo second-line-of-the-pair-that-wraps-in-a-narrow-box').filter((p) => p.word).map((p) => p.text),
    ['first-line', 'second-line-of-the-pair-', 'that-wraps-in-a-narrow-'], 'a long hyphenated word in pieces of at most 12 characters either side of a hyphen');
  assert.deepEqual(SW.breaks('cat /usr/local/share/nonexistentfolder/anotherlevel/apt-get-file.txt'),
    [{ text: 'cat /usr/' }, { wbr: true }, { text: 'local/' }, { wbr: true }, { text: 'share/' }, { wbr: true }, { text: 'nonexistentfolder/' },
      { wbr: true }, { text: 'anotherlevel/' }, { text: 'apt-get-file.txt', word: true }]);
  assert.deepEqual(SW.breaks('ls /usr/local/bin'), [{ text: 'ls /usr/local/bin' }], 'no break in a line without a run of 20 characters');
  assert.deepEqual(SW.breaks('dir C:\\Users\\someone\\Documents\\notes.txt').filter((p) => p.wbr).length, 3, 'and after a backslash in a line that names a drive');
  assert.equal(of(MARKS, 'body[data-agent] .tool.cc-shell .tool-in pre .cmd-word')['white-space'], 'pre', 'on a Codex page\'s shell call too');
});

/* Just enough of a document for paint(): elements with attributes, data and children. */
function fakeDoc() {
  const doc = {
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), dataset: {}, children: [], text: '', className: '',
        setAttribute(k, v) { this.attrs.set(k, String(v)); },
        hasAttribute(k) { return this.attrs.has(k); },
        set textContent(v) { this.text = String(v); this.children = []; },
        get textContent() { return this.children.length ? this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this.text; },
        replaceChildren(...n) { this.children = n; this.text = ''; },
        get firstChild() { return this.children[0] || null; },
      };
    },
  };
  return doc;
}

test('paint() puts a command\'s hyphenated words in spans that do not break and a <wbr> after a path\'s slashes, keeping the text as it is', () => {
  const pre = fakeDoc().createElement('pre');
  const cmd = 'mkdir -p /var/tmp/some-folder/inner-level && apt-get install build-essential';
  SW.paint(pre, cmd);
  assert.equal(pre.textContent, cmd, 'copying gives the command unchanged');
  const flat = (n) => (typeof n === 'string' ? [n] : [n, ...n.children.flatMap(flat)]);
  const all = pre.children.flatMap(flat).filter((n) => typeof n !== 'string');
  assert.deepEqual(all.filter((n) => n.className === 'cmd-word').map((n) => n.textContent), ['-p', 'some-folder', 'inner-level', 'apt-get', 'build-essential']);
  assert.deepEqual(all.filter((n) => n.tagName === 'WBR').map((n) => n.attrs.get('aria-hidden')), ['true'], 'after /var/ alone, not read out: no three characters follow /tmp/ before the word');
  const program = pre.children.find((n) => typeof n !== 'string' && n.dataset.part === 'program' && n.textContent === 'apt-get');
  assert.ok(program && program.children.length === 1 && program.children[0].className === 'cmd-word', 'a program with a hyphen is one piece inside its span');
});

/* A Bash row above its permission request's card while the card is folded to its title (lifted() in
   media/claude-command-fold.js), as the panel shows it: a one-line command is held to one row, with Show more under it
   when two or more rows are hidden; a single hidden row is shown instead. */
const CF = require('../../media/claude-command-fold.js');
const PAGE = chatText.script();

test('a command of one line over its request\'s folded card shows one row, with Show more under it', () => {
  const row = (classes, held) => ({ el: { classList: { contains: (c) => classes.includes(c) } }, held });
  assert.equal(CF.lifted(row(['tool', 'waiting'], false)), true, 'waiting, its card folded: the page has the row open again');
  assert.equal(CF.lifted(row(['tool', 'waiting'], true)), false, 'waiting, its card open: the row is held shut');
  assert.equal(CF.lifted(row(['tool'], false)), false, 'answered');
  assert.equal(CF.lifted(row(['tool', 'waiting'], undefined)), false, 'a row the page does not shut for its card');
  assert.equal(CF.LIFTED_ROWS, 1);
  assert.deepEqual(CF.footOf(1, 0, CF.LIFTED_ROWS), { spare: false, more: false, less: false }, 'a command of one row as it is');
  assert.deepEqual(CF.footOf(2, 0, CF.LIFTED_ROWS), { spare: true, more: false, less: false }, 'its second row shows rather than a row of buttons');
  assert.deepEqual(CF.footOf(5, 0, CF.LIFTED_ROWS), { spare: false, more: true, less: false });
  assert.deepEqual(CF.footOf(5, 0), { spare: true, more: false, less: false }, 'otherwise a command of five rows shows all five, the fifth in place of a row of buttons');
  const src = read('claude-command-fold.js');
  assert.match(src, /const least = lifted\(entry\) \? LIFTED_ROWS : 0;\s*if \(takes\(text\)\) paintOne\(entry, text, w, open, least \|\| ROWS\);/,
    'a one-line command that folds is held to one row over a folded card and to four otherwise; a shorter one shows all its rows either way');
  const marks = PAGE.indexOf("${waiting ? ' waiting' : ''}");
  const held = PAGE.indexOf('entry.held = heldShut;');
  const paint = PAGE.indexOf('CFD.paint(entry, shownInput(entry, item.input)');
  assert.ok(marks > 0 && held > marks && paint > held, 'chat.js marks the row as waiting and sets whether it is held shut before it folds the command');
});

/* The page follows the Claude Code panel when a permission request card is folded to its title. For a folded
   multiline command above that card, the page shows one row per line. "Show more" counts the rows hidden by that
   limit. A command too short to fold shows all its rows. */
test('over its request\'s folded card, each line of a folded multi-line command shows one row', () => {
  const block = (rows, starts = false) => ({ hidden: false, scrollWidth: 100, clientWidth: 100, scrollHeight: rows * 16, dataset: starts ? { starts: '' } : {} });
  const lines = [block(3), block(2), block(1), block(1)];
  assert.equal(CF.cutRows(lines, 16), 1, 'two rows a line otherwise: only the first line hides one');
  assert.equal(CF.cutRows(lines, 16, CF.LIFTED_ROWS), 3, 'one row a line over a folded card: its lines hide three rows');
  assert.equal(CF.cutRows([block(5, true)], 16, CF.LIFTED_ROWS), 4, 'a line that starts a statement too');
  assert.equal(CF.cutRows([block(5, true)], 16), 1, 'which shows four rows otherwise');
  const src = read('claude-command-fold.js');
  assert.match(src, /else if \(takesLines\(text\)\) paintLines\(entry, text, w, open, bash !== false, least\);\s*else clear\(entry\);/,
    'a multi-line command folded by its lines is held to one row a line over a folded card; a shorter one is not folded');
  assert.match(src, /if \(least && !unfolded\) pre\.style\.setProperty\('--rows', String\(least\)\);\s*else pre\.style\.removeProperty\('--rows'\);/,
    'the pre\'s --rows holds each line while folded, and is dropped once Show more unfolds them');
  assert.match(src, /cutRows\(rows, line, least\)/, 'the rows hidden are counted from what each line shows');
  assert.equal(CF.takesLines('echo one\necho two'), false, 'two short lines do not fold');
  assert.equal(CF.takes("python3 -c \"print('alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu')\""), false, 'nor does a line of 88 characters');
});
