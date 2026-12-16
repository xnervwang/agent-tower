// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message sent in a chat page that has only just opened: an Enter or a click on the send button before the page's
 * scripts have run is kept by the page's inline script (src/ui/early-keys.js), and one before the page has heard the
 * host's commands, caps and composer settings is kept by media/early-send.js; either is done as it was pressed once
 * the page has heard them, so that the message goes, a command the host carries out (/tasks) runs in the page, and the
 * box keeps its words with no new line meanwhile.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const keys = require('../../src/ui/early-keys');
const rebuild = require('../../src/ui/page-rebuild');
const ES = require('../../media/early-send.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

class FakeEvent {
  constructor(type, o = {}) {
    this.type = type;
    this.cancelable = o.cancelable === true;
    this.defaultPrevented = false;
    this.stopped = false;
  }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
  stopImmediatePropagation() { this.stopped = true; }
}
class FakeKeyboardEvent extends FakeEvent {
  constructor(type, o = {}) {
    super(type, o);
    for (const k of ['key', 'code', 'ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'isComposing', 'keyCode']) this[k] = o[k];
    this.ctrlKey = !!o.ctrlKey; this.metaKey = !!o.metaKey; this.altKey = !!o.altKey; this.shiftKey = !!o.shiftKey; this.isComposing = !!o.isComposing;
    this.keyCode = o.keyCode || 0;
  }
}

/*
 * A page: a window whose capture listeners see each event first, as the window's are the first a browser calls, and
 * the message box and its form, whose own listeners come after. listen() gives them the listeners that stand for
 * chat.js's, at once unless `own` is false (a page whose scripts have not run): Enter in the box is a send, prevented
 * and counted in `sent`, unless `ctrlEnter` has Ctrl+Enter send; the box's input events go in `typed` and the form's
 * submits in `submitted`.
 */
function page({ text = '', ctrlEnter = false, own = true } = {}) {
  const capture = {};
  const win = {
    Event: FakeEvent,
    KeyboardEvent: FakeKeyboardEvent,
    addEventListener(type, fn, use) { assert.equal(use, true, 'a capture listener'); (capture[type] = capture[type] || []).push(fn); },
    removeEventListener(type, fn, use) { if (use === true) capture[type] = (capture[type] || []).filter((f) => f !== fn); },
    listening: (type) => (capture[type] || []).length,
  };
  const element = (id) => {
    const own = {};
    return {
      id,
      addEventListener(type, fn) { (own[type] = own[type] || []).push(fn); },
      dispatchEvent(ev) {
        ev.target = this;
        for (const fn of (capture[ev.type] || []).slice()) { fn(ev); if (ev.stopped) return !ev.defaultPrevented; }
        for (const fn of (own[ev.type] || []).slice()) { fn(ev); if (ev.stopped) break; }
        return !ev.defaultPrevented;
      },
    };
  };
  const input = Object.assign(element('input'), { value: text, selectionStart: text.length,
    setRangeText(t, start, end) { this.value = this.value.slice(0, start) + t + this.value.slice(end); this.selectionStart = start + t.length; } });
  const form = element('composer');
  const sent = [];
  const typed = [];
  const submitted = [];
  const listen = () => {
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      if (ctrlEnter && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      sent.push({ text: input.value, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey });
    });
    input.addEventListener('input', () => typed.push(input.value));
    form.addEventListener('submit', (e) => { e.preventDefault(); submitted.push(input.value); });
  };
  if (own) listen();
  win.document = { getElementById: (id) => (id === 'input' ? input : id === 'composer' ? form : null) };
  /* A key pressed in the box: the event, to read whether the box took it. */
  const press = (key, o = {}) => { const ev = new FakeKeyboardEvent('keydown', { key, cancelable: true, ...o }); input.dispatchEvent(ev); return ev; };
  const click = () => { const ev = new FakeEvent('submit', { cancelable: true }); form.dispatchEvent(ev); return ev; };
  return { win, input, form, sent, typed, submitted, press, click, listen, element };
}
const bundle = (es) => { for (const type of ['reset', 'sound', 'options', 'commands', 'caps', 'selection', 'composer', 'models']) es.hear(type); };

test('before the page\'s scripts run, the first Enter in the box is kept with the words and the caret, and starts no new line', () => {
  const p = page({ text: 'Hello there', own: false });
  keys.earlyKeys(p.win);
  const first = p.press('Enter');
  assert.equal(first.defaultPrevented, true, 'no new line in the box');
  p.input.value = 'Hello there, again';
  const second = p.press('Enter', { ctrlKey: true });
  assert.equal(second.defaultPrevented, true, 'a second one adds no line either');
  const kept = p.win.ChatEarlyKeys.take();
  assert.deepEqual(kept, { key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, text: 'Hello there', at: 11 }, 'the first is kept, as it was pressed');
  assert.equal(p.win.listening('keydown') + p.win.listening('submit'), 0, 'take() stops the keeping');
  assert.equal(p.press('Enter').defaultPrevented, false, 'after it the inline script leaves Enter to the page');
  assert.equal(p.win.ChatEarlyKeys.take(), null, 'nothing more is kept');
});

test('before the page\'s scripts run, Shift+Enter, an Enter an input method takes and keys elsewhere are left alone', () => {
  const p = page({ text: 'two\nlines', own: false });
  keys.earlyKeys(p.win);
  assert.equal(p.press('Enter', { shiftKey: true }).defaultPrevented, false, 'Shift+Enter starts its line');
  assert.equal(p.press('Enter', { isComposing: true }).defaultPrevented, false, 'an input method composing');
  assert.equal(p.press('Enter', { keyCode: 229 }).defaultPrevented, false, 'an input method\'s key');
  assert.equal(p.press('a').defaultPrevented, false, 'a letter');
  const filter = p.element('filter');
  const ev = new FakeKeyboardEvent('keydown', { key: 'Enter', cancelable: true });
  filter.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, false, 'Enter in another field');
  const elsewhere = new FakeEvent('submit', { cancelable: true });
  p.element('search').dispatchEvent(elsewhere);
  assert.equal(elsewhere.defaultPrevented, false, 'another form');
  assert.equal(p.win.ChatEarlyKeys.take(), null, 'none of them was kept');
});

test('before the page\'s scripts run, a click on the send button does not submit the form: it is kept with the box\'s words', () => {
  const p = page({ text: 'Send me', own: false });
  keys.earlyKeys(p.win);
  const ev = p.click();
  assert.equal(ev.defaultPrevented, true, 'the form is not submitted');
  assert.deepEqual(p.win.ChatEarlyKeys.take(), { button: true, text: 'Send me' });
});

test('the keeping runs in the page\'s one inline script, as its own source text, after the watch for scripts that do not arrive', () => {
  const html = rebuild.watchScript('abc', keys.inline());
  const m = /^<script nonce="abc">([\s\S]*)<\/script>$/.exec(html);
  assert.ok(m, 'one inline script with the nonce');
  assert.ok(m[1].indexOf('scriptNotDelivered') >= 0 && m[1].indexOf('ChatEarlyKeys') > m[1].indexOf('scriptNotDelivered'), 'after the watch');
  const p = page({ text: 'From the inline script', own: false });
  // eslint-disable-next-line no-new-func
  new Function('window', 'acquireVsCodeApi', m[1])(p.win, () => ({ postMessage() {} }));
  assert.equal(typeof p.win.ChatEarlyKeys.take, 'function');
  p.press('Enter');
  assert.equal(p.win.ChatEarlyKeys.take().text, 'From the inline script');
  assert.equal(rebuild.watchScript('abc').includes('ChatEarlyKeys'), false, 'without it, the watch alone');
});

test('a page that has not heard the host\'s commands, caps and composer settings keeps Enter, and sends once it has', () => {
  const p = page({ text: '/tasks' });
  const updates = [];
  const done = [];
  const es = ES.create({ win: p.win, input: p.input, form: p.form, update: () => updates.push(p.input.value), done: (w) => done.push(w) });
  assert.equal(es.open(), false);
  const ev = p.press('Enter', { metaKey: true });
  assert.equal(ev.defaultPrevented, true, 'no new line meanwhile');
  assert.equal(p.sent.length, 0, 'the page\'s own Enter does not see it yet');
  assert.equal(p.press('Enter').defaultPrevented, true, 'a second Enter is kept back too');
  es.hear('reset');
  es.hear('commands');
  es.hear('caps');
  assert.equal(p.sent.length, 0, 'not before the composer settings');
  es.hear('composer');
  assert.equal(es.open(), true);
  assert.deepEqual(updates, ['/tasks'], 'the command menu catches up with the words first');
  assert.deepEqual(p.sent, [{ text: '/tasks', ctrlKey: false, metaKey: true, altKey: false }], 'then the Enter goes to the page as it was pressed, once');
  assert.deepEqual(done, ['key']);
  assert.equal(p.win.listening('keydown') + p.win.listening('submit'), 0, 'and the page no longer keeps anything');
  p.input.value = 'next';
  p.press('Enter');
  bundle(es);
  assert.deepEqual(p.sent.map((s) => s.text), ['/tasks', 'next'], 'from then on Enter sends at once, and a later round of settings does nothing more');
});

test('the Enter pressed before the page\'s scripts ran is sent once the page has heard from the host', () => {
  const p = page({ text: 'Early message', own: false });
  keys.earlyKeys(p.win);
  p.press('Enter');
  p.listen();
  const es = ES.create({ win: p.win, input: p.input, form: p.form, keeper: p.win.ChatEarlyKeys, update: () => {} });
  assert.equal(p.win.listening('keydown'), 1, 'the inline script\'s keeping has stopped; the page\'s own goes on');
  assert.deepEqual(es.kept(), { key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, text: 'Early message', at: 13 });
  bundle(es);
  assert.deepEqual(p.sent.map((s) => s.text), ['Early message']);
  assert.equal(p.input.value, 'Early message', 'with no line added');
});

test('a kept Enter for words the box no longer holds is dropped; one the page leaves to the box puts its new line at the caret', () => {
  const p = page({ text: 'first words' });
  const done = [];
  const es = ES.create({ win: p.win, input: p.input, form: p.form, update: () => {}, done: (w) => done.push(w) });
  p.press('Enter');
  p.input.value = 'a saved draft';
  bundle(es);
  assert.deepEqual(done, ['gone']);
  assert.equal(p.sent.length, 0);

  const q = page({ text: 'one two', ctrlEnter: true });
  const how = [];
  const es2 = ES.create({ win: q.win, input: q.input, form: q.form, update: () => {}, done: (w) => how.push(w) });
  q.input.selectionStart = 3;
  q.press('Enter');
  assert.equal(q.input.value, 'one two', 'kept: no line yet');
  bundle(es2);
  assert.deepEqual(how, ['line'], 'Ctrl+Enter sends here, so the Enter was a new line');
  assert.equal(q.input.value, 'one\n two');
  assert.deepEqual(q.typed, ['one\n two'], 'and the box is told it changed');
  assert.equal(q.sent.length, 0);
});

test('a click on the send button before the page has heard from the host submits the form once it has', () => {
  const p = page({ text: 'Clicked early' });
  const es = ES.create({ win: p.win, input: p.input, form: p.form, update: () => {} });
  const ev = p.click();
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(p.submitted, [], 'not yet');
  bundle(es);
  assert.deepEqual(p.submitted, ['Clicked early']);

  const q = page({ text: 'Clicked before the scripts', own: false });
  keys.earlyKeys(q.win);
  q.click();
  q.listen();
  const es2 = ES.create({ win: q.win, input: q.input, form: q.form, keeper: q.win.ChatEarlyKeys, update: () => {} });
  bundle(es2);
  assert.deepEqual(q.submitted, ['Clicked before the scripts']);
});

test('Shift+Enter and an input method\'s Enter are the box\'s even before the page has heard from the host', () => {
  const p = page({ text: 'a' });
  const es = ES.create({ win: p.win, input: p.input, form: p.form, update: () => {} });
  assert.equal(p.press('Enter', { shiftKey: true }).defaultPrevented, false, 'Shift+Enter starts its line');
  p.press('Enter', { isComposing: true });
  assert.equal(p.sent.length, 1, 'an Enter an input method takes reaches the page\'s own keys');
  assert.equal(es.kept(), null, 'neither is kept');
  assert.equal(ES.pressOf({ key: 'Tab', text: '' }), null, 'a press of anything else is not taken');
  assert.equal(ES.pressOf(null), null);
});

test('the host answers the page\'s ready with every message the page waits for', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const types = panel.posted.map((m) => m.type);
    for (const need of ES.NEEDS) assert.ok(types.includes(need), `${need} comes with the page's state`);
    const html = panel.webview.html;
    const inline = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/);
    assert.ok(inline && inline[1].includes('ChatEarlyKeys') && html.indexOf(inline[0]) < html.indexOf('<textarea id="input"'), 'the page keeps early keys from before its box is drawn');
    assert.ok(html.indexOf('media/early-send.js') > 0 && html.indexOf('media/early-send.js') < html.indexOf('media/chat.js'), 'and loads early-send.js before chat.js');
  } finally { chat.dispose(); }
});

test('chat.js makes its keeping after its own message listener, takes the inline script\'s press and tells it each message\'s type once the page has taken it', () => {
  const main = PAGE.indexOf("window.addEventListener('message', (e) => gate.put(e.data || {}));");
  const made = PAGE.indexOf('window.EarlySend.create({ win: window, input, form, update: () => updateMenu(), keeper: window.ChatEarlyKeys })');
  const told = PAGE.indexOf('function earlyHeard(type) { if (ES2) ES2.hear(type); }');
  assert.ok(PAGE.includes('P.messageGate((m) => { try { takeMessage(m); } finally { earlyHeard(m.type); } }'), 'each message is told once it is taken');
  const ready = PAGE.lastIndexOf("api.postMessage({ type: 'ready', tz, bookmarks: [...marked] });");
  assert.ok(main > 0 && made > main && told > made && ready > told, { main, made, told, ready });
  assert.ok(pageAt('early-send.js') > 0 && pageAt('early-send.js') < pageAt('chat.js'), 'loaded before the page script');
});
