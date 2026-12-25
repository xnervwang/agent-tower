// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The chat page built again when one of its scripts or style sheets did not arrive, or when it asked for its view and
   did not take it: src/ui/page-rebuild.js, its inline script in the page, media/chat.js's word that it took a view,
   and src/ui/chat-panel.js around them. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vmod = require('vm');
const rebuild = require('../../src/ui/page-rebuild');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const MODEL = { id: 'us.xai.grok-4.7', name: 'Grok 4.7', vendor: 'xAI', contextWindow: 200000 };
const turn = () => new Promise((r) => setImmediate(r));

function conversation(id = 'ses_rebuild') {
  return { id, on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, setOption: async () => {} };
}

/* A chat panel whose rebuilds run on the test's mocked timers; `lines` gets what it logs. */
function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const lines = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conversation(), listModels: async () => [MODEL],
    respond() {}, model: MODEL, log: (l) => lines.push(l) });
  t.after(() => chat.dispose());
  return { panel, chat, lines, vscode };
}

const nonceOf = (html) => (/'nonce-([^']+)'/.exec(html) || [])[1];
const markOf = (html) => (/<!-- built again (\d+) -->$/.exec(html) || [])[1];

/* A fake window for pageWatch that records its listeners and the messages posted through its API. */
function fakeWindow() {
  const listeners = [];
  const posted = [];
  let acquired = 0;
  const api = { postMessage: (m) => posted.push(m) };
  const win = { addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }) };
  const acquire = () => { acquired += 1; if (acquired > 1) throw new Error('An instance of the VS Code API has already been acquired'); return api; };
  const fire = (target) => { for (const l of listeners) if (l.type === 'error') l.fn({ target }); };
  return { win, acquire, api, posted, listeners, fire, acquired: () => acquired };
}

test('a page whose script did not arrive is built again twice', (t) => {
  const { panel, chat, lines, vscode } = setup(t);
  const first = panel.webview.html;
  assert.equal(markOf(first), undefined);

  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  t.mock.timers.tick(1999);
  assert.equal(panel.webview.html, first, 'nothing before 2 s');
  t.mock.timers.tick(1);
  const second = panel.webview.html;
  assert.equal(markOf(second), '1');
  assert.deepEqual(chat.rebuilds(), { reports: 1, built: 1, waiting: false, gaveUp: false });

  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  t.mock.timers.tick(9999);
  assert.equal(panel.webview.html, second, 'the second waits 10 s');
  t.mock.timers.tick(1);
  const third = panel.webview.html;
  assert.equal(markOf(third), '2');

  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, third, 'no third build');
  assert.deepEqual(chat.rebuilds(), { reports: 4, built: 2, waiting: false, gaveUp: true });
  assert.deepEqual(lines, [
    'the chat page of ses_rebuild did not get chat.js; built again (1 of 2)',
    'the chat page of ses_rebuild did not get chat.js; built again (2 of 2)',
    'the chat page of ses_rebuild still did not get chat.js after being built again 2 times; left as it is',
  ], 'a line for each build and one when it gives up');
  assert.deepEqual(vscode.rec.warnings, [['The chat page couldn’t load. Reload the window to try again.', 'Reload Window']],
    'and once it gives up the user is told the page will not load, with a button that reloads the window');
});

test('each build differs from the last only in its nonce and in the count at the end of the HTML', (t) => {
  const { panel } = setup(t);
  const pages = [panel.webview.html];
  for (const ms of rebuild.DELAYS_MS) {
    panel.fromPage({ type: 'scriptNotDelivered', file: 'kit.js' });
    t.mock.timers.tick(ms);
    pages.push(panel.webview.html);
  }
  const nonces = pages.map(nonceOf);
  assert.equal(new Set(nonces).size, 3, 'each page has its own nonce');
  for (const [i, html] of pages.entries()) {
    assert.equal(html.split(nonces[i]).length, 3, 'the nonce is in the policy and on the inline script');
    assert.equal(html.replace(/\n<!-- built again \d+ -->$/, '').split(nonces[i]).join('N'), pages[0].split(nonces[0]).join('N'));
  }
  assert.deepEqual(pages.map(markOf), [undefined, '1', '2']);
  assert.equal(rebuild.marked(rebuild.marked('<p></p>', 1), 2), '<p></p>\n<!-- built again 2 -->', 'one count at a time');
});

test('a second report while a build is pending adds no build', (t) => {
  const { panel, chat } = setup(t);
  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  panel.fromPage({ type: 'scriptNotDelivered', file: 'composer.js' });
  assert.deepEqual(chat.rebuilds(), { reports: 1, built: 0, waiting: true, gaveUp: false });
  t.mock.timers.tick(2000);
  assert.equal(markOf(panel.webview.html), '1');
});

test('a closed panel is not built again, even on a later report', (t) => {
  const { panel, chat, lines } = setup(t);
  const first = panel.webview.html;
  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  panel.dispose();
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, first);
  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, first);
  assert.equal(chat.rebuilds().built, 0);
  assert.deepEqual(lines, []);
});

test('a panel closed while its HTML is set leaves the page as it was, without throwing', () => {
  const timers = [];
  const lines = [];
  const webview = { set html(_) { throw new Error('Webview is disposed'); } };
  const r = rebuild.create({ webview, build: () => '<p></p>', log: (l) => lines.push(l), setTimer: (fn, ms) => timers.push({ fn, ms }) });
  assert.equal(r.notDelivered('chat.js'), 2000);
  assert.doesNotThrow(() => timers[0].fn());
  assert.deepEqual(r.state(), { reports: 1, built: 0, waiting: false, gaveUp: false });
  assert.deepEqual(lines, []);
});

test('once the new page is ready, it gets the whole view and the draft that waited', async (t) => {
  const { panel, chat } = setup(t);
  chat.dispatch({ type: 'userMessage', text: 'fix the test' });
  chat.compose({ draft: 'and the docs' });
  panel.fromPage({ type: 'scriptNotDelivered', file: 'chat.js' });
  t.mock.timers.tick(2000);
  assert.deepEqual(panel.posted, [], 'nothing went to the page that had no script');

  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await turn();
  const reset = panel.posted.find((m) => m.type === 'reset');
  assert.ok(reset, 'the new page gets the whole view');
  assert.deepEqual(reset.items.filter((i) => i.kind === 'user').map((i) => i.text), ['fix the test']);
  assert.ok(panel.posted.some((m) => m.type === 'compose' && m.draft === 'and the docs'), 'the draft that waited goes to the new page too');
  assert.ok(panel.posted.some((m) => m.type === 'models' && m.current === MODEL.id));
});

test('a page that loaded before a later report waits for the new page\'s ready, then gets the whole view again', async (t) => {
  const { panel, chat } = setup(t);
  panel.fromPage({ type: 'ready' });
  await turn();
  assert.equal(panel.posted.filter((m) => m.type === 'reset').length, 1);
  panel.fromPage({ type: 'scriptNotDelivered', file: 'highlight.min.js' });
  t.mock.timers.tick(2000);
  panel.posted.length = 0;
  chat.compose({ draft: 'held' });
  chat.dispatch({ type: 'userMessage', text: 'later' });
  assert.deepEqual(panel.posted, [], 'held until the new page is ready');
  panel.fromPage({ type: 'ready' });
  await turn();
  const reset = panel.posted.find((m) => m.type === 'reset');
  assert.deepEqual(reset.items.filter((i) => i.kind === 'user').map((i) => i.text), ['later']);
  assert.ok(panel.posted.some((m) => m.type === 'compose' && m.draft === 'held'));
});

test('the inline script reports only the first script that failed to load, and shares the VS Code API object', () => {
  const w = fakeWindow();
  rebuild.pageWatch(w.win, w.acquire);
  assert.equal(w.acquired(), 0, 'the API is taken only when needed');
  assert.deepEqual(w.listeners.map((l) => [l.type, l.capture]), [['error', true]], 'in the capture phase, since a script\'s error does not bubble');
  assert.equal(typeof w.win.ChatVsCodeApi, 'function');
  const shared = w.win.ChatVsCodeApi();
  assert.equal(w.win.ChatVsCodeApi(), shared, 'media/chat.js and the inline script get the same object');
  assert.equal(w.acquired(), 1);
  shared.postMessage({ type: 'alive' });
  assert.deepEqual(w.posted.splice(0), [{ type: 'alive' }], 'which posts through the API it took');
  w.fire({ tagName: 'LINK', rel: 'icon', href: 'https://x/media/icon.png' });
  w.fire({ tagName: 'SCRIPT', src: 'https://x/ext/media/chat.js?v=1#a' });
  w.fire({ tagName: 'SCRIPT', src: 'https://x/ext/media/kit.js' });
  assert.deepEqual(w.posted, [{ type: 'scriptNotDelivered', file: 'chat.js', waited: 0 }], 'a link that is not a style sheet is none of the page\'s files');
  assert.equal(w.acquired(), 1);
});

test('a style sheet that failed to load is reported as a script is, with how long the page had been loading', () => {
  const w = fakeWindow();
  w.win.performance = { now: () => 34567.8 };
  rebuild.pageWatch(w.win, w.acquire);
  w.fire({ tagName: 'LINK', rel: 'stylesheet', href: 'https://x/ext/bundle/page.css?x' });
  w.fire({ tagName: 'SCRIPT', src: 'https://x/ext/bundle/page.js' });
  assert.deepEqual(w.posted, [{ type: 'scriptNotDelivered', file: 'page.css', waited: 34568 }], 'the first file only, named without its query');
});

test('a file that failed only after the worker held it waits 30 s for each build, twice at most as any', (t) => {
  const { panel, chat, lines, vscode } = setup(t);
  const first = panel.webview.html;
  panel.fromPage({ type: 'scriptNotDelivered', file: 'page.js', waited: 31200 });
  t.mock.timers.tick(rebuild.QUEUED_MS - 1);
  assert.equal(panel.webview.html, first, 'not 2 s later: the requests holding the worker\'s places are not given up on yet');
  t.mock.timers.tick(1);
  const second = panel.webview.html;
  assert.equal(markOf(second), '1');
  panel.fromPage({ type: 'scriptNotDelivered', file: 'page.js', waited: 30500 });
  t.mock.timers.tick(rebuild.QUEUED_MS - 1);
  assert.equal(panel.webview.html, second, 'nor 10 s later for the second');
  t.mock.timers.tick(1);
  assert.equal(markOf(panel.webview.html), '2');
  panel.fromPage({ type: 'scriptNotDelivered', file: 'page.js', waited: 45000 });
  t.mock.timers.tick(120000);
  assert.equal(markOf(panel.webview.html), '2', 'no third build');
  assert.deepEqual(chat.rebuilds(), { reports: 3, built: 2, waiting: false, gaveUp: true });
  assert.deepEqual(lines, [
    'the chat page of ses_rebuild did not get page.js after waiting 31 s for it; built again 30 s later (1 of 2)',
    'the chat page of ses_rebuild did not get page.js after waiting 31 s for it; built again 30 s later (2 of 2)',
    'the chat page of ses_rebuild still did not get page.js after being built again 2 times; left as it is',
  ]);
  assert.equal(vscode.rec.warnings.length, 1, 'and the user is told once');
});

test('how long a file failed after decides the wait: a page with no worker fails within moments, one the worker held after its 30 s', () => {
  assert.equal(rebuild.SLOW_MS, 20000);
  assert.equal(rebuild.QUEUED_MS, 30000);
  const first = (waited) => rebuild.create({ webview: { set html(_) {} }, build: () => '', setTimer: () => ({}) }).notDelivered('page.js', waited);
  assert.deepEqual([undefined, 0, 150, 19999, 20000, 300000, NaN, -1, '40000', Infinity].map(first), [2000, 2000, 2000, 2000, 30000, 30000, 2000, 2000, 2000, 2000],
    'and a wait that is not a number counts as none');
});

test('a script that loaded and then threw is not reported', (t) => {
  const w = fakeWindow();
  rebuild.pageWatch(w.win, w.acquire);
  /* An error thrown while a script runs is an ErrorEvent with the window as its target. */
  w.fire(w.win);
  w.fire({ tagName: 'SCRIPT', src: '' });
  w.fire(null);
  assert.deepEqual(w.posted, []);
  assert.equal(w.acquired(), 0);

  const { panel, chat } = setup(t);
  const first = panel.webview.html;
  panel.fromPage({ type: 'ready' });
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, first);
  assert.equal(chat.rebuilds().reports, 0);
});

test('without the VS Code API the inline script does nothing, and media/chat.js acquires the API itself', () => {
  const w = fakeWindow();
  rebuild.pageWatch(w.win, null);
  assert.deepEqual(w.listeners, []);
  assert.equal(w.win.ChatVsCodeApi, undefined);
});

test('the inline script runs as the page\'s own source text', () => {
  const html = rebuild.watchScript('abc');
  const m = /^<script nonce="abc">([\s\S]*)<\/script>$/.exec(html);
  assert.ok(m, html);
  const w = fakeWindow();
  const ctx = vmod.createContext({ window: w.win, acquireVsCodeApi: w.acquire });
  vmod.runInContext(m[1], ctx);
  w.fire({ tagName: 'SCRIPT', src: 'https://x/media/composer.js' });
  /* Made in the other context, the message has that context's Object as its prototype. */
  assert.deepEqual(JSON.parse(JSON.stringify(w.posted)), [{ type: 'scriptNotDelivered', file: 'composer.js', waited: 0 }]);
  const bare = fakeWindow();
  vmod.runInContext(m[1], vmod.createContext({ window: bare.win }));
  assert.deepEqual(bare.listeners, [], 'a page without acquireVsCodeApi is left alone');
});

test('a report naming something other than a file name is logged as "a script"', () => {
  const timers = [];
  const lines = [];
  let html = '';
  const r = rebuild.create({ webview: { set html(v) { html = v; } }, build: () => '<p></p>', log: (l) => lines.push(l), setTimer: (fn, ms) => timers.push({ fn, ms }) });
  r.notDelivered('<b>chat.js</b>');
  timers[0].fn();
  assert.equal(html, '<p></p>\n<!-- built again 1 -->');
  assert.deepEqual(lines, ['did not get a script; built again (1 of 2)']);
});

/* A page that says it tells the extension which view it took, as media/chat.js does, asks for its view ('ready'): the
   reset that answers it. */
async function ask(panel) {
  const had = panel.posted.length;
  panel.fromPage({ type: 'ready', tz: 'UTC', tellsTaken: true });
  await turn();
  return panel.posted.slice(had).find((m) => m.type === 'reset') || null;
}

test('a page that asked for its view and did not take it is built again 3 s later, and the new page that takes its view is kept', async (t) => {
  const { panel, chat, lines } = setup(t);
  const first = panel.webview.html;
  const reset = await ask(panel);
  assert.ok(reset && Number.isInteger(reset.asked) && reset.asked > 0, 'the view the page asked for goes with a number');
  t.mock.timers.tick(rebuild.TAKEN_MS - 1);
  assert.equal(panel.webview.html, first, 'nothing before 3 s');
  t.mock.timers.tick(1);
  const second = panel.webview.html;
  assert.notEqual(second, first, 'built again');
  assert.equal(markOf(second), '1');
  assert.deepEqual(lines, ['the chat page of ses_rebuild did not take the view it asked for within 3 s; built again (1 of 2)']);
  assert.deepEqual(chat.viewBuilds(), { asked: 1, built: 1, gaveUp: false });

  panel.posted.length = 0;
  chat.dispatch({ type: 'userMessage', text: 'meanwhile' });
  assert.deepEqual(panel.posted, [], 'what changes meanwhile waits for the new page');
  const again = await ask(panel);
  assert.ok(again && again.asked > reset.asked, 'the new page\'s view has a number of its own');
  assert.deepEqual(again.items.filter((i) => i.kind === 'user').map((i) => i.text), ['meanwhile']);
  panel.fromPage({ type: 'viewTaken', asked: again.asked });
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, second, 'a page that took its view is left as it is');
  assert.deepEqual(chat.viewBuilds(), { asked: 2, built: 1, gaveUp: false });
  assert.equal(lines.length, 1);
  assert.deepEqual(chat.rebuilds(), { reports: 0, built: 0, waiting: false, gaveUp: false }, 'the builds for a missing script are counted apart');
});

test('a page that takes the view it asked for is not built again', async (t) => {
  const { panel, chat, lines } = setup(t);
  const first = panel.webview.html;
  const reset = await ask(panel);
  panel.fromPage({ type: 'viewTaken', asked: reset.asked });
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, first);
  assert.deepEqual(chat.viewBuilds(), { asked: 1, built: 0, gaveUp: false });
  assert.deepEqual(lines, []);
});

test('only the latest view asked for counts: a page that takes an earlier one leaves the latest waiting', async (t) => {
  const { panel, chat } = setup(t);
  const first = panel.webview.html;
  const one = await ask(panel);
  const two = await ask(panel);
  assert.ok(two.asked > one.asked);
  panel.fromPage({ type: 'viewTaken', asked: one.asked });
  panel.fromPage({ type: 'viewTaken', asked: 'x' });
  t.mock.timers.tick(rebuild.TAKEN_MS);
  assert.equal(markOf(panel.webview.html), '1', 'built again once, 3 s after the latest ask');
  assert.notEqual(panel.webview.html, first);
  assert.equal(chat.viewBuilds().built, 1);
});

test('a later ask starts the 3 s again, and taking its view is enough', async (t) => {
  const { panel, chat } = setup(t);
  const kept = panel.webview.html;
  await ask(panel);
  t.mock.timers.tick(2000);
  const later = await ask(panel);
  t.mock.timers.tick(2000);
  assert.equal(panel.webview.html, kept, 'not 3 s after the first ask');
  panel.fromPage({ type: 'viewTaken', asked: later.asked });
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, kept);
  assert.equal(chat.viewBuilds().built, 0);
});

test('a page that never takes its view is built again twice, then left as it is with a line', async (t) => {
  const { panel, chat, lines, vscode } = setup(t);
  await ask(panel);
  t.mock.timers.tick(rebuild.TAKEN_MS);
  await ask(panel);
  t.mock.timers.tick(rebuild.TAKEN_MS);
  const third = panel.webview.html;
  assert.equal(markOf(third), '2');
  await ask(panel);
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, third, 'no third build');
  await ask(panel);
  t.mock.timers.tick(60000);
  assert.deepEqual(chat.viewBuilds(), { asked: 4, built: 2, gaveUp: true });
  assert.deepEqual(lines, [
    'the chat page of ses_rebuild did not take the view it asked for within 3 s; built again (1 of 2)',
    'the chat page of ses_rebuild did not take the view it asked for within 3 s; built again (2 of 2)',
    'the chat page of ses_rebuild still did not take the view it asked for after being built again 2 times; left as it is',
  ], 'a line for each build and one when it gives up');
  assert.deepEqual(vscode.rec.warnings, [], 'the user is not told: the page may yet be shown');
});

test('a page that does not say it tells which view it took is not built again for it', async (t) => {
  const { panel, chat } = setup(t);
  const first = panel.webview.html;
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await turn();
  const reset = panel.posted.find((m) => m.type === 'reset');
  assert.ok(reset && !('asked' in reset), 'its view goes without a number');
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, first);
  assert.deepEqual(chat.viewBuilds(), { asked: 0, built: 0, gaveUp: false });
});

test('a panel closed after its page asked for its view is not built again', async (t) => {
  const { panel, chat, lines } = setup(t);
  const first = panel.webview.html;
  await ask(panel);
  panel.dispose();
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, first);
  assert.equal(chat.viewBuilds().built, 0);
  assert.deepEqual(lines, []);
});

test('a page built again for a missing script asks afresh: the view the page it replaced asked for is not waited for', async (t) => {
  const { panel, chat } = setup(t);
  await ask(panel);
  panel.fromPage({ type: 'scriptNotDelivered', file: 'highlight.min.js' });
  t.mock.timers.tick(2000);
  const second = panel.webview.html;
  assert.equal(markOf(second), '1');
  t.mock.timers.tick(60000);
  assert.equal(panel.webview.html, second, 'the new page is not built again for the view the one before it did not take');
  assert.equal(chat.viewBuilds().built, 0);
});

test('the page says it took a view the moment the view comes, before a reset being drawn holds it, and says in each ready that it does', () => {
  const P = require('../../media/chat.js');
  assert.deepEqual(P.viewTaken({ type: 'reset', items: [], asked: 3 }), { type: 'viewTaken', asked: 3 });
  for (const m of [{ type: 'reset', items: [] }, { type: 'reset', asked: 0 }, { type: 'reset', asked: '3' }, { type: 'update', asked: 3 }, null, undefined]) {
    assert.equal(P.viewTaken(m), null, JSON.stringify(m));
  }
  const page = require('./page-text').script();
  const at = page.indexOf('const took = P.viewTaken(m);');
  const start = at < 0 ? -1 : page.lastIndexOf("window.addEventListener('message', (e) => {", at);
  assert.ok(at >= 0 && start >= 0 && !page.slice(start, at).includes('});'), 'in the page\'s listener for the extension\'s messages');
  const body = page.slice(start, page.indexOf('\n  });', at));
  const told = body.indexOf('if (took) api.postMessage(took);');
  assert.ok(told >= 0 && told < body.indexOf('gate.put(m);'), 'it tells before the gate takes the message');
  assert.ok(/const gate = P\.messageGate\(/.test(page.slice(Math.max(0, start - 400), start)), 'the listener the gate takes the page\'s messages from');
  const readies = page.match(/api\.postMessage\(\{ type: 'ready'[^}]*\}\)/g) || [];
  assert.equal(readies.length, 2, 'as it loads and once it shows another conversation');
  for (const r of readies) assert.ok(/tellsTaken: true/.test(r), r);
});
