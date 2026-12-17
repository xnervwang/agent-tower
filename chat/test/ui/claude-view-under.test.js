// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps of a request card's view the Claude Code panel's new look narrows its card under (media/claude-command-cap.js
 * stepsOf, paintUnder, markLast, clearUnder), the call of them on a card with a command and on one without, and the
 * rules media/claude-view-under.css narrows the card by, with its place among the page's style sheets.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const C = require('../../media/claude-command-cap.js');
const { STYLES } = require('../../src/ui/page-files');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');

/* A stand-in element: classes, attributes, children, whether it is laid out, and its scroll and client heights. */
function el(cls = '', { shown = true, hidden = false, scroll = 0, client = 0, kids = [] } = {}) {
  const attrs = new Map();
  const e = {
    hidden, scrollHeight: scroll, clientHeight: client, children: kids, dataset: {},
    classList: { contains: (c) => cls.split(/\s+/).includes(c) },
    getClientRects: () => (shown ? [{}] : []),
    setAttribute: (n, v) => attrs.set(n, String(v)), removeAttribute: (n) => attrs.delete(n), hasAttribute: (n) => attrs.has(n),
    getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null),
    querySelectorAll: (sel) => {
      if (sel.includes('[data-last-block]')) return kids.filter((k) => k.hasAttribute('data-last-block'));
      return kids.filter((k) => !k.hidden && ((sel.includes('.perm-what.mono') && k.classList.contains('perm-what') && k.classList.contains('mono'))
        || (sel.includes('.perm-diff') && k.classList.contains('perm-diff'))));
    },
  };
  e.removeAttribute = (n) => { attrs.delete(n); if (n === 'data-view-under') delete e.dataset.viewUnder; };
  return e;
}
const doc = (size = 13) => ({ defaultView: { getComputedStyle: () => ({ fontSize: `${size}px` }) } });

test('the steps are 600, 480, 400, 360, 330 and 300, as the panel lists them', () => {
  assert.deepStrictEqual(C.UNDER, [600, 480, 400, 360, 330, 300]);
});

test('a view under a step is under it, and one at a step is not', () => {
  assert.deepStrictEqual(C.stepsOf(697), []);
  assert.deepStrictEqual(C.stepsOf(600), []);
  assert.deepStrictEqual(C.stepsOf(599), [600]);
  assert.deepStrictEqual(C.stepsOf(557), [600]);
  assert.deepStrictEqual(C.stepsOf(480), [600]);
  assert.deepStrictEqual(C.stepsOf(457), [600, 480]);
  assert.deepStrictEqual(C.stepsOf(377), [600, 480, 400]);
  assert.deepStrictEqual(C.stepsOf(342), [600, 480, 400, 360]);
  assert.deepStrictEqual(C.stepsOf(312), [600, 480, 400, 360, 330]);
  assert.deepStrictEqual(C.stepsOf(277), [600, 480, 400, 360, 330, 300]);
});

test('with a larger text the steps between 300 and 600 grow with it, up to 600; 300 and 600 do not', () => {
  /* 1.2 times 13px: 480 is 576, 400 is 480, 360 is 432, 330 is 396. */
  assert.deepStrictEqual(C.stepsOf(420, 1.2), [600, 480, 400, 360]);
  assert.deepStrictEqual(C.stepsOf(450, 1.2), [600, 480, 400]);
  assert.deepStrictEqual(C.stepsOf(500, 1.2), [600, 480]);
  /* Twice 13px: every step between is held to 600; 300 stays 300. */
  assert.deepStrictEqual(C.stepsOf(590, 2), [600, 480, 400, 360, 330]);
  assert.deepStrictEqual(C.stepsOf(610, 2), []);
  /* A smaller text does not lower a step. */
  assert.deepStrictEqual(C.stepsOf(470, 0.8), [600, 480]);
});

test('paintUnder lists the steps of the view on the card, 360 too for one under 400 alone that is still over', () => {
  const box = el('perm-what mono', { scroll: 400, client: 150 });
  const card = el('permission', { scroll: 300, client: 300, kids: [box] });
  C.paintUnder(card, 377, doc());
  assert.strictEqual(card.dataset.viewUnder, '600 480 400 360');
  const still = el('permission', { scroll: 300, client: 300, kids: [el('perm-what mono', { scroll: 100, client: 100 })] });
  C.paintUnder(still, 377, doc());
  assert.strictEqual(still.dataset.viewUnder, '600 480 400');
  const over = el('permission', { scroll: 320, client: 300, kids: [] });
  C.paintUnder(over, 377, doc());
  assert.strictEqual(over.dataset.viewUnder, '600 480 400 360', 'the card itself over');
  const lower = el('permission', { scroll: 320, client: 300, kids: [] });
  C.paintUnder(lower, 312, doc());
  assert.strictEqual(lower.dataset.viewUnder, '600 480 400 360 330', 'under 330 already');
  const high = el('permission', { scroll: 900, client: 300, kids: [] });
  C.paintUnder(high, 650, doc());
  assert.strictEqual(high.dataset.viewUnder, '', 'over every step: none listed');
});

test('paintUnder takes the card\'s text size from the card', () => {
  const card = el('permission', { kids: [] });
  C.paintUnder(card, 420, doc(15.6));
  assert.strictEqual(card.dataset.viewUnder, '600 480 400 360');
  C.paintUnder(card, 420, doc(13));
  assert.strictEqual(card.dataset.viewUnder, '600 480');
});

test('markLast marks the last block before the answers that takes room, if it is one of the blocks, and no other', () => {
  const title = el('perm-title'), what = el('perm-what mono'), row = el('cmd-row'), desc = el('perm-desc'), reason = el('perm-reason', { shown: false });
  const actions = el('perm-actions'), result = el('perm-result');
  const card = el('permission', { kids: [title, what, row, desc, reason, actions, result] });
  C.markLast(card);
  assert.deepStrictEqual([title, what, row, desc, reason, actions, result].map((e) => e.hasAttribute('data-last-block')), [false, false, false, true, false, false, false]);
  desc.hidden = true;
  C.markLast(card);
  assert.ok(row.hasAttribute('data-last-block') && !desc.hasAttribute('data-last-block'), 'the row once the description is hidden');
  const shownReason = el('perm-reason');
  const card2 = el('permission', { kids: [el('perm-title'), el('perm-what mono'), shownReason, el('perm-actions')] });
  C.markLast(card2);
  assert.ok(card2.children.every((e) => !e.hasAttribute('data-last-block')), 'a reason last: none marked');
  const diff = el('perm-diff'), boxRow = el('box-row'), line = el('cc-file-line');
  const card3 = el('permission', { kids: [el('perm-title'), line, diff, boxRow, el('perm-actions')] });
  C.markLast(card3);
  assert.ok(boxRow.hasAttribute('data-last-block') && !diff.hasAttribute('data-last-block'));
  const boxes = el('perm-boxes');
  const card4 = el('permission', { kids: [el('perm-title'), boxes, el('perm-actions')] });
  C.markLast(card4);
  assert.ok(boxes.hasAttribute('data-last-block'), 'the boxes of what else a request is about');
});

test('clearUnder takes the steps and the mark off', () => {
  const desc = el('perm-desc');
  const card = el('permission', { kids: [el('perm-what mono'), desc, el('perm-actions')] });
  C.paintUnder(card, 342, doc());
  assert.ok(desc.hasAttribute('data-last-block'));
  card.setAttribute('data-view-under', card.dataset.viewUnder);
  C.clearUnder(card);
  assert.ok(!card.hasAttribute('data-view-under') && !desc.hasAttribute('data-last-block'));
});

test('a card with a command lists its steps as it is laid out, before its takes, and lets them go once answered', () => {
  const src = read('claude-command-cap.js');
  const m = src.match(/function measure\(s, anew\) \{([\s\S]*?)\n {2}\}/);
  assert.ok(m, 'measure');
  const body = m[1];
  assert.ok(body.indexOf('paintUnder(s.card, view, s.doc)') >= 0 && body.indexOf('paintUnder(s.card, view, s.doc)') < body.indexOf('takes(s)'));
  assert.ok(/update\(s\);\s*markLast\(s\.card\);/.test(body), 'the last block marked after each update');
  assert.ok(/function stop\(s\) \{[\s\S]*?clearUnder\(s\.card\)/.test(src));
});

test('a card without a command lists its steps from its own view; one with a command is left to claude-command-cap.js', () => {
  const src = read('claude-box-cap.js');
  assert.ok(/if \(!hasCommand\(s\)\) C\.paintUnder\(s\.card, view, s\.doc\);/.test(src));
  assert.ok(/C\.markLast\(s\.card\)/.test(src));
  assert.ok(/function stop\(s\) \{[\s\S]*?C\.clearUnder\(s\.card\)/.test(src));
});

/* The declarations of the rule whose selector is `sel` in sheet `css`. */
function rule(css, sel) {
  const at0 = css.indexOf(`${sel} {`);
  assert.ok(at0 >= 0, `a rule ${sel}`);
  return css.slice(at0 + sel.length + 2, css.indexOf('}', at0)).replace(/\s+/g, ' ').trim();
}
const P = 'body:not([data-agent="Codex"]) .permission:not(.settled)';

test('the margin the room leaves: 90px under 600, 82px under 400, 74px under 360, 64px under 300 with a command or a reason', () => {
  const css = read('claude-view-under.css');
  assert.strictEqual(rule(css, `${P}[data-view-under~="600"]`), '--around: 90px;');
  assert.strictEqual(rule(css, `${P}[data-view-under~="600"][data-view-under~="400"]`), '--around: 82px;');
  assert.strictEqual(rule(css, `${P}[data-view-under~="600"][data-view-under~="360"]`), '--around: 74px;');
  assert.strictEqual(rule(css, `${P}:not(.folded)[data-view-under~="300"]:has(> .perm-reason:not([hidden]):not(:empty), > .perm-what.mono:not([hidden]))`), '--around: 64px;');
});

test('under 360 the card is 8px over and under, its room inside that; its command\'s and other words\' boxes 1px and 2px higher', () => {
  const css = read('claude-view-under.css');
  assert.strictEqual(rule(css, `${P}:not(.folded)[data-view-under~="360"]`), 'padding-block: 8px; max-height: calc(var(--room) + 2 * 8px + 2 * 1px);');
  assert.strictEqual(rule(css, `${P}:not(.folded)[data-view-under~="360"] .perm-fold`), 'margin-top: -2px;');
  assert.ok(css.includes(`${P}[data-view-under~="360"] > .perm-what.mono,\n${P}[data-view-under~="360"] .perm-box-text {\n  margin-top: -2px;\n  padding-block: 1px;\n}`));
});

test('under 400 the last block keeps no margin under it, a row not last 2px; a change keeps 3.4 em of the panel\'s box; the folder 3 lines, 2 over a change', () => {
  const css = read('claude-view-under.css');
  assert.strictEqual(rule(css, `${P}[data-view-under~="400"] > [data-last-block]`), 'margin-bottom: 0;');
  assert.strictEqual(rule(css, `${P}[data-view-under~="400"] > :is(.cmd-row, .box-row):not([data-last-block])`), 'margin-bottom: 2px;');
  assert.strictEqual(rule(css, `${P}[data-view-under~="400"] > .perm-diff`), 'min-height: calc-size(max-content, min(size, var(--vscode-chat-font-size, 13px) * .99 * 3.4));');
  assert.strictEqual(rule(css, `${P}[data-view-under~="400"] .cc-file-dir`), '--whole: 4.5em;');
  assert.strictEqual(rule(css, `${P}[data-view-under~="400"]:has(> .perm-diff:not([hidden])) > .cc-file-line > .cc-file-dir`), '--whole: 3em;');
  assert.ok(/-webkit-line-clamp: 1;/.test(rule(css, `${P}:not(.folded)[data-view-under~="400"]:has(> .cc-file-line[data-has-name]) > .perm-title`)));
});

test('under 600 a write\'s folder at most 9em wide beside its words; a reason capped at 12.4em over 600, 1px nearer the answers under 480', () => {
  const css = read('claude-view-under.css');
  assert.ok(css.includes(`${P}[data-view-under~="600"] .cc-file-line.has-words > .cc-file-dir {\n    flex-basis: calc-size(max-content, min(size, 9em));`));
  assert.ok(css.includes(`${P}[data-view-under~="600"] .cc-file-line.has-words > .cc-file-dir {\n    flex-basis: 9em;`));
  assert.strictEqual(rule(css, `${P}:not([data-view-under~="600"]) > .perm-reason`), 'max-height: 12.4em; overflow-y: auto;');
  assert.strictEqual(rule(css, `${P}[data-view-under~="480"] > .perm-reason`), 'margin-bottom: -1px;');
});

test('the sheet comes after every sheet with rules for a request card, whose rules for the card and its blocks it replaces', () => {
  for (const f of ['chat.css', 'claude-look.css', 'claude-command-cap.css', 'claude-box-cap.css', 'claude-file-named.css']) assert.ok(at(f) >= 0 && at(f) < at('claude-view-under.css'), f);
  /* A sheet the page loads later may not touch the card: one that does would set again what this sheet narrows. */
  const later = STYLES.slice(at('claude-view-under.css') + 1).filter(([dir, f]) => dir === 'media' && f.endsWith('.css') && /\.permission\b/.test(read(f)));
  assert.deepStrictEqual(later.map(([, f]) => f), []);
});
