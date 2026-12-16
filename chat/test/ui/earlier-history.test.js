// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The older messages of a long transcript whose replay holds its latest turns and begins with an earlierHistory
 * event: the view model's `earlier`, withEarlier()'s merge, the panel reading the turns before the earliest one with
 * history({ before }) and building the view again with them in front, the page's helpers and source, the model-choice
 * facade and the conversation host passing `before` on.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor, earlierOf, withEarlier, keepEarlier } = require('../../src/host/history');
const { withModelChoice } = require('../../src/host/model-choice');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* One replayed turn of the transcript, starting at byte `offset`. */
function turn(offset, text, reply, costUsd) {
  const id = `replay-${offset}`;
  const at = 1000000 + offset * 10;
  return [
    { type: 'turnStart', turnId: id, at },
    { type: 'userMessage', text, at },
    { type: 'text', delta: reply, at: at + 1 },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd, at: at + 2 },
    { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 3 },
  ];
}
/* The conversation costs 5: the latest replay shows two turns of 1 and leaves out 3, which the turns before it cost. */
const LATEST = () => [
  { type: 'earlierHistory', before: 300 },
  { type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 0, costUsd: 3 },
  ...turn(300, 'third', 'c', 1), ...turn(400, 'fourth', 'd', 1),
  { type: 'title', title: 'A long one' },
];
const BEFORE_300 = () => [{ type: 'earlierHistory', before: 100 }, ...turn(100, 'first', 'a', 1), ...turn(200, 'second', 'b', 1)];
const BEFORE_100 = () => [...turn(0, 'zero', 'z', 1)];
const PAGES = { 300: BEFORE_300, 100: BEFORE_100 };

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const users = (items) => items.filter((i) => i.kind === 'user').map((i) => i.text);
const resets = (panel) => panel.posted.filter((m) => m.type === 'reset');

/* A panel over a fake conversation whose history({ before }) gives `pages[before]`; `history: false` leaves it without
   history(). The page has loaded. */
function setup(opts = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const asked = [];
  const pages = opts.pages || PAGES;
  if (opts.history !== false) {
    conversation.history = async (o) => {
      asked.push(o);
      const p = pages[o && o.before];
      if (p instanceof Error) throw p;
      return typeof p === 'function' ? p() : [];
    };
  }
  const kept = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, history: [],
    onEarlier: (older, before) => kept.push({ older, before }) });
  for (const ev of historyFor(opts.events || LATEST()).events) chat.dispatch(ev);
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat, conversation, asked, kept };
}
async function load(t) {
  t.panel.posted.length = 0;
  t.panel.fromPage({ type: 'loadEarlier' });
  await t.chat.loadingEarlier;
  await settle(0);
}

test('an earlierHistory event before any item says the transcript holds earlier turns; one after an item, or without a place, does not', () => {
  const s = vm.reduceAll(LATEST(), vm.initialState());
  assert.deepEqual(s.earlier, { before: 300 });
  assert.equal(vm.head(s).earlier, true);
  assert.equal(vm.head(vm.initialState()).earlier, false);
  assert.equal(vm.head(vm.reduceAll([...turn(0, 'a', 'b', 1), { type: 'earlierHistory', before: 5 }], vm.initialState())).earlier, false, 'after an item');
  for (const before of [-1, 1.5, '7', undefined]) {
    assert.equal(vm.head(vm.reduceAll([{ type: 'earlierHistory', before }], vm.initialState())).earlier, false, String(before));
  }
});

test('withEarlier puts the older turns first, with their own earlierHistory event, and counts the cost the latest replay left out once', () => {
  const merged = withEarlier(historyFor(BEFORE_300()).events, historyFor(LATEST()).events);
  assert.equal(earlierOf(merged), 100);
  assert.deepEqual(merged.filter((e) => e.type === 'earlierHistory').map((e) => e.before), [100], 'only the first');
  assert.deepEqual(merged[1], { type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 0, costUsd: 1 },
    'what the turns before 100 cost goes right after it: 3 less the 2 the turns read now cost');
  assert.deepEqual(users(vm.reduceAll(merged, vm.initialState()).items), ['first', 'second', 'third', 'fourth']);
  assert.equal(vm.head(vm.reduceAll(merged, vm.initialState())).costUsd, 5, 'the conversation\'s cost as before');
  const whole = withEarlier(historyFor(BEFORE_100()).events, merged);
  assert.equal(earlierOf(whole), null, 'the start of the transcript');
  assert.equal(whole.some((e) => e.type === 'usage' && !e.input && !e.output), false, 'nothing is left out, so no cost goes first');
  assert.equal(vm.head(vm.reduceAll(whole, vm.initialState())).costUsd, 5);
  assert.equal(withEarlier(BEFORE_100(), turn(5, 'x', 'y', 1)), null, 'events that do not begin with earlierHistory have nothing before them');

  const saved = { records: [], events: historyFor(LATEST()).events };
  assert.equal(keepEarlier(saved, BEFORE_300(), 400), saved, 'turns read for another place are not kept');
  assert.deepEqual(users(vm.reduceAll(keepEarlier(saved, BEFORE_300(), 300).events, vm.initialState()).items), ['first', 'second', 'third', 'fourth']);
});

test('the page is offered the older messages only for a transcript with earlier turns and a conversation that can read them', () => {
  const long = setup();
  try {
    assert.equal(resets(long.panel).pop().head.earlier, true);
    assert.equal(long.panel.posted.find((m) => m.type === 'caps').earlier, true);
  } finally { long.chat.dispose(); }
  const short = setup({ events: [...turn(0, 'one', 'a', 1)] });
  try {
    assert.equal(resets(short.panel).pop().head.earlier, false);
    assert.equal(short.chat.events, null, 'a view with nothing before it keeps no events');
  } finally { short.chat.dispose(); }
  const none = setup({ history: false });
  try {
    assert.equal(none.panel.posted.find((m) => m.type === 'caps').earlier, false, 'without history() the page leaves the button out');
  } finally { none.chat.dispose(); }
});

test('asking for the older messages reads the turns before the earliest one and the page gets them in front, with shift, until the start is reached', async () => {
  const t = setup();
  try {
    const had = t.chat.state.items.length;
    await load(t);
    assert.deepEqual(t.asked, [{ before: 300 }], 'history() is asked for the turns before the earlierHistory event\'s place');
    let reset = resets(t.panel).pop();
    assert.deepEqual(users(reset.items), ['first', 'second', 'third', 'fourth']);
    assert.equal(reset.shift, reset.items.length - had, 'shift: how many items came in above the ones the page had');
    assert.ok(reset.shift > 0);
    assert.deepEqual(reset.items.map((it) => it.id), reset.items.map((_, i) => `i${i + 1}`), 'every item keeps the place its id gives it');
    assert.equal(reset.items[reset.shift].text, 'third', 'the first item the page had is now shift places on');
    const turns = reset.items.filter((i) => i.kind === 'user').map((i) => i.turn);
    assert.equal(new Set(turns).size, turns.length, 'turn ids stay unique');
    assert.deepEqual([reset.head.earlier, reset.head.costUsd, reset.head.title], [true, 5, 'A long one'], 'more before them, the cost counted once, the title kept');
    assert.deepEqual(t.kept.map((k) => [k.before, users(vm.reduceAll(k.older, vm.initialState()).items)]), [[300, ['first', 'second']]], 'the host hears of the turns read');

    const before = t.chat.state.items.length;
    await load(t);
    assert.deepEqual(t.asked, [{ before: 300 }, { before: 100 }], 'the next press asks from the new earliest point');
    reset = resets(t.panel).pop();
    assert.deepEqual(users(reset.items), ['zero', 'first', 'second', 'third', 'fourth']);
    assert.equal(reset.shift, reset.items.length - before);
    assert.deepEqual([reset.head.earlier, reset.head.costUsd], [false, 5], 'at the start of the transcript the button goes');
    assert.equal(t.chat.events, null, 'with nothing more to load, the events are let go');

    t.panel.posted.length = 0;
    t.panel.fromPage({ type: 'loadEarlier' });
    await settle(0);
    assert.equal(t.asked.length, 2, 'nothing more is read');
    assert.equal(t.panel.posted.find((m) => m.type === 'earlier').ok, false);
  } finally { t.chat.dispose(); }
});

test('after the turns come in, the my-messages list, Focus view, rewind and fork find each message by its new id', async () => {
  const t = setup();
  try {
    await load(t);
    const items = t.chat.state.items;
    assert.deepEqual(C.outlineRows(items, new Set()).filter((r) => r.kind === 'user').map((r) => [r.n, items[Number(r.id.slice(1)) - 1].text]),
      [[1, 'first'], [2, 'second'], [3, 'third'], [4, 'fourth']]);
    const hidden = P.focusHidden(items);
    for (const id of hidden) assert.ok(items.some((it) => it.id === id));
    const third = items.find((it) => it.kind === 'user' && it.text === 'third');
    assert.deepEqual([t.chat.userItem(third.id).ordinal, t.chat.userItem(third.id).item.text], [2, 'third'], 'the ordinal rewind and fork go by');
  } finally { t.chat.dispose(); }
});

test('events that come while the earlier turns are read stay after them, and deltas are kept as one event', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const t = setup({ pages: { 300: () => gate.then(BEFORE_300) } });
  try {
    t.panel.fromPage({ type: 'loadEarlier' });
    t.chat.dispatch({ type: 'turnStart', turnId: 'live-1', at: 2000000 });
    t.chat.dispatch({ type: 'userMessage', text: 'fifth', at: 2000000 });
    for (const d of ['hel', 'lo ', 'there']) t.chat.dispatch({ type: 'text', delta: d });
    t.chat.dispatch({ type: 'turnEnd', turnId: 'live-1', reason: 'endTurn', at: 2000100 });
    assert.equal(t.chat.events.filter((e) => e.type === 'text' && e.delta === 'hello there').length, 1, 'the three deltas as one');
    const reply = t.chat.state.items.find((it) => it.kind === 'text' && it.text === 'hello there');
    release();
    await t.chat.loadingEarlier;
    assert.deepEqual(users(t.chat.state.items), ['first', 'second', 'third', 'fourth', 'fifth']);
    const again = t.chat.state.items.find((it) => it.kind === 'text' && it.text === 'hello there');
    assert.equal(again.at, reply.at, 'a delta without a time keeps the time it was shown with');
  } finally { t.chat.dispose(); }
});

test('a failure leaves the view as it was and tells the page in a short line; one press at a time', async () => {
  const t = setup({ pages: { 300: new Error('the transcript is gone') } });
  try {
    const had = t.chat.state.items.length;
    await load(t);
    assert.deepEqual(t.panel.posted.filter((m) => m.type === 'earlier').map((m) => [m.ok, m.error]), [[false, 'the transcript is gone']]);
    assert.equal(resets(t.panel).length, 0);
    assert.deepEqual([t.chat.state.items.length, vm.head(t.chat.state).earlier], [had, true], 'still offered, to try again');
  } finally { t.chat.dispose(); }
  const empty = setup({ pages: {} });
  try {
    const had = empty.chat.state.items.length;
    await load(empty);
    assert.deepEqual(empty.panel.posted.filter((m) => m.type === 'earlier').map((m) => [m.ok, m.none, m.error]), [[false, true, undefined]], 'none read is not a failure');
    assert.deepEqual([resets(empty.panel).length, empty.chat.state.items.length], [0, had], 'and leaves the view as it was');
  } finally { empty.chat.dispose(); }
  let release;
  const gate = new Promise((r) => { release = r; });
  const once = setup({ pages: { 300: () => gate.then(BEFORE_300) } });
  try {
    once.panel.fromPage({ type: 'loadEarlier' });
    once.panel.fromPage({ type: 'loadEarlier' });
    release();
    await once.chat.loadingEarlier;
    assert.equal(once.asked.length, 1);
  } finally { once.chat.dispose(); }
});

test('the top of the log says what Claude Code\'s panel says: nothing while the older messages come by themselves, then loading, none saved, or a failure to try again', () => {
  const view = (more = {}) => ({ line: '', quiet: true, button: '', reason: '', ...more });
  assert.deepEqual(P.earlierView({ busy: false, error: '' }), view(), 'no button to press');
  assert.deepEqual(P.earlierView({ busy: true, error: '' }), view({ line: 'Loading older messages…' }));
  assert.deepEqual(P.earlierView({ busy: false, error: '', none: true }), view({ line: 'Older messages aren’t saved in this session' }));
  assert.deepEqual(P.earlierView({ busy: false, error: 'gone' }), view({ line: 'Couldn’t load older messages. Try again.', quiet: false, button: 'Show older messages', reason: 'gone' }),
    'after a failure, Show older messages tries again');
  const paint = /function paintEarlier\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /earlierBtn\.hidden = !v\.button;/);
  assert.match(paint, /earlierNote\.classList\.toggle\('earlier-quiet', v\.quiet\);/);
  assert.match(paint, /earlierEl\.hidden = !v\.line && !v\.button;/);
  assert.match(PAGE, /earlierAsk = m\.ok === false && m\.none === true \? \{ busy: false, error: '', none: true \}/, 'the page takes none from the extension');
  assert.match(PAGE, /if \(shift && earlierAsk\.busy\) sayToReader\('Older messages shown'\);\n\s*earlierAsk = \{ busy: false, error: '' \};/, 'a screen reader hears that they came');
  assert.match(CSS, /\.earlier-note\.earlier-quiet \{\n  color: var\(--muted\);\n  font-style: italic;\n\}/, 'reading them or finding none is no error');
});

test('the older messages are asked for near the top, at once while the rows do not fill two screens, and not while some wait or one failed', () => {
  const at = (more = {}) => P.earlierDue({ offered: true, busy: false, none: false, error: '', staged: false, held: false, top: 5000, height: 20000, view: 800, ...more });
  assert.equal(at(), false, 'far from the top');
  assert.equal(at({ top: 799 }), true, 'within a screen of the top');
  assert.equal(at({ top: 0 }), true);
  assert.equal(at({ height: 1500 }), true, 'rows that do not fill two screens');
  for (const k of ['busy', 'none', 'staged', 'held']) assert.equal(at({ top: 0, [k]: true }), false, k);
  assert.equal(at({ top: 0, error: 'gone' }), false, 'a failure waits for Show older messages');
  assert.equal(at({ top: 0, offered: false }), false);
  assert.equal(P.earlierDue(null), false);
  assert.match(PAGE, /log\.addEventListener\('scroll', askEarlier, \{ passive: true \}\);\n\s*log\.addEventListener\('wheel', \(e\) => \{ if \(e\.deltaY < 0\) askEarlier\(\); \}, \{ passive: true \}\);/,
    'scrolling up, and the wheel up at the top, ask');
  assert.match(PAGE, /earlierBtn\.addEventListener\('click', loadEarlier\);/);
  assert.match(PAGE, /requestAnimationFrame\(askEarlier\);/, 'each time the top is drawn');
});

test('a subagent\'s box whose first steps fell off says Older steps are not shown, as Claude Code\'s panel does; Codex\'s page keeps the count', () => {
  assert.match(PAGE, /c\.more\.textContent = AGENT === 'Codex' \? `\$\{child\.dropped\} earlier step\$\{child\.dropped === 1 \? '' : 's'\} not shown` : 'Older steps are not shown';/);
});

test('a page built again, a second tab and a tab opened later keep the turns loaded; a view drawn anew offers the button again', async () => {
  const t = setup();
  try {
    await load(t);
    t.panel.posted.length = 0;
    t.panel.fromPage({ type: 'ready' });
    const reset = resets(t.panel).pop();
    assert.deepEqual([users(reset.items), reset.shift], [['first', 'second', 'third', 'fourth'], undefined], 'a reloaded page gets them, with no shift');

    const twin = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: t.conversation,
      listModels: async () => [], respond: () => {}, history: [] });
    try {
      twin.adopt(t.chat.state, t.chat.events);
      await twin.loadEarlier();
      assert.deepEqual(users(twin.state.items), ['zero', 'first', 'second', 'third', 'fourth'], 'a second tab that adopted the view loads on from it');
    } finally { twin.dispose(); }

    const saved = keepEarlier(historyFor(LATEST()), t.kept[0].older, t.kept[0].before);
    const later = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: t.conversation,
      listModels: async () => [], respond: () => {}, history: saved.records });
    try {
      for (const ev of saved.events) later.dispatch(ev);
      assert.deepEqual([users(later.state.items), vm.head(later.state).costUsd, vm.head(later.state).earlier], [['first', 'second', 'third', 'fourth'], 5, true]);
    } finally { later.dispose(); }

    t.chat.replaceHistory(historyFor(LATEST()).events);
    assert.deepEqual([users(t.chat.state.items), vm.head(t.chat.state).earlier], [['third', 'fourth'], true], 'the host\'s events anew: the button again');
    await t.chat.loadEarlier();
    assert.deepEqual(users(t.chat.state.items), ['first', 'second', 'third', 'fourth']);
  } finally { t.chat.dispose(); }
});

test('the page keeps the row being read in place and moves the bookmarks with their replies', () => {
  assert.equal(P.shiftedId('i3', 4), 'i7');
  assert.equal(P.shiftedId('i3', 0), 'i3');
  assert.equal(P.shiftedId('i3-row', 4), 'i3-row', 'not an item id');
  assert.deepEqual(P.readingRow([{ id: 'i1', top: -80, bottom: -2 }, { id: 'i2', top: -2, bottom: 40 }, { id: 'i3', top: 40, bottom: 90 }]), { id: 'i2', offset: -2 });
  assert.equal(P.readingRow([{ id: 'i1', top: -80, bottom: -2 }]), null);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'loadEarlier' \}\)/, 'a press asks the extension');
  assert.match(PAGE, /const shift = Number\.isInteger\(m\.shift\) && m\.shift > 0 \? m\.shift : 0;\n\s*const reading = shift && !stick \? readingAt\(\) : null;/,
    'the row being read is measured before the log is cleared');
  assert.match(PAGE, /marked = new Set\(\[\.\.\.marked\]\.map\(\(id\) => P\.shiftedId\(id, shift\)\)\);/, 'bookmarks follow their replies');
  assert.match(PAGE, /if \(at && holdRow\(at, reading\.offset\)\) stick = false;/);
  assert.match(PAGE, /let at = earlierEl\.parentNode === log \? earlierEl : null;\n.*n\.id === 'loadBar'.*\n\s*if \(at\) at\.after\(slice\); else log\.prepend\(slice\);/,
    'staged rows go in under the button, and under the line saying the messages could not be read');
  assert.match(PAGE, /if \(was !== null\) log\.scrollTop \+= held\.el\.getBoundingClientRect\(\)\.top - was;/, 'each slice above the held row scrolls the log by what it adds');
  assert.match(PAGE, /if \(log\.scrollTop === 0 && staged\.lastChild && !held\)/, 'a held row is not thrown to the top with the rest');
  assert.match(PAGE, /if \(n === earlierEl \|\| !shown\(n\)\) continue;/, 'the button is not a row of a reply');
});

test('the button is drawn as the page\'s other quiet controls, in the theme\'s colours', () => {
  const rules = [...CSS.matchAll(/(\.earlier[\w-]*[^{]*|#log\.holding\s*)\{([^}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
  assert.deepEqual(rules.map((r) => r[0]), ['.earlier[hidden]', '.earlier', '.earlier-btn', '.earlier-btn:not(:disabled):hover', '.earlier-btn:not(:disabled):hover', '.earlier-btn .codicon', '.earlier-note', '.earlier-note.earlier-quiet', '#log.holding'],
    'the second hover rule is the high-contrast themes\' outline');
  assert.match(CSS, /body\.vscode-high-contrast \.earlier-btn:not\(:disabled\):hover \{\n\s*outline: 1px dashed var\(--vscode-contrastActiveBorder/);
  const body = rules.map((r) => r[1]).join('\n');
  assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b|rgb|hsl/i, 'no colour of its own');
  for (const [, v] of body.matchAll(/(?:margin|padding|gap):\s*([^;]+);/g)) {
    for (const n of v.match(/\d+(?=px)/g) || []) assert.ok(['0', '4', '8', '12', '16', '24'].includes(n), `${v}`);
  }
  assert.match(body, /border-radius: 6px;/);
  assert.match(body, /color: var\(--vscode-errorForeground\);/);
  assert.match(body, /overflow-anchor: none;/);
});

test('the model-choice facade passes history()\'s argument on', async () => {
  const seen = [];
  const inner = { on: () => () => {}, history: (...a) => { seen.push(a); return ['x']; } };
  const facade = withModelChoice(inner, { needsChoice: false, choose: async () => null, tell: () => {} });
  assert.deepEqual(facade.history({ before: 7 }), ['x']);
  facade.history();
  assert.deepEqual(seen, [[{ before: 7 }], []]);
});

test('through the conversation host, history({ before }) reads the earlier turns from the host\'s engine without attaching again', { skip: process.platform === 'win32' ? 'a Unix socket' : false }, async () => {
  const H = (f) => require(path.join(ROOT, '..', 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(ROOT, '..', 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(ROOT, '..', 'src', 'engines', 'index.js'));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'earlier-'));
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  let w = null;
  try {
    assert.deepEqual(await host.listen(), { listening: true });
    w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
    const c = await w.createSession(base, {});
    await c.send('hello');
    const inner = fake.live.get(c.id);
    const plain = inner.history;
    const asked = [];
    inner.history = async (o) => { asked.push(o); return o && o.before === 300 ? BEFORE_300() : plain(); };
    const older = await c.history({ before: 300 });
    assert.deepEqual([asked, users(vm.reduceAll(older, vm.initialState()).items)], [[{ before: 300 }], ['first', 'second']]);
    const seen = [];
    c.on((ev) => seen.push(ev.type));
    await c.send('again');
    assert.ok(seen.includes('turnEnd'), 'the conversation goes on in this window');
    assert.equal(asked.length, 1, 'the host read its engine once');
  } finally {
    if (w) await w.dispose();
    await host.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
});
