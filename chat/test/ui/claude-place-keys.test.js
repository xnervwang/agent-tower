// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The menu of places once the keys move its focus, as the Claude Code panel's new look draws it, on a Claude Code or
 * OpenCode page (media/claude-look.css, media/claude-request-card.js rovePlaceMenu). A key that moves the focus, or the
 * focus coming into the menu from the keys, marks the menu data-roving="keys": the row with the focus is then on the
 * faint fill, framed by a 1px line of the accent 2px inside its edge (2px wide in a high contrast theme) in place of its
 * ring, and the row under the pointer is not filled. When the pointer leaves the menu it stays marked "keys" while the
 * focus in it is one the keys put there.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { rulesOf, of: ofRules, specificity, compare } = require('./css-rules');
const { fakeEl, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const RULES = rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8'));
const CHAT_RULES = rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'));
const of = (selector, rules = RULES) => ofRules(rules, selector);
/* The place in the sheet of the last rule for `selector`, -1 for none. */
const at = (selector) => RULES.map((r) => r.selector).lastIndexOf(selector);
/* Whether the rule for `x` wins over the rule for `y` on an element both match. */
const beats = (x, y) => {
  const c = compare(specificity(x), specificity(y));
  return c > 0 || (c === 0 && at(x) > at(y));
};

const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const ITEM = '.cc-place-item';
const KEYS = '.cc-place-menu[data-roving="keys"]';
const POINTER = '.cc-place-menu[data-roving="pointer"]';
const ROVING = '.cc-place-menu[data-roving]';

test('the menu of places: the row the keys put the focus on is framed by a 1px line of the accent 2px inside its edge, without its ring', () => {
  for (const s of [`${P} ${ITEM}:focus-visible`, `${P} ${KEYS} ${ITEM}:focus`, `${P} ${POINTER} ${ITEM}:hover`, `${HC} ${ITEM}:focus-visible`, `${HC} ${KEYS} ${ITEM}:focus`]) {
    assert.ok(at(s) >= 0, `${s}: in the sheet`);
  }
  const keyed = of(`${P} ${ITEM}:focus-visible`);
  assert.deepEqual([keyed.outline, keyed['outline-offset'], keyed['box-shadow']], ['1px solid var(--at-accent)', '-2px', 'none']);
  const focus = of(`${P} ${ITEM}:focus`);
  assert.deepEqual([focus.outline, focus['box-shadow']], ['none', 'inset 0 0 0 1px var(--at-accent)'], 'the row the pointer or a click put the focus on keeps its ring and no line');
  assert.ok(beats(`${P} ${ITEM}:focus-visible`, `${P} ${ITEM}:focus`), 'the line and the lost ring win over the ring of the row with the focus');
  assert.ok(beats(`${P} ${ITEM}:focus-visible`, 'button:focus-visible'), 'over the page\'s own line round a button too');
  assert.ok(beats(`${P} ${ITEM}:focus-visible`, '.cc-place-item:focus'));
  assert.equal(of(`${HC} ${ITEM}:focus-visible`)['outline-width'], '2px', 'the line 2px wide in a high contrast theme');
  assert.ok(beats(`${HC} ${ITEM}:focus-visible`, `${P} ${ITEM}:focus-visible`));
  assert.ok(beats(`${HC} ${ITEM}:hover:not(:focus-visible)`, `${P} ${ITEM}:focus-visible`) && /:not\(:focus-visible\)$/.test(`${HC} ${ITEM}:hover:not(:focus-visible)`),
    'the dashed line under the pointer only on a row the keys did not put the focus on');
});

test('the accent the line is drawn in is the panel\'s theme accent, the focus colour in a high contrast theme', () => {
  assert.equal(of(':root', CHAT_RULES)['--at-accent'], 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.64, l, 0.8) a b / var(--at-accent-alpha))');
  assert.equal(of('body.vscode-light', CHAT_RULES)['--at-accent'], 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.4, l, 0.56) a b / var(--at-accent-alpha))');
  assert.equal(of('body.vscode-high-contrast', CHAT_RULES)['--at-accent'], 'var(--vscode-focusBorder)');
});

test('the menu of places marked "keys": the row with the focus on the faint fill, the row under the pointer not', () => {
  assert.equal(of(`${P} ${KEYS} ${ITEM}:focus`).background, 'var(--at-fill)');
  assert.ok(beats(`${P} ${KEYS} ${ITEM}:focus`, `${P} ${ROVING} ${ITEM}:focus`), 'over the fill a marked menu takes from the row with the focus');
  assert.deepEqual(of(`${P} ${ROVING} ${ITEM}:focus`), { background: 'transparent', 'box-shadow': 'none' }, 'and without its ring in either mark');
  assert.equal(of(`${P} ${POINTER} ${ITEM}:hover`).background, 'var(--at-fill)', 'the row under the pointer filled only while the menu is marked "pointer"');
  assert.ok(beats(`${P} ${POINTER} ${ITEM}:hover`, `${P} ${ROVING} ${ITEM}:focus`));
  assert.equal(RULES.filter((r) => r.selector.includes(`${ROVING} ${ITEM}:hover`)).length, 0, 'no rule fills the row under the pointer while the menu is marked "keys"');
  assert.equal(of(`${P} ${ITEM}:hover`).background, 'transparent');
  assert.equal(of(`${HC} ${KEYS} ${ITEM}:focus`).background, 'var(--vscode-list-hoverBackground)', 'the list\'s hover fill in a high contrast theme, where the faint fill is none');
  assert.equal(of('body.vscode-high-contrast', CHAT_RULES)['--at-fill'], 'transparent');
  assert.ok(beats(`${HC} ${KEYS} ${ITEM}:focus`, `${P} ${ROVING} ${ITEM}:focus`) && beats(`${HC} ${POINTER} ${ITEM}:hover`, `${P} ${ROVING} ${ITEM}:focus`));
  for (const r of RULES.filter((x) => /cc-place-(item|menu)/.test(x.selector))) {
    assert.ok(/^body[.\w-]*:not\(\[data-agent="Codex"\]\) /.test(r.selector), `${r.selector}: not for a Codex page`);
  }
});

/* A page whose focus follows .focus(), the focus coming into each element over it, and the menu of places opened in
   it with the second of four rows checked. `keyboard` says whether the last thing the user did was press a key, and so
   whether the focus is one the keys put there. */
function opened({ keyboard = false } = {}) {
  const doc = fakeDocument();
  doc.activeElement = null;
  doc.defaultView = { innerWidth: 1242, innerHeight: 899 };
  const page = { keyboard, under: null };
  const el = (tag, cls, text) => {
    const e = fakeEl(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    e.focus = () => { doc.activeElement = e; for (let x = e.parent; x; x = x.parent) fire(x, 'focusin', { target: e }); };
    e.matches = (s) => (s === ':hover' && e === page.under) || (s === ':focus-visible' && page.keyboard && e === doc.activeElement);
    return e;
  };
  const anchor = fakeEl('span');
  RC.openPlaceMenu({ doc, el, anchor, places: ['localSettings', 'userSettings', 'projectSettings', 'session'], place: 'localSettings', tips: {}, onPick() {}, onClose() {} });
  const menu = doc.body.children[0].children[0];
  /* A key pressed in the menu, as the page gets it. */
  const press = (key) => { page.keyboard = true; return fire(menu, 'keydown', { key }); };
  return { doc, menu, items: menu.children, page, press };
}

test('opened with a click, the menu is not marked; a key that moves the focus marks it "keys", from no mark or from "pointer"', () => {
  const { doc, menu, items, page, press } = opened();
  assert.equal(doc.activeElement, items[1], 'the focus on the checked row');
  assert.equal(menu.getAttribute('data-roving'), null, 'a click put the focus there: not marked');
  press('ArrowDown');
  assert.equal(doc.activeElement, items[2]);
  assert.equal(menu.getAttribute('data-roving'), 'keys');
  fire(menu, 'pointermove');
  assert.equal(menu.getAttribute('data-roving'), 'pointer', 'the pointer moving over the menu marks it "pointer" again');
  page.under = items[0];
  press('ArrowDown');
  assert.equal(doc.activeElement, items[1], 'a key moves the focus on from the row under the pointer');
  assert.equal(menu.getAttribute('data-roving'), 'keys');
  page.under = null;
  press('End');
  assert.equal(doc.activeElement, items[3], 'and on from the focus while it is marked "keys"');
  assert.equal(menu.getAttribute('data-roving'), 'keys');
});

test('when the pointer leaves the menu it stays marked "keys" while the keys put its focus there, and is unmarked otherwise', () => {
  const clicked = opened();
  fire(clicked.menu, 'pointermove');
  fire(clicked.menu, 'pointerleave');
  assert.equal(clicked.menu.getAttribute('data-roving'), null, 'the focus a click put there: unmarked');

  const keyed = opened();
  keyed.press('ArrowUp');
  assert.equal(keyed.doc.activeElement, keyed.items[0]);
  fire(keyed.menu, 'pointermove');
  assert.equal(keyed.menu.getAttribute('data-roving'), 'pointer');
  fire(keyed.menu, 'pointerleave');
  assert.equal(keyed.menu.getAttribute('data-roving'), 'keys', 'the focus the keys put there: marked "keys" again');
  assert.equal(keyed.doc.activeElement, keyed.items[0], 'the pointer moves no focus');
});

test('the focus coming into the menu from the keys marks it "keys" as it opens; one from a click does not', () => {
  const fromKeys = opened({ keyboard: true });
  assert.equal(fromKeys.doc.activeElement, fromKeys.items[1]);
  assert.equal(fromKeys.menu.getAttribute('data-roving'), 'keys');
  const fromClick = opened({ keyboard: false });
  assert.equal(fromClick.menu.getAttribute('data-roving'), null);
  fire(fromClick.menu, 'focusin', { target: fromClick.items[1] });
  assert.equal(fromClick.menu.getAttribute('data-roving'), null);
});

test('a key that moves nothing leaves the mark and the focus as they were', () => {
  const { doc, menu, items, press } = opened();
  fire(menu, 'pointermove');
  for (const key of ['x', 'ArrowLeft', 'Shift']) press(key);
  assert.equal(menu.getAttribute('data-roving'), 'pointer');
  assert.equal(doc.activeElement, items[1]);
  const quiet = opened();
  quiet.press('x');
  assert.equal(quiet.menu.getAttribute('data-roving'), null);
});
