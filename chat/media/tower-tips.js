// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The day's Agent Tower tip: one line about a feature that is easy to miss, followed by a link to the place in the
 * handbook that explains it. Every chat page draws it under the agent's wordmark on its empty page, in place of the line
 * the page has there (on a Claude Code page, in place of the Claude Code panel's tips), and the chat sidebar's home page
 * draws it over its message box. It stays there while Recent sessions lists the folder's latest conversations, which
 * then come under it. agentTower.chat.dailyTip turns it off.
 *
 * Which tip a day shows depends on the date alone, so that every page in every window shows the same one: the tips
 * whose feature is on come in turn, one a day by the local calendar, and start again once all have been shown. A tip
 * whose feature the user has turned off is left out of the turn (`skip`, which the host works out from the settings:
 * chat/src/host/tower-tip.js).
 *
 *   TIPS                   the tips in the order they come: { id, words: { en, zh, 'zh-tw' }, doc, needs }, `words` a
 *                          list of parts (words, and KEYS for a row of key caps), `doc` the handbook's file and the
 *                          heading's anchor (docs/<file>#<anchor>), `needs` the ids of the settings the host checks
 *   LINK                   the link's words in each language
 *   langOf(ui)             'zh-tw', 'zh' or 'en' for VS Code's display language `ui`
 *   dayOf(date)            the number of the local calendar day of `date`, counted from 1 January 1970
 *   pick(day, skip)        the tip of day `day`, leaving out the ids in `skip`; null when every tip is left out
 *   infoOf(value)          the host's word on the tip ({ on, lang, docs, skip, sent }, or its JSON), checked
 *   partsOf(tip, lang, mac)  the tip's parts in `lang`, the platform's names in its keys
 *   draw(p, tip, o)        writes the tip into the element `p`: { doc, lang, mac, docs, open }
 *   paint({ p, doc, info, now, mac, open })  draws the day's tip into `p` when the host says it is on and the user has
 *                          sent a message before; true if it drew one
 *   clear(p)               puts back the line `p` had before a tip took its place
 *
 * `open(href)` is called with the link's address when it is clicked; the page asks its host to open it.
 * No DOM of its own, so the tests can require it. The pages load it as window.TowerTips.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TowerTips = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The key that goes with a letter for an editor command: Cmd on a Mac, Ctrl elsewhere. */
  const CMD = Object.freeze({ cmd: true });
  const keys = (...names) => Object.freeze({ keys: Object.freeze(names) });
  const LANGS = Object.freeze(['en', 'zh', 'zh-tw']);
  const LINK = Object.freeze({ en: 'Learn more', zh: '了解更多', 'zh-tw': '了解更多' });
  /* The address the handbook's files are found under; the host gives the version's own (tower-tip.js docsOf). */
  const DOCS = /^https:\/\/github\.com\/xnervwang\/agent-tower\/blob\/[\w.-]+\/docs\/$/;

  const tip = (id, doc, needs, words) => Object.freeze({ id, doc, needs: Object.freeze(needs),
    words: Object.freeze(Object.fromEntries(LANGS.map((l) => [l, Object.freeze(words[l])]))) });
  const TIPS = Object.freeze([
    tip('supervisor', 'supervisor.md#make-a-conversation-a-supervisor', ['workPlan'], {
      en: ['One conversation can lead others: tick them in the Supervisor panel.'],
      zh: ['一个对话可以当主管带其他对话：在 Supervisor 面板里勾选它们。'],
      'zh-tw': ['一個對話可以當主管帶領其他對話：在 Supervisor 面板勾選它們。'] }),
    tip('find', 'chat.md#finding-your-way-in-a-conversation', [], {
      en: ['Press ', keys(CMD, 'F'), ' in a chat tab to find words in the conversation.'],
      zh: ['在对话标签页按 ', keys(CMD, 'F'), '，查找对话里的文字。'],
      'zh-tw': ['在對話分頁按 ', keys(CMD, 'F'), '，搜尋對話裡的文字。'] }),
    tip('answer', 'conversations-panel.md#answer-a-question', ['workPlan', 'conversationsView'], {
      en: ['Click a question in the Conversations panel to answer it in place.'],
      zh: ['点底部 Conversations 面板里的问题，就在 Answer 里直接回答。'],
      'zh-tw': ['點底部 Conversations 面板裡的問題，就在 Answer 裡直接回答。'] }),
    tip('groups', 'organize-conversations.md#group-conversations', [], {
      en: ['New Group in the Conversations sidebar makes groups of your own.'],
      zh: ['在 Conversations 侧栏点 New Group，按自己的方式给对话分组。'],
      'zh-tw': ['在 Conversations 側欄點 New Group，依自己的方式替對話分組。'] }),
    tip('focus', 'claude.md#focus-view', [], {
      en: ['Type /focus to fold the tool calls and read just the replies.'],
      zh: ['输入 /focus，把工具调用折叠起来，只看回复。'],
      'zh-tw': ['輸入 /focus，把工具呼叫摺疊起來，只看回覆。'] }),
    tip('scheduled', 'scheduled-tasks.md#turn-on-scheduled-tasks', ['scheduledTasks'], {
      en: ['A scheduled task sends a conversation your prompt on a schedule.'],
      zh: ['定时任务按你定的时间给对话发提示，比如每个工作日 9 点。'],
      'zh-tw': ['排程任務會依你設定的時間送提示給對話，例如每個工作日 9 點。'] }),
    tip('relay', 'supervisor.md#ask-a-supervisor-to-act', ['workPlan'], {
      en: ['A supervisor can pass your words on to the conversations it leads.'],
      zh: ['在主管的对话里说一声，它就把你的话转给它带的对话。'],
      'zh-tw': ['在主管的對話裡說一聲，它就把你的話轉給它帶領的對話。'] }),
    tip('bookmarks', 'chat.md#bookmarks', [], {
      en: ['Bookmark a reply to come back to it from the Bookmarks panel.'],
      zh: ['给回复加书签，之后从 Bookmarks 面板一点就回到那里。'],
      'zh-tw': ['替回覆加上書籤，之後從 Bookmarks 面板一點就回到那裡。'] }),
    tip('temporary', 'temporary-conversations.md#start-a-temporary-conversation', [], {
      en: ['Turn on the hourglass beside New for a conversation that isn\'t kept.'],
      zh: ['打开 New 旁边的沙漏，下一个对话就是临时的，关掉后自动删除。'],
      'zh-tw': ['開啟 New 旁邊的沙漏，下一個對話就是臨時對話，關閉後自動刪除。'] }),
    tip('resources', 'resources.md#what-deleting-a-conversation-removes', ['resources'], {
      en: ['Deleting a conversation offers to remove the files it made.'],
      zh: ['删除对话时，可以把它为干活建的文件和 worktree 一起清掉。'],
      'zh-tw': ['刪除對話時，可以把它為工作建立的檔案和 worktree 一併清除。'] }),
    tip('fork', 'organize-conversations.md#the-row-menu', [], {
      en: ['Right-click a conversation and choose Fork Conversation to copy it.'],
      zh: ['在对话的右键菜单里选 Fork Conversation，复制一份换条路试。'],
      'zh-tw': ['在對話的右鍵選單選 Fork Conversation，複製一份換個方向試。'] }),
    tip('to-decide', 'plan-bar.md#read-the-bar', ['workPlan', 'planBar'], {
      en: ['Click "to decide" on the plan bar to answer the plan\'s questions.'],
      zh: ['点输入框上方计划栏里的 to decide，回答计划里的问题。'],
      'zh-tw': ['點輸入框上方計畫列的 to decide，回答計畫裡的問題。'] }),
    tip('reopen', 'conversations.md#reopen-a-closed-conversation', ['reopenShortcut'], {
      en: ['Press ', keys(CMD, 'Shift', 'T'), ' to reopen the conversation tab you closed last.'],
      zh: ['按 ', keys(CMD, 'Shift', 'T'), ' 重新打开刚关掉的对话标签页。'],
      'zh-tw': ['按 ', keys(CMD, 'Shift', 'T'), ' 重新開啟剛關閉的對話分頁。'] }),
    tip('background', 'background.md#close-the-tab-or-the-window', ['runInBackground'], {
      en: ['Close a tab while a turn runs: it carries on in the background.'],
      zh: ['回合进行中关掉标签页也没关系，它在后台接着跑。'],
      'zh-tw': ['回合進行中關閉分頁也沒關係，它會在背景繼續執行。'] }),
    tip('steer-plan', 'work-plan.md#steer-the-plan', ['workPlan'], {
      en: ['Say "close 3" to close row 3 of the conversation\'s work plan.'],
      zh: ['用行号指挥工作计划，比如说「close 3」或「2.1 先不做」。'],
      'zh-tw': ['用行號指揮工作計畫，例如說「close 3」或「2.1 先不做」。'] }),
    tip('find-by-id', 'conversations.md#jump-to-a-conversation-by-title-or-id', [], {
      en: ['Find Conversation by Title or ID jumps to any conversation.'],
      zh: ['按标题或 ID 跳到任一对话：Find Conversation by Title or ID。'],
      'zh-tw': ['依標題或 ID 跳到任一對話：Find Conversation by Title or ID。'] }),
    tip('brief', 'conversations-panel.md#see-where-a-conversation-stands', ['workPlan', 'conversationBrief', 'conversationsView'], {
      en: ['Click a row in the Conversations panel to see where it stands.'],
      zh: ['点底部 Conversations 面板里的对话，看它做到哪一步了。'],
      'zh-tw': ['點底部 Conversations 面板裡的對話，看它做到哪一步了。'] }),
    tip('sidebar', 'chat.md#open-a-conversation-in-the-sidebar', [], {
      en: ['New in sidebar opens a conversation beside your editors.'],
      zh: ['点 New in sidebar，在侧栏开对话，和编辑器并排。'],
      'zh-tw': ['點 New in sidebar，在側欄開對話，和編輯器並排。'] }),
    tip('pin', 'organize-conversations.md#pin-a-conversation', [], {
      en: ['Pin a conversation to keep it from being archived on its own.'],
      zh: ['把对话 Pin 住，它就不会被自动归档或删除。'],
      'zh-tw': ['把對話 Pin 住，它就不會被自動封存或刪除。'] }),
    tip('messages', 'messages.md#how-a-message-arrives', ['workPlan'], {
      en: ['Conversations can message each other: ask one to tell another.'],
      zh: ['对话之间能互发消息：让一个对话去告诉另一个。'],
      'zh-tw': ['對話之間能互傳訊息：讓一個對話去告訴另一個。'] }),
    tip('navigate', 'chat.md#moving-between-messages-and-conversations', ['conversationNavigation'], {
      en: ['Outside the message box, press ', keys(','), ' or ', keys('.'), ' to step through your messages.'],
      zh: ['焦点不在输入框时，按 ', keys(','), ' 或 ', keys('.'), ' 在你发的消息之间跳。'],
      'zh-tw': ['焦點不在輸入框時，按 ', keys(','), ' 或 ', keys('.'), ' 在你傳的訊息之間跳。'] }),
    tip('filter', 'conversations.md#narrow-the-list', [], {
      en: ['Use the funnel under New to list only conversations that need you.'],
      zh: ['点 New 下方的漏斗，只列出需要你处理的对话。'],
      'zh-tw': ['點 New 下方的漏斗，只列出需要你處理的對話。'] }),
    tip('images', 'chat.md#images-in-replies', ['replyImages'], {
      en: ['Ask for a chart: a reply shows a picture saved at an absolute path.'],
      zh: ['让 agent 画张图：回复里用绝对路径给出的图片会直接显示。'],
      'zh-tw': ['請 agent 畫張圖：回覆裡用絕對路徑給出的圖片會直接顯示。'] }),
    tip('account', 'conversations.md#account--usage', [], {
      en: ['Account & usage in the Conversations sidebar shows your usage limits.'],
      zh: ['Conversations 侧栏的 Account & usage 列出各家的用量和额度。'],
      'zh-tw': ['Conversations 側欄的 Account & usage 列出各家的用量與額度。'] }),
  ]);
  const IDS = new Set(TIPS.map((t) => t.id));

  /* Traditional Chinese for Taiwan, Hong Kong and Macau and for a name that says Hant; Simplified for any other Chinese. */
  function langOf(ui) {
    const s = String(ui || '');
    if (!/^zh(?:$|[-_])/i.test(s)) return 'en';
    return /^zh[-_](?:tw|hk|mo|hant)(?:$|[-_])/i.test(s) ? 'zh-tw' : 'zh';
  }
  function dayOf(date) {
    const d = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }
  function pick(day, skip = []) {
    const left = new Set(skip);
    const list = TIPS.filter((t) => !left.has(t.id));
    if (!list.length) return null;
    const n = Number.isFinite(day) ? Math.floor(day) : 0;
    return list[((n % list.length) + list.length) % list.length];
  }
  /* What the host said, as the page can trust it: anything it cannot read is a tip turned off. */
  function infoOf(value) {
    let v = value;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (_) { v = null; } }
    if (!v || typeof v !== 'object') return { on: false, lang: 'en', docs: '', skip: [], sent: false };
    return {
      on: v.on === true,
      lang: LANGS.includes(v.lang) ? v.lang : 'en',
      docs: typeof v.docs === 'string' && DOCS.test(v.docs) ? v.docs : '',
      skip: Array.isArray(v.skip) ? v.skip.filter((id) => IDS.has(id)) : [],
      sent: v.sent === true,
    };
  }
  function partsOf(t, lang, mac) {
    if (!t) return [];
    const words = t.words[lang] || t.words.en;
    return words.map((p) => (p && p.keys ? { keys: p.keys.map((k) => (k === CMD ? (mac ? 'Cmd' : 'Ctrl') : k)) } : p));
  }
  function draw(p, t, { doc, lang = 'en', mac = false, docs = '', open } = {}) {
    if (!p || !doc || !t) return;
    p.textContent = '';
    for (const part of partsOf(t, lang, mac)) {
      if (typeof part === 'string') p.append(doc.createTextNode(part));
      else if (part && part.keys) {
        const row = doc.createElement('span');
        row.className = 'tower-tip-keys';
        for (const k of part.keys) {
          const cap = doc.createElement('span');
          cap.className = 'tower-tip-key';
          cap.textContent = k;
          row.append(cap);
        }
        p.append(row);
      }
    }
    if (!docs) return;
    const href = docs + t.doc;
    const a = doc.createElement('a');
    a.className = 'tower-tip-link';
    a.href = href;
    a.textContent = LINK[lang] || LINK.en;
    a.title = href;
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof open === 'function') open(href);
    });
    p.append(doc.createTextNode(' '), a);
  }
  /* The line `p` had before a tip took its place is kept on it, so that it can be put back. */
  function clear(p) {
    if (!p || !p.classList || !p.classList.contains('tower-tip')) return;
    p.textContent = p.dataset.firstLine === undefined ? '' : p.dataset.firstLine;
    p.classList.remove('tower-tip');
    delete p.dataset.towerTipId;
  }
  function paint({ p, doc, info, now, mac = false, open } = {}) {
    if (!p || !doc) return false;
    const i = infoOf(info);
    const t = i.on && i.sent ? pick(dayOf(now), i.skip) : null;
    if (!t) { clear(p); return false; }
    if (p.dataset.firstLine === undefined) p.dataset.firstLine = p.textContent;
    p.classList.remove('empty-tip');
    draw(p, t, { doc, lang: i.lang, mac, docs: i.docs, open });
    p.classList.add('tower-tip');
    p.dataset.towerTipId = t.id;
    return true;
  }

  return { CMD, TIPS, LINK, LANGS, langOf, dayOf, pick, infoOf, partsOf, draw, clear, paint };
}));
