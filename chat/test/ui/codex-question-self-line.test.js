// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A question Codex answers by itself when nobody does (Codex 0.177 and later ask every request_user_input question so,
 * isBlocking false): its card gets the line counting down to Codex's answer, over the box that holds the question's
 * form. The card's form is in a box of its own by then (chat.js answeredRow), so the line cannot go before the form as
 * a child of the card; drawing it there throws, and the page shows Couldn't show this part in place of the question.
 * The page's own answeredRow, paintAskState and paintSelfAnswer run here on nodes that throw as a page's do when a node
 * is put before one that is not a child.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const A = require('../../media/asks.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* A node of the page: children in order, a parent, classes, attributes, text and listeners; insertBefore throws as
   a page's does when the node to go before is not a child. */
function node(tag = 'div') {
  const n = {
    tagName: String(tag).toUpperCase(), childNodes: [], parentNode: null, className: '', attrs: {}, listeners: {}, hidden: false, title: '', type: '', _text: '',
    get textContent() { return this._text + this.childNodes.map((c) => c.textContent).join(''); },
    set textContent(t) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = String(t); },
    get isConnected() { let x = this; while (x.parentNode) x = x.parentNode; return x.root === true; },
    get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    insertBefore(k, ref) {
      if (ref != null && ref.parentNode !== this) {
        const e = new Error("Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.");
        e.name = 'NotFoundError';
        throw e;
      }
      if (k.parentNode) k.remove();
      k.parentNode = this;
      if (ref == null) this.childNodes.push(k); else this.childNodes.splice(this.childNodes.indexOf(ref), 0, k);
      return k;
    },
    append(...kids) { for (const k of kids) this.insertBefore(k, null); },
    before(k) { if (this.parentNode) this.parentNode.insertBefore(k, this); },
    replaceWith(k) { const p = this.parentNode; if (!p) return; p.insertBefore(k, this); this.remove(); },
    remove() { if (this.parentNode) { const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return n;
}
const el = (tag, cls, text) => { const n = node(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/* The part of chat.js from `from` up to `to`. */
function cut(from, to) {
  const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
  return PAGE.slice(a, b);
}

const NOW = 1_000_000;
/* The page's answered row and its line for a question answered by itself, on a Codex page whose clock reads NOW, with
   the timers they start kept in `timers`. */
function page() {
  const timers = new Map();
  let next = 0;
  const ctx = {
    el, A, AGENT: 'Codex', hostNow: () => NOW,
    put: (n, text) => { if (n.textContent !== text) n.textContent = text; },
    setInterval: (fn) => { timers.set(++next, fn); return next; },
    clearInterval: (id) => { timers.delete(id); },
  };
  const rows = cut("  /* An answered question's row, as the Claude Code panel's new look draws it", '  /* Show all options on an answered question');
  const self = cut('  /* The line on a question the agent answers by itself when nobody does', '  /* Questions the agent left in its reply');
  vmod.runInNewContext(`${rows}\n${self}\nthis.answeredRow = answeredRow; this.paintSelfAnswer = paintSelfAnswer;`, ctx);
  return { ...ctx, timers };
}

/* A question's card as chat.js creates it (create, case 'question'): its rows in the card, then answeredRow, which puts
   the form and Show all options in a box of their own. */
function card(P) {
  const log = el('div', 'log');
  log.root = true;
  const entry = { el: el('div', 'question'), heading: el('div', 'perm-title'), form: el('form', 'q-form'), errors: el('div', 'q-errors'),
    actions: el('div', 'perm-actions'), hint: el('div', 'prompt-hint'), result: el('div', 'perm-result'), allBtn: el('button', 'q-show-all') };
  entry.form.append(el('fieldset', 'q-field', 'Which config should I change?'));
  entry.el.append(el('div', 'meta'), entry.heading, entry.result, entry.form, entry.allBtn, entry.errors, entry.actions, entry.hint);
  log.append(entry.el);
  P.answeredRow(entry);
  return entry;
}

const asked = (more = {}) => ({ kind: 'question', requestId: 'rq-1', blocking: false, autoResolveMs: 90000, at: NOW, ...more });

test("chat.js creates a question's card with its form in a box of its own before the card is filled", () => {
  assert.match(PAGE, /entry\.form\.replaceWith\(entry\.qBox\);\n\s*entry\.qBox\.append\(entry\.form, entry\.allBtn\);/, 'answeredRow moves the form into its box');
  const create = cut("      case 'question': {", "      case 'compaction': {");
  assert.match(create, /entry\.el\.append\(meta, entry\.heading, entry\.result, entry\.form, entry\.allBtn, entry\.errors, entry\.actions, entry\.hint\);[\s\S]*\n\s*answeredRow\(entry\);/,
    'the question case puts its rows in the card, then calls answeredRow');
  assert.match(PAGE, /\n\s*paintSelfAnswer\(entry, item\);\n[\s\S]{0,2000}\n\s*dockAsk\(entry, !decided\);/,
    'filling the card draws the self-answer line before the card is docked over the message box');
});

test('a Codex question that does not block gets the line counting down to its own answer over the box of its form', () => {
  const P = page();
  const entry = card(P);
  assert.equal(entry.form.parentNode, entry.qBox, 'the form is in its box');
  assert.doesNotThrow(() => P.paintSelfAnswer(entry, asked()), 'drawing the line does not throw');
  assert.ok(entry.selfLine, 'the line is drawn');
  assert.equal(entry.selfLine.parentNode, entry.el, 'the line is a row of the card (codex-ask.css styles it as one)');
  assert.equal(entry.selfLine.nextSibling, entry.qBox, 'right over the box that holds the form');
  assert.equal(entry.form.parentNode, entry.qBox, 'the form stays in its box');
  assert.equal(entry.selfLine.textContent, 'Codex answers this itself in 90s if you do not.');
  assert.equal(entry.selfLine.hidden, false);
  assert.equal(P.timers.size, 1, 'a timer counts the line down');
});

test('filled again, the line is the one drawn first; once the question is settled it is hidden and its timer stops', () => {
  const P = page();
  const entry = card(P);
  P.paintSelfAnswer(entry, asked());
  const line = entry.selfLine;
  P.paintSelfAnswer(entry, asked());
  assert.equal(entry.selfLine, line);
  assert.equal(entry.el.childNodes.filter((c) => c.className === 'q-self').length, 1, 'one line in the card');
  assert.doesNotThrow(() => P.paintSelfAnswer(entry, asked({ decision: 'answered' })));
  assert.equal(entry.selfLine.hidden, true);
  assert.equal(P.timers.size, 0, 'the timer is stopped');
});

test('a question that blocks gets no such line', () => {
  const P = page();
  const entry = card(P);
  P.paintSelfAnswer(entry, asked({ blocking: true }));
  assert.equal(entry.selfLine, undefined);
  assert.equal(entry.el.childNodes.some((c) => c.className === 'q-self'), false);
});
