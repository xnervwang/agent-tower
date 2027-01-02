// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long paste on a Claude Code or OpenCode page goes with the message as a Pasted text attachment, as on Claude Code's
 * panel. The tests cover when a paste becomes one (media/composer.js pasteAttaches), the limit of a message
 * (pasteTooLarge), the card in the box, which opens the text in an editor tab named Attachment and is removed with its
 * ×, what a screen reader hears, and what goes to the agent: a text file named Pasted text, marked pasted (media/chat.js pasteText, ChatPanel extraOf, openPasted).
 * A Codex page's box takes every paste, as Codex's own does. On every agent's page an image in the box opens in the
 * page's viewer from its card, as an image in the conversation does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const fake = require('./codex-fake-page');
const chatText = require('./page-text');
const { fire } = fake;
/* The page's elements, whose closest() also finds the × of a card by its button[data-remove]. */
const el = (tag, cls, text) => {
  const e = fake.el(tag, cls, text);
  const own = e.closest.bind(e);
  e.closest = (sel) => {
    if (sel !== 'button[data-remove]') return own(sel);
    for (let n = e; n; n = n.parent) if (n.tagName === 'BUTTON' && n.dataset.remove) return n;
    return null;
  };
  return e;
};
const icon = (n) => el('span', `codicon codicon-${n}`);

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const words = (n, line = '') => (line ? Array.from({ length: Math.ceil(n / line.length) }, () => line).join('').slice(0, n) : 'x'.repeat(n));

test('a paste goes as Pasted text past 50,000 characters, or when long and it would take the box past them', () => {
  assert.equal(C.PASTE_NAME, 'Pasted text');
  assert.equal(C.pasteAttaches({ box: 0, text: words(6000) }), false, '6,000 characters stay in the box');
  assert.equal(C.pasteAttaches({ box: 0, text: words(50000) }), false, 'exactly the limit stays');
  assert.equal(C.pasteAttaches({ box: 0, text: words(50001) }), true, 'over the limit by itself');
  assert.equal(C.pasteAttaches({ box: 49200, text: words(900) }), true, 'long and over the limit with the box');
  assert.equal(C.pasteAttaches({ box: 49990, text: words(20) }), false, 'short words on one line stay, whatever the box holds');
  assert.equal(C.pasteAttaches({ box: 49990, text: 'a\nb\nc\nd and some more' }), true, 'more than two line breaks make it long');
  assert.equal(C.pasteAttaches({ box: 49990, text: 'a\nb\nc' }), false, 'fewer than 20 characters stay');
  assert.equal(C.pasteAttaches({ box: 50000, text: words(19) }), false);
  assert.equal(C.pasteAttaches({ box: 50000, selected: 1000, text: words(900) }), false, 'the selection it replaces is not counted');
  assert.equal(C.pasteAttaches({ box: 0, text: `  ${words(50000)}\n\n` }), false, 'trimmed first');
  assert.equal(C.pasteAttaches({ box: 0, text: 'abcd\r\n'.repeat(10000) }), false, 'a CR LF counts as one character: 60,000 are 49,999 once trimmed');
  assert.equal(C.pasteAttaches({ box: 0, text: 'abcd\r\n'.repeat(10001) }), true);
});

test('a paste that would take a message past 150 KB, or its window less 50,000, adds nothing and says why', () => {
  assert.equal(C.pasteTooLarge(150000), '');
  assert.equal(C.pasteTooLarge(160000), 'That paste is 10 KB over the limit of 150 KB for this message · nothing was added, paste less or @-mention a file');
  assert.equal(C.pasteTooLarge(150001), 'That paste is 1 KB over the limit of 150 KB for this message · nothing was added, paste less or @-mention a file');
  assert.equal(C.pasteTooLarge(160000, 1000000), C.pasteTooLarge(160000), 'a window over 200,000 tokens keeps the limit');
  assert.equal(C.pasteTooLarge(80000, 128000), 'That paste is 2 KB over the limit of 78 KB for this message · nothing was added, paste less or @-mention a file');
  assert.equal(C.pasteTooLarge(60000, 64000), 'That paste is 10 KB over the limit of 50 KB for this message · nothing was added, paste less or @-mention a file');
});

/* chat.js's message box attachments, its paste and the paste's card, as the page has them, on an `agent`'s page whose
   agent takes text files when `text`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const parts = () => [
  slice('  function renderAttachments() {', '\n  /* The banner at the top of the message box'),
  slice('  /* A paste of words that goes with the message as a Pasted text attachment', '  attachFile.addEventListener(\'change\''),
  slice('  input.addEventListener(\'paste\', (e) => {', '\n  /* A drop anywhere on the page'),
  slice('  attachEl.addEventListener(\'click\', (e) => {', '\n  /* On a Codex page "+" opens its menu'),
].join('\n');

function page(agent = 'Claude Code', { text = true, contextWindow = 0 } = {}) {
  const input = el('textarea');
  input.selectionStart = 0;
  input.selectionEnd = 0;
  input.setRangeText = (rep, from, to) => {
    input.value = input.value.slice(0, from) + rep + input.value.slice(to);
    input.selectionStart = input.selectionEnd = from + rep.length;
  };
  const attachEl = el('div');
  const said = [];
  const banners = [];
  const posted = [];
  const documents = [];
  const images = [];
  const selections = [];
  const opened = [];
  const deps = {
    AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', caps: { text, pdf: true, images: true, files: true }, input, attachEl, documents, images, selections, C,
    head: contextWindow ? { contextWindow } : { status: 'idle' }, CM: null, el, icon, imageLabel: (i) => i.name,
    renderCtx: () => {}, paintSend: () => {}, openImage: (img) => opened.push(img), addFiles: () => {},
    showLeftOut: (note) => { if (note) banners.push(note); }, sayToReader: (w) => said.push(w),
    heldDocuments: () => documents.map((d) => d.size), messageRoom: () => ({ images: 0, max: 0 }), takes: () => ({ images: true, files: true, pdf: true, text }),
    api: { postMessage: (m) => posted.push(m) }, saveDraftSoon: () => {},
  };
  const names = Object.keys(deps);
  /* A stand-in for the page's putBox (media/chat.js) that sets the value and the caret directly; pasteHeld is the
     test's own. */
  const putBox = (next, caret) => { input.value = next; input.selectionStart = input.selectionEnd = caret; return false; };
  const made = new Function(...names, 'putBox', `let attSeq = 0;\nlet pasteHeld = new Map();\n${parts()}\nreturn { renderAttachments };`)(...names.map((n) => deps[n]), putBox);
  const paste = (words) => fire(input, 'paste', { clipboardData: { items: [], getData: (t) => (t === 'text/plain' ? words : '') } });
  return { input, attachEl, said, banners, posted, documents, images, opened, paste, ...made };
}
const chipOf = (p) => p.attachEl.children.find((c) => /\batt-pasted\b/.test(c.className));
const decoded = (b64) => Buffer.from(b64, 'base64').toString('utf8');

for (const agent of ['Claude Code', 'OpenCode']) {
  test(`${agent}: 6,000 characters go in the box, 60,000 become a Pasted text card that opens its words, and its × takes it away`, () => {
    const p = page(agent);
    assert.equal(p.paste(words(6000)).prevented, false, 'the box takes 6,000 characters');
    assert.equal(p.documents.length, 0);

    const long = words(60000, 'line of a long paste\r\n');
    const ev = p.paste(long);
    assert.equal(ev.prevented, true, 'the box does not take it');
    assert.equal(p.input.value, '');
    assert.equal(p.documents.length, 1);
    const [doc] = p.documents;
    const text = long.replace(/\r\n/g, '\n');
    assert.deepEqual([doc.kind, doc.name, doc.mediaType, doc.pasted, doc.text, doc.size], ['text', 'Pasted text', 'text/plain', true, text, Buffer.byteLength(text)]);
    assert.equal(decoded(doc.data), text, 'it goes as the bytes of its words, line breaks as \\n');
    assert.deepEqual(p.said, ['Attached Pasted text']);

    const chip = chipOf(p);
    assert.ok(chip, 'a card in the box');
    assert.match(chip.className, /\batt-chip att-document att-pasted opens\b/);
    assert.deepEqual([chip.title, chip.getAttribute('role'), chip.getAttribute('aria-label'), chip.tabIndex], ['Pasted text', 'button', 'Pasted text', 0]);
    assert.equal(chip.children.find((c) => /att-name/.test(c.className)).textContent, 'Pasted text');

    fire(p.attachEl, 'click', { target: chip });
    assert.deepEqual(p.posted, [{ type: 'openPasted', text }], 'a click opens its words');
    fire(p.attachEl, 'keydown', { target: chip, key: 'Enter' });
    fire(p.attachEl, 'keydown', { target: chip, key: ' ' });
    fire(p.attachEl, 'keydown', { target: chip, key: 'a' });
    assert.equal(p.posted.length, 3, 'Enter and Space open it, another key does not');

    const x = chip.children.find((c) => /att-remove/.test(c.className));
    fire(p.attachEl, 'click', { target: x });
    assert.equal(p.documents.length, 0);
    assert.equal(chipOf(p), undefined);
    assert.deepEqual(p.said, ['Attached Pasted text', 'Removed Pasted text']);
    assert.equal(p.posted.length, 3, 'its × opens nothing');
  });
}

for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
  test(`${agent}: an image card in the box opens the page's viewer on a click, Enter or Space; its × removes the image without opening it`, () => {
    const p = page(agent);
    p.images.push({ id: 7, mediaType: 'image/png', data: 'iVBORw0K', name: 'image.png', url: 'data:image/png;base64,iVBORw0K' });
    p.renderAttachments();
    const chip = p.attachEl.children.find((c) => /\batt-image\b/.test(c.className));
    assert.ok(chip, 'a card in the box');
    assert.match(chip.className, /\batt-chip att-image zoomable\b/, 'marked zoomable, like an image in the conversation');
    assert.deepEqual([chip.getAttribute('role'), chip.getAttribute('aria-label'), chip.tabIndex], ['button', 'image.png', 0], 'a button in the Tab order, named for a screen reader');
    const thumb = chip.children.find((c) => c.tagName === 'IMG');
    const name = chip.children.find((c) => /att-name/.test(c.className));
    const x = chip.children.find((c) => /att-remove/.test(c.className));
    /* The page's img reflects its src into its attribute; the stand-in element does not. */
    thumb.setAttribute('src', thumb.src);

    assert.equal(fire(p.attachEl, 'mousedown', { target: thumb, button: 0 }).prevented, true, 'a press on it leaves the focus in the box');
    assert.equal(fire(p.attachEl, 'mousedown', { target: x, button: 0 }).prevented, false, 'a press on its × does not');
    assert.equal(fire(p.attachEl, 'mousedown', { target: thumb, button: 2 }).prevented, false, 'a press with another mouse button does not either');

    assert.equal(fire(p.attachEl, 'click', { target: thumb }).prevented, true);
    fire(p.attachEl, 'click', { target: name });
    assert.deepEqual(p.opened, [thumb, thumb], 'a click on the thumbnail or on the name opens that image');
    fire(p.attachEl, 'keydown', { target: chip, key: 'Enter' });
    fire(p.attachEl, 'keydown', { target: chip, key: ' ' });
    fire(p.attachEl, 'keydown', { target: chip, key: 'a' });
    fire(p.attachEl, 'keydown', { target: x, key: 'Enter' });
    assert.equal(p.opened.length, 4, 'Enter and Space on the card open it; other keys, and Enter on its ×, do not');

    fire(p.attachEl, 'click', { target: x });
    assert.equal(p.opened.length, 4, 'its × opens nothing');
    assert.equal(p.images.length, 0, 'its × removes the image');
    assert.equal(p.attachEl.children.length, 0);
  });
}

test('an image\'s card in the box shows the zoom-in pointer, its × a button\'s, and has the Pasted text card\'s focus ring', () => {
  assert.match(CSS, /\.att-chip\.att-image\.zoomable \{\n {2}cursor: zoom-in;\n\}/);
  assert.match(CSS, /\nbutton \{[^}]*\n {2}cursor: pointer;/, 'the × has a button\'s pointer cursor');
  assert.match(CSS, /\.att-chip\.att-image:focus-visible \{\n {2}outline: var\(--at-focus-outline, 1px solid var\(--vscode-focusBorder\)\);\n {2}outline-offset: -1px;\n\}/);
  assert.doesNotMatch(PAGE, /LOOK === 'codex' && e\.target\.closest\('\.att-image'\)/, 'on every agent\'s page, not only Codex\'s');
});

test('a long paste replaces the selection; one past the limit or with no room adds nothing and says why', async () => {
  const p = page();
  p.input.value = 'keep this, CUT, and this';
  p.input.selectionStart = 11;
  p.input.selectionEnd = 14;
  assert.equal(p.paste(words(60000)).prevented, true);
  /* The selection goes once the paste is over (media/chat.js pasteText). */
  await settle();
  assert.equal(p.input.value, 'keep this, , and this');
  assert.equal(p.documents.length, 1);

  const q = page();
  assert.equal(q.paste(words(160000)).prevented, true, 'the box does not take it either');
  assert.equal(q.documents.length, 0);
  assert.deepEqual(q.banners, ['That paste is 10 KB over the limit of 150 KB for this message · nothing was added, paste less or @-mention a file']);
  q.paste(words(100000));
  assert.equal(q.documents.length, 1);
  q.paste(words(60000));
  assert.equal(q.documents.length, 1, 'the pastes held count toward the limit');
  assert.equal(q.banners.length, 2);

  const small = page('Claude Code', { contextWindow: 64000 });
  small.paste(words(60000));
  assert.equal(small.documents.length, 0, 'a smaller window, a smaller limit');

  const full = page();
  for (let i = 0; i < 8; i++) full.documents.push({ id: 100 + i, kind: 'text', name: `f${i}.txt`, size: 10 });
  full.paste(words(60000));
  assert.equal(full.documents.length, 8);
  assert.deepEqual(full.banners, ['Couldn’t attach Pasted text because a message can have at most 8 PDF and text files.']);
});

test('a Codex page\'s box takes every paste, as does a page whose agent takes no text files', () => {
  const cx = page('Codex');
  assert.equal(cx.paste(words(60000)).prevented, false);
  assert.equal(cx.documents.length, 0);
  const plain = page('OpenCode', { text: false });
  assert.equal(plain.paste(words(60000)).prevented, false);
  assert.equal(plain.documents.length, 0);
});

test('the message carries the paste as a text file marked pasted, and the card has a pointer and a focus ring', () => {
  assert.match(PAGE, /msg\.documents = documents\.map\(\(d\) => \(\{ kind: d\.kind, name: d\.name, mediaType: d\.mediaType, data: d\.data, (?:[^\n]*, )?\.\.\.\(d\.pasted \? \{ pasted: true \} : \{\}\)(?:, [^\n]*)? \}\)\);/);
  assert.match(CSS, /\.att-chip\.att-pasted \{\n {2}cursor: pointer;\n\}/);
  assert.match(CSS, /\.att-chip\.att-pasted:focus-visible \{\n {2}outline: var\(--at-focus-outline, 1px solid var\(--vscode-focusBorder\)\);\n {2}outline-offset: -1px;\n\}/);
});

test('the panel sends a Pasted text to the agent marked pasted, and opens its words in a read-only tab named Attachment', async () => {
  const vscode = createFakeVscode();
  const opened = [];
  vscode.workspace.openTextDocument = async (uri) => { opened.push(uri); return { uri }; };
  vscode.window.showTextDocument = async () => {};
  const panel = createFakePanel();
  const sent = [];
  const conversation = { engine: 'claude', on() { return () => {}; }, send(text, extra) { sent.push([text, extra]); }, abort() {}, dispose() {},
    attachments: () => ({ images: true, files: true, selection: true, pdf: true, text: true }) };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  await settle();
  const data = Buffer.from('pasted words\n'.repeat(10)).toString('base64');
  const extra = chat.extraOf({ documents: [{ kind: 'text', name: 'Pasted text', mediaType: 'text/plain', data, pasted: true }, { kind: 'text', name: 'notes.txt', mediaType: 'text/plain', data }] });
  assert.deepEqual(extra.documents, [{ kind: 'text', name: 'Pasted text', mediaType: 'text/plain', data, pasted: true }, { kind: 'text', name: 'notes.txt', mediaType: 'text/plain', data }]);

  panel.fromPage({ type: 'openPasted', text: 'the whole paste\n' });
  await settle();
  assert.equal(opened.length, 1);
  assert.match(opened[0].path, /^\/[a-z0-9]+\/Attachment $/, 'named Attachment with nothing after it, as the panel names it');
  panel.fromPage({ type: 'openPasted', text: '  ' });
  await settle();
  assert.equal(opened.length, 1, 'nothing to open');
  chat.dispose();
});
