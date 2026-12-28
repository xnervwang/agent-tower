// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A shell call's box on every agent's page as the Claude Code panel's new look frames a Bash row's box
 * (media/claude-row-look.css): filled with the page's well everywhere, its rows 6px in from its edge all round and the
 * command and its output 4px in at their sides only, so that the line under a longer command is 1px lower than with
 * chat.css's rows; under a long output its count of more lines and Open in editor 3px under the output, on a row of
 * their words' size and a half, the count's button 4px over and under that row inside a 1px edge that shows nothing.
 * And on a Claude Code page, what a command running in the foreground has printed so far, in a box joined under its
 * card (media/claude-live-box.js): how the output is shown, how the page asks for it, and how the card and the box are
 * joined, without a line under a command of one row outside a high contrast theme. The live box reaches no Codex page.
 * The box's frame reaches every page; a Codex page sets the well on a shell call's row (media/claude-look.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at: pageAt } = require('./page-order');
const LB = require('../../media/claude-live-box.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const ROW = read('claude-row-look.css');
const LIVE = read('claude-live-box.css');
const LOOK = read('claude-look.css');
const CHAT = chatText.style();
const CHAT_JS = chatText.script();
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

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
/* The rules of style sheet `css` in order, { selector, decl } for each selector of each rule. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const inner = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(inner);
      else {
        const decl = {};
        for (const part of inner.split(';')) {
          const c = part.indexOf(':');
          if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((x) => x.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
      }
      i = j;
    }
  };
  walk(text);
  return out;
}
const of = (css, selector) => Object.assign({}, ...rulesOf(css).filter((r) => r.selector === selector).map((r) => r.decl));
/* The specificity of a selector, [ids, classes, types]: :not() and :is() count their argument, :where() nothing. */
function specificity(sel) {
  let s = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '');
  s = s.replace(/:(?:not|is)\(((?:[^()]|\([^()]*\))*)\)/g, ' $1');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const classes = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  const types = (s.replace(/\[[^\]]+\]/g, '').match(/(?:^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids, classes, types];
}
const atLeast = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] >= b[2];

const NOT_CODEX = 'body[data-look="panel"]';
const EVERY = 'body[data-agent]';
const BOX = `${EVERY} .tool.cc-shell > .tool-body`;
const ROWS = `${EVERY} .tool.cc-shell > .tool-body > .tool-row`;
const PRE = `${EVERY} .tool.cc-shell .tool-row pre`;
const MORE = `${EVERY} .tool.cc-shell .out-more`;
const OPEN = `${EVERY} .tool.cc-shell .out-open`;
const LIVE_CARD = `${NOT_CODEX} .tool.cc-shell.cc-live > .tool-body`;
const LIVE_ONE = `${NOT_CODEX}:not(.vscode-high-contrast) .tool.cc-shell.cc-live.cc-live-one > .tool-body`;
const LIVE_BOX = `${NOT_CODEX} .tool.cc-shell > .cc-live-box`;
const LIVE_OUT = `${NOT_CODEX} .cc-live-box > .cc-live-out`;
const LIVE_OUT_ONE = `${NOT_CODEX}:not(.vscode-high-contrast) .tool.cc-shell.cc-live-one > .cc-live-box > .cc-live-out`;

/* The sizes the panel's new look measures in a box at the usual font size (13px; the box's words at .85 of it, on
   rows of 1.5 times that), in px. */
const LINE = 13 * 0.85 * 1.5;

/* ---------- the frame ---------- */

test('a shell call\'s box is filled with the page\'s well, whose colour the page works out as the panel does for each place and kind of theme', () => {
  assert.equal(of(ROW, BOX).background, 'var(--cc-well)');
  assert.equal(of(LOOK, NOT_CODEX)['--cc-well'], '#00000042', 'darker than a dark side bar');
  assert.equal(of(LOOK, ':root[data-place="tab"] body.vscode-dark[data-look="panel"]')['--cc-well'], '#ffffff0b', 'faintly lighter than a dark tab');
  assert.equal(of(LOOK, 'body.vscode-light[data-look="panel"]')['--cc-well'], 'var(--vscode-editor-background)', 'the editor\'s background in a light side bar');
  assert.equal(of(LOOK, ':root[data-place="tab"] body.vscode-light[data-look="panel"]')['--cc-well'], '#00000008', 'faintly darker than a light tab');
  assert.equal(of(LOOK, 'body.vscode-high-contrast[data-look="panel"]')['--cc-well'], 'transparent', 'nothing in a high contrast theme');
  /* A Codex page sets the same well on a shell call's row. */
  assert.equal(of(LOOK, 'body[data-look="codex"] .tool.cc-shell')['--cc-well'], '#00000042');
  assert.equal(of(LOOK, ':root[data-place="tab"] body.vscode-dark[data-look="codex"] .tool.cc-shell')['--cc-well'], '#ffffff0b');
  assert.equal(of(LOOK, 'body.vscode-light[data-look="codex"] .tool.cc-shell')['--cc-well'], 'var(--vscode-editor-background)');
  assert.equal(of(LOOK, ':root[data-place="tab"] body.vscode-light[data-look="codex"] .tool.cc-shell')['--cc-well'], '#00000008');
  assert.equal(of(LOOK, 'body.vscode-high-contrast[data-look="codex"] .tool.cc-shell')['--cc-well'], 'transparent');
  const filled = 'body:not(.vscode-high-contrast) .tool.cc-shell > .tool-body';
  assert.equal(of(CHAT, filled).background, 'color-mix(in srgb, var(--at-fg) 5%, transparent)', 'chat.css fills it with the text colour at 5% under the well');
  assert.ok(atLeast(specificity(BOX), specificity(filled)) && atLeast(specificity(BOX), specificity('.tool-body')), 'and the well wins over that and over a box\'s own fill');
  assert.ok(pageAt('chat.css') < pageAt('claude-row-look.css'));
});

test('its rows are 6px in from its edge all round and what is in them 4px in at the sides only, over chat.css\'s', () => {
  assert.deepEqual(of(ROW, ROWS), { padding: '6px' }, 'the command\'s row and the output\'s under it');
  assert.deepEqual(of(ROW, PRE), { padding: '0 4px' });
  assert.equal(of(CHAT, 'body .tool.cc-shell .tool-in').padding, '3px 6px 2px', 'chat.css\'s padding, which these rules override');
  assert.equal(of(CHAT, 'body .tool.cc-shell .tool-out').padding, '0 6px 4px');
  assert.equal(of(CHAT, 'body .tool.cc-shell .tool-row + .tool-row')['padding-top'], '4px');
  assert.equal(of(CHAT, 'body .tool.cc-shell .tool-row pre').padding, '3px 4px');
  for (const [mine, theirs] of [[ROWS, 'body .tool.cc-shell .tool-in'], [ROWS, 'body .tool.cc-shell .tool-out'], [ROWS, 'body .tool.cc-shell .tool-row + .tool-row'], [PRE, 'body .tool.cc-shell .tool-row pre']]) {
    assert.ok(atLeast(specificity(mine), specificity(theirs)), `${mine} over ${theirs}`);
  }
  /* The command's row is its line and 12px, as the panel's; the line under a longer command, the row's lower edge, is
     1px lower than chat.css's rows put it (3 + 2 + 3 + 3 around the line). */
  const panel = 6 + LINE + 6;
  const before = 3 + 2 + 3 + 3 + LINE;
  assert.ok(Math.abs(panel - 28.575) < 0.01, `the panel's command row: ${panel}`);
  assert.equal(Math.round((panel - before) * 100) / 100, 1);
});

test('under a long output its count and Open in editor are 3px lower than the output, on a row of their words\' size and a half, the count\'s button 4px over and under it', () => {
  assert.deepEqual(of(ROW, MORE), { margin: '-1px 0 -4px -4px', padding: '3px 5px 3px 7px', border: '1px solid transparent', 'line-height': '1.5' });
  assert.deepEqual(of(ROW, OPEN), { 'margin-top': '3px', 'line-height': '1.5' });
  assert.equal(of(CHAT, '.out-more::after')['font-size'], '12px', 'its arrow, a 12px glyph of the icon font');
  assert.deepEqual(of(ROW, `${MORE}::after`), { 'line-height': '1' }, 'which at the row\'s 1.5 would be 18px high and make the button taller than its words');
  assert.equal(of(CHAT, '.out-more')['line-height'], '20px', 'chat.css\'s 20px line height, which these rules override');
  assert.equal(of(CHAT, '.out-more')['font-size'], 'var(--small)');
  assert.equal(of(CHAT, '.out-open')['line-height'], '20px');
  assert.ok(atLeast(specificity(MORE), specificity('.out-more')) && atLeast(specificity(OPEN), specificity('.out-open')));
  /* At the usual font size: the button 24.575px high, its words 4px under its top, which is 3px under the output less
     the 4px it reaches over, and its words where they were at the side (4px less margin, 4px more padding). */
  const small = 13 * 0.85;
  const button = 1 + 3 + small * 1.5 + 3 + 1;
  assert.ok(Math.abs(button - 24.575) < 0.01, `the button: ${button}`);
  const [top, , , left] = of(ROW, MORE).margin.split(' ').map(parseFloat);
  const [padTop, , , padLeft] = of(ROW, MORE).padding.split(' ').map(parseFloat);
  assert.equal(top + 1 + padTop, parseFloat(of(ROW, OPEN)['margin-top']), 'its words as far under the output as Open in editor\'s');
  assert.equal(left + 1 + padLeft, 4, 'and as far in as with chat.css\'s padding of 4px');
  /* With the count and Open in editor hidden nothing is there to take room: no margin on the row they are in. */
  assert.equal(rulesOf(ROW).some((r) => /\.out-foot/.test(r.selector)), false);
});

test('the live box reaches no Codex page and the frame reaches every page, and no rule here is one that a sibling of a log row matches by its tag alone', () => {
  for (const sel of [BOX, ROWS, PRE, MORE, OPEN, LIVE_CARD, LIVE_ONE, LIVE_BOX, LIVE_OUT, LIVE_OUT_ONE]) {
    assert.ok(rulesOf(ROW).some((r) => r.selector === sel), `there is a rule for ${sel}`);
  }
  for (const r of rulesOf(ROW).filter((x) => /cc-live/.test(x.selector))) {
    assert.ok(r.selector.startsWith('body') && r.selector.includes('[data-look="panel"]'), `no Codex page: ${r.selector}`);
    assert.ok(!/:has\(/.test(r.selector), `no :has(): ${r.selector}`);
  }
  for (const r of rulesOf(ROW).filter((x) => !/cc-live/.test(x.selector) && /\.out-more|\.out-open|\.tool-row pre|> \.tool-body > \.tool-row$/.test(x.selector))) {
    assert.ok(r.selector.startsWith('body[data-agent]') && !r.selector.includes('Codex'), `every page: ${r.selector}`);
    assert.ok(!/:has\(/.test(r.selector), `no :has(): ${r.selector}`);
  }
});

/* ---------- a command's output while it runs ---------- */

test('the output is shown as the panel shows it: no escape sequences, each line from after its last carriage return, a cut end\'s first line dropped', () => {
  assert.deepEqual(LB.linesOf('1\n2\n3\n', false), ['1', '2', '3']);
  assert.deepEqual(LB.linesOf('\u001b[32mok\u001b[0m done\n\u001b]0;title\u0007next', false), ['ok done', 'next']);
  assert.deepEqual(LB.linesOf('10%\r50%\r100%\nend\r\n', false), ['100%', 'end'], 'a line drawn over with carriage returns shows its last state');
  assert.deepEqual(LB.linesOf('ial line\nwhole one\nlast', true), ['whole one', 'last'], 'the end of an output starts with a cut line');
  assert.deepEqual(LB.linesOf('\uFFFDonly one line', true), ['only one line'], 'a cut end of one line keeps it, without the broken character it starts with');
  assert.deepEqual([LB.linesOf('', false), LB.linesOf(' \n\n', false), LB.linesOf(null, false)], [[], [], []], 'nothing but white space is nothing');
  assert.deepEqual([LB.hangOf('plain'), LB.hangOf('    indented'), LB.hangOf(' '.repeat(12) + 'deep'), LB.hangOf('a\tb')], [2, 6, 10, 0],
    'the rows after a line\'s first are set in by its spaces and two characters, eight spaces at most, not at all with a tab');
  assert.deepEqual([LB.sizeOf(900), LB.sizeOf(1024), LB.sizeOf(1536), LB.sizeOf(5 * 1024 * 1024), LB.sizeOf(3 * 1024 ** 3)], ['900 bytes', '1KB', '1.5KB', '5MB', '3GB']);
  assert.deepEqual([LB.EVERY_MS, LB.TRIES], [1000, 3], 'asked for again a second after each answer, three failures ending it, as the panel does');
});

test('only a shell call running in the foreground long enough to be moved has the box', () => {
  const it = (o) => ({ state: 'running', movable: true, toolId: 'toolu_made_up_1', ...o });
  assert.equal(LB.wants(it({}), true), true);
  assert.equal(LB.wants(it({}), false), false, 'not another tool\'s call');
  assert.equal(LB.wants(it({ movable: false }), true), false, 'not before it is a task of the program\'s');
  assert.equal(LB.wants(it({ state: 'done' }), true), false, 'not once it ended');
  assert.equal(LB.wants(it({ toolId: '' }), true), false);
  assert.equal(LB.wants(null, true), false);
});

/* A page just big enough for the box: elements with what the script uses. */
function fakePage() {
  const listeners = new Map();
  const doc = { visibilityState: 'visible', addEventListener: (t, f) => listeners.set(t, f), removeEventListener: (t) => listeners.delete(t), listeners };
  const classes = () => { const s = new Set(); return { toggle: (c, on) => { if (on) s.add(c); else s.delete(c); }, add: (c) => s.add(c), contains: (c) => s.has(c), list: s }; };
  const make = (tag) => {
    const e = { tag, children: [], hidden: false, className: '', attrs: {}, props: {}, textContent: '', classList: classes(), isConnected: true, scrollTop: 0, scrollHeight: 100, clientHeight: 50,
      ownerDocument: doc, listeners: {},
      style: { setProperty: (k, v) => { e.props[k] = v; } }, setAttribute: (k, v) => { e.attrs[k] = v; },
      append: (...c) => { e.children.push(...c); }, replaceChildren: (...c) => { e.children = c; }, after: (x) => { e.next = x; },
      remove: () => { e.isConnected = false; }, addEventListener: (t, f) => { e.listeners[t] = f; } };
    return e;
  };
  doc.createElement = make;
  const el = make('div');
  const inBox = make('div');
  const bodyBox = make('div');
  return { doc, el, inBox, bodyBox, entry: { el, inBox, bodyBox, liveBox: null } };
}

test('the page asks for the output, shows it under the card once there is some, asks again after each answer and takes the box away with the result', () => {
  const timers = [];
  const was = global.setTimeout;
  const wasClear = global.clearTimeout;
  global.setTimeout = (f, ms) => { timers.push({ f, ms }); return timers.length; };
  global.clearTimeout = () => {};
  try {
    const { entry, inBox } = fakePage();
    const sent = [];
    let grown = 0;
    const item = { state: 'running', movable: true, toolId: 'toolu_made_up_2' };
    inBox.classList.add('one-row');
    LB.paint(entry, item, true, (m) => sent.push(m), () => { grown += 1; });
    const box = entry.liveBox.box;
    assert.deepEqual(sent, [{ type: 'commandOutput', toolId: 'toolu_made_up_2' }], 'it asks at once');
    assert.equal(entry.bodyBox.next, box, 'the box goes right under the card\'s');
    assert.equal(box.hidden, true, 'hidden while nothing came');
    assert.equal(entry.el.classList.contains('cc-live'), false);
    LB.paint(entry, item, true, (m) => sent.push(m));
    assert.equal(sent.length, 1, 'drawing the card again does not ask again');

    assert.equal(LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_2', output: '', totalBytes: 0, truncated: false }), true);
    assert.equal(box.hidden, true, 'an answer with nothing in it shows nothing');
    assert.equal(grown, 0, 'and the page is not told of a change');
    assert.deepEqual(timers.map((t) => t.ms), [1000], 'and it asks again a second later');
    timers.shift().f();
    assert.equal(sent.length, 2);

    LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_2', output: '1\n2\n    3\n', totalBytes: 9, truncated: false });
    const pre = entry.liveBox.pre;
    assert.equal(box.hidden, false, 'it shows once something came');
    assert.deepEqual(pre.children.map((s) => s.textContent), ['1\n', '2\n', '    3']);
    assert.deepEqual(pre.children.map((s) => s.props['--hang'] || ''), ['', '', '6ch']);
    assert.deepEqual([pre.attrs.role, pre.attrs['aria-label'], pre.tabIndex], ['group', 'Command output', 0]);
    assert.equal(pre.scrollTop, pre.scrollHeight, 'scrolled to its end');
    assert.deepEqual([entry.el.classList.contains('cc-live'), entry.el.classList.contains('cc-live-one')], [true, true], 'the card is joined to it, a command of one row so marked');
    assert.equal(entry.liveBox.note.hidden, true);
    assert.equal(grown, 1, 'the page is told the box changed, so that a log at its end follows it');
    timers.shift().f();
    LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_2', output: '1\n2\n    3\n', totalBytes: 9, truncated: false });
    assert.equal(grown, 1, 'an answer the same as the last changes nothing');

    timers.shift().f();
    LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_2', output: 'ut cut\n4\n5', totalBytes: 2048, truncated: true });
    assert.deepEqual(pre.children.map((s) => s.textContent), ['4\n', '5']);
    assert.deepEqual([entry.liveBox.note.hidden, entry.liveBox.note.textContent, box.classList.contains('cc-live-cut')], [false, 'Showing the end of 2KB of output.', true]);

    timers.shift().f();
    for (let i = 0; i < 2; i++) { LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_2', failed: true }); timers.shift().f(); }
    LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_2', failed: true });
    assert.deepEqual([timers.length, box.hidden], [0, false], 'three failed answers in a row end the asking, what it showed staying');

    LB.paint(entry, { ...item, state: 'done' }, true, (m) => sent.push(m));
    assert.deepEqual([box.isConnected, entry.liveBox, entry.el.classList.contains('cc-live'), entry.el.classList.contains('cc-live-one')], [false, null, false, false],
      'the call\'s end takes the box away, the card on its own again');
    assert.equal(LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_2', output: 'late', totalBytes: 4, truncated: false }), true, 'an answer that comes late is taken and dropped');
    assert.equal(LB.answer({ type: 'other' }), false);
  } finally {
    global.setTimeout = was;
    global.clearTimeout = wasClear;
  }
});

test('a page out of sight asks again once it is seen', () => {
  const timers = [];
  const was = global.setTimeout;
  global.setTimeout = (f, ms) => { timers.push({ f, ms }); return timers.length; };
  try {
    const { doc, entry } = fakePage();
    const sent = [];
    LB.paint(entry, { state: 'running', movable: true, toolId: 'toolu_made_up_3' }, true, (m) => sent.push(m));
    LB.answer({ type: 'commandOutput', toolId: 'toolu_made_up_3', output: 'a', totalBytes: 1, truncated: false });
    doc.visibilityState = 'hidden';
    timers.shift().f();
    assert.equal(sent.length, 1, 'not while hidden');
    doc.visibilityState = 'visible';
    doc.listeners.get('visibilitychange')();
    assert.equal(sent.length, 2, 'once seen again');
    LB.paint(entry, { state: 'done', toolId: 'toolu_made_up_3' }, true, () => {});
  } finally {
    global.setTimeout = was;
  }
});

/* ---------- joining the card and the box ---------- */

test('the card joins the box under it as the panel\'s does: its lower edge the line between them, none under a command of one row outside a high contrast theme', () => {
  assert.deepEqual(of(ROW, LIVE_CARD), { 'margin-bottom': '0', 'border-bottom-color': 'var(--cc-box-divider)', 'border-bottom-right-radius': '0', 'border-bottom-left-radius': '0' });
  assert.deepEqual(of(ROW, LIVE_ONE), { 'border-bottom': 'none' });
  assert.deepEqual(of(ROW, LIVE_BOX), { margin: '0 0 4px', border: '1px solid var(--cc-well-border)', 'border-top': 'none', 'border-radius': '0 0 8px 8px', background: 'var(--cc-well)' });
  const out = of(ROW, LIVE_OUT);
  assert.deepEqual([out['max-height'], out.padding, out.overflow, out['font-family'], out['font-size'], out['line-height']], ['12lh', '6px 2px 6px 10px', 'auto', 'var(--mono)', 'var(--small)', '1.5'],
    'twelve lines at most, scrolling, its words 10px in and in the output\'s type');
  assert.deepEqual(of(ROW, LIVE_OUT_ONE), { 'padding-top': '0' }, 'under a command of one row the output starts at the box\'s top');
  assert.equal(of(ROW, `${NOT_CODEX} .tool.cc-shell:not(.open) > .cc-live-box`).display, 'none', 'a folded card hides it too');
  assert.ok(pageAt('claude-row-look.css') < pageAt('claude-live-box.css'), 'the fade\'s sheet after the one that draws the box');
  const fade = of(LIVE, `${NOT_CODEX}:not(.vscode-high-contrast) .cc-live-box > .cc-live-out`);
  assert.deepEqual([fade['mask-image'], fade['animation-name'], fade['animation-timeline'], fade['animation-range'], fade['animation-fill-mode']],
    ['linear-gradient(transparent, black var(--cc-live-above) calc(100% - var(--cc-live-below)), transparent)', 'cc-live-above, cc-live-below', 'scroll(self), scroll(self)', '0 1px, 0 calc(100% - 4px)', 'both, none'],
    'outside a high contrast theme its lines fade at its edges as it scrolls, as the panel\'s');
  assert.match(LIVE, /@keyframes cc-live-above \{\n  to \{ --cc-live-above: 0\.5lh; \}\n\}/, 'half a line at its top once scrolled down');
  assert.match(LIVE, /@keyframes cc-live-below \{\n  0%, to \{ --cc-live-below: 16px; \}\n\}/, '16px at its foot until near its end');
  /* The card's own rules: its edge, a 1px line of --cc-well-border, and its 8px corners (chat.css .tool-body). */
  assert.equal(of(CHAT, '.tool-body')['border-radius'], '8px');
  assert.ok(atLeast(specificity(LIVE_CARD), specificity(BOX)) && atLeast(specificity(LIVE_ONE), specificity(LIVE_CARD)));
});

test('chat.js draws the box on a Claude Code page only, for a shell call\'s card; the host answers what the conversation says', () => {
  assert.ok(pageAt('claude-live-box.js') >= 0 && pageAt('claude-live-box.js') < pageAt('chat.js'), 'before chat.js, which reads window.ClaudeLiveBox');
  const lines = CHAT_JS.split('\n').filter((l) => l.includes('ClaudeLiveBox'));
  assert.equal(lines.length, 1, 'one line reads it, the hook of a Claude Code page alone (claude-chat.js paintLiveBox)');
  assert.equal(pageHook({ AGENT: 'OpenCode' })('paintLiveBox'), null);
  assert.equal(lines[0].trim(), "if (window.ClaudeLiveBox) window.ClaudeLiveBox.paint(entry, item, ccShell, (m) => api.postMessage(m), scheduleEnd);",
    'the box\'s growth scrolls a log at its end to it, as a message\'s changes do (scheduleEnd)');
  assert.match(CHAT_JS, /\n  function scheduleEnd\(\) \{\n    if \(endFrame\) return;\n    endFrame = requestAnimationFrame\(\(\) => \{ endFrame = 0; if \(stick\) scrollEnd\(\); \}\);/,
    'which follows the log\'s end only while it is there');
  assert.ok(CHAT_JS.indexOf('if (liveBox) liveBox(entry, item, ccShell);') > CHAT_JS.indexOf('const ccShell = P.isShell(item.name) && prompt == null;'));
  assert.match(PANEL, /case 'commandOutput': \{[\s\S]{0,700}this\.conversation\.commandOutput\(toolId\)/, 'the host asks the conversation');
  assert.match(PANEL, /\{ type: 'commandOutput', toolId, failed: true \}/, 'and answers a failure when it has nothing');
});
