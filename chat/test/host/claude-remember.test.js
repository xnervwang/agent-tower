// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Telling the Claude Code engine whether picks stay with their conversation (src/host/claude-remember.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const fake = require('./fake-vscode');
const { createClaudeRemember, KEYS } = require('../../src/host/claude-remember');

const ROOT = path.join(__dirname, '..', '..', '..');
const settle = () => new Promise((r) => setImmediate(r));

function setup({ engine = null } = {}) {
  const { vscode, control } = fake.create();
  const told = [];
  let fail = null;
  const e = { setRemember: async (v) => { told.push(v); if (fail) { const err = fail; fail = null; throw err; } return { ...v }; } };
  let current = engine === 'now' ? e : null;
  const listeners = new Set();
  const logged = [];
  const r = createClaudeRemember({ vscode, engine: () => current, onDidChangeSessions: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, log: (l) => logged.push(l) });
  return {
    r, told, control, logged, listeners,
    arrive: () => { current = e; },
    fireList: async (ev = {}) => { for (const fn of [...listeners]) fn(ev); await settle(); },
    failNext: (err) => { fail = err; },
  };
}

test('both settings are on by default, and an engine there at the start is told so at once', async () => {
  const s = setup({ engine: 'now' });
  await settle();
  assert.deepEqual(s.told, [{ model: true, effort: true }]);
  s.r.dispose();
});

test('an engine not there yet is told at the first change of the session list once it is', async () => {
  const s = setup();
  s.control.setConfig('agentTower.chat.rememberModelPerConversation', false);
  await settle();
  assert.deepEqual(s.told, [], 'without the engine nothing is told, and a change of a setting does not fail');
  await s.fireList({ sessionId: 'a' });
  assert.deepEqual(s.told, [], 'nor at a change while it is still not there');
  s.arrive();
  await s.fireList({ sessionId: 'a' });
  assert.deepEqual(s.told, [{ model: false, effort: true }], 'once it is there, the next change tells it the settings as they are');
  await s.fireList({ sessionId: 'b' });
  assert.equal(s.told.length, 1, 'a change of one conversation after that tells it nothing more');
  s.r.dispose();
});

test('a change of either setting tells the engine again, and a change of another setting does not', async () => {
  const s = setup({ engine: 'now' });
  s.control.setConfig('agentTower.chat.rememberEffortPerConversation', false);
  s.control.setConfig('agentTower.chat.rememberModelPerConversation', false);
  s.control.setConfig('agentTower.chat.chime', false);
  s.control.setConfig('agentTower.chat.rememberModelPerConversation', true);
  await settle();
  assert.deepEqual(s.told, [{ model: true, effort: true }, { model: true, effort: false }, { model: false, effort: false }, { model: true, effort: false }]);
  s.r.dispose();
});

test('a change of the whole list, as after the window connects to a conversation host again, tells it again', async () => {
  const s = setup({ engine: 'now' });
  s.control.setConfig('agentTower.chat.rememberEffortPerConversation', false);
  await s.fireList({});
  assert.deepEqual(s.told.slice(-1), [{ model: true, effort: false }]);
  assert.equal(s.told.length, 3);
  s.r.dispose();
});

test('when the engine fails to take them, the failure is logged and the next change of one conversation tries again', async () => {
  const s = setup();
  s.arrive();
  s.failNext(new Error('the conversation host went away'));
  assert.equal(s.r.tell(), true);
  await settle();
  assert.ok(s.logged.some((l) => /the conversation host went away/.test(l)), s.logged.join('\n'));
  await s.fireList({ sessionId: 'a' });
  assert.equal(s.told.length, 2, 'it is asked again');
  await s.fireList({ sessionId: 'a' });
  assert.equal(s.told.length, 2, 'and not after it has taken them');
  s.r.dispose();
});

test('after dispose nothing is told and changes of the list are not followed', async () => {
  const s = setup({ engine: 'now' });
  await settle();
  s.r.dispose();
  s.control.setConfig('agentTower.chat.rememberModelPerConversation', false);
  await settle();
  assert.equal(s.r.tell(), false);
  assert.deepEqual([s.told.length, s.listeners.size], [1, 0]);
});

test('the extension declares both settings, on by default, and the chat pages tell the Claude Code engine of their backend', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const conf = pkg.contributes.configuration;
  const props = (Array.isArray(conf) ? conf : [conf]).reduce((o, c) => Object.assign(o, c.properties || {}), {});
  for (const k of Object.values(KEYS)) {
    const p = props[`agentTower.chat.${k}`];
    assert.ok(p, `agentTower.chat.${k} is declared`);
    assert.deepEqual([p.type, p.default], ['boolean', true], k);
  }
  const index = fs.readFileSync(path.join(ROOT, 'chat', 'index.js'), 'utf8');
  assert.match(index, /require\('\.\/src\/host\/claude-remember'\)\.createClaudeRemember\(\{ vscode, section: brand\.prefix, engine: \(\) => backend\.engine\('claude'\),\s*onDidChangeSessions: \(fn\) => backend\.onDidChangeSessions\(fn\)/);
});
