// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/agent-install.js: which agents' programs are missing, which the New bar draws grey, and the dialog that offers
 * to install a missing agent: the agent is not installed, its install command, Install <name>, which runs it (a stand-in
 * here) and goes on once the program is found, Installed, Check Again, which goes on once the program is found and says
 * it is still not found otherwise, and How to Install, which opens the guide's section. An install command that failed
 * says so with its exit code, and one that ended with no program found that VS Code may need a restart; what was asked
 * for goes on once it is found, then what the agent still needs. Install an Agent lists the agents; a notice offers one.
 * Nothing is said missing while the conversation host is stopped, nor for an engine that did not load.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAgentInstall, STEPS, stepOf, docOf, wordsOf, GUIDE, STILL_DOC } = require('../../src/host/agent-install');

/* A vscode with a modal dialog answered from `answers` in turn (undefined once they run out), each dialog kept in
   `shown`, and the clipboard and the browser recorded. */
function fakeVscode({ language = 'en' } = {}) {
  const shown = [], copied = [], opened = [];
  const answers = [];
  const vscode = {
    env: { language, clipboard: { writeText: async (t) => { copied.push(t); } }, openExternal: async (u) => { opened.push(String(u)); return true; } },
    Uri: { parse: (s) => ({ toString: () => s }) },
    window: {
      showWarningMessage: async (message, options, ...buttons) => {
        const answer = answers.length ? answers.shift() : undefined;
        shown.push({ message, options, buttons });
        return typeof answer === 'function' ? answer() : answer;
      },
    },
  };
  return { vscode, shown, copied, opened, answers };
}

/* Engines whose programs are there while `here` has their id; `install` stands for the terminal that runs the install
   command, `setup` for the sign-in and provider commands, `openNew` for a new conversation. */
function setUp({ language, engines = ['claude', 'codex', 'antigravity', 'opencode'], download = null, install = async () => ({ how: 'ended', code: 0 }),
  setup = async () => {}, openNew = async () => {} } = {}) {
  const here = new Set();
  const fake = fakeVscode({ language });
  let stopped = false;
  const asked = [];
  const installs = createAgentInstall({ vscode: fake.vscode, engines: () => engines.map((id) => ({ id })), stopped: () => stopped,
    programHere: async (e) => here.has(e.id), download, platform: 'linux', onAsked: (e) => asked.push(e), runInstall: install, setup, openNew });
  let changes = 0;
  installs.onDidChange(() => changes++);
  return { installs, here, fake, asked, changes: () => changes, stop: (v) => { stopped = v; } };
}

/* A notification starts with its time in brackets (src/notice-time.js); the checks compare what follows it. */
const STAMP = /^\[[^\]]+\] /;
const unstamped = (t) => String(t).replace(STAMP, '');

test('a look says which agents have no program, and tells its listeners once when that changes', async () => {
  const s = setUp({ engines: ['claude', 'codex', 'opencode'] });
  s.here.add('claude');
  assert.equal(s.installs.missing('codex'), false, 'nothing is missing before the first look');
  await s.installs.look();
  assert.deepEqual(['claude', 'codex', 'antigravity', 'opencode'].map(s.installs.missing), [false, true, false, true],
    'Codex and OpenCode have none; Antigravity, whose engine did not load, is not said to be missing');
  assert.equal(s.changes(), 1);
  await s.installs.look();
  assert.equal(s.changes(), 1, 'the same answer again tells nobody');
  s.here.add('codex');
  await s.installs.look(['codex']);
  assert.deepEqual([s.installs.missing('codex'), s.installs.missing('opencode'), s.changes()], [false, true, 2], 'a look at one agent changes that one');
});

test('while the conversation host is stopped no agent is missing, and the next start looks again', async () => {
  const s = setUp();
  await s.installs.look();
  assert.equal(s.installs.missing('claude'), true);
  s.stop(true);
  s.installs.hostChanged();
  assert.equal(s.installs.missing('claude'), false, 'a stop takes the grey off');
  assert.equal(s.changes(), 2);
  s.here.add('claude');
  await s.installs.look();
  s.stop(false);
  s.installs.hostChanged();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([s.installs.missing('claude'), s.installs.missing('codex')], [false, true], 'the look left undone while it was stopped runs once it starts');
  assert.equal(await s.installs.ready('claude'), true);
  s.stop(true);
  s.here.delete('codex');
  assert.equal(await s.installs.ready('codex'), true, 'a conversation started while it is stopped asks nothing: its program cannot be looked for');
  assert.equal(s.fake.shown.length, 0);
});

test("a new conversation of an agent with its program goes on with no dialog; one without asks, with the agent's install command", async () => {
  const s = setUp();
  s.here.add('claude');
  assert.equal(await s.installs.ready('claude'), true);
  assert.equal(s.fake.shown.length, 0);
  assert.equal(await s.installs.ready('nobody'), true, 'an agent the window does not start is not looked for');
  assert.equal(await s.installs.ready('codex'), false, 'dismissed, it is not started');
  const [d] = s.fake.shown;
  assert.equal(d.message, 'Codex is not installed.');
  assert.equal(d.options.modal, true, 'in a modal dialog');
  assert.equal(d.options.detail, `Choose "Install Codex" to run this command in a terminal here:\n\n${STEPS.codex.posix}\n\nOr run it yourself, then choose "Installed, Check Again".`);
  assert.deepEqual(d.buttons, ['Install Codex', 'Installed, Check Again', 'Copy Install Command', 'How to Install']);
  assert.deepEqual(s.asked, ['codex'], 'the window notes that Codex was asked for');
  await s.installs.ready('codex');
  assert.equal(s.fake.shown.length, 2, 'each new conversation asks again');
  await s.installs.ready('antigravity');
  assert.deepEqual(s.fake.shown[2].buttons[0], 'Install Antigravity CLI', "Antigravity's button names its command line");
});

test('Installed, Check Again goes on once the program is found, which takes the grey off; still none, it says so and starts nothing', async () => {
  const s = setUp();
  await s.installs.look();
  const before = s.changes();
  s.fake.answers.push(() => { s.here.add('antigravity'); return 'Installed, Check Again'; });
  assert.equal(await s.installs.ready('antigravity'), true, 'found: the conversation goes on');
  assert.equal(s.installs.missing('antigravity'), false);
  assert.equal(s.changes(), before + 1, 'and the New bar is told');
  s.fake.answers.push('Installed, Check Again', 'How to Install');
  assert.equal(await s.installs.ready('claude'), false);
  const [, again] = s.fake.shown.slice(-2);
  assert.equal(again.message, 'Claude Code is still not found.');
  assert.equal(again.options.detail, `If you installed it just now, VS Code may need a restart to find it.\nRun this command in a terminal to install it:\n\n${STEPS.claude.posix}\n\nThen choose "Installed, Check Again".`);
  assert.deepEqual(again.buttons, ['Install Claude Code', 'Installed, Check Again', 'Copy Install Command', 'How to Install'], 'with the same buttons');
  assert.deepEqual(s.fake.opened, [STILL_DOC], "How to Install opens the guide's section on a program installed but not found");
  assert.equal(s.installs.missing('claude'), true);
});

test("the dialog copies the command or opens the guide's section on installing the agent, and starts nothing", async () => {
  const s = setUp();
  s.fake.answers.push('Copy Install Command', 'How to Install');
  assert.equal(await s.installs.ready('claude'), false);
  assert.equal(await s.installs.ready('opencode'), false);
  assert.deepEqual(s.fake.copied, [STEPS.claude.posix]);
  assert.deepEqual(s.fake.opened, [`${GUIDE}#opencode`]);
  assert.deepEqual(['claude', 'codex', 'antigravity', 'opencode'].map(docOf), [`${GUIDE}#claude-code`, `${GUIDE}#codex`, `${GUIDE}#antigravity`, `${GUIDE}#opencode`],
    'each agent has its section of docs/install-agents.md');
  assert.equal(GUIDE, 'https://github.com/xnervwang/agent-tower/blob/main/docs/install-agents.md');
  assert.equal(STILL_DOC, `${GUIDE}#if-agent-tower-still-cant-find-it`);
});

test("OpenCode's dialog offers Agent Tower's own download where there is one, and goes on once it is in place", async () => {
  let ran = 0;
  let s;
  const download = { available: () => true, run: async () => { ran++; s.here.add('opencode'); return true; } };
  s = setUp({ download });
  s.fake.answers.push('Download OpenCode');
  assert.equal(await s.installs.ready('opencode'), true);
  const [d] = s.fake.shown;
  assert.deepEqual(d.buttons, ['Download OpenCode', 'Installed, Check Again', 'Copy Install Command', 'How to Install']);
  assert.equal(d.options.detail, `Choose "Download OpenCode" to have Agent Tower download it, or run this command in a terminal to install it:\n\n${STEPS.opencode.posix}\n\nThen choose "Installed, Check Again".`);
  assert.equal(ran, 1);
  s.here.delete('opencode');
  await s.installs.ready('codex');
  assert.equal(s.fake.shown[1].buttons.includes('Download OpenCode'), false, 'only for OpenCode');
  const none = setUp({ download: { available: () => false, run: async () => true } });
  await none.installs.ready('opencode');
  assert.deepEqual(none.fake.shown[0].buttons, ['Installed, Check Again', 'Copy Install Command', 'How to Install'],
    'none where no download is published: OpenCode is not installed with its script from here');
  assert.equal(none.fake.shown[0].options.detail, `Run this command in a terminal to install it:\n\n${STEPS.opencode.posix}\n\nThen choose "Installed, Check Again".`);
});

test('in Simplified Chinese the dialog is in Chinese', async () => {
  const s = setUp({ language: 'zh-cn' });
  s.fake.answers.push('装好了，重新检测', undefined);
  assert.equal(await s.installs.ready('codex'), false);
  const [first, again] = s.fake.shown;
  assert.equal(first.message, 'Codex 没有安装。');
  assert.equal(first.options.detail, `点「安装 Codex」在这里的终端里运行下面这条命令：\n\n${STEPS.codex.posix}\n\n或者自己运行，装好后点「装好了，重新检测」。`);
  assert.deepEqual(first.buttons, ['安装 Codex', '装好了，重新检测', '复制安装命令', '怎么安装']);
  assert.equal(again.message, '还是没找到 Codex。');
  assert.deepEqual(Object.keys(wordsOf('zh-cn')), Object.keys(wordsOf('en')), 'every English entry has its Chinese one');
  const failed = setUp({ language: 'zh-cn', install: async () => ({ how: 'ended', code: 1 }) });
  failed.fake.answers.push('安装 Claude Code', undefined);
  await failed.installs.ready('claude');
  assert.equal(failed.fake.shown[1].message, '安装命令没有完成（退出码 1）。');
  assert.match(failed.fake.shown[1].options.detail, /^输出在「Install Claude Code」终端里。\n\n在终端里运行下面这条命令安装/);
});

test("each agent's install command for its system, its install page, the name its button gives and what is left after", () => {
  assert.deepEqual(Object.keys(STEPS), ['claude', 'codex', 'antigravity', 'opencode']);
  for (const [engine, s] of Object.entries(STEPS)) {
    assert.match(s.page, /^https:\/\//, `${engine}: an install page`);
    assert.equal(stepOf(engine, 'darwin').command, s.posix);
    assert.equal(stepOf(engine, 'linux').command, s.posix);
    assert.equal(stepOf(engine, 'win32').command, s.win32);
  }
  assert.deepEqual([stepOf('claude', 'win32').shell, stepOf('antigravity', 'win32').shell, stepOf('codex', 'win32').shell, stepOf('opencode', 'win32').shell, stepOf('claude', 'linux').shell],
    ['powershell', 'powershell', 'terminal', 'terminal', 'terminal'], 'a command that only PowerShell runs says so');
  assert.deepEqual(Object.values(STEPS).map((s) => [s.name, s.doc, s.setup]), [['Claude Code', 'claude-code', 'page'], ['Codex', 'codex', 'page'],
    ['Antigravity CLI', 'antigravity', 'agentTower.chat.signIn'], ['OpenCode', 'opencode', 'agentTower.chat.connectProvider']]);
  assert.equal(stepOf('nobody'), null);
  const win = fakeVscode();
  const installs = createAgentInstall({ vscode: win.vscode, engines: () => [{ id: 'claude' }], programHere: async () => false, platform: 'win32' });
  return installs.ready('claude').then(() => {
    assert.equal(win.shown[0].options.detail, `Choose "Install Claude Code" to run this command in PowerShell here:\n\n${STEPS.claude.win32}\n\nOr run it yourself, then choose "Installed, Check Again".`);
  });
});

test('Install runs the command; once the program is there what was asked for goes on, then what the agent still needs', async () => {
  const order = [];
  let s;
  s = setUp({ install: async (o) => { order.push(`install ${o.engine}: ${o.command} (${o.name}, ${o.shell})`); s.here.add(o.engine); return { how: 'ended', code: 0 }; },
    setup: async (engine, command) => { order.push(`setup ${engine}: ${command}`); } });
  const heard = [];
  s.installs.onDidInstall((e) => heard.push(e));
  s.fake.answers.push('Install Codex');
  assert.equal(await s.installs.offer('codex', { then: async () => { order.push('then codex'); } }), true);
  assert.deepEqual(order, [`install codex: ${STEPS.codex.posix} (Codex, terminal)`, 'then codex'], 'Codex signs in on its own page: nothing after');
  assert.equal(s.fake.shown.length, 1, 'one dialog, before the install');
  order.length = 0;
  s.fake.answers.push('Install Antigravity CLI');
  assert.equal(await s.installs.offer('antigravity', { then: async () => { order.push('then antigravity'); } }), true);
  assert.deepEqual(order, [`install antigravity: ${STEPS.antigravity.posix} (Antigravity CLI, terminal)`, 'setup antigravity: agentTower.chat.signIn', 'then antigravity'],
    'Antigravity signs in before its conversation starts');
  order.length = 0;
  s.fake.answers.push('Installed, Check Again');
  const check = s.installs.offer('opencode', { then: async () => { order.push('then opencode'); } });
  s.here.add('opencode');
  assert.equal(await check, true);
  assert.deepEqual(order, ['then opencode', 'setup opencode: agentTower.chat.connectProvider'], 'OpenCode connects a provider after');
  assert.deepEqual(heard, ['codex', 'antigravity', 'opencode'], 'the window hears each install');
  assert.equal(s.installs.missing('codex'), false);
});

test('an install that nothing else was asked for opens a new conversation of the agent; one already installed only runs what was asked for', async () => {
  const opened = [];
  let s;
  s = setUp({ install: async (o) => { s.here.add(o.engine); return { how: 'ended', code: 0 }; }, openNew: async (e) => { opened.push(e); } });
  s.fake.answers.push('Install Claude Code');
  assert.equal(await s.installs.offer('claude'), true);
  assert.deepEqual(opened, ['claude'], "a new Claude Code conversation, whose page signs in where it is needed");
  let then = 0;
  assert.equal(await s.installs.offer('claude', { then: () => { then++; } }), true);
  assert.deepEqual([then, s.fake.shown.length, opened.length], [1, 1, 1], 'found at once: no dialog, `then` runs, nothing opens');
});

test("an install command that ended with an exit code other than 0 says so, with its terminal and the steps by hand; How to Install opens the agent's section", async () => {
  const s = setUp({ install: async () => ({ how: 'ended', code: 7 }) });
  s.fake.answers.push('Install Codex', 'How to Install');
  assert.equal(await s.installs.offer('codex'), false);
  const failed = s.fake.shown[1];
  assert.equal(failed.message, 'The install command did not finish (exit code 7).');
  assert.equal(failed.options.detail, `Its output is in the Install Codex terminal.\n\nRun this command in a terminal to install it:\n\n${STEPS.codex.posix}\n\nThen choose "Installed, Check Again".\n\n`
    + 'Or install its VS Code extension (openai.chatgpt), which comes with Codex.');
  assert.deepEqual(failed.buttons, ['Installed, Check Again', 'Copy Install Command', 'How to Install'], 'no second Install');
  assert.deepEqual(s.fake.opened, [`${GUIDE}#codex`]);
  const agy = setUp({ install: async () => ({ how: 'ended', code: 1 }) });
  agy.fake.answers.push('Install Antigravity CLI', undefined);
  await agy.installs.offer('antigravity');
  assert.doesNotMatch(agy.fake.shown[1].options.detail, /extension/, 'Antigravity has no extension of its own to name');
});

test('an install command that ended well, or whose end is not known, with the program still not found, says VS Code may need a restart', async () => {
  for (const r of [{ how: 'ended', code: 0 }, { how: 'waited', code: null }, { how: 'closed', code: 1 }, { how: 'ended', code: null }]) {
    const s = setUp({ install: async () => r });
    s.fake.answers.push('Install Claude Code', 'How to Install');
    assert.equal(await s.installs.offer('claude'), false, JSON.stringify(r));
    const still = s.fake.shown[1];
    assert.equal(still.message, 'Claude Code is still not found.', JSON.stringify(r));
    assert.equal(still.options.detail, `If you installed it just now, VS Code may need a restart to find it.\nRun this command in a terminal to install it:\n\n${STEPS.claude.posix}\n\nThen choose "Installed, Check Again".\n\n`
      + 'Or install its VS Code extension (anthropic.claude-code), which comes with Claude Code.');
    assert.deepEqual(still.buttons, ['Installed, Check Again', 'Copy Install Command', 'How to Install']);
    assert.deepEqual(s.fake.opened, [STILL_DOC]);
  }
  const stopped = setUp({ install: async () => ({ how: 'stopped', code: null }) });
  stopped.fake.answers.push('Install Codex');
  assert.equal(await stopped.installs.offer('codex'), false);
  assert.equal(stopped.fake.shown.length, 1, 'Cancel on the notification ends it with no second dialog');
});

test("Install's command is found by a look while it runs, as the terminal asks when its shell says nothing of the end", async () => {
  let s;
  s = setUp({ install: async (o) => { assert.equal(await o.found(), false); s.here.add('codex'); assert.equal(await o.found(), true); return { how: 'found', code: null }; } });
  s.fake.answers.push('Install Codex');
  assert.equal(await s.installs.offer('codex', { then: () => {} }), true);
});

test('Install an Agent lists the four agents with whether each is installed, a missing one with Install, and offers the one picked', async () => {
  let s;
  s = setUp({ install: async (o) => { s.here.add(o.engine); return { how: 'ended', code: 0 }; }, openNew: async () => {} });
  s.here.add('claude');
  const picks = [];
  s.fake.vscode.ThemeIcon = class { constructor(id) { this.id = id; } };
  s.fake.vscode.window.showInformationMessage = async (m) => { picks.push(m); };
  s.fake.vscode.window.createQuickPick = () => {
    const h = { accept: [], hid: [], button: [], items: [], selectedItems: [], activeItems: [], shown: false,
      onDidAccept: (fn) => h.accept.push(fn), onDidHide: (fn) => h.hid.push(fn), onDidTriggerItemButton: (fn) => h.button.push(fn),
      show() { h.shown = true; }, hide() { for (const f of h.hid) f(); }, dispose() {} };
    picks.push(h);
    return h;
  };
  const going = s.installs.choose();
  const qp = picks[0];
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(qp.title, 'Install an Agent');
  assert.deepEqual(qp.items.map((i) => [i.label, i.description, i.buttons.map((b) => b.tooltip)]), [['Claude Code', 'Installed', []], ['Codex', 'Not installed', ['Install Codex']],
    ['Antigravity', 'Not installed', ['Install Antigravity CLI']], ['OpenCode', 'Not installed', ['Install OpenCode']]]);
  s.fake.answers.push('Install Codex');
  for (const f of qp.button) f({ item: qp.items[1] });
  assert.equal(await going, true);
  assert.equal(s.fake.shown[0].message, 'Codex is not installed.', "the item's Install offers it");
  const again = s.installs.choose();
  await new Promise((r) => setTimeout(r, 0));
  picks[picks.length - 1].selectedItems = [picks[picks.length - 1].items[0]];
  for (const f of picks[picks.length - 1].accept) f();
  assert.equal(await again, true);
  assert.equal(picks.map(unstamped).includes('Claude Code is installed.'), true, 'an installed one says so');
  assert.equal(STAMP.test(picks.find((m) => unstamped(m) === 'Claude Code is installed.') || ''), true, 'and that notification starts with its time');
});

test("a notice that an agent is not installed has Install, which offers it", async () => {
  const s = setUp();
  const errors = [];
  s.fake.vscode.window.showErrorMessage = async (text, ...buttons) => { errors.push({ text, buttons }); return buttons[0]; };
  s.fake.answers.push(undefined);
  assert.equal(await s.installs.tell('codex', 'Codex is not installed: no codex program.'), false);
  assert.deepEqual(errors.map((e) => ({ ...e, text: unstamped(e.text) })), [{ text: 'Codex is not installed: no codex program.', buttons: ['Install Codex'] }]);
  assert.equal(STAMP.test(errors[0].text), true, 'the notice starts with its time');
  assert.equal(s.fake.shown[0].message, 'Codex is not installed.');
  assert.equal(await s.installs.tell('nobody', 'x'), false, 'no notice for an agent the window does not start');
});

test('nothing is looked for until the session list first draws the icons; an engine not loaded then is looked for once the host changes', async () => {
  const loaded = ['claude'];
  const asked = [];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const installs = createAgentInstall({ vscode: fakeVscode().vscode, engines: () => loaded.map((id) => ({ id })), programHere: async (e) => { asked.push(e.id); return false; } });
  installs.lookAgain();
  installs.hostChanged();
  await tick();
  assert.deepEqual(asked, [], 'a setting changed or the host changed before the first look looks for nothing');
  installs.lookOnce();
  await tick();
  assert.deepEqual([installs.missing('claude'), installs.missing('codex'), asked], [true, false, ['claude']], 'the first look: Codex had not loaded');
  installs.lookOnce();
  await tick();
  assert.deepEqual(asked, ['claude'], 'once');
  loaded.push('codex');
  installs.hostChanged();
  await tick();
  assert.deepEqual([installs.missing('codex'), asked], [true, ['claude', 'codex']], 'the host changed: the engine that had not loaded is looked for');
  installs.hostChanged();
  await tick();
  assert.deepEqual(asked, ['claude', 'codex'], 'and not again once it has');
  installs.lookAgain();
  await tick();
  assert.equal(asked.length, 4, 'a setting changed since looks at every agent again');
});

test('a look at one agent before a new conversation is not the first look: the session list drawing the icons still looks at every agent', async () => {
  const asked = [];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const installs = createAgentInstall({ vscode: fakeVscode().vscode, engines: () => ['claude', 'codex', 'antigravity', 'opencode'].map((id) => ({ id })),
    programHere: async (e) => { asked.push(e.id); return e.id === 'claude'; } });
  assert.equal(await installs.ready('claude'), true);
  assert.deepEqual(asked, ['claude']);
  installs.lookOnce();
  await tick();
  assert.deepEqual(asked, ['claude', 'claude', 'codex', 'antigravity', 'opencode'], 'every agent is looked for');
  assert.equal(installs.missing('antigravity'), true, 'so an agent never started here is drawn grey too');
});

/* An engine whose program is looked for in the conversation host (src/agent-host/remote.js program), where the answer
   waits for a host that is still starting: each look not answered at once is held in `held` until the step answers
   it with answer(false), while `named` (a channel that names a program) answers at once. */
function slowHost() {
  const held = [];
  const state = { named: false };
  const fake = fakeVscode();
  const installs = createAgentInstall({ vscode: fake.vscode, engines: () => [{ id: 'claude' }], platform: 'linux',
    programHere: () => (state.named ? Promise.resolve(true) : new Promise((r) => held.push(r))) });
  return { installs, fake, state, answer: (v) => { for (const r of held.splice(0)) r(v); } };
}

test('a new conversation started while an earlier look still waits for its answer looks again: a channel named since is found and no dialog asks', async () => {
  const s = slowHost();
  const first = s.installs.look(['claude']);
  s.state.named = true;
  const going = s.installs.ready('claude');
  s.answer(false);
  await first;
  assert.equal(await going, true, 'the conversation goes on');
  assert.equal(s.fake.shown.length, 0, 'with no dialog saying Claude Code is not installed');
  assert.equal(s.installs.missing('claude'), false);
});

test('a look started later is the one that counts: the answer of an earlier one that comes after it changes nothing', async () => {
  const s = slowHost();
  const first = s.installs.look(['claude']);
  s.state.named = true;
  const second = s.installs.look(['claude']);
  s.answer(false);
  await Promise.all([first, second]);
  assert.equal(s.installs.missing('claude'), false, 'the earlier look, answered last, does not draw the agent grey');
  s.state.named = false;
  const third = s.installs.look(['claude']);
  s.answer(false);
  await third;
  assert.equal(s.installs.missing('claude'), true, 'a look after the channel is gone finds no program');
});

test("the notification while the command runs is in the dialog's language", async () => {
  const titles = [];
  for (const language of ['en', 'zh-cn']) {
    const s = setUp({ language, install: async (o) => { titles.push(o.title); return { how: 'stopped', code: null }; } });
    s.fake.answers.push(language === 'en' ? 'Install Codex' : '安装 Codex');
    await s.installs.offer('codex');
  }
  assert.deepEqual(titles, ['Installing Codex in the Install Codex terminal…', '正在「Install Codex」终端里安装 Codex…']);
});
