// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's Claude Code page follows the official panel's current layout for pending request and question cards.
 * At widths under 360, the request card rises above the log. Its answer buttons stay visible, and the row below the
 * command box ends above them. Under 300, the card extends closer to the message box (media/claude-card-rise.js,
 * media/claude-view-under.css). The question card has layouts for widths under 360, 330 and 300
 * (media/claude-ask-room.js, media/claude-ask-room.css). The primary answer's hover style comes from claude-look.css,
 * and the question row sits above its card (claude-row-look.css). The stop button sits beside a card above the message
 * box (claude-card-states.css). The page also follows the panel's styling for the fold button when a question card is
 * collapsed (claude-folded-ask.css) and for the review note on a file card (chat.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const sheet = (name) => rulesOf(fs.readFileSync(path.join(MEDIA, name), 'utf8'));
const CARD = 'body:not([data-agent="Codex"]) .permission:not(.settled)';
const ASK = 'body[data-agent="Claude Code"] .question.cc-ask.cc-tabs.docked:not(.settled)';

/* ---------- a card enough for claude-card-rise.js ---------- */

/* A page whose log at `logTop` holds request card `opts`, laid out `natural` px tall in a space `room` px tall, with
   its bottom at `bottom` and its answers `answers` px tall with `gap` above them. Returns { doc, log, card, row }. */
function page({ view = 340, natural = 320, room = 300, bottom = 360, logTop = 35, state = 'over', folded = false, fontSize = 13, answers = 128, gap = 8 } = {}) {
  const listeners = {};
  const doc = { activeElement: null, defaultView: null, addEventListener: (k, f) => { (listeners[k] = listeners[k] || []).push(f); }, listeners };
  const style = (props) => ({ getPropertyValue: (k) => props[k] || '', setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; }, props });
  const node = (cls) => {
    const attrs = new Map();
    const e = { ownerDocument: doc, classes: new Set(cls.split(' ').filter(Boolean)), attrs, hidden: false, kids: [] };
    e.classList = { contains: (c) => e.classes.has(c) };
    e.getAttribute = (k) => (attrs.has(k) ? attrs.get(k) : null);
    e.setAttribute = (k, v) => attrs.set(k, String(v));
    e.removeAttribute = (k) => attrs.delete(k);
    e.hasAttribute = (k) => attrs.has(k);
    e.contains = (x) => x === e || e.kids.some((k) => k.contains(x));
    return e;
  };
  const log = node('');
  const card = node(`permission${folded ? ' folded' : ''}`);
  const actions = node('perm-actions');
  actions.offsetHeight = answers;
  const row = node('cmd-row');
  card.kids.push(row, actions);
  log.kids.push(card);
  log.getBoundingClientRect = () => ({ top: logTop });
  log.querySelectorAll = () => [card].filter((c) => c.hasAttribute('data-rises'));
  card.style = style({ '--view': `${view}px` });
  if (state) card.setAttribute('data-card-state', state);
  card.querySelector = (q) => (q === ':scope > .perm-actions' ? actions : null);
  /* A risen card shows its full height up to --risen; inside its room it rises above the room by however much does not
     fit. */
  Object.defineProperty(card, 'clientHeight', { get: () => (card.hasAttribute('data-rises') ? Math.min(natural, parseFloat(card.style.props['--risen'])) : Math.min(natural, room)) });
  card.scrollHeight = natural;
  card.getBoundingClientRect = () => ({ bottom });
  doc.getElementById = (id) => (id === 'log' ? log : null);
  doc.defaultView = { getComputedStyle: (e) => (e === actions ? { marginTop: `${gap}px` } : { fontSize: `${fontSize}px` }) };
  return { doc, log, card, row, actions };
}
const R = require('../../media/claude-card-rise.js');

test('a request card over its room on a view under 360 rises up to 2px under the top of the log', () => {
  const p = page({ view: 317, natural: 312, room: 261, bottom: 321, logTop: 35 });
  R.paint(p.card);
  assert.ok(p.card.hasAttribute('data-rises'));
  assert.equal(p.card.style.props['--risen'], `${321 - 35 - 2}px`);
  assert.equal(p.card.style.props['--answers'], `${128 + 8}px`, 'its answers and the margin over them, for the row to stop over');
});

test('a card does not rise on a view of 360 or more, within its room, folded, in the box\'s place or answered', () => {
  for (const [why, opts] of [['view 360', { view: 360 }], ['view 397, under 400 alone', { view: 397 }], ['within its room', { natural: 290, room: 300 }],
    ['folded', { folded: true }], ['in the box\'s place', { state: 'opened' }], ['folded to its title', { state: 'folded' }]]) {
    const p = page(opts);
    R.paint(p.card);
    assert.ok(!p.card.hasAttribute('data-rises'), why);
    assert.equal(p.card.style.props['--risen'], undefined, why);
  }
  const p = page();
  p.card.classes.add('settled');
  R.paint(p.card);
  assert.ok(!p.card.hasAttribute('data-rises'), 'answered');
});

test('a card rises only while what is over its answers can give way to the least the panel keeps of it', () => {
  const p = page({ view: 224, natural: 308, room: 176, bottom: 246 });
  /* A title one line high with 4px under it, and a long command's box of 16.9px lines. */
  const title = { offsetHeight: 21 };
  const box = { hidden: false, scrollHeight: 620 };
  p.card.querySelector = (q) => (q === ':scope > .perm-actions' ? p.actions : q === ':scope > .perm-title' ? title : q === ':scope > .perm-what.mono' ? box : null);
  const styles = new Map([[title, { marginBottom: '4px' }], [box, { paddingTop: '1px', lineHeight: '16.9px' }], [p.actions, { marginTop: '8px' }]]);
  p.doc.defaultView.getComputedStyle = (e) => styles.get(e) || { fontSize: '13px', paddingTop: '8px', paddingBottom: '8px' };
  const lowest = R.lowestOf(p.card, p.doc.defaultView);
  assert.ok(Math.abs(lowest - (25 + Math.max(1.8 * 13, Math.min(4 * 16.9 + 6, 3.85 * 13)))) < 0.01, `the title and its room, and the command's first rows: ${lowest}`);
  R.paint(p.card);
  assert.ok(!p.card.hasAttribute('data-rises'), 'within a room of 176px, its answers 136px with the margin over them, 16px of padding leave 24px: too little');
  const q = page({ view: 317, natural: 308, room: 266, bottom: 321 });
  q.card.querySelector = (x) => (x === ':scope > .perm-actions' ? q.actions : x === ':scope > .perm-title' ? title : x === ':scope > .perm-what.mono' ? box : null);
  styles.set(q.actions, { marginTop: '8px' });
  q.doc.defaultView.getComputedStyle = (e) => styles.get(e) || { fontSize: '13px', paddingTop: '8px', paddingBottom: '8px' };
  R.paint(q.card);
  assert.ok(q.card.hasAttribute('data-rises'), 'within a room of 266px the 114px left take the least, and the card rises');
});

test('a card with a file change rises only while its title, its folder line, its change at its smallest and the row under it fit above its answers', () => {
  /* A write card: 4px under its title, its folder line 2px above the change, the change at the 3.4em it is held to
     under 400, and the change 1px into the row under it. */
  const change = ({ title = 42, ...opts }) => {
    const p = page(opts);
    const block = (cls, height, margins = {}) => ({ classes: new Set(cls.split(' ')), hidden: false, offsetHeight: height, margins });
    const kids = [block('perm-title', title, { marginBottom: '4px' }), block('cc-file-line', 18, { marginBottom: '2px' }),
      block('tool-diff perm-diff', 43.75, { marginBottom: '-1px' }), block('box-row', 23.4), p.actions];
    const one = (e, sel) => {
      const m = /^:scope > ((?:\.[\w-]+)+)$/.exec(sel.trim());
      return !!m && m[1].split('.').filter(Boolean).every((c) => e.classes.has(c));
    };
    p.card.querySelectorAll = (q) => kids.filter((e) => q.split(',').some((sel) => one(e, sel)));
    p.card.querySelector = (q) => p.card.querySelectorAll(q)[0] || null;
    p.doc.defaultView.getComputedStyle = (e) => (e === p.card ? { fontSize: '13px', paddingTop: '8px', paddingBottom: '8px' }
      : e === p.actions ? { marginTop: '8px' } : e.margins || {});
    return p;
  };
  const rest = 18 + 2 + 43.75 - 1 + 23.4;
  /* A Codex page's card in a 259px side bar 494px high: its title and its answers on two lines each. */
  const p = change({ view: 259, natural: 303, room: 263, bottom: 305, logTop: 30, answers: 147 });
  R.paint(p.card);
  assert.ok(!p.card.hasAttribute('data-rises'), `with 263px of space, its answers 155px with the margin above them and 16px of padding leave 92px, under the ${42 + 4 + rest}px`);
  assert.equal(p.card.style.props['--risen'], undefined);
  const lowest = R.lowestOf(p.card, p.doc.defaultView);
  assert.ok(Math.abs(lowest - (42 + 4 + rest)) < 0.01, `lowestOf sums the four with their margins: ${lowest}`);
  /* A title of nine lines: the panel counts 7.5 of them and lets the rest give way, so the card rises. */
  const q = change({ view: 340, natural: 366, room: 320, bottom: 380, title: 153, answers: 99 });
  assert.ok(Math.abs(R.lowestOf(q.card, q.doc.defaultView) - (7.5 * 13 + rest)) < 0.01, '7.5 of the title\'s lines are counted');
  R.paint(q.card);
  assert.ok(q.card.hasAttribute('data-rises'), `with 320px of space, its answers 107px with the margin above them leave 197px, over the ${7.5 * 13 + rest}px`);
});

test('with the chat\'s text larger the step a card rises under grows with it, up to 600', () => {
  assert.equal(R.lowView(400, 16 / 13), true, '360 at 16px is 443');
  assert.equal(R.lowView(450, 16 / 13), false);
  assert.equal(R.lowView(590, 2), true, 'up to 600');
  assert.equal(R.lowView(0, 1), false, 'no view yet');
});

test('a card on a page without card states rises too, as an OpenCode card over the message box', () => {
  const p = page({ state: null });
  R.paint(p.card);
  assert.ok(p.card.hasAttribute('data-rises'));
});

test('the focus on a row of the log keeps the card down and takes a rise off, the focus on the card does not', () => {
  const p = page();
  const other = { id: 'row' };
  p.log.kids.push({ contains: (x) => x === other });
  p.doc.activeElement = other;
  R.paint(p.card);
  assert.ok(!p.card.hasAttribute('data-rises'), 'not raised with the focus on a row');
  p.doc.activeElement = p.actions;
  R.paint(p.card);
  assert.ok(p.card.hasAttribute('data-rises'), 'raised with the focus on its answers');
  p.doc.activeElement = other;
  for (const f of p.doc.listeners.focusin) f();
  assert.ok(!p.card.hasAttribute('data-rises'), 'moving focus to a row cancels the rise');
});

test('claude-command-cap.js raises a card as it marks its last block, and cancels the rise with its steps', () => {
  const C = require('../../media/claude-command-cap.js');
  const p = page();
  p.card.children = [p.row, p.actions];
  for (const e of p.card.children) { e.getClientRects = () => [1]; }
  p.row.classList = { contains: (c) => c === 'cmd-row' };
  p.actions.classList = { contains: (c) => c === 'perm-actions' };
  p.card.querySelectorAll = () => [];
  C.markLast(p.card);
  assert.ok(p.card.hasAttribute('data-rises'));
  C.clearUnder(p.card);
  assert.ok(!p.card.hasAttribute('data-rises'));
  assert.deepEqual([p.card.style.props['--risen'], p.card.style.props['--answers']], [undefined, undefined]);
  assert.ok(at('claude-card-rise.js') >= 0 && at('claude-card-rise.js') < at('claude-command-cap.js'), 'the page loads it before claude-command-cap.js');
});

test('a risen card is at most --risen high, its answers 4px under what is over them and kept at its foot, the row stopping over them', () => {
  /* claude-view-under.css applies on every page, so a Codex page's card is drawn this way too. */
  const EVERY = 'body[data-agent] .permission:not(.settled)';
  const rules = sheet('claude-view-under.css');
  const risen = of(rules, `${EVERY}:not(.folded)[data-rises]`);
  assert.equal(risen['max-height'], 'var(--risen)');
  const answers = of(rules, `${EVERY}:not(.folded)[data-rises] > .perm-actions`);
  assert.deepEqual([answers.position, answers.bottom, answers['margin-top'], answers['margin-bottom'], answers['padding-bottom'], answers.background],
    ['sticky', '-8px', '4px', '-8px', '8px', 'inherit'], 'over the card\'s 8px padding under 360, in its fill, which a sticky box is held inside of');
  const row = of(rules, `${EVERY}:not(.folded)[data-rises] > .cmd-row`);
  assert.deepEqual([row.position, row.bottom], ['sticky', 'calc(var(--answers, 0px) - 8px - var(--sunk, 0px))'], 'less what of it sinks under them');
  /* Over the 360 step's own height and margin. */
  const low = `${EVERY}:not(.folded)[data-view-under~="360"]`;
  assert.ok(of(rules, low)['max-height'], 'the 360 step holds the card to its room');
  assert.ok(rules.findIndex((r) => r.selector === low) < rules.findIndex((r) => r.selector === `${EVERY}:not(.folded)[data-rises]`)
    && compare(specificity(`${EVERY}:not(.folded)[data-rises]`), specificity(low)) >= 0, 'the rise comes after the 360 step, as specific');
});

test('under 300 a card with a command or a reason reaches 4px over the message box\'s top edge', () => {
  /* claude-view-under.css applies on every page; only a Claude Code page uses the gap (claude-card-gap.css). */
  const rules = sheet('claude-view-under.css');
  const sel = 'body[data-agent] #log > .permission:not(.settled):not(.folded)[data-view-under~="300"]:has(> .perm-reason:not([hidden]):not(:empty), > .perm-what.mono:not([hidden]))';
  assert.equal(of(rules, sel)['--cc-card-gap'], 'calc(6px + 6px - var(--below-box, 16px))');
  const gap = of(sheet('claude-card-gap.css'), 'body[data-agent="Claude Code"] #log > .permission:not(.settled)');
  assert.ok(/var\(--cc-card-gap\)/.test(gap.bottom) && /var\(--cc-card-gap\)/.test(gap['margin-bottom']), 'the card stands on that gap');
});

/* ---------- a question's card ---------- */

test('under 360 a question card is 8px over and under, its room inside that, its hint 6px under the button', () => {
  const rules = sheet('claude-ask-room.css');
  const low = of(rules, `${ASK}:not(.q-folded)[data-view-under~="360"]`);
  assert.deepEqual([low['padding-top'], low['padding-bottom'], low['max-height']], ['8px', '8px', 'calc(var(--room) + 2 * (8px + 1px))']);
  assert.equal(of(rules, `${ASK}[data-view-under~="360"] .prompt-hint`)['margin-top'], '6px');
  const open = 'body:not([data-agent="Codex"]) .question.cc-ask.cc-tabs.docked .prompt-hint';
  assert.ok(compare(specificity(`${ASK}[data-view-under~="360"] .prompt-hint`), specificity(open)) > 0, 'over the open card\'s 8px');
});

test('under 300 a wide question card that takes its room leaves 64px less what of three lines it does not use, and reaches nearer the box', () => {
  const rules = sheet('claude-ask-room.css');
  assert.deepEqual(of(rules, `${ASK}:not(.q-folded)[data-view-under~="300"]`), {}, 'not every card under 300: only one that takes its room');
  const low = of(rules, `${ASK}:not(.q-folded)[data-view-under~="300"][data-takes-room]`);
  assert.equal(low['--unused'], 'clamp(0px, 3 * var(--vscode-chat-font-size, 13px) - 30px, 9px)');
  assert.equal(low['--around'], 'calc(64px - var(--unused))');
  assert.equal(low['max-height'], 'calc(max(var(--view, 100vh) * .7, var(--room) - var(--unused)) + 2 * (8px + 1px))');
  assert.equal(low['margin-bottom'], 'calc(6px + 6px - var(--below-box, 16px))');
  const i300 = rules.findIndex((r) => r.selector === `${ASK}:not(.q-folded)[data-view-under~="300"][data-takes-room]`);
  const i360 = rules.findIndex((r) => r.selector === `${ASK}[data-view-under~="600"][data-view-under~="360"]`);
  assert.ok(i360 >= 0 && i300 > i360, 'its margin comes after the 360 step\'s');
});

test('the room under the message box is 16px, and 8px on a page at most 350px high, which the 300 step reaches into', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-view-under.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /body\[data-agent\] \{\s*--below-box: 16px;\s*\}/);
  assert.match(css, /@media \(max-height: 350px\) \{\s*body\[data-agent\] \{\s*--below-box: 8px;\s*\}\s*\}/);
  const chat = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
  assert.match(chat, /@media \(max-height: 350px\) \{[^@]*#bottom \{\s*padding-bottom: 8px;/, 'where the message box stands 8px over the page\'s foot');
});

test('a question card under 330 at least 868px wide has its answers\' words beside their names, takes its room, and with two questions holds its height', () => {
  const A = require('../../media/claude-ask-room.js');
  const make = (width, tabs) => {
    const attrs = new Map();
    const card = { offsetWidth: width, querySelectorAll: (q) => (q === '.q-card-head .q-tab' ? Array(tabs).fill({}) : []),
      toggleAttribute: (k, on) => { if (on) attrs.set(k, ''); else attrs.delete(k); }, attrs };
    return { card };
  };
  const wide = make(1210, 1);
  A.besideMarks(wide, 245);
  assert.deepEqual([...wide.card.attrs.keys()].sort(), ['data-notes-beside', 'data-takes-room']);
  A.besideMarks(wide, 330);
  assert.equal(wide.card.attrs.size, 0, 'not at 330');
  const narrow = make(867, 1);
  A.besideMarks(narrow, 245);
  assert.equal(narrow.card.attrs.size, 0, 'not on a card narrower than 868px');
  const two = make(868, 2);
  A.besideMarks(two, 245);
  assert.deepEqual([...two.card.attrs.keys()].sort(), ['data-holds-height', 'data-notes-beside', 'data-takes-room']);
  const rules = sheet('claude-ask-room.css');
  assert.equal(of(rules, `${ASK}[data-holds-height] .q-form`).height, 'calc(var(--room) - var(--always-row, 0px))');
  const field = of(rules, `${ASK}[data-notes-beside] .q-field`);
  assert.deepEqual([field.display, field['grid-template-columns'], field['row-gap']],
    ['grid', '8px max(16px, .7em) 6px var(--q-mark) 6px fit-content(30%) 6px minmax(0, 1fr) 8px', '2px']);
  const answer = of(rules, `${ASK}[data-notes-beside] .q-field > .q-option`);
  assert.deepEqual([answer['grid-template-columns'], answer.padding, answer['line-height'], answer['--pad']], ['subgrid', 'var(--pad) 0', 'calc(1em + 5px)', 'max(3px, 9.5px - .5em)']);
  assert.equal(of(rules, `${ASK}[data-notes-beside] .q-field > .q-option > .q-hint`)['grid-column'], '8');
  assert.equal(of(rules, `${ASK}[data-notes-beside] .q-field > .q-option > span:not(.q-num):not(.q-hint)`)['padding-right'], '8px');
});

test('under 330 a box that scrolls takes the hint\'s place while that makes it taller', () => {
  const A = require('../../media/claude-ask-room.js');
  const make = (scroll, client, gains) => {
    const attrs = new Map();
    const card = { getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k), attrs };
    const form = { scrollHeight: scroll };
    Object.defineProperty(form, 'clientHeight', { get: () => client + (attrs.has(A.NO_HINT) ? gains : 0) });
    return { card, form, view: 0 };
  };
  const s = make(250, 100, 24);
  A.quietHint(s, [600, 480, 400, 360, 330]);
  assert.ok(s.card.attrs.has('data-no-hint'), 'a box that scrolls under 330 gains the hint\'s room');
  A.quietHint(s, [600, 480, 400, 360]);
  assert.ok(!s.card.attrs.has('data-no-hint'), 'over 330 the hint shows');
  const fits = make(100, 100, 24);
  A.quietHint(fits, [600, 480, 400, 360, 330, 300]);
  assert.ok(!fits.card.attrs.has('data-no-hint'), 'a box that does not scroll keeps the hint');
  const same = make(250, 100, 0);
  A.quietHint(same, [600, 480, 400, 360, 330]);
  assert.ok(!same.card.attrs.has('data-no-hint'), 'nor one that would not grow');
  const rules = sheet('claude-ask-room.css');
  assert.equal(of(rules, `${ASK}[data-no-hint] .prompt-hint`).display, 'none');
  assert.equal(of(rules, `${ASK}[data-view-under~="330"][data-no-hint] .q-form`)['max-height'], 'calc(max(4 * var(--q-em), var(--room) - 5.8 * var(--q-em)) - var(--always-row, 0px))');
});

/* ---------- the rest of a waiting card ---------- */

test('the lit answer keeps its fill and its ring under the pointer', () => {
  const rules = sheet('claude-look.css');
  /* On every page except in a Codex link card. */
  const lit = 'body[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button.primary[data-decision]';
  assert.deepEqual(of(rules, `${lit}:hover`), { background: 'var(--at-main-button-fill)', 'box-shadow': 'inset 0 0 0 1px var(--at-accent)' });
  const hc = of(rules, 'body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button.primary[data-decision]');
  assert.equal(hc.background, 'transparent', 'a high contrast theme keeps its own lit answer');
});

test('a question\'s row over its waiting card writes its name in the text\'s colour and a medium weight', () => {
  const row = of(sheet('claude-row-look.css'), 'body:not([data-agent="Codex"]) .tool.asking > .tool-head > .tool-lead > .tool-name');
  assert.deepEqual([row['font-weight'], row.color], ['500', 'var(--cc-primary, var(--at-ink-read))']);
  const quiet = 'body:where(:not([data-agent="Codex"])) .tool-head .tool-name';
  assert.ok(compare(specificity('body:not([data-agent="Codex"]) .tool.asking > .tool-head > .tool-lead > .tool-name'), specificity(quiet)) > 0, 'more specific than the quiet text colour of a row\'s name');
});

test('the stop button alone beside a card over the message box keeps 32px before it', () => {
  const sel = 'body[data-agent="Claude Code"] #composer:has(#input[data-under-fold]) #tools:has(#send[hidden]) > .send-group > #stop:not([hidden])';
  assert.equal(of(sheet('claude-card-states.css'), sel)['margin-left'], '32px');
  assert.ok(compare(specificity(sel), specificity('.send-btn')) > 0);
  const CS = require('../../media/claude-card-states.js');
  assert.equal(CS.overBox(CS.OVER) && CS.overBox(CS.FOLDED) && !CS.overBox(CS.OPENED), true, 'the box is marked under a card over it or folded over it');
});

test('a folded question card\'s fold button stands at the row\'s end, without the margin it keeps before the cancel button', () => {
  const sel = 'body[data-agent="Claude Code"] .question.cc-ask.cc-tabs.q-folded .q-card-fold';
  assert.equal(of(sheet('claude-folded-ask.css'), sel)['margin-right'], '0');
  const open = 'body:not([data-agent="Codex"]) .question.cc-ask.cc-tabs .q-card-fold';
  assert.equal(of(sheet('claude-look.css'), open)['margin-right'], '6px');
  assert.ok(compare(specificity(sel), specificity(open)) > 0);
});

test('a file card\'s review note is drawn like the panel\'s card notes, and its button like their buttons', () => {
  const rules = sheet('chat.css');
  const note = of(rules, '.cc-file-note');
  assert.deepEqual([note.margin, note.color, note['font-size'], note['line-height']],
    ['2px 0', 'var(--cc-ink-read, var(--vscode-foreground))', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', '1.5']);
  const button = of(rules, '.cc-file-version');
  assert.deepEqual([button.padding, button['font-weight'], button.border, button['box-shadow'], button.background],
    ['0 6px', '500', 'none', 'inset 0 0 0 1px var(--at-hairline-strong, var(--rule))', 'var(--at-fill-control, transparent)']);
  assert.equal(button['font-size'], undefined, 'in the note\'s size');
  assert.equal(of(rules, '.cc-file-version::after').inset, '-4px 0');
  /* The note over a box while a line is cut has the same look. */
  const cut = of(sheet('claude-box-cap.css'), 'body[data-agent] .permission:not(.settled) > .cc-file-note.cc-cut-note');
  assert.deepEqual([cut.margin, cut.color, cut['font-size']], ['2px 0', 'var(--cc-ink-read)', note['font-size']]);
});

test('a shell call\'s name and what it does are one run of words from the row\'s start, 3px and a space apart', () => {
  const rules = sheet('claude-call-marks.css');
  const ROW = 'body:not([data-agent="Codex"]) .tool.cc-shell > .tool-head > .tool-lead';
  const lead = of(rules, ROW);
  assert.deepEqual([lead.display, lead.flex, lead['min-width']], ['block', '1 1 auto', '0']);
  assert.equal(of(rules, `${ROW} > :is(.tool-name, .tool-summary)`).display, 'inline');
  /* The 3px the row's gap less 3px gave it before is the name's, and the space before what it does one that may end the
     line, so that a line of what it does that starts under the name starts right there. */
  assert.equal(of(rules, `${ROW} > .tool-name`)['margin-right'], '3px');
  assert.equal(of(rules, `${ROW} > .tool-summary:not(:empty)`)['margin-left'], '0');
  /* What it does wraps between its words, as the panel's does, rather than keep chat.css's one line, which in a narrow
     page ran past the row's end and under the strip over the pinned message. */
  assert.equal(of(rules, `${ROW} > .tool-summary:not(:empty)`)['white-space'], 'normal');
  assert.equal(of(rules, `${ROW} > .tool-summary:not(:empty)::before`)['white-space'], 'normal');
  assert.equal(of(rules, 'body[data-agent] .tool.cc-shell > .tool-head .tool-summary:not(:empty)::before').content, '" "');
  const generic = of(sheet('tool-file-row.css'), 'body:not([data-agent="Codex"]) .tool-lead');
  assert.equal(generic.display, 'contents', 'every other row keeps its name and words as parts of the row');
  assert.ok(compare(specificity(ROW), specificity('body:not([data-agent="Codex"]) .tool-lead')) > 0);
});

test('a row held at a low card\'s foot keeps all of itself, its button\'s part or none, as the panel\'s', () => {
  const C = require('../../media/claude-command-cap.js');
  /* Measured on the panel's card on pages 379px and 339px tall: the row is 48.7px tall, its button's part 22.7px, the
     box's lines 18px; the box is 54px above the floor on the first page and 82.5px on the second. */
  const row = 48.7, button = 22.7, line = 18;
  const tall = C.rowHold({ box: { top: 69, bottom: 136.6 }, floor: 151.5, top: 45, scroll: 0, row, button, line });
  assert.deepEqual([tall.kept, tall.sunk, tall.covers, tall.risen, tall.sliver], [row, 0, true, '', false]);
  assert.equal(Math.round(tall.bottom - 69), 34, 'what shows of the box, the panel\'s --in-view');
  const low = C.rowHold({ box: { top: 92.5, bottom: 190.5 }, floor: 146.5, top: 68.5, scroll: 0, row, button, line });
  assert.equal(low.kept, button);
  assert.equal(Math.round(low.sunk), 26);
  assert.deepEqual([low.covers, low.risen, Math.round(low.bottom - 92.5)], [true, '', 31]);
  /* Scrolled to its end: the box ends 2px over where the row's top would be held, the row all up under it. */
  const end = C.rowHold({ box: { top: -21.5, bottom: 76.5 }, floor: 146.5, top: 68.5, scroll: 114, row, button, line });
  assert.deepEqual([end.kept, end.covers, end.risen, end.low], [button, false, 'all', true]);
  /* Too low for its button's part with a line and a half of the box: none of it, a sliver of the box shows. */
  const none = C.rowHold({ box: { top: 100, bottom: 200 }, floor: 120, top: 90, scroll: 0, row, button, line });
  assert.deepEqual([none.kept, none.sunk, none.covers], [0, row, true]);
  assert.equal(low.sliver || none.sliver, false, 'a line and a half of a shell box shows over a row that keeps any of itself');
  /* A box less than half a line tall under a row that keeps its place is a sliver. */
  const sliver = C.rowHold({ box: { top: 100, bottom: 105 }, floor: 200, top: 90, scroll: 0, row, button, line });
  assert.deepEqual([sliver.kept, sliver.covers, sliver.sliver], [row, false, true]);
  assert.equal(tall.low, true, 'a box the row is over');
  /* A short box ending over where the row's top would be held, with the card at its top: the row under it, no foot. */
  const short = C.rowHold({ box: { top: 68.6, bottom: 136.6 }, floor: 165, top: 50, scroll: 0, row: 68, button: 23, line: 19.3 });
  assert.deepEqual([short.kept, short.covers, short.risen], [23, false, 'part']);
  assert.equal(C.rowHold({ box: { top: 0, bottom: 110 }, floor: 200, top: -10, scroll: 0, row, button, line }).low, false, 'a box six lines high ending over the row, the card at its top');
});

test('the wheel over a low card steps between its box and the card in whole lines, as the panel\'s', () => {
  const C = require('../../media/claude-command-cap.js');
  const line = 18;
  const at = (y) => [((y - 100) % line + line) % line, line];
  const base = { inBox: true, dx: 0, mode: 0, dpr: 1, line, offsetAt: at, top: 50, floor: 200, kept: 40, boxScroll: 0, boxEnd: false };
  /* The box's lines start at 100, 118, 136 and so on. The box from 100 to 250 under a row from 160: down, the card
     first, by at most the page what shows of the box gives (59px less half a line, in whole lines: 36px), ending at the
     start of a line a page under the card's top (7px into its line there: 31px), the rest of the box under the row being
     89px. */
  const down = C.wheelStep({ ...base, up: false, dy: 100, box: { top: 100, bottom: 250 }, rowTop: 160, cardScroll: 0 });
  assert.deepEqual(down, { card: 31, box: 0 });
  /* With the box's end in view, a wheel of no more than that page in the box is left to the box itself. */
  assert.equal(C.wheelStep({ ...base, up: false, dy: 30, box: { top: 100, bottom: 160 }, rowTop: 160, cardScroll: 0 }), null);
  /* Then a larger one is held to the page, in the box, to the start of a line (3px into its line a page under the box's
     top). */
  assert.deepEqual(C.wheelStep({ ...base, up: false, dy: 100, box: { top: 100, bottom: 160 }, rowTop: 160, cardScroll: 0 }), { card: 0, box: 35 });
  /* The card scrolled past the box's end while the box goes on: down takes the card back first. */
  assert.deepEqual(C.wheelStep({ ...base, up: false, dy: 100, box: { top: 0, bottom: 100 }, rowTop: 100, cardScroll: 80 }), { card: -59, box: 0 });
  /* Up: the box by a page to the start of a line (3px into its line a page over the box's top), and the card for what
     the box cannot take. */
  assert.deepEqual(C.wheelStep({ ...base, up: true, dy: -100, box: { top: 100, bottom: 160 }, rowTop: 160, cardScroll: 30, boxScroll: 10 }), { card: -27, box: -37 });
  /* A wheel that only steps a little in the box with its end in view is the box's own. */
  assert.equal(C.wheelStep({ ...base, up: true, dy: -20, box: { top: 100, bottom: 160 }, rowTop: 160, cardScroll: 0, boxScroll: 10 }), null);
});
