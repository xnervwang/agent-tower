// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation the Agent Tower background process still has open, opened in a window that runs its conversations
 * itself (src/host/host-let-go.js): the window asks that process to let go of it first, opens it once it has, and while
 * it waits its tab (src/host/chat-editor.js) says what the conversation does in that process, shows its history as that
 * process has it (src/host/held-page.js read), answers there a permission prompt or a question it puts meanwhile
 * (answer(), held-page.js `answer`), and opens it once that process lets go of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { createHostLetGo, WORDS, NO_HOST, NO_KEY } = require('../../src/host/host-let-go');
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');

const A = '3f2b6c1e-0000-4000-8000-0000000000b3';
const tick = () => new Promise((r) => setImmediate(r));
const refusal = (where = 'another VS Code window') => Object.assign(new Error(`This conversation is open in ${where}. Close it there to continue it here.`),
  { code: 'elsewhere', where, retryable: true, engine: 'claude' });

/* A host with `row` for A (null: none), answering letGo with `answer`, peek with `events` under `key` (none when
   null), and each other method in `replies` with its reply there. */
function hostOf({ row = { sessionId: A, engine: 'claude', state: 'stopped', attached: 0, lastActiveAt: 1 }, answer = { outcome: 'released' }, events = null, key = null, replies = {} } = {}) {
  const h = { row, answer, asked: [], events, key, replies };
  h.deps = {
    rows: () => (h.row ? [h.row] : []),
    ask: async (method, params) => {
      h.asked.push([method, params]);
      if (method === 'letGo') { if (h.answer instanceof Error) throw h.answer; return h.answer; }
      if (method === 'peek') return h.events ? { ...(h.key ? { key: h.key } : {}), events: h.events, state: h.row ? h.row.state : 'stopped' } : null;
      if (Object.prototype.hasOwnProperty.call(h.replies, method)) return h.replies[method];
      return null;
    },
    sleep: async () => {}, waitMs: 1000, stepMs: 1, everyMs: 5, leaveRetryMs: 30, log: () => {},
  };
  return h;
}

test('with nothing of the background process in the way the conversation opens as it would otherwise, asking nothing', async () => {
  const none = hostOf({ row: null });
  assert.equal(await createHostLetGo(none.deps).open(A, async () => 'opened'), 'opened');
  const shown = hostOf({ row: { sessionId: A, engine: 'claude', state: 'stopped', attached: 1, lastActiveAt: 1 } });
  assert.equal(await createHostLetGo(shown.deps).open(A, async () => 'opened'), 'opened', 'one a window that uses the process shows is left to the engine');
  assert.deepEqual([none.asked, shown.asked], [[], []]);
});

test('one the background process lets go of at once opens here, tried again while its program lets go of it', async () => {
  const h = hostOf();
  let tries = 0;
  const c = await createHostLetGo(h.deps).open(A, async () => { if (++tries < 3) throw refusal(); return 'opened'; });
  assert.deepEqual([c, tries, h.asked], ['opened', 3, [['letGo', { id: A }]]]);
});

test("one that runs a turn or waits for an answer there fails as busy in the background process, in words that name it and not another window", async () => {
  for (const state of ['working', 'waiting', 'background']) {
    const h = hostOf({ answer: { outcome: 'later', state } });
    let opened = 0;
    const err = await createHostLetGo(h.deps).open(A, async () => { opened++; return 'opened'; }).then(() => null, (e) => e);
    assert.ok(err, state);
    assert.deepEqual([err.code, err.background, err.retryable, err.engine, err.where, opened], ['elsewhere', state, true, 'claude', 'the Agent Tower background process', 0], state);
    assert.equal(err.message, WORDS[state]);
    assert.match(err.message, /Agent Tower background process/);
    assert.doesNotMatch(err.message, /another VS Code window/);
  }
  assert.match(WORDS.waiting, /Answer it below;/);
  assert.doesNotMatch(WORDS.waiting, /turn that setting on again/, 'waiting for an answer there, it is answered in the tab');
});

test('the banner of a conversation the background process has says it in words, not by a setting key, and when the tab takes it', () => {
  for (const state of ['working', 'waiting', 'background', 'leaving']) {
    assert.doesNotMatch(WORDS[state], /agentTower\.[\w.]+/, `${state}: no setting key in the banner`);
    assert.doesNotMatch(WORDS[state], /\bonce it is done there\b/, `${state}: no "it ... here ... there" to work out`);
    assert.match(WORDS[state], /\bthis conversation\b/i, `${state}: it says which one the words are about`);
  }
  for (const state of ['working', 'waiting', 'background']) {
    assert.match(WORDS[state], /\bbackground running was turned off\b/, `${state}: why the background process still has it`);
    assert.match(WORDS[state], /\bThis tab opens the conversation when\b|\bthis tab opens the conversation when\b/, `${state}: the tab opens it on its own`);
  }
});

test('a prompt of a conversation the background process has is answered there under the key its peek gave, without attaching to it', async () => {
  const key = `claude:${A}`;
  const events = [{ type: 'permission', requestId: 'p1', request: { kind: 'execute', tool: 'Bash', command: 'make' } }];
  const h = hostOf({ answer: { outcome: 'later', state: 'waiting' }, events, key, replies: { respondPermission: true, respondQuestion: true } });
  const lg = createHostLetGo(h.deps);
  assert.equal(await lg.answer(A, 'respondPermission', { requestId: 'p1', decision: 'allowSession', destination: 'localSettings', other: 'x' }), true);
  assert.equal(await lg.answer(A, 'respondQuestion', { requestId: 'q1', answer: { action: 'accept', content: { a: 'b' } } }), true);
  assert.deepEqual(h.asked, [['peek', { id: A }], ['respondPermission', { key, requestId: 'p1', decision: 'allowSession', destination: 'localSettings' }],
    ['respondQuestion', { key, requestId: 'q1', answer: { action: 'accept', content: { a: 'b' } } }]],
  'the key is read once from its peek, only the fields the host takes go with each answer, and nothing attaches to the conversation');
  h.replies.respondPermission = false;
  assert.equal(await lg.answer(A, 'respondPermission', { requestId: 'p1', decision: 'deny', message: 'no' }), false, 'a prompt no longer open there is answered false');
  await assert.rejects(lg.answer(A, 'stopTurn', { requestId: 'p1' }), /no such answer/, 'only the two answers are taken');
  h.replies.respondPermission = null;
  await assert.rejects(lg.answer(A, 'respondPermission', { requestId: 'p1', decision: 'allow' }), (e) => e.message === NO_HOST, 'with no host to take it, the answer fails and says so');
});

test('a background process whose peek gives no key takes no answer from the tab, which says what to do instead', async () => {
  const h = hostOf({ answer: { outcome: 'later', state: 'waiting' }, events: [{ type: 'permission', requestId: 'p1', request: {} }], replies: { respondPermission: true } });
  await assert.rejects(createHostLetGo(h.deps).answer(A, 'respondPermission', { requestId: 'p1', decision: 'allow' }), (e) => e.message === NO_KEY);
  assert.deepEqual(h.asked.map((x) => x[0]), ['peek'], 'it reads the peek for the key, and answers nothing without one');
});

test('one whose program still holds it after the wait fails as being let go of; an older process that knows no letGo leaves it to the engine', async () => {
  const h = hostOf();
  const err = await createHostLetGo({ ...h.deps, waitMs: 1, now: (() => { let t = 0; return () => (t += 10); })() }).open(A, async () => { throw refusal(); }).then(() => null, (e) => e);
  assert.deepEqual([err && err.code, err && err.background], ['elsewhere', 'leaving']);
  assert.doesNotMatch(err.message, /another VS Code window/);
  const old = hostOf({ answer: Object.assign(new Error('no such request: letGo'), { code: 'unsupported' }) });
  const engine = await createHostLetGo(old.deps).open(A, async () => { throw refusal(); }).then(() => null, (e) => e);
  assert.equal(engine && engine.where, 'another VS Code window', "the engine's own refusal, as before");
});

test('watch tells of each change of the process\'s account with the words for it, and once the process has let go of it', async () => {
  const h = hostOf({ row: { sessionId: A, engine: 'claude', state: 'working', attached: 0, lastActiveAt: 1 } });
  const seen = [];
  const w = createHostLetGo(h.deps).watch(A, { gone: () => seen.push('gone'), changed: (x) => seen.push(x) });
  await new Promise((r) => setTimeout(r, 20));
  h.row = { ...h.row, state: 'waiting', lastActiveAt: 2 };
  await new Promise((r) => setTimeout(r, 20));
  h.row = null;
  await new Promise((r) => setTimeout(r, 20));
  w.dispose();
  assert.deepEqual(seen, [{ state: 'waiting', words: WORDS.waiting }, 'gone']);
});

/* A clock the checks move by hand, which a sleep moves too. */
const clock = () => { const c = { t: 0, now: () => c.t, sleep: async (ms) => { c.t += ms; } }; return c; };
const WHERE = 'the Agent Tower background process';
const busyRow = () => ({ sessionId: A, engine: 'claude', state: 'background', attached: 0, lastActiveAt: 1 });

test('one the background process lets go of long after the tab asked opens once its program lets go of it, its wait counted from when the process let go', async () => {
  const c = clock();
  const h = hostOf({ answer: { outcome: 'later', state: 'background' }, row: busyRow() });
  const letGo = createHostLetGo({ ...h.deps, now: c.now, sleep: c.sleep, waitMs: 15000, stepMs: 500, leaveMs: 90000 });
  const first = await letGo.open(A, async () => 'opened').then(() => null, (e) => e);
  assert.equal(first && first.background, 'background');
  c.t += 150000;
  h.row = null;
  let tries = 0;
  const opened = await letGo.open(A, async () => { if (++tries < 6) throw refusal(WHERE); return 'opened'; }).then((x) => x, (e) => e);
  assert.deepEqual([opened, tries], ['opened', 6], 'its program letting go after the process did, as Claude Code exits once its input closes');
});

test('a conversation whose program the background process still runs after it let go of it is tried again, saying so, until it opens, however long it ran there', async () => {
  const c = clock();
  const h = hostOf({ answer: { outcome: 'later', state: 'background' }, row: busyRow() });
  const letGo = createHostLetGo({ ...h.deps, now: c.now, sleep: c.sleep, waitMs: 15000, stepMs: 500, leaveMs: 90000, leaveRetryMs: 20000, everyMs: 5 });
  await letGo.open(A, async () => 'opened').catch(() => {});
  const gone = [];
  const w = letGo.watch(A, { gone: () => gone.push(c.t) });
  c.t += 150000;
  h.row = null;
  for (let i = 0; i < 100 && !gone.length; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(gone.length, 1, 'the tab is told once the process no longer has it');
  let holds = true;
  for (let round = 0; round < 8; round++) {
    const err = await letGo.open(A, async () => { if (holds) throw refusal(WHERE); return 'opened'; }).then(() => null, (e) => e);
    assert.deepEqual([err && err.code, err && err.background, err && err.message], ['elsewhere', 'leaving', WORDS.leaving],
      `round ${round}: the banner says the process is letting go of it, not that it is open there`);
    const before = gone.length;
    c.t += 20001;
    for (let i = 0; i < 100 && gone.length === before; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(gone.length, before + 1, `round ${round}: and the tab is tried again`);
  }
  holds = false;
  assert.equal(await letGo.open(A, async () => (holds ? Promise.reject(refusal(WHERE)) : 'opened')), 'opened', 'and opens once the program has let go of it');
  w.dispose();
});

test('after the process let go, a refusal that names somewhere else than the background process is the engine\'s once the program had time to let go', async () => {
  const c = clock();
  const h = hostOf({ answer: { outcome: 'later', state: 'background' }, row: busyRow() });
  const letGo = createHostLetGo({ ...h.deps, now: c.now, sleep: c.sleep, waitMs: 15000, stepMs: 500, leaveMs: 90000 });
  await letGo.open(A, async () => 'opened').catch(() => {});
  c.t += 150000;
  h.row = null;
  const first = await letGo.open(A, async () => { throw refusal(); }).then(() => null, (e) => e);
  assert.equal(first && first.background, 'leaving', 'within the time a program takes to let go, it is taken for that');
  c.t += 90001;
  const later = await letGo.open(A, async () => { throw refusal(); }).then(() => null, (e) => e);
  assert.deepEqual([later && later.background, later && later.where], [undefined, 'another VS Code window'], 'past it, the engine\'s own refusal');
});

/* A chat tab of A in a window whose conversations open through `letGo` (createHostLetGo with `h`). */
function tabSetup(h, { page = true, iconFor = null } = {}) {
  const letGo = createHostLetGo(h.deps);
  const state = { refusing: false };
  const manager = createSessionManager({
    info: async (id) => ({ id, title: 'Saved title', cwd: '/w', status: 'idle' }),
    makeConversation: async ({ id }) => letGo.open(id, async () => {
      if (state.refusing) throw refusal();
      return { on: () => () => {}, send() {}, abort() {}, dispose() {} };
    }, 'claude'),
  });
  const views = [], shown = [], watches = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { const v = { panel, entry, dispose() {} }; shown.push(v); return v; },
    focus: () => {},
    busy: async () => false,
    heldPage: page ? (panel, held) => {
      const v = { panel, held, banners: [held.banner], refreshed: 0, disposed: 0, banner(b) { v.banners.push(b); }, refresh() { v.refreshed++; }, dispose() { v.disposed++; } };
      views.push(v);
      return v;
    } : () => null,
    watchBackground: (id, on) => { const w = { id, on, disposed: false, dispose() { w.disposed = true; } }; watches.push(w); return w; },
    backgroundHistory: (id) => letGo.history(id),
    backgroundAnswer: (id, method, params) => letGo.answer(id, method, params),
    onReleased: () => ({ dispose() {} }),
    ...(iconFor ? { iconFor } : {}),
  });
  return { provider, manager, views, shown, watches, state };
}

test("a restored tab of a conversation running in the background process shows its history from there under a banner that says so, and opens once that process lets go of it", async () => {
  const events = [{ type: 'userMessage', text: 'Fix the build', at: 1 }, { type: 'text', delta: 'Working on it', at: 2 }];
  const h = hostOf({ answer: { outcome: 'later', state: 'working' }, events, row: { sessionId: A, engine: 'claude', state: 'working', attached: 0, lastActiveAt: 1 } });
  const s = tabSetup(h);
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.equal(s.shown.length, 0, 'not opened here while it runs there');
  assert.equal(s.views.length, 1);
  assert.deepEqual(s.views[0].banners[0], { text: WORDS.working, retry: true, busy: false });
  assert.equal(s.views[0].held.engine, 'claude');
  assert.deepEqual(await s.views[0].held.read(), events, 'its history is what the background process has');
  assert.equal(typeof s.views[0].held.answer, 'function', 'and its prompts are answered there');
  assert.equal(s.watches.length, 1, 'it watches the background process');

  s.watches[0].on.changed({ state: 'waiting', words: WORDS.waiting });
  assert.deepEqual([s.views[0].banners.at(-1), s.views[0].refreshed], [{ text: WORDS.waiting, retry: true, busy: false }, 1], 'a change of what it does there changes the banner and reads its history again');

  h.row = null;
  h.answer = { outcome: 'notOpen' };
  await s.watches[0].on.gone();
  for (let i = 0; i < 5 && !s.shown.length; i++) await tick();
  assert.equal(s.shown.length, 1, 'once the process has let go of it, it opens in the same tab');
  assert.equal(s.shown[0].panel, panel);
  assert.equal(s.watches[0].disposed, true, 'and stops watching');
  assert.ok(!s.views[0].banners.some((b) => /another VS Code window/.test(b.text)), 'no banner names another window');
});

test("the tab's icon has the dot of what the conversation does in the background process, follows it, and once it opens here has its own", async () => {
  const icons = { working: { dot: 'green' }, waiting: { dot: 'red' }, background: { dot: 'greenRing' }, stopped: { dot: 'none' } };
  const asked = [];
  const iconFor = (activity, snap) => { asked.push([activity, snap && snap.sessionId]); return icons[activity] || icons.stopped; };
  const h = hostOf({ answer: { outcome: 'later', state: 'background' }, events: [], row: { sessionId: A, engine: 'claude', state: 'background', attached: 0, lastActiveAt: 1 } });
  const s = tabSetup(h, { iconFor });
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.deepEqual([s.shown.length, panel.iconPath, asked[0]], [0, icons.background, ['background', A]], 'while it runs work in the background there, the green ring');
  s.watches[0].on.changed({ state: 'working', words: WORDS.working });
  assert.equal(panel.iconPath, icons.working, 'a turn there: the green dot');
  s.watches[0].on.changed({ state: 'waiting', words: WORDS.waiting });
  assert.equal(panel.iconPath, icons.waiting, 'a wait for an answer there: red');
  s.watches[0].on.changed({ state: 'stopped', words: '' });
  assert.equal(panel.iconPath, icons.stopped, 'nothing running there: no dot');
  h.row = null;
  h.answer = { outcome: 'notOpen' };
  await s.watches[0].on.gone();
  for (let i = 0; i < 5 && !s.shown.length; i++) await tick();
  assert.deepEqual([s.shown.length, panel.iconPath, asked.at(-1)[0]], [1, icons.stopped, 'stopped'], 'opened here, the icon is that of its own state here');
});

test("the tab's icon is that of the agent the background process names, though this window has not listed the conversation", async () => {
  /* As chat/index.js iconFor: the icons of the agent the window's router gave the conversation to, or failing that the
     one the snapshot names, and none for an agent not known. This window's router names none here (no engineOf). */
  const sets = { codex: { working: { codex: 'green' }, background: { codex: 'greenRing' }, stopped: { codex: 'none' } } };
  const asked = [];
  const iconFor = (activity, snap) => { asked.push([activity, snap && snap.sessionId, snap && snap.engine]); const set = sets[(snap && snap.engine) || '']; return set ? set[activity] : undefined; };
  const h = hostOf({ answer: { outcome: 'later', state: 'working' }, events: [], row: { sessionId: A, engine: 'codex', state: 'working', attached: 0, lastActiveAt: 1 } });
  const s = tabSetup(h, { iconFor });
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.deepEqual([s.shown.length, asked[0], panel.iconPath], [0, ['working', A, 'codex'], sets.codex.working], "the background process's agent's icon with the green dot of a turn there");
  s.watches[0].on.changed({ state: 'background', words: WORDS.background });
  assert.deepEqual([asked.at(-1), panel.iconPath], [['background', A, 'codex'], sets.codex.background], 'and with the green ring once only work in the background runs there');
});

test('without a history page the tab still says where it runs, and opens once that process lets go of it', async () => {
  const h = hostOf({ answer: { outcome: 'later', state: 'working' } });
  const s = tabSetup(h, { page: false });
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.ok(panel.webview.html.includes(WORDS.working), 'the page says what the conversation does there');
  assert.doesNotMatch(panel.webview.html, /another VS Code window|could not be opened/);
  h.row = null;
  await s.watches[0].on.gone();
  for (let i = 0; i < 5 && !s.shown.length; i++) await tick();
  assert.equal(s.shown.length, 1);
});

test('an idle conversation of the background process opens in its restored tab at once', async () => {
  const h = hostOf();
  const s = tabSetup(h);
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.deepEqual([s.shown.length, s.views.length, h.asked.map((x) => x[0])], [1, 0, ['letGo']]);
  assert.doesNotMatch(String(panel.webview.html || ''), /another VS Code window/);
});

test('the history page reads its history with `read` when it is given, whatever the engine can read', async () => {
  const { createHeldPage } = require('../../src/host/held-page');
  const made = [];
  const heldPage = createHeldPage({ backend: { engine: () => ({}), engineOf: () => 'claude' }, makePanel: (opts) => {
    const c = { opts, replaced: [], disposed: false, replaceHistory(e) { c.replaced.push(e); }, setReadOnly() {}, dispose() {} };
    made.push(c);
    return c;
  } });
  const panel = control.panel();
  const events = [{ type: 'userMessage', text: 'hi', at: 5 }];
  const v = heldPage(panel, { sessionId: A, engine: 'claude', banner: { text: 'x' }, read: async () => events });
  assert.ok(v, 'a page, though the engine reads no history');
  await tick(); await tick();
  assert.equal(made[0].replaced.length, 1);
  assert.equal(made[0].replaced[0][0].text, 'hi');
  assert.equal(heldPage(panel, { sessionId: A, engine: 'claude', banner: { text: 'x' } }), null, 'and none without `read`');
});

test('the history page given `answer` sends the page\'s answers to a permission prompt and a question there, and reads its history again', async () => {
  const { createHeldPage, REFUSED } = require('../../src/host/held-page');
  const made = [];
  const heldPage = createHeldPage({ backend: { engine: () => ({}), engineOf: () => 'claude' }, makePanel: (opts) => {
    const c = { opts, replaced: [], disposed: false, replaceHistory(e) { c.replaced.push(e); }, setReadOnly() {}, dispose() {} };
    made.push(c);
    return c;
  } });
  const answers = [];
  let reads = 0;
  const read = async () => { reads++; return [{ type: 'userMessage', text: 'hi', at: 5 }]; };
  heldPage(control.panel(), { sessionId: A, engine: 'claude', banner: { text: 'x' }, read, answer: async (method, params) => { answers.push([method, params]); return method === 'respondPermission'; } });
  await tick(); await tick();
  const p = made[0].opts;
  assert.equal(await p.respond('p1', 'allowSession', { destination: 'localSettings', readToEnd: true, other: 1 }), true);
  assert.equal(await p.respond('p2', 'deny', { message: 'not that' }), true);
  assert.equal(await p.respond('p3', 'allow'), true);
  assert.equal(await p.conversation.respondQuestion('q1', { action: 'accept', content: { db: 'sqlite' } }), false, "the host's false comes back to the page");
  await tick(); await tick();
  assert.deepEqual(answers, [
    ['respondPermission', { requestId: 'p1', decision: 'allowSession', destination: 'localSettings', readToEnd: true }],
    ['respondPermission', { requestId: 'p2', decision: 'deny', message: 'not that' }],
    ['respondPermission', { requestId: 'p3', decision: 'allow' }],
    ['respondQuestion', { requestId: 'q1', answer: { action: 'accept', content: { db: 'sqlite' } } }],
  ]);
  assert.equal(reads, 5, 'its history is read once to begin with and again after each answer');

  heldPage(control.panel(), { sessionId: A, engine: 'claude', banner: { text: 'x' }, read });
  const q = made[1].opts;
  await assert.rejects(q.respond('p1', 'allow'), (e) => e.message === REFUSED, 'without `answer` the page answers nothing');
  assert.equal(typeof q.conversation.respondQuestion, 'undefined');
});

test("the turn of a conversation the background process has is stopped, sent a message and has a call moved there, under the key its peek gave, without attaching to it", async () => {
  const key = `claude:${A}`;
  const h = hostOf({ answer: { outcome: 'later', state: 'working' }, events: [{ type: 'userMessage', text: 'hi', at: 1 }], key,
    replies: { abort: true, send: { end: { type: 'turnEnd', reason: 'endTurn' } }, runInBackground: 'moved' } });
  const lg = createHostLetGo(h.deps);
  assert.equal(lg.takes(A), false, 'nothing is known of its key before its peek');
  assert.equal(await lg.act(A, 'abort', { requestId: 'x' }), true);
  assert.equal(lg.takes(A), true, 'its peek gave a key');
  assert.deepEqual(await lg.act(A, 'send', { text: 'Reply queued.', extra: { images: [] }, op: 'op1', key: 'other' }), { end: { type: 'turnEnd', reason: 'endTurn' } });
  assert.equal(await lg.act(A, 'runInBackground', { toolId: 'call-1' }), 'moved', "the host's own answer comes back");
  assert.deepEqual(h.asked, [['peek', { id: A }], ['abort', { key }], ['send', { key, text: 'Reply queued.', extra: { images: [] }, op: 'op1' }],
    ['runInBackground', { key, toolId: 'call-1' }]], 'only the fields the host takes go with each, under the key of its peek; nothing attaches to the conversation');
  await assert.rejects(lg.act(A, 'attach', {}), /no such request/, 'only the three are taken');
  h.replies.send = null;
  await assert.rejects(lg.act(A, 'send', { text: 'x' }), (e) => e.message === NO_HOST && e.code === 'noHost', 'with no host to take it, it fails and says so');
  const gone = Object.assign(new Error('The conversation is not open in the conversation host.'), { code: 'notOpen' });
  const refusing = createHostLetGo({ ...h.deps, ask: async (method) => { if (method === 'peek') return { key, events: [] }; if (method === 'send') throw gone; return null; } });
  await assert.rejects(refusing.act(A, 'send', { text: 'x' }), (e) => e.code === 'notOpen', "the host's own refusal comes back as it is");

  const old = hostOf({ answer: { outcome: 'later', state: 'working' }, events: [], replies: { abort: true } });
  const olg = createHostLetGo(old.deps);
  await assert.rejects(olg.act(A, 'abort', {}), (e) => e.code === 'noKey' && e.message === NO_KEY, 'one whose peek gives no key takes nothing');
  assert.equal(olg.takes(A), false);
});

test("while a turn runs or waits for an answer in the background process, the tab's history page has its message box in use and does what it asks there; with work in the background alone it does not", async () => {
  const events = [{ type: 'userMessage', text: 'Wait a minute.', at: 1 }];
  const h = hostOf({ answer: { outcome: 'later', state: 'working' }, events, key: `claude:${A}`, replies: { abort: true } });
  const letGo = createHostLetGo(h.deps);
  const kept = [];
  const s = tabSetup(h);
  s.provider.deps.backgroundAct = (id, method, params) => letGo.act(id, method, params);
  s.provider.deps.backgroundTakes = (id) => letGo.takes(id);
  s.provider.deps.backgroundLater = (id, text, extra) => kept.push([id, text, extra]);
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  const v = s.views[0];
  assert.deepEqual(v.banners[0], { text: WORDS.working, retry: true, busy: false, live: true }, 'a turn there: the box is in use');
  assert.equal(await v.held.act('abort', {}), true, "the page's Stop goes to the background process");
  assert.equal(typeof v.held.takes, 'function');
  await v.held.read();
  assert.equal(v.held.takes(), true);
  v.held.later('Reply later.', {});
  assert.deepEqual(kept, [[A, 'Reply later.', {}]], 'a message it did not take is kept for this conversation');
  s.watches[0].on.changed({ state: 'waiting', words: WORDS.waiting });
  assert.equal(v.banners.at(-1).live, true, 'waiting for an answer there, its turn still runs');
  s.watches[0].on.changed({ state: 'background', words: WORDS.background });
  assert.deepEqual(v.banners.at(-1), { text: WORDS.background, retry: true, busy: false }, 'work in the background alone: out of use, as before');

  const b = hostOf({ answer: { outcome: 'later', state: 'background' }, events, key: `claude:${A}` });
  const sb = tabSetup(b);
  sb.provider.deps.backgroundAct = () => true;
  await sb.provider.resolveCustomEditor(sb.provider.openCustomDocument(uriOf(A)), control.panel());
  assert.deepEqual(sb.views[0].banners[0], { text: WORDS.background, retry: true, busy: false }, 'one with work in the background alone opens with its box out of use');

  const plain = hostOf({ answer: { outcome: 'later', state: 'working' }, events });
  const sp = tabSetup(plain);
  await sp.provider.resolveCustomEditor(sp.provider.openCustomDocument(uriOf(A)), control.panel());
  assert.deepEqual([sp.views[0].banners[0].live, sp.views[0].held.act], [undefined, undefined], 'a window that cannot reach the turn there keeps the box out of use');
});
