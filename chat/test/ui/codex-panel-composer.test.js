// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's message box and messages where they follow the official panels: the suggestion of Approve for me in
 * the message box's place (media/codex-composer.js), a long paste that goes as a card over the box (media/chat.js),
 * and a plugin or app mention that goes with a message as words only, not as a file (src/engines/codex/mapper.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CX = require('../../media/codex-composer.js');
const { userInputOf } = require('../../../src/engines/codex/mapper');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.css'), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 5));

/* A small stand-in for the elements the part makes: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {}, focused: 0,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) self.classList.add(c); if (!want && has) self.classList.remove(c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get nextElementSibling() { if (!this.parent) return null; const s = this.parent.children; const i = s.indexOf(this); return s.slice(i + 1).find((c) => c && typeof c === 'object') || null; },
    get isConnected() { let p = this; while (p.parent) p = p.parent; return !!p.root; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() { this.focused++; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byText = (root, t) => root.find((c) => c._text === t);

/* The part as chat.js makes it: the dock holds the message box (form) and the log holds the rows the part makes. */
function makePart(more = {}) {
  const posted = [];
  let state = {};
  const dock = el('div', 'dock');
  dock.root = true;
  const where = el('div', 'cx-where');
  const form = el('form', 'form');
  dock.append(where, form);
  const log = el('div', 'log');
  log.root = true;
  const input = el('textarea');
  input.value = 'a draft';
  const api = { postMessage: (m) => posted.push(m), getState: () => state, setState: (s) => { state = s; } };
  const part = CX.create({ api, input, dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, ...more });
  /* A row the page draws, as chat.js does with entry.el once the part has made it. */
  const row = (item) => { const entry = {}; part.createOther(entry, item); log.append(entry.el); return entry; };
  return { part, posted, dock, form, input, where, log, row };
}
const NUDGE = { id: 'o1', kind: 'other', otherKind: 'autoReviewNudge', at: 1000, title: 'Want fewer approval prompts?',
  text: 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.' };
const cardOf = (dock) => dock.find((c) => c.classList.contains('cx-nudge-card'));

test('the suggestion of Approve for me takes the message box\'s place, as the official panel draws it, and its row in the log is empty', async () => {
  const { dock, form, where, row } = makePart({ now: () => 1500 });
  const entry = row(NUDGE);
  const card = cardOf(dock);
  assert.ok(card, 'a card in the dock');
  assert.deepEqual(dock.children, [where, card, form], 'under Work locally, right where the message box is');
  assert.equal(form.hidden, true, 'the message box is hidden while it shows');
  assert.equal(entry.el.hidden, true, 'its row in the log takes no room');
  assert.equal(entry.el.find((c) => c.tagName === 'BUTTON'), null, 'and has no buttons');
  assert.ok(byText(card, 'Want fewer approval prompts?'), 'the question in its head');
  assert.ok(byText(card, 'Learn more.'), 'why, with Learn more.');
  const foot = card.find((c) => c.classList.contains('cx-nudge-actions'));
  assert.deepEqual(foot.children.map((b) => b._text), ['Keep manual approvals', 'Approve for me'], 'its two buttons at its foot');
  await settle();
  assert.equal(byText(card, 'Approve for me').focused, 1, 'Approve for me takes the focus, so Enter chooses it');
});

test('choosing either button puts the message box back with its draft and the focus in it', () => {
  for (const [label, want] of [['Approve for me', { type: 'setOption', id: 'mode', value: 'auto-review' }], ['Keep manual approvals', { type: 'codexNudgeOff' }]]) {
    const { dock, form, input, posted, row } = makePart();
    row(NUDGE);
    byText(cardOf(dock), label).click();
    assert.deepEqual(posted.find((m) => m.type === want.type), want, `${label}: told to the host`);
    assert.equal(cardOf(dock), null, `${label}: the card is gone`);
    assert.equal(form.hidden, false, `${label}: the message box is back`);
    assert.equal(input.value, 'a draft', `${label}: with what was written in it`);
    assert.equal(input.focused, 1, `${label}: and the focus`);
  }
});

test('no card while the conversation is in Approve for me mode or after Keep manual approvals, and one card for the latest suggestion', () => {
  const { part, dock, form, row } = makePart();
  row(NUDGE);
  part.namedOptions([{ id: 'mode', value: 'auto-review', values: [] }]);
  assert.deepEqual([cardOf(dock), form.hidden], [null, false], 'none in Approve for me mode');
  part.namedOptions([{ id: 'mode', value: 'ask', values: [] }]);
  assert.equal(form.hidden, true, 'back in Ask for approval mode before one is chosen');
  row({ ...NUDGE, id: 'o2', text: 'Codex can automatically approve eligible actions while it works.' });
  assert.equal(dock.all((c) => c.classList.contains('cx-nudge-card')).length, 1, 'one card at a time');
  assert.match(cardOf(dock).textContent, /works\. Learn more\./, 'the latest suggestion\'s');
  part.onMessage({ type: 'codexNudge', off: true });
  assert.deepEqual([cardOf(dock), form.hidden], [null, false], 'none once manual approvals are kept');
});

test('a suggestion drawn again from the log shows without taking the focus, and a log drawn again drops its card', async () => {
  const { dock, form, log, row } = makePart({ now: () => 99999 });
  const entry = row(NUDGE);
  await settle();
  assert.equal(byText(cardOf(dock), 'Approve for me').focused, 0, 'not when drawn again from the log');
  log.replaceChildren();
  const again = row(NUDGE);
  assert.equal(dock.all((c) => c.classList.contains('cx-nudge-card')).length, 1, 'the log drawn again has one card');
  assert.notEqual(entry, again);
  assert.equal(form.hidden, true);
});

test('a banner over the message box stays over the card, and a safety stop does not show the message box under the card', () => {
  const CYBER = { id: 'cyberPolicy:t2', kind: 'other', otherKind: 'cyberPolicy', title: 'This content can’t be shown',
    text: 'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.' };
  const entries = [];
  const { part, dock, form, row } = makePart({ entries: () => entries, hasCommand: () => true });
  const entry = row(NUDGE);
  entries.push({ item: { id: 'u1', kind: 'user' }, el: el('div') }, { item: NUDGE, el: entry.el }, { item: CYBER, el: el('div') });
  part.paintTimeline();
  const stop = dock.find((c) => c.classList.contains('cx-stop'));
  assert.ok(stop, 'the safety banner');
  assert.equal(form.hidden, true, 'the message box stays hidden under the card');
  assert.equal(dock.children.indexOf(stop) < dock.children.indexOf(cardOf(dock)), true, 'the banner over the card');
  part.onMessage({ type: 'codexUpgrade', upgrade: { model: 'old', displayName: 'Old', replacement: { model: 'new', displayName: 'New' } } });
  const up = dock.find((c) => c.classList.contains('cx-upgrade-wrap'));
  assert.equal(dock.children.indexOf(up) < dock.children.indexOf(cardOf(dock)), true, 'a model\'s banner over the card');
  assert.equal(cardOf(dock).nextElementSibling, form, 'the card right over the hidden message box');
});

test('the card is laid out as the official one: a border like the message box\'s, a rule over its buttons at the right', () => {
  const rule = (sel) => { const m = new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(CSS); return m ? m[1] : ''; };
  assert.match(rule('.cx-nudge-card'), /border-radius: 12px;/);
  assert.match(rule('.cx-nudge-card .cx-nudge-actions'), /border-top: 1px solid/);
  assert.match(rule('.cx-nudge-card .cx-nudge-actions'), /justify-content: flex-end;/);
});

test('a long paste on a Codex page goes to the Codex part first, which draws its card over the box', () => {
  const handler = /input\.addEventListener\('paste', \(e\) => \{([\s\S]*?)\n {2}\}\);/.exec(PAGE);
  assert.ok(handler, 'the page\'s paste handler');
  assert.match(handler[1], /^\s*if \(CM && CM\.onPaste\(e\)\) return;/, 'the Codex part sees the paste first');
  assert.match(PAGE, /\.\.\.\(CM \? CM\.pasteChips\(\) : \[\]\)\);/, 'the box draws the Codex paste card');
  assert.match(PAGE, /\} else if \(m\.type === 'pastedFile'\) \{\n\s*if \(CM\) CM\.pasteAnswered\(m\);/, 'and takes the written file');
});

test('a plugin or app mention goes with a message as what its words name, no file; a skill is still a file', () => {
  const plugin = userInputOf([{ type: 'text', text: '@Work plan hi' }, { type: 'mention', name: 'Work plan', path: 'plugin://agent-work-plan@agent-tower' }]);
  assert.deepEqual(plugin, { text: '@Work plan hi', attachments: [{ kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@agent-tower' }] },
    'a plugin, which the page draws in the words and as no card');
  assert.deepEqual(userInputOf([{ type: 'text', text: '$Drive look' }, { type: 'mention', name: 'Drive', path: 'app://drive' }]).attachments,
    [{ kind: 'app', name: 'Drive', path: 'app://drive' }], 'an app too');
  assert.deepEqual(userInputOf([{ type: 'text', text: 'x' }, { type: 'skill', name: 'x', path: '/tmp/x/SKILL.md' }]).attachments,
    [{ kind: 'file', name: 'x', path: '/tmp/x/SKILL.md' }], 'a skill is still its file');
  assert.deepEqual(userInputOf([{ type: 'text', text: 'y' }, { type: 'mention', name: 'notes.md', path: '/w/notes.md' }]).attachments,
    [{ kind: 'file', name: 'notes.md', path: '/w/notes.md' }], 'and a mention of a real file too');
});
