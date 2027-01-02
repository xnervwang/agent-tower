// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The item at the right of the status bar for agentTower.chat.replyStreaming: how the chat pages draw a reply that is
 * still being written. It names the way in effect by the words its description starts with on the Settings editor
 * (package.nls.json, or package.nls.zh-cn.json or package.nls.zh-tw.json while VS Code runs in Simplified or
 * Traditional Chinese), and a click lists the three
 * ways, each with the first part of its description after its name (TEXT detail), the whole of which does not fit on
 * a row of the list, the one in effect marked and under the cursor. The one picked is written to the user
 * settings: the setting's scope is application, which VS Code reads from the user settings alone, so a workspace's
 * settings cannot hold a value that would outweigh it. The chat pages take the change from the next piece of a reply on
 * (chat/index.js composerSettings), and the item's words follow the setting however it is changed. Hidden while the
 * workspace is not trusted, when the chat pages do not run.
 *
 *   create(vscode, prefix, { name, log })  { item, choose(), paint(), dispose() }; `item` is null where the API has no
 *                                           status bar. choose() resolves to the way picked, or '' when the list was
 *                                           closed, the way in effect was picked, or the write failed (which is said,
 *                                           with its time, src/notice-time.js).
 *   modeOf(value)                          the way a value of the setting draws: one of MODES, paragraphs for any other
 *   wordsOf(lang)                          the item's words in `lang`, 'en', 'zh-cn' or 'zh-tw'
 */
const { language } = require('../../../src/conversations-text');
const noticeTime = require('../../../src/notice-time');

const KEY = 'replyStreaming';
const COMMAND = 'chooseReplyStreaming';
/* The setting's values in the order its enum gives them, the default first. */
const MODES = Object.freeze(['paragraphs', 'lines', 'asItArrives']);
/* A quotation mark: the words of a reply. The Conversations entry beside it has the speech bubbles. */
const ICON = '$(quote)';
/* Where the item that opened the chat stood, as the Claude Code panel's ✻ Claude Code stands. */
const PRIORITY = 0;
/* The descriptions on the Settings editor; English for a key the Chinese file lacks. */
const NLS = { en: require('../../../package.nls.json'), 'zh-cn': require('../../../package.nls.zh-cn.json'),
  'zh-tw': require('../../../package.nls.zh-tw.json') };

const TEXT = {
  en: {
    short: { paragraphs: 'By paragraphs', lines: 'By lines', asItArrives: 'As it arrives' },
    /* Each a piece of the description on the Settings editor, from after the short name. */
    detail: {
      paragraphs: 'As in the Claude Code panel: the first paragraph appears as it streams',
      lines: 'A line appears once it ends, or after a second if it is still being written',
      asItArrives: 'Text appears as soon as the agent sends it',
    },
    name: (product) => `${product} Reply Streaming`,
    /* The item's own words, the way in effect after what it is the way of, as VS Code's own Spaces: 4 says it: the way's
       name alone, By paragraphs beside the token mode's All, does not say what it governs. */
    item: (short) => `Replies: ${short}`,
    head: (short) => `Reply streaming: ${short}`,
    click: (setting) => `Click to choose another. The setting is ${setting}.`,
    label: (short) => `Reply streaming: ${short}. Click to choose another.`,
    title: 'Reply streaming',
    placeholder: 'How the chat pages draw a reply being written',
    current: 'current',
    failed: (product, why) => `${product} could not save the reply streaming setting: ${why}`,
  },
  'zh-cn': {
    short: { paragraphs: '按段', lines: '按行', asItArrives: '逐字' },
    detail: {
      paragraphs: '和 Claude Code 面板一样：第一段边写边显示',
      lines: '一行写完才显示，一行写了 1 秒还没写完就先显示已写的部分',
      asItArrives: '回复每来一段就显示一段',
    },
    name: (product) => `${product} 回复出字方式`,
    item: (short) => `回复：${short}`,
    head: (short) => `回复出字方式：${short}`,
    click: (setting) => `点击换一种。设置项是 ${setting}。`,
    label: (short) => `回复出字方式：${short}。点击换一种。`,
    title: '回复出字方式',
    placeholder: '对话页上正在写的回复怎么显示',
    current: '当前',
    failed: (product, why) => `${product} 没能保存回复出字方式的设置：${why}`,
  },
  'zh-tw': {
    short: { paragraphs: '按段', lines: '按行', asItArrives: '逐字' },
    detail: {
      paragraphs: '和 Claude Code 面板一樣：第一段邊寫邊顯示',
      lines: '一行寫完才顯示，一行寫了 1 秒還沒寫完就先顯示已寫的部分',
      asItArrives: '回覆每來一段就顯示一段',
    },
    name: (product) => `${product} 回覆顯示方式`,
    item: (short) => `回覆：${short}`,
    head: (short) => `回覆顯示方式：${short}`,
    click: (setting) => `點擊換一種。設定項目是 ${setting}。`,
    label: (short) => `回覆顯示方式：${short}。點擊換一種。`,
    title: '回覆顯示方式',
    placeholder: '對話頁上正在寫的回覆怎麼顯示',
    current: '目前',
    failed: (product, why) => `${product} 沒能儲存回覆顯示方式的設定：${why}`,
  },
};

const wordsOf = (lang) => TEXT[lang] || TEXT.en;
/* As the chat pages read it (src/ui/chat-panel.js postComposer). */
const modeOf = (value) => (MODES.includes(value) ? value : MODES[0]);

function create(vscode, prefix, { name = '', log = () => {} } = {}) {
  const setting = `${prefix}.${KEY}`;
  const config = () => vscode.workspace.getConfiguration(prefix);
  const lang = () => language(vscode.env && vscode.env.language);
  const described = (key) => (NLS[lang()] || NLS.en)[key] || NLS.en[key] || '';
  const now = () => modeOf(config().get(KEY));
  const subs = [];
  let item = null;
  let closed = false;

  function paint() {
    if (!item || closed) return;
    const t = wordsOf(lang());
    const short = t.short[now()];
    item.text = `${ICON} ${t.item(short)}`;
    item.tooltip = [t.head(short), described(`${setting}.description`), t.click(setting)].join('\n');
    item.accessibilityInformation = { label: t.label(short) };
    if (vscode.workspace.isTrusted !== false) item.show(); else item.hide();
  }

  if (typeof vscode.window.createStatusBarItem === 'function') {
    item = vscode.window.createStatusBarItem(setting, vscode.StatusBarAlignment ? vscode.StatusBarAlignment.Right : 2, PRIORITY);
    item.name = wordsOf(lang()).name(name);
    item.command = `${prefix}.${COMMAND}`;
  }
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(setting)) paint(); }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(paint));
  paint();

  async function choose() {
    const t = wordsOf(lang());
    const was = now();
    const items = MODES.map((m) => ({ label: t.short[m], description: m === was ? `$(check) ${t.current}` : '', detail: t.detail[m], mode: m }));
    const qp = vscode.window.createQuickPick();
    qp.title = t.title;
    qp.placeholder = t.placeholder;
    qp.items = items;
    qp.activeItems = items.filter((i) => i.mode === was);
    const picked = await new Promise((resolve) => {
      qp.onDidAccept(() => { resolve(qp.selectedItems[0] || qp.activeItems[0]); qp.hide(); });
      qp.onDidHide(() => resolve(undefined));
      qp.show();
    });
    qp.dispose();
    const mode = picked ? picked.mode : '';
    if (!mode || mode === was) return '';
    try {
      await config().update(KEY, mode, vscode.ConfigurationTarget.Global);
    } catch (e) {
      const why = (e && e.message) || String(e);
      log(`${setting} could not be set to ${mode}: ${why}`);
      Promise.resolve(noticeTime.error(vscode, t.failed(name, why))).catch(() => {});
      return '';
    }
    log(`${setting}: ${mode}, chosen from the status bar`);
    paint();
    return mode;
  }

  return {
    item, choose, paint,
    dispose() {
      closed = true;
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      if (item) { try { item.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { create, modeOf, wordsOf, MODES, KEY, COMMAND, ICON, PRIORITY };
