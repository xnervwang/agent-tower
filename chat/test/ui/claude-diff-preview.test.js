// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dialog of the change a Claude Code call proposes while its request waits with its card folded to its title, as
 * the Claude Code panel's new look has it (media/claude-diff-preview.js, .css, and chat.js, which opens it from the
 * call's row in place of the editor's diff): named by its title, the counts and Close in its head; the focus on Close,
 * Tab and Shift+Tab going round inside it, Escape, Close or a click on the dim closing it and the focus going back.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const DPV = require(path.join(ROOT, 'media', 'claude-diff-preview.js'));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-diff-preview.css'), 'utf8');

/* A document of elements enough for the dialog: a tree with focus, listeners, attributes and the selectors it uses. */
function fakeDoc() {
  const listeners = [];
  const doc = { activeElement: null, defaultView: { innerHeight: 900, addEventListener() {}, removeEventListener() {} } };
  const make = (tag) => {
    const e = {
      tagName: tag.toUpperCase(), nodeType: 1, className: '', id: '', children: [], parent: null, attrs: {}, style: {}, hidden: false, tabIndex: -1, type: '', title: '', handlers: {},
      get textContent() { return this.text !== undefined ? this.text : this.children.map((c) => c.textContent).join(''); },
      set textContent(v) { this.text = String(v); },
      get isConnected() { let n = this; while (n.parent) n = n.parent; return n === doc.body; },
      append(...xs) { for (const x of xs) { if (typeof x === 'string' || x.nodeType === 3) { this.children.push({ nodeType: 3, textContent: String(x.textContent ?? x) }); continue; } x.parent = this; this.children.push(x); } },
      remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'tabindex') this.tabIndex = Number(v); },
      getAttribute(k) { return k === 'tabindex' ? String(this.tabIndex) : k in this.attrs ? this.attrs[k] : null; },
      addEventListener(type, f) { (this.handlers[type] = this.handlers[type] || []).push(f); },
      focus() { doc.activeElement = this; },
      getClientRects() { return [1]; },
      getBoundingClientRect() { return { height: 120 }; },
      all() { return this.children.filter((c) => c.nodeType === 1).flatMap((c) => [c, ...c.all()]); },
      querySelectorAll(sel) { return this.all().filter((c) => (sel === 'button, [tabindex="0"]' ? c.tagName === 'BUTTON' || c.tabIndex === 0 : false)); },
      fire(type, ev = {}) { const e2 = { target: this, preventDefault() { this.prevented = true; }, stopPropagation() {}, ...ev }; for (const f of this.handlers[type] || []) f(e2); return e2; },
    };
    return e;
  };
  doc.createElement = make;
  doc.createTextNode = (t) => ({ nodeType: 3, textContent: String(t) });
  doc.body = make('body');
  doc.addEventListener = (type, f) => listeners.push([type, f]);
  doc.removeEventListener = (type, f) => { const i = listeners.findIndex((l) => l[0] === type && l[1] === f); if (i >= 0) listeners.splice(i, 1); };
  doc.key = (key, shift = false) => { const ev = { key, shiftKey: shift, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {} }; for (const [t, f] of listeners.slice()) if (t === 'keydown') f(ev); return ev; };
  doc.listeners = listeners;
  return doc;
}

test('the dialog is named by its title, with the counts and Close in its head and the change under them', () => {
  const doc = fakeDoc();
  const back = doc.createElement('div');
  doc.body.append(back);
  let drawn = null;
  const dialog = DPV.open({ doc, name: 'levels.py', counts: [{ t: '+1', k: 'add' }, { t: '−1', k: 'del' }], said: '1 line added, 1 removed',
    icon: (n) => { const i = doc.createElement('span'); i.className = `codicon codicon-${n}`; return i; }, draw: (box) => { drawn = box; }, back });
  const dim = doc.body.children.find((c) => c.className === 'cc-preview-dim');
  assert.ok(dim && dim.children[0] === dialog, 'over the dim, in the page');
  assert.equal(dialog.getAttribute('role'), 'dialog');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  const [head, body] = dialog.children;
  const [title, counts, close] = head.children;
  assert.equal(dialog.getAttribute('aria-labelledby'), title.id);
  assert.equal(title.textContent, 'levels.py');
  assert.equal(title.children[0].tagName, 'BDI');
  assert.deepEqual(counts.children.filter((c) => c.nodeType === 1).map((c) => [c.className, c.textContent]), [['n-add', '+1'], ['n-del', '−1']]);
  assert.equal(counts.getAttribute('aria-label'), '1 line added, 1 removed');
  assert.deepEqual([close.getAttribute('aria-label'), close.title, close.children[0].className], ['Close', 'Close', 'codicon codicon-close']);
  assert.equal(drawn, body, 'the page draws the change into its body');
  assert.deepEqual([body.tabIndex, body.getAttribute('aria-label')], [0, 'Proposed change']);
  assert.equal(doc.activeElement, close, 'the focus on Close');
  assert.equal(dialog.style.marginTop, '35px', '35px from the top while the page has room');
  DPV.close();
});

test('Tab goes round inside it; Escape, Close or the dim closes it and the focus goes back', () => {
  const doc = fakeDoc();
  const back = doc.createElement('div');
  doc.body.append(back);
  let closed = 0;
  const open = () => DPV.open({ doc, name: 'a.txt', draw: () => {}, back, onClose: () => { closed++; } });
  let dialog = open();
  const [head, body] = dialog.children;
  const close = head.children[head.children.length - 1];
  assert.equal(doc.key('Tab').prevented, true);
  assert.equal(doc.activeElement, body, 'Tab: the change');
  doc.key('Tab');
  assert.equal(doc.activeElement, close, 'and back to Close');
  doc.key('Tab', true);
  assert.equal(doc.activeElement, body, 'Shift+Tab the other way round');
  const esc = doc.key('Escape');
  assert.equal(esc.prevented, true);
  assert.equal(DPV.isOpen(), false, 'Escape closes it');
  assert.equal(doc.activeElement, back, 'the focus back on what opened it');
  assert.equal(closed, 1);
  assert.equal(doc.listeners.length, 0, 'its keys go with it');
  assert.equal(doc.body.children.some((c) => c.className === 'cc-preview-dim'), false);
  dialog = open();
  dialog.children[0].children[dialog.children[0].children.length - 1].fire('click');
  assert.equal(DPV.isOpen(), false, 'Close closes it');
  dialog = open();
  const dim = doc.body.children.find((c) => c.className === 'cc-preview-dim');
  dim.fire('click', { target: dialog });
  assert.equal(DPV.isOpen(), true, 'a click in the dialog does not');
  dim.fire('click', { target: dim });
  assert.equal(DPV.isOpen(), false, 'a click on the dim does');
  assert.equal(closed, 3);
  /* One at a time. */
  open();
  open();
  assert.equal(doc.body.children.filter((c) => c.className === 'cc-preview-dim').length, 1);
  DPV.close();
});

test("the page opens it from a waiting call's row once the card is folded, in place of the editor's diff", () => {
  assert.match(PAGE, /entry\.previews = !!DPV && NEW_LOOK && item\.state === 'running' && !!item\.permissionItem && !!HR && HR\.freed\(item, card\)\n\s*&& !!item\.change && \(item\.change\.kind === 'edit' \|\| item\.change\.kind === 'write'\);/);
  /* Shown there through the folded card's own rule (claude-row-waits.js opensDiff), which a row that previews is one of. */
  assert.match(PAGE, /if \(entry\.diffAct\) entry\.diffAct\.hidden = !P\.opensDiff\(item, AGENT\) && !\(HR && HR\.opensDiff\(item, card, AGENT\)\);/);
  assert.match(PAGE, /if \(entry\.previews && !\(WO && entry\.diffAct\.classList\.contains\(WO\.OPENS_TEXT\)\)\) \{ previewChange\(entry\); return; \}/);
  assert.match(PAGE, /drawChange\(rows, change, false, MARKS \? MARKS\.signOf : null, null\);/);
  assert.match(PAGE, /const DPV = AGENT === 'Claude Code' && window\.ClaudeDiffPreview \? window\.ClaudeDiffPreview : null;/);
  /* The box's own opening goes through the row's Open diff (claude-diff-fold.js). */
  assert.match(PAGE, /DF\.opens\(entry\.diffBox, \(\) => \(!entry\.diffAct\.hidden \? \{ label: entry\.diffAct\.getAttribute\('aria-label'\), run: \(\) => entry\.diffAct\.click\(\) \} : null\)\);/);
});

test("the dialog's look and its place in the page's files", () => {
  assert.match(CSS, /\.cc-preview-dim \{\s*position: fixed;\s*inset: 0;\s*z-index: 1000;[\s\S]*?padding: 8px;\s*background: var\(--cc-scrim\);/);
  assert.match(CSS, /\.cc-preview \{[\s\S]*?width: calc\(100vw - 32px\);\s*max-width: 1400px;\s*min-height: 120px;\s*max-height: calc\(100vh - 16px\);[\s\S]*?border: 1px solid var\(--at-float-border\);\s*border-radius: 12px;[\s\S]*?background: var\(--vscode-editor-background\);\s*box-shadow: var\(--at-float-shadow\);/);
  assert.match(CSS, /\.cc-preview-head \{[\s\S]*?gap: 8px;\s*margin-bottom: 8px;\s*padding: 3px 3px 3px 16px;/);
  assert.match(CSS, /\.cc-preview-close \{[\s\S]*?width: 28px;\s*height: 28px;[\s\S]*?padding: 6px;[\s\S]*?border-radius: 8px;/);
  assert.match(CSS, /\.cc-preview-body \{[\s\S]*?padding-bottom: calc\(1\.5 \* var\(--vscode-chat-font-size, 13px\) - 5px\);/);
  assert.ok(at('claude-diff-preview.js') < at('chat.js'));
  assert.ok(at('claude-diff-preview.css') > at('claude-look.css'));
});
