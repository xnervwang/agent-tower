// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Answer view's box takes Alt+Enter (Option+Enter on a Mac) as a new line, as the chat pages' boxes do
 * (chat/media/enter-keys.js altEnterIn, which the view's page embeds), and sends nothing with it; Ctrl+Enter and
 * Cmd+Enter still send. The page runs here on stand-ins for its elements.
 */
const fs = require('fs');
const path = require('path');
const vmod = require('vm');

/* The view's page, every script of it in turn in one context, as the webview runs them. */
function runPage(html) {
  const scripts = [...html.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const make = (id) => {
    const e = {
      id, children: [], style: {}, className: '', listeners: {}, value: '', disabled: false, open: false, own: '', placeholder: '',
      selectionStart: 0, selectionEnd: 0, scrollHeight: 0, scrollTop: 0,
      get textContent() { return this.own + this.children.map((c) => c.textContent).join(''); },
      set textContent(v) { this.own = String(v); this.children = []; },
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
      dispatchEvent(ev) { (this.listeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
      setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
      setAttribute() {},
      focus() {},
    };
    return e;
  };
  const els = {};
  for (const m of html.matchAll(/id="([\w-]+)"/g)) els[m[1]] = make(m[1]);
  const sent = [];
  const heard = [];
  const window = { addEventListener: (type, fn) => { if (type === 'message') heard.push(fn); } };
  const document = { getElementById: (id) => els[id], createElement: () => make(''), createTextNode: (t) => Object.assign(make(''), { own: String(t) }) };
  class Event { constructor(type) { this.type = type; } }
  const context = vmod.createContext({ window, self: window, document, Event, Intl, acquireVsCodeApi: () => ({ postMessage: (m) => sent.push(m) }) });
  window.document = document;
  for (const s of scripts) vmod.runInContext(s, context);
  const key = (box, k) => {
    const e = { key: 'Enter', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, keyCode: 13, defaultPrevented: false, ...k };
    e.preventDefault = () => { e.defaultPrevented = true; };
    (box.listeners.keydown || []).forEach((fn) => fn(e));
    return e;
  };
  return { els, sent, scripts, window, post: (data) => heard.forEach((fn) => fn({ data })), key };
}

module.exports = async ({ eq, root }) => {
  const { AnswerView } = require(path.join(root, 'src', 'answer-view.js'));
  const v = new AnswerView({ send() {}, open() {}, age: () => '1m', clock: () => '10:00' });
  v.setLanguage('en');
  const html = v.html();
  const keysFile = fs.readFileSync(path.join(root, 'chat', 'media', 'enter-keys.js'), 'utf8');
  const editFile = fs.readFileSync(path.join(root, 'chat', 'media', 'edit-keys.js'), 'utf8');
  const page = runPage(html);
  eq([page.scripts.length, page.scripts[1] === keysFile.replace(/<\/script/gi, '<\\/script'), page.scripts[2] === editFile.replace(/<\/script/gi, '<\\/script'),
    /^if \(window\.EditKeys\) window\.EditKeys\.install\(document, /.test(page.scripts[3])], [4, true, true, true],
    "the view's page embeds the chat pages' enter-keys.js after its own script, as the side bar's home page does, then the pages' edit-keys.js and its install");
  eq(typeof (page.window.EnterKeys || {}).altEnterIn, 'function', 'and the page then has EnterKeys');
  eq(typeof (page.window.EditKeys || {}).install, 'function', 'and EditKeys');

  page.post({ type: 'show', key: 'q1', can: true, busy: false, conversation: 'Task', row: 'Row 1', question: 'Main or hotfix?', draft: '', running: true, notRunning: '' });
  const box = page.els.text;
  box.value = 'one';
  box.selectionStart = box.selectionEnd = 3;
  const before = page.sent.length;
  const alt = page.key(box, { altKey: true });
  eq([box.value, box.selectionStart, alt.defaultPrevented], ['one\n', 4, true], 'Alt+Enter (Option+Enter on a Mac) starts a new line at the caret');
  const after = page.sent.slice(before);
  eq([after.some((m) => m.type === 'send'), after.filter((m) => m.type === 'draft').map((m) => m.text)], [false, ['one\n']],
    'sends nothing, and the draft keeps the new line');
  box.value = 'one\ntwo';
  box.dispatchEvent({ type: 'input' });
  page.key(box, { ctrlKey: true });
  eq(page.sent.filter((m) => m.type === 'send').map((m) => m.text), ['one\ntwo'], 'Ctrl+Enter still sends, the lines and all');
  page.key(box, { metaKey: true });
  eq(page.sent.filter((m) => m.type === 'send').length, 2, 'and so does Cmd+Enter');
  const shifted = page.key(box, { altKey: true, shiftKey: true });
  eq([box.value, shifted.defaultPrevented], ['one\ntwo', false], 'Shift+Alt+Enter is not the key');
};
