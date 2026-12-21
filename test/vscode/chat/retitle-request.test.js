// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rename request the window steps' stand-ins write themselves on a machine with no Python (test/lib/retitle-request.js
 * request(), from helper/stand-in-turns/tempmark-retitle.js and test/fake-codex/tempmark.js) is the one the work plan
 * plugin's retitle.py writes for the same title: the same file in the same folder, the same fields in the same order and
 * the same text but for the key and the time, and the same words printed for the window's answer. Where there is a
 * Python, each stand-in's agent runs its own copy of retitle.py and the two requests are compared; the rest runs
 * anywhere.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const R = require('../../lib/retitle-request');
const claude = require('./helper/stand-in-turns/tempmark-retitle');
const codex = require('../../fake-codex/tempmark');

const AGENTS = [
  { name: 'Claude Code', stand: claude, id: 'c1a0d000-2222-4333-8444-5555666677ab' },
  { name: 'Codex', stand: codex, id: '019a2b3c-0000-7000-8000-0000000c0deb' },
];
const python = R.havePython();
const NO_PYTHON = !python && `no ${R.PYTHON} here to run retitle.py with`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'retitle-request-'));
/* The request that appears in `dir`'s retitle folder within 10 s: { name, text }, or null. */
async function requestIn(dir) {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    let names = [];
    try { names = fs.readdirSync(path.join(dir, 'retitle')); } catch (_) { /* not yet */ }
    const name = names.find((n) => /^[^.]+\.json$/.test(n));
    if (name) return { name, text: fs.readFileSync(path.join(dir, 'retitle', name), 'utf8') };
    await sleep(20);
  }
  return null;
}
/* Has `start()` write a request into `dir`, answers it as a window would with `answer` and gives { request, said }:
   the request's file name and text and the time span it was written in, and what start()'s promise came to. */
async function exchange(dir, start, answer) {
  const from = Date.now();
  const running = start();
  const request = await requestIn(dir);
  const to = Date.now();
  assert.ok(request, 'a request is written');
  const key = JSON.parse(request.text).key;
  fs.writeFileSync(path.join(dir, 'retitle', `${key}.result.json`), JSON.stringify({ format: 1, key, ...answer, at: Date.now() }));
  return { request: { ...request, from, to }, said: await running };
}
/* The request's text with its key and time put aside, which differ from one request to the next. */
const steady = (text, obj) => text.replace(JSON.stringify(obj.key), '"<key>"').replace(`"at": ${obj.at}`, '"at": <at>');

function sameRequest(py, own, label) {
  const a = JSON.parse(py.text);
  const b = JSON.parse(own.text);
  assert.deepEqual(Object.keys(b), Object.keys(a), `${label}: the same fields in the same order`);
  for (const k of Object.keys(a).filter((x) => x !== 'key' && x !== 'at')) assert.deepEqual(b[k], a[k], `${label}: the same ${k}`);
  for (const [r, o] of [[py, a], [own, b]]) {
    assert.equal(r.name, `${o.key}.json`, `${label}: the file is named by the key`);
    assert.match(o.key, /^[0-9a-z]{12,40}$/, `${label}: a key of plan_common.RETITLE_KEY`);
    const ms = parseInt(o.key.slice(0, -12), 16);
    assert.ok(/^[0-9a-f]+$/.test(o.key) && ms >= r.from - 1000 && ms <= r.to, `${label}: the key starts with the time in ms in hex, then six bytes`);
    assert.ok(Number.isInteger(o.at) && o.at >= r.from - 1000 && o.at <= r.to, `${label}: at is when it was written`);
  }
  assert.equal(steady(own.text, b), steady(py.text, a), `${label}: the same text but for the key and the time`);
}

test('for the same title, the stand-in writes the request retitle.py writes, and prints what retitle.py prints', { skip: NO_PYTHON }, async () => {
  const cases = [
    { title: 'claude powershell title', answer: { outcome: 'done', reason: '', title: 'claude powershell title' } },
    { title: "codex's 标题  two  spaces", answer: { outcome: 'done', reason: '', title: "codex's 标题 two spaces" } },
    { title: 'a "quoted" title', answer: { outcome: 'refused', reason: "the conversation's own record shows no call asking for that title", title: '' } },
  ];
  for (const A of AGENTS) {
    for (const C of cases) {
      const label = `${A.name}: ${JSON.stringify(C.title)}`;
      const d1 = folder();
      const d2 = folder();
      try {
        const py = await exchange(d1, () => R.runScript({ script: A.stand.SCRIPT, dataDir: d1, env: A.stand.ENV, sessionId: A.id, title: C.title }), C.answer);
        const own = await exchange(d2, () => R.request({ dataDir: d2, agent: A.stand.AGENT, sessionId: A.id, title: C.title }).then((got) => R.say(got, { dataDir: d2, agent: A.stand.AGENT, sessionId: A.id })), C.answer);
        sameRequest(py.request, own.request, label);
        assert.deepEqual(own.said, py.said, `${label}: the same words and exit status`);
        assert.deepEqual([fs.readdirSync(path.join(d1, 'retitle')), fs.readdirSync(path.join(d2, 'retitle'))], [[`${JSON.parse(py.request.text).key}.json`], [`${JSON.parse(own.request.text).key}.json`]],
          `${label}: the answer is removed once read, the request left for the window`);
      } finally {
        fs.rmSync(d1, { recursive: true, force: true });
        fs.rmSync(d2, { recursive: true, force: true });
      }
    }
  }
});

test('the stand-in writes repr() of a title as Python does', { skip: NO_PYTHON }, () => {
  const titles = ["it's", 'say "hi"', `both ' and "`, 'back\\slash', 'tab\there', 'line\nbreak', '标题', 'ideographic\u3000space', 'no\u00a0break', 'emoji 🧪', 'bell\u0007', 'sep\u2028', 'zwj\u200d'];
  /* The titles go in as UTF-8 bytes, read as such: Python decodes a piped standard input in the locale's code page,
     which on Windows is not UTF-8. What it prints is ASCII, as json.dumps() escapes the rest. */
  const r = spawnSync(R.PYTHON, ['-I', '-c', 'import json, sys; print(json.dumps([repr(t) for t in json.loads(sys.stdin.buffer.read())]))'],
    { input: JSON.stringify(titles), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(titles.map(R.pyRepr), JSON.parse(r.stdout));
});

test('with no window to take it, the stand-in withdraws its request and says so, as retitle.py does', async () => {
  const d = folder();
  try {
    const got = await R.request({ dataDir: d, agent: 'Codex', sessionId: AGENTS[1].id, title: 'nobody takes this', wait: 300 });
    assert.deepEqual(got, { outcome: 'untaken', title: '', reason: 'no VS Code window took the request within 0 seconds' });
    assert.deepEqual(fs.readdirSync(path.join(d, 'retitle')), [], 'nothing left in the folder');
    assert.deepEqual(R.say(got, { dataDir: d, agent: 'Codex', sessionId: AGENTS[1].id }),
      { out: 'Not renamed: no VS Code window took the request within 0 seconds. The title changes only through a VS Code window that shows Codex conversations.', code: 1 });
    fs.writeFileSync(path.join(d, `${AGENTS[1].id}.title.json`), JSON.stringify({ format: 1, title: 'Mine', by: 'user', at: 1 }));
    assert.match(R.say({ outcome: 'refused', reason: 'no', title: '' }, { dataDir: d, agent: 'Codex', sessionId: AGENTS[1].id }).out, / retitle\.py --suggest, /,
      "a refusal while the user's title stands names --suggest");
    assert.deepEqual(await R.request({ dataDir: d, agent: 'Codex', sessionId: AGENTS[1].id, title: '  ' }), { outcome: 'refused', reason: 'the title is empty', title: '' });
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('each stand-in names its agent and the variable its agent sets as the plugin does', () => {
  const ROOT = path.join(__dirname, '..', '..', '..');
  for (const [A, file] of [[claude, 'claude'], [codex, 'codex']]) {
    const src = fs.readFileSync(path.join(ROOT, 'shared', 'plugin', file, 'plan_agent.py'), 'utf8');
    assert.equal(A.AGENT, /^AGENT = "([^"]+)"$/m.exec(src)[1], `${file}: AGENT`);
    assert.equal(A.ENV, /^SELF_ENV = "([^"]+)"$/m.exec(src)[1], `${file}: SELF_ENV`);
  }
});
