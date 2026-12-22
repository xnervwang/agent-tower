// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-ins of the window step retitle-shells (lib/retitle-shells.js) make calls the window confirms a rename from,
 * as it confirms one from the events of a conversation it shows (chat/src/host/retitle.js): Claude Code's PowerShell
 * call (helper/stand-in-turns/retitle-powershell.js), and the lines Codex reports its commands as on Windows and on
 * Linux and macOS (test/fake-codex/retitle-lines.js). The window reads each the same way on every system.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRetitles } = require('../../../chat/src/host/retitle');
const { createTitleRecords } = require('../../../chat/src/host/title-record');
const claude = require('./helper/stand-in-turns/retitle-powershell');
const codex = require('../../fake-codex/retitle-lines');

const IDS = { claude: 'c1a0d000-2222-4333-8444-5555666677aa', codex: '019a2b3c-0000-7000-8000-0000000c0dea' };
const AGENTS = { claude: 'Claude Code', codex: 'Codex' };
const KEY = '19c3f0a1b2c3abcdef79';

/* What the window answers when conversation `engine`, shown here on `platform`, makes `call` and then asks for `title`. */
async function answer(engine, platform, call, title) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retitle-shells-'));
  const plans = path.join(root, 'plans');
  fs.mkdirSync(path.join(plans, 'retitle'), { recursive: true });
  const at = Date.UTC(2026, 11, 1, 9, 0);
  const id = IDS[engine];
  const r = createRetitles({
    engine, platform, dir: () => plans, ids: () => [id], records: createTitleRecords({ dir: () => plans, now: () => at }),
    confirmMs: 50, pollMs: 60000, now: () => at, ranRetries: [], rename: async () => {},
  });
  try {
    const listeners = [];
    r.track(id, { on: (fn) => { listeners.push(fn); return () => {}; } }, []);
    for (const fn of listeners) fn({ type: 'toolCall', id: 'call1', ...call, at });
    fs.writeFileSync(path.join(plans, 'retitle', `${KEY}.json`),
      JSON.stringify({ format: 1, key: KEY, agent: AGENTS[engine], sessionId: id, title, at, via: 'command' }));
    await r.take(`${KEY}.json`);
    return JSON.parse(fs.readFileSync(path.join(plans, 'retitle', `${KEY}.result.json`), 'utf8')).outcome;
  } finally { r.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
}

test('each stand-in\'s call renames its conversation, on Linux, macOS and Windows alike', async () => {
  for (const platform of ['linux', 'darwin', 'win32']) {
    const t = 'claude powershell title';
    assert.equal(await answer('claude', platform, { name: 'PowerShell', input: { command: claude.command(t) } }, t), 'done', `${platform}: Claude Code`);
    for (const shell of ['powershell', 'bash']) {
      const s = `codex ${shell} title`;
      assert.equal(await answer('codex', platform, { name: 'shell', input: { command: codex.line(shell, s) } }, s), 'done', `${platform}: Codex in ${shell}`);
    }
  }
});

test('the Codex lines are those Codex reports: its shell\'s words, quoted for a POSIX shell', () => {
  assert.match(codex.line('powershell', 't'), /^"C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1\.0\\\\powershell\.exe" -Command '\$OutputEncoding /);
  assert.match(codex.line('bash', 't'), /^\/bin\/bash -lc "python3 '/);
});

test('the Claude Code call is read as PowerShell reads it, not as the Bash tool\'s', async () => {
  const t = 'claude powershell title';
  assert.equal(await answer('claude', 'linux', { name: 'Bash', input: { command: claude.command(t) } }, t), 'refused');
});
