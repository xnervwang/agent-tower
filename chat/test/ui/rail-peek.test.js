// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail of a narrow Claude Code or OpenCode page drawn while it is in use (media/rail-peek.js): a page 400px wide
 * or narrower (RAIL_NARROW) keeps no room for the rail (claude-row-look.css), so the rail stands over the right end of
 * the log's words and shows only while rail-peek is on it: as the log is scrolled by the wheel or by a key that moves through it
 * while the focus is in no text field, and for a moment after; and while the pointer is over the log's scrollbar or the
 * rail's place, and for a moment after it leaves. On a wider page, and while the rail is hidden for want of messages,
 * nothing is put on it. The page loads the script before chat.js, which makes one on a Claude Code or OpenCode page
 * only. The window step rail-clear reads the rail of a page about 300px wide at rest and after a turn of the wheel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RailPeek = require('../../media/rail-peek.js');
const { SCRIPTS } = require('../../src/ui/page-files');
const CHAT_JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

function classes() {
  const set = new Set();
  return { contains: (c) => set.has(c), add: (c) => set.add(c), remove: (c) => set.delete(c), has: () => set.size > 0 };
}
/* Stand-ins of a page `narrow` or not: the log 300 wide and 600 high with a 10px scrollbar, the rail 27 by 166 at its
   right, timers run by hand, frames at once. */
function page({ narrow = true } = {}) {
  const on = new Map();
  const listen = (target) => (type, f) => { on.set(`${target}:${type}`, f); };
  const timers = [];
  const rail = { hidden: false, classList: classes(), getBoundingClientRect: () => ({ left: 263, right: 290, top: 217, bottom: 383, width: 27, height: 166 }) };
  const log = { offsetWidth: 300, clientWidth: 290, getBoundingClientRect: () => ({ left: 0, right: 300, top: 0, bottom: 600 }), addEventListener: listen('log') };
  const doc = { addEventListener: listen('doc'), documentElement: { addEventListener: listen('root') } };
  const win = { matchMedia: (q) => ({ matches: narrow && q === RailPeek.RAIL_NARROW }) };
  const peek = RailPeek.create({ rail, log, doc, win, ms: 100, later: (f, t) => { const h = { f, t, done: false }; timers.push(h); return h; }, cancel: (h) => { h.done = true; }, frame: (f) => f() });
  const fire = (key, e = {}) => on.get(key)(e);
  const tick = () => { for (const h of timers.splice(0)) if (!h.done) h.f(); };
  return { rail, peek, fire, tick, shown: () => rail.classList.contains('rail-peek') };
}

test('the pages it works on are the sheet\'s narrow ones', () => {
  assert.equal(RailPeek.RAIL_NARROW, '(max-width: 400px)');
  const sheet = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');
  assert.ok(sheet.includes(`@media ${RailPeek.RAIL_NARROW} {`), 'claude-row-look.css keeps no room for the rail on the same pages');
});

test('a turn of the wheel over the log shows the rail, and it goes a moment after', () => {
  const p = page();
  assert.equal(p.shown(), false, 'at rest');
  p.fire('log:wheel');
  assert.equal(p.shown(), true, 'shown at once');
  p.tick();
  assert.equal(p.shown(), false, 'gone once the moment is over');
});

test('a key that moves through the log shows it, but not one typed into a text field, nor one held with Ctrl, Alt or Cmd', () => {
  for (const key of ['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' ', ',', '.']) {
    const p = page();
    p.fire('doc:keydown', { key, target: { tagName: 'MAIN' } });
    assert.equal(p.shown(), true, key);
  }
  for (const target of [{ tagName: 'TEXTAREA' }, { tagName: 'INPUT' }, { tagName: 'DIV', isContentEditable: true }]) {
    const p = page();
    p.fire('doc:keydown', { key: 'PageDown', target });
    assert.equal(p.shown(), false, target.tagName);
  }
  for (const mod of ['ctrlKey', 'altKey', 'metaKey']) {
    const p = page();
    p.fire('doc:keydown', { key: 'End', target: { tagName: 'MAIN' }, [mod]: true });
    assert.equal(p.shown(), false, mod);
  }
  const p = page();
  p.fire('doc:keydown', { key: 'a', target: { tagName: 'MAIN' } });
  assert.equal(p.shown(), false, 'a letter');
});

test('the pointer over the scrollbar or the rail\'s place shows it while it is there, and it goes a moment after the pointer leaves', () => {
  const p = page();
  p.fire('doc:pointermove', { clientX: 150, clientY: 300 });
  assert.equal(p.shown(), false, 'over the words of the log');
  p.fire('doc:pointermove', { clientX: 295, clientY: 40 });
  assert.equal(p.shown(), true, 'over the scrollbar, high above the rail');
  p.tick();
  assert.equal(p.shown(), true, 'still there');
  p.fire('doc:pointermove', { clientX: 270, clientY: 300 });
  p.tick();
  assert.equal(p.shown(), true, 'over the rail');
  p.fire('doc:pointermove', { clientX: 150, clientY: 300 });
  assert.equal(p.shown(), true, 'a moment after it leaves');
  p.tick();
  assert.equal(p.shown(), false, 'then gone');
  p.fire('doc:pointermove', { clientX: 261, clientY: 216 });
  assert.equal(p.shown(), true, `within ${RailPeek.PAD}px of the rail`);
  p.fire('root:mouseleave');
  p.tick();
  assert.equal(p.shown(), false, 'gone once the pointer has left the page');
});

test('on a wider page, or with the rail hidden for want of messages, nothing is put on it', () => {
  const wide = page({ narrow: false });
  wide.fire('log:wheel');
  wide.fire('doc:keydown', { key: 'End', target: { tagName: 'MAIN' } });
  wide.fire('doc:pointermove', { clientX: 270, clientY: 300 });
  assert.equal(wide.shown(), false);
  const none = page();
  none.rail.hidden = true;
  none.fire('log:wheel');
  none.fire('doc:pointermove', { clientX: 270, clientY: 300 });
  assert.equal(none.shown(), false);
});

test('where the pointer is counts as over the rail\'s place', () => {
  const log = { left: 0, right: 300, top: 0, bottom: 600 };
  const rail = { left: 263, right: 290, top: 217, bottom: 383, width: 27, height: 166 };
  assert.equal(RailPeek.inBand(291, 10, log, 10, rail), true, 'the scrollbar');
  assert.equal(RailPeek.inBand(289, 10, log, 10, rail), false, 'beside the scrollbar, above the rail');
  assert.equal(RailPeek.inBand(270, 300, log, 10, rail), true, 'the rail');
  assert.equal(RailPeek.inBand(258, 300, log, 10, rail), false, `more than ${RailPeek.PAD}px left of it`);
  assert.equal(RailPeek.inBand(270, 300, log, 10, null), false, 'no rail laid out');
  assert.equal(RailPeek.inBand(295, 10, log, 0, null), false, 'no scrollbar');
});

test('a Claude Code or OpenCode page makes one, a Codex page none, and the page loads the script before chat.js', () => {
  assert.match(CHAT_JS, /\n {2}if \(!CT && AGENT !== 'Codex' && window\.RailPeek\) window\.RailPeek\.create\(\{ rail, log \}\);\n/);
  const at = (f) => SCRIPTS.findIndex((e) => e[0] === 'media' && e[1] === f);
  assert.ok(at('rail-peek.js') >= 0 && at('rail-peek.js') < at('chat.js'));
});
