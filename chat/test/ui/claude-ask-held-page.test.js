// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page while it holds a question card over the message box, as the window shrinks under it:
 *   - media/claude-ask-room.js marks the page's body (cc-ask-held) while it holds a card, as many as it holds, and lets
 *     go once the last one is answered or gone from the page; media/claude-ask-room.css then keeps the page itself from
 *     scrolling, so that the frame in which the log still keeps the bar's old height as its bottom padding shows no
 *     scroll bar that would narrow the page and widen it again;
 *   - media/claude-perch.js, the figure over such a card not drawn over the message box (its box gone), leaves the
 *     figure's edges as they were, and measures them again as it shows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/claude-ask-room.js');
const P = require('../../media/claude-perch.js');
const { rulesOf, of } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHEET = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-ask-room.css'), 'utf8'));
const HELD = 'body[data-agent="Claude Code"].cc-ask-held';

/* An element of a stand-in page, with what the room and the figure read of it. */
function el(tag, cls) {
  const e = { tagName: tag.toUpperCase(), className: cls || '', children: [], parentNode: null, hidden: false, attrs: {}, dataset: {},
    style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; }, getPropertyValue(k) { return this.props[k] || ''; } },
    connected: true, scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientTop: 1, offsetHeight: 0, textContent: '', rect: { left: 0, right: 0, top: 0, bottom: 0, height: 0 }, gone: false };
  Object.defineProperty(e, 'isConnected', { get: () => e.connected });
  e.classList = { add: (c) => { if (!e.className.split(' ').includes(c)) e.className = `${e.className} ${c}`.trim(); }, remove: (...cs) => { e.className = e.className.split(' ').filter((x) => !cs.includes(x)).join(' '); },
    contains: (c) => e.className.split(' ').includes(c), toggle: (c, on) => { if (on) e.classList.add(c); else e.classList.remove(c); return on; } };
  e.setAttribute = (k, v) => { e.attrs[k] = String(v); };
  e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null);
  e.hasAttribute = (k) => k in e.attrs;
  e.removeAttribute = (k) => { delete e.attrs[k]; };
  e.toggleAttribute = (k, on) => { if (on) e.attrs[k] = ''; else delete e.attrs[k]; return !!on; };
  e.append = (...ks) => { for (const k of ks) { if (typeof k === 'string') { e.textContent += k; continue; } k.parentNode = e; e.children.push(k); } };
  e.replaceChildren = () => { e.children = []; e.textContent = ''; };
  e.before = (k) => { const p = e.parentNode; if (k.parentNode) k.remove(); k.parentNode = p; p.children.splice(p.children.indexOf(e), 0, k); };
  e.remove = () => { const p = e.parentNode; if (p) p.children.splice(p.children.indexOf(e), 1); e.parentNode = null; };
  e.addEventListener = () => {};
  e.removeEventListener = () => {};
  e.getBoundingClientRect = () => e.rect;
  e.getClientRects = () => (e.gone ? [] : [e.rect]);
  e.matches = () => false;
  e.contains = (k) => { for (let n = k; n; n = n.parentNode) if (n === e) return true; return false; };
  Object.defineProperty(e, 'previousElementSibling', { get: () => { const p = e.parentNode; if (!p) return null; const i = p.children.indexOf(e); return i > 0 ? p.children[i - 1] : null; } });
  const all = () => { const out = []; const walk = (x) => { for (const c of x.children) { out.push(c); walk(c); } }; walk(e); return out; };
  e.querySelectorAll = (sel) => (sel === '.q-field' ? all().filter((c) => c.classList.contains('q-field')) : []);
  e.querySelector = (sel) => (sel === 'legend' ? all().find((c) => c.tagName === 'LEGEND') || null : null);
  e.closest = () => null;
  return e;
}

/* A stand-in page: its body, and a window whose frames run at once (no frame left waiting after it ran). */
function page() {
  const body = el('body');
  const win = { innerHeight: 797, devicePixelRatio: 1, getComputedStyle: () => ({ fontSize: '13px', bottom: '0px', marginTop: '0px', marginBottom: '0px' }), setTimeout: (fn) => { fn(); return 0; },
    ClaudeCommandCap: { viewFor: () => 700 } };
  const doc = { body, defaultView: win, createElement: (t) => el(t), createElementNS: (ns, t) => el(t), getElementById: () => null };
  return { doc, body, win };
}

/* A question card held over the message box of page `doc`. */
function card(doc) {
  const c = el('div', 'question cc-ask cc-tabs docked');
  const form = el('form', 'q-form');
  const field = el('fieldset', 'q-field');
  const legend = el('legend');
  legend.textContent = 'Tea or coffee?';
  field.append(legend);
  form.append(field);
  c.append(form);
  R.paint(c, form, doc);
  return { c, form };
}

test('the page is marked while it holds a question card, as many as it holds, and lets go after the last', () => {
  assert.equal(R.HOLDS, 'cc-ask-held');
  const { doc, body } = page();
  assert.ok(!body.classList.contains('cc-ask-held'), 'not before a card');
  const one = card(doc);
  assert.ok(body.classList.contains('cc-ask-held'), 'held');
  const two = card(doc);
  R.paint(one.c, one.form, doc);
  assert.ok(body.classList.contains('cc-ask-held'), 'painting a held card again keeps the mark');
  one.c.classList.add('settled');
  R.paint(one.c, one.form, doc);
  assert.ok(body.classList.contains('cc-ask-held'), 'one answered, the other still held');
  two.c.classList.remove('docked');
  R.paint(two.c, two.form, doc);
  assert.ok(!body.classList.contains('cc-ask-held'), 'none held: no mark');
});

test('a held card taken off the page lets go of the page the next time it is laid out', () => {
  const { doc, body } = page();
  const one = card(doc);
  const two = card(doc);
  one.c.connected = false;
  R.paint(one.c, one.form, doc);
  assert.ok(body.classList.contains('cc-ask-held'), 'the other card still holds the page');
  two.c.connected = false;
  R.paint(two.c, two.form, doc);
  assert.ok(!body.classList.contains('cc-ask-held'), 'both gone: no mark');
});

test('while it holds one the page itself does not scroll, and nothing else of the page changes', () => {
  const rule = of(SHEET, HELD);
  assert.deepEqual(rule, { overflow: 'hidden' });
  assert.ok(!/[+~]/.test(HELD), 'no sibling combinator');
});

test('a figure that has no box over the message box keeps its edges, and measures them again as it shows', () => {
  const { doc, win } = page();
  const dock = el('div');
  dock.connected = true;
  const c = el('div', 'question cc-ask cc-tabs docked');
  dock.append(c);
  c.rect = { left: 16, right: 1066, top: 300, bottom: 773, height: 473 };
  const perch = P.paint(c, { on: true, tool: 'AskUserQuestion', doc });
  perch.connected = true;
  perch.rect = { left: 16, right: 1066, top: 293, bottom: 300, height: 7 };
  P.paint(c, { on: true, tool: 'AskUserQuestion', doc });
  assert.equal(perch.style.getPropertyValue('--cc-perch-end'), '0px', 'as wide as the card');
  /* A short view: not drawn, and over the message box no box at all. */
  win.ClaudeCommandCap.viewFor = () => 397;
  perch.gone = true;
  perch.rect = { left: 0, right: 0, top: 0, bottom: 0, height: 0 };
  P.paint(c, { on: true, tool: 'AskUserQuestion', doc });
  assert.equal(perch.dataset.off, 'view');
  assert.equal(perch.style.getPropertyValue('--cc-perch-end'), '0px', 'its edges kept, not worked out from no box');
  assert.equal(perch.style.getPropertyValue('--cc-perch-start'), '0px');
  /* The view tall again: drawn, its edges from its box again. */
  win.ClaudeCommandCap.viewFor = () => 700;
  perch.gone = false;
  perch.rect = { left: 16, right: 1050, top: 293, bottom: 300, height: 7 };
  P.paint(c, { on: true, tool: 'AskUserQuestion', doc });
  assert.equal(perch.dataset.off, undefined);
  assert.equal(perch.style.getPropertyValue('--cc-perch-end'), '-16px');
});
