// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a chat page keeps for its conversation in its saved state goes to the page that opens in its place, as when a new
 * conversation's tab is opened again under its title after a reload (src/ui/views-carry.js, chat/index.js retitleTab):
 * the page reports it ('viewsKept'), the panel keeps the last, the reopening holds it, and the next panel of that
 * conversation writes it into its page (data-views), which starts from it when it has nothing saved.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const carry = require('../../src/ui/views-carry');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const conversation = (id) => ({ id, engine: 'claude', cwd: '/w/app', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {} });
const open = (id) => {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conversation(id), listModels: async () => [], respond() {} });
  return { panel, chat };
};

test('views are held once for the next page of their conversation, as an object of bounded size', () => {
  carry.hold('ses_viewscarry000000000001', { outline: true, foldedRequests: ['r1'] });
  assert.deepEqual(carry.take('ses_viewscarry000000000001'), { outline: true, foldedRequests: ['r1'] });
  assert.equal(carry.take('ses_viewscarry000000000001'), null, 'given once');
  carry.hold('ses_viewscarry000000000002', {});
  carry.hold('ses_viewscarry000000000003', ['outline']);
  carry.hold('', { outline: true });
  carry.hold('ses_viewscarry000000000004', { planNotes: 'x'.repeat(carry.MAX_BYTES) });
  assert.deepEqual(['2', '3', '4'].map((n) => carry.take(`ses_viewscarry00000000000${n}`)), [null, null, null], 'nothing, not an object, or too large');
});

test('a panel keeps what its page reports, and the next panel of the conversation gives it to its page', () => {
  const id = 'ses_viewscarry000000000010';
  const before = open(id);
  try {
    before.panel.fromPage({ type: 'viewsKept', views: { outline: true, planAnswered: ['p1'] } });
    assert.deepEqual(before.chat.pageViews, { outline: true, planAnswered: ['p1'] });
    before.panel.fromPage({ type: 'viewsKept', views: 'not views' });
    assert.equal(before.chat.pageViews, null, 'what is not views keeps nothing');
    before.panel.fromPage({ type: 'viewsKept', views: { outline: true } });
    carry.hold(id, before.chat.pageViews);
  } finally { before.chat.dispose(); }
  const after = open(id);
  try {
    assert.deepEqual(after.chat.givenViews, { outline: true });
    assert.match(after.panel.webview.html, /<body [^>]*data-conversation="ses_viewscarry000000000010"[^>]* data-views="\{&quot;outline&quot;:true\}">/);
  } finally { after.chat.dispose(); }
  const plain = open('ses_viewscarry000000000011');
  try { assert.doesNotMatch(plain.panel.webview.html, /data-views=/, 'a page with nothing given has no data-views'); } finally { plain.chat.dispose(); }
});

test('the reopening under the title holds the page\'s views; the page starts from them with nothing saved, and reports what it keeps', () => {
  assert.match(INDEX, /if \(chat && chat\.pageViews\) require\('\.\/src\/ui\/views-carry'\)\.hold\(id, chat\.pageViews\);\n[\s\S]{0,200}vscode\.openWith', ap\.uriOf\(id, title\)/);
  assert.match(PAGE, /given = Object\.keys\(own\)\.length \? null : JSON\.parse\(document\.body\.dataset\.views \|\| 'null'\);/, 'only with nothing saved for the conversation');
  assert.match(PAGE, /api\.setState\(window\.ViewState\.put\(api\.getState\(\) \|\| \{\}, id, given, AGENT\)\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'viewsKept', views: now \}\);/, 'at once');
  assert.match(PAGE, /function keep\(patch\) \{[\s\S]{0,400}api\.postMessage\(\{ type: 'viewsKept', views: window\.ViewState\.own\(api\.getState\(\)/, 'and with each change');
});
