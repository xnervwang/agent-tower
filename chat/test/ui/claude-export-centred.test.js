// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's Export session dialog stands in the middle of the page, as the Claude Code panel's does, where
 * the Status and other dialogs on the same cover stay near its top (media/claude-export.js, claude-export.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const E = require('../../media/claude-export.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');

/* The declarations of the rule for exactly `sel` in `css`. */
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}

/* Just enough of a page for the dialog to open on. */
function fakePage() {
  class Node {
    constructor(tag) { this.tag = tag; this.className = ''; this.kids = []; this.attrs = {}; this.on = {}; this.textContent = ''; this.hidden = false; }
    append(...ns) { for (const n of ns) { if (typeof n === 'object') n.parent = this; this.kids.push(n); } }
    replaceChildren(...ns) { this.kids = []; this.append(...ns); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(t, fn) { (this.on[t] = this.on[t] || []).push(fn); }
    remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); }
    focus() {}
  }
  const doc = { body: new Node('body'), addEventListener() {}, removeEventListener() {}, createElementNS: (ns, tag) => new Node(tag) };
  const el = (tag, cls, text) => { const n = new Node(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  return { doc, el, icon: (name) => el('i', `codicon codicon-${name}`) };
}

test("the dialog's cover is the export's own, over the cover the other dialogs share", () => {
  const { doc, el, icon } = fakePage();
  const was = global.document;
  global.document = doc;
  try {
    const ex = E.create({ api: { postMessage() {} }, el, icon, input: el('textarea'), items: () => [{ kind: 'user', text: 'hi' }], head: () => ({}), now: () => 0 });
    ex.onMessage({ type: 'claudeExportOpen' });
    const cover = doc.body.kids[0];
    assert.ok(cover, 'the dialog opened');
    assert.deepEqual(cover.className.split(' '), ['cl-cover', 'cl-export-cover']);
    assert.equal(cover.kids[0].attrs.role, 'dialog');
  } finally {
    global.document = was;
  }
});

test('the export cover centres the box up and down; the shared cover keeps the other dialogs near the top', () => {
  const own = rule(read('claude-export.css'), '.cl-cover.cl-export-cover');
  assert.ok(own, 'the export cover has a rule');
  assert.match(own, /align-items: center;/);
  const shared = rule(read('claude-extras.css'), '.cl-cover');
  assert.ok(shared, 'the shared cover has its rule');
  assert.match(shared, /align-items: flex-start;/);
  assert.match(shared, /justify-content: center;/);
});
