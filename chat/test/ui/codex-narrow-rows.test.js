// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation in a narrow log, as in the chat sidebar: what the page's style sheets give its rows there,
 * worked out as the browser cascades them (css-cascade.js) from every sheet the page loads, with the rules of the
 * unnamed @container (max-width: ...) blocks that a log that narrow meets (the log is the rows' container, chat-log.css
 * #log).
 *   a turn's figures on a row of their own   wrap between their parts with each line ending in a whole part: the
 *                                            separators keep their spaces, so that a line breaks before one rather than
 *                                            after it, and the row cuts off the separator a wrapped line starts with
 *   a call's row with nothing in its state   the state takes no place in the row, so the words before it get its room,
 *                                            and the arrow keeps the row's right end
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const P = require('../../media/chat.js');
const { rulesOf, el, cascade } = require('./css-cascade');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHEETS = pageFiles.STYLES.filter((s) => s[0] === 'media').map(([, file]) => [file, fs.readFileSync(path.join(MEDIA, file), 'utf8')]);

/* Sheet `css` with the body of each unnamed @container (max-width: Npx) block that a container `width` px wide meets
   put in the block's place, and every other at-rule block left as it is (rulesOf reads none of them). */
function meeting(css, width) {
  let out = '', i = 0;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /@container\s*\(max-width:\s*([\d.]+)px\)\s*\{/g;
  for (let m; (m = re.exec(text));) {
    let depth = 1, j = m.index + m[0].length;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    out += text.slice(i, m.index) + (width <= Number(m[1]) ? text.slice(m.index + m[0].length, j - 1) : '');
    i = j;
    re.lastIndex = j;
  }
  return out + text.slice(i);
}
const computedAt = (width) => cascade(SHEETS.flatMap(([file, css]) => rulesOf(meeting(css, width), file)));

/* A page of `look` ('codex' or 'panel') with `rows` in its log. */
const page = (look, rows) => el('body', { classes: look === 'codex' ? ['cx-tl', 'vscode-dark'] : ['vscode-dark'], attrs: { 'data-look': look, 'data-agent': look === 'codex' ? 'Codex' : 'Claude Code' } },
  [el('main', { id: 'log' }, rows)]);

/* A turn's figures as chat.js figuresInto writes them, in a row of their own (chat.js placeFigures). */
function figuresRow(text = '0s · ctx 0% · codex/gpt-test medium') {
  const doc = { createElement: (tag) => ({ tag, className: '', textContent: '', children: [], appendChild(c) { this.children.push(c); return c; } }) };
  const made = doc.createElement('span');
  made.ownerDocument = doc;
  made.classList = { add() {}, remove() {} };
  P.figuresInto(made, { text, durationMs: 0, showsDuration: true });
  const parts = made.children.map((c) => el('span', { classes: c.className.split(' '), text: c.textContent }));
  return { row: el('div', { classes: ['figures-row'] }, [el('span', { classes: ['figures'] }, parts)]), parts, seps: made.children.filter((c) => /-sep$/.test(c.className)) };
}

test('in a narrow log a Codex page breaks its figures before a separator and cuts off the one a wrapped line starts with', () => {
  const { row, parts, seps } = figuresRow();
  page('codex', [row]);
  const { computed } = computedAt(260);
  const sepWidth = seps[0].textContent.length;
  assert.ok(seps.length >= 2 && seps.every((s) => s.textContent.length === sepWidth), 'every separator is as wide');
  const figures = row.children[0];
  for (const p of parts) {
    if (/-sep$/.test(p.classes[0])) assert.equal(computed(p, 'white-space'), 'pre', `${p.classes[0]} keeps its spaces, so the line breaks before it`);
    else {
      assert.equal(computed(p, 'display'), 'inline-block', `${p.text} stays whole`);
      assert.equal(computed(p, 'max-width'), `calc(100% - ${sepWidth}ch)`, `${p.text} breaks inside the row where it is longer than a line`);
      assert.equal(computed(p, 'text-indent'), '0');
    }
  }
  assert.equal(computed(figures, 'white-space'), 'normal', 'the figures wrap');
  assert.equal(computed(figures, 'display'), 'block');
  assert.equal(computed(figures, 'margin-left'), `-${sepWidth}ch`, 'a wrapped line starts a separator\'s width left of the row');
  assert.equal(computed(figures, 'text-indent'), `${sepWidth}ch`, 'the first line, which starts with a part, is indented back');
  assert.equal(computed(row, 'overflow'), 'hidden', 'the row cuts off what is left of it');
});

test('the figures stay on one line in a wide log, and a Claude Code page keeps its own figures row', () => {
  const wide = figuresRow();
  page('codex', [wide.row]);
  const atWide = computedAt(700).computed;
  assert.equal(atWide(wide.row.children[0], 'white-space'), 'nowrap');
  assert.equal(atWide(wide.row.children[0], 'margin-left'), undefined);
  assert.equal(atWide(wide.row, 'overflow'), undefined);
  const panel = figuresRow();
  page('panel', [panel.row]);
  const atPanel = computedAt(260).computed;
  assert.equal(atPanel(panel.row.children[0], 'margin-left'), undefined);
  assert.equal(atPanel(panel.seps.length && panel.parts.find((p) => p.classes[0] === 'fig-sep'), 'white-space'), undefined);
});

/* A Codex call's row (codex-timeline.js): its name, its words, its state with `state` in it, the arrow, and Copy command,
   shown when `copy` is true. */
function callRow(state, copy = false) {
  const kids = {
    name: el('span', { classes: ['tool-name'], text: 'Update plan' }),
    summary: el('span', { classes: ['tool-summary'], text: '2 items · 1 done' }),
    state: el('span', { classes: ['tool-state'], text: state }),
    chev: el('span', { classes: ['chev'] }),
    copy: el('button', { classes: ['tool-act', 'tool-copy'], attrs: copy ? {} : { hidden: '' } }),
  };
  const head = el('div', { classes: ['tool-head'] }, Object.values(kids));
  return { tool: el('div', { classes: ['tool', 'tl', 'state-done'] }, [head]), ...kids };
}

test('a Codex call\'s row whose state is empty gives the state\'s place and its gap to the words, the arrow at the row\'s end', () => {
  const plan = callRow('');
  const edit = callRow('+1 -1');
  const command = callRow('', true);
  page('codex', [plan.tool, edit.tool, command.tool]);
  const { computed } = computedAt(260);
  assert.equal(computed(plan.state, 'display'), 'none', 'no place in the row, nor a gap before it');
  assert.equal(computed(plan.chev, 'margin-left'), 'auto', 'the arrow keeps the right end');
  assert.notEqual(computed(edit.state, 'display'), 'none', 'a state with words keeps its place');
  assert.equal(computed(edit.state, 'margin-left'), 'auto');
  assert.notEqual(computed(edit.chev, 'margin-left'), 'auto', 'after the state the arrow takes no room of its own');
  assert.equal(computed(command.state, 'display'), 'none');
  assert.notEqual(computed(command.chev, 'margin-left'), 'auto', 'with Copy command shown, the button keeps the arrow at the end');
});
