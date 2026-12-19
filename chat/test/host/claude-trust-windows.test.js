// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-trust.js on Windows: a folder that a stopped command names is the conversation's own folder
 * whatever the case of its letters, so the conversation's own trust calls answer for it; another folder's trust is read
 * and written through the engine's trust calls (src/engines/claude/trust.js), under a key with forward slashes, not one
 * spelled with backslashes, which Claude Code never reads; and the home folder is known by either case of its drive
 * letter. The engine's trust calls are stand-ins here; the folders are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClaudeTrust, TRUST } = require('../../src/host/claude-trust');

const FAILED = (dir) => `Can't start a background session: Workspace not trusted. Run \`claude\` in ${dir} once and accept the trust prompt, then retry.`;

function setup({ engineTrust = null, home = 'C:\\Users\\u' } = {}) {
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'at-trust-win-'));
  const conf = path.join(config, '.claude.json');
  fs.writeFileSync(conf, JSON.stringify({ projects: {} }));
  const shown = [];
  const sent = [];
  const vscode = { window: { showWarningMessage: async (text, ...buttons) => { shown.push({ text, buttons }); return buttons.includes(TRUST) ? TRUST : undefined; } } };
  const t = createClaudeTrust({ vscode, env: () => ({ CLAUDE_CONFIG_DIR: config }), home, send: (id, text) => sent.push([id, text]), idle: () => true,
    platform: 'win32', engineTrust });
  return { t, conf, shown, sent };
}

test('on Windows a folder named in another case than the conversation\'s is the conversation\'s, which says and marks its trust', async () => {
  const engineTrust = { folderTrust: () => { throw new Error('not asked'); }, trustFolder: () => { throw new Error('not asked'); } };
  const { t, conf, shown, sent } = setup({ engineTrust });
  const calls = [];
  const conv = { folderTrust: async () => { calls.push('folderTrust'); return { trusted: false }; },
    trustFolder: async () => { calls.push('trustFolder'); return { trusted: true, written: true }; } };
  assert.equal(await t.heard('ses_w1', { type: 'toolResult', id: 'toolu_1', content: FAILED('C:\\w\\proj') }, 'c:\\w\\proj', conv), true);
  assert.deepEqual([calls, shown.length, sent.length, JSON.parse(fs.readFileSync(conf, 'utf8')).projects], [['folderTrust', 'trustFolder'], 1, 1, {}]);
});

test('on Windows another folder\'s trust is read and written through the engine\'s trust calls, not under a key with backslashes', async () => {
  const calls = [];
  const engineTrust = {
    folderTrust: (folder, o) => { calls.push(['folderTrust', folder, o.platform, o.env.HOME]); return { trusted: false }; },
    trustFolder: (folder, o) => { calls.push(['trustFolder', folder, o.platform, !!o.env.CLAUDE_CONFIG_DIR]); return { trusted: true, written: true, file: 'x' }; },
  };
  const { t, conf, shown, sent } = setup({ engineTrust });
  const conv = { folderTrust: async () => { throw new Error('not this one'); }, trustFolder: async () => { throw new Error('not this one'); } };
  assert.equal(await t.heard('ses_w2', { type: 'toolResult', id: 'toolu_2', content: FAILED('C:\\w\\other') }, 'c:\\w\\proj', conv), true);
  assert.deepEqual(calls, [['folderTrust', 'C:\\w\\other', 'win32', 'C:\\Users\\u'], ['trustFolder', 'C:\\w\\other', 'win32', true]]);
  assert.deepEqual([shown.length, sent.length, JSON.parse(fs.readFileSync(conf, 'utf8')).projects], [1, 1, {}], 'nothing is written by the host itself');
  const known = setup({ engineTrust: { folderTrust: () => ({ trusted: true }), trustFolder: () => { throw new Error('not asked'); } } });
  assert.equal(await known.t.heard('ses_w2', { type: 'toolResult', id: 'toolu_3', content: FAILED('C:\\w\\other') }, 'c:\\w\\proj'), true, 'one the engine reads as trusted is not asked about');
  assert.equal(known.shown.length, 0);
});

test('on Windows the home folder is known by either case of its drive letter', async () => {
  const engineTrust = { folderTrust: () => { throw new Error('not asked'); }, trustFolder: () => { throw new Error('not asked'); } };
  const { t, shown } = setup({ engineTrust });
  assert.equal(await t.heard('ses_w3', { type: 'toolResult', id: 'toolu_4', content: FAILED('c:\\users\\U') }, 'c:\\w\\proj'), false);
  assert.match(shown[0].text, /keeps no trust for the home folder/);
});
