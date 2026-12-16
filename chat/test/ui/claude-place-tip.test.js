// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tips of the places in the menu of places of Claude Code's request card, as the Claude Code panel's new look
 * shows them (media/claude-request-card.js placeTips, tipSide and tipSpot, drawn by media/claude-place-tip.css): only
 * while the menu leaves 150px for a tip at one of its sides does a place's label carry its tip, and then its tip shows
 * beside the menu, at its right where there is room and else at its left, 6px from it and level with the label, half a
 * second after the pointer stops on the label or after Up or Down moves to its row; it goes with a key, a press, the
 * pointer leaving the label, and ten seconds after the keys showed it. Each place's button is described by its tip
 * whether or not there is room, and none carries a title of its own, which would raise the browser's tooltip as well.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { fakeEl, fire, fakeDocument } = require('./codex-fake-page');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-place-tip.css'), 'utf8');

/* The panel's page measured on a wide page (1184 by 798): the menu opened from the arrow at 980 and from the place at
   544.046875, 195.859375 wide; the label of each row 18px high, 26px apart; a one-line tip 216 by 29, a two-line one
   313 by 46. */
const VIEW = { width: 1184, height: 798 };
const ARROW_MENU = { left: 980, right: 1175.859375 };
const PLACE_MENU = { left: 544.046875, right: 739.90625 };

test('a tip goes at the menu\'s right where 150px are left there, else at its left, 6px from the menu and level with its label', () => {
  assert.deepEqual(RC.tipSide(ARROW_MENU, 216, VIEW), { side: 'left', room: 966 }, 'from the arrow the menu is at the page\'s right side: the tip goes at its left');
  assert.deepEqual(RC.tipSpot(ARROW_MENU, { top: 633.5, bottom: 651.5 }, { width: 216, height: 29 }, VIEW, 'left'), { left: 758, top: 628 }, 'as the panel put "Only for this session (not saved)"');
  assert.deepEqual(RC.tipSpot(ARROW_MENU, { top: 685.5, bottom: 703.5 }, { width: 313, height: 46 }, VIEW, 'left'), { left: 661, top: 671.5 },
    'and the two lines of "Saves to .claude/settings.json (shared with team)", its middle at its label\'s');
  const right = RC.tipSide(PLACE_MENU, 215, VIEW);
  assert.equal(right.side, 'right', 'from the place there is room at the menu\'s right');
  assert.ok(Math.abs(right.room - (VIEW.width - 8 - 6 - PLACE_MENU.right)) < 1e-9);
  assert.deepEqual(RC.tipSpot(PLACE_MENU, { top: 704.5, bottom: 722.5 }, { width: 215, height: 29 }, VIEW, 'right'), { left: 745.90625, top: 699 }, 'as the panel put "Saves to ~/.claude/settings.json"');

  const narrow = { width: 399, height: 798 };
  const card = { left: 16, right: 211.859375 };
  assert.deepEqual(RC.tipSide(card, 216, narrow), { side: 'right', room: 399 - 8 - 6 - 211.859375 }, '173px at the right of a menu at the card\'s left edge is room enough');
  assert.equal(RC.tipSide({ left: 143, right: 338.859375 }, 216, { width: 347, height: 798 }), null, 'a menu 347px into a page 347px wide has none at either side');
  assert.deepEqual(RC.tipSide({ left: 143, right: 338.859375 }, 100, { width: 347, height: 798 }), { side: 'left', room: 129 }, 'though a tip 100px wide would have room at its left');
  assert.deepEqual(RC.tipSide({ left: 200, right: 300 }, 100, { width: 420, height: 798 }), { side: 'right', room: 106 }, 'a tip narrower than 150px needs only its own width');
  assert.deepEqual(RC.tipSide({ left: 200, right: 300 }, 107, { width: 420, height: 798 }), { side: 'left', room: 186 }, 'and goes at the left once it is wider than the room at the right');
  assert.equal(RC.tipSpot(ARROW_MENU, { top: 2, bottom: 20 }, { width: 100, height: 60 }, VIEW, 'left').top, 8, 'no higher than 8px under the page\'s top');
  assert.equal(RC.tipSpot(ARROW_MENU, { top: 780, bottom: 798 }, { width: 100, height: 60 }, VIEW, 'left').top, 798 - 8 - 60, 'no lower than 8px over its bottom');
});

/*
 * A page of `view` whose menu is as the panel's was measured, opened under `anchor`: each row's label 18px high from
 * 10px under the menu's top, 26px apart; the tip `tip` wide and high, its words overflowing it when `overflow`.
 */
const MENU = { width: 196, height: 116 };
function page(view, { anchor, card, tip = { width: 216, height: 29 }, overflow = false, Observer, focused = true } = {}) {
  const doc = fakeDocument();
  doc.activeElement = null;
  doc.hasFocus = () => focused;
  const listeners = {};
  doc.defaultView = { innerWidth: view.width, innerHeight: view.height, ...(Observer ? { ResizeObserver: Observer } : {}),
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); }, removeEventListener: (t, fn) => { listeners[t] = (listeners[t] || []).filter((x) => x !== fn); } };
  let rows = 0;
  let menu = null;
  const labels = [];
  const el = (tag, cls, text) => {
    const e = fakeEl(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (cls === 'cc-place-menu') {
      menu = e;
      Object.assign(e, { offsetWidth: MENU.width, offsetHeight: MENU.height });
      e.getBoundingClientRect = () => { const left = parseFloat(e.style.left) || 0; const top = parseFloat(e.style.top) || 0; return { left, top, right: left + MENU.width, bottom: top + MENU.height, width: MENU.width, height: MENU.height }; };
    }
    if (cls === 'cc-place-item') Object.assign(e, { offsetTop: 5 + 26 * rows++, offsetHeight: 26 });
    if (cls === 'cc-place-label') {
      const i = labels.length;
      labels.push(e);
      e.getBoundingClientRect = () => { const top = (parseFloat(menu.style.top) || 0) + 10 + 26 * i; return { left: 0, top, bottom: top + 18, right: 0, width: 0, height: 18 }; };
    }
    if (cls === 'cc-place-tip') {
      Object.defineProperty(e, 'offsetWidth', { get: () => (e.hidden ? 0 : tip.width) });
      Object.defineProperty(e, 'offsetHeight', { get: () => (e.hidden ? 0 : tip.height) });
      Object.defineProperty(e, 'clientHeight', { get: () => (e.hidden ? 0 : tip.height - 2) });
      Object.defineProperty(e, 'scrollHeight', { get: () => (e.hidden ? 0 : tip.height - 2 + (overflow ? 17 : 0)) });
    }
    return e;
  };
  const box = (r) => ({ ...r, right: r.left + (r.width || 0), width: r.width || 0, height: r.bottom - r.top });
  const a = fakeEl('span');
  a.getBoundingClientRect = () => box(anchor);
  const c = fakeEl('div');
  c.getBoundingClientRect = () => box(card);
  return { doc, el, anchor: a, card: c, labels, listeners, menu: () => menu };
}
const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];
const TIPS = { session: 'Only for this session (not saved)', localSettings: 'Saves to .claude/settings.local.json (gitignored)',
  projectSettings: 'Saves to .claude/settings.json (shared with team)', userSettings: 'Saves to ~/.claude/settings.json' };
/* The wide page with the menu opened from the arrow at its right end. */
const WIDE = { anchor: { left: 1159, top: 593.5, bottom: 621.5, width: 25 }, card: { left: 16, top: 500, bottom: 700, width: 1152 } };
function open(p, extra = {}) {
  RC.openPlaceMenu({ doc: p.doc, el: p.el, anchor: p.anchor, card: p.card, places: PLACES, place: 'localSettings', tips: TIPS, onPick() {}, onClose() {}, ...extra });
  const cover = p.doc.body.children[0];
  const menu = cover.children[0];
  const tip = cover.children.find((x) => x.className === 'cc-place-tip');
  return { cover, menu, tip, buttons: menu.children };
}
const shown = (tip) => !!tip && !tip.hidden;

test('each place is described by its tip; with room for a tip beside the menu its label carries it, without room none does, and no button has a title', () => {
  const p = page(VIEW, WIDE);
  const m = open(p);
  assert.deepEqual(m.buttons.map((b) => [b.getAttribute('aria-description'), b.title, b.getAttribute('title')]),
    [[TIPS.session, '', null], [TIPS.localSettings, '', null], [TIPS.projectSettings, '', null], [TIPS.userSettings, '', null]], 'every button described, none titled');
  assert.deepEqual(p.labels.map((l) => [l.dataset.tip, l.getAttribute('data-tip-on-keys'), l.title]),
    [[TIPS.session, '', ''], [TIPS.localSettings, '', ''], [TIPS.projectSettings, '', ''], [TIPS.userSettings, '', '']], 'a menu at the right end of a wide page has room at its left');
  assert.ok(!!m.tip && m.tip.getAttribute('aria-hidden') === 'true' && m.tip.hidden, 'the tip is in the cover, hidden from the screen reader and not shown yet');
  RC.closePlaceMenu();

  const n = page({ width: 347, height: 798 }, { anchor: { left: 322, top: 593.5, bottom: 621.5, width: 25 }, card: { left: 16, top: 500, bottom: 700, width: 315 } });
  const nm = open(n);
  assert.equal(nm.menu.style.left, `${347 - 8 - MENU.width}px`);
  assert.deepEqual(n.labels.map((l) => [l.dataset.tip, l.getAttribute('data-tip-on-keys')]), [[undefined, null], [undefined, null], [undefined, null], [undefined, null]],
    'on a page 347px wide neither side of the menu, nor of one at the card\'s edge, has room: no label carries a tip');
  assert.deepEqual(nm.buttons.map((b) => b.getAttribute('aria-description')), [TIPS.session, TIPS.localSettings, TIPS.projectSettings, TIPS.userSettings], 'the buttons are described all the same');
  RC.closePlaceMenu();
});

test('the pointer resting half a second on a label shows its tip beside the menu; each move before that starts the wait again', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = page(VIEW, WIDE);
  const m = open(p);
  const label = p.labels[0];
  fire(m.cover, 'pointerover', { target: label });
  t.mock.timers.tick(1000);
  assert.ok(!shown(m.tip), 'the pointer coming over a label, not yet moving on it, shows nothing');
  fire(m.cover, 'pointermove', { target: label, buttons: 0 });
  t.mock.timers.tick(300);
  fire(m.cover, 'pointermove', { target: label, buttons: 0 });
  t.mock.timers.tick(499);
  assert.ok(!shown(m.tip), 'a move 300ms in starts the half second again');
  t.mock.timers.tick(1);
  assert.ok(shown(m.tip), 'shown half a second after the last move');
  assert.equal(m.tip.textContent, TIPS.session);
  const menu = m.menu.getBoundingClientRect();
  const lab = label.getBoundingClientRect();
  assert.deepEqual([m.tip.style.left, m.tip.style.top, m.tip.style.maxWidth], [`${menu.left - 6 - 216}px`, `${(lab.top + lab.bottom - 29) / 2}px`, '217px'],
    'at the menu\'s left, 6px from it, level with the label, its width its words\' and a pixel more');
  fire(m.cover, 'pointermove', { target: label, buttons: 0 });
  t.mock.timers.tick(20000);
  assert.ok(shown(m.tip), 'it stays while the pointer is on the label, moving or not, in a page with the focus');
  RC.closePlaceMenu();
});

test('the tip goes as the pointer leaves its label, at once for another label, and with a press; none shows while a button is held', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = page(VIEW, WIDE);
  const m = open(p);
  const [first, second] = p.labels;
  fire(m.cover, 'pointermove', { target: first, buttons: 0 });
  t.mock.timers.tick(500);
  assert.ok(shown(m.tip));
  fire(m.cover, 'pointermove', { target: m.buttons[0], buttons: 0 });
  assert.ok(!shown(m.tip), 'the pointer on the row beside the label: the tip goes');
  t.mock.timers.tick(1000);
  assert.ok(!shown(m.tip), 'and does not come back');
  fire(m.cover, 'pointermove', { target: first, buttons: 0 });
  t.mock.timers.tick(200);
  fire(m.cover, 'pointermove', { target: m.cover, buttons: 0 });
  t.mock.timers.tick(1000);
  assert.ok(!shown(m.tip), 'leaving the label before its tip shows: it never shows');
  fire(m.cover, 'pointermove', { target: first, buttons: 0 });
  t.mock.timers.tick(500);
  fire(m.cover, 'pointerover', { target: second });
  fire(m.cover, 'pointermove', { target: second, buttons: 0 });
  assert.ok(!shown(m.tip), 'onto another label: the first tip goes at once');
  t.mock.timers.tick(500);
  assert.equal(shown(m.tip) && m.tip.textContent, TIPS.localSettings, 'and that label\'s shows half a second later');
  fire(m.cover, 'pointerdown', { target: second });
  assert.ok(!shown(m.tip), 'a press puts it away');
  fire(m.cover, 'pointerleave', { target: m.cover });
  fire(m.cover, 'pointermove', { target: first, buttons: 1 });
  t.mock.timers.tick(1000);
  assert.ok(!shown(m.tip), 'with a button held, no tip');
  fire(m.cover, 'pointermove', { target: first, buttons: 0 });
  t.mock.timers.tick(500);
  assert.ok(shown(m.tip));
  fire(m.cover, 'pointerleave', { target: m.cover });
  assert.ok(!shown(m.tip), 'the pointer leaving the page puts it away');
  RC.closePlaceMenu();
});

test('Up or Down shows the tip of the row the focus moved to half a second after the key goes up, for ten seconds; any key puts it away', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = page(VIEW, WIDE);
  const m = open(p);
  p.doc.activeElement = m.buttons[2];
  fire(m.menu, 'keydown', { key: 'ArrowDown' });
  fire(m.menu, 'keyup', { key: 'ArrowDown' });
  t.mock.timers.tick(499);
  assert.ok(!shown(m.tip));
  t.mock.timers.tick(1);
  assert.equal(shown(m.tip) && m.tip.textContent, TIPS.projectSettings, 'the row with the focus');
  const lab = p.labels[2].getBoundingClientRect();
  assert.equal(m.tip.style.top, `${(lab.top + lab.bottom - 29) / 2}px`, 'level with its label');
  t.mock.timers.tick(9999);
  assert.ok(shown(m.tip));
  t.mock.timers.tick(1);
  assert.ok(!shown(m.tip), 'gone ten seconds later');

  fire(m.menu, 'keyup', { key: 'ArrowUp' });
  t.mock.timers.tick(500);
  assert.ok(shown(m.tip), 'Up shows it too');
  fire(m.menu, 'keydown', { key: 'Shift' });
  assert.ok(!shown(m.tip), 'any key down puts it away');
  for (const key of ['ArrowLeft', 'Home', 'End', 'Enter', 'a']) {
    fire(m.menu, 'keyup', { key });
    t.mock.timers.tick(1000);
    assert.ok(!shown(m.tip), `${key} shows no tip`);
  }
  fire(m.menu, 'keyup', { key: 'ArrowDown', isComposing: true });
  t.mock.timers.tick(1000);
  assert.ok(!shown(m.tip), 'nor a key of a composition');
  fire(m.menu, 'keyup', { key: 'ArrowDown' });
  p.doc.activeElement = m.buttons[3];
  t.mock.timers.tick(500);
  assert.ok(!shown(m.tip), 'the focus gone from that row by the time the wait ends: no tip');
  fire(m.menu, 'keyup', { key: 'ArrowDown' });
  t.mock.timers.tick(500);
  assert.equal(shown(m.tip) && m.tip.textContent, TIPS.userSettings);
  fire(m.menu, 'focusout', { target: m.buttons[3] });
  assert.ok(!shown(m.tip), 'the focus leaving puts it away');
  fire(m.menu, 'keyup', { key: 'ArrowDown' });
  t.mock.timers.tick(500);
  p.listeners.blur.forEach((fn) => fn({}));
  assert.ok(!shown(m.tip), 'so does the window losing the focus');
  RC.closePlaceMenu();
  assert.deepEqual(p.listeners.blur, [], 'closed, the menu no longer listens to the window');
});

test('in a page without the focus a tip under the pointer goes after ten seconds as well', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = page(VIEW, { ...WIDE, focused: false });
  const m = open(p);
  fire(m.cover, 'pointermove', { target: p.labels[1], buttons: 0 });
  t.mock.timers.tick(500);
  assert.ok(shown(m.tip));
  t.mock.timers.tick(10000);
  assert.ok(!shown(m.tip));
  RC.closePlaceMenu();
});

test('without room beside the menu no tip shows, from the pointer or the keys; the room is worked out again as the page changes size', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const watching = [];
  class Observer {
    constructor(fn) { this.fn = fn; watching.push(this); }
    observe() {}
    disconnect() {}
  }
  const view = { width: 347, height: 798 };
  const p = page(view, { anchor: { left: 322, top: 593.5, bottom: 621.5, width: 25 }, card: { left: 16, top: 500, bottom: 700, width: 315 }, Observer });
  const m = open(p);
  fire(m.cover, 'pointermove', { target: p.labels[0], buttons: 0 });
  p.doc.activeElement = m.buttons[1];
  fire(m.menu, 'keyup', { key: 'ArrowDown' });
  t.mock.timers.tick(2000);
  assert.ok(!shown(m.tip), 'nothing on a page 347px wide');

  p.doc.defaultView.innerWidth = 1184;
  p.anchor.getBoundingClientRect = () => ({ left: 1159, top: 593.5, bottom: 621.5, right: 1184, width: 25, height: 28 });
  watching[0].fn();
  assert.equal(p.labels[0].dataset.tip, TIPS.session, 'the page widened: the labels carry their tips');
  fire(m.cover, 'pointermove', { target: p.labels[0], buttons: 0 });
  t.mock.timers.tick(500);
  assert.ok(shown(m.tip), 'and a tip shows');
  p.anchor.getBoundingClientRect = () => ({ left: 1159, top: 563.5, bottom: 591.5, right: 1184, width: 25, height: 28 });
  watching[0].fn();
  assert.ok(!shown(m.tip), 'the menu moved with the arrow: the tip, no longer level with its label, goes');
  fire(m.cover, 'pointermove', { target: p.labels[1], buttons: 0 });
  t.mock.timers.tick(500);
  assert.ok(shown(m.tip));
  p.doc.defaultView.innerWidth = 347;
  p.anchor.getBoundingClientRect = () => ({ left: 322, top: 563.5, bottom: 591.5, right: 347, width: 25, height: 28 });
  watching[0].fn();
  assert.ok(!shown(m.tip) && p.labels.every((l) => l.dataset.tip === undefined && l.getAttribute('data-tip-on-keys') === null), 'narrowed again: the tip goes, and so do the labels\' tips');
  RC.closePlaceMenu();
});

test('a tip wider than the room beside the menu is narrowed to it; one that would still overflow does not show; closing the menu takes it away', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const narrow = { width: 399, height: 798 };
  const at399 = { anchor: { left: 55, top: 600.5, bottom: 615.5, width: 139 }, card: { left: 16, top: 500, bottom: 700, width: 367 } };
  const p = page(narrow, at399);
  const m = open(p);
  assert.equal(m.menu.style.left, '16px', 'the menu at the card\'s left edge, which leaves room at its right');
  fire(m.cover, 'pointermove', { target: p.labels[0], buttons: 0 });
  t.mock.timers.tick(500);
  assert.ok(shown(m.tip));
  assert.deepEqual([m.tip.style.left, m.tip.style.maxWidth], [`${16 + MENU.width + 6}px`, `${399 - 8 - 6 - (16 + MENU.width)}px`], 'at its right, as wide as the room there');
  fire(m.menu, 'keydown', { key: 'Escape' });
  assert.equal(p.doc.body.children.length, 0, 'the cover, and the tip in it, gone with the menu');
  t.mock.timers.tick(20000);
  assert.ok(m.tip.hidden, 'and nothing left waiting to show it');

  const q = page(narrow, { ...at399, overflow: true });
  const n = open(q);
  fire(n.cover, 'pointermove', { target: q.labels[0], buttons: 0 });
  t.mock.timers.tick(500);
  assert.ok(!shown(n.tip), 'its words overflowing the room: no tip');
  RC.closePlaceMenu();
});

test('the tip is drawn as the panel draws one, in the tokens of claude-look.css, faded in unless motion is reduced, on no Codex page', () => {
  assert.ok(at('claude-place-tip.css') > at('claude-look.css') && at('claude-look.css') >= 0, 'the sheet is loaded after claude-look.css');
  const text = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (head) => {
    const i = text.indexOf(`${head} {`);
    assert.ok(i >= 0, `the sheet has ${head}`);
    const body = text.slice(text.indexOf('{', i) + 1, text.indexOf('}', i));
    return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));
  };
  const TIP = 'body:not([data-agent="Codex"]) .cc-place-tip';
  const r = rule(TIP);
  for (const [k, v] of Object.entries({
    position: 'fixed', 'box-sizing': 'border-box', width: 'max-content', 'max-width': 'min(26em, 100vw - 16px)', 'max-height': 'calc(100vh - 16px)', padding: '5px 10px',
    border: '1px solid var(--cc-control-border)', 'border-radius': '8px', background: 'var(--at-raised)', 'box-shadow': 'var(--cc-menu-shadow)', color: 'var(--cc-ink-read)',
    'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', 'line-height': '1.4', 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere', direction: 'ltr', 'unicode-bidi': 'plaintext',
    'pointer-events': 'none', animation: 'cc-place-tip-in 0.12s cubic-bezier(0.165, 0.84, 0.44, 1)',
  })) assert.equal(r[k], v, k);
  assert.equal(rule(`${TIP}[hidden]`).display, 'none');
  assert.equal(rule('body:not([data-agent="Codex"]) .cc-place-item > .cc-place-label').flex, 'auto', 'a place\'s label, where the pointer shows its tip, fills its row up to the check');
  assert.equal(rule('body.vscode-reduce-motion:not([data-agent="Codex"]) .cc-place-tip').animation, 'none');
  assert.match(text, /@media \(prefers-reduced-motion: reduce\) \{\s*body:not\(\[data-agent="Codex"\]\) \.cc-place-tip \{\s*animation: none;\s*\}\s*\}/);
  assert.match(text, /@keyframes cc-place-tip-in \{\s*from \{\s*opacity: 0;\s*\}\s*\}/);
  const heads = text.replace(/@keyframes[^{]*\{\s*from \{[^}]*\}\s*\}/, '').split('{').slice(0, -1).map((h) => h.split('}').pop().trim()).filter((h) => !h.startsWith('@media'));
  assert.deepEqual(heads.filter((h) => !/^body(\.vscode-reduce-motion)?:not\(\[data-agent="Codex"\]\) /.test(h)), [], 'no rule reaches a Codex page');
});
