// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A question whose row no longer asks it says so on a line under its row line, at the head of the Answer view, and on
 * the status line beside the buttons as before. In a low panel the status line is below what the view shows, and the
 * question would read as one still waiting for an answer. The page runs here on stand-ins for its elements.
 */
const fs = require('fs');
const path = require('path');
const vmod = require('vm');

/* The view's page, every script of it in turn in one context, as the webview runs them. */
function runPage(html) {
  const scripts = [...html.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const make = (id) => ({
    id, children: [], style: {}, className: '', listeners: {}, value: '', disabled: false, open: false, own: '', placeholder: '',
    get textContent() { return this.own + this.children.map((c) => c.textContent).join(''); },
    set textContent(v) { this.own = String(v); this.children = []; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    setAttribute() {},
    focus() {},
  });
  const els = {};
  for (const m of html.matchAll(/id="([\w-]+)"/g)) els[m[1]] = make(m[1]);
  const heard = [];
  const window = { addEventListener: (type, fn) => { if (type === 'message') heard.push(fn); } };
  const document = { getElementById: (id) => els[id], createElement: () => make(''), createTextNode: (t) => Object.assign(make(''), { own: String(t) }) };
  const context = vmod.createContext({ window, self: window, document, Intl, acquireVsCodeApi: () => ({ postMessage() {} }) });
  window.document = document;
  for (const s of scripts) vmod.runInContext(s, context);
  return { els, post: (data) => heard.forEach((fn) => fn({ data })) };
}

module.exports = async ({ eq, root }) => {
  const { AnswerView } = require(path.join(root, 'src', 'answer-view.js'));
  const { textFor } = require(path.join(root, 'src', 'conversations-text.js'));
  const posted = [];
  const v = new AnswerView({ send() {}, open() {}, age: () => '1m', clock: () => '10:00' });
  v.setLanguage('en');
  v.resolveWebviewView({ webview: { options: {}, html: '', postMessage: (m) => posted.push(m), onDidReceiveMessage() {} }, onDidDispose() {} });
  const html = v.html();
  const at = (id) => html.indexOf(`id="${id}"`);
  eq([at('row') >= 0 && at('row') < at('gone'), at('gone') >= 0 && at('gone') < at('question')], [true, true],
    'the page has a line between the row line and the question for a question no longer asked');

  /* With no question chosen, the view cannot tell whether any row asks one: its words hold either way, rather than
     sending the reader to the list for a question it may not have. */
  eq([textFor('en').answerEmpty, textFor('zh-cn').answerEmpty],
    ['When a conversation asks you something, click its question on the left to answer it here.', '有对话问你问题时，点左边的问题，在这里回答。'],
    'before a question is chosen, the Answer view says where questions come from, true also while no row asks one');
  eq(html.includes(`<div id="empty">${textFor('en').answerEmpty}</div>`), true, 'and the page starts with those words');
  eq(fs.readFileSync(path.join(root, 'docs', 'conversations-panel.md'), 'utf8').includes(`\`${textFor('en').answerEmpty}\``), true,
    'the handbook quotes those words');

  const page = runPage(html);
  const gone = () => page.els.gone || { textContent: '(no such line)', style: { display: '(no such line)' } };
  const last = () => posted.filter((m) => m.type === 'show').slice(-1)[0];
  const q = { sourceId: 'codex', sessionId: 'S', row: '1', rowTitle: 'Pick the branch', question: 'Main or hotfix?', since: 1000, running: true };
  v.show(q);
  page.post(last());
  eq([last().gone, gone().textContent, gone().style.display], ['', '', 'none'], 'while the row asks it, that line is empty and hidden');

  const t = textFor('en');
  v.revise(() => null);
  page.post(last());
  eq([last().gone, gone().textContent, gone().style.display, page.els.status.textContent, page.els.text.disabled],
    [t.answerGone, t.answerGone, '', t.answerGone, true],
    'once the row no longer asks it, the line under the row line says so, the status line still does, and the box takes nothing');

  v.revise((k) => Object.assign({}, q, { key: k }));
  page.post(last());
  eq([last().gone, gone().textContent, gone().style.display], ['', '', 'none'], 'the line goes once the row asks it again');

  let caret = 0;
  page.els.text.focus = () => { caret++; };
  page.post({ type: 'focus', key: last().key });
  page.post({ type: 'focus', key: 'another question' });
  eq(caret, 1, 'told to, the page puts the caret in the box of the question it shows, and only that one');

  v.setRestricted(true);
  page.post(last());
  eq([last().gone, gone().style.display, page.els.status.textContent], ['', 'none', t.answerRestricted],
    'in Restricted Mode a question still asked keeps that line hidden; the status line says why it cannot be sent');
};
