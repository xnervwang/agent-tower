// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How the long paste step (lib/t3-replies-paste.js) and lib/claude-paste-close.js find and close the editors a Pasted
   text opens, and keep an error to their own step: the extension host bodies CLOSE_DOC, OPENED and CHAT_TAB run on a
   stand-in of VS Code's tab and editor API whose active group is the conversation's, contained() takes a throw as a
   failed check, and the steps' sources close no editor as the active one and click or press keys on a control only
   once it can take a click. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const LIB = path.join(__dirname, 'lib');
const paste = require(path.join(LIB, 't3-replies-paste.js'));

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
/* Runs a call() body as the window test's helper extension runs it (helper/extension.js). */
const host = (body, vscode, arg) => new AsyncFunction('vscode', 'require', 'arg', body)(vscode, require, arg);

class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
const uri = (scheme, p) => ({ scheme, path: p, toString: () => `${scheme}:${p}` });

/* Two groups: the conversation `id` in front of the first, which is the active one, and an Attachment editor of the
   paste in the second, as VS Code can leave them just after the Attachment editor opened. */
function window2({ id = 'a1b2c3', text = paste.PASTE } = {}) {
  const chat = { label: 'Please look over the log…', input: new TabInputCustom(uri('agenttowerchat-session', `/${id}`), 'agentTower.chat.chat') };
  const attachment = { label: 'Attachment (k3x9qa)', input: new TabInputText(uri('agent-tower-content', '/Attachment (k3x9qa)')) };
  const groups = [{ viewColumn: 1, tabs: [chat] }, { viewColumn: 2, tabs: [attachment] }];
  let active = groups[0];
  const fix = () => {
    for (const g of groups) {
      g.isActive = g === active;
      g.activeTab = g.tabs[g.tabs.length - 1] || null;
      for (const tab of g.tabs) { tab.group = g; tab.isActive = tab === g.activeTab; }
    }
  };
  fix();
  const closed = [];
  const editors = [
    { document: { uri: attachment.input.uri, getText: () => text }, viewColumn: 2 },
  ];
  const vscode = {
    TabInputText, TabInputCustom,
    window: {
      tabGroups: {
        get all() { return groups.filter((g) => g.tabs.length); },
        get activeTabGroup() { return active; },
        async close(tabs) {
          for (const tab of [].concat(tabs)) {
            closed.push(tab.label);
            for (const g of groups) g.tabs = g.tabs.filter((x) => x !== tab);
          }
          if (!active.tabs.length) active = groups.find((g) => g.tabs.length) || active;
          fix();
          return true;
        },
      },
      get visibleTextEditors() { return editors.filter((e) => groups.some((g) => g.tabs.some((x) => x.input.uri === e.document.uri))); },
      get activeTextEditor() { return null; },
    },
  };
  return { vscode, chat, attachment, closed, editors, id };
}

test('with the conversation\'s group the active one, CLOSE_DOC closes the Attachment editor alone', async () => {
  const w = window2();
  /* Where closing the active editor would land: on the conversation. */
  assert.strictEqual(w.vscode.window.tabGroups.activeTabGroup.activeTab, w.chat);
  const left = await host(paste.CLOSE_DOC, w.vscode, w.attachment.input.uri.toString());
  assert.strictEqual(left, 0);
  assert.deepStrictEqual(w.closed, ['Attachment (k3x9qa)']);
  const tabs = w.vscode.window.tabGroups.all.flatMap((g) => g.tabs);
  assert.deepStrictEqual(tabs.map((x) => x.label), ['Please look over the log…']);
  assert.deepStrictEqual(await host(paste.CHAT_TAB, w.vscode, w.id), { front: true, column: 1, groupActive: true });
});

test('CLOSE_DOC with no tab of that document closes nothing', async () => {
  const w = window2();
  assert.strictEqual(await host(paste.CLOSE_DOC, w.vscode, 'agent-tower-content:/Attachment (other1)'), 0);
  assert.deepStrictEqual(w.closed, []);
});

test('OPENED finds the paste in an editor that is not the active one, and not one already seen nor a file', async () => {
  const w = window2();
  const o = await host(paste.OPENED, w.vscode, { text: paste.PASTE, seen: [] });
  assert.deepStrictEqual(o, { uri: 'agent-tower-content:/Attachment (k3x9qa)', scheme: 'agent-tower-content', length: paste.PASTE.length, column: 2 });
  assert.strictEqual(await host(paste.OPENED, w.vscode, { text: paste.PASTE, seen: [o.uri] }), null);
  const onDisk = window2();
  onDisk.editors[0].document.uri.scheme = 'file';
  assert.strictEqual(await host(paste.OPENED, onDisk.vscode, { text: paste.PASTE, seen: [] }), null);
  const crlf = window2({ text: paste.PASTE.replace(/\n/g, '\r\n') });
  assert.ok(await host(paste.OPENED, crlf.vscode, { text: paste.PASTE, seen: [] }), 'the text is matched with Windows line ends too');
});

test('CHAT_TAB says null once the conversation has no tab', async () => {
  const w = window2();
  await w.vscode.window.tabGroups.close([w.chat]);
  assert.strictEqual(await host(paste.CHAT_TAB, w.vscode, w.id), null);
});

test('a throw in the step is a failed check of that step, and run() resolves', async () => {
  const checks = [];
  const t = {
    page: null, folder: '/nowhere', root: '/nowhere', shot: async () => {}, sleep: async () => {}, until: async (f) => f(),
    call: async () => { throw new Error('the window went away'); },
    check: (ok, what, detail) => { checks.push({ ok, what, detail }); return ok; },
  };
  await paste.run(t);
  const failed = checks.filter((x) => !x.ok);
  assert.strictEqual(failed.length, 1);
  assert.match(failed[0].what, /^the long paste in a Claude Code conversation ran to its end$/);
  assert.match(String(failed[0].detail), /the window went away/);
  checks.length = 0;
  await require(path.join(LIB, 'claude-paste-close.js')).run(t);
  assert.deepStrictEqual(checks.map((x) => [x.ok, x.what]), [[false, "the Attachment editor closed with the conversation's group active ran to its end"]]);
});

test('the paste steps close no editor as the active one, and click or press keys on a control only once it can take a click', () => {
  for (const name of ['t3-replies-paste.js', 'claude-paste-close.js']) {
    const lines = fs.readFileSync(path.join(LIB, name), 'utf8').split('\n');
    assert.ok(!lines.some((l) => l.includes('closeActiveEditor')), `${name} closes an editor as the active one`);
    const acts = lines.map((l, i) => [l, i]).filter(([l]) => /\bc\.f\.(click|focus|press)\(/.test(l));
    assert.ok(acts.length >= 3, `${name}: its clicks and keys are found`);
    for (const [l, i] of acts) {
      const before = lines.slice(Math.max(0, i - 3), i).join('\n');
      assert.match(before, /await k\.ready\(/, `${name}:${i + 1} acts without waiting for the control to take a click: ${l.trim()}`);
    }
  }
});
