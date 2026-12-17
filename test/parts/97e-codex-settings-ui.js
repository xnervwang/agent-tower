// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' side of Codex's own settings, against the Codex engine and the stand-in app-server with
 * test/fake-codex/settings.js: what a Codex page's `$` list, "+" menu, /status and Share feedback get from the engine
 * (chat/src/host/codex-composer.js), with feedback sent only after the user says yes; the Codex Settings tab's sections,
 * its writes and the questions before trusting hooks and deleting memories (chat/src/host/codex-settings-panel.js); and
 * Open config.toml, Log out after "Log out?", Show MCP Servers and the Account & usage links
 * (chat/src/host/codex-commands.js).
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const dir = path.join(root, 'src', 'engines', 'codex');
  const host = path.join(root, 'chat', 'src', 'host');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const settingsFake = path.join(root, 'test', 'fake-codex', 'settings.js');
  const accountFake = path.join(root, 'test', 'fake-codex', 'account.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { PLUGIN_ID, HOOK_KEY } = require(settingsFake);
  const composerPart = require(path.join(host, 'codex-composer.js'));
  const panelPart = require(path.join(host, 'codex-settings-panel.js'));
  const commandsPart = require(path.join(host, 'codex-commands.js'));

  const log = path.join(tmp('codex-ui-log'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const home = tmp('codex-ui-home');
  const stateFile = path.join(tmp('codex-ui-state'), 'config.json');
  fs.writeFileSync(stateFile, JSON.stringify({ config: { mcp_servers: { echo: { command: '/bin/echo-mcp', args: ['--stdio'], enabled: true } } } }));
  const channel = { name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: [accountFake, settingsFake].join(path.delimiter), FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: stateFile, CODEX_HOME: home } };
  const engine = createEngine({ channels: () => [channel], env: process.env, home: tmp('codex-ui-userhome') });

  /* Just enough of vscode: the answers to its questions are set per check, and what it was asked is kept. */
  const asked = [];
  const answers = { warning: undefined, save: undefined, pick: undefined };
  const opened = [];
  const infos = [];
  const posted = [];
  const panels = [];
  const registered = new Map();
  const Uri = { file: (p) => ({ scheme: 'file', fsPath: p, path: p }), joinPath: (b, ...parts) => ({ scheme: 'file', fsPath: path.join(b.fsPath, ...parts), path: path.join(b.fsPath, ...parts) }) };
  const vscode = {
    Uri,
    ViewColumn: { Active: -1 },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    window: {
      showWarningMessage: async (text, opts, ...buttons) => { asked.push({ text, detail: opts && opts.detail, buttons }); return answers.warning; },
      showSaveDialog: async (o) => { asked.push({ save: o.defaultUri.fsPath }); return answers.save ? Uri.file(answers.save) : undefined; },
      showQuickPick: async (items) => { asked.push({ pick: items }); return answers.pick; },
      showTextDocument: async (u) => { opened.push(u.fsPath); },
      showInformationMessage: async (t) => { infos.push(t); },
      showErrorMessage: async (t) => { infos.push(`error: ${t}`); },
      createWebviewPanel: (viewType, title, column, options) => {
        const listeners = [];
        const disposed = [];
        const p = {
          viewType, title, options, iconPath: null, revealed: 0,
          webview: { html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.fsPath}`, postMessage: async (m) => { posted.push(m); return true; },
            onDidReceiveMessage: (fn) => { listeners.push(fn); return { dispose() {} }; } },
          reveal() { p.revealed++; },
          onDidDispose: (fn) => { disposed.push(fn); return { dispose() {} }; },
          dispose() { for (const fn of disposed) fn(); },
          say: (m) => Promise.all(listeners.map((fn) => fn(m))),
        };
        panels.push(p);
        return p;
      },
    },
    commands: { registerCommand: (id, fn) => { registered.set(id, fn); return { dispose: () => registered.delete(id) }; } },
  };
  const until = async (ok, what, ms = 8000) => {
    const end = Date.now() + ms;
    while (!ok()) { if (Date.now() > end) throw new Error(`gave up waiting for ${what}`); await wait(10); }
  };
  const last = (type, pred = () => true) => [...posted].reverse().find((m) => m.type === type && pred(m));

  let conv = null;
  try {
    conv = await engine.createSession('/w');

    await section('the message box: `$`, "+", /status and feedback', async () => {
      const page = [];
      const composer = composerPart.createCodexComposer({ conversation: conv, engine: () => engine, post: (m) => page.push(m), vscode, now: () => new Date(2026, 11, 13, 9, 0).getTime() });
      eq(composer.pageCommands().map((c) => c.name), ['status', 'feedback'], 'a Codex page gets /status and /feedback');
      composer.onMessage({ type: 'codexSkills', seq: 3 });
      await until(() => page.some((m) => m.type === 'codexSkills'), 'the skills');
      const skills = page.find((m) => m.type === 'codexSkills');
      eq([skills.seq, skills.skills.map((s) => [s.name, s.title, s.source])], [3, [['demo', 'Demo', 'Local file'], ['agent-work-plan:maintain', 'Agent Work Plan: Maintain', 'From Agent Work Plan'],
        ['imagegen', 'Image Gen', 'Built-in'], ['repo-skill', 'Repo Skill', 'Project']]],
      'the `$` list has the skills Codex has on, named as its list names them, each with where it comes from');
      eq(skills.skills[0].description, 'Says hello', 'with the one line Codex shows');
      eq(sent('skills/list').pop(), { cwds: ['/w'] }, 'read for the conversation\'s folder');
      composer.onMessage({ type: 'codexPlugins', seq: 1 });
      await until(() => page.some((m) => m.type === 'codexPlugins'), 'the plugins');
      eq(page.find((m) => m.type === 'codexPlugins').plugins.map((p) => [p.name, p.mention.path]), [['Work plan', `plugin://${PLUGIN_ID}`]],
        'the "+" menu\'s Plugins group has the plugins that load, with their mention');
      const turn = await conv.send('Plan it with $agent-work-plan:maintain', { mentions: [skills.skills[1].mention] });
      eq([turn && turn.type, sent('turn/start').pop().input.slice(1)], ['turnEnd', [{ type: 'skill', name: 'agent-work-plan:maintain', path: skills.skills[1].mention.path }]],
        'a skill picked from the list goes to Codex as Codex\'s page sends it');

      const lastOf = (type) => [...page].reverse().find((m) => m.type === type);
      await composer.run('status');
      const st = lastOf('codexStatus');
      eq([st.status.sessionId, Array.isArray(st.status.limits), typeof st.status.why], [conv.id, true, 'string'], '/status shows the conversation and its limits, or why there are none');

      await composer.run('feedback');
      eq(lastOf('codexFeedbackOpen').kinds.map((k) => k.label), ['Bug', 'Bad result', 'Good result', 'Safety check', 'Research failure', 'Other'], 'Share feedback offers Codex\'s six kinds');
      const before = sent('feedback/upload').length;
      composer.onMessage({ type: 'codexFeedback', action: 'send', classification: 'bug', reason: '' });
      await until(() => page.filter((m) => m.type === 'codexFeedbackDone').length === 1, 'the refusal');
      eq([lastOf('codexFeedbackDone').ok, /details/.test(lastOf('codexFeedbackDone').error), asked.length], [false, true, 0], 'no details, no question and nothing sent');
      answers.warning = undefined;
      composer.onMessage({ type: 'codexFeedback', action: 'send', classification: 'bug', reason: 'It broke', includeLogs: true });
      await until(() => page.filter((m) => m.type === 'codexFeedbackDone').length === 2, 'the answer');
      eq([asked.pop().text, lastOf('codexFeedbackDone').cancelled, sent('feedback/upload').length], ['Send this feedback to OpenAI?', true, before],
        'sending asks first, and a no sends nothing');
      answers.warning = composerPart.SEND;
      composer.onMessage({ type: 'codexFeedback', action: 'send', classification: 'bug', reason: 'It broke', includeLogs: true });
      await until(() => page.filter((m) => m.type === 'codexFeedbackDone').length === 3, 'the sending');
      const q = asked.pop();
      eq([/diagnostic logs/.test(q.detail), sent('feedback/upload').pop(), lastOf('codexFeedbackDone').ok],
        [true, { classification: 'bug', reason: 'It broke', threadId: conv.id, includeLogs: true, tags: { app_version: require(path.join(root, 'package.json')).version } }, true],
        'a yes sends it with the conversation\'s thread and the extension\'s version, the question naming the logs');
      const saves = sent('feedback/save').length;
      const questions = asked.length;
      composer.onMessage({ type: 'codexFeedback', action: 'save', classification: 'other', reason: 'Keep it' });
      await until(() => page.filter((m) => m.type === 'codexFeedbackDone').length === 4, 'the answer to a save');
      eq([sent('feedback/save').length - saves, asked.length - questions, lastOf('codexFeedbackDone').cancelled, page.filter((m) => m.type === 'codexFeedbackOpen').every((m) => !('canSave' in m))],
        [0, 0, true, true], 'the dialog only sends, as Codex\'s own: no copy saved on this machine, no question asked');
      composer.dispose();
    });

    await section('the Codex Settings tab', async () => {
      posted.length = 0;
      const settings = panelPart.createCodexSettings({ vscode, extensionUri: Uri.file(path.join(root, 'chat')), engine: () => engine, channels: () => ['Test'],
        conversation: (id) => (id === conv.id ? { title: 'Plan it', cwd: '/w', channel: 'Test' } : null), folder: () => '/w', openConfig: async () => { opened.push('config'); } });
      const p = settings.open({ sessionId: conv.id, section: 'mcp' });
      eq([p.viewType, p.title, /codex-settings\.js/.test(p.webview.html), /nonce-/.test(p.webview.html)], [panelPart.VIEW_TYPE, 'Codex Settings', true, true], 'an editor tab of its own');
      await p.say({ type: 'ready' });
      eq([last('show').section, last('target').conversation], ['mcp', 'Plan it'], 'it opens on the section asked for, for the conversation\'s Codex, named by its title');
      const mcp = last('section', (m) => m.section === 'mcp');
      eq(mcp.data.servers.map((s) => [s.name, s.configured, s.status]), [['echo', true, 'connected'], ['work_plan', false, 'connected'], ['broken', false, 'failed']],
        'MCP servers: config.toml\'s and the plugins\', in the state the conversation runs them');
      await p.say({ type: 'setMcp', name: 'echo', enabled: false });
      eq([sent('config/value/write').pop(), last('section', (m) => m.section === 'mcp').data.servers[0].status],
        [{ keyPath: 'mcp_servers.echo.enabled', value: false, mergeStrategy: 'upsert', filePath: null, expectedVersion: null }, 'disabled'], 'a switch writes config.toml and the section is read again');

      await p.say({ type: 'read', section: 'hooks' });
      const hooks = last('section', (m) => m.section === 'hooks').data;
      eq([hooks.hooks.length, hooks.pluginNames[PLUGIN_ID]], [2, 'Work plan'], 'Hooks: each hook, its plugin named');
      const writes = sent('config/batchWrite').length;
      answers.warning = undefined;
      await p.say({ type: 'trustHooks', keys: [HOOK_KEY] });
      const q = asked.pop();
      eq([q.text, /outside of the sandbox/.test(q.detail), /python3 hook\.py pre/.test(q.detail), sent('config/batchWrite').length], ['Trust this hook?', true, true, writes],
        'Trust asks first, naming what the hook runs; a no writes nothing');
      answers.warning = panelPart.TRUST;
      await p.say({ type: 'trustHooks', keys: [HOOK_KEY] });
      eq(sent('config/batchWrite').pop().edits.map((e) => e.keyPath), [`hooks.state.${JSON.stringify(HOOK_KEY)}.trusted_hash`], 'a yes writes the hash Codex listed');
      eq(last('section', (m) => m.section === 'hooks').data.hooks.find((h) => h.key === HOOK_KEY).trustStatus, 'trusted', 'and the hook reads back trusted');

      await p.say({ type: 'read', section: 'plugins' });
      eq(last('section', (m) => m.section === 'plugins').data.plugins.map((x) => [x.id, x.enabled]).slice(0, 1), [[PLUGIN_ID, true]], 'Plugins: each with its state');
      await p.say({ type: 'setPlugin', id: PLUGIN_ID, enabled: false });
      eq(last('section', (m) => m.section === 'plugins').data.plugins[0].enabled, false, 'its switch turns it off');
      await p.say({ type: 'setPlugin', id: PLUGIN_ID, enabled: true });

      await p.say({ type: 'read', section: 'personalization' });
      const pers = last('section', (m) => m.section === 'personalization').data;
      eq([pers.instructions.path, pers.memories.available], [path.join(home, 'AGENTS.md'), true], 'Personalization: AGENTS.md and the memories');
      await p.say({ type: 'saveInstructions', contents: 'Answer briefly.\n' });
      eq([fs.readFileSync(path.join(home, 'AGENTS.md'), 'utf8'), last('section', (m) => m.section === 'personalization').data.instructions.contents], ['Answer briefly.\n', 'Answer briefly.\n'], 'Save writes AGENTS.md');
      await p.say({ type: 'setMemories', enabled: true });
      eq(last('section', (m) => m.section === 'personalization').data.memories.enabled, true, 'Enable Codex memories turns them on');
      const resets = sent('memory/reset').length;
      answers.warning = undefined;
      await p.say({ type: 'resetMemories' });
      eq([asked.pop().text, sent('memory/reset').length], ['Delete all Codex memories?', resets], 'Delete asks first; a no deletes nothing');
      answers.warning = panelPart.DELETE;
      await p.say({ type: 'resetMemories' });
      eq([sent('memory/reset').length, last('notice').text], [resets + 1, 'Codex memories deleted'], 'a yes deletes them');

      const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      fs.writeFileSync(stateFile, JSON.stringify({ ...st, overridden: true }));
      await p.say({ type: 'setHook', key: HOOK_KEY, enabled: false });
      eq(last('notice').text, 'Hook settings are overridden by another config layer', 'a write another layer overrides says so, as Codex\'s page does');
      fs.writeFileSync(stateFile, JSON.stringify(st));

      await p.say({ type: 'read', section: 'configuration' });
      eq(last('section', (m) => m.section === 'configuration').data.path, path.join(home, 'config.toml'), 'Configuration: the config.toml of the conversation\'s Codex');
      await p.say({ type: 'openConfig' });
      eq(opened.pop(), 'config', 'Open config.toml runs the command');
      const again = settings.open({ channel: 'Test', section: 'hooks' });
      eq([again === p, p.revealed, last('show').section, last('target').conversation], [true, 1, 'hooks', ''], 'opening it again brings the same tab to the front for the Codex asked for');
      settings.dispose();
    });

    await section('the commands and Account & usage', async () => {
      const cmds = commandsPart.createCodexCommands({ vscode, extensionUri: Uri.file(path.join(root, 'chat')), folder: () => '/w', front: () => conv.id, tell: (t) => infos.push(t),
        conversation: (id) => (id === conv.id ? conv : null),
        backend: { engines: () => [{ id: 'codex', channels: () => [{ name: 'Test' }] }], engine: (id) => (id === 'codex' ? engine : null), engineOf: (id) => (id === conv.id ? 'codex' : '') } });
      const subs = cmds.register();
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
      const names = Object.values(commandsPart.COMMANDS);
      eq([names.filter((k) => registered.has(k)).length, names.filter((k) => pkg.contributes.commands.some((c) => c.command === k)).length], [names.length, names.length],
        'the commands are registered under the names package.json gives them');
      const cfg = path.join(home, 'config.toml');
      if (fs.existsSync(cfg)) fs.renameSync(cfg, `${cfg}.moved`);
      await registered.get(commandsPart.COMMANDS.openConfig)();
      eq([opened.pop(), fs.existsSync(cfg)], [cfg, true], 'Open config.toml makes it when it is not there and opens it in the editor');
      const logouts = sent('account/logout').length;
      answers.warning = undefined;
      eq(await registered.get(commandsPart.COMMANDS.signOut)(), false, 'Log out without a yes does nothing');
      const question = asked.pop();
      eq([question.text, question.detail, sent('account/logout').length], ['Log out?', 'You’ll need to sign in again to keep using Codex', logouts],
        'it asks "Log out?" first, in Codex\'s words with no full stop after them');
      answers.warning = commandsPart.LOG_OUT;
      const told = infos.length;
      eq(await registered.get(commandsPart.COMMANDS.signOut)(), true, 'with a yes it logs out');
      eq([sent('account/logout').length, infos.length], [logouts + 1, told], 'with account/logout, and nothing more said, as Codex says nothing after it');
      const text = await cmds.mcpText(conv.id);
      eq([/In config\.toml:\n {2}echo {2}Disabled {2}\/bin\/echo-mcp --stdio/.test(text), /From plugins:\n {2}broken {2}Failed: [^\n]*\n {2}work_plan {2}Connected · 1 tool/.test(text)], [true, true],
        `Show MCP Servers lists a Codex conversation's servers with their state, each group sorted by name as Codex's page sorts it (${text.split('\n').slice(2, 8).join(' | ')})`);
      for (const s of subs) s.dispose();
    });

    await section('the Account & usage links', async () => {
      const signedIn = commandsPart.accountLinks({ rows: [{ label: 'Email', value: 'someone@example.com' }], bars: [],
        links: [{ label: 'Log out', command: 'agentTower.chat.logOutOfCodex', arguments: [] }, { label: 'Settings', command: 'agentTower.chat.openCodexSettings', arguments: [] }] });
      eq(signedIn.links.map((l) => l.label), ['Log out'], 'signed in: the engine\'s Log out stays and no Settings link, as Claude Code\'s part has it');
      const out = commandsPart.accountLinks({ rows: [{ label: 'Channel', value: 'Work' }, { label: 'Sign-in', value: 'Not signed in' }], bars: [],
        links: [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['codex', 'Work'] }] });
      eq(out.links.map((l) => [l.label, l.arguments]), [['Sign in', ['codex', 'Work']]], 'signed out: Sign in stays');
      eq(commandsPart.accountLinks({ rows: [{ label: 'Sign-in', value: 'Made-up model' }], links: [] }).links, [], 'a provider without a sign-in has none');
    });
  } finally {
    if (conv) { try { conv.dispose(); } catch (_) { /* gone */ } }
    await engine.dispose();
  }
};
