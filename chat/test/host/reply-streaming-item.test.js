// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The item at the right of the status bar for agentTower.chat.replyStreaming (src/host/reply-streaming-item.js): it
 * shows how the chat pages draw a reply still being written, by, in, or as it arrives, by the short name each value's
 * description starts with on the Settings editor, in English or, while VS Code runs in Simplified Chinese, in Chinese;
 * a click lists the three, each with the first part of its description after its name, the one in effect marked and
 * under the cursor, and the one picked is written to the user
 * settings, the only ones VS Code reads an application setting from; its words follow the setting however it changes.
 * Hidden while the workspace is not trusted. Then, through extension.js: the item comes once the workspace is trusted,
 * nothing in the status bar runs Open any more, and a pick from the item reaches an open chat page at once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const NLS = JSON.parse(fs.readFileSync(path.join(REPO, 'package.nls.json'), 'utf8'));
const NLS_ZH = JSON.parse(fs.readFileSync(path.join(REPO, 'package.nls.zh-cn.json'), 'utf8'));
/* Read in each check that needs it, so that the others run while it is missing. */
const NLS_TW = new Proxy({}, { get: (_, k) => JSON.parse(fs.readFileSync(path.join(REPO, 'package.nls.zh-tw.json'), 'utf8'))[k] });
const KEY = 'agentTower.chat.replyStreaming';
const COMMAND = 'agentTower.chat.chooseReplyStreaming';
const MODES = ['paragraphs', 'lines', 'asItArrives'];
/* Required in each check, so that each one fails on its own while the module is missing. */
const load = () => require('../../src/host/reply-streaming-item');

/* Status bar items for a stand-in vscode: each made is kept in the list returned, with what was set on it. */
function statusBar(vscode) {
  const items = [];
  vscode.StatusBarAlignment = { Left: 1, Right: 2 };
  vscode.window.createStatusBarItem = (id, alignment, priority) => {
    const it = { id, alignment, priority, name: '', text: '', tooltip: '', command: undefined, accessibilityInformation: undefined, shown: false, disposed: false,
      show() { it.shown = true; }, hide() { it.shown = false; }, dispose() { it.disposed = true; it.shown = false; } };
    items.push(it);
    return it;
  };
  return items;
}
/* A stand-in window with a status bar, VS Code's interface in `language`, and the item made in it. */
function made(language = 'en', { trusted = true } = {}) {
  const { vscode, control } = fake.create();
  const items = statusBar(vscode);
  vscode.env.language = language;
  vscode.workspace.isTrusted = trusted;
  const log = [];
  const s = load().create(vscode, 'agentTower.chat', { name: 'Agent Tower', log: (l) => log.push(l) });
  return { vscode, control, items, item: items[0], s, log };
}
/* Opens the item's list, picks the item `pick` finds in it (none closes the list), and gives what choose() resolved to
   and the list as it was shown. */
async function pickFrom(s, control, pick) {
  const was = control.state.quickPick;
  const done = s.choose();
  const qp = control.state.quickPick;
  assert.ok(qp && qp !== was && qp.shown, 'a click opens a list');
  const shown = { title: qp.title, placeholder: qp.placeholder, items: qp.items.map((i) => ({ ...i })), active: qp.activeItems.map((i) => i.mode) };
  qp.answer(pick);
  const got = await done;
  assert.ok(qp.disposed, 'the list is disposed once answered');
  return { got, shown };
}

test('the item shows the way in effect at the right of the status bar, by the Settings editor\'s short name, and runs the list', () => {
  const { control, items, item } = made('en');
  assert.equal(items.length, 1, 'one item');
  assert.deepEqual([item.id, item.alignment, item.priority, item.name, item.command], [KEY, 2, 0, 'Agent Tower Reply Streaming', COMMAND],
    'where the item that opened the chat was, with its own id and name');
  assert.deepEqual([item.text, item.shown], ['$(quote) Replies: By paragraphs', true], 'by paragraphs, the default');
  assert.equal(item.tooltip, ['Reply streaming: By paragraphs', NLS[`${KEY}.description`], `Click to choose another. The setting is ${KEY}.`].join('\n'));
  assert.deepEqual(item.accessibilityInformation, { label: 'Reply streaming: By paragraphs. Click to choose another.' });
  for (const [value, words] of [['lines', 'By lines'], ['asItArrives', 'As it arrives'], ['paragraphs', 'By paragraphs'], ['sideways', 'By paragraphs'], [undefined, 'By paragraphs']]) {
    control.setConfig(KEY, value);
    assert.equal(item.text, `$(quote) Replies: ${words}`, `the words follow the setting: ${value}`);
    assert.equal(item.tooltip.split('\n')[0], `Reply streaming: ${words}`);
  }
  control.setConfig('agentTower.chat.replyImages', false);
  assert.equal(item.text, '$(quote) Replies: By paragraphs', 'another setting changes nothing');
});

test('in Chinese while VS Code runs in Simplified Chinese', async () => {
  for (const language of ['zh-cn', 'zh-CN', 'zh-hans']) {
    const { control, item, s } = made(language);
    assert.deepEqual([item.name, item.text], ['Agent Tower 回复出字方式', '$(quote) 回复：按段'], language);
    assert.equal(item.tooltip, ['回复出字方式：按段', NLS_ZH[`${KEY}.description`], `点击换一种。设置项是 ${KEY}。`].join('\n'));
    assert.deepEqual(item.accessibilityInformation, { label: '回复出字方式：按段。点击换一种。' });
    control.setConfig(KEY, 'lines');
    assert.equal(item.text, '$(quote) 回复：按行');
    control.setConfig(KEY, 'asItArrives');
    assert.equal(item.text, '$(quote) 回复：逐字');
    const { shown } = await pickFrom(s, control, () => undefined);
    assert.deepEqual([shown.title, shown.placeholder], ['回复出字方式', '对话页上正在写的回复怎么显示']);
    assert.deepEqual(shown.items.map((i) => [i.label, i.description, i.detail]), [
      ['按段', '', '和 Claude Code 面板一样：第一段边写边显示'], ['按行', '', '一行写完才显示，一行写了 1 秒还没写完就先显示已写的部分'], ['逐字', '$(check) 当前', '回复每来一段就显示一段']]);
  }
  for (const language of ['en', 'ja', 'ko', '']) assert.equal(made(language).item.text, '$(quote) Replies: By paragraphs', `English otherwise: ${language}`);
});

test('in Traditional Chinese while VS Code runs in Traditional Chinese', async () => {
  for (const language of ['zh-tw', 'zh-TW', 'zh-hk', 'zh-hant']) {
    const { control, item, s } = made(language);
    assert.deepEqual([item.name, item.text], ['Agent Tower 回覆顯示方式', '$(quote) 回覆：按段'], language);
    assert.equal(item.tooltip, ['回覆顯示方式：按段', NLS_TW[`${KEY}.description`], `點擊換一種。設定項目是 ${KEY}。`].join('\n'));
    assert.deepEqual(item.accessibilityInformation, { label: '回覆顯示方式：按段。點擊換一種。' });
    control.setConfig(KEY, 'asItArrives');
    assert.equal(item.text, '$(quote) 回覆：逐字');
    const { shown } = await pickFrom(s, control, () => undefined);
    assert.deepEqual([shown.title, shown.placeholder], ['回覆顯示方式', '對話頁上正在寫的回覆怎麼顯示']);
    assert.deepEqual(shown.items.map((i) => [i.label, i.description]), [['按段', ''], ['按行', ''], ['逐字', '$(check) 目前']]);
  }
});

test('a click lists the three ways, the one in effect marked and under the cursor; the one picked goes to the user settings', async () => {
  const { control, item, s, log } = made('en');
  const first = await pickFrom(s, control, (list) => list.find((i) => i.mode === 'lines'));
  assert.deepEqual([first.shown.title, first.shown.placeholder], ['Reply streaming', 'How the chat pages draw a reply being written']);
  assert.deepEqual(first.shown.items.map((i) => [i.mode, i.label, i.description, i.detail]), [
    ['paragraphs', 'By paragraphs', '$(check) current', 'As in the Claude Code panel: the first paragraph appears as it streams'],
    ['lines', 'By lines', '', 'A line appears once it ends, or after a second if it is still being written'],
    ['asItArrives', 'As it arrives', '', 'Text appears as soon as the agent sends it']], 'each with the first part of its description');
  assert.deepEqual(first.shown.active, ['paragraphs'], 'the cursor starts on the one in effect');
  assert.equal(first.got, 'lines');
  assert.deepEqual(control.state.configWrites, [[KEY, 'lines', 1]], 'written to the user settings (ConfigurationTarget.Global)');
  assert.equal(item.text, '$(quote) Replies: By lines', 'and the item says so');
  assert.ok(log.includes(`${KEY}: lines, chosen from the status bar`));

  const again = await pickFrom(s, control, (list) => list.find((i) => i.mode === 'lines'));
  assert.deepEqual([again.shown.active, again.shown.items.map((i) => i.description)], [['lines'], ['', '$(check) current', '']], 'now by lines is the one marked');
  assert.deepEqual([again.got, control.state.configWrites.length], ['', 1], 'picking the one in effect writes nothing');
  const closed = await pickFrom(s, control, () => undefined);
  assert.deepEqual([closed.got, control.state.configWrites.length, item.text], ['', 1, '$(quote) Replies: By lines'], 'closing the list writes nothing');
  const third = await pickFrom(s, control, (list) => list.find((i) => i.mode === 'asItArrives'));
  assert.deepEqual([third.got, control.state.configWrites[1], item.text], ['asItArrives', [KEY, 'asItArrives', 1], '$(quote) Replies: As it arrives']);
});

test('the short names are where each value\'s description starts on the Settings editor, in both languages', () => {
  const { MODES: modes, wordsOf, modeOf } = load();
  const p = PKG.contributes.configuration.properties[KEY];
  assert.deepEqual([modes, p.enum, p.default, p.scope], [MODES, MODES, 'paragraphs', 'application'], 'the setting\'s values, its default, and a user setting');
  for (const [lang, nls] of [['en', NLS], ['zh-cn', NLS_ZH]]) {
    for (const m of MODES) assert.ok(nls[`${KEY}.${m}`].startsWith(wordsOf(lang).short[m]), `${lang} ${m}: "${wordsOf(lang).short[m]}" starts "${nls[`${KEY}.${m}`]}"`);
  }
  assert.deepEqual(MODES.map((m) => wordsOf('en').short[m]), ['By paragraphs', 'By lines', 'As it arrives']);
  for (const [lang, nls] of [['en', NLS], ['zh-cn', NLS_ZH]]) {
    for (const m of MODES) {
      const { short, detail } = { short: wordsOf(lang).short[m], detail: wordsOf(lang).detail[m] };
      const rest = nls[`${KEY}.${m}`].slice(short.length).replace(/^[,:，：]\s*/, '');
      const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
      assert.ok(rest.startsWith(lower(detail)), `${lang} ${m}: the list's "${detail}" is where "${nls[`${KEY}.${m}`]}" goes on after its name`);
      assert.ok(!detail.startsWith(short), `${lang} ${m}: not the name again`);
    }
  }
  assert.deepEqual(MODES.map((m) => wordsOf('zh-cn').short[m]), ['按段', '按行', '逐字']);
  assert.deepEqual([...MODES, 'sideways', undefined, null, 3].map(modeOf), [...MODES, 'paragraphs', 'paragraphs', 'paragraphs', 'paragraphs'], 'anything else is drawn by paragraphs, as the pages do');
});

test('hidden while the workspace is not trusted, shown once it is', () => {
  const { control, item } = made('en', { trusted: false });
  assert.deepEqual([item.text, item.shown], ['$(quote) Replies: By paragraphs', false]);
  control.setConfig(KEY, 'lines');
  assert.equal(item.shown, false, 'a change of the setting does not show it');
  control.grantTrust();
  assert.deepEqual([item.text, item.shown], ['$(quote) Replies: By lines', true]);
});

test('a write the settings refuse is said, and the item keeps the way in effect', async () => {
  const { vscode, control, item, s, log } = made('en');
  const real = vscode.workspace.getConfiguration;
  vscode.workspace.getConfiguration = (section) => ({ ...real(section), update: async () => { throw new Error('Unable to write into user settings.'); } });
  const { got } = await pickFrom(s, control, (list) => list.find((i) => i.mode === 'lines'));
  assert.deepEqual([got, item.text], ['', '$(quote) Replies: By paragraphs']);
  assert.deepEqual(control.state.said.map((m) => [m.kind, m.message]), [['error', 'Agent Tower could not save the reply streaming setting: Unable to write into user settings.']]);
  assert.ok(log.includes(`${KEY} could not be set to lines: Unable to write into user settings.`));
});

test('without a status bar the list still works, and dispose() takes the item away', async () => {
  const { vscode, control } = fake.create();
  const s = load().create(vscode, 'agentTower.chat', { name: 'Agent Tower' });
  assert.equal(s.item, null);
  const { got } = await pickFrom(s, control, (list) => list.find((i) => i.mode === 'asItArrives'));
  assert.deepEqual([got, control.state.configWrites], ['asItArrives', [[KEY, 'asItArrives', 1]]]);
  const w = made('en');
  w.s.dispose();
  assert.deepEqual([w.item.disposed, w.item.shown], [true, false]);
  w.control.setConfig(KEY, 'lines');
  assert.equal(w.item.text, '$(quote) Replies: By paragraphs', 'no longer painted');
});

test('the command is in package.json, named in English and in Chinese, and left out of the Command Palette: a click on the status bar item runs it', () => {
  const c = PKG.contributes;
  assert.deepEqual(c.commands.find((x) => x.command === COMMAND), { command: COMMAND, title: `%${COMMAND}.title%`, category: 'Agent Tower' });
  assert.deepEqual([NLS[`${COMMAND}.title`], NLS_ZH[`${COMMAND}.title`]], ['Choose How Replies Stream', '选择回复出字方式']);
  assert.deepEqual(c.menus.commandPalette.filter((m) => m.command === COMMAND), [{ command: COMMAND, when: 'false' }]);
});

/* Through extension.js with the window tests' fake backend. */
const host = fake.create();
const hostItems = statusBar(host.vscode);
fake.install(host.vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-streaming-item-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is found, so no real Claude Code or Codex runs. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'na-streaming-item-path-'));
const extension = require('../../index');
test.after(() => extension.deactivate());
const context = {
  subscriptions: [],
  secrets: host.control.secrets,
  extensionPath: ROOT,
  extensionUri: host.vscode.Uri.file(ROOT),
  globalStorageUri: host.vscode.Uri.file(path.join(HOME, 'storage')),
  extension: { packageJSON: { version: '0.0.1' } },
};
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await settle(); } };

test('through extension.js: the item comes with trust, nothing in the status bar opens the chat, and a pick reaches an open page at once', async () => {
  const { vscode, control } = host;
  vscode.workspace.isTrusted = false;
  const api = extension.activate(context);
  await settle(100);
  assert.deepEqual(hostItems.map((i) => i.id), [], 'no status bar item before the workspace is trusted');
  control.grantTrust();
  assert.ok(await until(() => 'registered' in api.test), 'the chat pages start once it is trusted');
  await api.test.registered;
  const item = hostItems.find((i) => i.id === KEY);
  assert.ok(item, 'the item is made');
  assert.deepEqual([item.text, item.command, item.alignment, item.priority, item.shown], ['$(quote) Replies: By paragraphs', COMMAND, 2, 0, true]);
  assert.deepEqual(hostItems.filter((i) => i.command === 'agentTower.chat.openLastConversation' || i.id === 'agentTower.chat.open'), [], 'no item opens the chat');
  assert.equal(typeof control.state.handlers[COMMAND], 'function', 'its command is registered');

  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  const composer = () => panel.webview.posted.filter((m) => m.type === 'composer').pop();
  assert.ok(await until(() => composer()), 'the page is sent the message box settings');
  assert.equal(composer().replyStreaming, 'paragraphs');

  const writes = control.state.configWrites.length;
  const done = control.state.handlers[item.command]();
  const qp = control.state.quickPick;
  assert.deepEqual([qp.items.map((i) => i.label), qp.activeItems.map((i) => i.mode)], [['By paragraphs', 'By lines', 'As it arrives'], ['paragraphs']]);
  qp.answer((list) => list.find((i) => i.mode === 'lines'));
  await done;
  assert.deepEqual(control.state.configWrites.slice(writes), [[KEY, 'lines', vscode.ConfigurationTarget.Global]]);
  assert.equal(item.text, '$(quote) Replies: By lines');
  assert.ok(await until(() => composer().replyStreaming === 'lines'), 'the page is told at once');

  control.setConfig(KEY, 'asItArrives');
  assert.equal(item.text, '$(quote) Replies: As it arrives', 'a change in the Settings editor shows on the item');
  assert.ok(await until(() => composer().replyStreaming === 'asItArrives'));
});
