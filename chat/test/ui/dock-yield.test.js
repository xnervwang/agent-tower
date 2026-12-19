// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards over the message box that ask about a setting step aside for a request (media/dock-yield.js,
 * media/dock-yield.css): while an approval, a question or a plan waits on the page, in the log or over the box, the
 * ask for a token mode and a Codex page's ask to trust the work plan hooks are out of the page, each still in its
 * place, and back once no request waits; in a narrow page only the first of them shows. The window step token-ask
 * reads the same on a Codex page 300 pixels wide with an approval and a question waiting.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const DY = require('../../media/dock-yield.js');
const RailOver = require('../../media/rail-over.js');
const pageFiles = require('../../src/ui/page-files');
const CSS = read('media', 'dock-yield.css');

/* ---- stand-ins of the page's parts ---- */

function classes(el) {
  const set = () => new Set(String(el.className || '').split(/\s+/).filter(Boolean));
  const put = (s) => { el.className = [...s].join(' '); };
  return {
    contains: (c) => set().has(c),
    add: (...cs) => { const s = set(); for (const c of cs) s.add(c); put(s); },
    remove: (...cs) => { const s = set(); for (const c of cs) s.delete(c); put(s); },
    toggle: (c, on) => { const s = set(); const v = on === undefined ? !s.has(c) : !!on; if (v) s.add(c); else s.delete(c); put(s); return v; },
  };
}
function fakeEl(tag, cls, id) {
  const attrs = new Map();
  const e = {
    tagName: String(tag).toUpperCase(), className: cls || '', id: id || '', hidden: false, children: [], parentElement: null,
    setAttribute(n, v) { attrs.set(n, String(v)); }, getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null),
    hasAttribute: (n) => attrs.has(n), removeAttribute(n) { attrs.delete(n); },
    append(...ns) { for (const n of ns) { if (!n || typeof n !== 'object') continue; if (n.parentElement) n.remove(); n.parentElement = e; e.children.push(n); } },
    insertBefore(n, ref) { if (n.parentElement) n.remove(); n.parentElement = e; const at = e.children.indexOf(ref); e.children.splice(at < 0 ? e.children.length : at, 0, n); },
    remove() { const p = e.parentElement; if (p) p.children.splice(p.children.indexOf(e), 1); e.parentElement = null; },
    replaceWith(n) { const p = e.parentElement; if (!p) return; p.insertBefore(n, e); e.remove(); },
    get previousElementSibling() { const p = e.parentElement; const i = p ? p.children.indexOf(e) : -1; return i > 0 ? p.children[i - 1] : null; },
    addEventListener() {},
  };
  e.classList = classes(e);
  return e;
}
/* What one part of a selector list of the forms dock-yield.js uses names: `#parent > .a:not(.b)` or `#parent > #id`. */
function matcher(part) {
  const m = /^#([\w-]+) > (?:#([\w-]+)|\.([\w-]+)((?::not\(\.[\w-]+\))*))$/.exec(part.trim());
  assert.ok(m, `a selector of a form these stand-ins read: ${part}`);
  const nots = [...(m[4] || '').matchAll(/:not\(\.([\w-]+)\)/g)].map((x) => x[1]);
  return (e) => !!e.parentElement && e.parentElement.id === m[1] && (m[2] ? e.id === m[2] : e.classList.contains(m[3]) && nots.every((c) => !e.classList.contains(c)));
}
function page() {
  const log = fakeEl('main', '', 'log');
  const dock = fakeEl('div', '', 'dock');
  const form = fakeEl('form', '', 'composer');
  const implement = fakeEl('div', '', 'implementAsk');
  implement.hidden = true;
  dock.append(implement, form);
  const all = () => [...log.children, ...dock.children];
  const doc = {
    getElementById: (id) => ({ log, dock, composer: form })[id] || null,
    querySelectorAll: (sel) => { const parts = sel.split(/,\s*/).map(matcher); return all().filter((e) => parts.some((f) => f(e))); },
  };
  const watched = [];
  let fire = null;
  global.MutationObserver = class { constructor(cb) { fire = cb; global.MutationObserver.last = cb; } observe(n, o) { watched.push([n.id, o]); } disconnect() {} };
  const p = { log, dock, form, implement, doc, watched, fire: () => fire && fire([]) };
  return p;
}
const done = () => { delete global.MutationObserver; };

/* The cards dock-yield.css takes out of the page while the dock is marked: the classes of its first rule's :is(). */
const YIELD_RULE = /(?:^|\n)#dock\[data-request-waits\] > :is\(([^)]*)\) \{\n {2}display: none;\n\}/.exec(CSS);
const yielding = () => (YIELD_RULE ? YIELD_RULE[1].split(/,\s*/).map((c) => c.replace(/^\./, '')) : []);
/* Whether card `c` in dock `d` is drawn, as dock-yield.css has it in a page wide enough for its cards. */
const drawn = (d, c) => !(d.hasAttribute(DY.MARK) && yielding().some((x) => c.classList.contains(x)));

test('the requests that wait are the ones the rail keeps off, and the plan\'s Implement this plan? over the box', () => {
  const parts = DY.ASKS.split(/,\s*/);
  for (const p of RailOver.ASKS.split(/,\s*/)) assert.ok(parts.includes(p), `${p} counts`);
  assert.ok(parts.includes('#dock > #implementAsk'));
  assert.deepEqual(DY.YIELDS, ['tk-ask-wrap', 'cx-trust-ask-wrap', 'dock-yields'], 'the ask for a token mode, the ask to trust the work plan hooks, and any card that says it steps aside');
  assert.deepEqual(yielding(), [...DY.YIELDS], 'dock-yield.css takes out of the page the same cards');
});

test('while an approval waits in the log the ask for a token mode is out of the page, still in its place, and back once it is answered', () => {
  const p = page();
  try {
    const TA = require('../../media/token-ask.js');
    const el = (tag, cls, text) => { const e = fakeEl(tag, cls); if (text != null) e.textContent = text; return e; };
    const part = TA.create({ api: { postMessage() {} }, el, icon: () => el('span', 'codicon'), dock: p.dock, form: p.form });
    const y = DY.create({ doc: p.doc, dock: p.dock, log: p.log });
    assert.deepEqual(p.watched.map(([id, o]) => [id, o.childList, o.subtree, o.attributes, o.attributeFilter]),
      [['log', true, true, true, ['class', 'hidden']], ['dock', true, true, true, ['class', 'hidden']]], 'it watches the log and the dock for requests that come, settle, hide and go');
    part.onMessage({ type: 'tokenAsk', ask: { title: 'Choose which Agent Tower features run', detail: 'Some features add text.', busy: false } });
    p.fire();
    const card = p.dock.children.find((c) => c.classList.contains('tk-ask-wrap'));
    assert.ok(card && drawn(p.dock, card) && !y.waiting(), 'no request: the card asks over the box');

    const approval = fakeEl('div', 'permission q-approval');
    p.log.append(approval);
    p.fire();
    assert.equal(y.waiting(), true, 'an approval in the log: the dock is marked');
    assert.equal(drawn(p.dock, card), false, 'and the card is not on the page');
    assert.equal(card.parentElement, p.dock, 'it stays where it was');
    assert.equal(part.shown(), true, 'still asking');

    approval.classList.add('settled');
    p.fire();
    assert.deepEqual([y.waiting(), drawn(p.dock, card)], [false, true], 'answered, the card is back as it was');
    const hidden = fakeEl('div', 'permission');
    hidden.hidden = true;
    p.log.append(hidden);
    p.fire();
    assert.equal(y.waiting(), false, 'a request a Codex page holds back, hidden while another shows, does not count by itself');
  } finally {
    done();
  }
});

test('a question docked over the box, a plan to implement and Approve for me count too, on any agent\'s page, and the trust card steps aside with the token card', () => {
  const p = page();
  try {
    const token = fakeEl('div', 'tk-ask-wrap');
    const trust = fakeEl('div', 'cx-trust-ask-wrap');
    const other = fakeEl('div', 'cx-where');
    for (const c of [token, trust, other]) p.dock.insertBefore(c, p.form);
    const y = DY.create({ doc: p.doc, dock: p.dock, log: p.log });
    assert.equal(y.waiting(), false);
    const q = fakeEl('div', 'question cc-ask docked');
    p.dock.insertBefore(q, p.form);
    p.fire();
    assert.deepEqual([y.waiting(), drawn(p.dock, token), drawn(p.dock, trust), drawn(p.dock, other)], [true, false, false, true],
      'a question over the box: both asks step aside, Work locally stays');
    q.classList.add('settled');
    p.fire();
    assert.equal(y.waiting(), false, 'answered');
    p.implement.hidden = false;
    p.fire();
    assert.equal(y.waiting(), true, 'Implement this plan? over the box');
    p.implement.hidden = true;
    p.fire();
    assert.equal(y.waiting(), false);
    const nudge = fakeEl('div', 'cx-nudge-card');
    p.dock.insertBefore(nudge, p.form);
    p.fire();
    assert.equal(y.waiting(), true, 'a Codex page\'s Approve for me in the box\'s place');
    nudge.remove();
    const perm = fakeEl('div', 'permission');
    p.dock.insertBefore(perm, p.form);
    p.fire();
    assert.equal(y.waiting(), true, 'a request in the dock');
    perm.remove();
    p.fire();
    assert.equal(y.waiting(), false, 'gone, nothing waits');
  } finally {
    done();
  }
});

test('the requests are looked for among the children of the log and the dock, not by matching every element of the page', () => {
  assert.deepEqual([...DY.PARENTS], ['log', 'dock'], 'each part of the list names a child of the log or of the dock');
  const p = page();
  try {
    /* Elements that match a selector as a browser's do, and a page that counts what it is asked. */
    const withMatch = (e) => { e.matches = (sel) => sel.split(/,\s*/).map(matcher).some((f) => f(e)); return e; };
    for (const e of [p.implement, p.form]) withMatch(e);
    for (let i = 0; i < 500; i++) p.log.append(withMatch(fakeEl('div', i % 2 ? 'msg reply' : 'tool')));
    let scans = 0;
    const query = p.doc.querySelectorAll;
    p.doc.querySelectorAll = (sel) => { scans++; return query(sel); };
    assert.equal(DY.waits(p.doc), false, 'a long log with no request');
    const approval = withMatch(fakeEl('div', 'permission q-approval'));
    p.log.append(approval);
    assert.equal(DY.waits(p.doc), true, 'an approval among its rows');
    approval.classList.add('settled');
    const q = withMatch(fakeEl('div', 'question cc-ask docked'));
    p.dock.insertBefore(q, p.form);
    assert.equal(DY.waits(p.doc), true, 'a question docked over the box');
    q.hidden = true;
    assert.equal(DY.waits(p.doc), false, 'hidden, it does not count');
    p.implement.hidden = false;
    assert.equal(DY.waits(p.doc), true, 'Implement this plan? over the box');
    assert.equal(scans, 0, 'the page itself is never searched');
    p.log.append(fakeEl('div', 'permission'));
    assert.equal(DY.waits(p.doc), true, 'a part that cannot be matched there: the page is searched as before');
    assert.equal(scans, 1);
  } finally {
    done();
  }
});

test('an attribute written again with the value it had is no change, and the dock is not looked at again for it', () => {
  const el = (attrs) => ({ getAttribute: (n) => (n in attrs ? attrs[n] : null) });
  assert.equal(DY.changed({ type: 'attributes', target: el({ hidden: '' }), attributeName: 'hidden', oldValue: '' }), false, 'hidden set on a hidden button');
  assert.equal(DY.changed({ type: 'attributes', target: el({ class: 'a b' }), attributeName: 'class', oldValue: 'a b' }), false, 'the same classes');
  assert.equal(DY.changed({ type: 'attributes', target: el({}), attributeName: 'hidden', oldValue: '' }), true, 'shown');
  assert.equal(DY.changed({ type: 'attributes', target: el({ class: 'permission settled' }), attributeName: 'class', oldValue: 'permission' }), true, 'settled');
  assert.equal(DY.changed({ type: 'childList', target: el({}) }), true, 'a row added or removed');
  assert.equal(DY.WATCH.attributeOldValue, true, 'the observer keeps the values attributes had');
  const p = page();
  try {
    let looks = 0;
    const byId = p.doc.getElementById;
    p.doc.getElementById = (id) => { looks++; return byId(id); };
    const query = p.doc.querySelectorAll;
    p.doc.querySelectorAll = (sel) => { looks++; return query(sel); };
    DY.create({ doc: p.doc, dock: p.dock, log: p.log });
    const fire = global.MutationObserver.last;
    looks = 0;
    const button = el({ hidden: '' });
    fire([{ type: 'attributes', target: button, attributeName: 'hidden', oldValue: '' }, { type: 'attributes', target: el({ class: 'x' }), attributeName: 'class', oldValue: 'x' }]);
    assert.equal(looks, 0, 'a key typed that wrote hidden on a hidden button: nothing is looked at');
    fire([{ type: 'attributes', target: button, attributeName: 'hidden', oldValue: '' }, { type: 'childList', target: el({}) }]);
    assert.ok(looks > 0, 'with a row added among them, the page is looked at');
  } finally {
    done();
  }
});

test('in a narrow page only the first of those cards shows; the rest wait for it', () => {
  const m = /@media \(max-width: 465\.98px\) \{\n {2}#dock > :is\(([^)]*)\):not\(\[hidden\]\) ~ :is\(([^)]*)\) \{\n {4}display: none;\n {2}\}\n\}/.exec(CSS);
  assert.ok(m, 'a page under 466px, where such a card is narrower than 434px and puts its buttons under its words');
  for (const list of [m[1], m[2]]) assert.deepEqual(list.split(/,\s*/).map((c) => c.replace(/^\./, '')), [...DY.YIELDS], 'the same cards');
  assert.match(read('media', 'token-ask.css'), /@container tk-ask \(max-width: 433\.98px\)/, 'the token card lays its buttons under its words under 434px');
  assert.match(read('media', 'codex-composer.css'), /@container cx-trust-ask \(max-width: 433\.98px\)/, 'and so does the trust card');
  assert.match(read('media', 'chat.css'), /--page-side: 16px;/, 'the page\'s sides, 16px each, round the dock');
});

test('every chat page loads it and makes it, after the parts whose cards and requests it reads', () => {
  const styles = pageFiles.STYLES.map((f) => f[1]);
  const scripts = pageFiles.SCRIPTS.map((f) => f[1]);
  assert.ok(styles.indexOf('dock-yield.css') > styles.indexOf('token-ask.css') && styles.indexOf('dock-yield.css') > styles.indexOf('codex-composer.css'),
    'its style sheet comes after those that draw the cards');
  assert.ok(scripts.indexOf('dock-yield.js') > scripts.indexOf('rail-over.js') && scripts.indexOf('dock-yield.js') < scripts.indexOf('chat.js'),
    'its script after rail-over.js, whose requests it counts, and before chat.js');
  const chatJs = read('media', 'chat.js');
  assert.match(chatJs, /\n {2}const DY = window\.DockYield \|\| null;\n {2}if \(DY\) DY\.create\(\{ doc: document, dock, log: \$\('log'\), changed: /, 'chat.js makes it on every page, whatever the agent');
});
