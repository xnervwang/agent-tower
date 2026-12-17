// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Settings menu's Upgrade for higher limits, as Codex's profile menu has it on its VS Code page: signed in with
 * ChatGPT on a free or Go plan, a row after the workspace or Personal account row, with a sparkle and a link icon, which
 * opens ChatGPT's pricing page in the browser (media/codex-chrome.js settingsRows and its host side,
 * src/host/codex-chrome.js). Paid plans, API keys and Amazon Bedrock have no such row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const host = require('../../src/host/codex-chrome');

const ROOT = path.join(__dirname, '..', '..');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const tick = () => new Promise((r) => setImmediate(r));

const chatgpt = (plan, more = {}) => ({ read: true, kind: 'chatgpt', required: true, email: 'pat@example.com', userId: 'user-1', plan, ...more });
const ids = (a) => CH.settingsRows(a).map((r) => r.id);

test('a free ChatGPT plan has Upgrade for higher limits after the account row, as Codex words and draws it', () => {
  assert.deepEqual(ids(chatgpt('free')), ['email', 'account', 'upgrade', 'sep', 'settings', 'shortcuts', 'logout']);
  assert.deepEqual(ids(chatgpt('free', { workspace: 'Ledger team' })), ['email', 'account', 'upgrade', 'sep', 'settings', 'shortcuts', 'logout'], 'under a workspace too');
  const row = CH.settingsRows(chatgpt('free')).find((r) => r.id === 'upgrade');
  assert.equal(row.label, 'Upgrade for higher limits');
  assert.equal(row.icon, 'sparkle-filled', "Codex's sparkle");
  assert.equal(row.external, true, "ends in Codex's link icon");
  assert.ok(!row.disabled);
});

test('a Go plan has the row as well, whatever the case of its name', () => {
  assert.ok(ids(chatgpt('go')).includes('upgrade'));
  assert.ok(ids(chatgpt('Free')).includes('upgrade'));
  assert.deepEqual([...CH.UPGRADE_PLANS], ['free', 'go']);
});

test('paid plans, an unknown plan and other sign-ins have no upgrade row', () => {
  for (const plan of ['plus', 'pro', 'prolite', 'team', 'business', 'enterprise', 'edu', 'free_workspace', null]) {
    assert.ok(!ids(chatgpt(plan)).includes('upgrade'), String(plan));
  }
  assert.ok(!ids({ read: true, kind: 'apiKey', required: true, plan: 'free' }).includes('upgrade'), 'an API key');
  assert.ok(!ids({ read: true, kind: 'amazonBedrock', required: false, plan: 'free' }).includes('upgrade'), 'Amazon Bedrock');
  assert.ok(!ids({ read: false, kind: 'chatgpt', required: true, plan: 'free' }).includes('upgrade'), 'before Codex has been read');
});

test("the page keeps the plan the host sends, and the row asks the host to open the page", () => {
  assert.equal(CH.authOf({ read: true, kind: 'chatgpt', plan: 'free' }).plan, 'free');
  assert.match(OWN, /r\.id === 'upgrade'\) api\.postMessage\(\{ type: 'cxChromeUpgrade' \}\)/);
  assert.match(OWN, /if \(r\.external\) \{ const ext = icon\('link-external'\); ext\.classList\.add\('cx-pop-ext'\)/, 'the link icon at the row end');
  assert.match(CSS, /\.cx-pop-item \.cx-pop-ext \{[^}]*opacity: 0\.75;/);
  assert.match(CSS, /\.cx-pop-item:hover \.cx-pop-ext,\s*\.cx-pop-item:focus \.cx-pop-ext \{\s*opacity: 1;/);
});

test("the host opens ChatGPT's pricing page in the browser, as Codex's menu does", async () => {
  const opened = [];
  const vscode = {
    env: { openExternal: async (u) => { opened.push(String(u)); return true; }, clipboard: { writeText: async () => {} } },
    Uri: { parse: (s) => ({ toString: () => s }) },
    commands: { executeCommand: async () => {} },
  };
  const c = host.createCodexChrome({ conversation: { id: '019a-77ff', cwd: '/w' }, engine: () => null, post: () => {}, vscode });
  assert.equal(c.onMessage({ type: 'cxChromeUpgrade' }), true);
  await tick();
  assert.equal(host.UPGRADE_URL, 'https://chatgpt.com/?source=unknown#pricing');
  assert.deepEqual(opened, ['https://chatgpt.com/?source=unknown#pricing']);
});
