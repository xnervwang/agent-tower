// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/agent-install.js: which agents' programs are missing, which the New bar draws grey, and the dialog that a new
 * conversation of a missing agent brings up: the agent is not installed, its install command, and Installed, Check
 * Again, which goes on once the program is found and says it is still not found otherwise. Nothing is said missing
 * while the conversation host is stopped, nor for an engine that did not load.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAgentInstall, STEPS, stepOf, wordsOf } = require('../../src/host/agent-install');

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

/* Engines whose programs are there while `here` has their id. */
function setUp({ language, engines = ['claude', 'codex', 'antigravity', 'opencode'], download = null } = {}) {
  const here = new Set();
  const fake = fakeVscode({ language });
  let stopped = false;
  const asked = [];
  const installs = createAgentInstall({ vscode: fake.vscode, engines: () => engines.map((id) => ({ id })), stopped: () => stopped,
    programHere: async (e) => here.has(e.id), download, platform: 'linux', onAsked: (e) => asked.push(e) });
  let changes = 0;
  installs.onDidChange(() => changes++);
  return { installs, here, fake, asked, changes: () => changes, stop: (v) => { stopped = v; } };
}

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
  assert.equal(d.options.detail, `Run this in a terminal to install it, then choose Installed, Check Again:\n\n${STEPS.codex.posix}`);
  assert.deepEqual(d.buttons, ['Installed, Check Again', 'Copy Install Command', 'Open Install Page']);
  assert.deepEqual(s.asked, ['codex'], 'the window notes that Codex was asked for');
  await s.installs.ready('codex');
  assert.equal(s.fake.shown.length, 2, 'each new conversation asks again');
});

test('Installed, Check Again goes on once the program is found, which takes the grey off; still none, it says so and starts nothing', async () => {
  const s = setUp();
  await s.installs.look();
  const before = s.changes();
  s.fake.answers.push(() => { s.here.add('antigravity'); return 'Installed, Check Again'; });
  assert.equal(await s.installs.ready('antigravity'), true, 'found: the conversation goes on');
  assert.equal(s.installs.missing('antigravity'), false);
  assert.equal(s.changes(), before + 1, 'and the New bar is told');
  s.fake.answers.push('Installed, Check Again', undefined);
  assert.equal(await s.installs.ready('claude'), false);
  const [, again] = s.fake.shown.slice(-2);
  assert.equal(again.message, 'Claude Code is still not found.');
  assert.equal(again.options.detail, `If you installed it just now, VS Code may need a restart to find it.\nRun this in a terminal to install it, then choose Installed, Check Again:\n\n${STEPS.claude.posix}`);
  assert.deepEqual(again.buttons, ['Installed, Check Again', 'Copy Install Command', 'Open Install Page'], 'with the same buttons');
  assert.equal(s.installs.missing('claude'), true);
});

test('the dialog copies the command or opens the install page, and starts nothing', async () => {
  const s = setUp();
  s.fake.answers.push('Copy Install Command', 'Open Install Page');
  assert.equal(await s.installs.ready('claude'), false);
  assert.equal(await s.installs.ready('opencode'), false);
  assert.deepEqual(s.fake.copied, [STEPS.claude.posix]);
  assert.deepEqual(s.fake.opened, [STEPS.opencode.page]);
});

test("OpenCode's dialog offers Agent Tower's own download where there is one, and goes on once it is in place", async () => {
  let ran = 0;
  let s;
  const download = { available: () => true, run: async () => { ran++; s.here.add('opencode'); return true; } };
  s = setUp({ download });
  s.fake.answers.push('Download OpenCode');
  assert.equal(await s.installs.ready('opencode'), true);
  const [d] = s.fake.shown;
  assert.deepEqual(d.buttons, ['Download OpenCode', 'Installed, Check Again', 'Copy Install Command', 'Open Install Page']);
  assert.equal(d.options.detail, `Choose Download OpenCode to have Agent Tower download it, or run this in a terminal to install it, then choose Installed, Check Again:\n\n${STEPS.opencode.posix}`);
  assert.equal(ran, 1);
  s.here.delete('opencode');
  await s.installs.ready('codex');
  assert.equal(s.fake.shown[1].buttons.includes('Download OpenCode'), false, 'only for OpenCode');
  const none = setUp({ download: { available: () => false, run: async () => true } });
  await none.installs.ready('opencode');
  assert.deepEqual(none.fake.shown[0].buttons, ['Installed, Check Again', 'Copy Install Command', 'Open Install Page'], 'none where no download is published');
});

test('in Simplified Chinese the dialog is in Chinese', async () => {
  const s = setUp({ language: 'zh-cn' });
  s.fake.answers.push('装好了，重新检测', undefined);
  assert.equal(await s.installs.ready('codex'), false);
  const [first, again] = s.fake.shown;
  assert.equal(first.message, 'Codex 没有安装。');
  assert.equal(first.options.detail, `在终端里运行下面这条命令安装，装好后点「装好了，重新检测」：\n\n${STEPS.codex.posix}`);
  assert.deepEqual(first.buttons, ['装好了，重新检测', '复制安装命令', '打开安装页']);
  assert.equal(again.message, '还是没找到 Codex。');
  assert.deepEqual(Object.keys(wordsOf('zh-cn')), Object.keys(wordsOf('en')), 'every English entry has its Chinese one');
});

test("each agent's install command for its system, and its install page", () => {
  assert.deepEqual(Object.keys(STEPS), ['claude', 'codex', 'antigravity', 'opencode']);
  for (const [engine, s] of Object.entries(STEPS)) {
    assert.match(s.page, /^https:\/\//, `${engine}: an install page`);
    assert.equal(stepOf(engine, 'darwin').command, s.posix);
    assert.equal(stepOf(engine, 'linux').command, s.posix);
    assert.equal(stepOf(engine, 'win32').command, s.win32);
  }
  assert.deepEqual([stepOf('claude', 'win32').shell, stepOf('antigravity', 'win32').shell, stepOf('codex', 'win32').shell, stepOf('opencode', 'win32').shell, stepOf('claude', 'linux').shell],
    ['powershell', 'powershell', 'terminal', 'terminal', 'terminal'], 'a command that only PowerShell runs says so');
  assert.equal(stepOf('nobody'), null);
  const win = fakeVscode();
  const installs = createAgentInstall({ vscode: win.vscode, engines: () => [{ id: 'claude' }], programHere: async () => false, platform: 'win32' });
  return installs.ready('claude').then(() => {
    assert.equal(win.shown[0].options.detail, `Run this in PowerShell to install it, then choose Installed, Check Again:\n\n${STEPS.claude.win32}`);
  });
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
