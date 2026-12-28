// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The permission card of the chat page: denying with a sentence, which the panel, the model-choice facade and the
 * conversation host pass on to the engine's respondPermission(requestId, 'deny', message); the command's
 * description under it and on its Bash row; and the allowSession button naming what it grants (allowRules,
 * allowDirectories, allowMode on the request). The page's own logic is tested without the page (media/chat.js's
 * ChatPage), with a look at its source where only the page can run it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { withModelChoice } = require('../../src/host/model-choice');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
const begin = () => vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 10 }, { type: 'userMessage', text: 'go', at: 10 }], vm.initialState(), 10);

/* A panel over a conversation of `engine` whose answers are recorded with every argument the panel passed, and the
   messages sent to it with theirs; `opts.answer` is what respond() returns (true by default). `fire` gives the
   conversation an event. `order` lists both as they came: 'respond <requestId>' and 'send <text>'. */
function setup(engine, opts = {}) {
  const listeners = new Set();
  const sent = [];
  const order = [];
  const conversation = {
    ...(engine ? { engine } : {}),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send(...args) { sent.push(args); order.push(`send ${args[0]}`); return new Promise(() => {}); }, abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: false, files: false, selection: false }),
  };
  const answers = [];
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
    respond: (...args) => { answers.push(args); order.push(`respond ${args[0]}`); return 'answer' in opts ? opts.answer : true; } });
  const fire = (ev) => { for (const fn of listeners) fn(ev); };
  return { panel, chat, answers, sent, order, fire };
}

test('a Claude Code page offers the deny box, and its words reach respond() as the third argument only with a denial that has them', async () => {
  const { panel, chat, answers } = setup('claude');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(panel, 'caps').pop().denyMessage, true, 'the page shows the box');
  panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'deny', message: '  Use yarn test instead  ' });
  panel.fromPage({ type: 'permission', requestId: 'p2', decision: 'deny' });
  panel.fromPage({ type: 'permission', requestId: 'p3', decision: 'deny', message: '   ' });
  panel.fromPage({ type: 'permission', requestId: 'p4', decision: 'allowOnce', message: 'ignored' });
  panel.fromPage({ type: 'permission', requestId: 'p5', decision: 'deny', message: 42 });
  panel.fromPage({ type: 'permission', requestId: 'p6', decision: 'deny', message: 'x'.repeat(5000) });
  await settle();
  assert.deepEqual(answers.slice(0, 5), [
    ['p1', 'deny', { message: 'Use yarn test instead' }],
    ['p2', 'deny'],
    ['p3', 'deny'],
    ['p4', 'allowOnce'],
    ['p5', 'deny'],
  ], 'trimmed; a plain denial, an empty box, words with an allowance and words that are not text call it with two arguments');
  assert.equal(answers[5][2].message.length, 4000, 'a sentence is cut to 4000 characters');
  chat.dispose();
});

test('the window hands an answer given with words to the conversation as it is, as it does Deny; any other answer saves the edits first and passes on what an allow takes', async () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  const at = INDEX.indexOf('      respond: (requestId, decision, opts) => ');
  const end = INDEX.indexOf(',\n      beforeSend: saveEdited,', at);
  assert.ok(at > 0 && end > at, 'the respond the window gives the panel');
  const calls = [];
  const conv = { respond: (...a) => { calls.push(['respond', ...a]); return true; } };
  const saveEdited = () => { calls.push(['save']); return Promise.resolve(); };
  const { allowExtras } = require('../../src/host/model-choice');
  const respond = new Function('conv', 'saveEdited', 'allowExtras', `return ${INDEX.slice(at + '      respond: '.length, end)};`)(conv, saveEdited, allowExtras);
  respond('p1', 'cancel', { message: 'Use the staging table instead' });
  respond('p2', 'decline', { message: 'Use the staging table instead' });
  respond('p3', 'deny', { message: 'Use yarn test instead' });
  assert.deepEqual(calls, [['respond', 'p1', 'cancel', { message: 'Use the staging table instead' }], ['respond', 'p2', 'decline', { message: 'Use the staging table instead' }],
    ['respond', 'p3', 'deny', { message: 'Use yarn test instead' }]], 'a Codex request\'s decline and cancel with words go with them, at once, as Deny does');
  calls.length = 0;
  await respond('p4', 'decline');
  await respond('p5', 'allowOnce', { input: { content: 'x' } });
  assert.deepEqual(calls, [['save'], ['respond', 'p4', 'decline'], ['save'], ['respond', 'p5', 'allowOnce', { input: { content: 'x' } }]], 'without words, as before');
});

test('a page whose conversation names no engine has no deny box, and words sent for one are neither passed on nor sent', async () => {
  const { panel, chat, answers, sent } = setup(undefined);
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(panel, 'caps').pop().denyMessage, false);
  panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'deny', message: 'Use yarn test instead' });
  await settle();
  assert.deepEqual(answers, [['p1', 'deny']]);
  assert.deepEqual(sent, []);
  chat.dispose();
});

test('a Codex page offers the deny box; its words reach respond() with Deny and with Codex\'s decline and cancel, which the engine sends on itself', async () => {
  const { panel, chat, answers, sent } = setup('codex');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(panel, 'caps').pop().denyMessage, true, 'the page shows the box');
  chat.offers = () => true;
  panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'deny', message: '  Use yarn test instead  ' });
  panel.fromPage({ type: 'permission', requestId: 'p2', decision: 'decline', message: 'Use yarn test instead' });
  panel.fromPage({ type: 'permission', requestId: 'p3', decision: 'cancel', message: 'Use yarn test instead' });
  panel.fromPage({ type: 'permission', requestId: 'p4', decision: 'decline' });
  panel.fromPage({ type: 'permission', requestId: 'p5', decision: 'accept', message: 'ignored' });
  panel.fromPage({ type: 'permission', requestId: 'p6', decision: 'decline', message: '   ' });
  panel.fromPage({ type: 'permission', requestId: 'p7', decision: 'cancel', message: 'x'.repeat(5000) });
  await settle();
  assert.deepEqual(answers.slice(0, 6), [
    ['p1', 'deny', { message: 'Use yarn test instead' }],
    ['p2', 'decline', { message: 'Use yarn test instead' }],
    ['p3', 'cancel', { message: 'Use yarn test instead' }],
    ['p4', 'decline'],
    ['p5', 'accept'],
    ['p6', 'decline'],
  ], 'trimmed, with each answer that denies; a denial with none, an allow with words and an empty box call it with two arguments');
  assert.equal(answers[6][2].message.length, 4000, 'a sentence is cut to 4000 characters');
  assert.deepEqual(sent, [], 'the panel sends no message of its own: Codex\'s engine sends the words once the denial has gone');
  chat.dispose();
});

test('an OpenCode page offers the deny box; its words, which OpenCode\'s answer cannot carry, go as the next message once the request is denied', async () => {
  const { panel, chat, answers, sent, order, fire } = setup('opencode');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(panel, 'caps').pop().denyMessage, true, 'the page shows the box');
  fire({ type: 'turnStart', turnId: 't1', at: 10 });
  fire({ type: 'userMessage', text: 'go', at: 10 });
  panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'deny', message: '  Use yarn test instead  ' });
  await settle();
  assert.deepEqual(answers, [['p1', 'deny']], 'the request is denied with no words, which OpenCode would drop');
  assert.deepEqual(sent, [['Use yarn test instead']], 'the words, trimmed, are sent as a message of their own');
  assert.deepEqual(order, ['respond p1', 'send Use yarn test instead'], 'after the denial');
  assert.deepEqual(chat.state.queued.map((q) => q.text), ['Use yarn test instead'], 'shown queued behind the running turn, as a message sent from the box is');
  for (const [msg, why] of [[{}, 'a plain denial'], [{ message: '   ' }, 'an empty box'], [{ message: 42 }, 'words that are not text']]) {
    panel.fromPage({ type: 'permission', requestId: 'p2', decision: 'deny', ...msg });
    await settle();
    assert.deepEqual([answers.pop(), sent.length], [['p2', 'deny'], 1], `${why}: the denial alone`);
  }
  panel.fromPage({ type: 'permission', requestId: 'p3', decision: 'allowOnce', message: 'ignored' });
  await settle();
  assert.deepEqual([answers.pop(), sent.length], [['p3', 'allowOnce'], 1], 'words with an allowance go nowhere');
  panel.fromPage({ type: 'permission', requestId: 'p4', decision: 'deny', message: 'x'.repeat(5000) });
  await settle();
  assert.equal(sent.pop()[0].length, 4000, 'a sentence is cut to 4000 characters');
  chat.dispose();

  const gone = setup('opencode', { answer: false });
  gone.panel.fromPage({ type: 'ready' });
  gone.panel.fromPage({ type: 'permission', requestId: 'p9', decision: 'deny', message: 'Use yarn test instead' });
  await settle();
  assert.deepEqual([gone.answers, gone.sent], [[['p9', 'deny']], []], 'a request no longer open sends nothing: the words were for it');
  gone.chat.dispose();
});

test('an Antigravity page offers the deny box; its words, which agy\'s answer cannot carry either, go as the next message once the request is denied', async () => {
  const { panel, chat, answers, sent, order, fire } = setup('antigravity');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(panel, 'caps').pop().denyMessage, true, 'the page shows the box');
  fire({ type: 'turnStart', turnId: 't1', at: 10 });
  fire({ type: 'userMessage', text: 'go', at: 10 });
  panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'deny', message: '  Use yarn test instead  ' });
  await settle();
  assert.deepEqual(answers, [['p1', 'deny']], 'the request is denied with no words');
  assert.deepEqual(order, ['respond p1', 'send Use yarn test instead'], 'the words, trimmed, are sent as a message of their own after the denial');
  panel.fromPage({ type: 'permission', requestId: 'p2', decision: 'deny' });
  await settle();
  assert.deepEqual([answers.pop(), sent.length], [['p2', 'deny'], 1], 'a plain denial alone');
  chat.dispose();
});

test('on an OpenCode page Stop gives the words in the box for other words to the message box, as on a Claude Code page', () => {
  assert.match(PAGE, /const asked = CESC && NEW_LOOK \? openPermission\(\) : null;/);
});

test('the model-choice facade passes the words of a denial on to the conversation, an allow\'s edited input as { input }, and nothing more without them', () => {
  const calls = [];
  const inner = { on: () => () => {}, respondPermission: (...a) => { calls.push(a); return true; } };
  const f = withModelChoice(inner, { needsChoice: false });
  assert.equal(f.respond('p1', 'deny', { message: 'Run it with --watch' }), true);
  f.respond('p2', 'deny');
  f.respondPermission('p3', 'deny', { message: 'No' });
  f.respondPermission('p4', 'allowOnce');
  f.respond('p6', 'allowOnce', { input: { content: 'kept' } });
  assert.deepEqual(calls, [['p1', 'deny', 'Run it with --watch'], ['p2', 'deny'], ['p3', 'deny', 'No'], ['p4', 'allowOnce'], ['p6', 'allowOnce', { input: { content: 'kept' } }]]);
  const older = [];
  const g = withModelChoice({ on: () => () => {}, respond: (...a) => { older.push(a); return true; } }, { needsChoice: false });
  g.respond('p5', 'deny', { message: 'Stop' });
  assert.deepEqual(older, [['p5', 'deny', 'Stop']], "a conversation with only respond() gets them too");
});

test('through the conversation host, a denial with words reaches the engine\'s respondPermission as a string, one without with two arguments, and an allow with an edited input as { input }', async () => {
  const H = (f) => require(path.join(REPO, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(REPO, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(REPO, 'src', 'engines', 'index.js'));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'perm-card-'));
  const d = dirs(base);
  const fake = createFakeEngine();
  /* The engine's conversations record every argument respondPermission gets. */
  const got = [];
  const recorded = (c) => {
    if (c.recording) return c;
    const own = c.respondPermission;
    c.respondPermission = (...a) => { got.push(a); return own.apply(c, a); };
    c.recording = true;
    return c;
  };
  const createSession = fake.engine.createSession;
  fake.engine.createSession = async (...a) => recorded(await createSession(...a));
  const session = fake.engine.session;
  fake.engine.session = async (...a) => recorded(await session(...a));
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await settle(20); return f(); };
  try {
    assert.deepEqual(await host.listen(), { listening: true });
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
    const c = await w.createSession(base, {});
    await c.history();
    const seen = [];
    c.on((ev) => seen.push(ev));
    const ask = async () => {
      const before = seen.filter((e) => e.type === 'permission').length;
      const turn = c.send('ask');
      await until(() => seen.filter((e) => e.type === 'permission').length > before);
      return { turn, requestId: seen.filter((e) => e.type === 'permission').pop().requestId };
    };
    const first = await ask();
    assert.equal(c.respondPermission(first.requestId, 'deny', 'Use yarn test instead'), true);
    await first.turn;
    const second = await ask();
    assert.equal(c.respondPermission(second.requestId, 'deny'), true);
    await second.turn;
    const third = await ask();
    assert.equal(c.respondPermission(third.requestId, 'allowOnce', { input: { new_string: 'kept' } }), true);
    await third.turn;
    await until(() => got.length >= 3);
    assert.deepEqual(got, [[first.requestId, 'deny', 'Use yarn test instead'], [second.requestId, 'deny'], [third.requestId, 'allowOnce', { input: { new_string: 'kept' } }]]);
    c.dispose();
    await w.dispose();
  } finally {
    await host.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('the deny box: Enter denies with its words, Escape leaves it (on Claude Code\'s card declining the request too), and its words go with any denial from the card', () => {
  assert.equal(P.denyKey({ key: 'Enter' }), 'deny');
  for (const e of [{ key: 'Enter', shiftKey: true }, { key: 'Enter', ctrlKey: true }, { key: 'Enter', isComposing: true }, { key: 'Enter', keyCode: 229 }, { key: 'a' }, null]) {
    assert.equal(P.denyKey(e), '', JSON.stringify(e));
  }
  assert.equal(P.denyKey({ key: 'Escape' }), 'leave');
  assert.equal(P.denyKey({ key: 'Escape', ctrlKey: true }), '');
  assert.equal(P.denyWords('  Use yarn  '), 'Use yarn');
  assert.equal(P.denyWords(undefined), '');
  assert.equal(P.denyWords('y'.repeat(P.DENY_MAX + 10)).length, P.DENY_MAX);
  assert.match(PAGE, /const told = AGENT === 'Claude Code' \? 'Claude' : AGENT;\n\s*entry\.denyBox\.placeholder = `Tell \$\{told\} what to do instead`;/);
  assert.match(PAGE, /entry\.actions\.append\(\.\.\.entry\.decide, entry\.denyRow \|\| entry\.denyBox, entry\.diffBtn\);/, 'under Deny');
  assert.match(PAGE, /if \(act === 'leave'\) \{ if \(!escapeFromDeny\(entry\)\) \{ if \(LOOK === 'codex'\) entry\.el\.focus\(\{ preventScroll: true \}\); else input\.focus\(\); \} \}\n\s*else if \(entry\.item && !entry\.item\.decision && !entry\.sent\) answer\(entry, 'deny'\);/,
    'Escape gives the focus back to the message box, where it does not decline the request (claude-deny-box-lit.test.js), or on a Codex page to the card');
  assert.match(PAGE, /e\.preventDefault\(\);\n\s*e\.stopPropagation\(\);/, "the page's Esc, which stops the turn, does not see the box's");
  const answer = /function answer\(entry, decision, opts\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(answer, /const words = opts && opts\.withoutWords \? '' : entry\.denyBox\.value;\n\s*const denies = decision === 'deny' \|\| \(AGENT === 'Codex' && CODEX_DENIALS\.has\(decision\)\);\n\s*const message = denies && !entry\.denyBox\.hidden \? P\.planFeedback\(words, notes\) : '';/,
    'the words, except for a denial by Esc on Claude Code\'s card (claude-stop-kinds.test.js)');
  assert.match(answer, /if \(document\.activeElement === entry\.denyBox\) entry\.denyBox\.blur\(\);/, 'so that the message box takes the focus back');
  assert.match(answer, /api\.postMessage\(\{ type: 'permission', requestId: entry\.item\.requestId, decision, \.\.\.\(message \? \{ message \} : \{\}\), \.\.\.\(place \? \{ destination: place \} : \{\}\), \.\.\.\(command !== null \? \{ command \} : \{\}\), \.\.\.\(read \? \{ readToEnd: true \} : \{\}\),\n\s+\.\.\.\(esc \? \{ byEscape: true \} : \{\}\) \}\);/);
  assert.match(PAGE, /entry\.denyBox\.hidden = !open \|\| !caps\.denyMessage;/, 'only where the agent passes the words on');
  assert.match(PAGE, /denyMessage: m\.denyMessage === true(?:, compact: m\.compact === true)?[^}\n]* \};\n\s*for \(const e of nodes\.values\(\)\) if \(e\.item && e\.item\.kind === 'permission'\) paintDeny\(e\);/, 'a card drawn before the caps came gets its box');
  assert.match(CSS, /\.perm-deny \{[^}]*border-radius: 6px;/);
  assert.match(CSS, /\.perm-deny \{[^}]*background: var\(--vscode-input-background\);/);
});

test("under a command the card shows the call's description, and the agent's reason only when it says more than that the command needs approval", () => {
  const claude = { kind: 'command', tool: 'Bash', summary: 'Run the test suite', command: 'npm test', detail: 'This command requires approval', description: 'Run the test suite' };
  assert.equal(P.requestLines(claude, false).desc, 'Run the test suite');
  assert.equal(P.requestReason(claude), '', 'the reason Claude Code gives for any command is left out, as its panel does');
  const piped = { ...claude, detail: "The parts of this pipe can't be checked one by one, so the command needs approval" };
  assert.equal(P.requestLines(piped, false).desc, 'Run the test suite');
  assert.equal(P.requestReason(piped), piped.detail, 'a reason of its own stays, on a line under the description');
  const bare = { kind: 'command', tool: 'Bash', summary: 'This command requires approval', command: 'npm test', detail: 'This command requires approval' };
  assert.equal(P.requestLines(bare, false).desc, 'This command requires approval', 'without a description the reason is the line');
  assert.equal(P.requestReason(bare), '');
  const opencode = { kind: 'command', tool: 'bash', summary: 'Run npm test', command: 'npm test', detail: 'Run the test suite', description: 'Run the test suite' };
  assert.equal(P.requestLines(opencode, false).desc, 'Run the test suite');
  assert.equal(P.requestReason(opencode), '', 'said once');
  const codex = { kind: 'command', tool: 'shell', summary: 'curl x', command: 'curl x', detail: 'Needs network access' };
  assert.equal(P.requestLines(codex, false).desc, 'Needs network access', "Codex's reason, with no description, as before");
  assert.equal(P.requestReason({ kind: 'edit', tool: 'Edit', summary: 'Edit a.js', detail: 'why', description: 'd' }), '', 'only under a command');
  assert.equal(P.requestLines(claude, true).desc, '', 'an answered request is one row');
  assert.match(PAGE, /const reason = decided \? '' : P\.requestReason\(req\);\n\s*put\(entry\.reason, reason\);\n\s*entry\.reason\.hidden = !reason;/);
  assert.match(CSS, /\.perm-reason \{[^}]*color: var\(--muted\);/);
});

test("a request takes the description of the call it asks for when it brings none, and its own when it does", () => {
  let s = begin();
  s = vm.reduce(s, { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'npm test', description: 'Run the test suite' }, at: 11 }, 11);
  s = vm.reduce(s, { type: 'permission', requestId: 'p1', toolId: 'c1', request: { kind: 'command', tool: 'Bash', summary: 'Run the test suite', command: 'npm test', detail: 'This command requires approval' } }, 12);
  const req = s.items.find((it) => it.kind === 'permission').request;
  assert.equal(req.description, 'Run the test suite');
  assert.equal(req.detail, 'This command requires approval', 'the reason stays as the engine gave it');
  let t = begin();
  t = vm.reduce(t, { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' }, at: 11 }, 11);
  t = vm.reduce(t, { type: 'permission', requestId: 'p1', toolId: 'c1', request: { kind: 'command', tool: 'Bash', command: 'npm test', description: 'Run the unit tests' } }, 12);
  assert.equal(t.items.find((it) => it.kind === 'permission').request.description, 'Run the unit tests');
  let u = begin();
  u = vm.reduce(u, { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' }, at: 11 }, 11);
  u = vm.reduce(u, { type: 'permission', requestId: 'p1', toolId: 'c1', request: { kind: 'command', tool: 'Bash', command: 'ls' } }, 12);
  assert.equal('description' in u.items.find((it) => it.kind === 'permission').request, false, 'none to take');
});

test('a shell row is named by what its command does, with the command shown when it opens; other rows are as they were', () => {
  const row = (name, input) => {
    const s = vm.reduce(begin(), { type: 'toolCall', id: 'c1', name, input, at: 11 }, 11);
    return s.items.find((it) => it.kind === 'tool');
  };
  const bash = row('Bash', { command: 'npm test', description: 'Run the test suite' });
  assert.deepEqual([bash.summary, bash.description, P.inputText(bash.input)], ['Run the test suite', 'Run the test suite', 'npm test'], "Claude Code's Bash: the description on the row, the command in IN");
  const oc = row('bash', { command: 'git status', description: 'Show working tree status', timeout: 1000 });
  assert.deepEqual([oc.summary, P.inputText(oc.input)], ['Show working tree status', 'git status'], "OpenCode's bash has the same field");
  assert.equal(row('PowerShell', { command: 'Get-ChildItem', description: 'List the files' }).summary, 'List the files');
  const plain = row('Bash', { command: 'npm test' });
  assert.deepEqual([plain.summary, 'description' in plain], ['npm test', false], 'a command with no description is named by the command');
  assert.equal(row('Bash', { command: 'npm test', description: '   ' }).summary, 'npm test', 'nor with an empty one');
  assert.equal(row('exec_command', { cmd: 'ls -la' }).summary, 'ls -la', "Codex's command, which has no description");
  assert.equal(row('shell', { command: ['bash', '-lc', 'ls'] }).summary.includes('bash'), true, "Codex's older shell call");
  const other = row('mcp__tracker__create', { command: 'open', description: 'A ticket body' });
  assert.deepEqual([other.summary, 'description' in other], ['open', false], 'a tool other than a shell keeps its own summary');
  const two = row('Bash', { command: 'make', description: 'Build it\nand more' });
  assert.equal(two.summary, 'Build it', 'one line');
  const sub = vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'a1', name: 'Agent', input: { description: 'Look around', prompt: 'Look' }, at: 2 },
    { type: 'subagent', childId: 'ses_c', title: 'Look around', status: 'running', toolId: 'a1', event: { type: 'toolCall', id: 's1', name: 'Bash', input: { command: 'ls', description: 'List files' }, at: 3 } },
  ], vm.initialState(), 3);
  assert.equal(sub.items.find((it) => it.kind === 'tool').child.entries[0].summary, 'List files', "a subagent's step names its command the same way");
});

test('the allowSession button names what it grants, as Claude Code does, and keeps its own words without a grant', () => {
  const label = (req) => P.allowLabel(req);
  assert.deepEqual(label({ allowRules: [{ tool: 'Bash', content: 'npm test:*', destination: 'localSettings' }] }),
    { text: 'Allow npm test * in this project (just you)', title: 'Bash(npm test:*)\nSaved for you alone in this project' });
  assert.equal(label({ allowRules: [{ tool: 'Bash', content: 'npm run build', destination: 'projectSettings' }] }).text, 'Allow npm run build in this project (shared)');
  assert.equal(label({ allowRules: [{ tool: 'WebFetch', destination: 'userSettings' }] }).text, 'Allow WebFetch in all projects', 'a rule on the whole tool names the tool');
  assert.equal(label({ allowRules: [{ tool: 'Read', content: '//w/docs/**', destination: 'session' }] }).text, 'Allow //w/docs/** for this session');
  assert.equal(label({ allowRules: [{ tool: 'Bash', content: 'git add:*', destination: 'localSettings' }, { tool: 'Bash', content: 'git commit:*', destination: 'localSettings' }] }).text,
    'Allow git add * and git commit * in this project (just you)');
  const three = label({ allowRules: ['a:*', 'b:*', 'c:*'].map((content) => ({ tool: 'Bash', content, destination: 'localSettings' })) });
  assert.deepEqual(three, { text: 'Allow a * and 2 more in this project (just you)', title: 'Bash(a:*)\nBash(b:*)\nBash(c:*)\nSaved for you alone in this project' });
  const long = label({ allowRules: [{ tool: 'Bash', content: `${'x'.repeat(80)}:*`, destination: 'localSettings' }] });
  assert.equal(long.text, `Allow ${'x'.repeat(39)}… in this project (just you)`, 'a long rule is cut');
  assert.equal(long.title.split('\n')[0], `Bash(${'x'.repeat(80)}:*)`, 'and the tooltip has it whole');
  assert.equal(label({ allowRules: [{ tool: 'Bash', content: 'echo a\necho b', destination: 'localSettings' }] }).text, 'Allow echo a⏎echo b in this project (just you)', 'on one line');
  assert.equal(label({ allowDirectories: [{ path: '/home/u/work/other/docs', destination: 'session' }] }).text, 'Allow access to …/other/docs/ for this session', 'a folder by its last two names');
  assert.equal(label({ allowDirectories: [{ path: '/a/b', destination: 'session' }, { path: '/c', destination: 'session' }] }).text, 'Allow access to 2 folders for this session');
  assert.equal(label({ allowRules: [{ tool: 'Read', content: '//x/**', destination: 'session' }], allowDirectories: [{ path: '/x', destination: 'session' }] }).text,
    'Allow //x/** and access to /x/ for this session');
  assert.deepEqual(label({ allowMode: { mode: 'acceptEdits', destination: 'session' } }),
    { text: 'Allow all edits and deletes for this session', title: 'Switches the permission mode to Edit automatically\nNot saved: it lasts until this session ends' });
  assert.equal(label({ allowRules: [{ tool: 'Bash', content: 'ls:*' }] }).text, 'Allow ls * from now on', 'a place it does not know');
  for (const req of [null, {}, { allowRules: [] }, { allowRules: [null, { content: 'x' }, 'Bash'] }, { allowMode: { mode: 'plan', destination: 'session' } }, { allowDirectories: [{ path: '' }] }]) {
    assert.equal(label(req), null, JSON.stringify(req));
  }
  assert.match(PAGE, /const grant = decided \? null : P\.allowLabel\(req, AGENT, entry\.places\.length \? entry\.place : ''\);\n\s*const alwaysOf = hook\('alwaysWords'\);\n\s*const words = grant \? grant\.text : alwaysOf \? alwaysOf\(\) : 'Allow in this project';\n\s*\/\*[^\n]*\*\/\n\s*if \(NEW_LOOK && grant && grant\.parts && !\(RC && RC\.plainGrant\(req\)\)\) putGrant\(entry, grant\);\n\s*else \{ entry\.decide\[1\]\.partsKey = ''; entry\.decide\[1\]\.removeAttribute\('data-names-rules'\); put\(entry\.decide\[1\], words\); \}\n\s*entry\.decide\[1\]\.title = grant \? grant\.title : '';/,
    'drawn on the second answer, with the words it has had without a grant');
  assert.match(PAGE, /function alwaysWords\(\) \{\n\s*return CLAUDE_ALWAYS;/, "a Claude Code page's words without a grant (claude-chat.js)");
  assert.match(PAGE, /button\('allowSession', ccWords \? CLAUDE_ALWAYS : 'Allow in this project', ''\),/);
});

test('what the request says allowSession grants comes to the page with the request', () => {
  let s = begin();
  const allowRules = [{ tool: 'Bash', content: 'npm test:*', destination: 'localSettings' }];
  s = vm.reduce(s, { type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'Bash', command: 'npm test', allowRules, allowMode: { mode: 'acceptEdits', destination: 'session' } } }, 12);
  const req = s.items.find((it) => it.kind === 'permission').request;
  assert.deepEqual([req.allowRules, req.allowMode], [allowRules, { mode: 'acceptEdits', destination: 'session' }]);
  assert.equal(P.allowLabel(req).text, 'Allow npm test * in this project (just you)', 'rules come before the mode');
});

test("a plan to review is headed by its card's question, keeps the deny box under keep planning, and sends its comments with it", () => {
  const open = P.requestLines({ kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: '# Plan\n\nStep one' }, false);
  assert.deepEqual([open.label, open.tool, open.what, open.desc, open.headed], ['Accept this plan?', '', '', 'Select text in the plan to add comments', true]);
  const empty = P.requestLines({ kind: 'other', tool: 'ExitPlanMode', summary: 'Exit plan mode?', plan: '' }, false);
  assert.deepEqual([empty.label, empty.desc], ['Exit plan mode?', 'No plan found']);
  assert.equal(P.requestLines({ kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: '# Plan' }, true).label, 'Permission', 'an answered one is a row as any other');

  const notes = [{ selectedText: 'Step one', comment: 'Do it last' }, { selectedText: 'the cache', comment: ' Keep it ' }, { selectedText: 'x', comment: '  ' }];
  assert.equal(P.planFeedback('Smaller steps', notes), 'Smaller steps\n\nComments on the plan:\n[Re: "Step one"] Do it last\n[Re: "the cache"] Keep it');
  assert.equal(P.planFeedback('', notes.slice(0, 1)), 'Comments on the plan:\n[Re: "Step one"] Do it last');
  assert.equal(P.planFeedback(' words ', []), 'words', 'without comments, only the words');
  assert.equal(P.planFeedback('', [{ selectedText: 'a', comment: 'b'.repeat(P.DENY_MAX) }]).length, P.DENY_MAX);

  assert.match(PAGE, /const denies = list\.some\(\(c\) => c\.id === 'deny' \|\| \(AGENT === 'Codex' && CODEX_DENIALS\.has\(c\.id\)\)\);\n\s*entry\.actions\.replaceChildren\(\.\.\.entry\.decide, \.\.\.\(denies \? \[entry\.denyRow \|\| entry\.denyBox\] : \[\]\)/, 'the answers an agent lists keep the deny box beside the one that denies');
  assert.match(PAGE, /const words = opts && opts\.withoutWords \? '' : entry\.denyBox\.value;\n(?:\s*const denies = [^\n]*\n)?\s*const message = [^\n]*P\.planFeedback\(words, notes\)/, 'a denial sends the comments on the plan with the words');
  assert.match(PAGE, /'Send feedback and keep planning'/);
  assert.match(CSS, /\.plan-note-btn \{/);
});

test("a Claude Code request's answers are in the words of Claude Code's panel: Yes, Yes and what it grants, No", () => {
  const cc = (req) => P.allowLabel(req, 'Claude Code').text;
  assert.equal(cc({ allowMode: { mode: 'acceptEdits', destination: 'session' } }), 'Yes, allow all edits and deletes this session');
  assert.equal(cc({ allowRules: [{ tool: 'Bash', content: 'npm test:*', destination: 'localSettings' }] }), 'Yes, allow npm test * for this project (just you)');
  assert.equal(cc({ allowRules: [{ tool: 'Bash', content: 'ls', destination: 'userSettings' }, { tool: 'Read', destination: 'userSettings' }] }), 'Yes, allow ls and Read for all projects');
  assert.equal(cc({ allowDirectories: [{ path: '/home/u/work/other', destination: 'session' }], allowMode: { mode: 'acceptEdits', destination: 'session' } }),
    'Yes, allow access to …/work/other/ for this session, and all edits and deletes this session');
  assert.equal(P.allowLabel({}, 'Claude Code'), null, 'nothing named: the page writes its own words');
  assert.equal(P.allowLabel({ allowMode: { mode: 'acceptEdits', destination: 'session' } }).text, 'Allow all edits and deletes for this session', 'other agents keep theirs');
  assert.match(PAGE, /button\('allowOnce', ccWords \? 'Yes' : 'Allow once', 'primary'\)/);
  assert.match(PAGE, /button\('allowSession', ccWords \? CLAUDE_ALWAYS : 'Allow in this project', ''\)/);
  assert.match(PAGE, /button\('deny', ccWords \? 'No' : 'Deny', ''\)/);
  assert.match(PAGE, /const CLAUDE_ALWAYS = "Yes, and don't ask again";/);
});

test('a plan request whose plan has no card shows the plan in the request, where its text takes comments', () => {
  assert.match(PAGE, /paintAskPlan\(entry, req, decided\);\n\s*paintPlanNotes\(entry, req, decided\);/);
  assert.match(PAGE, /const shown = !decided && typeof req\.plan === 'string' && !!req\.plan\.trim\(\) && !carded;/);
  assert.match(PAGE, /attachNotes\(entry, entry\.askPlanBox\);/);
  assert.match(PAGE, /attachNotes\(entry, box\);/, "and a plan card's own text as before");
  assert.match(CSS, /\.ask-plan-box \.ask-plan \{[^}]*max-height: 300px;/);
});

test("on a Claude Code or OpenCode request, key 4 goes to the box for what to do instead, Claude Code's fourth answer", () => {
  assert.match(PAGE, /if \(entry && LOOK === 'panel' && e\.key === \(entry\.choiceKey \? entry\.denyKey : '4'\) && !entry\.denyBox\.hidden && !entry\.denyBox\.disabled && entry\.el\.contains\(entry\.denyBox\)\) \{ e\.preventDefault\(\); entry\.denyBox\.focus\(\); return; \}/);
  /* On a card whose answers the agent lists, the box is numbered one more than the answers shown, as the panel's. */
  assert.match(PAGE, /: String\(entry\.decide\.filter\(\(b\) => !b\.hidden\)\.length \+ 1\);/);
  assert.match(PAGE, /function paintDenyKey\(entry\) \{\n\s*if \(!entry\.choiceKey \|\| !entry\.denyRow\) return;/);
  assert.match(PAGE, /paintPlanNotes\(entry, req, decided\);\n\s*paintDenyKey\(entry\);/);
});

test('on a Codex request the box for what to do instead comes after its last answer, under Deny and Deny and stop the turn, each of which carries its words, and its number goes to it', () => {
  assert.match(PAGE, /const CODEX_DENIALS = new Set\(\['decline', 'cancel'\]\);/);
  assert.match(PAGE, /entry\.denyKey = LOOK === 'codex' \? String\(Math\.max\(0, \.\.\.entry\.decide\.map\(\(b\) => Number\(b\.dataset\.key\) \|\| 0\)\) \+ 1\)/,
    'numbered one more than its last answer, whose numbers stay though one is hidden: 5 under a command\'s four');
  assert.match(PAGE, /if \(entry && LOOK === 'codex' && e\.key === \(entry\.denyKey \|\| '4'\) && !entry\.denyBox\.hidden && !entry\.denyBox\.disabled && entry\.el\.contains\(entry\.denyBox\)\) \{ e\.preventDefault\(\); entry\.denyBox\.focus\(\); return; \}/,
    'its number takes the focus to it, 4 on a card of the three common answers');
  assert.match(PAGE, /const open = !!entry\.item && !entry\.item\.decision && \(LOOK === 'panel' \|\| \(!entry\.item\.subagent && !!\(entry\.item\.request && entry\.item\.request\.tool\)\)\);/,
    'none for a sub-agent\'s request, nor for one that names no tool, as an MCP server\'s link to open, for which the engine sends no words');
  const CT = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(CT, /if \(entry\.denyBox && e\.target === entry\.denyBox\) return;\n\s*const no = \(entry\.decide \|\| \[\]\)\.find\(\(b\) => b && b\.dataset && b\.dataset\.decision === 'decline'/,
    'Esc in the box leaves it rather than declining the request as Esc on the card does');
});

test("a Claude Code request's second answer names the grant the engine gives with it (allowSession)", () => {
  const cc = (allowSession) => P.allowLabel({ kind: 'edit', tool: 'Edit', allowSession }, 'Claude Code');
  assert.deepEqual(cc({ label: 'all edits and deletes this session', rules: [], directories: [], mode: 'acceptEdits', destination: 'session', where: 'this session', file: '' }),
    { text: 'Yes, allow all edits and deletes this session', title: 'this session', parts: [{ t: 'Yes, allow all edits and deletes ' }, { t: 'this session', k: 'u' }] });
  assert.deepEqual(cc({ label: 'Bash(echo hi *) for this project (just you), and lasting access to /w/projects/demo', rules: ['Bash(echo hi *)'], directories: ['/w/projects/demo'], destination: 'localSettings', where: 'this project (just you)', file: '.claude/settings.local.json' }).parts,
    [{ t: 'Yes, allow ' }, { t: 'echo hi *', k: 'b' }, { t: ' for ' }, { t: 'this project (just you)', k: 'u', title: '.claude/settings.local.json' }, { t: ', and lasting access to ' }, { t: '…/projects/demo/', k: 'b', title: '/w/projects/demo' }],
    'in the new look the rule by its content and the folder by its last two names are bold, the place is underlined');
  assert.deepEqual(cc({ label: 'Bash(npm test:*) for this project (just you)', rules: ['Bash(npm test:*)'], directories: [], destination: 'localSettings', where: 'this project (just you)', file: '' }).parts.slice(0, 2),
    [{ t: 'Yes, allow ' }, { t: 'npm test *', k: 'b' }], 'a command prefix as Claude Code writes it');
  assert.match(PAGE, /function putGrant\(entry, grant\) \{[\s\S]*?const more = places\.length > 1 && RC \? el\('span', 'perm-more opens-places'\) : null;[\s\S]*?b\.replaceChildren\(words, \.\.\.\(more \? \[more\] : \[\]\)\);/,
    'an arrow at the end of the answer only where it opens the menu of places');
  assert.doesNotMatch(PAGE, /target\.closest\('\.perm-more'\)|grantOpen|paintGrant/, 'and nothing else opens from it');
  assert.equal(cc({ label: 'Bash(npm test *) for this project (just you)', rules: ['Bash(npm test:*)'], directories: [], destination: 'localSettings', where: 'this project (just you)', file: '.claude/settings.local.json' }).text,
    'Yes, allow Bash(npm test *) for this project (just you)');
  assert.deepEqual(cc({ label: 'switching back to normal mode', rules: [], directories: [], mode: 'default', destination: 'session' }), { text: 'Yes, return to normal mode', title: '' });
  assert.equal(P.allowLabel({ allowSession: { label: 'x' } }), null, 'other agents read their own fields');
});

test("a Claude Code request's second answer keeps its grant where the user picks, among the places the request offers", async () => {
  const g = { label: 'Bash(npm test:*) for this project (just you)', rules: ['Bash(npm test:*)'], directories: [], destination: 'localSettings',
    where: 'this project (just you)', file: '.claude/settings.local.json', places: ['localSettings', 'userSettings', 'projectSettings', 'session'] };
  const req = { kind: 'bash', tool: 'Bash', allowSession: g };
  assert.deepEqual(P.grantPlaces(req), g.places);
  assert.deepEqual(P.grantPlaces({ allowSession: { ...g, places: ['session'] } }), [], 'one place is no choice');
  assert.deepEqual(P.grantPlaces({ allowSession: { ...g, places: undefined } }), [], 'an engine that does not offer the choice');
  assert.deepEqual(P.grantPlaces({ allowSession: { ...g, places: ['userSettings', 'x', 'session', 'session'] } }), ['userSettings', 'session']);
  assert.equal(P.firstPlace(g.places, '', 'localSettings'), 'localSettings', 'the place suggested before any is chosen');
  assert.equal(P.firstPlace(g.places, 'projectSettings', 'localSettings'), 'projectSettings', 'then the place last chosen');
  assert.equal(P.firstPlace(['userSettings', 'session'], 'projectSettings', 'userSettings'), 'session', 'this session when the last one is not offered');
  assert.deepEqual([1, 1, 1, 1].reduce((at, step, i, a) => (a[i] = P.stepPlace(at, step, g.places)), 'localSettings'), 'localSettings', 'right goes round');
  assert.equal(P.stepPlace('localSettings', -1, g.places), 'session', 'left goes back past the first');
  assert.equal(P.stepPlace('localSettings', 1, g.places), 'userSettings', "in Claude Code's order");
  const moved = P.allowLabel(req, 'Claude Code', 'userSettings');
  assert.equal(moved.text, 'Yes, allow Bash(npm test:*) for all projects');
  assert.deepEqual(moved.parts.find((x) => x.k === 'u'), { t: 'all projects', k: 'u', title: 'Saves to ~/.claude/settings.json' });
  assert.equal(P.allowLabel(req, 'Claude Code', 'cliArg').text, 'Yes, allow Bash(npm test:*) for this project (just you)', 'a place not offered changes nothing');
  assert.equal(P.allowLabel({ ...req, allowSession: { ...g, places: undefined } }, 'Claude Code', 'userSettings').text,
    'Yes, allow Bash(npm test:*) for this project (just you)', 'nor a request that offers no choice');
  assert.match(PAGE, /if \(p\.k === 'u' && places\.length > 1\) \{\n\s*const at = el\('span', 'perm-place-at'\);\n\s*at\.append\(s\);\n\s*s\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); e\.stopPropagation\(\); openPlaces\(entry, at\); \}\);/,
    'a click on the place opens the menu of places, under the span of its words');
  assert.match(PAGE, /if \(at && \(at\.places \|\| \[\]\)\.length && document\.activeElement === at\.decide\[1\]\) \{\n\s*e\.preventDefault\(\);\n\s*if \(!e\.repeat\) turnPlace\(at, e\.key === 'ArrowRight' \? 1 : -1\);/, 'so do Left and Right on the answer');
  assert.match(PAGE, /try \{ window\.localStorage\.setItem\(PLACE_KEY, entry\.place\); \}/, 'and the choice is kept for the next request');
  assert.match(PAGE, /const PLACE_KEY = 'agent-tower-claude-permission-destination';/, "with the rules box's, as on Claude Code's panel");
  assert.match(PAGE, /\.\.\.\(place \? \{ destination: place \} : \{\}\), \.\.\.\(command !== null \? \{ command \} : \{\}\), \.\.\.\(read \? \{ readToEnd: true \} : \{\}\),\n\s+\.\.\.\(esc \? \{ byEscape: true \} : \{\}\) \}\);/, 'the answer names it');
  const { panel, chat, answers } = setup('claude');
  panel.fromPage({ type: 'ready' });
  await settle();
  panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'allowSession', destination: 'userSettings' });
  panel.fromPage({ type: 'permission', requestId: 'p2', decision: 'allowSession', destination: 'nowhere' });
  panel.fromPage({ type: 'permission', requestId: 'p3', decision: 'allowOnce', destination: 'userSettings' });
  await settle();
  assert.deepEqual(answers, [['p1', 'allowSession', { destination: 'userSettings' }], ['p2', 'allowSession'], ['p3', 'allowOnce']],
    'the panel passes a place it knows with allowSession only');
  chat.dispose();
});

test("the places come as the Claude Code engine gives them: on the request, each with its destination", () => {
  const allowSession = { label: 'Bash(npm test *) for this project (just you)', rules: ['Bash(npm test *)'], directories: [], destination: 'localSettings',
    where: 'this project (just you)', file: '.claude/settings.local.json' };
  const places = ['localSettings', 'userSettings', 'projectSettings', 'session'].map((d) => ({ destination: d, where: d, file: '', hint: '', label: d }));
  assert.deepEqual(P.grantPlaces({ allowSession, places }), ['localSettings', 'userSettings', 'projectSettings', 'session']);
  assert.deepEqual(P.grantPlaces({ places }), [], 'no grant to keep anywhere');
  assert.deepEqual(P.grantPlaces({ allowSession, places: [places[3]] }), [], 'one place is no choice');
});
