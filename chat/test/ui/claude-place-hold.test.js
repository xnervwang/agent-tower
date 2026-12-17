// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The height Claude Code's second answer keeps once its menu of places has been opened (media/chat.js openPlaces), as
 * on the Claude Code panel's new look: each opening, from the arrow or from the place, sets the answer's min-height to
 * its height at that moment, before the menu is put under it, and nothing takes it off again, so that a shorter place
 * picked or a wider page leaves the answer as high as it was and what is under it where it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const M = require('../../../src/engines/claude/mapper');
const { fakeEl, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The source of the page from `from` up to `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}

const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/* The page's openPlaces, with `RC` standing for the menu's file (null for a page without it) and `turnPlace` for the
   page's own, on a page that has the focus. */
function openPlacesOver(RC, turnPlace) {
  const doc = fakeDocument();
  doc.hasFocus = () => true;
  return new Function('RC', 'document', 'el', 'P', 'turnPlace', `${slice('  function openPlaces(entry, anchor) {', "  /* The answer Claude Code's card lights")}\nreturn openPlaces;`)(
    RC, doc, el, { PLACE_TIPS: {} }, turnPlace);
}
/* A menu's file that records each menu it is asked for, with the second answer's min-height at that moment. */
function menus(entryOf) {
  const opened = [];
  return { opened, RC: { openPlaceMenu(o) { opened.push({ ...o, min: entryOf().decide[1].style.minHeight }); return { close() {} }; } } };
}

const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];
/* An open request whose three answers are `heights` px high. */
function request(heights) {
  const decide = heights.map((h) => Object.assign(el('button'), { offsetHeight: h }));
  return { item: { requestId: 'req-hold-1' }, decide, places: PLACES, place: 'localSettings', el: el('div') };
}

test('opening the menu of places sets the second answer\'s min-height to its height then, before the menu is put under it', () => {
  const entry = request([28, 64, 28]);
  const { opened, RC } = menus(() => entry);
  const open = openPlacesOver(RC, () => {});
  assert.ok(!entry.decide[1].style.minHeight, 'nothing is held before the menu is opened');
  open(entry, el('span'));
  assert.equal(entry.decide[1].style.minHeight, '64px', 'held at the height it had when the menu was opened');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].min, '64px', 'already held when the menu is put under what opened it');
  assert.ok(!entry.decide[0].style.minHeight && !entry.decide[2].style.minHeight, 'Yes and No are left as they are');
});

test('the height stays held once a shorter place is picked and the menu closed, and each opening takes the height of that moment', () => {
  const entry = request([28, 64, 28]);
  const { opened, RC } = menus(() => entry);
  const open = openPlacesOver(RC, (e, step, to) => { e.place = to; });
  open(entry, el('span'));
  opened[0].onPick('session');
  opened[0].onClose();
  assert.equal(entry.place, 'session', 'the shorter place is picked');
  assert.equal(entry.decide[1].style.minHeight, '64px', 'picking it and closing the menu leave the height held');
  /* Its words now take fewer lines, the answer held at 64px: opened again, it stays at that. */
  open(entry, el('span'));
  assert.equal(entry.decide[1].style.minHeight, '64px', 'opened again, it keeps the height it is held at');
  entry.decide[1].offsetHeight = 82;
  open(entry, el('span'));
  assert.equal(entry.decide[1].style.minHeight, '82px', 'grown taller since, on a narrower page, the next opening holds that height');
});

test('a request answered, or being answered, neither opens the menu nor holds the height; without the menu\'s file a click still holds it', () => {
  for (const [what, change] of [['answered', (e) => { e.item.decision = 'allowOnce'; }], ['being answered', (e) => { e.sent = true; }]]) {
    const entry = request([28, 64, 28]);
    const { opened, RC } = menus(() => entry);
    change(entry);
    openPlacesOver(RC, () => {})(entry, el('span'));
    assert.ok(!entry.decide[1].style.minHeight, `${what}: not held`);
    assert.equal(opened.length, 0, `${what}: no menu`);
  }
  const entry = request([28, 46, 28]);
  const turned = [];
  openPlacesOver(null, (e, step) => turned.push({ step, min: e.decide[1].style.minHeight }))(entry, el('span'));
  assert.deepEqual(turned, [{ step: 1, min: '46px' }], 'held, then turned to the next place');
});

test('a click on the arrow or on the place of the second answer holds its height through the page\'s own wiring', () => {
  let entry = null;
  const { opened, RC } = menus(() => entry);
  const openPlaces = openPlacesOver(RC, () => {});
  /* Without the name's places to wrap (NB), which this fake document cannot make. */
  const putGrant = new Function('el', 'document', 'RC', 'openPlaces', 'PLACE_KEYS', 'NB', `${slice('  function putGrant(entry, grant) {', '  const PLACE_KEYS')}\nreturn putGrant;`)(
    el, fakeDocument(), RC, openPlaces, 'Left or Right arrow changes where this is saved', null);
  const COMMAND = M.permissionOf({ tool_name: 'Bash', input: { command: 'touch hold.txt' }, permission_suggestions: [
    { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'touch hold.txt' }], behavior: 'allow', destination: 'localSettings' },
  ] });
  for (const from of ['.perm-more', '.perm-place']) {
    entry = { item: { requestId: 'req-hold-2' }, decide: [el('button'), el('button'), el('button')], places: P.grantPlaces(COMMAND), place: 'localSettings', el: el('div') };
    entry.decide[1].offsetHeight = 64;
    putGrant(entry, P.allowLabel(COMMAND, 'Claude Code', 'localSettings'));
    fire(entry.decide[1].querySelector(from), 'click');
    assert.equal(entry.decide[1].style.minHeight, '64px', `a click on ${from} holds the second answer's height`);
  }
  assert.equal(opened.length, 2, 'each click opened the menu');
});

test('the answers are sized border-box, so the height held is the height the answer had, its padding included', () => {
  const text = CHAT_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const i = text.indexOf('.perm-actions button, .q-option {');
  assert.ok(i >= 0, 'chat.css styles the answers');
  assert.match(text.slice(i, text.indexOf('}', i)), /box-sizing:\s*border-box;/);
});
