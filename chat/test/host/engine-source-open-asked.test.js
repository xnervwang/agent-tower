// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code and Codex sources' openHere (src/host/engine-source.js): one the backend has not listed or opened is
 * not opened here unasked, as a link with no window of its project goes to Agent Tower's notice first; when the user
 * picks Open Here there (`asked`), it opens. The Claude Code source's rowOf() tells the title and folder of a
 * conversation of any project from its transcript, so that the notice can name it and its project.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const { createEngineSource, AGENTS } = require('../../src/host/engine-source');

const KNOWN = 'c1a0d000-1111-4222-8333-4444dddd0001';
const OTHER = 'c1a0d000-1111-4222-8333-4444dddd0002';

for (const engine of ['claude', 'codex']) {
  test(`${engine}: openHere opens a conversation the backend does not know only when the user asked to open it here`, async () => {
    const opened = [];
    const agent = AGENTS.find((a) => a.engine === engine);
    const manager = { has: () => false, get: () => null, snapshot: () => null, list: () => [], panelOf: () => null, onDidChange: () => ({ dispose() {} }) };
    const { source } = createEngineSource(agent, { vscode, manager, restored: () => false,
      backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === KNOWN ? engine : '') },
      open: async (id) => { opened.push(id); return true; }, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {} });
    assert.equal(await source.openHere(KNOWN, { title: 'K', cwd: '/w' }), true, 'one the backend knows opens');
    assert.equal(await source.openHere(OTHER, { title: 'O', cwd: '/x' }), false, 'one it does not know stays closed unless asked for');
    assert.equal(await source.openHere(OTHER, { title: 'O', cwd: '/x' }, { asked: true }), true, 'asked for here, it opens');
    assert.equal(await source.openHere('../x', {}, { asked: true }), false, 'an id that names no conversation does not open');
    assert.deepEqual(opened, [KNOWN, OTHER]);
  });
}

test('claude: rowOf() gives the title and folder of a conversation of another project from its transcript', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-of-'));
  const config = path.join(base, 'config');
  fs.mkdirSync(path.join(base, 'my-project'));
  const work = fs.realpathSync(path.join(base, 'my-project'));
  const { projectName } = require('../../../src/engines/claude/sessions');
  const dir = path.join(config, 'projects', projectName(work));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${OTHER}.jsonl`), JSON.stringify({ type: 'user', cwd: work, sessionId: OTHER, timestamp: '2026-12-01T00:00:00Z', message: { role: 'user', content: 'Fix the parser' } }) + '\n');
  fs.mkdirSync(path.join(dir, OTHER), { recursive: true });
  fs.writeFileSync(path.join(dir, OTHER, 'custom-title.json'), JSON.stringify({ customTitle: 'Parser fix' }));
  const agent = AGENTS.find((a) => a.engine === 'claude');
  const manager = { has: () => false, get: () => null, snapshot: () => null, list: () => [], panelOf: () => null, onDidChange: () => ({ dispose() {} }) };
  const make = (a) => createEngineSource(a, { vscode, manager, restored: () => false, env: { ...process.env, CLAUDE_CONFIG_DIR: config },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
    open: async () => true, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {} }).source;
  assert.deepEqual(make(agent).rowOf(OTHER), { title: 'Parser fix', cwd: work }, 'its title and the folder its transcript was started in');
  assert.equal(make(agent).rowOf(KNOWN), null, 'none for a conversation with no transcript');
  assert.equal(make(AGENTS.find((a) => a.engine === 'codex')).rowOf(OTHER), null, 'the Codex source returns null');
  fs.rmSync(base, { recursive: true, force: true });
});
