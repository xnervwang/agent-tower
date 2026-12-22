// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rename request the window steps' stand-ins have the work plan plugin's retitle.js write (test/lib/retitle-request.js
 * runScript(), from helper/stand-in-turns/tempmark-retitle.js and test/fake-codex/tempmark.js) is one the window reads:
 * a file named by its key in the retitle folder, a key that starts with the time it was written, and the request left
 * for the window once retitle.js has read the window's answer. Each stand-in names its agent as the plugin does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../../lib/retitle-request');
const claude = require('./helper/stand-in-turns/tempmark-retitle');
const codex = require('../../fake-codex/tempmark');

const AGENTS = [
  { name: 'Claude Code', stand: claude, id: 'c1a0d000-2222-4333-8444-5555666677ab' },
  { name: 'Codex', stand: codex, id: '019a2b3c-0000-7000-8000-0000000c0deb' },
];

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

function readableRequest(r, label) {
  const o = JSON.parse(r.text);
  assert.equal(r.name, `${o.key}.json`, `${label}: the file is named by the key`);
  assert.match(o.key, /^[0-9a-z]{12,40}$/, `${label}: a key of plan_common.RETITLE_KEY`);
  const ms = parseInt(o.key.slice(0, -12), 16);
  assert.ok(/^[0-9a-f]+$/.test(o.key) && ms >= r.from - 1000 && ms <= r.to, `${label}: the key starts with the time in ms in hex, then six bytes`);
  assert.ok(Number.isInteger(o.at) && o.at >= r.from - 1000 && o.at <= r.to, `${label}: at is when it was written`);
}

test('for each title, the stand-in has retitle.js write a request the window reads, and leaves it for the window once answered', async () => {
  const cases = [
    { title: 'claude powershell title', answer: { outcome: 'done', reason: '', title: 'claude powershell title' } },
    { title: "codex's 标题  two  spaces", answer: { outcome: 'done', reason: '', title: "codex's 标题 two spaces" } },
    { title: 'a "quoted" title', answer: { outcome: 'refused', reason: "the conversation's own record shows no call asking for that title", title: '' } },
  ];
  for (const A of AGENTS) {
    for (const C of cases) {
      const label = `${A.name}: ${JSON.stringify(C.title)}`;
      const d = folder();
      try {
        const js = await exchange(d, () => R.runScript({ script: A.stand.SCRIPT, dataDir: d, env: A.stand.ENV, sessionId: A.id, title: C.title }), C.answer);
        readableRequest(js.request, label);
        assert.deepEqual(fs.readdirSync(path.join(d, 'retitle')), [`${JSON.parse(js.request.text).key}.json`],
          `${label}: the answer is removed once read, the request left for the window`);
      } finally {
        fs.rmSync(d, { recursive: true, force: true });
      }
    }
  }
});

test('each stand-in names its agent and the variable its agent sets as the plugin does', () => {
  const ROOT = path.join(__dirname, '..', '..', '..');
  for (const [A, file] of [[claude, 'claude'], [codex, 'codex']]) {
    const src = fs.readFileSync(path.join(ROOT, 'shared', 'plugin', file, 'plan_agent.js'), 'utf8');
    assert.equal(A.AGENT, /^const AGENT = '([^']+)';$/m.exec(src)[1], `${file}: AGENT`);
    assert.equal(A.ENV, /^const SELF_ENV = '([^']+)';$/m.exec(src)[1], `${file}: SELF_ENV`);
  }
});
