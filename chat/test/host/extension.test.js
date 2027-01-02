// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
const { vscode, control } = fake.create();
fake.install(vscode);
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = BACKEND;
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');

const loaded = (part) => Object.keys(require.cache).some((k) => k.includes(part));
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  extension: { packageJSON: { version: '0.0.1' } },
};

let api;
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

test('activate registers, and starts nothing', async () => {
  api = extension.activate(context);
  for (const id of ['agentTower.chat.newConversation', 'agentTower.chat.openConversation', 'agentTower.chat.renameConversation', 'agentTower.chat.chooseModel', 'agentTower.chat.testConnection']) {
    assert.ok(control.state.registered.includes(id), id);
  }
  assert.ok(control.state.editors['agentTower.chat.chat'], 'the chat editor is registered');
  assert.strictEqual(control.state.editors['agentTower.chat.chat'].opts.supportsMultipleEditorsPerDocument, false);
  assert.strictEqual(control.state.editors['agentTower.chat.chat'].opts.webviewOptions.retainContextWhenHidden, true, 'a hidden chat tab keeps its page');
  assert.deepStrictEqual(Object.keys(control.state.trees), [], 'no tree view: Agent Tower lists the conversations');
  assert.strictEqual(loaded('fake-backend.js'), false, 'the backend is not loaded');
  assert.strictEqual(loaded('@aws-sdk'), false, 'the AWS SDK is not loaded');
  assert.strictEqual(loaded('src/ui/chat-panel.js'), false, 'the chat page code is not loaded');
  await api.test.registered;
  assert.strictEqual(api.test.agentTower.code, 'no-core', 'without Agent Tower it says so and carries on');
  assert.strictEqual(control.state.context['agentTower.chat.agentTower'], false);
  /* Agent Tower registers the other commands in package.json. */
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const own = (command) => command.startsWith('agentTower.chat.');
  for (const c of pkg.contributes.commands.filter((x) => own(x.command))) assert.ok(control.state.registered.includes(c.command), `${c.command} in package.json is registered`);
  for (const k of pkg.contributes.keybindings.filter((x) => own(x.command))) {
    assert.ok(pkg.contributes.commands.some((c) => c.command === k.command), `${k.command} of a keybinding is a command`);
    /* The key works in a chat tab, in the Agent Tower Chat view, and elsewhere unless the Claude Code panel came to the
       front after the chat tab, so it does not take the official panel's keys. */
    assert.ok(/activeCustomEditorId == 'agentTower.chat\.chat'/.test(k.when) || /^isWorkspaceTrusted && (?:editorTextFocus && )?!agentTower\.chat\.otherChatLast\b/.test(k.when)
      || /^isWorkspaceTrusted && \(focusedView == 'agentTower\.chat\.sidebar' \|\| focusedView == 'agentTower\.chat\.sidebarSecondary'\)( && config\.agentTower\.chat\.enableNewConversationShortcut)?( && !agentTower\.chat\.sidebarCodex)?$/.test(k.when)
      || /^isWorkspaceTrusted && agentTower\.chat\.sideBarActive && agentTower\.chat\.sidebarAhead && !editorFocus && !panelFocus && config\.agentTower\.chat\.enableNewConversationShortcut && !agentTower\.chat\.sidebarCodex$/.test(k.when)
      /* Ctrl+N in the chat view while it shows a Codex conversation: a new Codex one there, as Codex's own key does. */
      || (k.command === 'agentTower.chat.newCodexConversationInSidebar' && k.when === 'isWorkspaceTrusted && agentTower.chat.sideBarActive && agentTower.chat.sidebarAhead && agentTower.chat.sidebarCodex && !editorFocus && !panelFocus')
      /* Toggle Focus View and Go to Next and Previous Prompt in the chat view: VS Code names no focused view while the
         view's page has the keyboard, so the key also works while the view shows in front of the chat tabs and neither
         an editor nor the panel area has the focus. */
      || (['agentTower.chat.toggleFocusView', 'agentTower.chat.nextPrompt', 'agentTower.chat.previousPrompt'].includes(k.command) && /^isWorkspaceTrusted && \(focusedView == 'agentTower\.chat\.sidebar' \|\| focusedView == 'agentTower\.chat\.sidebarSecondary' \|\| agentTower\.chat\.sideBarActive && agentTower\.chat\.sidebarAhead && !editorFocus && !panelFocus\)$/.test(k.when))
      /* Cmd+Esc where no other key is meant while Claude Code's panel shows a chat: from that panel it goes to a file
         editor as the panel's own key would, and makes the panel the chat used last (esc-beside-official.test.js). */
      || (k.command === 'agentTower.chat.blurInput' && !!k.args && k.args.otherChat === true && /^isWorkspaceTrusted && claude-vscode\.sideBarActive && /.test(k.when)),
      `${k.command} works only in a chat tab, the chat view, or where it gives way to the Claude Code panel: ${k.when}`);
  }
  const home = process.env.AGENT_TOWER_CHAT_HOME;
  assert.ok(fs.existsSync(path.join(home, 'opencode-plugin', 'agent-work-plan', 'index.js')));
  assert.ok(fs.existsSync(path.join(home, 'opencode-plugin', 'agent-work-plan', 'hooks', 'plan_agent.js')));
  const cfg = JSON.parse(fs.readFileSync(path.join(home, 'plans', 'config.json'), 'utf8'));
  assert.deepStrictEqual({ enabled: cfg.enabled, brief: cfg.brief }, { enabled: true, brief: true });
  assert.strictEqual(api.test.plan().launch.AGENT_TOWER_CHAT_HOOKS_DIR, path.join(home, 'opencode-plugin', 'agent-work-plan', 'hooks'));
  assert.deepStrictEqual(api.test.source.features, ['shows', 'shownIn', 'openHere', 'onScreen', 'brief', 'prefill', 'messages', 'supervise', 'setModel', 'sessions', 'sessionImport', 'sessionSeen', 'sessionsNotice', 'accountInfo']);
  control.setConfig('agentTower.tokenMode', 'interface');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(home, 'plans', 'config.json'), 'utf8')).enabled, false);
  /* Nor can an OpenCode conversation be a supervisor then: its plugin gives it no supervise_* tool. */
  assert.deepStrictEqual(api.test.source.features, ['shows', 'shownIn', 'openHere', 'onScreen', 'prefill', 'messages', 'setModel', 'sessions', 'sessionImport', 'sessionSeen', 'sessionsNotice', 'accountInfo']);
  control.setConfig('agentTower.tokenMode', 'all');
});

test('a new conversation is made by the backend and opened in a chat tab; closing the window stops its turn', async () => {
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri, viewType, opts) => opened.push([uri.toString(), viewType, opts]);
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.strictEqual(opened.length, 1);
  assert.match(opened[0][0], /^agenttowerchat-session:\/ses_[0-9a-f]+\/New(%20| )conversation$/, 'a new conversation\'s resource ends in New conversation until it has a title');
  assert.deepStrictEqual(opened[0].slice(1), ['agentTower.chat.chat', { preview: false, viewColumn: 1 }]);

  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const uri = vscode.Uri.from({ scheme: 'agenttowerchat-session', path: opened[0][0].slice('agenttowerchat-session:'.length) });
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
  assert.match(panel.webview.html, /media\/chat\.js/, 'the chat page is in the tab');
  assert.match(panel.webview.html, /Content-Security-Policy/);
  const settle = () => new Promise((r) => setTimeout(r, 30));
  const saves = control.state.saves;
  panel.fromPage({ type: 'send', text: 'Say: saved first' });
  await settle();
  assert.strictEqual(control.state.saves, saves + 1, 'edited files are saved before a message is sent');
  control.state.config['agentTower.chat.autosave'] = false;
  panel.fromPage({ type: 'send', text: 'Say: not saved' });
  await settle();
  assert.strictEqual(control.state.saves, saves + 1, 'with autosave off nothing is saved');
  delete control.state.config['agentTower.chat.autosave'];
  assert.strictEqual(await control.state.handlers['agentTower.chat.showLogs'](), true);
  assert.strictEqual(control.state.shownChannel, 'Agent Tower Chat', 'Show Logs opens the chat pages\' output channel');
  const id = opened[0][0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const folder = api.test.snapshot(id).cwd;
  const rows = (await api.test.source.listSessions({ folders: [folder] })).sessions;
  assert.deepStrictEqual(rows.map((r) => r.sessionId), [id], 'Agent Tower\'s list gets the conversation');
  const plans = path.join(process.env.AGENT_TOWER_CHAT_HOME, 'plans');
  const scratch = path.join(process.env.AGENT_TOWER_CHAT_HOME, 'scratch');
  const other = 'ses_0000000000000000other';
  for (const n of [`${id}.json`, `${id}.injected`, `${id}.turn`, `${other}.json`]) fs.writeFileSync(path.join(plans, n), '{}');
  for (const s of [id, other]) {
    fs.mkdirSync(path.join(scratch, s, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(scratch, s, 'chart.png'), 'png');
    fs.writeFileSync(path.join(scratch, s, 'sub', 'more.svg'), '<svg/>');
  }
  panel.dispose();
  await until(() => !api.test.snapshot(id));
  assert.deepStrictEqual((await api.test.source.runSessionAction('delete', [id], {})).results, [{ sessionId: id, outcome: 'done' }]);
  assert.deepStrictEqual(fs.readdirSync(plans).sort(), ['config.json', `${other}.json`, 'windows'], 'and the window entry Agent Tower reads stays');
  assert.deepStrictEqual(fs.readdirSync(scratch), [other]);
  assert.ok(fs.existsSync(path.join(scratch, other, 'sub', 'more.svg')));
  extension.deactivate();
});
