// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the side question box of a Claude Code page (media/side-question.js), as the Claude Code panel's: what each
 * answer is in its thread and the words for it, the history a question carries, the draft selected reply text makes, one
 * question asked at a time; and how the page opens it (/btw, the selection's bar, Ask Side Question About Reply Text).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SQ = require('../../media/side-question.js');
const P = require('../../media/chat.js');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

/* Just enough of a document for create(). */
class Node {
  constructor(tag, text) { this.tagName = tag; this.kids = []; this.attrs = {}; this.listeners = {}; this.text = text || ''; this.hidden = false; this.disabled = false; this.value = ''; this.classList = { toggle() {} }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...cs) { for (const c of cs) this.kids.push(c); }
  replaceChildren(...cs) { this.kids = cs; }
  insertBefore(c) { this.kids.unshift(c); }
  addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
  fire(k, ev = {}) { for (const fn of this.listeners[k] || []) fn({ preventDefault() {}, stopPropagation() {}, ...ev }); }
  focus() {}
  setSelectionRange() {}
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  all(test, out = []) { for (const c of this.kids) { if (test(c)) out.push(c); if (c.all) c.all(test, out); } return out; }
}
global.document = { createTextNode: (t) => new Node('#text', t) };
const el = (tag, cls, text) => { const n = new Node(tag, text); n.className = cls || ''; return n; };
const icon = (name) => el('i', `codicon codicon-${name}`);
const byClass = (root, cls) => root.all((n) => (` ${n.className} `).includes(` ${cls} `));

test('an answer, a note, no answer, an error and a withdrawn question, each as the panel shows it', () => {
  assert.deepEqual(SQ.entryOf('Why?', { response: 'Because.', synthetic: false }), { kind: 'answer', question: 'Why?', response: 'Because.' });
  assert.deepEqual(SQ.entryOf('Why?', { response: 'Because.', synthetic: false, fallbackNotice: 'Another model answered.' }),
    { kind: 'answer', question: 'Why?', response: 'Because.', fallbackNotice: 'Another model answered.' });
  assert.deepEqual(SQ.entryOf('Why?', { response: 'Rate limited', synthetic: true }), { kind: 'synthetic', question: 'Why?', notice: 'Rate limited' });
  assert.deepEqual(SQ.entryOf('Why?', { response: null, synthetic: false }), { kind: 'no-answer', question: 'Why?' });
  assert.deepEqual(SQ.entryOf('Why?', { response: '  ', synthetic: false }), { kind: 'no-answer', question: 'Why?' });
  assert.deepEqual(SQ.entryOf('Why?', { error: 'Side question superseded by a newer one', code: 'superseded' }), { kind: 'cancelled', question: 'Why?' });
  assert.deepEqual(SQ.entryOf('Why?', { error: 'Side question cancelled', code: 'cancelled' }), { kind: 'cancelled', question: 'Why?' });
  assert.deepEqual(SQ.entryOf('Why?', { error: 'This conversation is open in a terminal; close it there to continue it here.', code: 'elsewhere' }),
    { kind: 'error', question: 'Why?', message: 'This conversation is open in a terminal; close it there to continue it here.' });
  assert.equal(SQ.NO_ANSWER, "Claude didn't return an answer for this side question.");
  assert.equal(SQ.REPLACED, 'Replaced by your next question.');
  assert.equal(SQ.EMPTY, 'Asking here doesn’t interrupt Claude.');
  assert.equal(SQ.PENDING, 'Answering…');
});

test('a question carries the answers before it, and selected reply text starts one as a quote', () => {
  const thread = [SQ.entryOf('A?', { response: 'a' }), SQ.entryOf('B?', { error: 'x', code: 'failed' }), SQ.entryOf('C?', { response: 'c', fallbackNotice: 'n' })];
  assert.deepEqual(SQ.historyOf(thread), [{ question: 'A?', response: 'a' }, { question: 'C?', response: 'c', fallbackNotice: 'n' }]);
  assert.equal(SQ.quoteDraft('one\n\ntwo\n'), '> one\n>\n> two\n\n');
  assert.equal(SQ.quoteDraft('   '), '');
});

test('the box asks one question at a time: a newer one withdraws the one waiting, whose answer then says so', () => {
  const posted = [];
  const dock = el('div', 'dock');
  const box = SQ.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, dock, render: (t, md) => { t.text = md; } });
  assert.equal(box.isOpen(), false);
  box.open({ draft: SQ.quoteDraft('picked words') });
  assert.equal(box.isOpen(), true);
  const area = byClass(box.box, 'side-q-input')[0];
  assert.equal(area.value, '> picked words\n\n');
  assert.equal(byClass(box.box, 'side-q-msg')[0].text, SQ.EMPTY, 'empty, it says asking here does not interrupt');
  box.ask('First?');
  box.ask('Second?');
  assert.deepEqual(posted.map((m) => [m.type, m.question, m.history]), [['sideQuestion', 'First?', []], ['sideQuestion', 'Second?', []]]);
  box.answer({ id: posted[0].id, error: 'Side question superseded by a newer one', code: 'superseded' });
  box.answer({ id: posted[1].id, response: 'Yes.', synthetic: false });
  const words = byClass(box.box, 'side-q-exchange').map((x) => x.textContent);
  assert.deepEqual(words, ['First?' + SQ.REPLACED, 'Second?Yes.']);
  box.ask('Third?');
  assert.deepEqual(posted[2].history, [{ question: 'Second?', response: 'Yes.' }], 'the answers so far go with the next');
  byClass(box.box, 'side-q-clear')[0].fire('click');
  assert.deepEqual(posted[3], { type: 'cancelSideQuestion', id: posted[2].id }, 'clearing withdraws the one waiting');
  box.answer({ id: posted[2].id, response: 'late' });
  assert.equal(byClass(box.box, 'side-q-exchange').length, 0, 'and its answer is not shown after');
});

test('the page opens it from /btw, the selection\'s bar and the right-click item, where the conversation answers side questions', () => {
  assert.match(PAGE, /const asksAside = \(\) => !!SQ && caps\.sideQuestion === true;/);
  assert.match(PAGE, /caps\.sideQuestion = m\.sideQuestion === true;/);
  assert.match(PAGE, /if \(cc && asksAside\(\)\) own\(\{ name: 'btw', description: 'Ask a quick side question without interrupting Claude', icon: 'comment-discussion', over: true, run: \(\) => SQ\.open\(\) \}\);/);
  assert.match(PAGE, /const btw = asksAside\(\) \? \/\^\\\/btw\(\?:\\s\+\(\[\\s\\S\]\*\)\)\?\$\/i\.exec\(text\.trim\(\)\) : null;/);
  assert.match(PAGE, /SQ\.open\(\);\n\s*if \(btw\[1\] && btw\[1\]\.trim\(\)\) SQ\.ask\(btw\[1\]\);/);
  assert.match(PAGE, /selBar\.setAttribute\('aria-label', 'Selected text'\);/);
  assert.match(PAGE, /selBar\.append\(act\('Quote', quoteIntoBox\), askBtn\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'askAbout'\) \{\n\s*if \(asksAside\(\)\) SQ\.open\(\{ draft: window\.SideQuestion\.quoteDraft\(m\.text\) \}\);/);
  assert.deepEqual(P.menuContext({ selected: 'words', session: 's', aside: true }),
    { agentTowerChatSession: 's', agentTowerChatReplySelected: true, text: 'words', agentTowerChatSideQuestion: true });
  assert.equal(P.menuContext({ selected: 'words', session: 's' }).agentTowerChatSideQuestion, undefined);
  const cmd = PKG.contributes.commands.find((c) => c.command === 'agentTower.chat.askAboutSelection');
  assert.equal(cmd.title, 'Ask Side Question About Reply Text');
  assert.ok(PKG.contributes.menus['webview/context'].some((m) => m.command === 'agentTower.chat.askAboutSelection'
    && m.when === 'webviewId =~ /^agentTower\\.chat\\./ && agentTowerChatReplySelected && agentTowerChatSideQuestion && !agentTowerChatCodex'));
  assert.ok(pageAt('side-question.js') > 0);
  assert.ok(pageAt('side-question.js') < pageAt('chat.js'), 'loaded before chat.js');
});
