// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Dismiss menu of the row of a reply Codex holds back for a safety check (media/codex-composer.js), as Codex's
 * dropdown behaves: open, it stands in the page's body, under Dismiss with their right edges together, or over it when
 * there is no room under it, so the log, which clips a row it skips painting to the row's box, never cuts it; pressing
 * outside it or moving the focus out of it puts it away and leaves the focus where it went; Esc puts it away before the
 * page hears the key and gives the focus back to Dismiss, as choosing does; Dismiss opened from the keyboard focuses
 * the first option, and Up and Down move between them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CX = require('../../media/codex-composer.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-composer.css'), 'utf8');

/* Listeners kept by type, each with whether it is for the capture phase, on the page's window and document. */
function target(extra) {
  return Object.assign({
    listeners: {},
    addEventListener(t, fn, capture) { (this.listeners[t] = this.listeners[t] || []).push({ fn, capture: capture === true || !!(capture && capture.capture) }); },
    removeEventListener(t, fn, capture) {
      const c = capture === true || !!(capture && capture.capture);
      this.listeners[t] = (this.listeners[t] || []).filter((l) => !(l.fn === fn && l.capture === c));
    },
    count() { return Object.values(this.listeners).reduce((n, l) => n + l.length, 0); },
  }, extra);
}
/* An event of `type` at `at`, through the window's and then the document's listeners in the capture phase, as a
   browser runs them; one stopped or with its default prevented says so. */
function fire(type, at, more = {}) {
  const e = { type, target: at, defaultPrevented: false, stopped: false, ...more,
    preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, stopPropagation() { this.stopped = true; } };
  for (const t of [WIN, DOC]) {
    for (const l of [...(t.listeners[type] || [])]) { if (l.capture && !e.stopped) l.fn(e); }
    if (e.stopped) break;
  }
  return e;
}

function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    type: '', _text: '', style: {}, focused: 0, rect: null, offsetWidth: 0, offsetHeight: 0,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get isConnected() { let p = this; while (p.parent) p = p.parent; return p === BODY; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); },
    /* A click from the pointer has a detail of 1; one from Enter or Space on a button, 0. */
    click(detail = 1) { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, detail, preventDefault() {}, stopPropagation() {} }); },
    key(key) {
      const e = { key, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
      for (let p = this; p; p = p.parent) for (const fn of p.listeners.keydown || []) fn(e);
      return e;
    },
    /* focus() fires the document's focusin listeners, as a browser does. */
    focus() { this.focused++; DOC.activeElement = this; fire('focusin', this); },
    getBoundingClientRect() { return this.rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
    contains(x) { for (let p = x; p; p = p.parent) if (p === this) return true; return false; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
  return e;
}
const BODY = fakeEl('body');
const DOC = target({ body: BODY, activeElement: null, createElement: (tag) => fakeEl(tag) });
const WIN = target({ innerWidth: 800, innerHeight: 600 });
global.document = DOC;
global.window = WIN;
global.self = global;
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byText = (root, t) => root.find((c) => c._text === t);
const byClass = (root, c) => root.find((x) => x.classList.contains(c));

const HELD = { id: 'buffering:turn-7', kind: 'other', otherKind: 'model/safetyBuffering/updated', turn: 't7', at: 1, state: 'running',
  title: 'Giving this request a little extra thought', text: "If you'd rather not wait, retry with a faster model.",
  detail: JSON.stringify({ model: 'gpt-test', reasons: [], useCases: [], fasterModel: 'gpt-quick' }) };

/* The held reply's row in the log, its Dismiss at 500 to 580 across and 300 to 324 down in an 800 by 600 window, and
   its menu 160 by 90; the window's and the document's listeners as they were before it. */
function heldRow() {
  const posted = [];
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  BODY.replaceChildren(dock);
  const log = el('div', 'log');
  BODY.append(log);
  const api = { postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} };
  self.CodexMcpReauth = { create: () => ({ onMessage: () => false, toast() {} }) };
  const part = CX.create({ api, input: el('textarea'), dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {} });
  delete self.CodexMcpReauth;
  part.onMessage({ type: 'codexBuffering', retry: true, off: false });
  const entry = {};
  part.createOther(entry, HELD);
  log.append(entry.el);
  const dismiss = byText(entry.el, 'Dismiss');
  dismiss.rect = { left: 500, top: 300, right: 580, bottom: 324, width: 80, height: 24 };
  const menu = byClass(entry.el, 'cx-pop-menu');
  menu.offsetWidth = 160;
  menu.offsetHeight = 90;
  const outside = el('button', 'other');
  log.append(outside);
  return { part, entry, dismiss, menu, outside, posted, before: WIN.count() + DOC.count() };
}

test('open, Dismiss\'s menu stands in the page\'s body under Dismiss, their right edges together, and back in its row once shut', () => {
  const { entry, dismiss, menu, before } = heldRow();
  assert.equal(menu.hidden, true);
  dismiss.click();
  assert.equal(menu.hidden, false);
  assert.equal(dismiss.getAttribute('aria-expanded'), 'true');
  assert.equal(menu.parent, BODY, 'in the page\'s body, out of the row the log clips');
  assert.equal(entry.el.contains(menu), false);
  assert.equal(menu.style.top, '328px', '4px under Dismiss');
  assert.equal(menu.style.left, '420px', 'its right edge at Dismiss\'s');
  dismiss.click();
  assert.equal(menu.hidden, true, 'Dismiss shuts it again');
  assert.equal(dismiss.getAttribute('aria-expanded'), 'false');
  assert.equal(entry.el.contains(menu), true, 'back in its row');
  assert.equal(WIN.count() + DOC.count(), before, 'what it listened to while open is let go');
});

test('the menu stands over Dismiss with no room under it, and inside the window', () => {
  assert.deepEqual(CX.bufferingMenuAt({ left: 500, top: 300, right: 580, bottom: 324 }, 160, 90, { width: 800, height: 600 }), { side: 'bottom', top: 328, left: 420 });
  assert.deepEqual(CX.bufferingMenuAt({ left: 500, top: 520, right: 580, bottom: 544 }, 160, 90, { width: 800, height: 600 }), { side: 'top', top: 426, left: 420 }, 'over it');
  assert.deepEqual(CX.bufferingMenuAt({ left: 10, top: 300, right: 90, bottom: 324 }, 160, 90, { width: 800, height: 600 }), { side: 'bottom', top: 328, left: 6 }, '6px in from the window\'s left');
  assert.deepEqual(CX.bufferingMenuAt({ left: 500, top: 40, right: 580, bottom: 64 }, 160, 90, { width: 800, height: 120 }).side, 'bottom', 'with room on neither side, the side with more');
  assert.match(CSS, /\.cx-pop-menu \{[^}]*position: fixed;/, 'placed in the window, not in its row');
  assert.doesNotMatch(CSS, /\.cx-pop-menu \{[^}]*bottom: calc\(100% \+ 4px\)/, 'no longer over the row\'s top edge');
});

test('pressing outside the menu shuts it and leaves the focus where it went; pressing in it or on Dismiss does not', () => {
  const { dismiss, menu, outside } = heldRow();
  dismiss.click();
  fire('pointerdown', byText(menu, 'This time'));
  assert.equal(menu.hidden, false, 'not a press on one of its options');
  fire('pointerdown', dismiss);
  assert.equal(menu.hidden, false, 'nor on Dismiss, whose click shuts it');
  const focused = dismiss.focused;
  fire('pointerdown', outside);
  assert.equal(menu.hidden, true, 'a press elsewhere on the page');
  assert.equal(dismiss.getAttribute('aria-expanded'), 'false');
  assert.equal(dismiss.focused, focused, 'the focus is not taken back to Dismiss');
});

test('Esc shuts the menu before the page hears it and gives the focus back to Dismiss', () => {
  const { dismiss, menu } = heldRow();
  let pageHeard = 0;
  const page = () => { pageHeard++; };
  DOC.addEventListener('keydown', page, true);
  dismiss.click();
  const e = fire('keydown', BODY, { key: 'Escape' });
  assert.equal(menu.hidden, true);
  assert.equal(e.defaultPrevented, true);
  assert.equal(pageHeard, 0, 'the page does not take it to stop the turn');
  assert.equal(DOC.activeElement, dismiss, 'the focus is back on Dismiss');
  fire('keydown', BODY, { key: 'Escape' });
  assert.equal(pageHeard, 1, 'once it is shut, Esc is the page\'s again');
  DOC.removeEventListener('keydown', page, true);
});

test('the focus moving out of the menu and Dismiss shuts it', () => {
  const { dismiss, menu, outside } = heldRow();
  dismiss.click();
  dismiss.focus();
  byText(menu, 'This time').focus();
  assert.equal(menu.hidden, false, 'not while it is on Dismiss or an option');
  outside.focus();
  assert.equal(menu.hidden, true);
  assert.equal(DOC.activeElement, outside, 'the focus stays where it went');
});

test('choosing an option or the row going away shuts the menu, an option giving the focus back to Dismiss', () => {
  const first = heldRow();
  first.dismiss.click();
  first.posted.length = 0;
  byText(first.menu, 'Don’t show again').click();
  assert.deepEqual(first.posted, [{ type: 'codexBufferingOff' }]);
  assert.equal(first.menu.hidden, true);
  assert.equal(first.entry.el.contains(first.menu), true);
  assert.equal(DOC.activeElement, first.dismiss);
  assert.equal(WIN.count() + DOC.count(), first.before);
  const second = heldRow();
  second.dismiss.click();
  second.part.fillOther(second.entry, { ...HELD, state: 'done' });
  assert.equal(second.entry.el.hidden, true, 'the turn is over');
  assert.equal(second.menu.hidden, true, 'and the menu goes with its row');
  assert.equal(BODY.contains(second.menu) && !second.entry.el.contains(second.menu), false, 'not left standing in the page');
  assert.equal(WIN.count() + DOC.count(), second.before);
  const third = heldRow();
  third.dismiss.click();
  third.entry.el.remove();
  fire('scroll', BODY);
  assert.equal(third.menu.hidden, true, 'its row taken out of the log as the log is drawn again, the next scroll puts it away');
  assert.equal(BODY.contains(third.menu), false);
  assert.equal(WIN.count() + DOC.count(), third.before);
});

test('Dismiss opened from the keyboard focuses the first option; Up and Down move between them, Tab stays in the menu', () => {
  const { dismiss, menu } = heldRow();
  dismiss.click(0);
  const thisTime = byText(menu, 'This time');
  const never = byText(menu, 'Don’t show again');
  assert.equal(DOC.activeElement, thisTime);
  assert.equal(thisTime.key('ArrowDown').defaultPrevented, true);
  assert.equal(DOC.activeElement, never);
  never.key('ArrowDown');
  assert.equal(DOC.activeElement, never, 'the last stays focused, as Codex\'s menu does not loop');
  never.key('ArrowUp');
  assert.equal(DOC.activeElement, thisTime);
  assert.equal(thisTime.key('Tab').defaultPrevented, true);
  assert.equal(menu.hidden, false);
  const pointer = heldRow();
  pointer.dismiss.focus();
  pointer.dismiss.click();
  assert.equal(DOC.activeElement, pointer.dismiss, 'opened with the pointer, the focus stays on Dismiss');
  pointer.dismiss.key('ArrowDown');
  assert.equal(DOC.activeElement, byText(pointer.menu, 'This time'), 'Down from Dismiss goes into it');
});
