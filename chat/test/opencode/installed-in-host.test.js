// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The conversation host (agentTower.chat.runInBackground on) with the real OpenCode engine and the real findOpenCode,
   looking only in a PATH folder that has no OpenCode at first: one installed there while the host runs, then one put
   in its place as an update, is the one a window finds through the host at its next ask, with neither the host nor
   the window started again. Only `opencode acp` is a stand-in. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findOpenCode } = require('../../src/opencode/server');
const { fakeStarter } = require('./fake-agent');

const SRC = path.join(__dirname, '..', '..', '..', 'src');
const H = (f) => require(path.join(SRC, 'agent-host', f));

/* As npm install -g does: the package's program in a folder of its own, then the link in `bin` pointing at it,
   swapped in in one step. `ago` is how many seconds before now it was installed. */
function install(base, bin, version, ago) {
  const pkg = path.join(base, 'npm', 'lib', version);
  fs.mkdirSync(pkg, { recursive: true });
  const program = path.join(pkg, 'opencode');
  fs.writeFileSync(program, `#!/bin/sh\necho ${version}\n`, { mode: 0o755 });
  const at = Date.now() / 1000 - ago;
  fs.utimesSync(program, at, at);
  fs.mkdirSync(bin, { recursive: true });
  const link = path.join(bin, 'opencode');
  fs.symlinkSync(program, `${link}.new`);
  fs.renameSync(`${link}.new`, link);
}

test('through the conversation host, an OpenCode installed or updated while the host runs is found at the next ask', { skip: process.platform === 'win32' && 'a Unix socket, and the stand-in for OpenCode is a shell script' }, async () => {
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(SRC, 'engines', 'index.js'));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-installed-'));
  const bin = path.join(base, 'npm', 'bin');
  const home = path.join(base, 'home');
  const d = dirs(path.join(base, 'host'));
  const starter = fakeStarter('v2-run.jsonl', []);
  const finds = [];
  const opencode = () => ({ root: path.join(base, 'root'), idleStopMs: 0, startAcp: starter.start, log: () => {},
    findOpenCode: (o) => { finds.push(o); return findOpenCode({ ...o, env: { PATH: bin }, home, downloaded: [] }); } });
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [], opencode } } }) });
  let w = null;
  try {
    assert.deepEqual(await host.listen(), { listening: true });
    w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
    await assert.rejects(Promise.resolve().then(() => w.detect()), (e) => e.code === 'notFound');
    await assert.rejects(w.createSession(base, {}), (e) => e.code === 'notFound');

    install(base, bin, '1.10.0', 120);
    const old = await w.detect();
    assert.deepEqual([old.path, old.version.text], [path.join(bin, 'opencode'), '1.10.0'], 'the one installed meanwhile, too old as it is');

    install(base, bin, '2.4.1', 60);
    const now = await w.detect();
    assert.deepEqual([now.version.text, now.line], ['2.4.1', 2], 'its update in the same place, not the version read before');
    const c = await w.createSession(base, {});
    assert.ok(c.id, 'a new conversation starts with it');
    assert.equal(starter.agents.length, 1, 'one OpenCode started, for that conversation');
    assert.ok(finds.length >= 4, 'each ask looked for OpenCode again');
  } finally {
    if (w) await w.dispose();
    await host.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
});
