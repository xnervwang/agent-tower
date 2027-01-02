// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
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

const A = '3f2b6c1e-0000-4000-8000-00000000000a';

function setup({ locked = false, onBusy = null, ownWindow = null, titleOf = null, goesOn, refresh = null, gate = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ce-'));
  const other = createLocks({ dir, pid: 7777, alive: () => true });
  if (locked) other.acquire(A);
  const convs = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: (pid) => pid === 7777 }),
    info: async (id) => ({ id, title: 'Saved title', cwd: '/w', status: 'idle' }),
    goesOn,
    makeConversation: async () => {
      if (gate) await gate;
      const listeners = new Set();
      const c = { aborted: 0, disposed: 0, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, fire: (e) => listeners.forEach((f) => f(e)),
        send() {}, abort() { c.aborted++; }, dispose() { c.disposed++; } };
      convs.push(c);
      return c;
    },
  });
  const shown = [], focused = [], busy = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { const v = { panel, entry, disposed: 0, dispose() { v.disposed++; } }; shown.push(v); return v; },
    focus: (id) => focused.push(id),
    busy: async (id, pid) => { busy.push([id, pid]); return onBusy ? onBusy(other, provider) : false; },
    ...(ownWindow ? { ownWindow } : {}),
    ...(titleOf ? { titleOf } : {}),
    ...(refresh ? { refresh } : {}),
  });
  return { manager, provider, shown, focused, busy, convs };
}

const open = async (provider, uri, panel) => provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);

test('a chat tab opens its conversation, takes its title and reports focus', async () => {
  const s = setup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(s.shown.length, 1);
  assert.strictEqual(s.shown[0].entry.id, A);
  assert.strictEqual(panel.title, 'Saved title');
  assert.deepStrictEqual(s.focused, [A]);
  assert.strictEqual(s.manager.panelOf(A), panel);

  s.convs[0].fire({ type: 'title', title: 'Renamed by the agent' });
  assert.strictEqual(panel.title, 'Renamed by the agent');

  s.convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 5 });
  assert.strictEqual(s.manager.snapshot(A).unseen, true, 'nobody was said to be looking');
  panel.setActive(false);
  panel.setActive(true);
  assert.strictEqual(s.manager.snapshot(A).unseen, false, 'coming to the front marks it seen');
  assert.deepStrictEqual(s.focused, [A, A]);
});

test('a tab in front when its window gets the focus back marks its reply seen, as the Claude Code panel does once its window is looked at again; a tab behind keeps it', async () => {
  const changed = new vscode.EventEmitter();
  vscode.window.onDidChangeWindowState = changed.event;
  try {
    const s = setup();
    const panel = control.panel();
    await open(s.provider, uriOf(A), panel);
    vscode.window.state = { focused: false };
    s.convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 5 });
    assert.strictEqual(s.manager.snapshot(A).unseen, true, 'the reply landed while the window had no focus');
    vscode.window.state = { focused: true };
    changed.fire({ focused: true });
    assert.strictEqual(s.manager.snapshot(A).unseen, false, 'back in the window with the tab in front, it is seen');
    panel.setActive(false);
    s.convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 6 });
    vscode.window.state = { focused: false };
    changed.fire({ focused: false });
    vscode.window.state = { focused: true };
    changed.fire({ focused: true });
    assert.strictEqual(s.manager.snapshot(A).unseen, true, 'a tab behind another keeps its bell');
  } finally {
    delete vscode.window.onDidChangeWindowState;
    vscode.window.state = { focused: true };
  }
});

test('a tab that comes to the front of a focused window records when its page was shown, which the session list counts as seen; not while the window has no focus', async () => {
  const s = setup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  s.convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 5 });
  panel.setActive(false);
  const changes = [];
  const sub = s.manager.onDidChange((e) => changes.push(e && e.sessionId));
  const before = Date.now();
  panel.setActive(true);
  const shown = s.manager.snapshot(A).viewedAt;
  assert.ok(shown >= before && shown <= Date.now(), 'in front of a focused window, the time its page was shown');
  assert.ok(changes.includes(A), 'and the conversation is said to have changed, so the session list reads it');
  vscode.window.state.focused = false;
  try {
    panel.setActive(false);
    await new Promise((r) => setTimeout(r, 5));
    panel.setActive(true);
    assert.strictEqual(s.manager.snapshot(A).viewedAt, shown, 'in front of a window without the focus, nobody looked: the time stays');
  } finally { vscode.window.state.focused = true; sub.dispose(); }
  const none = setup().manager.snapshot(A);
  assert.ok(!none || !('viewedAt' in none), 'a conversation not open here has no such time');
});

test('a tab shows a long title as Claude Code\'s panel shortens its own, its first 24 characters and an ellipsis, with the marks around what is left', async () => {
  const { tabTitle } = require('../../src/host/chat-editor');
  assert.strictEqual(tabTitle('x'.repeat(25)), 'x'.repeat(25), 'up to 25 characters whole');
  assert.strictEqual(tabTitle('Python containers Markdown and CPython list memory'), 'Python containers Markdo…');
  assert.strictEqual(tabTitle(undefined), '');
  /* A fork's title keeps the " (fork)" or " (fork #n)" its agent ends it with, as the session list's row keeps it in
     view (src/page/session-row.js forkEnd): the rest is cut to fit 25 characters with it. */
  assert.strictEqual(tabTitle('Renamed by the window test (fork)'), 'Renamed by the wi… (fork)');
  assert.strictEqual(tabTitle('Look at the parser for a while (fork #12)'), 'Look at the p… (fork #12)', 'and OpenCode\'s numbered fork');
  assert.strictEqual(tabTitle('Sixteen chars ok then the rest (fork)'), 'Sixteen chars ok… (fork)', 'no space before the ellipsis where the cut ends on one');
  assert.strictEqual(tabTitle('Short one (fork)'), 'Short one (fork)', 'a fork that fits is whole');
  assert.strictEqual(tabTitle('A title that ends in fork but not its mark (forked)'), 'A title that ends in for…', 'other titles are cut as before');
  for (const t of ['Renamed by the window test (fork)', 'Look at the parser for a while (fork #12)']) assert.ok(tabTitle(t).length <= 25, t);
  const s = setup();
  s.provider.deps.label = (t) => `${t.title} \u{1F4E9}`;
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  s.convs[0].fire({ type: 'title', title: 'Python containers Markdown and CPython list memory' });
  assert.strictEqual(panel.title, 'Python containers Markdo… \u{1F4E9}');
});

test('a Codex conversation\'s tab is shortened as Claude Code\'s panel shortens a title, as every other tab is, and so is the resource it opens with', async () => {
  const ap = require('../../src/host/agenttower-source');
  const long = 'Budget check with Codex-only items';
  const s = setup();
  s.provider.deps.engineOf = (id) => (id === A ? 'codex' : '');
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  s.convs[0].fire({ type: 'title', title: long });
  assert.strictEqual(panel.title, 'Budget check with Codex-…', 'the tab shows the first 24 characters and an ellipsis');
  assert.strictEqual(ap.nameOfUri(ap.uriOf(A, long)), 'Budget check with Codex-…', 'its resource carries the same');
});

test('closing the tab disposes the page and closes the conversation', async () => {
  const s = setup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  s.convs[0].fire({ type: 'turnStart', at: 1 });
  panel.dispose();
  assert.strictEqual(s.shown[0].disposed, 1);
  assert.strictEqual(s.manager.has(A), false);
  assert.strictEqual(s.convs[0].aborted, 1);
});

test('a tab taking up a conversation opened here with no page reads its history again before its page is made', async () => {
  const order = [];
  let release = null;
  const s = setup({ goesOn: () => true, refresh: (id, entry) => { order.push(['refresh', id, !!entry]); return new Promise((r) => { release = r; }); } });
  await s.manager.openUnshown(A);
  const panel = control.panel();
  const opening = open(s.provider, uriOf(A), panel);
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(order, [['refresh', A, true]]);
  assert.strictEqual(s.shown.length, 0, 'no page before the history is read again');
  assert.strictEqual(s.manager.unshown(A), false, 'the tab takes it up while it reads');
  assert.strictEqual(s.manager.letGo(A), false, 'so that it is not let go of meanwhile');
  release();
  await opening;
  assert.strictEqual(s.shown.length, 1);
  assert.strictEqual(s.manager.panelOf(A), panel);
  assert.strictEqual(s.convs.length, 1, 'the conversation opened with no page is the one the tab shows');
});

test('a tab closed while it opens its conversation leaves it open for the tab opened again in its place, which sends to it', async () => {
  let release = null;
  const s = setup({ gate: new Promise((r) => { release = r; }) });
  const first = control.panel();
  const opening = open(s.provider, uriOf(A), first);
  await new Promise((r) => setImmediate(r));
  /* Closed and opened again, as src/host/orphan-tabs.js does with a tab VS Code had not resolved yet. */
  first.dispose();
  const again = control.panel();
  const reopening = open(s.provider, uriOf(A), again);
  release();
  await Promise.all([opening, reopening]);
  assert.strictEqual(s.convs.length, 1);
  assert.strictEqual(s.convs[0].disposed, 0, 'the conversation the new tab uses stays open here');
  assert.strictEqual(s.manager.panelOf(A), again);
  assert.deepStrictEqual(s.shown.map((v) => v.panel), [again], 'only the tab still open gets a page');
  assert.strictEqual(s.manager.get(A), s.shown[0].entry, 'its page has the conversation open here');
  again.dispose();
  assert.strictEqual(s.manager.has(A), false, 'closing that one closes it');
  assert.strictEqual(s.convs[0].disposed, 1);
});

test('a tab whose conversation was closed here before its page was made opens it again', async () => {
  const s = setup();
  const realOpen = s.manager.open;
  let once = true;
  s.manager.open = (id) => realOpen(id).then((r) => { if (once && r.ok) { once = false; s.manager.close(id); } return r; });
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(s.convs.length, 2, 'opened again after the first one was closed');
  assert.strictEqual(s.shown.length, 1);
  assert.strictEqual(s.shown[0].entry, s.manager.get(A), 'its page has the conversation open here');
  assert.strictEqual(s.shown[0].entry.conversation, s.convs[1]);
  assert.strictEqual(s.manager.panelOf(A), panel);
});

test('a tab opening a conversation the usual way reads nothing again', async () => {
  const asked = [];
  const s = setup({ goesOn: () => true, refresh: (id) => { asked.push(id); } });
  await open(s.provider, uriOf(A), control.panel());
  assert.deepStrictEqual(asked, []);
  assert.strictEqual(s.shown.length, 1);
});

test('a tab closed while the history is read again lets go of the conversation, and makes no page', async () => {
  let release = null;
  const s = setup({ goesOn: () => true, refresh: () => new Promise((r) => { release = r; }) });
  await s.manager.openUnshown(A);
  const panel = control.panel();
  const opening = open(s.provider, uriOf(A), panel);
  await new Promise((r) => setImmediate(r));
  panel.dispose();
  release();
  await opening;
  assert.strictEqual(s.shown.length, 0);
  assert.strictEqual(s.manager.has(A), false);
  assert.strictEqual(s.convs[0].aborted, 0, 'its turn goes on where it runs');
});

test('a failed read again still gives the tab its page', async () => {
  const s = setup({ goesOn: () => true, refresh: async () => { throw new Error('history gone'); } });
  await s.manager.openUnshown(A);
  await open(s.provider, uriOf(A), control.panel());
  assert.strictEqual(s.shown.length, 1);
});

test('closing the tab of a conversation that goes on without it leaves its running turn running', async () => {
  const s = setup({ goesOn: () => true });
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  s.convs[0].fire({ type: 'turnStart', at: 1 });
  panel.dispose();
  assert.strictEqual(s.shown[0].disposed, 1);
  assert.strictEqual(s.manager.has(A), false);
  assert.strictEqual(s.convs[0].aborted, 0);
});

test('a conversation running in another window is not opened here unless taken over', async () => {
  const s = setup({ locked: true });
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(s.shown.length, 0);
  assert.match(panel.webview.html, /This conversation is open in another VS Code window/);
  assert.match(panel.webview.html, /Take over here/);
  assert.match(panel.webview.html, /default-src 'none'/);
  assert.deepStrictEqual(s.busy, [[A, 7777]]);
});

test('once the other window lets go, the same tab opens the conversation', async () => {
  const s = setup({ locked: true, onBusy: (other) => { other.release(A); return true; } });
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.deepStrictEqual(s.busy, [[A, 7777]]);
  assert.strictEqual(s.shown.length, 1);
  assert.strictEqual(s.manager.panelOf(A), panel);
});

test('while this window takes back its own conversation, the tab says it is opening it, not that another window has it', async () => {
  let page = '';
  const panel = control.panel();
  const s = setup({ locked: true, ownWindow: (id) => id === A, onBusy: (other) => { page = panel.webview.html; other.release(A); return true; } });
  await open(s.provider, uriOf(A), panel);
  assert.match(page, /Reopening this conversation from before the window reloaded/);
  assert.doesNotMatch(page, /Take over here/);
  assert.deepStrictEqual(s.busy, [[A, 7777]], 'busy still does the taking back');
  assert.strictEqual(s.shown.length, 1);
});

test('a URI that names no conversation, and a tab closed while it opened', async () => {
  const s = setup();
  const bad = control.panel();
  await open(s.provider, vscode.Uri.from({ scheme: 'agenttowerchat-session', path: '/../x' }), bad);
  assert.match(bad.webview.html, /has no valid conversation id/);

  const panel = control.panel();
  const p = open(s.provider, uriOf(A), panel);
  panel.dispose();
  await p;
  assert.strictEqual(s.shown.length, 0);
  assert.strictEqual(s.manager.has(A), false, 'the conversation it started opening is closed again');
});

test('a page that fails to draw leaves a message in the tab', async () => {
  const s = setup();
  s.provider.deps.show = () => { throw new Error('no media folder'); };
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.match(panel.webview.html, /could not be shown: no media folder/);
});

test("a tab gets its conversation's known title before the conversation opens, and keeps it when another window holds the conversation", async () => {
  const s = setup({ locked: true, titleOf: (id) => (id === A ? 'Listed title' : '') });
  const panel = control.panel();
  panel.title = A;
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(s.shown.length, 0, 'the conversation did not open here');
  assert.strictEqual(panel.title, 'Listed title', 'the busy page keeps the title VS Code saves for the next window');
});

test("a tab's resource holds the session id, then the title, and the id still reads back from it", () => {
  const { sessionOfUri } = require('../../src/host/agenttower-source');
  const u = uriOf(A, 'Fix the build / tests\nnow');
  assert.strictEqual(u.path, `/${A}/Fix the build \u2215 tests now`);
  assert.strictEqual(sessionOfUri(u), A);
  assert.strictEqual(uriOf(A, '  ').path, `/${A}/New conversation`, 'without a title the resource ends in New conversation');
  assert.strictEqual(sessionOfUri({ scheme: u.scheme, path: `/${A}` }), A, 'the id reads back from a resource saved without a title');
  assert.strictEqual(sessionOfUri(uriOf(A)), A);
  assert.strictEqual(uriOf(A, 'Python containers Markdown and CPython list memory').path, `/${A}/Python containers Markdo\u2026`,
    'the title as the tab shows it, so that a tab restored after a reload and not shown since reads as it did');
});

/* A conversation whose engine throws `elsewhere` (src/engines/contract.js) while `held.error` is set, a history page
   that records what the editor tells it, and a released event the test fires. */
function heldSetup({ error = { where: 'the terminal interface on pts/3 in ~/proj', retryable: true, engine: 'codex' }, page = true, engineOf = null } = {}) {
  const held = { error, tries: 0 };
  const manager = createSessionManager({
    info: async (id) => ({ id, title: 'Saved title', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      held.tries++;
      if (held.error) throw Object.assign(new Error(`This conversation is open in ${held.error.where || 'another Codex process'}`), { code: 'elsewhere', ...held.error });
      return { on: () => () => {}, send() {}, abort() {}, dispose() {} };
    },
  });
  const views = [], shown = [];
  const released = new Set();
  const changed = new Set();
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { const v = { panel, entry, dispose() {} }; shown.push(v); return v; },
    focus: () => {},
    busy: async () => false,
    ...(engineOf ? { engineOf } : {}),
    heldPage: page ? (panel, h) => {
      const v = { panel, held: h, banners: [h.banner], refreshed: 0, disposed: 0,
        banner(b) { v.banners.push(b); }, refresh() { v.refreshed++; }, dispose() { v.disposed++; } };
      views.push(v);
      return v;
    } : () => null,
    onReleased: (id, fn) => { const e = { id, fn }; released.add(e); return { dispose: () => released.delete(e) }; },
    onHeldChanged: (id, fn) => { const e = { id, fn }; changed.add(e); return { dispose: () => changed.delete(e) }; },
    heldReadMs: 30,
  });
  const release = (id) => Promise.all([...released].filter((e) => e.id === id).map((e) => e.fn()));
  const change = (id) => { for (const e of [...changed]) if (e.id === id) e.fn(); };
  return { manager, provider, held, views, shown, released, release, changed, change };
}
const tick = () => new Promise((r) => setImmediate(r));

test('a Codex conversation another program has open shows its history under Codex\'s banner, and opens in the same tab once it is let go', async () => {
  const s = heldSetup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(s.shown.length, 0, 'not opened here');
  assert.strictEqual(s.manager.has(A), false);
  assert.strictEqual(s.views.length, 1);
  assert.strictEqual(s.views[0].panel, panel);
  assert.strictEqual(s.views[0].held.sessionId, A);
  assert.strictEqual(s.views[0].held.engine, 'codex');
  assert.deepStrictEqual(s.views[0].banners[0], { text: 'This is open in another app\nClose it there to continue here.', retry: true, busy: false }, 'Codex\'s words, whichever program has it');
  assert.strictEqual(panel.title, '', 'no title was known, and none is made up');
  assert.strictEqual(s.released.size, 1, 'it listens for the program to let go');

  s.held.error = null;
  await s.release(A);
  assert.deepStrictEqual(s.views[0].banners[1], { text: 'Opening this conversation here…', retry: true, busy: true }, 'the banner says it is opening');
  assert.strictEqual(s.views[0].disposed, 1, 'the history page goes');
  assert.strictEqual(s.shown.length, 1);
  assert.strictEqual(s.shown[0].panel, panel, 'the same tab');
  assert.strictEqual(s.manager.panelOf(A), panel);
  assert.strictEqual(s.released.size, 0, 'and stops listening');
  assert.strictEqual(s.provider.reopen(A), false, 'nothing is left to open again');
});

test('the history page of a conversation another program has open reads it again as that program changes it, once for changes close together, and no more once its tab closes', async () => {
  const s = heldSetup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  assert.strictEqual(s.changed.size, 1, 'it listens for changes made there');
  s.change(A); s.change(A); s.change(A);
  await wait(120);
  assert.strictEqual(s.views[0].refreshed, 1, 'three changes together read the history once');
  s.change(A);
  await wait(120);
  assert.strictEqual(s.views[0].refreshed, 2, 'a later change reads it again');
  s.change(A);
  panel.dispose();
  await wait(120);
  assert.strictEqual(s.views[0].refreshed, 2, 'a change pending as the tab closes reads nothing');
  assert.strictEqual(s.changed.size, 0, 'and the tab stops listening');
});

test("Retry while the conversation is still open elsewhere keeps the page, with the banner and history read again", async () => {
  const s = heldSetup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  s.held.error = { where: 'codex exec in ~/proj', retryable: true, engine: 'codex' };
  await s.views[0].held.retry();
  assert.strictEqual(s.views.length, 1, 'the same page');
  assert.strictEqual(s.views[0].disposed, 0);
  assert.deepStrictEqual(s.views[0].banners.slice(1), [
    { text: 'Opening this conversation here…', retry: true, busy: true },
    { text: 'This is open in another app\nClose it there to continue here.', retry: true, busy: false },
  ]);
  assert.strictEqual(s.views[0].refreshed, 1);
  assert.strictEqual(s.released.size, 1, 'still one listener');
  assert.strictEqual(s.shown.length, 0);
});

test('without where, a Codex conversation\'s banner is Codex\'s too; the engine comes from engineOf when the error has none', async () => {
  const s = heldSetup({ error: { retryable: true }, engineOf: (id) => (id === A ? 'codex' : '') });
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.deepStrictEqual(s.views[0].banners[0], { text: 'This is open in another app\nClose it there to continue here.', retry: true, busy: false });
  assert.strictEqual(s.views[0].held.engine, 'codex');
  const { heldText } = require('../../src/host/chat-editor');
  assert.strictEqual(heldText('', ''), 'Open in another program.', 'an engine it does not know is not named');
});

test("an elsewhere error with no where of its own, worded as the engines' router words it, still names the program", async () => {
  const { whereOf } = require('../../src/host/chat-editor');
  assert.strictEqual(whereOf('This conversation is open in the terminal interface on pts/3 in ~/proj. Close it there to continue it here.'),
    'the terminal interface on pts/3 in ~/proj');
  assert.strictEqual(whereOf('This conversation is open in another Codex process'), '', 'any other wording names nothing');
  const s = heldSetup({ error: { retryable: true, engine: 'codex' } });
  s.held.error = null;
  const routed = Object.assign(new Error('This conversation is open in Codex\'s panel in another editor window. Close it there to continue it here.'), { code: 'elsewhere' });
  const manager = s.provider.deps.manager;
  const open0 = manager.open.bind(manager);
  manager.open = async (id) => { const r = await open0(id); return r.ok ? { ok: false, pid: 0, error: routed.message, code: 'elsewhere' } : r; };
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.deepStrictEqual(s.views[0].banners[0], { text: 'Open in Codex\'s panel in another editor window. This tab opens it here once it is closed there.', retry: true, busy: false });
});

test("picking a conversation again opens it again in a tab that shows only why it did not open", async () => {
  const s = heldSetup({ page: false });
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.match(panel.webview.html, /This conversation could not be opened: This conversation is open in the terminal interface/, 'without a history page, the error page');
  assert.strictEqual(s.released.size, 0, 'nothing listens without a history page');
  const before = s.held.tries;
  assert.strictEqual(s.provider.reopen(A), true);
  await tick();
  assert.strictEqual(s.held.tries, before + 1, 'opened once more');
  await tick();
  assert.match(panel.webview.html, /could not be opened/);
  s.held.error = null;
  assert.strictEqual(s.provider.reopen(A), true);
  for (let i = 0; i < 5 && !s.shown.length; i++) await tick();
  assert.strictEqual(s.shown.length, 1);
  assert.strictEqual(s.manager.panelOf(A), panel);
  assert.strictEqual(s.provider.reopen(A), false);
});

test('a release that comes while an attempt is still running is not lost, and a closed tab drops its page and listener', async () => {
  const s = heldSetup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  const first = s.views[0].held.retry();
  s.release(A);
  await first;
  assert.ok(s.held.tries >= 3, 'the release ran one more attempt after the first');
  panel.dispose();
  assert.strictEqual(s.views[0].disposed, 1);
  assert.strictEqual(s.released.size, 0);
  assert.strictEqual(s.provider.reopen(A), false);
});

test('an open conversation that reports no title of its own keeps the title the window knows, or the one its tab was opened under', async () => {
  let known = '';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ce-'));
  const convs = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => false }),
    info: async (id) => ({ id, title: '', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, fire: (e) => listeners.forEach((f) => f(e)), send() {}, abort() {}, dispose() {} };
      convs.push(c);
      return c;
    },
  });
  const provider = new ChatEditorProvider({ manager, show: () => ({ dispose() {} }), focus: () => {}, busy: async () => false,
    knownTitle: () => known, label: (s) => `${s.title}${s.unseen ? ' ✉' : ''}` });
  const fromUri = control.panel();
  await open(provider, uriOf(A, 'Import bank statements'), fromUri);
  assert.strictEqual(fromUri.title, 'Import bank statements', 'the title the tab was opened under, rather than New conversation');
  fromUri.dispose();
  known = 'Budget check';
  const panel = control.panel();
  await open(provider, uriOf(A, 'Older name'), panel);
  assert.strictEqual(panel.title, 'Budget check', 'the title the window knows comes first');
  convs[1].fire({ type: 'turnEnd', reason: 'endTurn', at: 5 });
  assert.strictEqual(panel.title, 'Budget check ✉', 'and goes through the label, with its marks');
  convs[1].fire({ type: 'title', title: 'Its own title' });
  assert.strictEqual(panel.title, 'Its own title ✉', 'once it has its own, that one');
  panel.dispose();
  known = '';
  const fresh = control.panel();
  await open(provider, uriOf(A, ''), fresh);
  assert.strictEqual(fresh.title, 'New conversation', 'with nothing known it is a new conversation');
  fresh.dispose();
  /* A Codex conversation before it has a title is named as Codex's own tab is; with its title, that one. */
  provider.deps.engineOf = (id) => (id === A ? 'codex' : '');
  provider.deps.label = (s) => s.title;
  const codex = control.panel();
  await open(provider, uriOf(A, ''), codex);
  assert.strictEqual(codex.title, 'Codex');
  convs[convs.length - 1].fire({ type: 'title', title: 'Import bank statements' });
  assert.strictEqual(codex.title, 'Import bank statements');
});

test('a page whose conversation has nothing to show yet has a panel of its own, and a conversation picked on that page takes over the tab with a freshly built page', async () => {
  const convs = { n1: { id: 'n1' }, h1: { id: 'h1' }, h2: { id: 'h2' } };
  const entries = new Map(), panels = new Map();
  const manager = {
    open: async (id) => { if (!entries.has(id)) entries.set(id, { id, conversation: convs[id] }); return { ok: true, entry: entries.get(id) }; },
    get: (id) => entries.get(id), has: (id) => entries.has(id), unshown: () => false,
    attach: (id, p) => { if (!panels.has(id)) panels.set(id, new Set()); panels.get(id).add(p); },
    detach: (id, p) => { if (panels.has(id)) panels.get(id).delete(p); },
    panelOf: (id) => (panels.has(id) && panels.get(id).size ? [...panels.get(id)].pop() : null),
    snapshot: (id) => ({ sessionId: id, title: id === 'n1' ? 'New conversation' : 'Port the parser', named: id !== 'n1', activity: 'idle' }),
    onDidChange: () => ({ dispose() {} }), seen() {}, viewed() {}, close() {},
  };
  const shows = [], ended = [];
  const editor = new ChatEditorProvider({ manager, focus() {}, blank: (entry) => entry.conversation.id === 'n1',
    show: (panel, entry) => { shows.push({ panel, id: entry.conversation.id, adopts: panel.adoptsPage || null }); return { dispose: () => ended.push(entry.conversation.id) }; } });
  const tab = control.panel(), other = control.panel();
  let closed = 0;
  tab.onDidDispose(() => { closed++; });
  await editor.resolveCustomEditor({ uri: uriOf('n1') }, tab);
  await editor.resolveCustomEditor({ uri: uriOf('h2') }, other);
  assert.ok(shows[0].panel !== tab && typeof shows[0].panel.release === 'function' && shows[0].panel.webview === tab.webview, 'the new conversation\'s page has a panel of its own');
  assert.strictEqual(shows[1].panel, other, 'one with something to show has the tab\'s own');
  assert.strictEqual(await editor.handOver('h2', 'h1', { adopt: false }), null, 'a page with the tab\'s own panel keeps its tab');
  assert.strictEqual(await editor.handOver('n1', 'h1', { adopt: false }), true);
  assert.deepStrictEqual([shows.length, shows[2].id, shows[2].panel, shows[2].adopts], [3, 'h1', tab, null], 'h1 is shown in the tab on a new page');
  assert.deepStrictEqual([ended, manager.panelOf('n1'), manager.panelOf('h1'), closed], [['n1'], null, tab, 0], 'the new conversation releases the tab, which stays open');
  assert.strictEqual(tab.title, 'Port the parser', 'the tab takes the title of the conversation it now shows');
  tab.dispose();
  other.dispose();
  assert.deepStrictEqual(ended, ['n1', 'h1', 'h2'], 'closing the tab releases the conversation it shows');
});

test('a tab that shows the history of a conversation another program has open takes the title the window learns for it', async () => {
  const s = heldSetup();
  let title = '';
  s.provider.deps.titleOf = () => title;
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(panel.title, '');
  title = 'Port the parser';
  s.provider.retitleFailed();
  assert.strictEqual(panel.title, 'Port the parser', 'the list\'s title once it is read');
});

test("a Codex sub-agent's own tab is titled Codex, as Codex's page titles it, while the list and its page keep its title", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ce-'));
  const convs = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => false }),
    info: async (id) => ({ id, title: 'Laplace', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, fire: (e) => listeners.forEach((f) => f(e)), send() {}, abort() {}, dispose() {} };
      convs.push(c);
      return c;
    },
  });
  let parent = { id: 'parent-1', title: 'Import bank statements', agentName: 'Verify totals' };
  let engine = 'codex';
  const view = { state: { title: '' }, parentOf: () => parent, dispatch(ev) { if (ev.type === 'title') view.state.title = ev.title; }, dispose() {} };
  const provider = new ChatEditorProvider({ manager, show: () => view, focus: () => {}, busy: async () => false, engineOf: () => engine,
    label: (s) => `${s.title}${s.unseen ? ' \u2709' : ''}` });
  const panel = control.panel();
  await open(provider, uriOf(A, 'Laplace'), panel);
  assert.strictEqual(panel.title, 'Codex', "Codex's page lists no sub-agent where it reads a tab's title, so it calls the tab Codex");
  assert.strictEqual(view.state.title, 'Laplace', 'the page keeps the title, and names the sub-agent on its parent line');
  assert.strictEqual(manager.snapshot(A).title, 'Laplace', 'the conversation keeps its nickname, which the lists show');
  convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 5 });
  assert.strictEqual(panel.title, 'Codex \u2709', "the tab's label keeps its marks");
  parent = null;
  convs[0].fire({ type: 'title', title: 'Its own title' });
  assert.strictEqual(panel.title, 'Its own title \u2709', 'a conversation no other one started keeps its own title');
  parent = { id: 'parent-1', title: '' };
  engine = 'claude';
  convs[0].fire({ type: 'title', title: 'A Claude Code subagent' });
  assert.strictEqual(panel.title, 'A Claude Code subagent \u2709', "and another agent's sub-agent keeps its title too");
});

test("a tab whose failure has an action shows a button for it, which runs the action and goes once the tab opens", async () => {
  let fail = true;
  let ran = 0;
  const manager = createSessionManager({
    info: async (id) => ({ id, title: 'Saved title', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      if (fail) throw Object.assign(new Error('OpenCode was not found. Install it. Or run "X" from the Command Palette.'), { code: 'notFound' });
      return { on: () => () => {}, send() {}, abort() {}, dispose() {} };
    },
  });
  const shown = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { const v = { panel, entry, dispose() {} }; shown.push(v); return v; },
    focus: () => {},
    busy: async () => false,
    failAction: (id, f, r) => (f.code === 'notFound' ? { label: 'Download OpenCode', text: r.error.replace(' Or run "X" from the Command Palette.', ''), run: () => { ran++; } } : null),
  });
  const panel = control.panel();
  await open(provider, uriOf(A), panel);
  assert.match(panel.webview.html, /could not be opened: OpenCode was not found\. Install it\.<\/p>/);
  assert.match(panel.webview.html, /<button id="failAction" type="button">Download OpenCode<\/button>/);
  assert.strictEqual(panel.webview.options.enableScripts, true);
  panel.fromPage({ type: 'failAction' });
  await tick();
  assert.strictEqual(ran, 1, 'the button runs the action');
  fail = false;
  assert.strictEqual(provider.reopenFailed((f) => f.code === 'notFound'), 1);
  for (let i = 0; i < 5 && !shown.length; i++) await tick();
  assert.strictEqual(shown.length, 1, 'the tab opens its conversation');
  panel.fromPage({ type: 'failAction' });
  await tick();
  assert.strictEqual(ran, 1, 'and the button no longer runs anything');
});

test("a tab whose conversation did not open because its engine's program is not installed keeps both marks, whatever the engine", async () => {
  const manager = createSessionManager({
    makeConversation: async () => { throw Object.assign(new Error('Antigravity is not installed: no agy program on PATH.'), { code: 'notFound', notInstalled: true, engine: 'antigravity' }); },
  });
  const given = [];
  const provider = new ChatEditorProvider({
    manager,
    show: () => ({ dispose() {} }),
    focus: () => {},
    busy: async () => false,
    failAction: (id, f, r) => { given.push({ f: { ...f }, r: { code: r.code, engine: r.engine, notInstalled: r.notInstalled } }); return null; },
  });
  const panel = control.panel();
  await open(provider, uriOf(A), panel);
  assert.match(panel.webview.html, /could not be opened: Antigravity is not installed: no agy program on PATH\.<\/p>/, 'the page says why, as before');
  assert.deepStrictEqual(given, [{ f: { code: 'notFound', engine: 'antigravity', pid: 0, notInstalled: true }, r: { code: 'notFound', engine: 'antigravity', notInstalled: true } }],
    'what the page may offer for it is asked with the failure and the error, both marked');
  const tested = [];
  provider.reopenFailed((f) => { tested.push({ ...f }); return false; });
  assert.deepStrictEqual(tested, [{ code: 'notFound', engine: 'antigravity', pid: 0, notInstalled: true }], 'the tabs to open again once it is installed are told by the mark');
});

test('a tab whose conversation did not open for another reason has no mark', async () => {
  const manager = createSessionManager({ makeConversation: async () => { throw Object.assign(new Error('No engine in the conversation host has conversation x.'), { code: 'notFound' }); } });
  const provider = new ChatEditorProvider({ manager, show: () => ({ dispose() {} }), focus: () => {}, busy: async () => false });
  await open(provider, uriOf(A), control.panel());
  const tested = [];
  provider.reopenFailed((f) => { tested.push({ ...f }); return false; });
  assert.deepStrictEqual(tested, [{ code: 'notFound', engine: '', pid: 0 }]);
});
