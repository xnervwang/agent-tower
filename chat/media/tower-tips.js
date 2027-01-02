// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
      en: ['Let one conversation lead others from the Supervisor panel.'],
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
      en: ['New Group in Conversations makes groups of your own.'],
      zh: ['在 Conversations 侧栏点 New Group，按自己的方式给对话分组。'],
      'zh-tw': ['在 Conversations 側欄點 New Group，依自己的方式替對話分組。'] }),
    tip('focus', 'claude.md#focus-view', [], {
      en: ['Type /focus to fold the tool calls and read just the replies.'],
      zh: ['输入 /focus，把工具调用折叠起来，只看回复。'],
      'zh-tw': ['輸入 /focus，把工具呼叫摺疊起來，只看回覆。'] }),
    tip('scheduled', 'scheduled-tasks.md#make-a-task', ['scheduledTasks'], {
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
      en: ['The hourglass by New makes the next conversation temporary.'],
      zh: ['打开 New 旁边的沙漏，下一个对话就是临时的，关掉后自动删除。'],
      'zh-tw': ['開啟 New 旁邊的沙漏，下一個對話就是臨時對話，關閉後自動刪除。'] }),
    tip('resources', 'resources.md#what-deleting-a-conversation-removes', ['resources'], {
      en: ['Deleting a conversation offers to remove the files it made.'],
      zh: ['删除对话时，可以把它为干活建的文件和 worktree 一起清掉。'],
      'zh-tw': ['刪除對話時，可以把它為工作建立的檔案和 worktree 一併清除。'] }),
    tip('fork', 'organize-conversations.md#the-row-menu', [], {
      en: ['Right-click a conversation, then Fork Conversation, to copy it.'],
      zh: ['右键对话选 Fork Conversation，复制一份换条路试。'],
      'zh-tw': ['在對話的右鍵選單選 Fork Conversation，複製一份換個方向試。'] }),
    tip('to-decide', 'plan-bar.md#read-the-bar', ['workPlan', 'planBar'], {
      en: ['Click "to decide" on the plan bar to answer its questions.'],
      zh: ['点输入框上方计划栏里的 to decide，回答计划里的问题。'],
      'zh-tw': ['點輸入框上方計畫列的 to decide，回答計畫裡的問題。'] }),
    tip('reopen', 'conversations.md#reopen-a-closed-conversation', ['reopenShortcut'], {
      en: ['Press ', keys(CMD, 'Shift', 'T'), ' to reopen the chat tab you just closed.'],
      zh: ['按 ', keys(CMD, 'Shift', 'T'), ' 重新打开刚关掉的对话标签页。'],
      'zh-tw': ['按 ', keys(CMD, 'Shift', 'T'), ' 重新開啟剛關閉的對話分頁。'] }),
    tip('background', 'background.md#close-the-tab-or-the-window', ['runInBackground'], {
      en: ['Close a tab while a turn runs: it carries on in the background.'],
      zh: ['回合进行中关掉标签页也没关系，它在后台接着跑。'],
      'zh-tw': ['回合進行中關閉分頁也沒關係，它會在背景繼續執行。'] }),
    tip('background-held', 'conversations.md#read-a-row', ['runInBackground'], {
      en: ['An undimmed row with a gears icon is open in the background.'],
      zh: ['行尾有齿轮图标、标题没变暗：后台还开着这个对话，没开标签页。'],
      'zh-tw': ['行尾有齒輪圖示、標題沒變暗：背景還開著這個對話，沒開分頁。'] }),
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
      en: ['Pin a row in Conversations so it is not archived on its own.'],
      zh: ['在 Conversations 侧栏把对话 Pin 住，它就不会被自动归档或删除。'],
      'zh-tw': ['在 Conversations 側欄把對話 Pin 住，它就不會被自動封存或刪除。'] }),
    tip('messages', 'messages.md#how-a-message-arrives', ['workPlan'], {
      en: ['A conversation can message another: just ask it to.'],
      zh: ['对话之间能互发消息：让一个对话去告诉另一个。'],
      'zh-tw': ['對話之間能互傳訊息：讓一個對話去告訴另一個。'] }),
    tip('navigate', 'chat.md#moving-between-messages-and-conversations', ['conversationNavigation'], {
      en: ['Outside the message box, ', keys(','), ' and ', keys('.'), ' go through your messages.'],
      zh: ['焦点不在输入框时，按 ', keys(','), ' 或 ', keys('.'), ' 在你发的消息之间跳。'],
      'zh-tw': ['焦點不在輸入框時，按 ', keys(','), ' 或 ', keys('.'), ' 在你傳的訊息之間跳。'] }),
    tip('filter', 'conversations.md#narrow-the-list', [], {
      en: ['Use the funnel under New to see what needs you.'],
      zh: ['点 New 下方的漏斗，只列出需要你处理的对话。'],
      'zh-tw': ['點 New 下方的漏斗，只列出需要你處理的對話。'] }),
    tip('images', 'chat.md#images-in-replies', ['replyImages'], {
      en: ['Ask for a chart: a reply shows a picture saved at an absolute path.'],
      zh: ['让 agent 画张图：回复里用绝对路径给出的图片会直接显示。'],
      'zh-tw': ['請 agent 畫張圖：回覆裡用絕對路徑給出的圖片會直接顯示。'] }),
    tip('account', 'conversations.md#account--usage', [], {
      en: ['The Conversations sidebar\'s Account & usage shows your limits.'],
      zh: ['Conversations 侧栏的 Account & usage 列出各家的用量和额度。'],
      'zh-tw': ['Conversations 側欄的 Account & usage 列出各家的用量與額度。'] }),
    tip('dependencies', 'conversations.md#see-who-waits-on-whom', ['workPlan'], {
      en: ['Conversations\' hierarchy button maps who waits on whom.'],
      zh: ['Conversations 侧栏的依赖图按钮，画出对话之间谁在等谁。'],
      'zh-tw': ['Conversations 側欄的依賴圖按鈕，畫出對話之間誰在等誰。'] }),
    tip('global-conversations', 'conversations.md#see-every-conversation-on-this-machine', [], {
      en: ['Global Conversations lists every window\'s conversations.'],
      zh: ['「所有对话」标签页，一眼看清本机每个窗口的对话在做什么。'],
      'zh-tw': ['「所有對話」分頁，一眼看清本機每個視窗的對話在做什麼。'] }),
    tip('agent-map', 'chat.md#agent-map', [], {
      en: ['The background pill under the message box opens Agent map.'],
      zh: ['点输入框下的后台胶囊，打开这个对话的 Agent map。'],
      'zh-tw': ['點輸入框下的背景膠囊，開啟這個對話的 Agent map。'] }),
    tip('antigravity', 'antigravity.md#start-an-antigravity-conversation', ['antigravityOffered'], {
      en: ['Pick Antigravity on the New bar to chat with Google\'s agent.'],
      zh: ['在 New 栏选 Antigravity，就能和 Google 的 agent 对话。'],
      'zh-tw': ['在 New 列選 Antigravity，就能和 Google 的 agent 對話。'] }),
    tip('antigravity-delete', 'antigravity.md#delete-an-antigravity-conversation', ['antigravityOffered'], {
      en: ['From agy 1.5.19, Conversations can Delete... Antigravity ones.'],
      zh: ['agy 1.5.19 起，在 Conversations 侧栏用 Delete... 删 Antigravity 对话。'],
      'zh-tw': ['agy 1.5.19 起，在 Conversations 側欄用 Delete... 刪 Antigravity 對話。'] }),
    tip('antigravity-usage', 'antigravity.md#account-and-usage', ['antigravityOffered'], {
      en: ['Account & usage shows Antigravity\'s quota from agy 1.5.22.'],
      zh: ['agy 1.5.22 起，可以在 Account & usage 里看到 Antigravity 的剩余额度。'],
      'zh-tw': ['agy 1.5.22 起，可以在 Account & usage 裡看到 Antigravity 的剩餘額度。'] }),
    tip('all-runs', 'scheduled-tasks-manage.md#see-all-of-a-tasks-runs', ['scheduledTasks'], {
      en: ['Show All Runs on a scheduled task lists every run it has made.'],
      zh: ['定时任务那一行的 Show All Runs 列出它的每一次运行。'],
      'zh-tw': ['排程任務那一列的 Show All Runs 列出它的每一次執行。'] }),
    tip('temporary-runs', 'scheduled-tasks-new-conversations.md#temporary-conversations', ['scheduledTasks', 'scheduledNewConversations'], {
      en: ['A scheduled task can run each time in a temporary conversation.'],
      zh: ['定时任务可以每次都开一个临时对话来跑，跑完自动删。'],
      'zh-tw': ['排程任務可以每次都開一個臨時對話來執行，結束後自動刪除。'] }),
    tip('run-closed', 'scheduled-tasks-closed.md#the-run-while-closed-button', ['scheduledTasks'], {
      en: ['Run While Closed: scheduled tasks run with VS Code closed.'],
      zh: ['打开定时任务视图顶上的「关闭时也运行」，VS Code 关着也照跑。'],
      'zh-tw': ['開啟排程任務頂端的 Run While Closed，VS Code 關著也照常執行。'] }),
    tip('install-agent', 'install-agents.md#let-agent-tower-install-it', [], {
      en: ['Missing an agent? Agent Tower: Install an Agent\u2026 installs it.'],
      zh: ['缺哪个 agent，就运行 Agent Tower: Install an Agent\u2026 直接装上。'],
      'zh-tw': ['缺哪個 agent，就執行 Agent Tower: Install an Agent\u2026 直接安裝。'] }),
    tip('offered-agents', 'conversations.md#choose-which-agents-are-offered', [], {
      en: ['Turn an agent off in Settings to hide it from the New bar\'s menu.'],
      zh: ['在设置里取消勾选不用的 agent，New 的菜单就不再列出它。'],
      'zh-tw': ['在設定裡取消勾選不用的 agent，New 的選單就不再列出它。'] }),
    tip('handed-rows', 'plan-bar.md#waiting-rows-in-the-hover-lists', ['workPlan', 'planBar'], {
      en: ['Hover the plan bar\'s arrow-out-of-a-box bubble for rows handed off.'],
      zh: ['鼠标停在计划栏带箭头的气泡上，看哪些行在等别的对话。'],
      'zh-tw': ['滑鼠停在計畫列帶箭頭的泡泡上，看哪些行在等別的對話。'] }),
    tip('try-again', 'chat.md#while-a-conversation-opens', [], {
      en: ['Stuck on Opening\u2026? Try again reopens it, no trip back to the list.'],
      zh: ['标签页卡在 Opening\u2026 时点 Try again，就地重新打开，不用回列表。'],
      'zh-tw': ['分頁卡在 Opening\u2026 時點 Try again，就地重新開啟，不用回清單。'] }),
    tip('editor-graph', 'conversations.md#see-who-waits-on-whom', ['workPlan', 'tabBarButton'], {
      en: ['Each editor\'s hierarchy button opens the dependency graph.'],
      zh: ['每个编辑器右上角也有依赖图按钮，点开就看谁在等谁。'],
      'zh-tw': ['每個編輯器右上角也有依賴圖按鈕，點開就看誰在等誰。'] }),
    tip('scheduled-filter', 'scheduled-tasks-manage.md#conversations-with-an-alarm-clock', ['scheduledTasks'], {
      en: ['Tick Scheduled in the filter to list scheduled conversations.'],
      zh: ['标题前有闹钟的对话会收到定时任务；漏斗里勾 Scheduled 只看它们。'],
      'zh-tw': ['標題前有鬧鐘的對話會收到排程任務；漏斗勾 Scheduled 只看它們。'] }),
    tip('resources-view', 'resources.md#the-resources-view', ['resources', 'conversationsView'], {
      en: ['Select a row in the Conversations panel to see its Resources.'],
      zh: ['在底部 Conversations 面板选中对话，Resources 就列出它建的文件。'],
      'zh-tw': ['在底部 Conversations 面板選取對話，Resources 就列出它建立的檔案。'] }),
    tip('map-dependencies', 'conversations.md#see-who-waits-on-whom', ['workPlan'], {
      en: ['Agent map\'s Dependencies centers the graph on this conversation.'],
      zh: ['Agent map 里的 Dependencies 打开依赖图，把这个对话放在正中。'],
      'zh-tw': ['Agent map 裡的 Dependencies 開啟依賴圖，把這個對話放在正中央。'] }),
    tip('map-table', 'chat.md#agent-map', [], {
      en: ['Agent map\'s Table can open, stop or pause running work.'],
      zh: ['Agent map 切到 Table，能打开、停掉或暂停在跑的活。'],
      'zh-tw': ['Agent map 切到 Table，能開啟、停止或暫停執行中的工作。'] }),
    tip('stalled-turn', 'supervisor.md#when-a-turn-keeps-working-without-a-change-to-the-plan', ['workPlan'], {
      en: ['A supervisor hears of a turn stuck 30 minutes on the same plan.'],
      zh: ['对话一个回合干了 30 分钟计划都没变，它的主管会收到提醒。'],
      'zh-tw': ['對話一個回合做了 30 分鐘計畫都沒變，它的主管會收到提醒。'] }),
    tip('delete-branch', 'resources.md#what-deleting-a-conversation-removes', ['resources'], {
      en: ['Deleting a conversation can delete its worktree\'s merged branch.'],
      zh: ['删除对话时，它 worktree 上已合入的本地分支也能一起删掉。'],
      'zh-tw': ['刪除對話時，它 worktree 上已合併的本機分支也能一併刪除。'] }),
    tip('supervisor-open', 'supervisor.md#ask-a-supervisor-to-act', ['workPlan'], {
      en: ['Ask a supervisor to start a conversation in a worktree of its own.'],
      zh: ['让主管开新对话时，可以指定 agent 和模型，还能给它单独的 worktree。'],
      'zh-tw': ['請主管開新對話時，可以指定 agent 和模型，還能給它獨立的 worktree。'] }),
    tip('same-files', 'supervisor.md#when-two-conversations-changes-can-collide', ['workPlan'], {
      en: ['If two conversations edit the same files, the supervisor hears.'],
      zh: ['两个对话改到同一批文件时，主管会收到通知，列出是哪些文件。'],
      'zh-tw': ['兩個對話改到同一批檔案時，主管會收到通知，列出是哪些檔案。'] }),
    tip('failed-turn', 'supervisor.md#when-a-conversation-stops', ['workPlan'], {
      en: ['If a turn fails, the supervisor leading it gets a notice.'],
      zh: ['对话的回合出错停下，带它的主管会收到通知。'],
      'zh-tw': ['對話的回合出錯停下時，帶領它的主管會收到通知。'] }),
    tip('overlap-mark', 'supervisor.md#when-two-conversations-changes-can-collide', ['workPlan'], {
      en: ['Stacked sheets in Supervisor count conversations that overlap.'],
      zh: ['Supervisor 面板里的叠层图标，数出有几个对话和它改了同样的文件。'],
      'zh-tw': ['Supervisor 面板裡的疊層圖示，算出有幾個對話和它改了同樣的檔案。'] }),
    tip('codex-desktop', 'codex.md#the-codex-program', [], {
      en: ['On macOS and Windows, Codex can run from the ChatGPT app.'],
      zh: ['在 macOS 和 Windows 上，ChatGPT 桌面版自带的 codex 也能用。'],
      'zh-tw': ['在 macOS 和 Windows 上，ChatGPT 桌面版內建的 codex 也能用。'] }),
    tip('agent-files', 'agent-files.md#open-the-view', [], {
      en: ['The activity bar\'s books icon lists your skills and rules.'],
      zh: ['活动栏里那排书的图标，列出各家 agent 读的 skill 和 rule。'],
      'zh-tw': ['活動列裡那排書的圖示，列出各家 agent 讀的 skill 與 rule。'] }),
    tip('opencode-last-model', 'opencode.md#start-an-opencode-conversation', [], {
      en: ['New OpenCode conversations get your last model and effort.'],
      zh: ['新开的 OpenCode 对话沿用你上次选的模型，思考强度也按模型记住。'],
      'zh-tw': ['新開的 OpenCode 對話沿用你上次選的模型，思考強度也依模型記住。'] }),
    tip('new-conversation-default', 'chat.md#model-and-effort-of-new-conversations', [], {
      en: ['Fix what new conversations start with from the model menu.'],
      zh: ['在模型菜单里把当前模型和思考强度定为新对话的默认。'],
      'zh-tw': ['在模型選單裡把目前的模型和思考強度設為新對話的預設。'] }),
    tip('new-conversation-fixed', 'chat.md#model-and-effort-of-new-conversations', [], {
      en: ['The model menu shows a fixed model for new conversations.'],
      zh: ['设置固定了新对话的模型或思考强度时，模型菜单有一行显示，点它打开设置。'],
      'zh-tw': ['設定固定了新對話的模型或思考強度時，模型選單有一行顯示，點它開啟設定。'] }),
    tip('own-model', 'chat.md#model-and-effort-of-existing-conversations', [], {
      en: ['Each conversation reopens on its own last model and effort.'],
      zh: ['每个对话重新打开时，用的都是它自己上次的模型和思考强度。'],
      'zh-tw': ['每個對話重新開啟時，用的都是它自己上次的模型和思考強度。'] }),
    tip('claude-effort-default', 'claude.md#per-conversation', [], {
      en: ['An effort below Max sets the Claude Code model\'s default.'],
      zh: ['在 Claude Code 选的思考强度（Max 除外）会成为该模型新对话的默认。'],
      'zh-tw': ['在 Claude Code 選的思考強度（Max 除外）會成為該模型新對話的預設。'] }),
    tip('supervisor-no-window', 'supervisor.md#what-needs-an-open-window', ['workPlan'], {
      en: ['A supervisor can start a conversation without a VS Code window.'],
      zh: ['主管能在没有窗口打开的文件夹里开新对话，在后台跑。'],
      'zh-tw': ['主管能在沒有視窗開著的資料夾裡開新對話，在背景執行。'] }),
    tip('stop', 'organize-conversations.md#stop-a-conversation', [], {
      en: ['In the Conversations sidebar, right-click a running row, then Stop...'],
      zh: ['在 Conversations 侧栏右键正在跑的对话，选 Stop... 停掉它。'],
      'zh-tw': ['在 Conversations 側欄右鍵執行中的對話，選 Stop... 停止它。'] }),
    tip('archive-rows', 'work-plan.md#archive-closed-rows', ['workPlan'], {
      en: ['The Work plan\'s archive button moves closed rows out now.'],
      zh: ['工作计划视图标题栏的归档按钮，马上把已关闭的行移出计划。'],
      'zh-tw': ['工作計畫檢視標題列的封存按鈕，立刻把已關閉的行移出計畫。'] }),
    tip('skill-rows', 'chat.md#which-skills-a-turn-used', [], {
      en: ['A turn\'s rows name each skill it loads; its reply lists them too.'],
      zh: ['每一轮用到的 skill 写在它那一行上，回复下面的 Skills: 再列一遍。'],
      'zh-tw': ['每一輪用到的 skill 寫在它那一列上，回覆下面的 Skills: 再列一遍。'] }),
    tip('scheduled-number', 'scheduled-tasks-manage.md#task-numbers', ['scheduledTasks'], {
      en: ['Scheduled tasks are numbered: ask the model to stop #3.'],
      zh: ['每个定时任务都有编号，比如 #3，可以直接让模型停掉 #3。'],
      'zh-tw': ['每個排程任務都有編號，例如 #3，可以直接請模型停止 #3。'] }),
    tip('full-width', 'chat.md#settings', [], {
      en: ['Set Chat: Transcript Width to full to fill the tab or panel.'],
      zh: ['把 Chat: Transcript Width 设成 full，对话记录占满整个标签页或面板。'],
      'zh-tw': ['把 Chat: Transcript Width 設成 full，對話記錄佔滿整個分頁或面板。'] }),
    tip('system-notifications', 'notifications.md#notifications-outside-vs-code', ['notifications'], {
      en: ['Get system notifications while you work in another app.'],
      zh: ['打开系统通知，人不在 VS Code 里时也能知道对话在等你。'],
      'zh-tw': ['開啟系統通知，人不在 VS Code 裡時也能知道對話在等你。'] }),
    tip('model-delete', 'scheduled-tasks-models.md#when-the-model-deletes-a-task', ['scheduledTasks'], {
      en: ['The model deletes its own tasks; yours await your Delete or Keep.'],
      zh: ['模型能直接删它建的定时任务；删你建的先暂停，问你 Delete 或 Keep。'],
      'zh-tw': ['模型能直接刪它建的排程任務；刪你建的先暫停，問你 Delete 或 Keep。'] }),
    tip('model-target', 'scheduled-tasks-models.md#where-a-models-task-can-send', ['scheduledTasks'], {
      en: ['A model\'s task can send to another conversation or a new one.'],
      zh: ['模型能给别的对话建定时任务，也能让任务每次在指定文件夹新开对话。'],
      'zh-tw': ['模型能幫別的對話建排程任務，也能讓任務每次在指定資料夾開新對話。'] }),
    tip('answer-log', 'conversations-panel.md#your-answers', ['workPlan', 'conversationsView'], {
      en: ['Answer lists each answer you sent and what became of it.'],
      zh: ['Answer 里列出你对这个问题发过的每条回答，以及它发没发出去。'],
      'zh-tw': ['Answer 裡列出你對這個問題發過的每則回答，以及它有沒有送出。'] }),
    tip('plugin-install', 'claude.md#claude-codes-dialogs-cards-and-commands', [], {
      en: ['/plugin install name@marketplace jumps to its install.'],
      zh: ['输入 /plugin install 插件名@市场，直达安装步骤。'],
      'zh-tw': ['輸入 /plugin install 外掛名@市集，直達安裝步驟。'] }),
    tip('codex-spend', 'codex.md#what-depends-on-how-codex-is-signed-in', [], {
      en: ['Codex\'s /status shows your provider\'s monthly spend.'],
      zh: ['Codex 的 /status 显示服务商报的本月花费。'],
      'zh-tw': ['Codex 的 /status 顯示服務商回報的本月花費。'] }),
    tip('scheduled-command', 'scheduled-tasks-commands.md#make-a-command-task', ['scheduledTasks', 'scheduledCommands'], {
      en: ['A scheduled task can run a command: pick Run a command.'],
      zh: ['定时任务也能到点跑一个命令：在表单里选 Run a command。'],
      'zh-tw': ['排程任務也能定時執行一個命令：在表單裡選 Run a command。'] }),
    tip('command-wake', 'scheduled-tasks-commands.md#wake-a-conversation-with-the-result', ['scheduledTasks', 'scheduledCommands'], {
      en: ['A scheduled command can wake a conversation with its result.'],
      zh: ['定时任务的命令可以叫醒一个对话，把结果发给它。'],
      'zh-tw': ['排程任務的命令可以喚醒一個對話，把結果傳給它。'] }),
    tip('command-wake-new', 'scheduled-tasks-commands.md#wake-a-new-conversation-each-time', ['scheduledTasks', 'scheduledCommands', 'scheduledNewConversations'], {
      en: ['A scheduled command can wake a new conversation each time.'],
      zh: ['定时任务的命令可以每次新开一个对话，把结果发给它。'],
      'zh-tw': ['排程任務的命令可以每次開一個新對話，把結果傳給它。'] }),
    tip('model-command', 'scheduled-tasks-models.md#a-command-the-model-asks-for', ['scheduledTasks', 'scheduledCommands'], {
      en: ['A model can ask to run a script; you read all of it to approve.'],
      zh: ['模型能申请定时跑一个脚本；整份脚本给你看过、你批准了才会跑。'],
      'zh-tw': ['模型能申請定時執行一個腳本；整份腳本給你看過、你核准了才會執行。'] }),
    tip('model-expiry', 'scheduled-tasks-models.md#what-a-model-can-ask-for', ['scheduledTasks'], {
      en: ['A model\'s scheduled task has no end unless you ask for one.'],
      zh: ['模型建的定时任务默认没有期限；要它到期停下，跟模型说一声。'],
      'zh-tw': ['模型建的排程任務預設沒有期限；要它到期停下，跟模型說一聲。'] }),
    tip('scheduled-fold', 'scheduled-tasks-manage.md#fold-a-folders-tasks', ['scheduledTasks'], {
      en: ['Click a folder\'s name in Scheduled tasks to fold its tasks away.'],
      zh: ['在 Scheduled tasks 里点文件夹名，把它的任务折叠起来。'],
      'zh-tw': ['在 Scheduled tasks 裡點資料夾名稱，把它的任務摺疊起來。'] }),
    tip('external-requests', 'supervisor.md#when-a-turn-ends', ['workPlan'], {
      en: ['A supervisor tracks the PRs and tickets its conversations open.'],
      zh: ['主管会跟进它带的对话开出的 PR、issue 和工单，直到合入或关闭。'],
      'zh-tw': ['主管會追蹤它帶領的對話開出的 PR、issue 和工單，直到合併或關閉。'] }),
    tip('opencode-rewind-keep', 'opencode.md#fork-and-rewind', [], {
      en: ['On OpenCode pages, Rewind session to here keeps your files.'],
      zh: ['OpenCode 页里 Rewind session to here 只退对话，文件保持原样。'],
      'zh-tw': ['OpenCode 頁裡 Rewind session to here 只退對話，檔案保持原樣。'] }),
    tip('stopped-by-update', 'supervisor.md#when-a-conversation-stops', ['workPlan'], {
      en: ['A supervisor hears what an update or restart stopped.'],
      zh: ['更新或重启停掉了哪些对话，主管下一轮开头就会看到。'],
      'zh-tw': ['更新或重新開機停掉了哪些對話，主管下一輪開頭就會看到。'] }),
    tip('resume-stopped-turns', 'background.md#resume-stopped-turns', ['runInBackground'], {
      en: ['Agents resume after an update; supervisors hear which.'],
      zh: ['对话被更新或重启打断后，Agent Tower 会请它接着做，再告诉它的主管。'],
      'zh-tw': ['對話被更新或重開機打斷後，Agent Tower 會請它繼續做，再告訴主管。'] }),
    tip('temporary-button', 'temporary-conversations.md#from-the-editor-title-bar', ['tabBarButton'], {
      en: ['Each editor\'s hourglass button starts a temporary conversation.'],
      zh: ['每个编辑器右上角还有沙漏按钮，点一下就开一个临时对话。'],
      'zh-tw': ['每個編輯器右上角還有沙漏按鈕，點一下就開一個臨時對話。'] }),
    tip('archive-notice', 'archive-and-delete.md#get-notified-when-the-list-archives-or-deletes', ['notifications'], {
      en: ['Show Archived on the archiving notice opens Archived sessions.'],
      zh: ['列表自动归档对话时会弹通知，点 Show Archived 就能去取消归档。'],
      'zh-tw': ['列表自動封存對話時會跳出通知，點 Show Archived 就能去取消封存。'] }),
    tip('chats-model', 'chat.md#the-chats-list', [], {
      en: ['Pick the model and mode on Chats before your first message.'],
      zh: ['在侧栏 Chats 的输入框里，发第一条消息前就能选模型和模式。'],
      'zh-tw': ['在側欄 Chats 的輸入框裡，傳第一則訊息前就能選模型和模式。'] }),
    tip('resume-all', 'scheduled-tasks-manage.md#run-pause-edit-and-delete', ['scheduledTasks'], {
      en: ['Resume All in Scheduled tasks undoes the last Pause All.'],
      zh: ['Scheduled tasks 顶上的 Resume All，恢复上次 Pause All 暂停的任务。'],
      'zh-tw': ['Scheduled tasks 頂端的 Resume All，恢復上次 Pause All 暫停的任務。'] }),
    tip('choose-model', 'chat.md#commands', [], {
      en: ['Choose Model for New Conversations marks starting models.'],
      zh: ['Choose Model for New Conversations 会标出各家新对话用的模型。'],
      'zh-tw': ['Choose Model for New Conversations 會標出各家新對話用的模型。'] }),
    tip('open-twice', 'chat.md#a-conversation-open-somewhere-else', [], {
      en: ['A tab warns you when two processes have it open at once.'],
      zh: ['同一个对话被两个以上进程同时打开时，标签页顶上会有一行提示。'],
      'zh-tw': ['同一個對話被兩個以上行程同時開啟時，分頁頂端會有一行提示。'] }),
    tip('queue-send', 'chat.md#messages-sent-while-a-turn-runs', [], {
      en: ['Hover a queued message to Edit it, Send now or Send all now.'],
      zh: ['排队的消息可以 Edit、Send now，最后一条还有 Send all now。'],
      'zh-tw': ['佇列中的訊息可以 Edit、Send now，最後一則還有 Send all now。'] }),
    tip('codex-queue-order', 'codex.md#the-message-box', [], {
      en: ['Drag a queued Codex message, or use Move up, to reorder it.'],
      zh: ['拖动 Codex 排队的消息，或用 Move up、Move down 调整顺序。'],
      'zh-tw': ['拖曳 Codex 佇列中的訊息，或用 Move up、Move down 調整順序。'] }),
    tip('supervisor-move', 'supervisor.md#move-conversations-to-another-supervisor', ['workPlan'], {
      en: ['A supervisor can hand its conversations to any agent.'],
      zh: ['主管可以把它领的对话移交给任何一种 agent 的对话。'],
      'zh-tw': ['主管可以把它領的對話移交給任何一種 agent 的對話。'] }),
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
