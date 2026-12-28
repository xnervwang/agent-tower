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
 *                                            after it, and the row cuts off the separator a wrapped line starts with;
 *                                            the row stays one of its own lines high, as the working line it replaces
 *   a call's row with nothing in its state   the state takes no place in the row, so the words before it get its room,
 *                                            and the arrow keeps the row's right end
 *   IDE context in the narrow message box    shows its words by the room Codex's composer footer would leave them
 *                                            (codex-chrome.js footerWordsFit), not by the row's width: no rule hides
 *                                            them by width, only the row's mark data-cx-icons~="ide"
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

/* Sheet `css` with the body of each @container (max-width: Npx) block that its container meets put in the block's
   place, and every other at-rule block left as it is (rulesOf reads none of them). `widths` gives each container's
   width by its name, '' for an unnamed block's (here the log, chat-log.css #log); a block naming a container not in
   `widths` is left out. */
function meeting(css, widths) {
  let out = '', i = 0;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /@container\s*([\w-]*)\s*\(max-width:\s*([\d.]+)px\)\s*\{/g;
  for (let m; (m = re.exec(text));) {
    let depth = 1, j = m.index + m[0].length;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    const w = widths[m[1]];
    out += text.slice(i, m.index) + (w !== undefined && w <= Number(m[2]) ? text.slice(m.index + m[0].length, j - 1) : '');
    i = j;
    re.lastIndex = j;
  }
  return out + text.slice(i);
}
const computedIn = (widths) => cascade(SHEETS.flatMap(([file, css]) => rulesOf(meeting(css, widths), file)));
const computedAt = (width) => computedIn({ '': width });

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
  assert.equal(computed(row, 'min-height'), '1lh',
    'the row stays one of its own lines high, as the working line it replaces at the turn\'s end, though the figures\' block has the shorter lines of their type');
});

test('the figures stay on one line in a wide log, and a Claude Code page keeps its own figures row', () => {
  const wide = figuresRow();
  page('codex', [wide.row]);
  const atWide = computedAt(700).computed;
  assert.equal(atWide(wide.row.children[0], 'white-space'), 'nowrap');
  assert.equal(atWide(wide.row.children[0], 'margin-left'), undefined);
  assert.equal(atWide(wide.row, 'overflow'), undefined);
  assert.equal(atWide(wide.row, 'min-height'), undefined, 'where the figures stay in the row\'s own line it needs no floor');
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

/* The message box's row with IDE context, its words in a span after its icon, as chat-panel.js writes them; `icons` the
   row's data-cx-icons. */
function ideRow(icons) {
  const words = el('span', { text: 'IDE context' });
  const ide = el('button', { id: 'ideCtx', classes: ['pill', 'turn-toggle', 'on'] }, [el('i', { classes: ['codicon', 'codicon-code'] }), words]);
  const tools = el('div', { id: 'tools', classes: ['toolbar'], attrs: icons ? { 'data-cx-icons': icons } : {} }, [ide]);
  const body = el('body', { classes: ['cx-chrome', 'vscode-dark'], attrs: { 'data-look': 'codex', 'data-agent': 'Codex' } },
    [el('form', { id: 'composer' }, [tools])]);
  return { body, ide, words };
}

test('in the narrow message box IDE context\'s words are given up by the row\'s mark alone, at any width of the row', () => {
  for (const tools of [256, 296, 320]) {
    const { computed } = computedIn({ tools, composer: tools + 12 });
    const kept = ideRow('');
    assert.notEqual(computed(kept.words, 'display'), 'none', `a ${tools}px row with no mark keeps IDE context's words`);
    assert.notEqual(computed(kept.ide, 'width'), '28px', `nor draws it as an icon alone (${tools}px)`);
    const off = ideRow('ide');
    assert.equal(computed(off.words, 'display'), 'none', `the mark gives the words up (${tools}px)`);
    assert.equal(computed(off.ide, 'width'), '28px', `and draws it as an icon alone (${tools}px)`);
  }
});

test('IDE context keeps its words where the parts of Codex\'s footer fit on one line of the row: on a 339px page, not a 299px one', () => {
  const C = require('../../media/codex-chrome.js');
  assert.equal(typeof C.footerWordsFit, 'function');
  /* The parts as a Codex page in a sidebar draws them: attach, the approval mode as its icon, "5.5 Medium", IDE context
     with its words, send (the send button itself: the send group around it and the mode stretches over the buttons'
     line); the row 2px between its parts. Pages 299, 339 and 399px wide give the row 255, 295 and 355px. */
  const parts = [26, 30, 77, 107, 26];
  const fit = (room) => C.footerWordsFit(parts, room, 2, C.ROW_KEEP);
  assert.equal(fit(255), false, '299px page: Codex shows IDE context as an icon alone there');
  assert.equal(fit(295), true, '339px page: Codex shows its words there');
  assert.equal(fit(355), true, '399px page');
  assert.equal(C.footerWordsFit([26, 0, 77, 107, 26], 250, 2, C.ROW_KEEP), true, 'a part not shown takes no room, nor a gap: without the mode it fits in 250px');
  assert.equal(C.footerWordsFit([26, 0, 77, 107, 26], 249, 2, C.ROW_KEEP), false);
  assert.equal(C.footerWordsFit(parts, 282, 2, 8, 0), true, 'exactly the room fits');
  assert.equal(C.footerWordsFit(parts, 281, 2, 8, 0), false, 'one pixel short does not fit');
  assert.equal(C.footerWordsFit(parts, 281, 2, 8, 1), true, 'unless within the grain given');
});
