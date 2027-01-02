// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Every page of a chat tab whose conversation has not opened, is waiting or is being taken back offers Try again
 * (src/host/chat-editor.js), which does what picking the conversation in a list again does; an opening that is stuck
 * is given up for another (session-manager.js abandon()). The tab also tries again on its own: once each time the
 * conversation host comes back (deps.onReconnect), and once the VS Code window that had the conversation lets go of it
 * (deps.holderOf). The opening block shows Try again only once an opening has waited TRY_AGAIN_MS; one that opens
 * sooner never shows it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { createLocks } = require('../../src/host/locks');
const { uriOf } = require('../../src/host/agenttower-source');

const A = '3f2b6c1e-0000-4000-8000-00000000c0a1';
const GONE = () => Object.assign(new Error('the conversation host went away'), { code: 'disconnected' });

/* A tab's provider over a real session manager whose openings each wait, fail or open as `behave(n)` says for the
   n-th one: 'ok', 'hang' (until the test settles it through `calls[n]`) or an Error. */
function harness({ behave = () => 'ok', locked = false, deps = {}, manager: managerDeps = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-again-'));
  const other = createLocks({ dir, pid: 7777, alive: () => true });
  if (locked) other.acquire(A);
  const mine = createLocks({ dir, pid: 1000, alive: (pid) => pid === 7777 });
  const calls = [];
  const manager = createSessionManager({
    locks: mine,
    info: async (id) => ({ id, title: 'Saved title', cwd: '/w', status: 'idle' }),
    makeConversation: () => new Promise((resolve, reject) => {
      const n = calls.length;
      const listeners = new Set();
      const conv = { n, disposed: 0, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, send() {}, abort() {}, dispose() { conv.disposed++; } };
      calls.push({ conv, open: () => resolve(conv), fail: (e) => reject(e) });
      const how = behave(n);
      if (how === 'ok') resolve(conv);
      else if (how instanceof Error) reject(how);
    }),
    ...managerDeps,
  });
  const shown = [];
  const reconnects = new Set();
  const busy = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { const v = { panel, entry, dispose() {} }; shown.push(v); return v; },
    focus: () => {},
    busy: async (id, pid) => { busy.push(pid); return false; },
    onReconnect: (fn) => { reconnects.add(fn); return { dispose: () => reconnects.delete(fn) }; },
    ...deps,
  });
  const hostBack = () => { for (const fn of [...reconnects]) fn(); };
  return { manager, provider, shown, calls, other, mine, busy, hostBack, reconnects };
}

const flush = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const resolveTab = (provider, panel, uri = uriOf(A)) => provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
const offers = (panel) => /<button id="atTryAgain" class="at-try-again" type="button">Try again<\/button>/.test(panel.webview.html);
const press = (panel) => panel.fromPage({ type: 'tryAgain' });

test('row 1: the opening block offers Try again only once the opening has waited 10 seconds, and pressing it gives that opening up for another', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = harness({ behave: (n) => (n === 0 ? 'hang' : 'ok') });
  const panel = control.panel();
  const done = resolveTab(s.provider, panel);
  await flush();
  assert.ok(!offers(panel) && !/<script/.test(panel.webview.html), 'at first the block alone, running no script');
  t.mock.timers.tick(3000);
  assert.match(panel.webview.html, /at-splash-why/, 'after 3 s it says what it waits for');
  assert.ok(!offers(panel), 'but offers nothing yet');
  t.mock.timers.tick(6999);
  assert.ok(!offers(panel), 'nor just before 10 s');
  t.mock.timers.tick(1);
  assert.ok(offers(panel), 'at 10 s, Try again under the block');
  assert.match(panel.webview.html, /script-src 'nonce-[^']+'/, 'whose script runs by its nonce');
  assert.strictEqual(panel.webview.options.enableScripts, true);
  press(panel);
  await flush();
  await done;
  assert.strictEqual(s.calls.length, 2, 'a second opening began');
  assert.strictEqual(s.shown.length, 1, 'and the tab opened the conversation');
  assert.strictEqual(s.manager.get(A).conversation, s.calls[1].conv);
  s.calls[0].open();
  await flush();
  assert.strictEqual(s.calls[0].conv.disposed, 1, 'the opening given up, once it opens after all, is closed again');
  assert.strictEqual(s.manager.get(A).conversation, s.calls[1].conv, 'and the conversation open here is the second one');
  assert.strictEqual(s.other.holder(A), 1000, 'whose lock this window still has');
});

test('row 1: an opening that ends within 10 seconds never shows Try again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = harness({ behave: () => 'hang' });
  const panel = control.panel();
  const done = resolveTab(s.provider, panel);
  await flush();
  t.mock.timers.tick(9000);
  s.calls[0].open();
  await done;
  t.mock.timers.tick(5000);
  assert.strictEqual(s.shown.length, 1);
  assert.ok(!offers(panel));
  assert.strictEqual(s.calls.length, 1, 'one opening, nothing given up');
});

test('row 1: a stuck opening gives itself up once when the host comes back, and again only once it is stuck again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = harness({ behave: (n) => (n < 2 ? 'hang' : 'ok') });
  const panel = control.panel();
  const done = resolveTab(s.provider, panel);
  await flush();
  s.hostBack();
  await flush();
  assert.strictEqual(s.calls.length, 1, 'an opening under 10 s old is an ordinary one, left as it is');
  t.mock.timers.tick(10000);
  assert.ok(offers(panel));
  s.hostBack();
  await flush();
  assert.strictEqual(s.calls.length, 2, 'the stuck one is given up for another as the host comes back');
  assert.ok(!offers(panel), 'and the page is the block again');
  s.hostBack();
  await flush();
  assert.strictEqual(s.calls.length, 2, 'the new one is not stuck: nothing more');
  t.mock.timers.tick(10000);
  assert.ok(offers(panel), 'once it is stuck too, Try again again');
  press(panel);
  await done;
  assert.strictEqual(s.calls.length, 3);
  assert.strictEqual(s.shown.length, 1);
});

test('row 2: the opening after taking a conversation back from before a reload shows the block, what it waits for, and Try again once it is stuck', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let s = null;
  s = harness({ locked: true, behave: (n) => (n === 0 ? 'hang' : 'ok'),
    deps: { ownWindow: () => true, openingStage: () => 'its history', busy: async () => { s.other.release(A); return true; } } });
  const panel = control.panel();
  const done = resolveTab(s.provider, panel);
  await flush();
  assert.match(panel.webview.html, /Reopening this conversation from before the window reloaded/, 'the page says it takes the conversation back');
  assert.strictEqual(s.calls.length, 1, 'and the opening after it is under way');
  t.mock.timers.tick(3000);
  assert.match(panel.webview.html, /<div class="at-splash-why">Waiting for its history<\/div>/, 'after 3 s the block says what that opening waits for');
  t.mock.timers.tick(7000);
  assert.ok(offers(panel), 'after 10 s it offers Try again');
  press(panel);
  await done;
  assert.strictEqual(s.shown.length, 1, 'which opens it');
});

test('row 3: the page of a conversation another window has offers Try again, and opens it once that window lets it go, while its notification waits', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let s = null;
  s = harness({ locked: true, deps: { busy: () => new Promise(() => {}), holderOf: (id) => s.mine.holder(id) } });
  const panel = control.panel();
  const done = resolveTab(s.provider, panel);
  await flush();
  assert.match(panel.webview.html, /open in another VS Code window/);
  assert.ok(offers(panel), 'Try again under the words');
  t.mock.timers.tick(4000);
  assert.strictEqual(s.shown.length, 0, 'nothing while that window has it');
  s.other.release(A);
  t.mock.timers.tick(2000);
  await done;
  assert.strictEqual(s.shown.length, 1, 'once it lets go, the tab opens it on its own');
});

test('row 3: Try again pressed while the notification waits tries at once, without asking again; pressed on the page left, it asks again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let s = null;
  s = harness({ locked: true, deps: { busy: (id, pid) => { s.busy.push(pid); return new Promise(() => {}); }, holderOf: (id) => s.mine.holder(id) } });
  const panel = control.panel();
  resolveTab(s.provider, panel);
  await flush();
  assert.deepStrictEqual(s.busy, [7777], 'the notification asks once');
  press(panel);
  await flush();
  assert.deepStrictEqual(s.busy, [7777], 'Try again tries at once, and while the window still has it the notification already up is not asked again');
  assert.match(panel.webview.html, /open in another VS Code window/);
  assert.ok(offers(panel), 'the page keeps Try again');
  press(panel);
  await flush();
  assert.deepStrictEqual(s.busy, [7777, 7777], 'pressed on that page, it is as picking the conversation in a list again, which asks');
  s.other.release(A);
  t.mock.timers.tick(2000);
  await flush();
  assert.strictEqual(s.shown.length, 1, 'and it opens once that window lets go');
  t.mock.timers.tick(10000);
  await flush();
  assert.deepStrictEqual(s.busy, [7777, 7777], 'once, without asking again');
});

test('row 4: "the conversation host went away" offers Try again, and tries once each time the host comes back', async () => {
  const s = harness({ behave: (n) => (n < 2 ? GONE() : 'ok') });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  assert.match(panel.webview.html, /This conversation could not be opened: the conversation host went away<\/p>/);
  assert.ok(offers(panel), 'with Try again');
  await flush();
  assert.strictEqual(s.calls.length, 1, 'no attempt on its own while the host has not come back');
  s.hostBack();
  await flush();
  assert.strictEqual(s.calls.length, 2, 'one as the host comes back');
  assert.ok(offers(panel), 'which failed too: the page and its Try again are back');
  await flush();
  assert.strictEqual(s.calls.length, 2, 'and nothing more until the host comes back again');
  press(panel);
  await flush();
  assert.strictEqual(s.calls.length, 3);
  assert.strictEqual(s.shown.length, 1, 'Try again opens it');
});

test('row 4: an opening that fails for want of the host after the host came back meanwhile tries again at once, once', async () => {
  const s = harness({ behave: (n) => (n === 0 ? 'hang' : n === 1 ? GONE() : 'ok') });
  const panel = control.panel();
  resolveTab(s.provider, panel);
  await flush();
  s.hostBack();
  s.calls[0].fail(GONE());
  await flush();
  assert.strictEqual(s.calls.length, 2, 'the failure came after the host was back: one more attempt');
  assert.match(panel.webview.html, /the conversation host went away/, 'which failed again and stays on the page');
  await flush();
  assert.strictEqual(s.calls.length, 2, 'not a loop');
});

test('row 5: a conversation an earlier background process has offers Try again and still opens once that process lets go', async () => {
  let released = null;
  const s = harness({ behave: (n) => (n === 0 ? Object.assign(new Error('an earlier background process still has it'), { code: 'leaseHeld' }) : 'ok'),
    deps: { onReleased: (id, fn) => { released = fn; return { dispose() {} }; } } });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  assert.ok(offers(panel));
  released();
  await flush();
  assert.strictEqual(s.shown.length, 1);
});

test('row 6: a page with a button for its reason has Try again after that button, as a secondary one, and each does its own', async () => {
  let ran = 0;
  const s = harness({ behave: (n) => (n === 0 ? Object.assign(new Error('Claude Code is not installed.'), { code: 'notFound', notInstalled: true, engine: 'claude' }) : 'ok'),
    deps: { failAction: () => ({ label: 'Install Claude Code', text: 'Claude Code is not installed.', run: () => { ran++; } }) } });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  const html = panel.webview.html;
  assert.match(html, /<button id="failAction" type="button">Install Claude Code<\/button><button id="atTryAgain" class="at-try-again" type="button">Try again<\/button>/, 'the action first, Try again after it');
  assert.match(html, /#failAction:not\(\.at-try-again\) \{[^}]*background: var\(--vscode-button-background\)/, 'the action in the primary colours');
  assert.match(html, /\.at-try-again \{[^}]*background: var\(--vscode-button-secondaryBackground, transparent\)/, 'Try again in the secondary ones');
  panel.fromPage({ type: 'failAction' });
  await flush();
  assert.strictEqual(ran, 1);
  assert.strictEqual(s.calls.length, 1, 'the action does not open it');
  press(panel);
  await flush();
  assert.strictEqual(s.shown.length, 1, 'Try again does');
});

test('row 7: a page for any other reason offers Try again and tries once as the host comes back', async () => {
  const s = harness({ behave: (n) => (n < 2 ? Object.assign(new Error('No engine has conversation x.'), { code: 'notFound' }) : 'ok') });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  assert.ok(offers(panel));
  s.hostBack();
  await flush();
  assert.strictEqual(s.calls.length, 2);
  press(panel);
  await flush();
  assert.strictEqual(s.shown.length, 1);
});

/* A history page (deps.heldPage) that records the banners it is given. */
function heldStub() {
  const pages = [];
  const heldPage = (panel, held) => {
    const v = { held, banners: [held.banner], banner(b) { v.banners.push(b); }, refresh() {}, dispose() { v.disposed = true; } };
    pages.push(v);
    return v;
  };
  return { pages, heldPage };
}

test('rows 8 and 9: a history page of a conversation open elsewhere tries again once as the host comes back', async () => {
  const h = heldStub();
  const s = harness({ behave: (n) => (n === 0 ? Object.assign(new Error('This conversation is open in Claude Code. Close it there to continue it here.'), { code: 'elsewhere', where: 'Claude Code' }) : 'ok'),
    deps: { heldPage: h.heldPage } });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  assert.strictEqual(h.pages.length, 1);
  assert.strictEqual(h.pages[0].banners[0].retry, true, 'its banner has the button');
  s.hostBack();
  await flush();
  assert.strictEqual(s.calls.length, 2, 'tried again as the host came back');
  assert.strictEqual(s.shown.length, 1);
});

test('row 10: a Codex conversation that could not resume keeps its banner and tries again once as the host comes back', async () => {
  const h = heldStub();
  const s = harness({ behave: (n) => (n === 0 ? new Error('no rollout found for thread id x') : 'ok'), deps: { heldPage: h.heldPage, engineOf: () => 'codex' } });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  assert.strictEqual(h.pages[0].banners[0].error, true, "Codex's red row");
  s.hostBack();
  await flush();
  assert.strictEqual(s.shown.length, 1);
});

test('row 11: a retry that is stuck offers Try again again after 10 seconds, on the block and on a history page\'s banner', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  {
    const s = harness({ behave: (n) => (n === 0 ? GONE() : n === 1 ? 'hang' : 'ok') });
    const panel = control.panel();
    await resolveTab(s.provider, panel);
    press(panel);
    await flush();
    assert.ok(!offers(panel), 'the retry shows the block');
    t.mock.timers.tick(10000);
    assert.ok(offers(panel), 'stuck: Try again on it');
    press(panel);
    await flush();
    assert.strictEqual(s.calls.length, 3, 'which gives that retry up for another');
    assert.strictEqual(s.shown.length, 1);
  }
  {
    const h = heldStub();
    const s = harness({ behave: (n) => (n === 0 ? Object.assign(new Error('x'), { code: 'elsewhere', where: 'Claude Code' }) : n === 1 ? 'hang' : 'ok'), deps: { heldPage: h.heldPage } });
    const panel = control.panel();
    await resolveTab(s.provider, panel);
    const view = h.pages[0];
    view.held.retry();
    await flush();
    assert.deepStrictEqual(view.banners.at(-1), { text: 'Opening this conversation here…', retry: true, busy: true });
    t.mock.timers.tick(10000);
    assert.deepStrictEqual(view.banners.at(-1), { text: 'Opening this conversation here…', retry: true, busy: false }, 'stuck: its button in use again');
    view.held.retry();
    await flush();
    assert.strictEqual(s.calls.length, 3);
    assert.strictEqual(s.shown.length, 1);
  }
});

test('row 12: a chat page that could not be shown offers Try again, which lets go of the conversation and opens it again', async () => {
  let throws = true;
  const s = harness({ deps: { show: (panel, entry) => { if (throws) { throws = false; throw new Error('the page broke'); } s.shown.push({ panel, entry }); return { dispose() {} }; } } });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  assert.match(panel.webview.html, /The chat page could not be shown: the page broke<\/p>/);
  assert.ok(offers(panel));
  press(panel);
  await flush();
  assert.strictEqual(s.calls[0].conv.disposed, 1, 'the conversation was let go of here');
  assert.strictEqual(s.calls.length, 2, 'and opened again');
  assert.strictEqual(s.shown.length, 1, 'its page shown');
});

test('row 13: a tab that names no conversation has nothing to try again', async () => {
  const s = harness();
  const panel = control.panel();
  await resolveTab(s.provider, panel, vscode.Uri.from({ scheme: 'agenttowerchat-session', path: '/../x' }));
  assert.match(panel.webview.html, /has no valid conversation id/);
  assert.ok(!/Try again/.test(panel.webview.html));
});

test('a closed tab stops looking whether the other window let go, and the provider stops hearing the host once disposed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let looks = 0;
  let s = null;
  s = harness({ locked: true, deps: { holderOf: (id) => { looks++; return s.mine.holder(id); } } });
  const panel = control.panel();
  await resolveTab(s.provider, panel);
  await flush();
  t.mock.timers.tick(2000);
  const seen = looks;
  assert.ok(seen > 0, 'it looks');
  panel.dispose();
  t.mock.timers.tick(10000);
  assert.strictEqual(looks, seen, 'and no longer once the tab closed');
  assert.strictEqual(s.reconnects.size, 1);
  s.provider.dispose();
  assert.strictEqual(s.reconnects.size, 0);
});
