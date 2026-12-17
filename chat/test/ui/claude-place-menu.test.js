// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the menu of places of Claude Code's request card opens, as the Claude Code panel's new look puts it
 * (media/claude-request-card.js menuSpot and openPlaceMenu, wired in media/chat.js putGrant and openPlaces): 2px under
 * what it was opened from, the arrow at the second answer's end or the place's own words, its left edge at that one's
 * and kept 8px inside the page, so that from the arrow it comes at the answer's right end; without room under it, its
 * checked row level with what opened it; moved to the card's left edge when that alone leaves room for a tip beside it;
 * put again as the card or the menu change size. What opened it is marked while it is open (claude-place-menu.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const P = require('../../media/chat.js');
const M = require('../../../src/engines/claude/mapper');
const { fakeEl, fire, fakeDocument } = require('./codex-fake-page');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-place-menu.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');

/* The source of the page from `from` up to `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}

/* A wide page as the panel's was measured: the second answer from 29 to 1213, 28px high at 694.5, its arrow the last
   25px of it; the place's words from 535 to 674 at 700.5 to 715.5; a menu of four places 196 by 116, its checked row
   (the second) 26px high and 31px under its top. */
const VIEW = { width: 1242, height: 899 };
const ARROW = { left: 1188, top: 694.5, bottom: 722.5 };
const PLACE = { left: 535, top: 700.5, bottom: 715.5 };
const MENU = { width: 196, height: 116 };
const CHECKED = 31 + 26 / 2;

test('from the arrow the menu comes 2px under the answer at its right end, kept 8px inside the page; from the place, 2px under its words at their left', () => {
  assert.deepEqual(RC.menuSpot(ARROW, MENU, VIEW, CHECKED, 16), { left: VIEW.width - 8 - MENU.width, top: ARROW.bottom + 2 }, 'from the arrow');
  assert.deepEqual(RC.menuSpot(PLACE, MENU, VIEW, CHECKED, 16), { left: PLACE.left, top: PLACE.bottom + 2 }, 'from the place');
  assert.deepEqual(RC.menuSpot({ left: 300.4, top: 80.25, bottom: 95.75 }, MENU, VIEW, CHECKED, 16), { left: 300.4, top: 97.75 }, 'not rounded to a whole pixel');
  assert.deepEqual(RC.menuSpot({ left: 2, top: 80, bottom: 96 }, MENU, VIEW, CHECKED, 16), { left: 8, top: 98 }, 'nor closer than 8px to the page\'s left side');
  const narrow = { width: 347, height: 899 };
  assert.deepEqual(RC.menuSpot({ left: 294, top: 600, bottom: 628 }, MENU, narrow, CHECKED, 21), { left: 347 - 8 - MENU.width, top: 630 },
    'on a narrow page too the menu from the arrow keeps 8px from the right side, the card\'s left edge leaving no room for a tip either');
});

test('without room under it the menu moves up until its checked row is level with what opened it, within the page', () => {
  const view = { width: 1000, height: 900 };
  const anchor = { left: 100, top: 800, bottom: 828 };
  const spot = RC.menuSpot(anchor, MENU, view, CHECKED, 16);
  assert.equal(spot.top + CHECKED, (anchor.top + anchor.bottom) / 2, 'the middle of the checked row at the middle of the arrow');
  assert.equal(spot.left, 100);
  assert.deepEqual(RC.menuSpot({ left: 100, top: 740, bottom: 768 }, MENU, { width: 1000, height: 800 }, CHECKED, 16), { left: 100, top: 800 - 2 - MENU.height },
    'no lower than 2px over the page\'s bottom');
  assert.equal(RC.menuSpot({ left: 100, top: 40, bottom: 60 }, MENU, { width: 1000, height: 100 }, CHECKED, 16).top, 8, 'and no higher than 8px under its top');
  const fits = { left: 100, top: 660, bottom: 682 };
  assert.equal(RC.menuSpot(fits, MENU, { width: 1000, height: 682 + 2 + MENU.height + 2 }, CHECKED, 16).top, 684, 'under it while 2px are left under the menu');
  assert.notEqual(RC.menuSpot(fits, MENU, { width: 1000, height: 682 + 2 + MENU.height + 1 }, CHECKED, 16).top, 684, 'and not with 1px');
});

test('under what opened it, a menu that leaves no room for a tip at its sides goes to the card\'s left edge when that leaves it', () => {
  const view = { width: 450, height: 899 };
  const place = { left: 160, top: 100, bottom: 115 };
  assert.deepEqual(RC.menuSpot(place, MENU, view, CHECKED, 21), { left: 21, top: 117 }, '146px at its left and 80px at its right, 219px at its right from the card\'s edge');
  assert.deepEqual(RC.menuSpot({ left: 180, top: 100, bottom: 115 }, MENU, view, CHECKED, 21), { left: 180, top: 117 }, '166px at its left is room enough');
  assert.deepEqual(RC.menuSpot(place, MENU, view, CHECKED), { left: 160, top: 117 }, 'without a card it stays');
  assert.deepEqual(RC.menuSpot({ left: 160, top: 250, bottom: 265 }, MENU, { width: 450, height: 300 }, CHECKED, 21), { left: 160, top: 300 - 2 - MENU.height },
    'a menu moved over what opened it stays at its left edge');
});

/* A page of `view` whose elements have whole-pixel sizes: the menu MENU, each row 26px from 5px under its top. */
function page(view, Observer) {
  const doc = fakeDocument();
  doc.activeElement = null;
  doc.defaultView = { innerWidth: view.width, innerHeight: view.height, ...(Observer ? { ResizeObserver: Observer } : {}) };
  let rows = 0;
  const el = (tag, cls, text) => {
    const e = fakeEl(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (cls === 'cc-place-menu') Object.assign(e, { offsetWidth: MENU.width, offsetHeight: MENU.height });
    if (cls === 'cc-place-item') Object.assign(e, { offsetTop: 5 + 26 * rows++, offsetHeight: 26 });
    return e;
  };
  return { doc, el };
}
const boxAt = (e, r) => { e.getBoundingClientRect = () => ({ ...r, right: r.left + (r.width || 0), width: r.width || 0, height: r.bottom - r.top }); return e; };
const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];

test('the menu is put under the element it is opened from, by its whole size and checked row, and again whenever it or the card changes size', () => {
  const watching = [];
  class Observer {
    constructor(fn) { this.fn = fn; this.on = []; this.off = false; watching.push(this); }
    observe(e) { this.on.push(e); }
    disconnect() { this.off = true; }
  }
  const { doc, el } = page(VIEW, Observer);
  const arrow = boxAt(fakeEl('span'), ARROW);
  const card = boxAt(fakeEl('div'), { left: 16, top: 555.7, bottom: 801.5, width: 1210 });
  let closed = 0;
  RC.openPlaceMenu({ doc, el, anchor: arrow, card, places: PLACES, place: 'localSettings', tips: {}, onPick() {}, onClose: () => { closed++; } });
  const menu = doc.body.children[0].children[0];
  assert.deepEqual([menu.style.left, menu.style.top], [`${VIEW.width - 8 - MENU.width}px`, `${ARROW.bottom + 2}px`], 'at the right end of the answer, 2px under it');
  assert.equal(arrow.getAttribute('data-open'), '', 'the arrow is marked open');
  assert.equal(watching.length, 1);
  assert.deepEqual(watching[0].on, [menu, card], 'the menu and the card are watched');

  boxAt(arrow, { left: 1188, top: 664.5, bottom: 692.5 });
  watching[0].fn();
  assert.equal(menu.style.top, '694.5px', 'the card grew over it: the menu follows the arrow');
  boxAt(arrow, { left: 1188, top: 800, bottom: 828 });
  watching[0].fn();
  assert.equal(Number.parseFloat(menu.style.top) + CHECKED, 814, 'no room left under it: the checked row level with the arrow');

  fire(menu, 'keydown', { key: 'Escape' });
  assert.deepEqual([closed, watching[0].off, arrow.getAttribute('data-open'), doc.body.children.length], [1, true, null, 0], 'closed: no longer watched, nor marked open');
  const was = menu.style.top;
  boxAt(arrow, ARROW);
  watching[0].fn();
  assert.equal(menu.style.top, was, 'a late change of size moves nothing');

  const plain = page(VIEW);
  const place = boxAt(fakeEl('span'), { ...PLACE, width: 139 });
  RC.openPlaceMenu({ doc: plain.doc, el: plain.el, anchor: place, places: PLACES, place: 'localSettings', tips: {}, onPick() {}, onClose() {} });
  const m2 = plain.doc.body.children[0].children[0];
  assert.deepEqual([m2.style.left, m2.style.top], [`${PLACE.left}px`, `${PLACE.bottom + 2}px`], 'without a ResizeObserver it is put once, under the place');
  RC.closePlaceMenu();
});

test('the page opens the menu from the arrow under the arrow, and from the place under the span of its words, inside the request\'s card', () => {
  const doc = fakeDocument();
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const opened = [];
  const PLACE_KEYS = 'Left or Right arrow changes where this is saved';
  const putGrant = new Function('el', 'document', 'RC', 'openPlaces', 'PLACE_KEYS', 'NB', `${slice('  function putGrant(entry, grant) {', '  const PLACE_KEYS')}\nreturn putGrant;`)(
    el, doc, RC, (entry, anchor) => opened.push(anchor), PLACE_KEYS, null);
  const COMMAND = M.permissionOf({ tool_name: 'Bash', input: { command: 'touch t1.txt' }, permission_suggestions: [
    { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'touch t1.txt' }], behavior: 'allow', destination: 'localSettings' },
  ] });
  const entry = { decide: [el('button'), el('button'), el('button')], places: P.grantPlaces(COMMAND) };
  putGrant(entry, P.allowLabel(COMMAND, 'Claude Code', 'localSettings'));
  const second = entry.decide[1];
  const more = second.querySelector('.perm-more');
  const words = second.querySelector('.perm-place-at');
  const place = second.querySelector('.perm-place');
  assert.ok(!!words && words.tagName === 'SPAN' && words.children.length === 1 && words.children[0] === place, "the place's words in a span of their own");
  const fromArrow = fire(more, 'click');
  const fromPlace = fire(place, 'click');
  assert.deepEqual(opened, [more, words], 'the arrow opens it under itself, the place under its span');
  assert.ok(fromArrow.stopped && fromPlace.stopped, 'neither click reaches the answer');

  const single = { decide: [el('button'), el('button'), el('button')], places: ['session'] };
  putGrant(single, P.allowLabel(COMMAND, 'Claude Code', 'session'));
  assert.equal(single.decide[1].querySelector('.perm-place-at'), null, 'a place that cannot be changed is not wrapped');

  assert.match(slice('  function openPlaces(entry, anchor) {', "  /* The answer Claude Code's card lights"), /RC\.openPlaceMenu\(\{ doc: document, el, anchor, card: entry\.el,/,
    'the card the menu is put by is the request\'s own');
});

test('while the menu is open, the arrow is lit as under the pointer, whichever opened it, and the place underlined solid when it opened it', () => {
  assert.ok(at('claude-place-menu.css') > at('claude-look.css') && at('claude-look.css') >= 0, 'the sheet is loaded after claude-look.css');
  const text = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (head) => {
    const i = text.indexOf(head);
    assert.ok(i >= 0, `the sheet has ${head}`);
    return text.slice(text.indexOf('{', i) + 1, text.indexOf('}', i)).trim();
  };
  const CARD = 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-actions > button[data-decision]';
  const lit = rule(`${CARD} > .perm-more[data-open],\n${CARD}:has(.perm-place-at[data-open]) > .perm-more {`);
  const hover = /> \.perm-more:hover[^{]*\{([^}]*)\}/.exec(LOOK.replace(/\/\*[\s\S]*?\*\//g, ''));
  assert.ok(!!hover, 'claude-look.css lights the arrow under the pointer');
  const bg = (decl) => (/background:\s*([^;]+);/.exec(decl) || [])[1];
  assert.equal(bg(lit), 'color-mix(in srgb, currentColor 12%, transparent)');
  assert.equal(bg(lit), bg(hover[1]), 'the same fill as under the pointer');
  assert.equal(rule('body:not([data-agent="Codex"]) .perm-actions button .perm-place-at[data-open] > .perm-place {'), 'text-decoration-style: solid;');
  const heads = text.split('{').slice(0, -1).map((h) => h.split('}').pop().trim()).flatMap((h) => h.split(/,\n/).map((s) => s.trim()));
  assert.deepEqual(heads.filter((h) => !h.startsWith('body:not([data-agent="Codex"])')), [], 'no rule reaches a Codex page');
});
