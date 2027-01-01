// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long command on a Claude Code or OpenCode request card, held as the Claude Code panel's new look holds one
 * (media/claude-command-cap.js and .css, the command's box in media/claude-look.css, the wiring in media/chat.js). The
 * card is given a view: the log's height and the 35px over it, at most the page's, less what is under the card. The card
 * is at most its room, the larger of 70% of the view and 36 lines (at most the view less 118px); the command's box at
 * most 40% of the view and 1.85 lines more, 40% once it scrolls, and a command up to half the view and 39px is first given
 * more room. A box that scrolls has a row under it: "N more lines ↓", "More ↓" for one line taller than two rows, "N
 * more lines ↑" once nothing is below, "All lines in view"; "End of command" and the command's end, cut at its start to
 * about two of the box's lines. Its button scrolls by what shows over the row less a line, to the start of a line.
 * The measures used here are those of the panel's own page, 392px wide and 899px high, with its 12.87px command font on
 * 19.305px lines.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/claude-command-cap.js');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body[data-agent]';
const CARD = `${P} .permission:not(.settled)`;
/* The open card's rules shared by every page: its frame, title, fold button and spacing. */
const OPEN = 'body[data-agent] .permission:not(.settled)';
const LINE = 19.305;
const near = (a, b, d = 0.5) => Math.abs(a - b) <= d;

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The rules of style sheet `css`, { at, selector, decl }; @media, @container and @supports blocks are read into. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, cond) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|container|supports)\b/.test(head)) read(inner, [...cond, head]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(/;(?![^(]*\))/)) {
          const colon = part.indexOf(':');
          if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: cond, selector, decl });
      }
      i = j;
    }
  };
  read(text, []);
  return out;
}
const sheet = (file) => rulesOf(fs.readFileSync(path.join(MEDIA, file), 'utf8'));
const CAP = sheet('claude-command-cap.css');
const LOOK = sheet('claude-look.css');
/* The declarations of every rule of `rules` for `selector`, merged in order. */
const declOf = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector && !r.at.length).map((r) => r.decl));

/* A line of the command holding `text`, `rows` rows from `top`, as the page measures one. */
const lineAt = (top, rows = 1, text = '') => ({ textContent: text, getBoundingClientRect: () => ({ top, bottom: top + rows * LINE, height: rows * LINE }) });
/* The panel's page with its long one-line command (`echo` and 1,300 letters): the box 205.33px high from 250.61, its
   text 5px under its 1px edge, 686px of it, the row under it from 454.94. */
const TALL = { box: { top: 250.61, bottom: 455.94 }, area: { top: 213.61, bottom: 770 }, lines: [lineAt(256.61, 35)], scroll: { top: 0, height: 686, client: 203 }, pad: [5, 5], line: LINE, edge: 1 };
/* Its command of 42 one-row lines: the box 260.64px high, its row from 510.25. */
const lines42 = (scrolled) => Array.from({ length: 42 }, (_, k) => lineAt(256.61 - scrolled + k * LINE, 1, `line ${k}`));
const MANY = (scrolled = 0) => ({ box: { top: 250.61, bottom: 511.25 }, area: { top: 213.61, bottom: 770 }, lines: lines42(scrolled), scroll: { top: scrolled, height: 821, client: 259 }, pad: [5, 5], line: LINE, edge: 1 });

test('the card\'s view is the log\'s height and the 35px over it, at most the page\'s, less what is under the card', () => {
  assert.equal(C.viewOf(864, 899, 132), 767, 'the panel\'s page: its 864px under a 35px head, 132px under its card');
  assert.equal(C.viewOf(864, 899, 135), 764);
  assert.equal(C.viewOf(500, 520, 100), 420, 'never more than the page');
  assert.equal(C.viewOf(40, 899, 135), 0, 'never under nothing');
  assert.equal(C.OVER_TOP, 35);
});

test("the bar under the log takes the blocks it shows from the view, not the room around them, as the panel takes its message box's stack", () => {
  const styles = new Map();
  const win = { getComputedStyle: (e) => styles.get(e) || { display: 'block', position: 'static' } };
  const status = { clientHeight: 20, hidden: true };
  const banner = { clientHeight: 57 };
  const dock = { clientHeight: 106 };
  const menu = { clientHeight: 300 };
  styles.set(menu, { display: 'block', position: 'absolute' });
  const gone = { clientHeight: 30 };
  styles.set(gone, { display: 'none', position: 'static' });
  /* The bar 24px of fade over the log and 16px under the message box: 146px high, the blocks in it 106px. */
  assert.equal(C.underOf({ offsetHeight: 146, children: [status, dock, menu, gone] }, win), 106, 'the message box, not the bar\'s own room, nor what is hidden or floats over it');
  assert.equal(C.underOf({ offsetHeight: 203, children: [banner, dock] }, win), 163, 'a notice over the message box is one of its blocks');
  assert.equal(C.underOf(null, win), 0);
  assert.equal(C.viewOf(864, 899, C.underOf({ offsetHeight: 146, children: [dock] }, win)), 793, 'the page 899px high: 899 less the message box');
});

test('a command up to half the view and 39px (at 13px) is given more room before it scrolls', () => {
  assert.equal(C.wantsRoom(379, 767), true, 'the panel shows a command 379px high whole on a view of 767px');
  assert.equal(C.wantsRoom(422.5, 767), true);
  assert.equal(C.wantsRoom(423, 767), false);
  assert.equal(C.wantsRoom(686, 767), false, 'a taller one scrolls');
  assert.equal(C.wantsRoom(426, 767, 1.1), true, 'the 39px follows the card\'s text size');
});

test('the command\'s end shows about two of the box\'s lines of its last line, at least 60 characters', () => {
  assert.equal(C.endWidth(342, 12.87), 69, 'the panel\'s 342px box: two lines of 39 characters, less the 8 of the ↳ and one');
  assert.equal(C.endWidth(334, 12.87), 67);
  assert.equal(C.endWidth(200, 12.87), 60, 'a narrow box still shows 60');
  assert.equal(C.endWidth(0, 12.87), 60);
});

test('the end is the last line, cut at its start after "…", from the start of a word when that leaves 60 characters', () => {
  const tall = `echo ${'abcdefghij'.repeat(130)} > notes/b78-tall.txt`;
  assert.deepEqual(C.endLines(tall, 69), [`${C.END_CUT}cdefghij${'abcdefghij'.repeat(4)} > notes/b78-tall.txt`], 'as the panel shows that command');
  assert.equal(C.END_CUT, '\u2026\u2060', 'an ellipsis and a word joiner');
  const words = `ls ${Array.from({ length: 30 }, (_, i) => `word${i}`).join(' ')}`;
  const [cut] = C.endLines(words, 69);
  assert.ok(cut.startsWith(C.END_CUT));
  assert.ok(/^\S+ /.test(cut.slice(C.END_CUT.length)) && words.endsWith(cut.slice(C.END_CUT.length)), 'it starts at a word');
  assert.ok(Array.from(cut).length - 2 <= 69);
  assert.deepEqual(C.endLines('npm test', 69), ['npm test'], 'a short line whole');
  assert.deepEqual(C.endLines(`cat > f <<'END'\n  line one  \nEND\n`, 69), ['END'], 'spaces at its ends and a final break left out');
  assert.deepEqual(C.endLines('', 69), [''], 'nothing to show');
});

test('when comments end the command, the end is its last other line, how many lines are between, and the last', () => {
  assert.deepEqual(C.endLines('make build\n# built', 69), ['make build', '# built']);
  assert.deepEqual(C.endLines('make build\n# a\n# b\n#c', 69), ['make build', '… +2 lines', '#c']);
  assert.deepEqual(C.endLines('make build\n# a\n\n# b', 69), ['make build', '… +1 line', '# b'], 'an empty line is not counted');
  assert.deepEqual(C.endLines('# only\n# comments', 69), ['# comments']);
});

test('the end shows a character that would not, by its code; a line not all ASCII is cut at 60 characters', () => {
  assert.deepEqual(C.endLines('echo a\u200bb', 69), ['echo a«U+200B»b']);
  const wide = `echo ${'é'.repeat(80)}`;
  assert.equal(Array.from(C.endLines(wide, 69)[0]).length, 60 + 2);
});

test('a hyphenated word of 2 to 18 characters in the end is kept on one line', () => {
  assert.deepEqual(C.endWords('cdefghij > notes/b78-tall.txt --dry-run x'), [
    { text: 'cdefghij > ', word: false }, { text: 'notes/b78-tall.txt', word: true }, { text: ' ', word: false }, { text: '--dry-run', word: true }, { text: ' x', word: false }]);
  assert.deepEqual(C.endWords('a-very-long-hyphenated-name'), [{ text: 'a-very-long-hyphenated-name', word: false }], 'longer than 18 it may break');
});

test('the row counts the lines below the box; one line taller than two rows is "More", and its ↳ shows while that line goes on', () => {
  const one = C.rowState(TALL);
  assert.equal(one.below, 1);
  assert.equal(one.above, 0);
  assert.equal(one.uncounted, true);
  assert.equal(one.goesOn, true);
  assert.equal(one.inView, 205);
  assert.deepEqual(C.rowWords(one), { words: 'More', label: 'Show more below', arrow: 'down', disabled: false });
  const many = C.rowState(MANY());
  assert.equal(many.below, 29, 'the panel says "29 more lines" over that box');
  assert.equal(many.uncounted, false);
  assert.equal(many.goesOn, false, 'a line of one row does not go on');
  assert.deepEqual(C.rowWords(many), { words: '29 more lines', label: 'Show 29 more lines below', arrow: 'down', disabled: false });
});

test('at the box\'s end the row counts the lines above, and with none either way it cannot be pressed', () => {
  const end = C.rowState(MANY(562));
  assert.equal(end.below, 0);
  assert.equal(end.above, 29, 'the panel says "29 more lines" and "Show 29 more lines above" there');
  assert.deepEqual(C.rowWords(end), { words: '29 more lines', label: 'Show 29 more lines above', arrow: 'up', disabled: false });
  assert.deepEqual(C.rowWords({ above: 0, below: 0, uncounted: false }), { words: 'All lines in view', label: '', arrow: '', disabled: true });
  assert.equal(C.rowWords({ above: 0, below: 1, uncounted: false }).words, '1 more line');
  assert.equal(C.rowWords({ above: 0, below: 1234, uncounted: false }).words, '1,234 more lines');
});

test('a line cut at the box\'s top fades out once more than a fifth of it is hidden', () => {
  const lined = C.rowState(MANY(237));
  assert.deepEqual([lined.left, lined.fade], [19, 0], 'a line at the top: all of it shows, no fade, as on the panel');
  const cut = C.rowState(MANY(17));
  assert.equal(cut.left, 7, 'as the panel shows a line 17px into the box');
  assert.equal(cut.fade, 1);
  assert.deepEqual([C.rowState(MANY()).left, C.rowState(MANY()).fade], [0, 0], 'nothing above, no fade');
});

test('the button scrolls by what shows over the row less a line, ending at the start of a line', () => {
  const tall = C.pageStep(454.94 - 250.61, LINE, (step) => C.offsetAt(TALL.lines, 250.61 + 1 + step, LINE)[0]);
  assert.ok(near(tall, 179), `the panel's long line scrolls by 179px (${tall})`);
  const many = C.pageStep(510.25 - 250.61, LINE, (step) => C.offsetAt(lines42(0), 250.61 + 1 + step, LINE)[0]);
  assert.ok(near(many, 237), `its 42 lines by 237px (${many})`);
  assert.equal(C.pageStep(30, LINE, () => 0), LINE, 'at least a line');
  assert.equal(C.pageStep(30, LINE, () => 15), LINE, 'not to the start of a line when that leaves under half a line');
});

test('Down and Up on the button scroll by the rest of the line cut, a whole line once that is over one and a half', () => {
  assert.equal(C.lineStep(16.65, LINE), 16.65);
  assert.equal(C.lineStep(40, LINE), LINE);
  assert.equal(C.lineStep(null, LINE), LINE);
});

test('the command\'s box scrolls with an 8px gutter at its right and no padding there, as the panel\'s', () => {
  const d = declOf(LOOK, `${CARD} .perm-what.mono`);
  assert.equal(d.padding, '5px 0 5px 8px');
  assert.equal(d['overflow-y'], 'auto');
  assert.equal(d['scrollbar-gutter'], 'stable');
  assert.equal(d['box-sizing'], 'border-box', 'its height counts its padding and edge, as the panel\'s 306.8px does');
  const bar = declOf(CAP, `${CARD} > .perm-what.mono::-webkit-scrollbar`);
  assert.deepEqual([bar.width, bar.height], ['8px', '8px']);
  assert.equal(declOf(CAP, `${CARD} > .perm-what.mono::-webkit-scrollbar-track`).margin, '4px');
  const thumb = declOf(CAP, `${CARD} > .perm-what.mono::-webkit-scrollbar-thumb`);
  assert.deepEqual([thumb['min-height'], thumb.border, thumb['border-radius'], thumb['background-clip']], ['24px', '2px solid transparent', '4px', 'padding-box']);
});

test('the box is held to 40% of the view and 1.85 lines more, 40% once it scrolls, and gives way first on the card', () => {
  assert.equal(declOf(CAP, `body[data-agent] .permission:not(.settled):has(> .perm-what.mono:not([hidden]))`)['--command-height'], 'calc(var(--view) * var(--command-share, .4))');
  /* The defaults the takes change are on a rule no more specific than the takes' own, so that the takes win; the room is
     every open card's, whatever it asks. */
  const card = declOf(CAP, OPEN);
  assert.deepEqual([card['--view'], card['--rows'], card['--around']], ['100vh', '36', '118px']);
  assert.equal(card['--room'], 'max(var(--view) * .7, min(var(--rows) * var(--vscode-chat-font-size, 13px), var(--view) - var(--around)))');
  assert.equal(card['max-height'], 'calc(var(--room) + 2 * 10px + 2 * 1px)', 'the room inside the card\'s 10px padding and 1px edge');
  assert.equal(card['overflow-y'], 'auto');
  const box = declOf(CAP, `body[data-agent] .permission:not(.settled) > .perm-what.mono`);
  assert.equal(box['--spare'], 'calc(var(--vscode-chat-font-size, 13px) * 1.85)');
  assert.equal(box['max-height'], 'calc(var(--command-height, 40vh) + var(--spare))');
  assert.equal(box['flex-shrink'], '1');
  assert.equal(box['min-height'], 'calc-size(max-content, min(size, 5.25em))');
  assert.equal(declOf(CAP, `body[data-agent] .permission:not(.settled) > .perm-what.mono[data-full]`)['max-height'], 'max(0px, var(--command-height, 40vh))');
  assert.equal(declOf(CAP, `body[data-agent] .permission:not(.settled):has(> .perm-what.mono:not([hidden])) > :not(.perm-what.mono)`)['flex-shrink'], '0');
  const room = declOf(CAP, `body[data-agent] .permission:not(.settled)[data-command-takes~="room"]`);
  assert.deepEqual([room['--rows'], room['--command-share']], ['999', '.5']);
  assert.equal(declOf(CAP, `body[data-agent] .permission:not(.settled)[data-command-takes~="top"]`)['--around'], '90px');
  const whole = declOf(CAP, `body[data-agent] .permission:not(.settled)[data-command-takes~="whole"] > .perm-what.mono`);
  assert.deepEqual([whole.flex, whole['max-height']], ['none', 'none']);
  const order = CAP.map((r) => r.selector);
  assert.ok(order.indexOf(`body[data-agent] .permission:not(.settled)[data-command-takes~="whole"] > .perm-what.mono`) > order.indexOf(`body[data-agent] .permission:not(.settled) > .perm-what.mono[data-full]`), 'a box shown whole is not held');
});

test('the row carries the box\'s well on under it, its edge at its sides and foot, and meets the box', () => {
  const row = declOf(CAP, `${CARD}:not(.folded) > .cmd-row`);
  assert.equal(row.display, 'grid');
  assert.equal(row['grid-template-columns'], 'fit-content(100%) minmax(0, 1fr)');
  assert.equal(row['align-items'], 'last baseline');
  assert.equal(row.border, '1px solid var(--at-box-border)');
  assert.equal(row['border-top-color'], 'transparent');
  assert.equal(row['border-radius'], '0 0 8px 8px');
  assert.equal(row['margin-bottom'], '6px');
  assert.equal(row.background, 'linear-gradient(var(--cc-card-well), var(--cc-card-well)), var(--at-raised)');
  assert.equal(row['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 1.1)');
  const meet = declOf(CAP, `${CARD} > .perm-what.mono:has(+ .cmd-row:not([hidden]))`);
  assert.deepEqual([meet['margin-bottom'], meet['border-bottom-left-radius'], meet['border-bottom-right-radius']], ['-1px', '0', '0']);
  const fadeBelow = declOf(CAP, `${CARD} > .cmd-row[data-below]::before`);
  assert.equal(fadeBelow.height, 'clamp(0px, var(--in-view) - 1.8em, 1.2em)');
  assert.equal(fadeBelow['mask-image'], 'linear-gradient(transparent, #000)');
  const fadeTop = declOf(CAP, `${CARD} > .cmd-row > .cmd-top-fade`);
  assert.equal(fadeTop['mask-image'], 'linear-gradient(#000, transparent min(var(--left), 100%))');
  assert.equal(fadeTop['--height'], '1.2em');
});

test('its button, its label and the end take the panel\'s sizes, weights and inks', () => {
  const more = declOf(CAP, `${CARD} .cmd-more`);
  assert.equal(more.margin, '2px 2px 2px calc(2px + 1.4em)');
  assert.equal(more.padding, '1px 6px');
  assert.equal(more['border-radius'], '4px');
  assert.equal(more.color, 'var(--cc-ink-read)');
  assert.equal(more['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * .85)');
  assert.equal(more['font-weight'], '500');
  assert.equal(more['font-variant-numeric'], 'tabular-nums');
  assert.equal(declOf(CAP, `${CARD} .cmd-more:hover`).background, 'var(--at-fill-hover)');
  const off = declOf(CAP, `${CARD} .cmd-more[aria-disabled]`);
  assert.deepEqual([off.color, off['font-weight'], off['pointer-events']], ['var(--cc-quiet)', '400', 'none']);
  const arrow = declOf(CAP, `${CARD} .cmd-more > .cmd-more-arrow:is(.cc-arrow-down, .cc-arrow-up)`);
  assert.deepEqual([arrow['--cc-arrow'], arrow.width, arrow.height, arrow.color, arrow.background, arrow.margin, arrow['vertical-align'], arrow.translate, arrow.mask],
    ['clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)', 'var(--cc-arrow)', 'var(--cc-arrow)', 'var(--cc-quiet)', 'currentColor',
      '0 -1px 0 3px', 'round(.3em - var(--cc-arrow) / 2, 1px)', '0 -1px', 'var(--cc-sign-arrow-down) center / 100% 100% no-repeat'],
    'the panel\'s small arrow, as it sizes, places and inks it');
  assert.equal(declOf(CAP, `${CARD} .cmd-more > .cmd-more-arrow.cc-arrow-up`)['mask-image'], 'var(--cc-sign-arrow-up)');
  const label = declOf(CAP, `${CARD} .cmd-end-label`);
  assert.deepEqual([label.color, label['margin-right'], label['text-align'], label['text-overflow']], ['var(--cc-quiet)', '10px', 'right', 'ellipsis']);
  const end = declOf(CAP, `${CARD} .cmd-end`);
  assert.deepEqual([end.margin, end['font-size'], end['font-family'], end.color, end['max-height']], ['1px 8px 5px', '.9em', 'var(--mono)', 'var(--at-ink-strong)', 'calc(var(--whole) + .75em)']);
  assert.equal(end['--whole'], '4.5em');
  assert.equal(declOf(CAP, `${CARD} .cmd-end > span`)['padding-left'], '2ch');
  assert.equal(declOf(CAP, `${CARD} .cmd-end .cmd-word`)['white-space'], 'pre');
});

test('a high contrast theme draws the row\'s top edge, no fades, and underlines the button', () => {
  const HC = 'body.vscode-high-contrast[data-agent] .permission:not(.settled)';
  assert.equal(declOf(CAP, `${HC} > .cmd-row`)['border-top-color'], 'var(--vscode-contrastBorder)');
  assert.equal(declOf(CAP, `${HC} > .cmd-row:not([data-sliver])::before`).display, 'none', 'but the card\'s background over a sliver of the box');
  assert.equal(declOf(CAP, `${HC} > .cmd-row > .cmd-top-fade`).display, 'none');
  assert.equal(declOf(CAP, `${HC} .cmd-more:not([aria-disabled])`)['text-decoration'], 'underline');
});

test('the row\'s sheet loads after claude-look.css and its script before chat.js; chat.js keeps each request\'s command on every page', () => {
  assert.equal(at('claude-command-cap.css'), at('claude-look.css') + 1);
  assert.ok(at('claude-command-cap.js') > 0 && at('claude-command-cap.js') < at('chat.js'));
  assert.equal(pageFiles.STYLES.filter((s) => s[1] === 'claude-command-cap.css').length, 1);
  const page = chatText.script();
  assert.match(page, /if \(window\.ClaudeCommandCap\) window\.ClaudeCommandCap\.paint\(entry\.el, entry\.what, document\);/);
  const fill = page.indexOf('const lines = P.requestLines(req, decided);');
  const cls = page.indexOf('entry.el.className = `permission${decided', fill);
  const call = page.indexOf('window.ClaudeCommandCap.paint(', fill);
  assert.ok(fill > 0 && cls > fill && call > cls, 'it runs once the card\'s class says whether it is answered');
});

/* ---------- on a stand-in page ---------- */

/* A small page for paint(): elements with children, classes, attributes, a style, scroll measures and a box (`rect`);
   the frame callbacks it is given are run by flush(). Its bar under the log shows a message box `held` high inside its
   own room of 40px, and its hidden button to the latest message is 28px high with a 1px edge, as on the page. */
function page({ innerHeight = 899, log = 864, held = 109 } = {}) {
  const frames = [];
  const ids = { log: { clientHeight: log }, bottom: { offsetHeight: held + 40, children: [{ clientHeight: held }] },
    toBottom: { hidden: true, clientHeight: 0, own: { height: '28px', boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px', paddingTop: '3px', paddingBottom: '3px' } } };
  const doc = {
    activeElement: null,
    createElement: (tag) => node(tag),
    createTreeWalker: () => ({ nextNode: () => null }),
    getElementById: (id) => ids[id] || null,
  };
  doc.defaultView = {
    innerHeight,
    getComputedStyle: (e) => e.own || ({ lineHeight: `${LINE}px`, fontSize: e.mono ? '12.87px' : '13px', paddingTop: '5px', paddingBottom: '5px' }),
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
  };
  function node(tag, cls = '') {
    const e = {
      tagName: tag.toUpperCase(), className: cls, children: [], parent: null, attrs: {}, dataset: {}, hidden: false, listeners: {}, _text: '',
      style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
      rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientTop: 1, offsetWidth: 334,
      get isConnected() { return true; },
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
      set textContent(t) { this._text = String(t); this.children = []; },
      get classList() { const list = () => this.className.split(/\s+/).filter(Boolean); return { contains: (c) => list().includes(c) }; },
      get nextElementSibling() { const p = this.parent; return p ? p.children[p.children.indexOf(this) + 1] || null : null; },
      append(...kids) { for (const k of kids) { if (typeof k === 'string') { this._text += k; continue; } k.parent = this; this.children.push(k); } },
      after(k) { const p = this.parent; k.parent = p; p.children.splice(p.children.indexOf(this) + 1, 0, k); },
      before(...kids) { const p = this.parent; for (const k of kids) { k.parent = p; p.children.splice(p.children.indexOf(this), 0, k); } },
      remove() { const p = this.parent; if (p) p.children.splice(p.children.indexOf(this), 1); this.parent = null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      hasAttribute(k) { return k in this.attrs; },
      toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
      addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
      contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
      querySelector: () => null,
      querySelectorAll(sel) { return sel === C.LINES ? (this.lines || []) : []; },
      getClientRects() { return this.hidden ? [] : [this.rect]; },
      getBoundingClientRect() { return this.rect; },
    };
    return e;
  }
  const card = node('div', 'permission');
  const box = node('div', 'perm-what mono');
  box.mono = true;
  card.append(node('div', 'perm-title'), box, node('div', 'perm-desc'));
  const flush = () => { while (frames.length) frames.shift()(); };
  return { doc, card, box, node, flush };
}
/* The page's box holding the panel's 42-line command: 260.64px of it shown, its row 49px under it. */
function holdMany(p) {
  p.box.textContent = Array.from({ length: 42 }, (_, i) => `line ${i}`).join('\n');
  p.box.lines = lines42(0);
  p.box.rect = { top: 250.61, bottom: 511.25, left: 29, right: 363, width: 334, height: 260.64 };
  Object.assign(p.box, { scrollHeight: 821, clientHeight: 259 });
  p.card.rect = { top: 212.61, bottom: 771.5, left: 20, right: 372, width: 352, height: 558.89 };
  Object.assign(p.card, { scrollHeight: 557, clientHeight: 557 });
}

test('paint gives an open command card its view and a row under the box, which shows once a line is below the box', () => {
  const p = page();
  holdMany(p);
  C.paint(p.card, p.box, p.doc);
  const row = p.box.nextElementSibling;
  assert.equal(row.className, 'cmd-row', 'the row goes right after the box');
  assert.equal(row.hidden, true, 'and waits for the page\'s measures');
  p.flush();
  assert.equal(p.card.style.props['--view'], '764px');
  assert.equal(p.box.hasAttribute('data-full'), true, 'a box over its height is held to its 40%');
  assert.equal(row.hidden, false);
  const [more, label] = row.children;
  assert.equal(more.tagName, 'BUTTON');
  assert.equal(more.textContent, '29 more lines');
  assert.equal(more.getAttribute('aria-label'), 'Show 29 more lines below');
  assert.equal(more.children[1].className, 'cmd-more-arrow cc-arrow-down');
  assert.equal(label.textContent, 'End of command');
  assert.equal(row.hasAttribute('data-below'), true);
  const ends = row.children.filter((c) => c.className === 'cmd-end');
  assert.deepEqual(ends.map((e) => e.textContent), ['line 41']);
  assert.equal(p.card.dataset.commandTakes, undefined, 'a command that tall is not given more room');
});

/* The page's box of the 42-line command on a card over its room, where the box gives way to its row (flex-shrink):
   266.8px of it shows while the row is hidden, 227.5px once the row shows. */
function givesWay(p) {
  holdMany(p);
  const shown = () => { const row = p.box.nextElementSibling; return !!row && row.className === 'cmd-row' && !row.hidden; };
  Object.defineProperty(p.box, 'rect', { get: () => { const height = shown() ? 227.5 : 266.8; return { top: 250.61, bottom: 250.61 + height, left: 29, right: 363, width: 334, height }; } });
  Object.defineProperty(p.box, 'clientHeight', { get: () => (shown() ? 225.5 : 264.8) });
}

test('the row counts the lines below the box as the box stands with the row shown, also once the card is laid out again', () => {
  const p = page();
  givesWay(p);
  C.paint(p.card, p.box, p.doc);
  p.flush();
  const row = p.box.nextElementSibling;
  const more = row.children[0];
  assert.equal(row.hidden, false);
  assert.equal(more.textContent, '31 more lines', 'the 227.5px the box keeps over its row leave 31 of the 42 lines below it, not the 29 it left before the row showed');
  assert.equal(more.getAttribute('aria-label'), 'Show 31 more lines below');
  /* A shorter page lays the card out again: the row is put away, the lines counted and the row shown in one task, the box
     the same size after it as before, so a ResizeObserver on the box does not call again. */
  p.doc.defaultView.innerHeight = 880;
  C.paint(p.card, p.box, p.doc);
  p.flush();
  assert.equal(p.card.style.props['--view'], '745px', 'the card has the shorter page\'s view');
  assert.equal(row.hidden, false);
  assert.equal(more.textContent, '31 more lines', 'and its row counts the lines as the box stands once the row shows again');
});

test('a command that fits shows no row, and an answered card lets go of its command', () => {
  const p = page();
  p.box.textContent = 'npm test';
  p.box.lines = [lineAt(256.61, 1, 'npm test')];
  p.box.rect = { top: 250.61, bottom: 281.92, left: 29, right: 363, width: 334, height: 31.3 };
  Object.assign(p.box, { scrollHeight: 29, clientHeight: 29 });
  p.card.rect = { top: 212.61, bottom: 500, left: 20, right: 372, width: 352, height: 287 };
  Object.assign(p.card, { scrollHeight: 285, clientHeight: 285 });
  C.paint(p.card, p.box, p.doc);
  p.flush();
  const row = p.box.nextElementSibling;
  assert.equal(row.hidden, true);
  assert.equal(p.box.hasAttribute('data-full'), false);
  const q = page();
  holdMany(q);
  C.paint(q.card, q.box, q.doc);
  q.flush();
  q.card.className = 'permission settled tl decision-allowOnce';
  C.paint(q.card, q.box, q.doc);
  assert.equal(q.box.nextElementSibling.hidden, true, 'the row goes away');
  assert.equal(q.box.hasAttribute('data-full'), false);
  assert.equal(q.card.style.props['--view'], undefined);
});

test('the row\'s button scrolls the box down to the start of a line, and back to its top from its end', () => {
  const p = page();
  holdMany(p);
  C.paint(p.card, p.box, p.doc);
  p.flush();
  const row = p.box.nextElementSibling;
  row.rect = { top: 510.25, bottom: 559, left: 29, right: 363, width: 334, height: 48.75 };
  const more = row.children[0];
  more.listeners.click[0]();
  assert.ok(near(p.box.scrollTop, 237), `by 237px as on the panel (${p.box.scrollTop})`);
  p.box.scrollTop = 562;
  p.box.lines = lines42(562);
  for (const fn of p.box.listeners.scroll) fn();
  p.flush();
  assert.equal(more.textContent, '29 more lines');
  assert.equal(more.getAttribute('aria-label'), 'Show 29 more lines above');
  assert.equal(row.hasAttribute('data-below'), false);
  more.listeners.click[0]();
  assert.equal(p.box.scrollTop, 0);
});

test('a command up to half the view and 39px is shown whole once the card gives it room', () => {
  const p = page();
  p.box.textContent = 'x'.repeat(700);
  p.box.lines = [lineAt(256.61, 19, 'x'.repeat(700))];
  /* Over its 40% and spare until the card gives it room: then 379px fits under half the view and its spare. */
  Object.defineProperty(p.box, 'clientHeight', { get: () => (/room/.test(p.card.dataset.commandTakes || '') ? 377 : 329) });
  p.box.scrollHeight = 377;
  p.box.rect = { top: 144, bottom: 523, left: 29, right: 363, width: 334, height: 379 };
  p.card.rect = { top: 106, bottom: 771, left: 20, right: 372, width: 352, height: 665 };
  Object.assign(p.card, { scrollHeight: 663, clientHeight: 663 });
  C.paint(p.card, p.box, p.doc);
  p.flush();
  assert.equal(p.card.dataset.commandTakes, 'room', 'the first take is enough');
  assert.equal(p.box.hasAttribute('data-full'), false);
  assert.equal(p.box.nextElementSibling.hidden, true, 'and there is no row');
});
