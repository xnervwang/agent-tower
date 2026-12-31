// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The messages typed in Claude Code and OpenCode conversations, which Up brings back on a page of the same kind
   (src/host/prompt-recall.js); Codex's list is in codex-prompt-recall.test.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../../src/host/prompt-recall');
const supervisorLine = require('../../../src/supervisor-line');

/* A global state that counts its writes. */
const memoOf = (init = {}) => {
  const m = new Map(Object.entries(init));
  const memo = { updates: 0, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { memo.updates += 1; m.set(k, v); }, m };
  return memo;
};
/* Timers run by hand: run() fires the ones set so far. */
const timersOf = () => {
  const set = [];
  return { set, setTimeout: (fn, ms) => { const t = { fn, ms, off: false }; set.push(t); return t; }, clearTimeout: (t) => { if (t) t.off = true; },
    run() { for (const t of set.splice(0)) if (!t.off) t.fn(); } };
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-recall-'));
const A = path.resolve('/work/a');
const B = path.resolve('/work/b');

test('each kind keeps its own list: a Claude Code page gets what was typed in its folder, an OpenCode page what was typed in any OpenCode conversation', async () => {
  const memo = memoOf();
  const r = R.createPromptRecall({ memo, file: '', timers: timersOf() });
  r.record('claude', 'Fix the parser', A);
  r.record('claude', 'Look at b', B);
  r.record('opencode', '/init', A);
  r.record('opencode', 'Add a test', B);
  r.record('codex', 'a Codex one', A);
  assert.deepEqual(await r.list('claude', A), ['Fix the parser']);
  assert.deepEqual(await r.list('claude', B), ['Look at b']);
  assert.deepEqual(await r.list('opencode', A), ['/init', 'Add a test'], 'not the Claude Code messages, and for every folder');
  assert.deepEqual(await r.list('codex', A), ['a Codex one'], 'Codex keeps its own');
  await r.flush();
  assert.deepEqual([...memo.m.keys()].sort(), [R.KEYS.claude, R.KEYS.opencode, R.KEYS.codex].sort());
  assert.equal(R.KEYS.claude, 'agentTower.chat.claudePromptHistory');
  assert.equal(R.KEYS.opencode, 'agentTower.chat.openCodePromptHistory');
  assert.equal(new Set(Object.values(R.KEYS)).size, 3);
});

test('a Claude Code page gets what was typed in its folder also when one of the two names the folder through a symbolic link', async (t) => {
  const base = fs.realpathSync(tmp());
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(base, 'real', 'proj'), { recursive: true });
  fs.mkdirSync(path.join(base, 'other'));
  fs.symlinkSync(path.join(base, 'real'), path.join(base, 'link'), 'dir');
  const real = path.join(base, 'real', 'proj'), link = path.join(base, 'link', 'proj');
  const r = R.createPromptRecall({ memo: memoOf(), file: '', timers: timersOf() });
  r.record('claude', 'Typed through the link', link);
  r.record('claude', 'Typed in the real folder', real);
  r.record('claude', 'Typed elsewhere', path.join(base, 'other'));
  assert.deepEqual(await r.list('claude', real), ['Typed through the link', 'Typed in the real folder']);
  assert.deepEqual(await r.list('claude', link), ['Typed through the link', 'Typed in the real folder']);
});

test('a message sent again moves to the latest place, and at most MAX of a kind are kept, SHOWN given to a page', async () => {
  let list = [];
  for (const t of ['one', 'two', 'one', '  ', 'three']) list = R.withEntry('opencode', list, t);
  assert.deepEqual(list, ['two', 'one', 'three']);
  let c = [];
  for (const [t, f] of [['same', A], ['same', B], ['same', A]]) c = R.withEntry('claude', c, { text: t, folder: f });
  assert.deepEqual(c, [{ text: 'same', folder: B }, { text: 'same', folder: A }], 'the same words in another folder are another entry');
  let many = [];
  for (let n = 0; n < R.MAX.opencode + 7; n++) many = R.withEntry('opencode', many, `m${n}`);
  assert.deepEqual([many.length, many[0]], [R.MAX.opencode, 'm7']);
  const memo = memoOf({ [R.KEYS.claude]: Array.from({ length: 150 }, (_, n) => ({ text: `c${n}`, folder: A })) });
  const shown = await R.createPromptRecall({ memo, file: '' }).list('claude', A);
  assert.deepEqual([shown.length, shown[0], shown[shown.length - 1]], [R.SHOWN, 'c50', 'c149']);
  assert.deepEqual(R.MAX, { claude: 200, opencode: 100, codex: 100 });
});

test('only what the user typed is kept: not a message another conversation or a supervisor sent, a wake-up\'s or one the extension added', async () => {
  const memo = memoOf();
  const r = R.createPromptRecall({ memo, file: '', timers: timersOf() });
  const sent = [
    { type: 'userMessage', text: 'typed by hand', at: 1 },
    { type: 'userMessage', text: 'added', at: 1, synthetic: true },
    { type: 'userMessage', text: 'from another', at: 1, sender: { sessionId: 'x' } },
    { type: 'userMessage', text: '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\nlook again', at: 1 },
    { type: 'userMessage', text: `${supervisorLine.firstLine({ title: 'Lead', key: 'claude-code:11111111-2222-4333-8444-555555555555' })}\nRun the tests.`, at: 1 },
    { type: 'assistantText', text: 'a reply', at: 1 },
  ];
  for (const ev of sent) r.recordEvent('claude', ev, A);
  assert.deepEqual(await r.list('claude', A), ['typed by hand']);
  assert.equal(R.ownWords({ type: 'userMessage', text: 'typed by hand', at: 1 }), 'typed by hand');
  assert.equal(R.ownWords({ type: 'userMessage', text: '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\nlook again', at: 1 }), '');
});

test('the global state is written once for twenty messages sent in a row, after FLUSH_MS, with what another window wrote meanwhile kept', async () => {
  const memo = memoOf();
  const timers = timersOf();
  const r = R.createPromptRecall({ memo, file: '', timers });
  for (let n = 1; n <= 20; n++) r.record('claude', `message ${n}`, A);
  assert.equal(memo.updates, 0, 'nothing is written as the messages come');
  assert.equal(timers.set.length, 1, 'one timer for them all');
  assert.equal(timers.set[0].ms, R.FLUSH_MS);
  assert.equal((await r.list('claude', A)).length, 20, 'this window has them before they are written');
  memo.m.set(R.KEYS.claude, [{ text: 'from another window', folder: A }]);
  timers.run();
  await new Promise((res) => setImmediate(res));
  assert.equal(memo.updates, 1, 'twenty messages, one write');
  assert.equal(r.writes(), 1);
  assert.deepEqual(memo.m.get(R.KEYS.claude).map((e) => e.text), ['from another window', ...Array.from({ length: 20 }, (_, n) => `message ${n + 1}`)]);
  await r.flush();
  assert.equal(memo.updates, 1, 'nothing new, no write');
  r.record('claude', 'message 1', A);
  await r.flush();
  assert.equal(memo.updates, 2, 'flush() writes what came since, as the window closes');
  assert.equal(memo.m.get(R.KEYS.claude).slice(-1)[0].text, 'message 1');
});

test('for SENT_MS after a write, a list read while the global state is given back as it was before still has the messages written, and then the state as it is', async () => {
  const memo = memoOf();
  let clock = 1000;
  const r = R.createPromptRecall({ memo, file: '', timers: timersOf(), now: () => clock });
  r.record('codex', 'first here', '');
  r.record('codex', 'second here', '');
  await r.flush();
  assert.deepEqual(memo.m.get(R.KEYS.codex), ['first here', 'second here']);
  /* VS Code hands the window its global state as it was before the write. */
  memo.m.delete(R.KEYS.codex);
  assert.deepEqual(await r.list('codex', ''), ['first here', 'second here'], 'the messages written stay in the list');
  /* The state as written, with what another window wrote after it: taken as it is, the other window's message last. */
  memo.m.set(R.KEYS.codex, ['first here', 'second here', 'from window B']);
  assert.deepEqual(await r.list('codex', ''), ['first here', 'second here', 'from window B']);
  memo.m.delete(R.KEYS.codex);
  assert.deepEqual(await r.list('codex', ''), [], 'once the state has held them, they are not put back');
  /* A write the state never comes to hold: put back for SENT_MS, then the state as it is. */
  r.record('codex', 'third here', '');
  await r.flush();
  memo.m.set(R.KEYS.codex, ['from window B']);
  clock += R.SENT_MS;
  assert.deepEqual(await r.list('codex', ''), ['from window B', 'third here']);
  clock += 1;
  assert.deepEqual(await r.list('codex', ''), ['from window B']);
});

test("an OpenCode page also gets the prompts of OpenCode's own prompt history, before the ones typed here, read when it asks and again only once the file changed", async () => {
  const dir = tmp();
  const file = path.join(dir, 'prompt-history.jsonl');
  const line = (o) => JSON.stringify({ files: [], agents: [], skills: [], pasted: [], ...o });
  fs.writeFileSync(file, [
    line({ text: 'old in the terminal' }),
    line({ text: 'ls -la', mode: 'shell' }),
    line({ text: 'look at [Pasted ~3 lines] please', pasted: [{ text: 'a\nb\nc', source: { start: 8, end: 25, text: '[Pasted ~3 lines]' } }] }),
    'not json',
    JSON.stringify({ input: 'an older shape' }),
    line({ text: 'Add a test' }),
  ].join('\n') + '\n');
  const memo = memoOf();
  const r = R.createPromptRecall({ memo, file, timers: timersOf() });
  r.record('opencode', 'Add a test', A);
  r.record('opencode', 'typed here', A);
  const reads = [];
  const open = fs.promises.open;
  fs.promises.open = (...a) => { reads.push(a[0]); return open.apply(fs.promises, a); };
  try {
    assert.deepEqual(await r.list('opencode', A), ['old in the terminal', 'look at a\nb\nc please', 'Add a test', 'typed here'],
      'its terminal\'s shell commands left out, pasted blocks put back, the same text once');
    await r.list('opencode', B);
    assert.equal(reads.length, 1, 'read once while it is the same');
    fs.appendFileSync(file, line({ text: 'newer in the terminal' }) + '\n');
    assert.deepEqual(await r.list('opencode', A), ['old in the terminal', 'look at a\nb\nc please', 'newer in the terminal', 'Add a test', 'typed here']);
    assert.equal(reads.length, 2);
    await r.list('claude', A);
    assert.equal(reads.length, 2, 'a Claude Code page does not read it');
  } finally { fs.promises.open = open; }
});

test("of a big prompt history only its end is read, and only its last OPENCODE_KEPT prompts count, as OpenCode keeps", async () => {
  const dir = tmp();
  const file = path.join(dir, 'prompt-history.jsonl');
  const pad = 'x'.repeat(4000);
  const lines = [];
  for (let n = 0; n < 200; n++) lines.push(JSON.stringify({ text: `p${n} ${pad}`, files: [], agents: [], pasted: [] }));
  fs.writeFileSync(file, lines.join('\n') + '\n');
  assert.ok(fs.statSync(file).size > R.TAIL);
  const got = await R.createPromptRecall({ memo: memoOf(), file }).list('opencode', A);
  assert.equal(got.length, R.OPENCODE_KEPT);
  assert.equal(got[got.length - 1].split(' ')[0], 'p199');
  assert.equal(got[0].split(' ')[0], `p${200 - R.OPENCODE_KEPT}`);
  assert.deepEqual(await R.createPromptRecall({ memo: memoOf(), file: path.join(dir, 'none.jsonl') }).list('opencode', A), [], 'no file, no prompts');
});

test("OpenCode's prompt history is in its state folder: XDG_STATE_HOME, else ~/.local/state", () => {
  assert.equal(R.openCodeFile({ XDG_STATE_HOME: '/s' }), path.join('/s', 'opencode', 'prompt-history.jsonl'));
  assert.equal(R.openCodeFile({ HOME: '/h' }), path.join('/h', '.local', 'state', 'opencode', 'prompt-history.jsonl'));
});

test('the window records a Claude Code and an OpenCode conversation\'s typed messages, gives their pages the list and writes what is left as it closes', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(index, /if \(PROMPT_KINDS\.includes\(inner\.engine\)\) \{ const kind = inner\.engine; conv\.on\(\(ev\) => recall\.recordEvent\(kind, ev, conv\.cwd\)\); \}/);
  assert.deepEqual(Object.keys(require('../../src/host/prompt-recall').KEYS).sort(), ['claude', 'codex', 'opencode'], 'the agents whose typed messages are kept');
  assert.match(index, /promptHistory: \['claude', 'opencode'\]\.includes\(conv\.engine\) \? \(\) => recall\.list\(conv\.engine, conv\.cwd\) : undefined,/);
  assert.match(index, /const kept = recall \? recall\.flush\(\{ closing: closingWrites\.fileOf\('prompts'\) \}\)\.catch\(\(\) => \{\}\) : Promise\.resolve\(\);/);
  assert.match(index, /return Promise\.all\(\[(?:\w+, )*kept, backend\.dispose\(\)\]\)/);
});

test("the messages a closing window writes go to its file too, and the next window puts in those its global state does not hold, after what it holds", async () => {
  const dir = tmp();
  const file = path.join(dir, '5151.json');
  /* The closing window: one message written a while ago, two typed since. */
  const closing = memoOf();
  const r = R.createPromptRecall({ memo: closing, file: '', timers: timersOf() });
  r.record('opencode', 'written before', A);
  await r.flush();
  r.record('opencode', 'typed last', A);
  r.record('claude', 'typed in Claude Code', A);
  await r.flush({ closing: file });
  const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(kept.pending, { opencode: ['typed last'], claude: [{ text: 'typed in Claude Code', folder: A }] }, 'what the last write held');
  await r.flush({ closing: path.join(dir, '5152.json') });
  assert.ok(!fs.existsSync(path.join(dir, '5152.json')), 'with nothing new no file is written');

  /* The next window, whose global state has the write before the closing one and, from another window since, one more. */
  const next = memoOf({ [R.KEYS.opencode]: ['written before', 'from another window'] });
  await R.foldClosingPrompts(next, dir);
  assert.deepEqual(next.m.get(R.KEYS.opencode), ['written before', 'from another window', 'typed last'], 'put after what it holds');
  assert.deepEqual(next.m.get(R.KEYS.claude), [{ text: 'typed in Claude Code', folder: A }]);
  assert.ok(!fs.existsSync(file), 'the file is taken out');
  assert.deepEqual(await R.createPromptRecall({ memo: next, file: '', timers: timersOf() }).list('opencode', B), ['written before', 'from another window', 'typed last']);

  /* A window whose global state did take the closing write: nothing changes. */
  fs.writeFileSync(file, JSON.stringify(kept));
  const took = memoOf({ [R.KEYS.opencode]: ['written before', 'typed last'], [R.KEYS.claude]: [{ text: 'typed in Claude Code', folder: A }] });
  await R.foldClosingPrompts(took, dir);
  assert.equal(took.updates, 0, 'nothing is written where the messages are there');
  assert.ok(!fs.existsSync(file));
  await R.foldClosingPrompts(took, path.join(dir, 'none'));
  await R.foldClosingPrompts(null, dir);
  assert.equal(took.updates, 0);
});
