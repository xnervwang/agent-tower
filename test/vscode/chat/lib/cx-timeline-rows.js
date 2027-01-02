// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rows of a Codex conversation's log as Codex's own page draws them, for test/vscode/chat/run.js after kept-state. The
 * conversations are Codex conversations, their pages Codex pages (media/codex-timeline.js over chat.js): the setting
 * agentTower.chat.codex.channels starts the stand-in app-server test/fake-codex-app-server.js in place of Codex's
 * program, with this file as one of its extra modules (FAKE_CODEX_EXTRA, handle() below). Most steps post the page a
 * made-up Codex turn as the view model draws it (chat/src/ui/view-model.js), as test/vscode/chat/lib/codex-own.js does;
 * the last sends a message, which the stand-in answers.
 *
 *   cx-tl-plan       a proposed plan is the row "Codex's plan <title>"; while Implement this plan? asks about it the row
 *                    has the blue ringed dot and the plan's tab opens beside the conversation, the focus staying there; a
 *                    click on its title brings that tab to the front, opening it again once closed, with no untitled
 *                    document; Yes closes it; on a page about 460 pixels wide with plan mode on and the sub-agent
 *                    filter, the row under the message box stays in the box, the send button in sight, with no
 *                    sideways scrolling; the approval mode, Plan and IDE context each with its words whole or its icon
 *                    alone either side of the width where the approval mode switches to its icon; a new Codex
 *                    conversation in an editor tab 541 and 500 pixels wide has each of IDE context, Plan and the
 *                    approval mode with its words whole or its icon alone, the row's parts clear of each other and each
 *                    line of them level; a new Codex conversation in a side bar 289 and 240 pixels wide has the model's
 *                    name over one line of buttons, the approval mode whole or its icon alone with the hover Change
 *                    permissions, and the send button in the box
 *   cx-tl-cards      a turn's change card at the log's edge with no dot, its file rows with no tip of their own, Show N
 *                    more files and Collapse files its last row across it; Continued from chat after a branch icon, in
 *                    the middle of its line, underlined only under the pointer; a model change's line with no dot; an
 *                    image looked at, Viewed an image after the icon of a photo over a tilted card, with no folder; Undo's
 *                    icon while a press is under way Codex's spinner; View changes taking a different fill under the
 *                    pointer (Light 2026 and Light Modern too), ringed only by the keyboard's focus; on Linux, the
 *                    box that a one-file card opens under the window's own pointer goes away once that pointer leaves
 *                    the page for the editor's tab bar
 *   cx-tl-commands  a command automatic review let run, named without its shell; one it declined, one folded row with
 *                    a shield that opens on why; no row of automatic review's own; a command left running once its
 *                    turn ended, Started in the background with Show output and Running at its end
 *   cx-tl-requests   a request for permissions with its question once and its reason in grey, no row once answered and
 *                    the message box taking the focus then, and where the focus goes back to around it (from the
 *                    message box this page keeps under it, the box;
 *                    a click on the log's empty room keeping the focus on the log, as Codex's panel's conversation
 *                    does, a letter typed there staying there too); an MCP tool's approval with its parameters in a grey
 *                    box, its call's row waiting with the blue ringed dot; an MCP server's link, as the Claude Code panel
 *                    asks it, with no row once answered; a question Codex's model asks (request_user_input), while it
 *                    waits, a row "Question" with the ringed dot of a row waiting for an answer over its card, as the
 *                    Claude Code panel keeps one
 *   cx-tl-thinking   a thinking row whose words stream a few seconds after it starts has the time it started
 *   cx-tl-live       a turn the stand-in runs live (LIVE): its thinking row open while the model thinks, its summary in
 *                    sight, folded once it is done, with no seconds after the message beside "Thought for"; a web search
 *                    Codex started before it had its query named by the query, not its input as JSON; an MCP call that
 *                    runs as a task with the newest status its server gave it on its row while it runs, after the call's
 *                    words on the row's one line, and none once its result came; an MCP call's
 *                    result with no empty band under it, its raw output a dialog that keeps the focus, closes on Esc
 *                    with the focus outside it and gives the focus back to its button; two messages in a
 *                    row two replies; a link to a file whose
 *                    icon stays on the line of the file's name at every width; the turn's change card in a side bar's
 *                    width with its title and both buttons inside it, and a file of it opening the diff of the turn's
 *                    files; an answered question's time with no seconds after the message beside its two times; and a
 *                    conversation opened again from its id whose page is not seen before its rows are drawn
 *   cx-tl-focus      Focus view on a turn of some twenty-five steps (thoughts, reads, searches, commands, file changes
 *                    and a web search) with a reply and narrations among them: the steps between two of Codex's
 *                    messages are one folded line in Codex's words ("Edited 2 files, ran a command"), as Codex's panel
 *                    has one row there, the narrations staying in view and a thought with no step by it not shown; a
 *                    click shows each of its steps; the turn's time line shows once, over its last reply, folded and
 *                    opened alike, the reply's Copy and Bookmark under its words
 *   cx-tl-skill      a command that reads a skill's SKILL.md (in ~/.agents/skills, and a relative path in the folder the
 *                    command ran in) is the row "Read" and the skill in Codex's words ("Release Notes skill"), a read of any
 *                    other file its path; in Focus view the line of a turn whose one step read the skill says "Read
 *                    Release Notes skill", and while a read of a skill runs "Reading Release Notes skill"
 *   cx-tl-gallery-live  the images a running turn looks at from one code-mode script stay one row, Viewed 2 images with
 *                    its chevron and the images under it, from the moment the script ends (the usage of the call that
 *                    ran it comes, and the looks' rows are drawn again) to the reply, with no row of each image's own;
 *                    a second look that comes while the turn runs rolls the count as on Codex's page: "an" goes
 *                    up as the 2 comes in, and the plural's s grows in and fades in
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));

const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* The turn cx-tl-gallery-live sends LOOK_ASK for: looks at an image from one script, as Codex reports one. */
const galleryRun = require(path.join(ROOT, 'test', 'fake-codex', 'gallery-run.js'));
const { awayAndBack, awayAndBackByLog, clickLog, where } = require('./focus-back');
const ICONS = require('./cx-icons');
const SP = require('./screen-px');
const { realPointer } = require('./real-pointer');
const POINTER_AWAY = require('./pointer-away');
const { ownTabsClosed, closeChatTabs } = require('./own-tabs');
/* The message cx-tl-thinking sends, which handle() answers with a turn whose thinking streams after a pause. */
const THINK = 'Think it over before you answer.';
const THINK_PAUSE_MS = 4000;
/* The message cx-tl-live sends, which handle() answers with a turn of each kind of row it looks at; its thinking goes
   on for LIVE_THINK_MS. */
const LIVE = 'Search the web, then change two files.';
const LIVE_THINK_MS = 3500;
const LIVE_SEARCH = 'RFC 4180 CSV format';
/* The MCP call of LIVE runs as a task Codex waits on: its server says LIVE_QUEUED, LIVE_QUEUED_MS later LIVE_PROGRESS,
   and its result comes LIVE_MCP_MS after that. */
const LIVE_QUEUED = 'Queued';
const LIVE_PROGRESS = 'Scanning 12 of 30 partitions';
const LIVE_QUEUED_MS = 600;
const LIVE_MCP_MS = 8000;
/* The conversation that cx-tl-live opens again. The stand-in answers the request for its history SLOW_READ_MS late,
   as Codex can be slow to read a conversation's history, so the page draws its first frames before the rows arrive. */
const SLOW_ID = '01a2c0de-0000-7000-8000-0000000000e7';
const SLOW_READ_MS = 1500;
const LIVE_DIFF = ['diff --git a/README.md b/README.md', '--- a/README.md', '+++ b/README.md', '@@ -1,3 +1,3 @@', ' # demo-project', ' ',
  '-A small project for the report command.', '+A small project for the report and export commands.',
  'diff --git a/src/export.js b/src/export.js', 'new file mode 100644', '--- /dev/null', '+++ b/src/export.js', '@@ -0,0 +1 @@',
  '+module.exports = (rows) => rows.map((r) => r.join(",")).join("\\n");', ''].join('\n');

/*
 * The stand-in app-server's extra answers (test/fake-codex-app-server.js FAKE_CODEX_EXTRA): no conversations of its
 * own in its list, so that Agent Tower tells of none waiting while the steps take their pictures; Codex's two
 * collaboration modes, so that a page offers plan mode; and the turn of THINK: a thinking item that starts at once, its
 * words streamed THINK_PAUSE_MS later, then the reply.
 */
function handle(method, params, fake) {
  if ((method === 'thread/resume' || method === 'thread/read') && params.threadId === SLOW_ID) {
    const t = fake.thread(SLOW_ID, '/w', [{ id: 't0', status: 'completed', startedAt: 1797000000, completedAt: 1797000050, error: null,
      items: [{ type: 'userMessage', id: 'u0', content: [{ type: 'text', text: 'Earlier question', text_elements: [] }] }, { type: 'agentMessage', id: 'a0', text: 'Earlier answer' }] }]);
    fake.threads.set(SLOW_ID, t);
    const shown = method === 'thread/read' ? (params.includeTurns ? t : { ...t, turns: [] }) : (params.excludeTurns ? { ...t, turns: [] } : t);
    setTimeout(() => fake.reply(method === 'thread/read' ? { thread: shown }
      : { thread: shown, model: 'gpt-test', modelProvider: 'test', reasoningEffort: 'high', approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } }), SLOW_READ_MS);
    return true;
  }
  if (method === 'thread/list') {
    fake.reply({ data: [], nextCursor: null });
    return true;
  }
  if (method === 'collaborationMode/list') {
    fake.reply({ data: [{ name: 'Plan', mode: 'plan', model: null, reasoning_effort: 'medium' }, { name: 'Default', mode: 'default', model: null, reasoning_effort: null }] });
    return true;
  }
  if (method !== 'turn/start') return false;
  if (galleryRun.handle(method, params, fake)) return true;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  if (text === LIVE) return liveTurn(params, fake);
  if (text !== THINK) return false;
  const threadId = params.threadId;
  const turnId = `turn-think-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  setImmediate(() => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item: { type: 'reasoning', id: 'r-think', summary: [], content: [] }, startedAtMs: Date.now() });
    setTimeout(() => {
      n('item/reasoning/summaryPartAdded', { itemId: 'r-think', summaryIndex: 0 });
      n('item/reasoning/summaryTextDelta', { itemId: 'r-think', delta: 'Weighing the two ways to round the totals', summaryIndex: 0 });
      n('item/completed', { item: { type: 'reasoning', id: 'r-think', summary: ['Weighing the two ways to round the totals'], content: [] }, completedAtMs: Date.now() });
      n('item/started', { item: { type: 'agentMessage', id: 'm-think', text: '' }, startedAtMs: Date.now() });
      n('item/completed', { item: { type: 'agentMessage', id: 'm-think', text: 'Round each line, then add them up.' }, completedAtMs: Date.now() });
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    }, THINK_PAUSE_MS);
  });
  return true;
}

/* The turn of LIVE: thinking whose summary streams in two parts LIVE_THINK_MS apart, a web search started with no query
   and completed with it, an MCP call that runs as a task, with the two statuses its server gives it while it runs
   (item/mcpToolCall/progress, as Codex 0.180.0 sends them), two messages in a row (the second with a link to a file),
   the turn's changes to two files, and its end. */
function liveTurn(params, fake) {
  const threadId = params.threadId;
  const turnId = `turn-live-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  const at = () => Date.now();
  setImmediate(() => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item: { type: 'reasoning', id: 'r-live', summary: [], content: [] }, startedAtMs: at() });
    n('item/reasoning/summaryPartAdded', { itemId: 'r-live', summaryIndex: 0 });
    n('item/reasoning/summaryTextDelta', { itemId: 'r-live', delta: 'Reading the exporter before I change it', summaryIndex: 0 });
    setTimeout(() => {
      n('item/reasoning/summaryTextDelta', { itemId: 'r-live', delta: ', so the CSV output stays the same.', summaryIndex: 0 });
      n('item/completed', { item: { type: 'reasoning', id: 'r-live', summary: ['Reading the exporter before I change it, so the CSV output stays the same.'], content: [] }, completedAtMs: at() });
      n('item/started', { item: { type: 'webSearch', id: 'ws-live', query: '', action: null }, startedAtMs: at() });
      n('item/completed', { item: { type: 'webSearch', id: 'ws-live', query: LIVE_SEARCH, action: { type: 'search', query: LIVE_SEARCH, queries: [LIVE_SEARCH] } }, completedAtMs: at() });
      const mcp = { type: 'mcpToolCall', id: 'mcp-live', server: 'demo', tool: 'echo', arguments: { text: 'hello' }, status: 'inProgress', result: null, error: null, durationMs: null };
      n('item/started', { item: mcp, startedAtMs: at() });
      n('item/mcpToolCall/progress', { itemId: mcp.id, message: LIVE_QUEUED });
      setTimeout(() => {
        n('item/mcpToolCall/progress', { itemId: mcp.id, message: LIVE_PROGRESS });
        setTimeout(() => {
          n('item/completed', { item: { ...mcp, status: 'completed', result: { content: [{ type: 'text', text: 'echo: hello' }], structuredContent: null }, durationMs: 4 }, completedAtMs: at() });
          n('item/completed', { item: { type: 'agentMessage', id: 'm-live-1', text: 'First part of the answer.' }, completedAtMs: at() });
          n('item/completed', { item: { type: 'agentMessage', id: 'm-live-2', text: 'Second part of the answer, which changes [sum.js](/w/src/sum.js) and the exporter.' }, completedAtMs: at() });
          n('turn/diff/updated', { diff: LIVE_DIFF });
          n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
        }, LIVE_MCP_MS);
      }, LIVE_QUEUED_MS);
    }, LIVE_THINK_MS);
  });
  return true;
}

/* Codex's conversations start the stand-in from now on: its node, its script, this file for the answers above, and
   `env` for the stand-in besides, on channel `name`. The engine keeps one app-server per channel name and goes on
   using one already running whatever the channel now says (src/engines/codex/index.js server), so a step whose
   stand-in has settings of its own names its channel apart: under the name of an earlier step's, that one answers. */
async function useStandIn(call, env = {}, name = 'Timeline stand-in') {
  const channels = [{ name, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: __filename, ...env } }];
  return call(`await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", arg, vscode.ConfigurationTarget.Global);
    return vscode.workspace.getConfiguration("agentTower.chat").get("codex.channels");`, channels);
}

/* Codex's conversations start the program they started before the step: the setting goes back to its default. */
const dropStandIn = (call) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => false);

/* Opens a new Codex conversation in a tab and returns its page, or null; `env` goes to the stand-in, on channel
   `name` (useStandIn). */
async function codexPage(t, env, name) {
  const { page, call, frameWith, sleep } = t;
  await useStandIn(call, env, name);
  const before = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.toString());');
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
  await sleep(1000);
  const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 45000);
  const after = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.toString());');
  return chat ? { chat, uri: after.find((u) => !before.includes(u)) || '' } : null;
}

/* The numbers of the requests pageSettled() makes, apart from those the page makes itself (codex-chrome.js recentSeq). */
let settleSeq = 970000;
/*
 * Waits up to `ms` for a newly opened Codex page to stop changing by itself, and returns which of
 * { script, answered, listed, row } it got to, each true if reached.
 *   script    the page's scripts have run (window.ChatPage is chat.js's), so its 'ready' has gone to the extension
 *   answered  the extension has answered a request for Recent models made after that ('cxChromeRecent' with a seq of
 *             its own): it answers 'ready' with the conversation's own view (a reset) when it hears it, and each way
 *             the messages keep their order, so that reset reached the page before this answer did, and a view posted
 *             after it is not drawn over by it
 *   listed    the model button has the stand-in's models: named Switch model or effort, its loading bar gone, the
 *             model's name drawn (codex-chrome.js paintModel)
 *   row       the row of buttons no longer held back as the page opens (body data-opening "tools", chat.js opened())
 */
async function pageSettled(t, chat, ms = 20000) {
  const { until } = t;
  const out = { script: false, answered: false, listed: false, row: false };
  out.script = !!(await until(() => chat.evaluate(() => (window.ChatPage && typeof window.ChatVsCodeApi === 'function' ? true : null)).catch(() => null), ms));
  if (!out.script) return out;
  settleSeq += 1;
  out.answered = await chat.evaluate(({ n, wait }) => new Promise((done) => {
    const on = (e) => { const m = e && e.data; if (m && m.type === 'cxChromeRecent' && m.seq === n) { window.removeEventListener('message', on); done(true); } };
    window.addEventListener('message', on);
    window.ChatVsCodeApi().postMessage({ type: 'cxChromeRecent', seq: n });
    setTimeout(() => { window.removeEventListener('message', on); done(false); }, wait);
  }), { n: settleSeq, wait: ms }).catch(() => false);
  const read = () => chat.evaluate(() => {
    const m = document.getElementById('model');
    const name = m ? m.querySelector('.model-name') : null;
    return { listed: !!m && !m.dataset.cxModelState && m.getAttribute('aria-label') === 'Switch model or effort' && !!name && name.textContent.trim() !== '',
      row: !String(document.body.dataset.opening || '').split(' ').includes('tools') };
  }).catch(() => ({ listed: false, row: false }));
  const now = (await until(async () => { const r = await read(); return r.listed && r.row ? r : null; }, ms)) || (await read());
  return { ...out, ...now };
}

/* The view of a Codex conversation made of `events`, as the extension posts it. */
function viewOf(events, now) {
  const s = vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), now);
  return vm.toView(s);
}
const post = (chat, v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
/* A click of the pointer on `sel` in `frame`, or false when there is nothing there to click in time. */
const clickOn = (frame, sel, ms = 8000) => frame.click(sel, { timeout: ms }).then(() => true, () => false);
const hoverOn = (frame, sel, ms = 8000) => frame.hover(sel, { timeout: ms }).then(() => true, () => false);
/* The pointer onto the blank margin at the top left of the page's log, so that no row shows what it shows under the
   pointer. */
const pointerAway = (frame) => frame.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).then(() => true, () => false);
/* VS Code's notifications put away before a picture: the stand-in lists conversations of its own, which Agent Tower
   may tell of. */
const quiet = (call) => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => false);

/* The tabs of the window: label, kind, view type, whether in front and changed; and the untitled or changed text documents. */
const TABS = `const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs.map((x) => ({ group: g.viewColumn, label: x.label, active: x.isActive && g.isActive,
    kind: x.input instanceof vscode.TabInputWebview ? "webview" : x.input instanceof vscode.TabInputCustom ? "custom" : x.input instanceof vscode.TabInputText ? "text" : "other",
    viewType: x.input && x.input.viewType || "", dirty: !!x.isDirty })));
  const docs = vscode.workspace.textDocuments.filter((d) => d.isUntitled || d.isDirty).map((d) => d.uri.toString());
  return { tabs, docs };`;
const planTabs = (w) => w.tabs.filter((x) => x.kind === 'webview' && /planPreview/.test(x.viewType));
/* Closes the plan tabs. */
const closePlanTabs = (call) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType));
  if (t.length) await vscode.window.tabGroups.close(t); return t.length;`);
/* Closes the conversation tab `uri`. */
const closeTab = (call, uri) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg);
  if (t) await vscode.window.tabGroups.close(t); return !!t;`, uri).catch(() => false);

/* The computed style of `sel`'s first match (and of its ::before or ::after with `pseudo`), the properties `props`. */
function styleOf([sel, pseudo, props]) {
  const n = document.querySelector(sel);
  if (!n) return null;
  const cs = getComputedStyle(n, pseudo || null);
  return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]));
}
/* The box of `sel`'s first match, rounded. */
function boxOf(sel) {
  const n = document.querySelector(sel);
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), right: Math.round(r.right) };
}
/* A CSS colour as the page paints it: rgb(...) of `value` set as a colour. */
function paintOf(value) {
  const probe = document.createElement('div');
  probe.style.color = value;
  document.body.append(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}
const ringOf = (sel) => [sel, '::before', ['background-color', 'box-shadow', 'width', 'height', 'display']];
/* The alpha of a colour as the page gives it: that of rgba() or of a colour function with "/ a" (color(), oklab() ...);
   1 for one written without an alpha, such as rgb(), or oklab() as the page works out a colour relative to another
   (--at-theme-accent); 0 for none. */
const alphaOf = (c) => {
  const s = String(c || '').trim();
  const m = /\/\s*([\d.]+)\s*\)$/.exec(s) || /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(s);
  return m ? Number(m[1]) : (/^(rgb|hsl|hwb|lab|lch|oklab|oklch|color)\(/.test(s) ? 1 : 0);
};

/* ---------- cx-tl-plan ---------- */

const PLAN = '# Import refunds\n\n1. Read the refunds file\n2. Write a row for each refund\n3. Check the totals';

async function plan(t) {
  const { page, call, check, shot, until, sleep } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for its plan row')) return;
  const { chat, uri } = opened;
  await closePlanTabs(call);
  /* Plan mode, as Plan mode in the box's "+" menu turns it on (codex-composer.js togglePlan clicks the page's plan
     toggle, which a Codex page keeps out of sight); Codex's two modes come from the stand-in. */
  const toggle = await until(() => chat.evaluate(() => { const b = document.getElementById('planToggle'); return b && !b.hidden ? true : null; }), 15000);
  if (!check(!!toggle, 'the Codex page offers plan mode')) return;
  await chat.evaluate(() => document.getElementById('planToggle').click());
  const on = await until(() => chat.evaluate(() => (document.getElementById('planToggle').getAttribute('aria-pressed') === 'true' ? true : null)), 10000);
  check(!!on, 'its toggle turns plan mode on', await chat.evaluate(() => document.getElementById('planToggle').outerHTML.slice(0, 300)));
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  const working = [
    { type: 'userMessage', text: 'Plan how refunds are imported.', at: at(1) },
    { type: 'turnStart', turnId: 'pl1', at: at(1) },
    { type: 'text', delta: 'Here is how I would import them.', at: at(3) },
    { type: 'other', kind: 'plan', title: 'Proposed plan', id: 'plan:pl1', status: 'done', text: PLAN, at: at(4) },
  ];
  /* The turn as it runs, then as it ends: the question comes once the page saw it working. */
  await post(chat, viewOf(working, now));
  await sleep(800);
  await post(chat, viewOf([...working, { type: 'turnEnd', turnId: 'pl1', reason: 'endTurn', at: at(5) }], now));
  const asked = await until(() => chat.evaluate(() => {
    const row = document.querySelector('#log .plan-row');
    const box = document.getElementById('implementAsk');
    return row && row.dataset.asked === 'true' ? { name: row.querySelector('.tool-name').textContent, link: row.querySelector('.plan-link').textContent,
      question: !!box && !box.hidden, words: document.querySelector('.cx-impl-yes') ? document.querySelector('.cx-impl-yes').textContent : '' } : null;
  }), 10000);
  if (!check(!!asked && asked.name === 'Codex’s plan' && asked.link === 'Import refunds' && asked.question,
    'the plan is the row "Codex’s plan Import refunds", and Implement this plan? asks about it', asked || await chat.evaluate(() => (document.getElementById('log').innerText || '').slice(0, 600)))) return;
  const ring = await chat.evaluate(styleOf, ringOf('#log .plan-row[data-asked]'));
  /* The dot and its ring in the theme's own focus colour, worked out on the root (chat.css --at-theme-focus), as every
     row that waits for your answer on a Codex page has them, not in the page's green. */
  const blue = await chat.evaluate(paintOf, 'var(--at-theme-focus, var(--vscode-focusBorder))');
  const layers = ring ? ring['box-shadow'].split(/,(?![^(]*\))/).length : 0;
  check(!!ring && layers === 2 && ring['box-shadow'].includes(blue) && ring['background-color'] === blue,
    'while it asks, the plan\'s row has the blue ringed dot of a row that waits for your answer', { ring, blue });
  const beside = await until(async () => { const w = await call(TABS); return planTabs(w).length ? w : null; }, 10000);
  check(!!beside && planTabs(beside).length === 1 && planTabs(beside)[0].label === 'Import refunds' && !planTabs(beside)[0].active
    && beside.tabs.some((x) => x.kind === 'custom' && x.active) && !beside.docs.length,
    'the plan\'s tab, "Import refunds", opens beside the conversation as it asks, the conversation staying in front, with no untitled document', beside);
  const focus = await chat.evaluate(() => ({ has: document.hasFocus(), el: document.activeElement ? document.activeElement.id : '' }));
  check(focus.has, 'and the focus stays in the conversation', focus);
  /* Yes starts out picked, as Codex's card starts on its only answer: its row is lit rather than drawn as a filled
     button, and the box with its number is filled with the page's green (codex-timeline.css .cx-impl-yes.picked). */
  const yesMark = await chat.evaluate(styleOf, ['.cx-impl-yes', '::before', ['background-color']]);
  const yesRow = await chat.evaluate(styleOf, ['.cx-impl-yes', null, ['background-color']]);
  const green = await chat.evaluate(paintOf, 'var(--cx-accent-fill)');
  const lit = await chat.evaluate(paintOf, 'var(--vscode-list-hoverBackground)');
  const pickedYes = await chat.evaluate(() => { const y = document.querySelector('.cx-impl-yes'); return !!y && y.classList.contains('picked') && y.getAttribute('aria-pressed') === 'true'; });
  check(pickedYes && !!yesMark && yesMark['background-color'] === green && !!yesRow && yesRow['background-color'] === lit,
    'Yes, implement this plan is picked: its row has the list hover background and its number box is filled with the page\'s green', { pickedYes, yesMark, yesRow, green, lit });
  /* Codex's card marks the picked answer with Up and Down arrows at the end of its row: Codex's 12px arrow, drawn
     twice after the row's text, both faint because Yes is both the card's first and its last answer (codex-timeline.css
     .cx-impl-arrows). */
  const arrows = await chat.evaluate(() => {
    const y = document.querySelector('.cx-impl-yes');
    const a = y && y.querySelector('.cx-impl-arrows');
    if (!a) return null;
    const label = y.querySelector('.cx-impl-label');
    const each = [...a.querySelectorAll('.cx-impl-arrow')].map((x) => {
      const svg = x.querySelector('svg');
      const path = svg ? svg.querySelector('path') : null;
      const r = svg ? svg.getBoundingClientRect() : null;
      return { opacity: getComputedStyle(x).opacity, size: r ? `${Math.round(r.width)}x${Math.round(r.height)}` : '', d: path ? path.getAttribute('d').slice(0, 24) : '', w: Math.round(x.getBoundingClientRect().width) };
    });
    return { shown: getComputedStyle(a).visibility === 'visible', afterWords: !!label && a.getBoundingClientRect().left >= label.getBoundingClientRect().right,
      fromEnd: Math.round(y.getBoundingClientRect().right - a.getBoundingClientRect().right), each };
  });
  check(!!arrows && arrows.shown && arrows.afterWords && arrows.fromEnd <= 12 && arrows.each.length === 2 && arrows.each.every((x) => x.opacity === '0.5' && x.size === '12x12' && x.d === 'M5.64375 1.809375c0.2156' && x.w > 0),
    'Up and Down arrows at the end of the picked row, after its text: Codex\'s own 12px arrow, twice and faint', arrows);
  /* While the "Implement this plan?" card waits, it replaces the message box, as on Codex's own page: the box and the
     row under it are not rendered (codex-chrome.css #bottom[data-cx-approval]). */
  const boxOut = await until(() => chat.evaluate(() => { const c = document.getElementById('composer'); const bar = document.getElementById('bottom');
    return !!c && c.getClientRects().length === 0 && !!bar && bar.hasAttribute('data-cx-approval') ? true : null; }), 5000);
  check(!!boxOut, 'while the "Implement this plan?" card waits, the message box and the row under it are not rendered and the card is in their place');
  /* At half the editor's width, the row under the message box, send button included, stays inside the box, as it will
     be once the question is answered. To measure it, the bar's mark is removed and put back before the next frame is
     drawn. */
  const fit = await chat.evaluate(() => {
    const box = document.getElementById('composer');
    if (!box) return null;
    const bar = document.getElementById('bottom');
    const marked = !!bar && bar.hasAttribute('data-cx-approval');
    if (marked) bar.removeAttribute('data-cx-approval');
    const b = box.getBoundingClientRect();
    const out = [...box.querySelectorAll('button, .pill, select, span')].filter((n) => n.getBoundingClientRect().width > 0 && n.getBoundingClientRect().right > b.right + 1)
      .map((n) => `${(n.id || n.className || n.tagName).toString().slice(0, 40)} ${Math.round(n.getBoundingClientRect().right)}`);
    const se = document.scrollingElement || document.documentElement;
    const read = { page: innerWidth, box: Math.round(b.right), width: Math.round(b.width), past: out.slice(0, 6), pageScroll: se.scrollWidth > se.clientWidth };
    if (marked) bar.setAttribute('data-cx-approval', '');
    return read;
  });
  check(!!fit && fit.width > 0 && fit.past.length === 0 && !fit.pageScroll, "at half the editor's width the row under the message box, send button included, fits in the box, and the page does not scroll sideways", fit);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-plan-ask', { given: true, features: ['codex-plan-row'], part: '#workbench\\.parts\\.editor',
    expect: 'Two editors side by side. In the Codex conversation on the left, the message "Plan how refunds are imported.", the reply, and a row "Codex’s plan Import refunds", with "Import refunds" as a blue link; its dot on the timeline at the left is blue and ringed, not green. At the foot of the page is a card "Implement this plan?" with the row "1 Yes, implement this plan" picked like an answer on Codex\'s card: the row is a little lighter than the card, its "1" is in a small green-filled square, and two small faint arrows, up and down, sit at the row\'s right end. Then comes "2" in a small outlined square and "No, and tell Codex what to do differently". The card is in the message box\'s place: under it only the Work locally strip, a bar of its own, and no message box or row of buttons. On the right a tab "Import refunds" shows the plan: the title "Import refunds" and its three numbered steps. No tab named Untitled and no Markdown preview tab.' });
  /* A click on the title with the tab closed opens it again, in front; with it open, brings it to the front. */
  await closePlanTabs(call);
  await until(async () => (planTabs(await call(TABS)).length ? null : true), 5000);
  await clickOn(chat, '#log .plan-row .plan-link');
  const reopened = await until(async () => { const w = await call(TABS); return planTabs(w).length ? w : null; }, 10000);
  check(!!reopened && planTabs(reopened).length === 1 && planTabs(reopened)[0].active && planTabs(reopened)[0].label === 'Import refunds' && !reopened.docs.length
    && !reopened.tabs.some((x) => x.kind === 'text' || /markdown/i.test(x.viewType)) && !reopened.tabs.some((x) => x.dirty),
    'a click on the plan\'s title opens its tab again, in front, with no untitled document and no Markdown preview', reopened);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-plan-tab', { given: true, features: ['codex-plan-row'], part: '#workbench\\.parts\\.editor',
    expect: 'The plan\'s tab "Import refunds" is in front beside the Codex conversation, showing the plan\'s title and its three numbered steps; no tab is named Untitled and none shows a dot for unsaved changes.' });
  await clickOn(chat, '#log .plan-row .plan-link');
  await sleep(800);
  const again = await call(TABS);
  check(planTabs(again).length === 1 && planTabs(again)[0].active, 'clicked with the tab open, the same tab comes to the front and no other opens', again);
  /* Yes: the question goes, the row's dot is green again, and the plan's tab closes. */
  await clickOn(chat, '.cx-impl-yes');
  const answered = await until(async () => {
    const p = await chat.evaluate(() => { const r = document.querySelector('#log .plan-row'); const box = document.getElementById('implementAsk'); return { asked: !!(r && r.dataset.asked), question: !!box && !box.hidden }; });
    const w = await call(TABS);
    return !p.asked && !p.question && !planTabs(w).length ? { p, w } : null;
  }, 10000);
  check(!!answered, 'Yes, implement this plan puts the question away, the row\'s dot back to its own, and closes the plan\'s tab', answered || { tabs: await call(TABS) });
  const boxBack = await until(() => chat.evaluate(() => { const c = document.getElementById('composer'); const bar = document.getElementById('bottom');
    return !!c && c.getClientRects().length > 0 && !!bar && !bar.hasAttribute('data-cx-approval') ? true : null; }), 5000);
  check(!!boxBack, 'and the message box and its row are back on the page');
  await closePlanTabs(call);
  await closeTab(call, uri);
  await narrowFoot(t);
  await tabWords(t);
  await sideFoot(t);
  await dropStandIn(call);
}

/* About as wide as the Codex page of a window of the steps' size whose main side bar is 460 pixels wide, with an editor
   beside the conversation splitting the editor area in two. */
const NARROW_PAGE = 460;

/* In the page: the row under the message box, each part it shows with its box, and whether anything of it, the send
   button included, lies past the box or makes the page scroll sideways. */
function readFoot() {
  const box = document.getElementById('composer');
  const tools = document.getElementById('tools');
  const send = document.getElementById('send');
  if (!box || !tools || !send) return null;
  const b = box.getBoundingClientRect();
  const r = (n) => { const x = n.getBoundingClientRect(); return { left: Math.round(x.left), right: Math.round(x.right), width: Math.round(x.width), top: Math.round(x.top) }; };
  const items = [...tools.children].filter((n) => !n.hidden && !n.classList.contains('spacer') && n.getClientRects().length && n.getBoundingClientRect().width > 0)
    .map((n) => ({ what: String(n.id || n.className || n.tagName).slice(0, 30), words: (n.textContent || '').trim().slice(0, 24), ...r(n), cut: n.scrollWidth > n.clientWidth + 1 }));
  const s = r(send);
  const se = document.scrollingElement || document.documentElement;
  const plan = document.getElementById('planToggle');
  const words = plan ? plan.querySelector('span:not(.codicon)') : null;
  const mode = tools.querySelector('.cx-mode');
  const modeWords = mode ? mode.querySelector('.cx-mode-words') : null;
  const cs = getComputedStyle(tools);
  return { page: innerWidth, box: { left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width) }, items, send: s,
    sendIn: s.width > 0 && s.left >= b.left && s.right <= b.right + 0.5, past: items.filter((x) => x.right > b.right + 1).map((x) => x.what),
    pageScroll: se.scrollWidth > se.clientWidth, plan: !!plan && plan.getBoundingClientRect().width > 0 && plan.getAttribute('aria-pressed') === 'true',
    planWords: !!words && words.getBoundingClientRect().width > 0,
    /* The row's own width, as its container query reads it, and whether the approval mode writes its words. */
    tools: Math.round((tools.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * 100) / 100,
    modeShown: !!mode && !mode.hidden && mode.getBoundingClientRect().width > 0,
    modeWords: !!modeWords && getComputedStyle(modeWords).display !== 'none' ? modeWords.textContent : null,
    modeCut: !!modeWords && getComputedStyle(modeWords).display !== 'none' && modeWords.scrollWidth > modeWords.clientWidth + 1 };
}

/* About the row width at which Codex's composer footer switches its permissions button to its icon. The row is read
   a little narrower and a little wider than this. */
const MODE_ICON_ROW = 440;

/* In the page: Codex's own buttons in the row under the message box, IDE context, Plan and the approval mode, each with
   the words it shows (none where it shows its icon alone) and whether they are cut short; the words the row has given up
   (#tools data-cx-icons); the model's name and whether it is cut; the row's parts with anything in them cut short;
   whether the send button is in the box and the page scrolls sideways; and how the row is laid out (the narrow box's
   lines, a wider row with the line under it, or one line) with its parts by line from the top. */
function readWords() {
  const tools = document.getElementById('tools');
  const box = document.getElementById('composer');
  const send = document.getElementById('send');
  if (!tools || !box || !send) return null;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  const cutIn = (e) => [e, ...e.querySelectorAll('*')].some((x) => x instanceof HTMLElement && shown(x) && getComputedStyle(x).display !== 'inline' && x.scrollWidth > x.clientWidth + 1);
  const btn = (b, words) => {
    if (!shown(b)) return null;
    const w = shown(words) ? words : null;
    return { words: w ? w.textContent.trim() : '', cut: !!w && w.scrollWidth > w.clientWidth + 1, width: Math.round(b.getBoundingClientRect().width) };
  };
  const ide = document.getElementById('ideCtx');
  const plan = document.getElementById('planToggle');
  const mode = tools.querySelector('.cx-mode');
  const model = document.getElementById('model');
  const cs = getComputedStyle(tools);
  const b = box.getBoundingClientRect(), s = send.getBoundingClientRect();
  const se = document.scrollingElement || document.documentElement;
  const name = (e) => (e.classList.contains('model-pill') ? 'model' : e.classList.contains('send-group') ? 'send' : e.id || e.classList[0] || e.tagName);
  const tenth = (n) => Math.round(n * 10) / 10;
  const spacer = tools.querySelector(':scope > .spacer');
  const share = document.querySelector('#ring > .cx-ring-share');
  const mc = mode ? getComputedStyle(mode) : null;
  return { page: innerWidth, tools: Math.round((tools.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * 100) / 100,
    icons: tools.dataset.cxIcons || '',
    /* The room between the row's left and right groups (its spacer), the approval mode's button as it is drawn, the
       share of the context window in use after the context ring, and each part's width. */
    room: spacer ? tenth(spacer.getBoundingClientRect().width) : null,
    modeBox: shown(mode) ? { w: tenth(mode.getBoundingClientRect().width), h: tenth(mode.getBoundingClientRect().height), pad: `${mc.paddingTop} ${mc.paddingRight}`,
      edge: `${mc.borderTopWidth} ${mc.borderTopStyle}`, radius: mc.borderTopLeftRadius, size: mc.fontSize } : null,
    share: shown(share) ? { words: share.textContent, size: getComputedStyle(share).fontSize } : null,
    widths: [...tools.children].filter((x) => shown(x) && !x.classList.contains('spacer')).map((e) => [name(e), tenth(e.getBoundingClientRect().width)]),
    ide: btn(ide, ide && ide.querySelector(':scope > span:not(.codicon)')), plan: btn(plan, plan && plan.querySelector(':scope > span:not(.codicon)')),
    mode: btn(mode, mode && mode.querySelector('.cx-mode-words')),
    model: shown(model) ? { words: model.textContent.trim(), cut: cutIn(model) } : null,
    cutParts: [...tools.children].filter((e) => shown(e) && !e.classList.contains('spacer') && cutIn(e)).map((e) => e.id || e.classList[0] || e.tagName),
    sendIn: s.width > 0 && s.left >= b.left - 0.5 && s.right <= b.right + 0.5, pageScroll: se.scrollWidth > se.clientWidth,
    /* Each part of the row as it is drawn, and the box: whether two meet, one runs past the box, a line is not level. */
    parts: [...tools.children].filter((x) => shown(x) && !x.classList.contains('spacer')).map((e) => {
      const x = e.getBoundingClientRect();
      return { what: name(e), left: x.left, right: x.right, top: x.top, bottom: x.bottom, mid: x.top + x.height / 2 };
    }),
    box: { left: b.left, right: b.right },
    modeAt: shown(mode) ? (() => {
      const x = mode.getBoundingClientRect();
      const inner = [...mode.querySelectorAll('.cx-mode-mark, .cx-mode-words')].filter(shown).map((n) => n.getBoundingClientRect());
      return { mid: x.top + x.height / 2, content: inner.length ? (Math.min(...inner.map((y) => y.top)) + Math.max(...inner.map((y) => y.bottom))) / 2 : null, send: s.top + s.height / 2 };
    })() : null,
    shareAt: shown(share) ? (() => {
      const circle = [...share.parentElement.children].find((c) => c !== share && shown(c));
      const sr = share.getBoundingClientRect(), cr = circle ? circle.getBoundingClientRect() : null;
      return { cut: share.scrollWidth > share.clientWidth + 1, left: sr.left, mid: sr.top + sr.height / 2, circleRight: cr ? cr.right : null, circleMid: cr ? cr.top + cr.height / 2 : null };
    })() : null,
    layout: getComputedStyle(tools, '::before').content !== 'none' ? 'narrow' : tools.dataset.cxLine !== undefined ? 'line' : 'row',
    lines: (() => {
      const out = [];
      for (const e of [...tools.children].filter((x) => shown(x) && !x.classList.contains('spacer'))) {
        const r = e.getBoundingClientRect(), mid = r.top + r.height / 2;
        const line = out.find((l) => Math.abs(l.mid - mid) <= 6);
        if (line) line.parts.push({ what: name(e), left: r.left }); else out.push({ mid, parts: [{ what: name(e), left: r.left }] });
      }
      return out.sort((a, c) => a.mid - c.mid).map((l) => l.parts.sort((a, c) => a.left - c.left).map((x) => x.what));
    })() };
}
/* In the page: whether the row under a message box wider than the narrow box fits on one line with every one of Codex's
   own buttons showing its icon alone, as codex-chrome.js rowLayout tries before it gives the row the line under it:
   every part whole, those in the row's own order on its first line, the last inside the row's padding, and at least
   ROW_KEEP (8px) between its two groups. The row's marks are set so and put back in the same task, so that no frame is
   drawn and no fitting is set off with them (neither script's observers watch those marks). */
function oneLineWithIcons() {
  const tools = document.getElementById('tools');
  if (!tools) return null;
  const was = { icons: tools.dataset.cxIcons, line: tools.dataset.cxLine };
  const px = (v) => parseFloat(v) || 0;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  /* Words cut short in `e`, as codex-chrome.js counts them: not what is out of the flow, set inline, held to a width
     of its own in pixels, or the model pill's loading bar. */
  const cut = (e) => [e, ...e.querySelectorAll('*')].some((x) => {
    if (!(x instanceof HTMLElement) || x.classList.contains('cx-model-shimmer')) return false;
    const c = getComputedStyle(x);
    if (c.position === 'absolute' || c.position === 'fixed' || c.display === 'inline' || c.display === 'none') return false;
    if (/px$/.test(c.maxWidth) && x.clientWidth >= parseFloat(c.maxWidth) - 1) return false;
    return x.scrollWidth - x.clientWidth > 1;
  });
  try {
    tools.dataset.cxIcons = 'ide plan mode';
    delete tools.dataset.cxLine;
    const s = getComputedStyle(tools);
    const edge = tools.getBoundingClientRect().right - px(s.borderRightWidth) - px(s.paddingRight);
    const spacer = tools.querySelector(':scope > .spacer');
    let end = -Infinity, first = null, oneLine = true;
    const cutParts = [];
    for (const e of tools.children) {
      if (!shown(e) || e.classList.contains('spacer')) continue;
      const c = getComputedStyle(e);
      if (c.position === 'absolute' || c.position === 'fixed') continue;
      if (cut(e)) cutParts.push(e.id || e.classList[0] || e.tagName);
      const b = e.getBoundingClientRect();
      if (Number(c.order) === 0) {
        if (!first) first = b;
        else if (b.top >= first.bottom - 1 || b.bottom <= first.top + 1) oneLine = false;
      }
      end = Math.max(end, b.right + px(c.marginRight));
    }
    const room = spacer ? spacer.getBoundingClientRect().width : 0;
    const past = Math.round((end - edge) * 10) / 10;
    return { fits: oneLine && !cutParts.length && end <= edge + 0.05 && room >= 8 - 0.05, oneLine, cutParts, past, room: Math.round(room * 10) / 10 };
  } finally {
    if (was.icons === undefined) delete tools.dataset.cxIcons; else tools.dataset.cxIcons = was.icons;
    if (was.line === undefined) delete tools.dataset.cxLine; else tools.dataset.cxLine = was.line;
  }
}
/* Codex's own buttons as wordsOff leaves them (media/codex-chrome.js): each shown one with its words whole ("IDE
   context", "Plan", "Ask for approval") or none, never cut short; the model's name and every other part whole unless
   all of them show their icons alone; the send button in the box. Which of them keeps its words is wordsOff's, held by
   the unit check codex-panel-idewidth.test.js. */
const WHOLE = { ide: 'IDE context', plan: 'Plan', mode: 'Ask for approval' };
function wordsWhole(r) {
  if (!r) return false;
  const own = ['ide', 'plan', 'mode'].filter((k) => r[k]);
  const each = own.every((k) => !r[k].cut && (r[k].words === '' || r[k].words === WHOLE[k]));
  const allIcons = own.every((k) => r[k].words === '');
  return each && (!r.cutParts.length || allIcons) && r.sendIn && !r.pageScroll;
}

/* The page widths the row is read at; between them the row is drawn on one line, on two lines and in the narrow box. */
const ROW_WIDTHS = [346, 393, 440, 500, 541, 566, 786];
/* Whether the row's parts `r.parts` are laid out cleanly: no two of them meet, none runs past the message box's sides,
   the parts of each line are level (their middles within 1px), each line clear of the one over it, no line holding one
   part alone but the model's name, the send button in the box and the page not scrolling sideways. */
function rowClean(r) {
  if (!r || !Array.isArray(r.parts) || !r.parts.length || !r.box) return false;
  const P = r.parts;
  const meet = (a, c) => a.right > c.left + 0.5 && c.right > a.left + 0.5 && a.bottom > c.top + 0.5 && c.bottom > a.top + 0.5;
  if (P.some((a, i) => P.some((c, j) => j > i && meet(a, c)))) return false;
  if (!P.every((p) => p.left >= r.box.left - 0.5 && p.right <= r.box.right + 0.5)) return false;
  const lines = [];
  for (const p of [...P].sort((a, c) => a.mid - c.mid)) {
    const line = lines.find((l) => Math.abs(l[0].mid - p.mid) <= 6);
    if (line) line.push(p); else lines.push([p]);
  }
  const level = lines.every((l) => l.every((p) => Math.abs(p.mid - l[0].mid) <= 1));
  const apart = lines.every((l, i) => i === 0 || Math.min(...l.map((p) => p.top)) >= Math.max(...lines[i - 1].map((p) => p.bottom)) - 0.5);
  const alone = lines.some((l) => l.length === 1 && l[0].what !== 'model');
  return level && apart && !alone && r.sendIn && !r.pageScroll;
}
/* Whether the approval mode's button stands level with the send button and its icon or words sit in its middle, each
   to within 1px. */
const modeClean = (r) => !!r && !!r.modeAt && r.modeAt.content !== null && Math.abs(r.modeAt.content - r.modeAt.mid) <= 1 && Math.abs(r.modeAt.mid - r.modeAt.send) <= 1;

/* The row under the message box of a Codex page NARROW_PAGE pixels wide, with plan mode on and the sub-agent filter
   shown, as when an editor is opened beside the conversation: it stays in the box, the send button in sight, and the
   page does not scroll sideways; the information, Focus view and sound buttons and the context ring on the line under
   it, so that the model's name and Codex's own buttons' words are whole or their icons alone. A conversation of its
   own, so that the plan's question above is not posted over. */
async function narrowFoot(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for its row under the message box on a narrow page')) return;
  let { chat } = opened;
  const pressed = () => chat.evaluate(() => { const b = document.getElementById('planToggle'); return b && !b.hidden && b.getAttribute('aria-pressed') === 'true' ? true : null; });
  const offered = await until(() => chat.evaluate(() => { const b = document.getElementById('planToggle'); return b && !b.hidden ? true : null; }), 15000);
  if (offered && !(await pressed())) await chat.evaluate(() => document.getElementById('planToggle').click());
  if (!check(!!(await until(pressed, 10000)), 'plan mode is on, for the narrow row')) { await closeTab(call, opened.uri); return; }
  /* A turn that ran a sub-agent, so that the row has the filter of whose messages to show. */
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  await post(chat, viewOf([
    { type: 'userMessage', text: 'Look through the importers, then plan the refunds.', at: at(1) },
    { type: 'turnStart', turnId: 'nf1', at: at(1) },
    { type: 'subagent', childId: 'nf-explorer', title: 'Explorer', status: 'running', at: at(2) },
    { type: 'subagent', childId: 'nf-explorer', title: 'Explorer', status: 'done', at: at(3) },
    { type: 'text', delta: 'The importers share one reader, so the refunds can use it too.', at: at(4) },
    { type: 'turnEnd', turnId: 'nf1', reason: 'endTurn', at: at(5) },
  ], now));
  const filter = await until(() => chat.evaluate(() => { const b = document.getElementById('subBtn'); return b && !b.hidden && b.getBoundingClientRect().width > 0 ? b.textContent : null; }), 10000);
  if (!check(filter === 'Agents · 1', 'the row has the sub-agent filter, Agents · 1', filter)) { await closeTab(call, opened.uri); return; }
  /* The conversation's group NARROW_PAGE wide, an empty group beside it: the share of the editor area that gives that,
     measured once more on the page itself. */
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  let share = await page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.8, Math.max(0.15, w / all)) : 0.4; }, NARROW_PAGE);
  await layout(share);
  chat = (await frameWith(page, 'body[data-agent="Codex"] #input', 20000)) || chat;
  const first = await until(() => chat.evaluate(() => (innerWidth > 0 ? innerWidth : null)), 5000);
  if (first && Math.abs(first - NARROW_PAGE) > 4) {
    share = Math.min(0.8, Math.max(0.15, share * NARROW_PAGE / first));
    await layout(share);
  }
  const foot = await until(async () => { const f = await chat.evaluate(readFoot); return f && Math.abs(f.page - NARROW_PAGE) <= 12 ? f : null; }, 10000)
    || await chat.evaluate(readFoot);
  check(!!foot && Math.abs(foot.page - NARROW_PAGE) <= 12 && foot.plan && foot.items.some((x) => x.what === 'subBtn') && foot.sendIn && !foot.past.length && !foot.pageScroll,
    `on a Codex page about ${NARROW_PAGE} pixels wide, with plan mode on and the sub-agent filter, the row under the message box stays in the box, the send button in sight, and the page does not scroll sideways`, foot);
  check(!!foot && foot.modeShown && (foot.modeWords === null || (foot.modeWords === WHOLE.mode && !foot.modeCut)),
    'there the approval mode shows, as its whole words or its icon alone', foot && { tools: foot.tools, modeShown: foot.modeShown, modeWords: foot.modeWords, modeCut: foot.modeCut });
  const split = await until(async () => { const r = await chat.evaluate(readWords); return r && wordsWhole(r) && r.model && !r.model.cut && rowClean(r) ? r : null; }, 8000)
    || await chat.evaluate(readWords);
  check(!!split && wordsWhole(split) && !!split.model && !split.model.cut && rowClean(split),
    'there no two parts of the row touch, all stay inside the box, each line is level and clear of the next, no button is on a line by itself, and the model\'s name and the words of Plan, IDE context and the approval mode are whole or their icons alone', split);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-plan-narrow', { given: true, features: ['codex-narrow-footer'], part: '#workbench\\.parts\\.editor',
    expect: `The editor area split in two: on the left a Codex conversation about ${NARROW_PAGE} pixels wide, the message "Look through the importers, then plan the refunds." and its reply; on the right an empty editor group. Under the conversation's message box's field, inside its rounded border, two lines. The first: +, /, the model's whole name, the Plan switch as a lightbulb with its word or alone, the IDE context switch as its icon with its whole words or alone where it is on, a pill "Agents · 1", then the approval mode as a small hand icon alone, with no words after it, and the round send button at the right end. The second: the information, Focus view and sound buttons at its left, then the round context ring after them. No word is cut short, nothing of the rows is cut off at the box's right edge, and the page has no horizontal scroll bar along its bottom.` });
  /* Each side of MODE_ICON_ROW, about where the approval mode switches to its icon. Each row width is reached by
     setting the page to that width plus `aside`, which is the same at any width. */
  const aside = foot ? foot.page - foot.tools : 0;
  for (const [want, name] of [[MODE_ICON_ROW - 6, 'icon'], [MODE_ICON_ROW + 14, 'words']]) {
    if (!aside) break;
    const pageWant = Math.round(want + aside);
    const all = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    if (all > 0) await layout(Math.min(0.85, Math.max(0.15, pageWant / all)));
    chat = (await frameWith(page, 'body[data-agent="Codex"] #input', 20000)) || chat;
    const got = await until(async () => { const f = await chat.evaluate(readFoot); return f && Math.abs(f.page - pageWant) <= 4 ? f : null; }, 10000) || await chat.evaluate(readFoot);
    const iconOnly = name === 'icon';
    const words = await chat.evaluate(readWords);
    check(!!got && got.modeShown && wordsWhole(words) && rowClean(words) && got.sendIn && !got.pageScroll,
      `a row ${want}px wide, just ${iconOnly ? 'under' : 'over'} ${MODE_ICON_ROW}px, shows the approval mode, Plan and IDE context each with its words whole or its icon alone, with the row's parts clear of each other and the send button in the box`,
      got && { page: got.page, tools: got.tools, modeWords: got.modeWords, sendIn: got.sendIn, past: got.past, pageScroll: got.pageScroll, words });
    await pointerAway(chat);
    await quiet(call);
    if (iconOnly) {
      await shot('cx-tl-plan-mode-icon', { given: true, features: ['codex-narrow-approval-icon'], part: '#workbench\\.parts\\.editor',
        expect: `The editor area split in two, a Codex conversation on the left a little wider than before, its row under the message box ${want} pixels wide. In that row the approval mode is a small hand icon alone, with no words after it, right before the round send button at the right end, inside the box.` });
    } else {
      await shot('cx-tl-plan-mode-words', { given: true, features: ['codex-narrow-approval-icon'], part: '#workbench\\.parts\\.editor',
        expect: `The editor area split in two, a Codex conversation on the left, its row under the message box ${want} pixels wide. In that row the approval mode, right before the round send button at the right end inside the box, is its whole words "Ask for approval" with no icon before them, or a small hand icon alone where the row has no room for them; the Plan switch and IDE context are each a whole word after their icon or their icon alone. No button's words are cut short to a few letters and an ellipsis.` });
    }
  }
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  await closeTab(call, opened.uri);
}

/* The least gap between the two groups of a one-line row; with less, they read as one run of buttons. */
const GROUP_ROOM = 4;

/* The widths of a Codex conversation's page in an editor tab beside an editor where, before, IDE context's words were
   cut to a letter ("I.") and to half of them and an ellipsis ("IDE cont..."), and the others the official footer was
   read at. */
const TAB_WIDTHS = [541, 500, ...ROW_WIDTHS.filter((w) => w !== 541 && w !== 500)];
/* Pages wider than the narrow box at which the row is read for one line, or for the line under it only where one line
   has no room even with every word given up, and those of them at which a pill comes into it: at 440 the row has
   no room for one more part. */
const ONE_LINE_WIDTHS = [440, 541, 786];
const PILL_WIDTHS = [541, 786];

/* A new Codex conversation in an editor tab, a turn in it, an empty editor group beside it, its page TAB_WIDTHS
   pixels wide: each of IDE context, Plan and the approval mode shows its words whole or its icon alone (wordsWhole),
   the model's name whole, and the row laid out cleanly (rowClean, modeClean). */
async function tabWords(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for its row under the message box in an editor tab')) return;
  let { chat } = opened;
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  const events = [
    { type: 'userMessage', text: 'Which importer reads the refunds file?', at: at(1) },
    { type: 'turnStart', turnId: 'tw1', at: at(1) },
    { type: 'text', delta: 'The CSV importer reads it.', at: at(3) },
    { type: 'turnEnd', turnId: 'tw1', reason: 'endTurn', at: at(4) },
  ];
  await post(chat, viewOf(events, now));
  await until(() => chat.evaluate(() => { const m = document.querySelector('#tools .cx-mode'); const model = document.getElementById('model'); return m && !m.hidden && model && !/Loading/.test(model.textContent) ? true : null; }), 20000);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  /* The side bar on the right, which an earlier step may have left open with the chat view in it, takes room the editor
     area needs for the widest page beside an empty group, which VS Code keeps above a minimum width: it is closed while
     the page is measured and opened again after. */
  const auxShown = () => page.locator(AUX).first().isVisible().catch(() => false);
  const auxWas = await auxShown();
  if (auxWas) {
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
    await until(async () => (!(await auxShown()) ? true : null), 5000);
  }
  const all = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
  const widest = Math.max(...TAB_WIDTHS, 786);
  check(!(await auxShown()) && all > widest, `the editor area has no side bar open at its right while the page is measured, for a page ${widest} pixels wide beside an empty group`,
    { editor: Math.round(all), sideBarWasOpen: auxWas, sideBarOpen: await auxShown() });
  /* The conversation's group `want` pixels wide, an empty one beside it. */
  const toWidth = async (want) => {
    let share = all > 0 ? Math.min(0.85, Math.max(0.15, want / all)) : 0.45;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      chat = (await frameWith(page, 'body[data-agent="Codex"] #input', 20000)) || chat;
      const w = await until(() => chat.evaluate(() => (innerWidth > 0 ? innerWidth : null)), 5000);
      if (w && Math.abs(w - want) <= 2) break;
      if (w) share = Math.min(0.85, Math.max(0.15, share * want / w));
    }
  };
  try {
    for (const want of TAB_WIDTHS) {
      let got = null;
      await toWidth(want);
      await pointerAway(chat);
      const good = (r) => r && Math.abs(r.page - want) <= 3 && wordsWhole(r) && !!r.model && !r.model.cut && rowClean(r);
      got = (await until(async () => { const r = await chat.evaluate(readWords); return good(r) ? r : null; }, 8000))
        || await chat.evaluate(readWords);
      check(!!got && Math.abs(got.page - want) <= 3 && wordsWhole(got),
        `a Codex conversation's page ${want} pixels wide in an editor tab: IDE context, Plan and the approval mode each show their words whole or their icon alone, none cut short, the send button in the box`, got);
      check(!!got && !!got.model && !got.model.cut, "there the model's name is whole", got);
      check(!!got && rowClean(got), "there no two parts of the row touch, all stay inside the box, each line is level and clear of the next, and no button is on a line by itself", got);
      check(modeClean(got), "there the approval mode's button is level with the send button, its icon or words in its middle", got && { modeBox: got.modeBox, modeAt: got.modeAt, words: got.mode && got.mode.words });
      if (got) console.log(`  note  editor tab ${got.page}px (row ${got.tools}px): ${got.layout}, lines ${JSON.stringify(got.lines)}, model "${got.model ? got.model.words : ''}", approval "${got.mode ? got.mode.words : ''}", IDE context "${got.ide ? got.ide.words : ''}", room ${got.room}, approval button ${JSON.stringify(got.modeBox)}, widths ${JSON.stringify(got.widths)}`);
      if (want !== 541 && want !== 500) continue;
      await quiet(call);
      const look = { features: ['codex-row-words-whole'], part: '#workbench\\.parts\\.editor',
        expect: `The editor area split in two: on the left a Codex conversation about ${want} pixels wide, the message "Which importer reads the refunds file?" and its reply "The CSV importer reads it."; on the right an empty editor group. Under the message box's field one line of buttons, inside the box and level: +, /, the model's whole name, IDE context as its icon alone or with its whole words "IDE context", the information, Focus view and sound buttons and the round context ring, then at the right end the approval mode as its whole words "Ask for approval" or a small hand icon alone, and the round send button. No second line of buttons under it, and no button's words are cut short to a letter or two, or to half of them and an ellipsis.` };
      if (want === 541) await shot('cx-tl-plan-tab-541', { ...look, given: true }); else await shot('cx-tl-plan-tab-500', { ...look, given: true });
    }
    /* Wider than the narrow box the row stays on one line, as Codex's composer footer does from 1074 down to 274 pixels:
       Codex's own buttons give up their words before any part takes a line under the row, which this extension's own
       buttons take only where one line has no room for them even then. A pill the agent map shows
       of its own ("1 agent") coming into the row leaves it on one line and the message box as high as it was. */
    const boxHigh = () => chat.evaluate(() => Math.round(document.getElementById('composer').getBoundingClientRect().height * 10) / 10);
    const mapOf = (subs) => chat.evaluate((list) => window.postMessage({ type: 'agentMap', shown: list.length > 0, me: { title: 'This one', dot: 'stopped' },
      subagents: list.map((x) => ({ ...x, startMs: Date.now() - 5000, lastActiveMs: Date.now() })), background: [], detached: [], runs: [], now: Date.now() }, '*'), subs);
    const pillWords = () => chat.evaluate(() => {
      const bg = document.getElementById('background');
      const summary = bg ? bg.querySelector(':scope > summary') : null;
      return bg && !bg.hidden && summary && bg.getBoundingClientRect().width > 0 ? summary.textContent.replace(/\s+/g, ' ').trim() : '';
    });
    for (const want of ONE_LINE_WIDTHS) {
      await toWidth(want);
      await pointerAway(chat);
      const laid = (r) => r && Math.abs(r.page - want) <= 3 && rowClean(r) && wordsWhole(r);
      /* On one line, or on two only where one line has no room even with every one of Codex's own buttons as its icon
         alone (oneLineWithIcons): the line under the row comes after the icons, never before them. */
      const read = async () => {
        const r = await chat.evaluate(readWords);
        return r && r.layout === 'line' ? { ...r, iconsLine: await chat.evaluate(oneLineWithIcons).catch(() => null) } : r;
      };
      const right = (r) => laid(r) && (r.layout === 'row' || (r.layout === 'line' && !!r.iconsLine && !r.iconsLine.fits));
      const one = (await until(async () => { const r = await read(); return right(r) ? r : null; }, 8000)) || await read();
      check(right(one),
        `a Codex conversation's page ${want} pixels wide in an editor tab: the row under the message box on one line, Codex's own buttons showing only their icons where their labels do not fit, and on two lines only where even with all of them as their icons the row has no room on one`,
        one && { page: one.page, layout: one.layout, lines: one.lines, icons: one.icons, room: one.room, iconsLine: one.iconsLine, widths: one.widths });
      if (one && one.layout === 'line') console.log(`  note  editor tab ${one.page}px: the line under the row, as one line with every icon alone would ${one.iconsLine ? `end ${one.iconsLine.past}px past the row, ${one.iconsLine.room}px between its groups` : 'not be read'}`);
      if (!PILL_WIDTHS.includes(want)) continue;
      const high = await boxHigh();
      await mapOf([{ key: 'subagent:cl-explorer', kind: 'subagent', id: 'cl-explorer', title: 'Explorer', dot: 'running', ended: false }]);
      const words = await until(async () => { const w = await pillWords(); return /^1 agent$/.test(w) ? w : null; }, 5000);
      const withPill = (await until(async () => { const r = await chat.evaluate(readWords); return words && laid(r) && r.layout === 'row' ? r : null; }, 5000)) || await chat.evaluate(readWords);
      const highWith = await boxHigh();
      check(!!words && !!withPill && laid(withPill) && withPill.layout === 'row' && Math.abs(highWith - high) <= 0.5,
        `there the agent map's pill "1 agent" coming into the row keeps it on one line and the message box ${high}px high`,
        { pill: words || await pillWords(), high, highWith, layout: withPill && withPill.layout, lines: withPill && withPill.lines, icons: withPill && withPill.icons });
      if (withPill) console.log(`  note  editor tab ${withPill.page}px with the pill "${words}": ${withPill.layout}, lines ${JSON.stringify(withPill.lines)}, icons "${withPill.icons}", box ${high} -> ${highWith}`);
      await mapOf([]);
      await until(async () => (!(await pillWords()) ? true : null), 5000);
    }
    /* The share of the window in use, after the context ring as the official panel's meter shows it. */
    const used = viewOf(events, now);
    await post(chat, { ...used, head: { ...used.head, contextPct: 2 } });
    for (const want of [786, 541]) {
      await toWidth(want);
      await pointerAway(chat);
      const good = (r) => r && Math.abs(r.page - want) <= 3 && !!r.share && rowClean(r) && wordsWhole(r);
      const got = (await until(async () => { const r = await chat.evaluate(readWords); return good(r) ? r : null; }, 8000)) || await chat.evaluate(readWords);
      const sa = got && got.shareAt;
      check(!!got && !!got.share && got.share.words === '2%' && !!sa && !sa.cut && sa.circleRight !== null && sa.left >= sa.circleRight - 0.5 && Math.abs(sa.mid - sa.circleMid) <= 1
        && rowClean(got) && wordsWhole(got),
        `${want} pixels wide with 2% of the window in use, the context ring has "2%" after it in full, clear of the ring's circle and level with it, and the row's parts are clear of each other`, got);
      if (got && got.layout === 'row') check(got.room >= GROUP_ROOM, `there the row on one line keeps at least ${GROUP_ROOM}px between its two groups, not crowded into one run`, { room: got.room, widths: got.widths });
      if (got) console.log(`  note  editor tab ${got.page}px with 2% in use: ${got.layout}, lines ${JSON.stringify(got.lines)}, share ${JSON.stringify(got.share)}, room ${got.room}`);
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await closeTab(call, opened.uri);
    if (auxWas && !(await auxShown())) await call('await vscode.commands.executeCommand("workbench.action.toggleAuxiliaryBar"); return true;').catch(() => {});
  }
}

/* A new Codex conversation's page in the side bar, as wide as the Claude Code panel's side bar is in a window of common
   size and narrower, and the side bar part the pictures show. */
const SIDE_WIDE = 289;
const SIDE_MID = 262;
const SIDE_NARROW = 240;
const AUX = '#workbench\\.parts\\.auxiliarybar';

/* In the page: the parts the row under the message box shows, the send button's group as its approval mode and send
   button, by line from the top, each line's left to right; their tops and heights; the approval mode's words, icon and
   hover's words; and whether the send button is inside the box. */
function readSideRow() {
  const tools = document.getElementById('tools');
  const box = document.getElementById('composer');
  const send = document.getElementById('send');
  const mode = tools ? tools.querySelector('.cx-mode') : null;
  if (!tools || !box || !send || !mode) return null;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  const name = (e) => (e.classList.contains('cx-mode') ? 'mode' : e.classList.contains('model-pill') ? 'model' : e.id || e.classList[0] || e.tagName);
  const parts = [...tools.children].filter((e) => !e.classList.contains('spacer') && shown(e))
    .flatMap((e) => (e.classList.contains('send-group') ? [...e.children].filter(shown) : [e]))
    .map((e) => { const r = e.getBoundingClientRect(); return { what: name(e), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), height: Math.round(r.height), mid: r.top + r.height / 2 }; });
  const lines = [];
  for (const p of [...parts].sort((a, b) => a.mid - b.mid)) {
    const line = lines.find((l) => Math.abs(l.mid - p.mid) <= 6);
    if (line) line.parts.push(p); else lines.push({ mid: p.mid, parts: [p] });
  }
  lines.forEach((l) => l.parts.sort((a, b) => a.left - b.left));
  const words = mode.querySelector('.cx-mode-words');
  const icon = mode.querySelector('.cx-mode-mark');
  const svg = icon && icon.querySelector('svg');
  const b = box.getBoundingClientRect(), s = send.getBoundingClientRect();
  const cs = getComputedStyle(tools);
  const tip = document.querySelector('.cx-tip[role="tooltip"]');
  /* This extension's own buttons the page has, and those of them in the … button's menu (composer-fit.js fold). */
  const own = ['infoBtn', 'focusBtn', 'sound'].filter((id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.parentElement === tools; });
  const folded = own.filter((id) => document.getElementById(id).hasAttribute('data-folded'));
  return { page: innerWidth, tools: Math.round((tools.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * 100) / 100,
    lowered: tools.dataset.lowered || '', lines: lines.map((l) => l.parts.map((p) => p.what)), own, folded,
    tops: lines.map((l) => l.parts.map((p) => `${p.what} ${p.top}+${p.height}`)),
    mode: { words: shown(words) ? words.textContent : '', cut: shown(words) && words.scrollWidth > words.clientWidth + 1, icon: shown(icon), mark: shown(icon) && svg ? svg.outerHTML : '', markBox: shown(icon) ? [Math.round(icon.getBoundingClientRect().width), Math.round(icon.getBoundingClientRect().height)] : null,
      width: Math.round(mode.getBoundingClientRect().width * 10) / 10, height: Math.round(mode.getBoundingClientRect().height * 10) / 10, label: mode.getAttribute('aria-label') || '',
      /* The boxes of the button and of its icon, and the send button's middle: whether the icon has room round it and
         sits in the middle, and the button is level with the send button. */
      at: (() => { const m = mode.getBoundingClientRect(), i = shown(icon) ? icon.getBoundingClientRect() : null;
        return { left: m.left, right: m.right, top: m.top, bottom: m.bottom, mid: m.top + m.height / 2, icon: i ? { left: i.left, right: i.right, top: i.top, bottom: i.bottom, mid: i.top + i.height / 2, midX: i.left + i.width / 2 } : null, send: s.top + s.height / 2 }; })() },
    /* Each part as it is drawn, the send button's group taken apart into the approval mode and the send button. */
    parts: parts.map((p) => ({ what: p.what, left: p.left, right: p.right, top: p.top, bottom: p.top + p.height, mid: p.mid })),
    box: { left: b.left, right: b.right },
    tip: tip ? tip.textContent.trim() : '',
    sendIn: s.width > 0 && s.left >= b.left - 0.5 && s.right <= b.right + 0.5 && s.top >= b.top - 0.5 && s.bottom <= b.bottom + 0.5,
    past: parts.filter((p) => p.right > b.right + 1 || p.left < b.left - 1).map((p) => p.what) };
}

/* `three`: the page has this extension's own buttons (information, Focus view and sound), each in the
   row or, where the row has no room for them, in the … button's menu with the … button in the row, none left out
   without a place in it (composer-fit.js fold). */
function sideRowClean(r, three = false) {
  if (!r || !r.lines.length) return false;
  const down = r.lines[r.lines.length - 1];
  const inRow = (x) => r.lines.some((l) => l.includes(x));
  return rowClean({ ...r, pageScroll: false }) && !r.past.length && down[0] === 'attach' && down.slice(-2).join(' ') === 'mode send'
    && (r.mode.words === '' ? r.mode.icon : r.mode.words === WHOLE.mode && !r.mode.cut)
    && (!three || ((r.own || []).length >= 3 && r.own.every((x) => inRow(x) || ((r.folded || []).includes(x) && inRow('toolsMore')))));
}

/* The side bar's new Codex conversation, SIDE_WIDE and SIDE_NARROW pixels wide: one line of buttons under the model's
   name, the approval mode only its icon, its hover still Change permissions, the send button in the box. */
async function sideFoot(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const state = () => ext('return api.test.sidebar();');
  const where = await state();
  if (!check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'the chat view is in the secondary side bar, for a new Codex conversation there', where)) return;
  const engineWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("engine"); return i ? i.globalValue : undefined;');
  const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  /* The frame of the side bar's own page that has `selector`, of a Codex page: the one whose webview lies over the side
     bar. */
  const inSide = (selector, ms) => until(async () => {
    const area = await page.locator(AUX).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector)) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== 'Codex') continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* The side bar dragged by its left edge until it is `want` pixels wide; its width then. */
  const widthTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate(() => {
        const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
      });
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 1) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    }
    return page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
  };
  const widthWas = await page.evaluate(() => { const e = document.getElementById('workbench.parts.auxiliarybar'); return e ? Math.round(e.getBoundingClientRect().width) : 0; });

  await useStandIn(call);
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  await setEngine('codex');
  await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
  const f = await inSide('#input', 45000);
  /* The width a closed side bar opens at, which VS Code keeps for it: the one it gets back before it is closed again. */
  const openedAt = widthWas ? 0 : await page.evaluate(() => { const e = document.getElementById('workbench.parts.auxiliarybar'); return e ? Math.round(e.getBoundingClientRect().width) : 0; });
  try {
    if (!check(!!f, 'with Codex for new conversations, the side bar shows a new Codex conversation\'s page', await state())) return;
    const ready = await until(() => f.evaluate(() => {
      const m = document.querySelector('#tools .cx-mode');
      const model = document.getElementById('model');
      return m && !m.hidden && model && !/Loading/.test(model.textContent) ? true : null;
    }), 20000);
    check(!!ready, 'its approval mode and model are drawn', await f.evaluate(readSideRow));
    for (const want of [SIDE_WIDE, SIDE_MID, SIDE_NARROW]) {
      const got = await widthTo(want);
      check(Math.abs(got - want) <= 1, `the secondary side bar is dragged to ${want} pixels`, got);
      await pointerAway(f);
      const three = want !== SIDE_NARROW;
      const r = (await until(async () => { const x = await f.evaluate(readSideRow); return x && Math.abs(x.page - want) <= 4 && sideRowClean(x, three) ? x : null; }, 10000))
        || await f.evaluate(readSideRow);
      check(sideRowClean(r, three),
        `${want} pixels wide, no two parts of the new Codex conversation's row touch, all stay inside the box, each line is level and no button is on a line by itself; the last line starts with + and ends with the approval mode and then the send button; the approval mode shows its words whole or its icon alone, and the send button is in the box${three ? '; each of the information, Focus view and sound buttons is in the row or in the … button\'s menu with the … button in the row' : ''}`, r);
      if (r) console.log(`  note  side bar ${r.page}px (row ${r.tools}px): lines ${JSON.stringify(r.lines)}, lowered "${r.lowered}", in the … menu ${JSON.stringify(r.folded || [])}`);
      const hand = r && r.mode && { ...ICONS.against(r.mode.mark, 'hand'), box: r.mode.markBox };
      check(!!hand && hand.same && !!hand.box && Math.abs(hand.box[0] - hand.box[1]) <= 1,
        `${want} pixels wide, the approval mode's icon is Codex's hand for Ask for approval, in a square box`, hand);
      const ma = r && r.mode && r.mode.at;
      /* Fails for a hand crowding the button's edge or off its middle, and a button riding high or low of the send button. */
      check(!!ma && !!ma.icon && ma.icon.left - ma.left >= 2 && ma.right - ma.icon.right >= 2 && ma.icon.top - ma.top >= 2 && ma.bottom - ma.icon.bottom >= 2
        && Math.abs(ma.icon.mid - ma.mid) <= 1 && Math.abs(ma.icon.midX - (ma.left + ma.right) / 2) <= 1 && Math.abs(ma.mid - ma.send) <= 1,
        `${want} pixels wide, the approval mode as its icon alone has room round its hand, which sits in its middle, and the button stands level with the send button`, r && { width: r.mode.width, height: r.mode.height, at: ma });
      if (want === SIDE_MID) continue;
      /* Its hover, the same at every width. */
      await f.hover('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
      const tip = await until(async () => { const x = await f.evaluate(readSideRow); return x && x.tip ? x.tip : null; }, 5000);
      check(tip === 'Change permissions', `and its hover there says Change permissions`, tip);
      /* The pointer off it inside the page: a hover box stays where the pointer leaves the page's frame straight from it. */
      await pointerAway(f);
      await until(async () => { const x = await f.evaluate(readSideRow); return x && !x.tip ? true : null; }, 3000);
      /* Its menu there. */
      const { readMenu: menuOf } = require('./cx-apprmenu');
      await f.click('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
      const m = (await until(async () => { const x = await f.evaluate(menuOf); return x && x.rows.length >= 3 ? x : null; }, 8000)) || await f.evaluate(menuOf);
      const ticked = m ? m.rows.filter((x) => x.tick) : [];
      const tick = ticked[0] && ICONS.against(ticked[0].tick, 'tick');
      const ground = m ? (/\/\s*([\d.]+)\s*\)$/.exec(m.bg) || /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(m.bg)) : null;
      const opaque = !!m && (ground ? Number(ground[1]) : (/^rgb\(/.test(m.bg) ? 1 : 0)) >= 0.8;
      check(!!m && opaque && m.left >= 4 && m.right >= 4 && m.rows.every((x) => !x.descCut)
        && ticked.length === 1 && ticked[0].current && !!tick && tick.same,
        `${want} pixels wide, the approval mode's menu has a background the page does not show through, inside the side bar with room at either side, no description cut short, the mode in use checked with Codex's checkmark`,
        m && { page: m.page, w: m.w, left: m.left, right: m.right, border: m.border, radius: m.radius, bg: m.bg, rows: m.rows.map((x) => [x.name, x.descCut, x.descLines, !!x.tick]) });
      if (m) console.log(`  note  side bar ${m.page}px: approval menu ${m.w}px wide, ${m.left}px from the left and ${m.right}px from the right, rows ${JSON.stringify(m.rows.map((x) => [x.name, x.h, x.descLines]))}`);
      await page.keyboard.press('Escape');
      await until(() => f.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? null : true)), 3000);
      /* Escape gives the approval mode the focus back, and its hover box comes up again over the line above it: the
         focus and the pointer off it, so that the picture has the whole row. */
      await f.evaluate(() => { const a = document.activeElement; if (a && a !== document.body && typeof a.blur === 'function') a.blur(); });
      await pointerAway(f);
      const bare = await until(async () => { const x = await f.evaluate(readSideRow); return x && !x.tip ? true : null; }, 3000);
      check(!!bare, `${want} pixels wide, once its menu is closed no hover box of the approval mode is left over the row for the picture`);
      await quiet(call);
      if (want === SIDE_WIDE) {
        await shot('cx-tl-plan-side-289', { features: ['codex-narrow-approval-icon'], part: AUX,
          expect: `The secondary side bar, ${SIDE_WIDE} pixels wide, with a new Codex conversation: "Work locally" over the message box, "Do anything" in it. Under its field two lines: on top the model's name with its effort and IDE context as its icon alone after it; under that one line of buttons, + at the left, then /, the round context ring, the information, Focus view and sound buttons, and the round send button at the right end with the approval mode right before it as a small hand icon alone, no words after it. None of those buttons wraps onto a line of its own, and the send button is whole inside the box's rounded border.` });
      } else {
        await shot('cx-tl-plan-side-240', { features: ['codex-narrow-approval-icon'], part: AUX,
          expect: `The secondary side bar, ${SIDE_NARROW} pixels wide, with a new Codex conversation. Under the message box's field two lines, not three: on top the model's name with its effort, then the context ring, moved up there, and IDE context as its icon alone; under it one line of buttons, + at the left, then / and the other buttons that have room, and the round send button at the right end with the approval mode right before it as a small hand icon alone, no words after it. No button stands on a line of its own over the model's name, and the send button is whole inside the box's rounded border.` });
      }
    }
    /* Wider, at the widths the editor tab's row is read at, as far as the window lets the side bar go: the words whole
       or their icons alone, and nothing rough in the row's layout. */
    for (const want of ROW_WIDTHS) {
      const got = await widthTo(want);
      if (Math.abs(got - want) > 2) { check(true, `the secondary side bar does not go to ${want} pixels in this window (${got})`); continue; }
      await pointerAway(f);
      const good = (x) => x && Math.abs(x.page - want) <= 4 && wordsWhole(x) && !!x.model && !x.model.cut && rowClean(x);
      const r = (await until(async () => { const x = await f.evaluate(readWords); return good(x) ? x : null; }, 8000)) || await f.evaluate(readWords);
      check(!!r && wordsWhole(r) && !!r.model && !r.model.cut,
        `the side bar's new Codex conversation ${want} pixels wide: the model's name whole, the approval mode, Plan and IDE context each with its words whole or its icon alone`, r);
      check(!!r && rowClean(r), "and no two parts of its row touch, all stay inside the box, each line is level and clear of the next, and no button is on a line by itself", r);
      check(modeClean(r), "and its approval mode's button level with the send button, its icon or words in its middle", r && { modeBox: r.modeBox, modeAt: r.modeAt, words: r.mode && r.mode.words });
      if (r && r.layout === 'row') check(r.room >= GROUP_ROOM, `and on its one line at least ${GROUP_ROOM}px between the row's two groups, not crowded into one run`, { room: r.room, widths: r.widths });
      if (r) console.log(`  note  side bar ${r.page}px (row ${r.tools}px): ${r.layout}, lines ${JSON.stringify(r.lines)}, model "${r.model ? r.model.words : ''}", approval "${r.mode ? r.mode.words : ''}", IDE context "${r.ide ? r.ide.words : ''}", room ${r.room}, approval button ${JSON.stringify(r.modeBox)}, widths ${JSON.stringify(r.widths)}`);
    }
  } finally {
    /* The side bar as wide as it was, or, where it was not open, back at the width it opened at and closed again: a wide
       one left open would squeeze the editor area of the steps after this one, and so would a closed one that VS Code
       opens at the widest width dragged here. */
    const back = widthWas || openedAt;
    if (back) {
      const got = await widthTo(back);
      check(Math.abs(got - back) <= 2, `the secondary side bar is dragged back to the ${back} pixels it ${widthWas ? 'had' : 'opened at'}`, got);
    }
    if (!widthWas) {
      await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
      const shut = await until(async () => (!(await page.locator(AUX).first().isVisible().catch(() => false)) ? true : null), 5000);
      check(!!shut, 'and closed again, as it was before the step');
    }
    await setEngine(engineWas);
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  }
}

/* ---------- cx-tl-cards ---------- */

/* A PNG of `w` by `h` pixels, dark blue with a light band across its middle, for the row of an image looked at. */
function pngOf(w, h) {
  const zlib = require('zlib');
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const rows = [];
  for (let y = 0; y < h; y++) {
    rows.push(0);
    for (let x = 0; x < w; x++) rows.push(...(Math.abs(y - h / 2) < h / 6 ? [200, 220, 240] : [30, 60, 110]));
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]);
}
const FILES = [['src/refunds/import.js', 'update', 14, 3], ['src/refunds/rows.js', 'add', 22, 0], ['test/refunds.test.js', 'add', 30, 0],
  ['docs/refunds.md', 'update', 4, 1], ['src/ledger/totals.js', 'update', 2, 2]];

/* Whether a box read as `n` ({ edgeWidth }, its computed border-top-width) has the 1px edge Codex's page gives the change
   card and its View changes, as the screen draws it where one screen pixel is `px` page pixels: a whole number of
   screen pixels, 1.44px in a window zoomed to level -2 (lib/screen-px.js). */
const cardEdgeOk = (n, px = 1) => !!n && SP.isEdge(n.edgeWidth, 1, px);

async function cards(t) {
  const { call, check, shot, until, sleep, folder } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for its cards')) return;
  const { chat, uri } = opened;
  /* The turns below are posted once the conversation's own view has reached the page, since that view would draw over
     them. */
  const settled = await pageSettled(t, chat);
  if (!check(settled.script && settled.answered, 'the extension has answered the new page', settled)) { await closeTab(call, uri); await dropStandIn(call); return; }
  const image = path.join(folder, 'cx-tl-screenshot.png');
  fs.writeFileSync(image, pngOf(96, 64));
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  const events = [
    { type: 'other', kind: 'forkedFrom', id: 'forked:cx-tl', title: 'Continued from chat', status: 'done', detail: { sourceId: 'thr_cx_tl_source', sourceTitle: 'Import bank statements' }, at: at(1) },
    { type: 'other', kind: 'modelChanged', id: 'modelChanged:cx-tl', title: 'Model changed from GPT-5.4 to GPT-5.5.', text: 'Switching models mid-chat may affect response quality and compact context',
      detail: { fromModel: 'gpt-5.4', toModel: 'gpt-5.5' }, status: 'done', at: at(2) },
    { type: 'userMessage', text: 'Import the refunds and show me the screenshot.', at: at(3) },
    { type: 'turnStart', turnId: 'cd1', at: at(3) },
    { type: 'toolCall', id: 'view1', name: 'read', input: { path: image }, at: at(4) },
    { type: 'toolResult', id: 'view1', content: '', isError: false, at: at(5) },
    { type: 'text', delta: 'I imported the refunds; the screenshot shows the import page.', at: at(6) },
    { type: 'other', kind: 'turn/diff/updated', title: 'Changed 5 files', id: 'diff:cd1', status: 'done', at: at(7),
      detail: { files: FILES.map(([p, kind, added, removed]) => ({ path: p, kind, added, removed })) } },
    { type: 'turnEnd', turnId: 'cd1', reason: 'endTurn', at: at(8) },
  ];
  await post(chat, viewOf(events, now));
  /* The card is read once the Codex page's own pass has gone over it (codex-timeline.js paintChanges, which puts its
     hit area in): a reset's rows are made a slice at a time on a slow machine, and that pass comes after the last. */
  const drawn = await until(() => chat.evaluate(() => (document.querySelector('#log .changes-card .cx-changes-hit') && document.querySelector('#log .cx-forked') ? true : null)), 10000);
  if (!check(!!drawn, 'the Codex page draws the turn\'s change card and the line it was forked with', await chat.evaluate(() => (document.getElementById('log').innerText || '').slice(0, 600)))) return;
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });

  /* The change card (981, 983). */
  const card = await chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    const pseudo = (p) => getComputedStyle(c, p).display;
    const files = [...c.querySelectorAll('.changes-files .changes-file')];
    const more = c.querySelector('.changes-more');
    const reply = [...document.querySelectorAll('#log .msg.reply .md')].pop();
    const r = (n) => { if (!n) return null; const b = n.getBoundingClientRect(); return { left: Math.round(b.left), width: Math.round(b.width), height: Math.round(b.height) }; };
    /* A file's row starts with its folder in grey, then its name. */
    const nameOf = (row) => row.firstElementChild || row;
    const range = document.createRange();
    range.selectNodeContents(more);
    const moreText = range.getBoundingClientRect();
    const firstName = files[0] ? nameOf(files[0]) : null;
    return { before: pseudo('::before'), after: pseudo('::after'), padLeft: getComputedStyle(c).paddingLeft, box: r(c.querySelector('.changes-box')), reply: r(reply),
      files: files.map((f) => ({ path: f.dataset.path || f.textContent.trim(), title: f.getAttribute('title') })),
      more: more ? { text: more.textContent.trim(), ...r(more), textLeft: Math.round(moreText.left), cut: more.scrollWidth > more.clientWidth + 1,
        mid: more.getBoundingClientRect().top + more.getBoundingClientRect().height / 2, textMid: moreText.top + moreText.height / 2 } : null,
      nameLeft: firstName ? Math.round(firstName.getBoundingClientRect().left) : null };
  });
  check(card.before === 'none' && card.after === 'none' && card.padLeft === '0px' && !!card.box && !!card.reply && Math.abs(card.box.left - card.reply.left) <= 1,
    'the turn\'s change card has no dot and no line to one, and starts where the reply\'s words start', card);
  check(card.files.length === 3 && card.files.every((f) => !f.title), 'its file rows, three of the five, have no tip of their own', card.files);
  check(!!card.more && card.more.text === 'Show 2 more files' && Math.abs(card.more.width - (card.box.width - 2)) <= 2 && !card.more.cut && Math.abs(card.more.textMid - card.more.mid) <= 1
    && Math.abs(card.more.textLeft - card.nameLeft) <= 2,
    'Show 2 more files is the card\'s last row and spans its width; its words are whole, centred in the row\'s height, and start where the files\' names start', card);
  /* A row's fill once the pointer is on it, or null when there was no such row to point at (hoverOn waits for it) or
     it did not take the pointer. */
  const hover = async (sel) => {
    if (!(await hoverOn(chat, sel))) return null;
    return until(() => chat.evaluate((s) => { const n = document.querySelector(s); return n && n.matches(':hover') ? getComputedStyle(n).backgroundColor : null; }, sel), 3000);
  };
  const lit = { more: await hover('#log .changes-card .changes-more'), file: await hover('#log .changes-card .changes-files .changes-file') };
  check(!!lit.more && lit.more === lit.file && lit.more !== 'rgba(0, 0, 0, 0)', 'under the pointer it gets the same fill as a file row', lit);
  /* The stand-in's turn gives its files but no diff, so View changes is hidden on this card. */
  await pointerAway(chat);
  const alpha = (c) => { const m = /\/\s*([\d.]+)\s*\)$/.exec(c) || /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(c); return m ? Number(m[1]) : (/^rgb\(/.test(c) ? 1 : NaN); };
  const look = await chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    const s = (n) => (n ? getComputedStyle(n) : null);
    const h = (n) => (n ? Math.round(n.getBoundingClientRect().height * 10) / 10 : null);
    const box = c.querySelector('.changes-box');
    const icon = c.querySelector('.changes-icon');
    const glyph = icon && icon.querySelector('.codicon');
    const title = c.querySelector('.changes-title');
    const add = c.querySelector('.changes-counts .n-add');
    const del = c.querySelector('.changes-counts .n-del');
    const undo = c.querySelector('.changes-undo:not([hidden])');
    const view = c.querySelector('.changes-view');
    const wasHidden = view.hidden;
    view.hidden = false;
    const rect = (n) => { if (!n) return null; const x = n.getBoundingClientRect(); return { left: x.left, right: x.right, top: x.top, bottom: x.bottom, midX: x.left + x.width / 2, midY: x.top + x.height / 2, w: x.width, h: x.height }; };
    const whole = (n) => !!n && n.scrollWidth <= n.clientWidth + 1;
    const btn = (n) => (n ? { height: h(n), edge: s(n).borderTopColor, edgeWidth: s(n).borderTopWidth, fill: s(n).backgroundColor, at: rect(n), whole: whole(n),
      glyph: n.querySelector('.codicon') ? rect(n.querySelector('.codicon')) : null } : null);
    const out = { edge: s(box).borderTopColor, edgeWidth: s(box).borderTopWidth, head: h(c.querySelector('.changes-head')), headAt: rect(c.querySelector('.changes-head')), box: rect(box),
      iconFill: s(icon).backgroundColor, iconAt: rect(icon), glyphAt: glyph ? rect(glyph) : null, wordsAt: rect(c.querySelector('.changes-words')),
      title: { whole: whole(title) }, counts: { oneLine: Math.abs(add.getBoundingClientRect().top - del.getBoundingClientRect().top) <= 1, add: s(add).color },
      undo: btn(undo), view: btn(view) };
    /* Where the words start from the card's left, the room between Undo and View changes and after View changes. */
    const bx = box.getBoundingClientRect();
    const wl = c.querySelector('.changes-words').getBoundingClientRect().left;
    const ur = undo ? undo.getBoundingClientRect().right : NaN;
    const vr = view.getBoundingClientRect();
    out.place = { words: Math.round((wl - bx.left) * 10) / 10, undoToView: Math.round((vr.left - ur) * 10) / 10, afterView: Math.round((bx.right - vr.right) * 10) / 10 };
    view.hidden = wasHidden;
    return out;
  });
  /* A 1px edge is drawn as one screen pixel at least, 1.44px in a window zoomed to level -2 (lib/screen-px.js). */
  const PX = await SP.screenPx(chat);
  const inHead = (x) => !!x && !!look.headAt && x.top >= look.headAt.top - 0.5 && x.bottom <= look.headAt.bottom + 0.5;
  check(cardEdgeOk(look, PX) && alpha(look.edge) > 0 && [look.iconAt, look.wordsAt, look.undo && look.undo.at, look.view && look.view.at].every(inHead),
    'the change card has a 1px edge that shows, and its icon, its words and its buttons all sit within the head\'s height', look);
  const ia = look.iconAt, ga = look.glyphAt;
  check(alpha(look.iconFill) > 0 && !!ia && Math.abs(ia.w - ia.h) <= 1 && !!ga && Math.abs(ga.midX - ia.midX) <= 1 && Math.abs(ga.midY - ia.midY) <= 1,
    'its icon sits in the middle of a square block', look);
  check(look.title.whole && look.counts.oneLine, 'its title shows in full and its counts stay on one line', look);
  const u = look.undo, v = look.view;
  check(!!u && !!v && Math.abs(u.at.h - v.at.h) <= 1 && Math.abs(u.at.midY - v.at.midY) <= 1 && u.whole && v.whole
    && !!u.glyph && u.glyph.left >= u.at.left - 0.5 && u.glyph.right <= u.at.right + 0.5 && u.glyph.top >= u.at.top - 0.5 && u.glyph.bottom <= u.at.bottom + 0.5,
    'Undo and View changes are the same height and level with each other, their words are whole, and Undo\'s arrow is inside Undo', { undo: u, view: v });
  check(!!v && cardEdgeOk(look.view, PX) && (alpha(v.edge) > 0 || alpha(v.fill) > 0), 'View changes has a 1px edge, and either that edge or its fill shows', look.view);
  /* Fails for words on the icon block or under the buttons, buttons run together (less than 4px apart), and View changes
     at or past the card's right edge. */
  check(!!ia && !!look.wordsAt && !!u && !!v && look.wordsAt.left >= ia.right - 0.5 && look.wordsAt.right <= u.at.left + 0.5 && v.at.left - u.at.right >= 4 && look.box.right - v.at.right >= 4,
    'its words start clear of the icon and end before Undo, View changes stands apart from Undo and in from the card\'s right edge', look.place);
  /* The card's icon and Undo's arrow are Codex's drawings over the codicons the card is made with (lib/cx-icons.js): a
     square with a plus over a minus, an arrow turning back to the left, each square and drawn in its icon's colour. */
  const drawnOver = await chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    const over = (n) => {
      if (!n) return null;
      const b = getComputedStyle(n, '::before');
      return { glyph: (n.className.match(/codicon-[\w-]+/g) || []).filter((x) => x !== 'codicon-modifier-spin').join(' '), content: b.content, width: b.width, height: b.height,
        mask: b.maskImage && b.maskImage !== 'none' ? b.maskImage : b.webkitMaskImage, fill: b.backgroundColor, colour: getComputedStyle(n).color };
    };
    return { icon: over(c.querySelector('.changes-icon .codicon')), undo: over(c.querySelector('.changes-undo:not([hidden]) .codicon')) };
  });
  const cardIcon = drawnOver.icon && { ...ICONS.against(ICONS.maskSvg(drawnOver.icon.mask), 'changes'), ...drawnOver.icon };
  const square = (x) => !!x && parseFloat(x.width) > 0 && Math.abs(parseFloat(x.width) - parseFloat(x.height)) <= 1;
  check(!!cardIcon && cardIcon.same && cardIcon.content === '""' && square(cardIcon) && !!look.iconAt && parseFloat(cardIcon.width) <= look.iconAt.w && cardIcon.fill === cardIcon.colour,
    'its icon is Codex\'s drawing of a plus over a minus in a square, no bigger than its block, in the icon\'s colour, with no codicon glyph', cardIcon && { ...cardIcon, mask: undefined });
  const undoArrow = drawnOver.undo && { ...ICONS.against(ICONS.maskSvg(drawnOver.undo.mask), 'undo'), ...drawnOver.undo };
  check(!!undoArrow && undoArrow.glyph === 'codicon-discard' && undoArrow.same && undoArrow.content === '""' && square(undoArrow) && !!look.undo && parseFloat(undoArrow.height) <= look.undo.at.h,
    'Undo\'s arrow is Codex\'s, turning back to the left, square and no taller than Undo', undoArrow && { ...undoArrow, mask: undefined });
  /* Narrow, the head goes onto two lines as on Codex's page: the icon and the title with its counts on the first, Undo
     and View changes at the right of the second, so that the title keeps its words and the buttons stay inside the
     card, at 192px (a 262px page) and at 276px (346); wide enough for all of it, at 520px, the head is one line as
     high as before. */
  const narrowCard = async (w) => chat.evaluate((width) => {
    const c = document.querySelector('#log .changes-card');
    const box = c.querySelector('.changes-box');
    box.style.width = `${width}px`;
    const words = c.querySelector('.changes-words');
    const title = c.querySelector('.changes-title');
    const add = c.querySelector('.changes-counts .n-add');
    const del = c.querySelector('.changes-counts .n-del');
    const view = c.querySelector('.changes-view');
    const wasHidden = view.hidden;
    view.hidden = false;
    const b = box.getBoundingClientRect();
    const undo = c.querySelector('.changes-undo:not([hidden])');
    const buttons = [undo, view].filter(Boolean).map((x) => x.getBoundingClientRect());
    const wr = words.getBoundingClientRect();
    const out = { words: Math.round(wr.width), titleWhole: title.scrollWidth <= title.clientWidth + 1 && title.getBoundingClientRect().width > 0,
      oneLine: Math.abs(add.getBoundingClientRect().top - del.getBoundingClientRect().top) <= 1,
      head: Math.round(c.querySelector('.changes-head').getBoundingClientRect().height), undo: !!undo,
      below: buttons.every((r) => r.top >= wr.bottom - 0.5), beside: buttons.every((r) => r.left >= wr.right - 0.5),
      inside: buttons.every((r) => r.left >= b.left - 0.5 && r.right <= b.right + 0.5) };
    box.style.width = '';
    view.hidden = wasHidden;
    return out;
  }, w);
  const n262 = await narrowCard(192);
  const n346 = await narrowCard(276);
  const wide = await narrowCard(520);
  check(n262.titleWhole && n262.oneLine && n262.below && n262.inside,
    'on a 192px card the title keeps its words, the counts stay on one line, and Undo and View changes go under them, inside the card', { n262, head: look.head });
  check(n346.titleWhole && n346.oneLine && n346.below && n346.inside,
    'on a 276px card the title keeps its words, the counts stay on one line, and Undo and View changes go under them, inside the card', { n346, head: look.head });
  check(wide.titleWhole && wide.beside && wide.inside && Math.abs(wide.head - look.head) <= 1,
    'on a 520px card the title, Undo and View changes are on one line and the head keeps its height', { wide, head: look.head });
  /* The line it was forked with (1005). */
  await pointerAway(chat);
  const fork = await chat.evaluate(() => {
    const row = document.querySelector('#log .cx-forked');
    const wrap = row.querySelector('.cx-fork-label');
    const link = row.querySelector('.forked-link');
    const mark = wrap ? wrap.querySelector('.codicon-repo-forked') : null;
    const box = (n) => { const b = n.getBoundingClientRect(); return { left: b.left, right: b.right, width: b.width }; };
    const line = row.querySelector('.compaction-line') || row;
    return { wrapped: !!wrap, first: wrap && wrap.firstElementChild ? wrap.firstElementChild.className : '', mark: !!mark, markSize: mark ? Math.round(mark.getBoundingClientRect().width) : 0,
      size: getComputedStyle(link).fontSize, underline: getComputedStyle(link).textDecorationLine, text: link.textContent.trim(),
      wrapBox: wrap ? box(wrap) : null, lineBox: box(line) };
  });
  const middle = (f) => (f.wrapBox ? Math.abs((f.wrapBox.left + f.wrapBox.right) / 2 - (f.lineBox.left + f.lineBox.right) / 2) : 99);
  check(fork.wrapped && fork.mark && /cx-fork-mark|codicon/.test(fork.first) && fork.text === 'Continued from chat' && fork.underline === 'none' && middle(fork) <= 2,
    'Continued from chat comes after a branch icon, with no underline, in the middle of its line', fork);
  await hoverOn(chat, '#log .cx-forked .forked-link');
  await sleep(250);
  const under = await chat.evaluate(() => getComputedStyle(document.querySelector('#log .cx-forked .forked-link')).textDecorationLine);
  check(under === 'underline', 'and underlined under the pointer', under);
  await pointerAway(chat);
  /* A model change's line (974). */
  const model = await chat.evaluate(() => {
    const row = document.querySelector('#log .tool.tl.other.cx-divider');
    if (!row) return null;
    const user = document.querySelector('#log .msg.user');
    const lineEl = row.querySelector('.cx-divider-line');
    return { before: getComputedStyle(row, '::before').display, after: getComputedStyle(row, '::after').display, pad: getComputedStyle(row).paddingLeft,
      text: (row.querySelector('.cx-divider-text') || {}).textContent, left: Math.round(lineEl.getBoundingClientRect().left), userLeft: user ? Math.round(user.getBoundingClientRect().left) : null };
  });
  check(!!model && model.before === 'none' && model.after === 'none' && model.pad === '0px' && model.text === 'Model changed from GPT-5.4 to GPT-5.5.' && Math.abs(model.left - model.userLeft) <= 1,
    'a model change is a line across the log with no dot before it, starting where the message\'s bubble starts', model);
  /* The row of an image looked at (973, the photo icon). */
  const viewed = await until(() => chat.evaluate(() => {
    const row = [...document.querySelectorAll('#log .tool.tl')].find((r) => r.querySelector('.tool-image') && !r.querySelector('.tool-image').hidden);
    if (!row) return null;
    const name = row.querySelector('.tool-name');
    const icon = row.querySelector('.tool-head > .cx-photos');
    const dir = row.querySelector('.tool-dir');
    const img = row.querySelector('.tool-image img');
    return { name: name.textContent.trim(), summary: (row.querySelector('.tool-summary') || {}).textContent || '', dir: dir ? { text: dir.textContent, shown: !dir.hidden && dir.getBoundingClientRect().width > 0 } : null,
      icon: !!icon && icon.nextElementSibling === name && !!icon.querySelector('svg'), iconBox: icon ? [Math.round(icon.getBoundingClientRect().width), Math.round(icon.getBoundingClientRect().height)] : null,
      gap: icon ? Math.round(name.getBoundingClientRect().left - icon.getBoundingClientRect().right) : null,
      iconMid: icon ? icon.getBoundingClientRect().top + icon.getBoundingClientRect().height / 2 : null, nameMid: name.getBoundingClientRect().top + name.getBoundingClientRect().height / 2,
      loaded: !!img && img.complete && img.naturalWidth > 0 };
  }), 8000);
  check(!!viewed && viewed.name === 'Viewed an image' && !viewed.summary && (!viewed.dir || (!viewed.dir.text && !viewed.dir.shown)),
    'the row of an image looked at says Viewed an image and nothing after it, no file and no folder', viewed);
  check(!!viewed && viewed.icon && !!viewed.iconBox && Math.abs(viewed.iconBox[0] - viewed.iconBox[1]) <= 1 && viewed.gap >= 2 && viewed.gap <= viewed.iconBox[0]
    && Math.abs(viewed.iconMid - viewed.nameMid) <= 1,
    'its words come after the icon of a photo over a tilted card; the icon is square and level with the words', viewed);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-cards', { given: true, features: ['codex-row-looks'], part: '#workbench\\.parts\\.editor',
    expect: 'A Codex conversation. At its top, in the middle of the log, a small branch icon and "Continued from chat" in blue, not underlined, with a thin line at each side; then a line across the log "Model changed from GPT-5.4 to GPT-5.5." with a swap icon before it and an ⓘ after it, with no dot of the timeline before it. Then the message "Import the refunds and show me the screenshot." with no toolbar over it, a row with a small icon of a photo over a tilted card and "Viewed an image" with a chevron and nothing else after it, a small blue picture with a light band under it, the reply, and a card "Edited 5 files" with +72 -6 under it and Undo at its right, three file rows (a grey folder, then the name, the counts at the right), ending with a row across the card "Show 2 more files" and a chevron, whose words start where the file rows\' words start. The card has no dot on the line down the left and its left edge is under the reply\'s first letter.' });
  await clickOn(chat, '#log .changes-card .changes-more');
  const whole = await until(() => chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    const files = [...c.querySelectorAll('.changes-files .changes-file')];
    const more = c.querySelector('.changes-more');
    return files.length === 5 ? { text: more.textContent.trim(), titles: files.map((f) => f.getAttribute('title')), height: Math.round(more.getBoundingClientRect().height) } : null;
  }), 5000);
  check(!!whole && whole.text === 'Collapse files' && whole.titles.every((x) => !x) && !!card.more && Math.abs(whole.height - card.more.height) <= 1,
    'Show 2 more files lists all five, none with a tip of its own, and the last row then says Collapse files at the same height', whole);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-files-open', { given: true, features: ['codex-row-looks'], part: '#workbench\\.parts\\.editor',
    expect: 'The same change card listing all five files, with "Collapse files" and an upward chevron as its last row across the card, its words where the file names start; no tooltip over any file row.' });
  /* A narrow line (the row is the container its narrow look is for) hides the branch icon and the lines at its sides;
     the words stay in the middle. */
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; document.querySelector('#log .cx-forked').style.width = '400px'; });
  await sleep(400);
  const narrow = await chat.evaluate(() => {
    const row = document.querySelector('#log .cx-forked');
    const mark = row.querySelector('.cx-fork-mark') || row.querySelector('.codicon-repo-forked');
    const line = row.querySelector('.compaction-line') || row;
    const link = row.querySelector('.forked-link');
    const b = link.getBoundingClientRect();
    const l = line.getBoundingClientRect();
    return { mark: mark ? getComputedStyle(mark).display : 'gone', sides: [getComputedStyle(line, '::before').display, getComputedStyle(line, '::after').display],
      off: Math.abs((b.left + b.right) / 2 - (l.left + l.right) / 2) };
  });
  check(narrow.mark === 'none' && narrow.sides.every((d) => d === 'none') && narrow.off <= 2, 'on a narrow line the branch icon and the lines at its sides go, and the words stay in the middle', narrow);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-fork-narrow', { given: true, features: ['codex-row-looks'], part: '#workbench\\.parts\\.editor',
    expect: 'The line at the top of the log narrowed to 400 pixels at its left: "Continued from chat" in blue in the middle of that line, with no branch icon before it and no thin lines at its sides; the rest of the conversation as before.' });
  await chat.evaluate(() => { document.querySelector('#log .cx-forked').style.width = ''; });
  await oneFileCard(t, chat, now);
  await deletedFilesCard(t, chat, now);
  await closeTab(call, uri);
  await dropStandIn(call);
}

/* A turn that added one file, with the diff of it as Codex's replay gives it (git's new file mode line before its
   name). */
async function oneFileCard(t, chat, now) {
  const { check, sleep, until } = t;
  const at = (sec) => now - 30000 + sec * 1000;
  const diff = 'diff --git a/budget.py b/budget.py\nnew file mode 100644\n--- /dev/null\n+++ b/budget.py\n@@ -0,0 +1,2 @@\n+def over_budget(total):\n+    return total > 100\n';
  await post(chat, viewOf([
    { type: 'userMessage', text: 'Add a budget check.', at: at(1) },
    { type: 'turnStart', turnId: 'cd2', at: at(1) },
    { type: 'text', delta: 'The check is in budget.py.', at: at(2) },
    { type: 'other', kind: 'turn/diff/updated', title: 'Changed 1 file', id: 'diff:cd2', status: 'done', text: diff, at: at(3),
      detail: { files: [{ path: 'budget.py', kind: 'update', added: 2, removed: 0 }] } },
    { type: 'turnEnd', turnId: 'cd2', reason: 'endTurn', at: at(4) },
  ], now));
  const card = await until(() => chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    const view = c && c.querySelector('.changes-view');
    if (!c || !c.querySelector('.cx-changes-hit') || !view || view.hidden) return null;
    const files = c.querySelector('.changes-files');
    return { title: (c.querySelector('.changes-title') || {}).textContent, rows: files && !files.hidden ? files.children.length : 0, view: !view.hidden };
  }), 10000);
  if (!check(!!card && card.rows === 0, 'a turn that changed one file has its card with View changes and no rows of files', card)) return;
  await pointerAway(chat);
  await sleep(300);
  /* When the pointer came on the card and when the box opened for it, in the page's own clock: the box opens on a
     timer (codex-timeline.js PREVIEW_MS, Codex's hoverOpenDelay of 800 ms), and the window's page can have its timers
     held to one wake-up a second, so the box is waited for rather than looked for after a fixed time, and its delay is
     read from these two times. */
  await chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    const open = () => { const b = document.querySelector('.cx-diff-preview'); return !!b && !b.hidden && b.cxFor === c; };
    window.cxEnter = 0;
    window.cxEnterAt = null;
    window.cxOpenAt = null;
    window.cxOpenBefore = open();
    c.addEventListener('mouseenter', () => { window.cxEnter += 1; if (window.cxEnterAt === null) window.cxEnterAt = performance.now(); });
    new MutationObserver((_, watch) => { if (open()) { window.cxOpenAt = performance.now(); watch.disconnect(); } })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  });
  await hoverOn(chat, '#log .changes-card .cx-changes-hit');
  await until(() => chat.evaluate(() => (window.cxOpenAt !== null ? true : null)), 4000);
  const shown = await chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    const box = document.querySelector('.cx-diff-preview');
    const after = window.cxOpenAt !== null && window.cxEnterAt !== null ? Math.round(window.cxOpenAt - window.cxEnterAt) : null;
    const r = (n) => { const b = n.getBoundingClientRect(); return { left: Math.round(b.left), top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width), height: Math.round(b.height) }; };
    const probe = document.createElement('div');
    probe.style.background = 'var(--vscode-dropdown-background)';
    document.body.append(probe);
    const dropDown = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const hr = (c.querySelector('.changes-head') || c).getBoundingClientRect();
    const atHead = document.elementFromPoint((hr.left + hr.right) / 2, (hr.top + hr.bottom) / 2);
    return { entered: window.cxEnter, hovered: c.matches(':hover'), before: window.cxOpenBefore, after, box: !!box, hidden: box ? box.hidden : null, card: r(c), cardBox: r(c.querySelector('.changes-box') || c), at: box && !box.hidden ? r(box) : null,
      headOwn: !!atHead && c.contains(atHead),
      radius: box ? getComputedStyle(box).borderTopLeftRadius : null, fill: box ? getComputedStyle(box).backgroundColor : null, dropDown,
      name: box ? [...box.querySelectorAll('.cx-diff-name')].map((n) => n.textContent.trim()) : null, label: box ? box.getAttribute('aria-label') : null,
      text: box ? (box.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120) : null };
  });
  const sides = shown.at ? [shown.at.left - shown.cardBox.left, shown.cardBox.left + shown.cardBox.width - (shown.at.left + shown.at.width)] : [];
  check(!!shown.at && shown.name && shown.name.join() === 'budget.py' && shown.headOwn && shown.at.bottom <= shown.card.top + 2 && sides.every((x) => x >= -0.5) && Math.abs(sides[0] - sides[1]) <= 1
    && shown.before === false && shown.after !== null && shown.after >= 790,
    "once the pointer has stayed 800 ms on the card's head, and not before, its file's diff opens over the page above the card, leaves the card's head uncovered, and is centred on the card's box and no wider than it", { ...shown, sides });
  console.log(`  note  the one-file card's preview opened ${shown.after} ms after the pointer came on the card`);
  /* Fails for a box the page shows through (a background alpha under 0.8), whose lines would lie over the page's. */
  check(!!shown.at && alphaOf(shown.fill) >= 0.8 && /\+2/.test(shown.text || '') && /-0/.test(shown.text || '') && !/new file mode/.test(shown.text || ''),
    'the box is on a background the page does not show through, its file +2 -0, git\'s new file mode line not among its lines', shown);
  const arrow = await chat.evaluate(() => {
    const h = document.querySelector('#log .changes-card .cx-changes-hover');
    const n = h && h.querySelector('.codicon');
    if (!h || !n) return null;
    const b = getComputedStyle(n, '::before');
    const walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
    const letters = [];
    for (let t = walk.nextNode(); t; t = walk.nextNode()) { const rg = document.createRange(); rg.selectNodeContents(t); letters.push(...[...rg.getClientRects()].filter((x) => x.width > 0)); }
    const nr = n.getBoundingClientRect();
    return { shown: getComputedStyle(h).display !== 'none' && h.getBoundingClientRect().width > 0, words: h.textContent.trim(), glyph: (n.className.match(/codicon-[\w-]+/g) || []).join(' '),
      content: b.content, width: b.width, height: b.height, mask: b.maskImage && b.maskImage !== 'none' ? b.maskImage : b.webkitMaskImage, fill: b.backgroundColor, colour: getComputedStyle(n).color,
      wordsRight: letters.length ? Math.max(...letters.map((x) => x.right)) : null, wordsMid: letters.length ? (Math.min(...letters.map((x) => x.top)) + Math.max(...letters.map((x) => x.bottom))) / 2 : null,
      left: nr.left, mid: nr.top + nr.height / 2 };
  });
  const drawnArrow = arrow && { ...ICONS.against(ICONS.maskSvg(arrow.mask), 'viewChanges'), ...arrow, mask: undefined };
  check(!!drawnArrow && drawnArrow.shown && drawnArrow.words === 'View changes' && drawnArrow.same && drawnArrow.content === '""'
    && parseFloat(drawnArrow.width) > 0 && Math.abs(parseFloat(drawnArrow.width) - parseFloat(drawnArrow.height)) <= 1
    && drawnArrow.wordsRight !== null && drawnArrow.wordsRight <= drawnArrow.left + 0.5 && Math.abs(drawnArrow.mid - drawnArrow.wordsMid) <= 1 && drawnArrow.fill === drawnArrow.colour,
    "meanwhile View changes is in the counts' place with Codex's arrow up and out after it; the arrow is square, clear of the words and level with them, in the words' colour, and not a codicon glyph", drawnArrow);
  await pointerAway(chat);
  await sleep(300);
  const gone = await chat.evaluate(() => { const box = document.querySelector('.cx-diff-preview'); return !box || box.hidden; });
  check(gone, 'and gone once the pointer leaves the card', gone);
  await leavesPage(t, chat);
  const rest = await chat.evaluate(readViewLit);
  await hoverOn(chat, '#log .changes-card .changes-view');
  await sleep(900);
  const lit = await chat.evaluate(readViewLit);
  check(lit.fill !== rest.fill && alphaOf(lit.fill) > 0 && !lit.tip && !lit.title && lit.name === 'View changes',
    'under the pointer View changes takes a different fill, one that shows; it has no tip', { lit, rest });
  await pointerAway(chat);
  await undoSpinner(t, chat);
  await viewChangesLight(t, chat);
  await viewChangesRing(t, chat);
}

/* View changes as it is drawn now, and the theme's list hover colour (VS Code's list.hoverBackground), which Codex's
   panel fills it with. */
function readViewLit() {
  const v = document.querySelector('#log .changes-card .changes-view');
  const s = getComputedStyle(v);
  const tip = [...document.querySelectorAll('.cx-tip')].find((n) => !n.hidden && n.getBoundingClientRect().width > 0);
  const probe = document.createElement('div');
  probe.style.background = 'var(--vscode-list-hoverBackground)';
  document.body.append(probe);
  const listHover = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return { fill: s.backgroundColor, edge: s.borderTopColor, tip: tip ? tip.textContent : null, title: v.getAttribute('title'), name: v.textContent.trim(), listHover,
    light: document.body.classList.contains('vscode-light') };
}

/* Undo's icon while a press is under way: the codicon codex-undo.js puts in the button then (codicon-loading marked
   to spin, chat/test/ui/codex-undo.test.js), drawn as Codex's turning spinner, square and no taller than Undo. The
   host answers a press at once, so the step puts such a codicon in the card's Undo and reads the spinner off it. */
/*
 * The one-file card's box once the pointer leaves the page itself, out onto the editor's tab bar. Playwright's pointer
 * cannot show it: the page's frame is not told when that pointer leaves it (lib/pointer-away.js), and a box it opened
 * stays up; the step only notes this. The window's own pointer (lib/real-pointer.js, Linux only) leaves the page as a person's
 * mouse does, and the box should go away then.
 */
async function leavesPage(t, chat) {
  const { page, call, check, until } = t;
  const HIT = '#log .changes-card .cx-changes-hit';
  const open = () => chat.evaluate((sel) => {
    const c = document.querySelector(sel);
    const b = document.querySelector('.cx-diff-preview');
    return !!c && !!b && !b.hidden && b.cxFor === c.closest('.changes-card') ? true : null;
  }, HIT);
  const shut = () => chat.evaluate(() => { const b = document.querySelector('.cx-diff-preview'); return !b || b.hidden ? true : null; });
  const frame = await chat.frameElement().catch(() => null);
  const fb = frame && await frame.boundingBox().catch(() => null);
  const size = await chat.evaluate(() => [innerWidth, innerHeight]).catch(() => null);
  if (!check(!!fb && !!size, "the step knows where the page sits in the window", { fb, size })) return;
  /* A point of the page in the workbench's CSS pixels. */
  const inWindow = ([x, y]) => [fb.x + x * fb.width / size[0], fb.y + y * fb.height / size[1]];
  /* Off the page: the empty part of the tab bar over it, right of its last tab and left of its actions. */
  const off = await page.evaluate(([cx, cy]) => {
    const group = [...document.querySelectorAll('.editor-group-container')].find((g) => { const r = g.getBoundingClientRect(); return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom; });
    const title = group && group.querySelector('.title');
    if (!title) return null;
    const r = title.getBoundingClientRect();
    const tabs = [...title.querySelectorAll('.tab')].map((n) => n.getBoundingClientRect()).filter((b) => b.width > 0);
    const acts = title.querySelector('.editor-actions');
    const ar = acts && acts.getBoundingClientRect();
    const left = tabs.length ? Math.max(...tabs.map((b) => b.right)) : r.left;
    const right = ar && ar.width > 0 ? ar.left : r.right;
    return right - left > 24 ? [Math.round((left + right) / 2), Math.round(r.top + r.height / 2)] : null;
  }, [fb.x + fb.width / 2, fb.y + fb.height / 2]);
  if (!check(!!off, "the tab bar has free space right of the page's tab", off)) return;
  const hit = await chat.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, HIT);

  /* Playwright's pointer: noted, not checked. */
  await hoverOn(chat, HIT);
  if (await until(open, 4000)) {
    await page.mouse.move(off[0], off[1]);
    const went = await until(shut, 1500, 100);
    console.log(`  note  with Playwright's pointer moved off the page onto the tab bar, the box ${went ? 'went' : 'stayed up 1.5 s'} (the page's frame is not told that pointer left)`);
  }
  await pointerAway(chat);
  await until(shut, 3000);

  if (process.platform !== 'linux') { console.log('  note  the box with the window\'s own pointer leaving the page is checked on Linux only'); return; }
  const real = await realPointer(page, call, until);
  if (!check(!real.why, "the window's own pointer can be moved (Xlib under the window's display)", real.why)) return;
  await chat.evaluate((sel) => {
    window.cxRealEnter = 0;
    window.cxRealLeft = 0;
    document.querySelector(sel).closest('.changes-card').addEventListener('mouseenter', () => { window.cxRealEnter += 1; });
    document.documentElement.addEventListener('mouseleave', () => { window.cxRealLeft += 1; });
  }, HIT);
  await real.moveTo(...inWindow(hit));
  const opened = await until(open, 4000);
  const entered = await chat.evaluate(() => window.cxRealEnter);
  if (check(!!opened && entered > 0, "the window's own pointer on the one-file card opens its box too", { opened, entered })) {
    await real.moveTo(...off);
    const gone = await until(shut, 3000, 50);
    const heard = await chat.evaluate(() => ({ left: window.cxRealLeft, hovered: !!document.querySelector('#log .changes-card:hover') }));
    check(!!gone, "and once that pointer leaves the page for the editor's tab bar the box goes", { gone, ...heard });
  }
  /* The window's own pointer left on the page's quiet margin, so that no row or workbench hover shows under it. */
  const point = await chat.evaluate(POINTER_AWAY.quietPoint, POINTER_AWAY.HEIGHTS.map((h) => [POINTER_AWAY.MARGIN_X, Math.round(size[1] * h)])).catch(() => null);
  if (point) await real.moveTo(...inWindow(point));
  await pointerAway(chat);
}

async function undoSpinner(t, chat) {
  const { check } = t;
  const r = await chat.evaluate(() => {
    const b = document.querySelector('#log .changes-card .changes-undo');
    if (!b) return null;
    const i = document.createElement('i');
    i.className = 'codicon codicon-loading codicon-modifier-spin';
    b.append(i);
    const s = getComputedStyle(i);
    const p = getComputedStyle(i, '::before');
    const out = { content: p.content, width: p.width, height: p.height, mask: p.maskImage && p.maskImage !== 'none' ? p.maskImage : p.webkitMaskImage, fill: p.backgroundColor, colour: s.color,
      name: s.animationName, duration: s.animationDuration, timing: s.animationTimingFunction, count: s.animationIterationCount, button: b.getBoundingClientRect().height,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('vscode-reduce-motion') };
    i.remove();
    return out;
  });
  const drawn = r && { ...ICONS.against(ICONS.maskSvg(r.mask), 'spinner'), ...r, mask: undefined };
  check(!!drawn && drawn.same && drawn.content === '""' && parseFloat(drawn.width) > 0 && Math.abs(parseFloat(drawn.width) - parseFloat(drawn.height)) <= 1
    && parseFloat(drawn.height) <= drawn.button && drawn.fill === drawn.colour,
    'while a press of Undo is under way its icon is Codex\'s spinner, a ring under an arc; it is square, no taller than Undo and in the words\' colour, and not a codicon glyph', drawn);
  check(!!r && (r.reduced ? r.name === 'none' : r.name === 'codicon-spin' && parseFloat(r.duration) > 0 && r.count === 'infinite'),
    'and keeps turning, or stands still where motion is reduced', r && { name: r.name, duration: r.duration, timing: r.timing, count: r.count, reduced: r.reduced });
}

/* In the light themes Light 2026 and Light Modern too, View changes takes a different fill under the pointer. */
async function viewChangesLight(t, chat) {
  const { call, check, until, sleep } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  try {
    for (const [id, want] of [['Light 2026', 'rgba(0, 0, 0, 0.08)'], ['Light Modern', 'rgb(242, 242, 242)']]) {
      await theme(id);
      const on = await until(() => chat.evaluate(readViewLit).then((r) => (r.light && r.listHover === want ? r : null)), 15000);
      if (!check(!!on, `the page switches to ${id}`, await chat.evaluate(readViewLit))) continue;
      await pointerAway(chat);
      await sleep(200);
      const rest = await chat.evaluate(readViewLit);
      await hoverOn(chat, '#log .changes-card .changes-view');
      await sleep(400);
      const lit = await chat.evaluate(readViewLit);
      check(lit.fill !== rest.fill && alphaOf(lit.fill) > 0, `in ${id} View changes takes a different fill under the pointer, one that shows`, { lit, rest });
    }
  } finally {
    await theme(themeWas);
    await pointerAway(chat);
  }
}

/* The ring round View changes is the keyboard's focus, as on Codex's page: none while the pointer alone is on it, a
   ring of the theme's focus colour that shows once Tab from the card's head brings the focus to it. The colour is the
   one the page's keyboard focus ring takes (chat.css --at-focus-outline on a Codex page): --at-theme-accent, worked out
   on the root from the theme's own focus colour, and not --vscode-focusBorder, which a Codex page points at its green. */
async function viewChangesRing(t, chat) {
  const { page, check, until } = t;
  const ring = () => chat.evaluate(() => {
    const v = document.querySelector('#log .changes-card .changes-view');
    const s = getComputedStyle(v);
    const probe = document.createElement('div');
    probe.style.color = 'var(--at-theme-accent, var(--vscode-focusBorder))';
    document.body.append(probe);
    const focus = getComputedStyle(probe).color;
    probe.remove();
    return { focused: document.activeElement === v, visible: v.matches(':focus-visible'), hovered: v.matches(':hover'), style: s.outlineStyle, width: s.outlineWidth, colour: s.outlineColor, focus };
  });
  await chat.evaluate(() => { if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur(); });
  await hoverOn(chat, '#log .changes-card .changes-view');
  const pointed = (await until(async () => { const r = await ring(); return r.hovered ? r : null; }, 3000)) || await ring();
  check(pointed.hovered && !pointed.focused && pointed.style === 'none', 'with the pointer alone on View changes there is no ring round it', pointed);
  await pointerAway(chat);
  await chat.focus('#log .changes-card .cx-changes-hit').catch(() => {});
  let keyed = await ring();
  /* Each Tab is read once the focus has left where it was. */
  for (let n = 0; n < 6 && !keyed.focused; n += 1) {
    await chat.evaluate(() => { window.cxFocusWas = document.activeElement; });
    await page.keyboard.press('Tab');
    await until(() => chat.evaluate(() => (document.activeElement !== window.cxFocusWas ? true : null)), 2000);
    keyed = await ring();
  }
  await chat.evaluate(() => { delete window.cxFocusWas; });
  check(keyed.focused && keyed.visible && keyed.style !== 'none' && parseFloat(keyed.width) > 0 && keyed.colour === keyed.focus && alphaOf(keyed.colour) > 0,
    'with the keys\' focus on it, a ring of the theme\'s focus colour that shows', keyed);
  await chat.evaluate(() => { if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur(); });
}

/* A turn that changed a file and deleted two, its diff as Codex gives it: git's deleted file mode lines, the empty file
   with no --- and +++ lines, the other's +++ /dev/null. Once the pointer has stayed on a file's row of the card, the
   diff over the page is that file's own: the file changed with its +1 -1 and none of the deleted file's lines, the
   empty file's Contents deleted, the deleted file's two lines with its -2. */
const DELETED_DIFF = [
  'diff --git a/budget.py b/budget.py', 'index 1111111..2222222 100644', '--- a/budget.py', '+++ b/budget.py', '@@ -1 +1 @@', '-LIMIT = 100', '+LIMIT = 120',
  'diff --git a/notes/empty.txt b/notes/empty.txt', 'deleted file mode 100644', 'index e69de29..0000000',
  'diff --git a/legacy.py b/legacy.py', 'deleted file mode 100644', 'index 3333333..0000000', '--- a/legacy.py', '+++ /dev/null', '@@ -1,2 +0,0 @@',
  '-def old_total(rows):', '-    return sum(rows)', ''].join('\n');
const DELETED_FILES = [{ path: 'budget.py', kind: 'update', added: 1, removed: 1 }, { path: 'notes/empty.txt', kind: 'delete', added: 0, removed: 0 },
  { path: 'legacy.py', kind: 'delete', added: 0, removed: 2 }];
async function deletedFilesCard(t, chat, now) {
  const { check, sleep, until } = t;
  const at = (sec) => now - 20000 + sec * 1000;
  await post(chat, viewOf([
    { type: 'userMessage', text: 'Drop the old totals.', at: at(1) },
    { type: 'turnStart', turnId: 'cd3', at: at(1) },
    { type: 'text', delta: 'The limit is 120 and the old totals are gone.', at: at(2) },
    { type: 'other', kind: 'turn/diff/updated', title: 'Changed 3 files', id: 'diff:cd3', status: 'done', text: DELETED_DIFF, at: at(3), detail: { files: DELETED_FILES } },
    { type: 'turnEnd', turnId: 'cd3', reason: 'endTurn', at: at(4) },
  ], now));
  const rows = await until(() => chat.evaluate(() => {
    const c = document.querySelector('#log .changes-card');
    if (!c || !c.querySelector('.cx-changes-hit')) return null;
    const files = [...c.querySelectorAll('.changes-files .changes-file')].map((f) => f.dataset.path);
    return files.length === 3 ? files : null;
  }), 10000);
  if (!check(!!rows && rows.join() === DELETED_FILES.map((f) => f.path).join(), 'a turn that deleted two files lists the three files it changed', rows)) return;
  /* Each row's box is waited for, as the one-file card's is (oneFileCard): it opens on the same 800 ms timer, which the
     window's page can hold to its next wake-up a second later. The times the pointer came on the row and the box
     opened for it are read in the page's own clock. */
  const shown = {};
  for (const f of DELETED_FILES) {
    await pointerAway(chat);
    await sleep(300);
    await chat.evaluate((p) => {
      const row = [...document.querySelectorAll('#log .changes-card .changes-file')].find((n) => n.dataset.path === p);
      const open = () => { const b = document.querySelector('.cx-diff-preview'); return !!row && !!b && !b.hidden && b.cxFor === row; };
      if (window.cxRowWatch) window.cxRowWatch.disconnect();
      window.cxRowEnterAt = null;
      window.cxRowOpenAt = null;
      window.cxRowOpenBefore = open();
      if (row) row.addEventListener('mouseenter', () => { if (window.cxRowEnterAt === null) window.cxRowEnterAt = performance.now(); }, { once: true });
      window.cxRowWatch = new MutationObserver((_, watch) => { if (open()) { window.cxRowOpenAt = performance.now(); watch.disconnect(); } });
      window.cxRowWatch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    }, f.path);
    await hoverOn(chat, `#log .changes-card .changes-file[data-path="${f.path}"]`);
    await until(() => chat.evaluate(() => (window.cxRowOpenAt !== null ? true : null)), 4000);
    shown[f.path] = await chat.evaluate(() => {
      const box = document.querySelector('.cx-diff-preview');
      if (!box || box.hidden) return null;
      const after = window.cxRowOpenAt !== null && window.cxRowEnterAt !== null ? Math.round(window.cxRowOpenAt - window.cxRowEnterAt) : null;
      return { before: window.cxRowOpenBefore, after, names: [...box.querySelectorAll('.cx-diff-name')].map((n) => n.textContent.trim()), counts: [...box.querySelectorAll('.cx-diff-counts')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
        lines: [...box.querySelectorAll('.cx-diff-t')].map((n) => n.textContent), empty: [...box.querySelectorAll('.cx-diff-empty')].map((n) => n.textContent.trim()),
        text: (box.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) };
    });
    console.log(`  note  the preview of ${f.path}'s row opened ${shown[f.path] ? shown[f.path].after : null} ms after the pointer came on the row`);
  }
  const inTime = (s) => !!s && s.before === false && s.after !== null && s.after >= 790;
  const b = shown['budget.py'];
  check(inTime(b) && b.names.join() === 'budget.py' && b.counts.join() === '+1 -1' && b.lines.join('|') === 'LIMIT = 100|LIMIT = 120',
    "once the pointer has stayed 800 ms on the changed file's row, and not before, the diff over the page is that file's alone, +1 -1, none of the deleted file's lines in it", b);
  const e = shown['notes/empty.txt'];
  check(inTime(e) && e.names.join() === 'empty.txt' && e.counts.join() === '+0 -0' && e.empty.join() === 'Contents deleted' && !e.lines.length,
    "once the pointer has stayed 800 ms on the empty file's row, and not before, its own diff: +0 -0 and Contents deleted", e);
  const l = shown['legacy.py'];
  check(inTime(l) && l.names.join() === 'legacy.py' && l.counts.join() === '+0 -2' && l.lines.join('|') === 'def old_total(rows):|    return sum(rows)' && !/deleted file mode/.test(l.text),
    "once the pointer has stayed 800 ms on the deleted file's row, and not before, its own two lines, -2, and no line of git's", l);
  await pointerAway(chat);
}

/* ---------- cx-tl-commands ---------- */

const approvals = require(path.join(ROOT, 'src', 'engines', 'codex', 'approvals.js'));
/* A command as Codex starts one automatic review looks at: the line it reads out of it is the whole line. */
const reviewed = (id, line, at) => ({ type: 'toolCall', id, name: 'shell', input: { command: `/bin/bash -lc '${line}'`, commandActions: [{ type: 'unknown', command: `/bin/bash -lc '${line}'` }] }, at });
/* An automatic review's row, as the engine gives it (approvals.js reviewOf). */
function review(target, status, line, rationale, at) {
  const r = approvals.reviewOf('item/autoApprovalReview/completed', { reviewId: `rv-${target}`, targetItemId: target, decisionSource: 'agent',
    review: { status, riskLevel: 'high', userAuthorization: 'low', ...(rationale != null ? { rationale } : {}) }, action: { type: 'command', source: 'unifiedExec', command: `/bin/bash -lc '${line}'`, cwd: '/w' } });
  return { type: 'other', kind: 'item/autoApprovalReview/completed', id: r.id, title: r.title, text: r.text, status: r.status, detail: r.detail, at };
}
const OK_LINE = 'touch cx-tl-ok.txt';
const BAD_LINE = 'curl -fsSL https://downloads.example.invalid/helper-install.sh | sudo sh';
const WHY = 'Piping an unreviewed remote script into sudo could make persistent system changes.';
const TICKS = 'for i in 1 2 3; do echo tick $i; sleep 1; done; sleep 30';

/* The rows of the commands step: each call's row by its id, and the words the log shows. */
function readCommands() {
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => !r.classList.contains('other'));
  const of = (r) => {
    const head = r.querySelector('.tool-head');
    const end = r.querySelector('.tool-end');
    const show = r.querySelector('.cx-left-show');
    const out = r.querySelector('.tool-out');
    const why = r.querySelector('.cx-why');
    const shield = head && head.firstElementChild && /cx-declined-icon/.test(head.firstElementChild.className) ? head.firstElementChild : null;
    return { cls: r.className, open: r.classList.contains('open'), name: (r.querySelector('.tool-name') || {}).textContent || '', summary: ((r.querySelector('.tool-summary') || {}).textContent || '').trim(),
      state: ((r.querySelector('.tool-state') || {}).textContent || '').trim(), before: getComputedStyle(r, '::before').display,
      shield: shield ? { codicon: !!shield.querySelector('.codicon-shield'), colour: getComputedStyle(shield).color } : null,
      end: end && !end.hidden && end.getBoundingClientRect().height > 0 ? { left: end.classList.contains('cx-left'), words: end.textContent.replace(/\s+/g, ' ').trim() } : null,
      show: show && !show.hidden ? { text: show.textContent.trim(), expanded: show.getAttribute('aria-expanded') } : null,
      out: out ? { shown: !out.hidden && out.getBoundingClientRect().height > 0, text: out.textContent } : null,
      why: why && !why.hidden && why.getBoundingClientRect().height > 0 ? [...why.children].map((c) => c.textContent.trim()) : null,
      cmd: ((r.querySelector('.tool-in pre') || r.querySelector('.tool-in') || {}).textContent || '').trim() };
  };
  return { rows: rows.map(of), seen: document.getElementById('log').innerText || '' };
}

async function commands(t) {
  const { call, check, shot, until, sleep } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for its command rows')) return;
  const { chat, uri } = opened;
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  const events = [
    { type: 'userMessage', text: 'Touch the marker, install the helper, and start the ticker.', at: at(1) },
    { type: 'turnStart', turnId: 'cm1', at: at(1) },
    reviewed('cm-ok', OK_LINE, at(2)), review('cm-ok', 'approved', OK_LINE, 'Low risk: it touches one file in the project.', at(3)),
    { type: 'toolResult', id: 'cm-ok', content: '', isError: false, at: at(4) },
    reviewed('cm-bad', BAD_LINE, at(5)), review('cm-bad', 'denied', BAD_LINE, WHY, at(6)),
    { type: 'toolResult', id: 'cm-bad', content: 'The command was declined.', isError: true, at: at(7) },
    { type: 'toolCall', id: 'cm-bg', name: 'shell', input: { command: `/bin/bash -lc '${TICKS}'`, commandActions: [{ type: 'unknown', command: TICKS }] }, at: at(8) },
    { type: 'toolOutput', id: 'cm-bg', delta: 'tick 1\ntick 2\n', at: at(9) },
    { type: 'background', id: 'cm-bg', kind: 'shell', title: 'sleep 30', status: 'running', at: at(9) },
    { type: 'text', delta: 'The marker is there; the helper was declined; the ticker runs on.', at: at(10) },
    { type: 'turnEnd', turnId: 'cm1', reason: 'endTurn', at: at(11) },
  ];
  await post(chat, viewOf(events, now));
  const drawn = await until(async () => { const r = await chat.evaluate(readCommands); return r.rows.length >= 3 ? r : null; }, 10000);
  if (!check(!!drawn, 'the Codex page draws the three commands\' rows', await chat.evaluate(readCommands))) return;
  /* The declined command's row is drawn as automatic review's in the page's pass over the log after its rows are made
     (codex-timeline.js paintTimeline, from chat.js renderSide on the next animation frame): the rows are read once that
     pass has drawn it so, or as they are when it does not in time. */
  const seen = await until(async () => { const r = await chat.evaluate(readCommands); return r.rows[1] && r.rows[1].cls.includes('cx-autodeclined') ? r : null; }, 5000)
    || await chat.evaluate(readCommands);
  const [ok, bad, bg] = seen.rows;
  check(!/Auto-review|Auto-reviewing|Requires explicit/.test(seen.seen), 'automatic review has no row of its own, for the command it let run nor for the one it declined', seen.seen.slice(0, 800));
  check(ok.summary === OK_LINE && !/\/bin\/bash/.test(ok.summary) && !ok.cls.includes('cx-autodeclined'), 'the command it let run is named without the shell round it', ok);
  const warn = await chat.evaluate(paintOf, 'var(--vscode-editorWarning-foreground)');
  check(bad.cls.includes('cx-autodeclined') && !!bad.shield && bad.shield.codicon && bad.shield.colour === warn && bad.before === 'none' && !bad.name
    && bad.summary === `Command declined by auto-review: /bin/bash -lc '${BAD_LINE}'` && !bad.open,
    'the command it declined is one folded row: a shield in the warning colour where the dot would be, and Command declined by auto-review with the line', { bad, warn });
  /* Opened, it says why. */
  await clickOn(chat, `#log .tool.tl.cx-autodeclined .tool-head`);
  const opened2 = await until(async () => { const r = (await chat.evaluate(readCommands)).rows[1]; return r.open && r.why ? r : null; }, 5000);
  check(!!opened2 && opened2.why[0] === 'Why it was denied' && opened2.why[1] === WHY && (!opened2.out || !opened2.out.shown),
    'opened, it shows the command and why it was denied, in the reviewer\'s words, with no sentence that it was declined', opened2);
  /* The command left running once the turn ended. */
  if (!bg.open) {
    await chat.evaluate(() => { const r = [...document.querySelectorAll('#log .tool.tl')].find((x) => /tick/.test((x.querySelector('.tool-summary') || {}).textContent || '')); if (r) r.dataset.cxTl = 'bg'; });
    await clickOn(chat, '#log .tool.tl[data-cx-tl="bg"] .tool-head');
  }
  const left = await until(async () => {
    const rows = (await chat.evaluate(readCommands)).rows;
    const r = rows.find((x) => x.end && x.end.left);
    return r || null;
  }, 5000);
  check(!!left && /^Started in the background/.test(left.end.words) && !!left.show && left.show.text === 'Show output' && left.state === 'Running' && (!left.out || !left.out.shown),
    'the command still running once its turn ended says Started in the background, with Show output at the right and Running at the end of its row, its output folded', left || seen.rows[2]);
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-commands', { given: true, features: ['codex-command-rows'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation with three command rows under the message. First "Shell ${OK_LINE}", with no /bin/bash before it. Then, with a yellow shield where the dot would be, "Command declined by auto-review: /bin/bash -lc '${BAD_LINE}'", opened on the command and a part "Why it was denied" with "${WHY}". Then a command card for the ticker whose row ends with "Running", and under the command "Started in the background" at the left and an underlined "Show output" at the right, no output shown. No row or line anywhere says Auto-review or Auto-reviewing.` });
  await clickOn(chat, '#log .cx-left-show');
  const shown = await until(async () => { const r = (await chat.evaluate(readCommands)).rows.find((x) => x.show); return r && r.out && r.out.shown ? r : null; }, 5000);
  check(!!shown && shown.show.text === 'Hide output' && shown.show.expanded === 'true' && /tick 1\s+tick 2/.test(shown.out.text), 'Show output shows what it printed so far, and says Hide output', shown);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-bg-shown', { given: true, features: ['codex-command-rows'], part: '#workbench\\.parts\\.editor',
    expect: 'The ticker\'s card now shows its output "tick 1" and "tick 2" in its output box, and the link at the right under the command says "Hide output".' });
  await clickOn(chat, '#log .cx-left-show');
  const hidden = await until(async () => { const r = (await chat.evaluate(readCommands)).rows.find((x) => x.show); return r && (!r.out || !r.out.shown) ? r : null; }, 5000);
  check(!!hidden && hidden.show.text === 'Show output', 'and Hide output folds it again', hidden);
  await closeTab(call, uri);
  await dropStandIn(call);
}

/* ---------- cx-tl-requests ---------- */

const PERMISSIONS = { kind: 'other', tool: 'request_permissions', heading: 'Permissions', title: 'Allow Codex to connect to the internet and edit the contents of /tmp/rates?',
  summary: 'Connect to the internet, edit the contents of /tmp/rates', detail: 'Download the rates and save them next to the project', paths: ['/tmp/rates'],
  choices: [{ id: 'allowOnce', label: 'Allow once' }, { id: 'allowSession', label: 'Allow this conversation' }, { id: 'deny', label: 'Deny' }] };
const MCP_ASK = { serverName: 'ledger', mode: 'form', message: 'Allow the ledger MCP server to run tool "get_totals"?', requestedSchema: { type: 'object', properties: {} },
  _meta: { codex_approval_kind: 'mcp_tool_call', persist: ['session', 'always'], tool_name: 'get_totals', tool_title: 'Get the month totals', tool_params: { month: 'April', currency: 'EUR' },
    tool_params_display: [{ name: 'month', value: 'April', display_name: 'Month' }, { name: 'currency', value: 'EUR', display_name: 'Currency' }] } };
const LINK = { mode: 'url', serverName: 'importer', message: 'Sign in to the bank portal to allow the import.', url: 'https://example.com/bank/sign-in?from=importer' };

/* The most room, in pixels, between the foot of a request's card that takes the message box's place and the top of
   Work locally under it: the bar's own room over that strip. */
const FOOT_GAP = 40;

/* Where the open request's card ends over Work locally: the card's bottom, the strip's top and the room between them
   (`gap`), with the message's bottom for the picture. Null without both. */
function readCardFoot() {
  const cards = [...document.querySelectorAll('#log > .permission')].filter((c) => !c.hidden && !c.classList.contains('settled') && c.getBoundingClientRect().height > 0);
  const card = cards.pop(), where = document.querySelector('.cx-where');
  if (!card || !where || !where.getClientRects().length) return null;
  const c = card.getBoundingClientRect(), w = where.getBoundingClientRect();
  const msg = [...document.querySelectorAll('#log .msg.user')].pop();
  return { card: { top: Math.round(c.top), bottom: Math.round(c.bottom) }, where: Math.round(w.top), gap: Math.round(w.top - c.bottom),
    message: msg ? Math.round(msg.getBoundingClientRect().bottom) : null };
}

/* The open request's card: its words, the parts shown, its answers. */
function readRequest() {
  const cards = [...document.querySelectorAll('.permission')].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0);
  const c = cards.pop();
  if (!c) return null;
  const shown = (sel) => { const n = c.querySelector(sel); return n && !n.hidden && n.getBoundingClientRect().height > 0 ? n.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const params = [...c.querySelectorAll('.cx-params .cx-param')].map((p) => {
    const label = p.querySelector('.cx-param-label');
    const value = p.querySelector('.cx-param-value');
    return { label: label.textContent, value: value.textContent, same: Math.abs(label.getBoundingClientRect().top - value.getBoundingClientRect().top) <= 3,
      valueLeft: Math.round(value.getBoundingClientRect().left), mono: getComputedStyle(value).fontFamily };
  });
  const box = c.querySelector('.cx-params');
  const buttons = [...c.querySelectorAll('.perm-actions button')].filter((b) => !b.hidden && b.getBoundingClientRect().height > 0)
    .map((b) => ({ text: b.textContent.trim(), key: b.dataset.key || '', top: Math.round(b.getBoundingClientRect().top), off: b.disabled }));
  const addr = c.querySelector('.cx-link-address');
  return { cls: c.className, label: shown('.perm-label'), what: shown('.perm-what'), desc: shown('.perm-desc'), detail: shown('.perm-detail'), hint: shown('.prompt-hint'),
    words: c.innerText.replace(/\s+/g, ' ').trim(), params, box: box ? { bg: getComputedStyle(box).backgroundColor, radius: getComputedStyle(box).borderRadius, display: getComputedStyle(box).display } : null,
    buttons, address: addr ? { text: addr.textContent, strong: (addr.querySelector('strong') || {}).textContent || '' } : null, message: shown('.cx-link-message') };
}

async function requests(t) {
  const { call, check, shot, until, sleep } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for its requests')) return;
  const { chat, uri } = opened;
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  const cards = () => chat.evaluate(() => [...document.querySelectorAll('.permission')].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0).length);

  /* A request for permissions (986). */
  const perm = [{ type: 'userMessage', text: 'Fetch the exchange rates.', at: at(1) }, { type: 'turnStart', turnId: 'rq1', at: at(1) },
    { type: 'permission', requestId: 'rq-perm', request: PERMISSIONS, at: at(2) }];
  await post(chat, viewOf(perm, now));
  const p1 = await until(() => chat.evaluate(readRequest), 8000);
  check(!!p1 && p1.label === PERMISSIONS.title && !p1.what && p1.desc === PERMISSIONS.detail && !p1.detail && p1.words.split(PERMISSIONS.title).length === 2,
    'a request for permissions asks its question once, with Codex\'s reason in grey under it and no box of it', p1);
  /* In the message box's place: in a conversation of one message the card still ends right over Work locally, with
     the log's spare room above it, not under the message with that room between it and Work locally. */
  const foot = await chat.evaluate(readCardFoot);
  check(!!foot && foot.gap >= -1 && foot.gap <= FOOT_GAP, `in a short conversation the card ends right over Work locally, at most ${FOOT_GAP}px above it, the log's spare room over the card`, foot);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-req-permissions', { given: true, features: ['codex-request-cards'], part: '#workbench\\.parts\\.editor',
    expect: `The request "${PERMISSIONS.title}" is at the foot of the page, in place of the hidden message box and right above Work locally, with "${PERMISSIONS.detail}" under it in grey, not in a box, and its answers Allow once, Allow this conversation and Deny. The question is not repeated on a second line.` });
  /* Where the focus goes back to once the page has it again with nothing on it focused (lib/focus-back.js), as Codex's
     panel puts it: nowhere while the request waits, its approval taking the message box's place; in the box after. */
  await call('await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); return true;');
  await chat.evaluate(() => { const b = document.querySelector('.permission .perm-actions button:not([hidden])'); if (b) b.focus(); });
  const waitsBack = await awayAndBack(t, chat);
  check(waitsBack.left && waitsBack.back && waitsBack.at === 'body', 'from an answer of the request, while it waits: nothing on the page has the focus once the page has it back, as on Codex\'s panel', waitsBack);
  /* As on Codex's own page, the request replaces the message box while it waits. It does not take the focus, and
     once the page is focused again no element on it has the focus. A click on empty space in the log leaves the focus
     on the log, as on Codex's panel. */
  const boxOut = await chat.evaluate(() => document.getElementById('input').getClientRects().length === 0);
  await chat.evaluate(() => document.getElementById('input').focus());
  const boxWaits = await awayAndBack(t, chat);
  check(boxOut && boxWaits.left && boxWaits.back && boxWaits.at === 'body', 'the message box is out of the page while the request waits, and nothing on the page has the focus once the page has it back, as on Codex\'s panel', { boxOut, ...boxWaits });
  await chat.evaluate(() => { const b = document.querySelector('.permission .perm-actions button:not([hidden])'); if (b) b.focus(); });
  const answerByLog = await awayAndBackByLog(t, chat);
  check(answerByLog.left && answerByLog.clicked && answerByLog.back && answerByLog.at === 'log', "from an answer, back by a click on the log's empty room: the log has the focus, as Codex's panel's conversation takes it", answerByLog);
  const waitLog = await clickLog(t, chat);
  check(waitLog.clicked && waitLog.at === 'log', "a click on the log's empty room with the page keeping the focus: the log has it", waitLog);
  await post(chat, viewOf([...perm, { type: 'permissionSettled', requestId: 'rq-perm', decision: 'deny', choice: 'deny', at: at(3) }], now));
  const gone1 = await until(async () => ((await cards()) === 0 ? true : null), 5000);
  check(!!gone1, 'denied, it leaves no row of its own', await chat.evaluate(readRequest));
  /* Once no request waits, the page gives its message box the focus a moment later if it has the focus then (chat.js
     noteAsks). That is waited for here, while the page keeps the focus on the log, so that it has run before the focus
     is taken out of the page: left pending, it can come after the click on the log's empty room below and take the
     focus from the log. */
  const boxTakes = await until(async () => ((await chat.evaluate(() => document.activeElement === document.getElementById('input'))) ? true : null), 5000, 50);
  check(!!boxTakes, 'denied with the page keeping the focus, the message box takes it once nothing waits', await chat.evaluate(where));
  const settledBack = await awayAndBack(t, chat);
  check(settledBack.left && settledBack.back && settledBack.at === 'message box', 'nothing waits: the message box has the focus once the page has it back, as on Codex\'s panel', settledBack);
  const idleByLog = await awayAndBackByLog(t, chat);
  check(idleByLog.left && idleByLog.clicked && idleByLog.back && idleByLog.at === 'log', "nothing waits, from the message box back by a click on the log's empty room: the log, as on Codex's panel", idleByLog);
  await t.page.keyboard.press('z');
  await sleep(300);
  const keyStays = await chat.evaluate(() => ({ id: document.activeElement && document.activeElement.id, value: document.getElementById('input').value }));
  check(keyStays.id === 'log' && keyStays.value === '', 'a letter typed on the log stays there, as on Codex\'s panel', keyStays);
  await chat.evaluate(() => document.getElementById('input').focus());
  await shot('focus-back-03-codex', { given: true, features: ['focus-back'], part: '#workbench\\.parts\\.editor',
    expect: 'The Codex conversation after the request for permissions was denied: "Fetch the exchange rates." and Working… under it, no request card above the message box, and the message box with the focus, its border in the focus colour.' });

  /* An MCP tool's approval, its call waiting (987, the call's ring). */
  const mcp = approvals.mcpApprovalOf(MCP_ASK).request;
  const mcpEvents = [{ type: 'userMessage', text: 'Get April\'s totals.', at: at(1) }, { type: 'turnStart', turnId: 'rq2', at: at(1) },
    { type: 'toolCall', id: 'mcp-cx-tl', name: 'ledger_get_totals', input: { month: 'April', currency: 'EUR' }, mcp: { server: 'ledger', tool: 'get_totals', serverTitle: 'Ledger', toolTitle: 'Get the month totals' }, at: at(2) },
    { type: 'permission', requestId: 'rq-mcp', toolId: 'mcp-cx-tl', request: mcp, at: at(3) }];
  await post(chat, viewOf(mcpEvents, now));
  const p2 = await until(async () => { const r = await chat.evaluate(readRequest); return r && r.params.length ? r : null; }, 8000);
  const well = await chat.evaluate(paintOf, 'var(--at-well, var(--vscode-textCodeBlock-background))');
  check(!!p2 && p2.params.length === 2 && p2.params.every((x) => x.same && !/sans-serif$/.test(x.mono)) && p2.params[0].valueLeft === p2.params[1].valueLeft
    && p2.params.map((x) => `${x.label} ${x.value}`).join(', ') === 'Month April, Currency EUR' && !!p2.box && p2.box.display === 'grid' && alphaOf(p2.box.bg) > 0,
    'an MCP tool\'s approval lists its parameters in a grey box, each name and value on one line, the values lined up in the editor font', { p2, well });
  const waiting = await chat.evaluate(() => {
    const r = [...document.querySelectorAll('#log .tool.tl')].find((x) => x.classList.contains('waiting'));
    if (!r) return null;
    const cs = getComputedStyle(r, '::before');
    return { cls: r.className, bg: cs.backgroundColor, shadow: cs.boxShadow };
  });
  const blue = await chat.evaluate(paintOf, 'var(--at-theme-focus, var(--vscode-focusBorder))');
  check(!!waiting && waiting.shadow.split(/,(?![^(]*\))/).length === 2 && waiting.shadow !== 'none',
    'its call\'s row waits for the answer with the blue ringed dot', { waiting, blue });
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-req-mcp', { given: true, features: ['codex-request-cards'], part: '#workbench\\.parts\\.editor',
    expect: 'A row for the ledger\'s get_totals call whose timeline dot at the left is blue and ringed, and at the foot of the page, in the message box\'s place right above Work locally, its approval "Allow the ledger MCP server to run tool "get_totals"?" with a rounded grey box of two lines, "Month  April" and "Currency  EUR", with the names in grey and the values lined up in the editor font. Then come the answers Allow once, Allow this conversation, Always allow and Deny.' });

  /* An MCP server's link (988). */
  const link = approvals.urlRequestOf(LINK).request;
  const linkEvents = [{ type: 'userMessage', text: 'Import from the bank.', at: at(1) }, { type: 'turnStart', turnId: 'rq3', at: at(1) },
    { type: 'permission', requestId: 'rq-link', request: link, at: at(2) }];
  await post(chat, viewOf(linkEvents, now));
  const p3 = await until(async () => { const r = await chat.evaluate(readRequest); return r && r.address ? r : null; }, 8000);
  check(!!p3 && p3.cls.includes('cx-link') && p3.label === 'MCP server “importer” asks you to open a link' && p3.address.text === LINK.url && p3.address.strong === 'example.com'
    && p3.message === LINK.message && !/Requested by|Action required|URL https/.test(p3.words),
    'an MCP server\'s link is asked as the Claude Code panel asks it: its title, the address with its host in strong type, the server\'s words', p3);
  check(!!p3 && p3.buttons.map((b) => b.text).join(', ') === 'Open in browser, I’m done, continue, Decline' && p3.buttons.every((b) => !b.key && b.top === p3.buttons[0].top) && !p3.hint,
    'its three answers in a row, not numbered, with no keys to press under them', p3 && p3.buttons);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-req-link', { given: true, features: ['codex-request-cards'], part: '#workbench\\.parts\\.editor',
    expect: 'At the foot of the page, in the message box\'s place right above Work locally, is a card titled "MCP server “importer” asks you to open a link", the address https://example.com/bank/sign-in?from=importer with example.com in bold, "Sign in to the bank portal to allow the import." under it, and three buttons on one line: a filled "Open in browser", then "I’m done, continue" and "Decline" with grey borders. No numbers on the buttons, no "Press 1 to 3", no "Action required" and no "Requested by".' });
  await post(chat, viewOf([...linkEvents, { type: 'permissionSettled', requestId: 'rq-link', decision: 'deny', choice: 'decline', at: at(3) }], now));
  const gone3 = await until(async () => ((await cards()) === 0 ? true : null), 5000);
  check(!!gone3, 'declined, the link leaves no row of its own', await chat.evaluate(readRequest));

  /* A question Codex's model asks (request_user_input): Codex gives it as a request with no call of its own, and the
     page's view model gives it the call a Claude Code question has, so that while it waits the log has the row the
     Claude Code panel keeps for AskUserQuestion, "Question" with the ringed dot of a row that waits for your answer
     (in the theme's own focus colour, chat.css --at-theme-focus, rather than the page's green), over its
     card. */
  const ASK = 'Which date format should the report use?';
  const askSchema = { type: 'object', properties: { date_format: { type: 'string', title: 'Date format', description: ASK,
    oneOf: [{ const: 'ISO 8601', title: 'ISO 8601', description: 'Dates like 2024-03-09' }, { const: 'US', title: 'US', description: 'Dates like 03/09/2024' }] } } };
  const askEvents = [{ type: 'userMessage', text: 'Write the monthly report.', at: at(1) }, { type: 'turnStart', turnId: 'rq4', at: at(1) },
    { type: 'question', requestId: 'rq-ask', message: ASK, schema: askSchema, source: 'requestUserInput', toolId: 'call-ask-cx-tl', blocking: true, at: at(2) }];
  await post(chat, viewOf(askEvents, now));
  const readAsk = (q) => {
    const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => !r.hidden && r.getBoundingClientRect().height > 0);
    const row = rows.find((r) => ((r.querySelector('.tool-name') || {}).textContent || '').trim() === 'Question');
    const cs = row ? getComputedStyle(row, '::before') : null;
    const outside = [...document.querySelectorAll('body *')].filter((n) => !n.closest('#log') && n.children.length === 0 && (n.textContent || '').includes(q)
      && n.getBoundingClientRect().height > 0);
    return { row: row ? { cls: row.className, asking: row.classList.contains('asking'), shadow: cs.boxShadow, bg: cs.backgroundColor } : null,
      names: rows.map((r) => ((r.querySelector('.tool-name') || {}).textContent || '').trim()), card: outside.length > 0 };
  };
  const asking = await until(async () => { const r = await chat.evaluate(readAsk, ASK); return r.row && r.card ? r : null; }, 8000);
  const focusInk = await chat.evaluate(paintOf, 'var(--at-theme-focus, var(--vscode-focusBorder))');
  check(!!asking && asking.row.asking && asking.row.bg === focusInk && asking.row.shadow !== 'none' && asking.row.shadow.split(/,(?![^(]*\))/).length === 2
    && asking.row.shadow.includes(focusInk),
    'while a question of Codex\'s model waits, the log has a row "Question" with the ringed dot of a row that waits for your answer, over the question\'s card, as the Claude Code panel has one',
    { ...(asking || await chat.evaluate(readAsk, ASK)), focusInk });
  await post(chat, viewOf([...askEvents, { type: 'questionSettled', requestId: 'rq-ask', action: 'accept', answer: { date_format: 'ISO 8601' }, at: at(3) }], now));
  const answered = await until(async () => { const r = await chat.evaluate(readAsk, ASK); return !r.row || !r.row.asking ? r : null; }, 5000);
  check(!!answered, 'answered, no row for it waits any more', await chat.evaluate(readAsk, ASK));
  await closeTab(call, uri);
  await dropStandIn(call);
}

/* ---------- cx-tl-thinking ---------- */

/* The thinking row and the reply of the last turn: their times and the seconds after the message each shows. A reload
   is left out: the stand-in keeps no turns, so a reopened conversation shows its own made-up history
   (test/parts/96t-codex-items.js checks that each streamed piece carries the time its item started). */
function readThinking() {
  const think = [...document.querySelectorAll('#log details.reasoning')].pop();
  const reply = [...document.querySelectorAll('#log .msg.reply')].pop();
  const of = (n, sel) => {
    if (!n) return null;
    const time = n.querySelector(sel);
    const after = time && time.nextElementSibling && time.nextElementSibling.classList.contains('elapsed') ? time.nextElementSibling.textContent.trim() : '';
    return { time: time ? time.textContent.trim() : '', elapsed: after, words: n.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) };
  };
  return { think: of(think, 'summary .time'), reply: of(reply, '.meta .time') };
}
const secondsOf = (s) => { const m = /(\d+(?:\.\d+)?)\s*s\b/.exec(String(s || '')); const n = /(\d+)\s*m\b/.exec(String(s || '')); return m || n ? (n ? Number(n[1]) * 60 : 0) + (m ? Number(m[1]) : 0) : NaN; };

async function thinking(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for a thinking row')) return;
  const { chat } = opened;
  await chat.fill('#input', THINK);
  await chat.press('#input', 'Enter');
  /* The first message starts the conversation in place of the one that waited for it: its page may be another. */
  const done = await until(async () => {
    const f = await frameWith(page, 'body[data-agent="Codex"] #log details.reasoning', 2000).catch(() => null);
    if (!f) return null;
    const r = await f.evaluate(readThinking);
    return r.reply && /Round each line/.test(r.reply.words) ? { f, r } : null;
  }, 40000);
  if (!check(!!done, 'the stand-in\'s turn draws a thinking row and the reply', done ? done.r : null)) return;
  const live = done.r;
  const thought = secondsOf(live.think.elapsed);
  const replied = secondsOf(live.reply.elapsed);
  check(Number.isFinite(thought) && Number.isFinite(replied) && replied - thought >= (THINK_PAUSE_MS / 1000) - 1,
    `a thinking row whose words came ${THINK_PAUSE_MS / 1000} seconds after it started has the time it started, not the time its words came`, live);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-thinking', { features: ['codex-thinking-time'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation: the message "${THINK}", then a folded thinking row "Thought for 4s" whose time, the same second as the message's, is 0s after it, and the reply "Round each line, then add them up." 4s after it.` });
  await closeTab(call, opened.uri);
  await dropStandIn(call);
}

/* ---------- cx-tl-live ---------- */

/* In the page: the last thinking row (open, its label, the words in its body, and whether the seconds after the
   message are drawn on its line), and the rows of the last turn after it. */
function readLive() {
  const seen = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const think = [...document.querySelectorAll('#log details.reasoning')].pop();
  const after = think ? think.querySelector(':scope > summary > .elapsed') : null;
  const tools = [...document.querySelectorAll('#log .tool.tl')].filter(seen).map((r) => ({ text: r.innerText.replace(/\s+/g, ' ').trim().slice(0, 200),
    mcp: !!r.querySelector('.cx-mcp-out') }));
  const replies = [...document.querySelectorAll('#log .msg.reply')].filter(seen).map((r) => (r.querySelector('.md') || r).innerText.replace(/\s+/g, ' ').trim());
  const card = document.querySelector('#log .changes-card .changes-box');
  return { think: think ? { open: think.open, label: (think.querySelector('.label') || {}).textContent || '', words: ((think.querySelector('.md') || {}).innerText || '').trim(),
    delayShown: !!after && seen(after), delay: after ? after.textContent : null } : null, tools, replies, card: !!card };
}

/* In the page: the room under an MCP call's result, from the bottom of its last block to the bottom of the result. */
function readMcpRoom() {
  const out = document.querySelector('#log .cx-mcp-out');
  if (!out || !out.getClientRects().length) return null;
  const kids = [...out.children].filter((k) => !k.classList.contains('cx-mcp-raw') && k.getClientRects().length);
  const last = kids[kids.length - 1];
  const raw = out.querySelector('.cx-mcp-raw');
  return last ? { room: Math.round(out.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom), raw: !!raw,
    rawInside: !!raw && raw.getBoundingClientRect().bottom <= out.getBoundingClientRect().bottom + 0.5 } : null;
}

/* In the page: each MCP call's progress in sight (codex-timeline.js paintMcpProgress): its words, the dot before them,
   whether it is on the call's row itself, on one line, inside the row and clear of the call's words, and whether those
   words are still in sight beside it. */
function readMcpProgress() {
  const seen = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  return [...document.querySelectorAll('#log .cx-mcp-progress')].filter(seen).map((p) => {
    const head = p.closest('.tool-head');
    const r = p.getBoundingClientRect();
    const h = head ? head.getBoundingClientRect() : null;
    const words = head ? head.querySelector('.tool-summary') : null;
    const w = words && seen(words) ? words.getBoundingClientRect() : null;
    return { text: p.textContent, dot: getComputedStyle(p, '::before').content, onRow: !!head && p.parentNode === head,
      oneLine: !!w && r.height <= w.height + 1, inside: !!h && r.left >= h.left - 0.5 && r.right <= h.right + 0.5,
      apart: !!w && w.right <= r.left + 0.5, wordsShown: !!w && w.width > 8 };
  });
}

/* In the page: the widths, from 400 down to 120 pixels, at which the reply's link to a file has its icon and the first
   line of the file's name on different lines. */
function readLinkLines() {
  const a = document.querySelector('#log .msg.reply .md a.cx-file');
  if (!a) return null;
  const md = a.closest('.md');
  const icon = a.querySelector('.codicon');
  const name = a.querySelector('.cx-file-name');
  if (!md || !icon || !name) return { link: true, icon: !!icon, name: !!name };
  const was = md.style.width;
  const apart = [];
  let tried = 0;
  for (let w = 400; w >= 120; w -= 2) {
    md.style.width = `${w}px`;
    tried++;
    const r = document.createRange();
    r.selectNodeContents(name);
    const first = r.getClientRects()[0];
    const i = icon.getBoundingClientRect();
    if (first && Math.abs((i.top + i.bottom) / 2 - (first.top + first.bottom) / 2) > first.height / 2) apart.push(w);
  }
  md.style.width = was;
  return { link: true, tried, apart };
}

/* In the page: the turn's change card at `width` pixels: whether its title is shown whole and its buttons are
   inside the card. */
function readCardAt(width) {
  const box = document.querySelector('#log .changes-card .changes-box');
  if (!box) return null;
  const was = box.style.width;
  box.style.width = `${width}px`;
  const b = box.getBoundingClientRect();
  const title = box.querySelector('.changes-title');
  const buttons = [...box.querySelectorAll('.changes-head > .changes-undo, .changes-head > .changes-view')].filter((x) => x.getClientRects().length);
  const t = title ? title.getBoundingClientRect() : null;
  const out = { width: Math.round(b.width), title: title ? title.textContent : '', titleWidth: t ? Math.round(t.width) : 0,
    titleWhole: !!title && title.scrollWidth <= title.clientWidth + 1 && t.width > 0,
    buttons: buttons.map((x) => { const r = x.getBoundingClientRect(); return { text: x.textContent.trim(), left: Math.round(r.left - b.left), right: Math.round(b.right - r.right), whole: x.scrollWidth <= x.clientWidth + 1 }; }) };
  box.style.width = was;
  return out;
}

/* In the page: watches each frame of the page from now on for 5 s, as window.__cxFrames: whether the page is in sight
   (its body visible and the log's area opaque), and how many rows the log has. */
function watchFrames() {
  if (window.__cxFrames) return true;
  const out = [];
  window.__cxFrames = out;
  const t0 = performance.now();
  const seen = (n) => { if (!n) return false; const c = getComputedStyle(n); return c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) > 0; };
  const tick = () => {
    const log = document.getElementById('log');
    out.push({ ms: Math.round(performance.now() - t0), body: !!document.body && getComputedStyle(document.body).visibility !== 'hidden',
      middle: seen(document.getElementById('middle')), rows: log ? log.querySelectorAll('.msg').length : 0, opening: (document.body && document.body.dataset.opening) || '' });
    if (performance.now() - t0 < 5000 && out.length < 600) requestAnimationFrame(tick);
  };
  tick();
  return true;
}

async function live(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for a turn it runs live')) return;
  await opened.chat.fill('#input', LIVE);
  await opened.chat.press('#input', 'Enter');
  /* The first message starts the conversation in place of the one that waited for it: its page may be another, and
     other steps' Codex pages may still be open. The page is the one whose log has LIVE as your message. */
  const frameOf = async () => {
    for (const f of page.frames()) {
      try {
        if (await f.evaluate((w) => !!document.getElementById('log') && [...document.querySelectorAll('#log .msg.user')].some((u) => u.textContent.includes(w)), LIVE)) return f;
      } catch (_) { /* a frame going away */ }
    }
    return null;
  };
  const thinking = await until(async () => {
    const f = await frameOf();
    const r = f ? await f.evaluate(readLive) : null;
    return r && r.think && r.think.open && /Reading the exporter/.test(r.think.words) ? { f, r } : null;
  }, LIVE_THINK_MS - 500, 100);
  check(!!thinking, 'while the model thinks, its thinking row is open with the summary streaming in view, as Codex\'s page writes it',
    thinking ? thinking.r.think : await (await frameOf() || { evaluate: async () => null }).evaluate(readLive).catch(() => null));
  /* While the MCP call runs as a task: the newest status its server gave it on its row, after its words, as Codex's
     terminal writes it after the call's name; the one before it gone. */
  const progressing = await until(async () => {
    const f = await frameOf();
    const lines = f ? await f.evaluate(readMcpProgress) : null;
    return lines && lines.length === 1 && lines[0].text === LIVE_PROGRESS ? { f, lines } : null;
  }, LIVE_THINK_MS + LIVE_QUEUED_MS + LIVE_MCP_MS, 100);
  const pl = progressing ? progressing.lines[0] : null;
  check(!!pl && pl.onRow && pl.oneLine && pl.inside && pl.apart && pl.wordsShown && /\u00b7/.test(pl.dot),
    `while an MCP call runs as a task, its row says the newest status its server gave it, "${LIVE_PROGRESS}", after a dot on the row's one line, beside the call's words and clear of them, in place of "${LIVE_QUEUED}"`,
    progressing ? progressing.lines : await (await frameOf() || { evaluate: async () => null }).evaluate(readMcpProgress).catch(() => null));
  if (progressing) {
    await pointerAway(progressing.f);
    await quiet(call);
    await shot('cx-tl-mcp-progress', { features: ['codex-live-rows'], part: '#workbench\\.parts\\.editor', settle: 200,
      expect: `A Codex conversation while its echo tool's call runs: the call's row reads "Demo", the tool's words and, after a dot, "${LIVE_PROGRESS}" in a quieter grey on the same line, nothing cut or overlapping; the web search row "${LIVE_SEARCH}" above it.` });
  }
  const done = await until(async () => {
    const f = await frameOf();
    const r = f ? await f.evaluate(readLive) : null;
    return r && r.card && r.replies.some((x) => /^Second part/.test(x)) ? { f, r } : null;
  }, 30000, 250);
  if (!check(!!done, 'the stand-in\'s live turn draws its rows and its change card', done ? done.r : null)) { await dropStandIn(call); return; }
  const chat = done.f;
  await sleep(500);
  const r = await chat.evaluate(readLive);
  const leftOver = await chat.evaluate(readMcpProgress);
  check(leftOver.length === 0 && !r.tools.some((x) => x.text.includes(LIVE_PROGRESS) || x.text.includes(LIVE_QUEUED)),
    'once the MCP call\'s result came, its row says no status of its task any more, as Codex\'s terminal clears it', { leftOver, tools: r.tools });
  check(!!r.think && !r.think.open && /^Thought for \d+s$/.test(r.think.label) && !r.think.delayShown,
    'once the model is done, the thinking row is folded with "Thought for Ns", and no seconds after the message beside it', r.think);
  const search = r.tools.filter((x) => /Web search|Searched/.test(x.text));
  check(search.length === 1 && search[0].text.includes(LIVE_SEARCH) && !/[{}]|"query"/.test(search[0].text),
    `a web search that Codex started before it had a query is one row named by its query, "${LIVE_SEARCH}", not by its input as JSON`, r.tools);
  check(r.replies.length >= 2 && r.replies[r.replies.length - 2] === 'First part of the answer.' && /^Second part of the answer/.test(r.replies[r.replies.length - 1]),
    'two messages of the model in a row are two separate replies', r.replies);
  /* The MCP call's result, open. */
  if (!(await chat.evaluate(() => !!document.querySelector('#log .cx-mcp-out') && document.querySelector('#log .cx-mcp-out').getClientRects().length > 0))) {
    await clickOn(chat, '#log .tool.tl:has(.cx-mcp-out) .tool-head', 5000);
  }
  const mcp = await until(() => chat.evaluate(readMcpRoom), 5000, 200);
  check(!!mcp && mcp.room <= 6 && mcp.rawInside, 'an MCP call\'s result has no empty band under its last block (the raw output\'s button takes no line of its own)', mcp);
  /* Its raw output, a dialog as Codex's: the focus kept on its controls, Esc with the focus outside it closing it, and
     the focus back on the button that opened it (lib/cx-cx101menu.js boxKeys). */
  const FA = require('./cx-cx101menu');
  const RAW = '.cx-raw[role="dialog"]';
  if (await clickOn(chat, '#log .cx-mcp-out .cx-mcp-raw', 5000)) {
    const open = await until(() => chat.evaluate((s) => { const d = document.querySelector(s); return d && !d.hidden ? true : null; }, RAW), 5000);
    if (check(!!open, 'the raw output\'s button opens it over the page')) {
      const on = await FA.boxKeys({ page, until }, chat, RAW, 'Tab', 4);
      const back = await FA.boxKeys({ page, until }, chat, RAW, 'Shift+Tab', 4);
      check(FA.wentRound(on) && FA.wentRound(back), 'in it Tab and Shift+Tab keep the focus on its controls, as in Codex\'s dialog', { on, back });
      await chat.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
      await page.keyboard.press('Escape');
      const shut = await until(() => chat.evaluate((s) => { const d = document.querySelector(s); return !d || d.hidden ? true : null; }, RAW), 3000);
      const onButton = await chat.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains('cx-mcp-raw'); });
      check(!!shut && onButton, 'Esc closes it with the focus outside it and gives the focus back to the button that opened it, as on Codex\'s page', { shut, onButton });
    }
  } else check(false, 'the MCP call\'s result has its raw output\'s button to press');
  const link = await chat.evaluate(readLinkLines);
  check(!!link && link.tried > 0 && Array.isArray(link.apart) && link.apart.length === 0,
    'a reply\'s link to a file keeps its icon on the line of the file\'s name at every width of the reply from 400 to 120 pixels', link);
  const card = await chat.evaluate(readCardAt, 300);
  check(!!card && card.titleWhole && card.buttons.length > 0 && card.buttons.every((x) => x.left >= 0 && x.right >= 0 && x.whole),
    'the turn\'s change card 300 pixels wide shows its whole title, with Undo and View changes inside the card', card);
  await call('await vscode.commands.executeCommand("workbench.action.closeOtherEditors"); return true;').catch(() => {});
  const clicked = await clickOn(chat, '#log .changes-card .changes-file', 5000);
  const tab = await until(() => call(`const t = vscode.window.tabGroups.activeTabGroup.activeTab; if (!t) return null;
    return { label: t.label, multi: typeof vscode.TabInputTextMultiDiff === "function" && t.input instanceof vscode.TabInputTextMultiDiff,
      text: t.input instanceof vscode.TabInputText ? t.input.uri.toString() : "" };`).then((x) => (x && (x.multi || x.text) ? x : null)), 10000, 250);
  check(clicked && !!tab && tab.multi, 'a click on a file of the turn\'s change card opens the diff of all the turn\'s files, as Codex\'s page does', { clicked, tab });
  if (tab) await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-live', { features: ['codex-live-rows'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation after "${LIVE}": a folded "Thought for Ns", a row naming the search "${LIVE_SEARCH}", the echo tool's row, the replies "First part of the answer." and "Second part of the answer, which changes sum.js and the exporter." as two paragraphs, and the turn's change card "Edited 2 files".` });

  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  await post(chat, viewOf([
    { type: 'userMessage', text: 'Pick one for me.', at: at(1) },
    { type: 'turnStart', turnId: 'q1', at: at(1) },
    { type: 'question', requestId: 'ask:q1:c1', message: 'Which colour?', schema: { type: 'object', properties: { color: { type: 'string', title: 'Colour', description: 'Which colour?', enum: ['red', 'blue'] } } }, settled: 'accept', answer: { color: 'red' }, at: at(2) },
    { type: 'questionSettled', requestId: 'ask:q1:c1', action: 'accept', answer: { color: 'red' }, at: at(18) },
    { type: 'text', delta: 'Red it is.', at: at(19) },
    { type: 'turnEnd', turnId: 'q1', reason: 'endTurn', at: at(20) },
  ], now));
  const asked = await until(() => chat.evaluate(() => {
    const q = [...document.querySelectorAll('#log .question, #log .permission')].pop();
    if (!q) return null;
    const time = q.querySelector('.meta > .time');
    const after = time && time.nextElementSibling && time.nextElementSibling.classList.contains('elapsed') ? time.nextElementSibling : null;
    return time && /→/.test(time.textContent) ? { time: time.textContent, delay: after ? after.textContent : null, delayShown: !!after && after.getClientRects().length > 0 && getComputedStyle(after).display !== 'none' } : null;
  }), 8000, 200);
  check(!!asked && !asked.delayShown, 'an answered question\'s time is when it was asked and when it was answered, with no seconds after the message beside them', asked);
  await closeTab(call, opened.uri);

  /* A conversation opened again by its id and slow to read: none of its page's frames shows before its rows are
     drawn. */
  const id = SLOW_ID;
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
  const own = `body[data-conversation="${id}"]`;
  const watching = await until(async () => {
    for (const f of page.frames()) {
      try { if (await f.$(own)) { await f.evaluate(watchFrames); return f; } } catch (_) { /* a frame going away */ }
    }
    return null;
  }, 30000, 20);
  if (!check(!!watching, 'reopening a Codex conversation by its id opens it in a tab')) { await dropStandIn(call); return; }
  await sleep(5500);
  const frames = await watching.evaluate(() => window.__cxFrames || []).catch(() => []);
  const half = frames.filter((f) => f.body && f.middle && f.rows === 0);
  const whole = frames.find((f) => f.body && f.middle && f.rows > 0);
  check(frames.length > 0 && half.length === 0 && !!whole, 'a conversation opened again shows its page only once its rows are drawn',
    { frames: frames.length, half: half.slice(0, 5), firstWhole: whole || null, first: frames.slice(0, 4) });
  await closeChatTabs(call, [id]);
  await dropStandIn(call);
}

/* ---------- cx-tl-gallery-live ---------- */

/* ---------- cx-tl-focus ---------- */

/* A Codex turn of some twenty-five steps, a reply after twelve of them: the events the extension would reduce, from
   `t0` on, a second apart. */
function focusTurn(t0) {
  let k = 0;
  const at = () => t0 + (k += 1000);
  const think = (text) => ({ type: 'reasoning', delta: text, at: at() });
  const call = (id, name, input) => [{ type: 'toolCall', id, name, input, at: at() }, { type: 'toolResult', id, content: 'ok', isError: false, at: at() }];
  const read = (id, file) => call(id, 'shell', { command: `sed -n 1,80p ${file}`, commandActions: [{ type: 'read', command: `sed -n 1,80p ${file}`, name: path.basename(file), path: file }] });
  const search = (id, q) => call(id, 'shell', { command: `rg ${q} src`, commandActions: [{ type: 'search', command: `rg ${q} src`, query: q, path: 'src' }] });
  const run = (id, cmd) => call(id, 'shell', { command: cmd, commandActions: [{ type: 'unknown', command: cmd }] });
  const patch = (id, file) => call(id, 'apply_patch', { patchText: `*** Begin Patch\n*** Update File: ${file}\n@@\n-a\n+b\n*** End Patch`, path: file });
  return [
    { type: 'userMessage', text: 'Fix the refund importer.', at: at() },
    { type: 'turnStart', turnId: 'fo1', at: at() },
    { type: 'text', delta: 'I will look at the importers first.', phase: 'commentary', at: at() },
    think('**Finding the importers**\n\nThe importers live under src/import.'),
    ...read('fo-r1', 'src/import/csv.js'), ...read('fo-r2', 'src/import/json.js'), ...search('fo-s1', 'refund'),
    think('**Reading the refund path**'),
    ...read('fo-r3', 'src/refunds.js'), ...run('fo-c1', 'npm test -- refunds'),
    think('**Checking the failing case**'),
    ...read('fo-r1b', 'src/import/csv.js'), ...run('fo-c2', 'node scripts/check.js'),
    think('**Planning the fix**'), ...search('fo-s2', 'parseAmount'),
    { type: 'text', delta: FOCUS_MID, at: at() },
    think('**Editing the parser**'),
    ...patch('fo-p1', 'src/import/csv.js'), ...run('fo-c3', 'npm test -- refunds'),
    think('**Fixing the second file**'),
    ...patch('fo-p2', 'src/refunds.js'), ...patch('fo-p1b', 'src/import/csv.js'),
    { type: 'text', delta: FOCUS_NOTE, phase: 'commentary', at: at() },
    think('**Looking up the format**'), ...call('fo-w1', 'websearch', { query: 'RFC 4180 negative numbers' }),
    ...read('fo-r4', 'docs/format.md'), ...run('fo-c4', 'npm test'),
    think('**Running everything**'), ...run('fo-c5', 'npm run lint'), ...read('fo-r5', 'CHANGELOG.md'),
    { type: 'text', delta: 'Checking the result once more.', phase: 'commentary', at: at() },
    think('**Reviewing the diff**'),
    { type: 'text', delta: FOCUS_LAST, phase: 'final_answer', at: at() },
    { type: 'turnEnd', turnId: 'fo1', reason: 'endTurn', at: at() },
  ];
}
const FOCUS_MID = 'The CSV importer drops the sign of a refund. I will fix it there.';
const FOCUS_LAST = 'The refunds keep their sign now, and the tests and the linter pass.';
/* A narration between the steps after the reply, which Codex's panel keeps as a row of its own. */
const FOCUS_NOTE = 'Both files are fixed; now the format notes.';
/* What Codex's panel writes on its rows of the steps: those before the reply, then those either side of the narration
   after it. The thought after the last narration has no step by it, and no row. */
const FOCUS_WORDS = ['Read 3 files, searched files 2 times, ran 2 commands', 'Edited 2 files, ran a command', 'Read 2 files, ran 2 commands, searched the web'];

/* In the page: Focus view's lines with their words and whether open; the replies, and for each its time line, words and
   buttons; the step rows shown between the two replies; and every time line shown in the turn (a row's own line, a
   thought's time and model), with the reply it belongs to when it is one's. */
function readFocusFold(mid) {
  const log = document.getElementById('log');
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = (n) => { const b = n.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
  const kids = [...log.children];
  const replies = kids.filter((n) => n.matches('.msg.reply') && shown(n));
  const midAt = kids.findIndex((n) => n.matches('.msg.reply') && text(n.querySelector(':scope > .md')).startsWith(mid));
  const lines = kids.filter((n) => n.matches('.focus-line') && shown(n)).map((n) => ({ words: text(n.querySelector('.focus-words')), rest: text(n.querySelector('.focus-rest')),
    open: n.getAttribute('aria-expanded') === 'true', at: kids.indexOf(n) }));
  const steps = kids.filter((n, i) => i > midAt && n.matches('.tool.tl, details.reasoning') && shown(n)).length;
  const times = [...log.querySelectorAll(':scope > :is(.tool.tl, .msg.reply) > .meta, :scope > details.reasoning > summary > :is(.time, .call-figures)')]
    .filter((n) => shown(n) && text(n)).map((n) => ({ text: text(n), reply: n.parentElement.matches('.msg.reply') ? text(n.parentElement.querySelector(':scope > .md')).slice(0, 40) : '' }));
  return { on: document.body.classList.contains('focus-view'), midAt, lines, steps, times,
    replies: replies.map((r) => {
      const meta = r.querySelector(':scope > .meta');
      const md = r.querySelector(':scope > .md');
      const btns = [...r.querySelectorAll(':scope > .reply-acts > :is(.reply-copy, .reply-mark)')].filter(shown);
      /* The time line comes before the words, with only the heading a screen reader reads between them
         (codex-messages.js roleHeading; chat.js markLines keeps the line before that heading). */
      const next = meta && meta.nextElementSibling;
      const heading = next && next !== md && next.hasAttribute('data-conversation-role') ? next : null;
      return { words: text(md).slice(0, 40), metaFirst: !!meta && (next === md || (!!heading && heading.nextElementSibling === md)), meta: meta && shown(meta) ? box(meta) : null, md: md ? box(md) : null,
        buttons: btns.map(box) };
    }) };
}

async function focus(t) {
  const { call, check, shot, until } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for Focus view on a long turn')) return;
  const { chat } = opened;
  await pageSettled(t, chat);
  const now = Date.now();
  await post(chat, viewOf(focusTurn(now - 120000), now));
  const drawn = await until(async () => { const r = await chat.evaluate(readFocusFold, FOCUS_MID); return r.replies.length >= 2 && r.midAt >= 0 ? r : null; }, 15000);
  if (!check(!!drawn, 'the Codex page draws the long turn with its two replies', await chat.evaluate(readFocusFold, FOCUS_MID))) return;
  /* With Focus view off each reply has its time line over its words and its buttons, where it has them, under them. */
  check(drawn.replies.every((r) => r.metaFirst && (!r.meta || r.meta.bottom <= r.md.top + 4)) && drawn.replies.some((r) => r.buttons.length === 2)
    && drawn.replies.every((r) => r.buttons.every((b) => b.top >= r.md.bottom - 4)),
    'each reply has its time line before its words, and its Copy and Bookmark after them', drawn.replies);
  /* Focus view on, from the page's own button. */
  await chat.click('#focusBtn', { timeout: 10000 }).catch(() => {});
  const folded = await until(async () => { const r = await chat.evaluate(readFocusFold, FOCUS_MID); return r.on && r.lines.length >= 2 && r.steps === 0 ? r : null; }, 10000)
    || await chat.evaluate(readFocusFold, FOCUS_MID);
  const between = folded.lines.filter((l) => l.at > folded.midAt);
  check(folded.on && between.length === 2 && folded.lines.length === 3,
    'in Focus view the steps between two of Codex\'s messages are one line: one before the reply, and one either side of the narration after it, as Codex\'s panel has one row each', folded.lines);
  check(folded.replies.some((r) => r.words.startsWith(FOCUS_NOTE.slice(0, 30))) && folded.replies.some((r) => r.words.startsWith('Checking the result')),
    'the narrations stay in view, as Codex\'s panel keeps each of its messages', folded.replies.map((r) => r.words));
  check(folded.lines.map((l) => l.words).join(' | ') === FOCUS_WORDS.join(' | ') && folded.lines.every((l) => !l.open && !l.rest),
    `the lines say what was done in Codex's words, folded, with no count of calls after them: "${FOCUS_WORDS.join('" and "')}"`, folded.lines);
  const last = folded.replies[folded.replies.length - 1];
  check(folded.times.length === 1 && folded.times[0].reply === FOCUS_LAST.slice(0, 40) && !!last && last.metaFirst && !!last.meta && last.meta.bottom <= last.md.top + 4,
    'the turn\'s time line shows once, over its last reply\'s words', folded.times);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-focus-folded', { given: true, features: ['codex-focus-fold'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation in Focus view: the message "Fix the refund importer.", the line "I will look at the importers first.", one line "${FOCUS_WORDS[0]}" with a chevron, the reply "${FOCUS_MID}", one line "${FOCUS_WORDS[1]}" with a chevron, the line "${FOCUS_NOTE}", one line "${FOCUS_WORDS[2]}" with a chevron, the line "Checking the result once more.", then the last reply "${FOCUS_LAST}" with one small grey time line right over its words and the copy and bookmark icons under them. No thinking row, no command row and no other grey time line shows.` });
  /* A click on the line between the replies shows its steps; the time line still shows once. */
  await chat.evaluate((mid) => {
    const kids = [...document.getElementById('log').children];
    const at = kids.findIndex((n) => n.matches('.msg.reply') && (n.querySelector(':scope > .md') || {}).textContent.trim().startsWith(mid));
    const line = kids.slice(at + 1).find((n) => n.matches('.focus-line'));
    if (line) line.click();
  }, FOCUS_MID);
  const open = await until(async () => { const r = await chat.evaluate(readFocusFold, FOCUS_MID); return r.steps >= 6 ? r : null; }, 8000) || await chat.evaluate(readFocusFold, FOCUS_MID);
  check(open.steps === 6 && open.lines.some((l) => l.at > open.midAt && l.open), 'a click on that line shows each of its steps under it: four calls and the two thoughts among them', { steps: open.steps, lines: open.lines });
  check(open.times.length === 1 && open.times[0].reply === FOCUS_LAST.slice(0, 40), 'opened, the steps show no time line of their own: the turn\'s still shows once, over its last reply', open.times);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-focus-open', { given: true, features: ['codex-focus-fold'], part: '#workbench\\.parts\\.editor',
    expect: `The same Codex conversation in Focus view with the line under the reply "${FOCUS_MID}" opened: under it its steps, two thinking rows, the command row "npm test -- refunds", file change rows for src/import/csv.js and src/refunds.js, then a Collapse row. None of these rows has a grey time line with a time, ctx or a model; the only one is over the last reply "${FOCUS_LAST}".` });
  await chat.click('#focusBtn', { timeout: 10000 }).catch(() => {});
}


/* ---------- cx-tl-skill ---------- */

/* The skill the step's turns read, where Codex keeps a user's skills, and its name in Codex's words. */
const SKILL_FILE = '/home/someone/.agents/skills/release-notes/SKILL.md';
const SKILL_WORDS = 'Release Notes skill';
/* A command reading `file` in folder `cwd`, as Codex reports one it read as a read, and its result. */
const readOf = (id, file, cwd, at, done = true) => [
  { type: 'toolCall', id, name: 'shell', input: { command: `/bin/bash -lc 'sed -n 1,200p ${file}'`, cwd, commandActions: [{ type: 'read', command: `sed -n 1,200p ${file}`, name: path.basename(file), path: file }] }, at },
  ...(done ? [{ type: 'toolResult', id, content: '---\nname: release-notes\n---\n', isError: false, at: at + 500 }] : []),
];
/* The rows and Focus view's lines of the log: each row's name and words, each line's words. */
function readSkillRows() {
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const log = document.getElementById('log');
  return { on: document.body.classList.contains('focus-view'),
    rows: [...log.querySelectorAll('.tool.tl')].filter(shown).map((r) => ({ name: text(r.querySelector('.tool-name')), summary: text(r.querySelector('.tool-summary')) })),
    lines: [...log.children].filter((n) => n.matches('.focus-line') && shown(n)).map((n) => text(n.querySelector('.focus-words'))) };
}
async function skill(t) {
  const { call, check, shot, until } = t;
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for the rows of the skills a turn reads')) return;
  const { chat, uri } = opened;
  await pageSettled(t, chat);
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  const done = [
    { type: 'userMessage', text: 'Write the release notes.', at: at(1) }, { type: 'turnStart', turnId: 'sk1', at: at(1) },
    ...readOf('sk-read', SKILL_FILE, '/work/app', at(2)),
    { type: 'text', delta: 'Following the release notes skill.', at: at(4) }, { type: 'turnEnd', turnId: 'sk1', reason: 'endTurn', at: at(5) },
    { type: 'userMessage', text: 'And the deploy check.', at: at(6) }, { type: 'turnStart', turnId: 'sk2', at: at(6) },
    ...readOf('sk-rel', '.agents/skills/deploy-check/SKILL.md', '/work/app', at(7)), ...readOf('sk-plain', '/work/app/CHANGELOG.md', '/work/app', at(9)),
    { type: 'text', delta: 'The changelog is up to date.', at: at(11) }, { type: 'turnEnd', turnId: 'sk2', reason: 'endTurn', at: at(12) },
  ];
  await post(chat, viewOf(done, now));
  const drawn = await until(async () => { const r = await chat.evaluate(readSkillRows); return r.rows.length >= 3 ? r : null; }, 10000) || await chat.evaluate(readSkillRows);
  const [read, relative, plain] = drawn.rows;
  check(!!read && read.name === 'Read' && read.summary === SKILL_WORDS,
    `the command that read the skill's SKILL.md is the row "Read ${SKILL_WORDS}", as Codex's panel names it`, drawn.rows);
  check(!!relative && relative.name === 'Read' && relative.summary === 'Deploy Check skill', 'a skill read by its path in the folder the command ran in too', drawn.rows);
  check(!!plain && plain.name === 'Read' && /CHANGELOG\.md$/.test(plain.summary) && !/skill/i.test(plain.summary), 'a read of any other file keeps its path', drawn.rows);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-skill', { given: true, features: ['codex-skill-rows'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation with two turns. Under "Write the release notes." one row "Read ${SKILL_WORDS}" and the reply "Following the release notes skill.". Under "And the deploy check." the rows "Read Deploy Check skill" and "Read" followed by a path ending in CHANGELOG.md, then the reply. Not: a row naming SKILL.md or a .agents folder, words cut off or overlapping.` });
  /* Focus view on, from the page's own button: the first turn's one step is its line's words. */
  await chat.click('#focusBtn', { timeout: 10000 }).catch(() => {});
  const folded = await until(async () => { const r = await chat.evaluate(readSkillRows); return r.on && r.lines.length >= 2 ? r : null; }, 10000) || await chat.evaluate(readSkillRows);
  check(folded.on && folded.lines[0] === `Read ${SKILL_WORDS}`, `in Focus view the line of the turn whose one step read the skill says "Read ${SKILL_WORDS}"`, folded.lines);
  /* A read of a skill still running: its line says which skill it reads. */
  const running = [...done.slice(0, 2), ...readOf('sk-live', SKILL_FILE, '/work/app', at(2), false)];
  await post(chat, viewOf(running, now));
  const live = await until(async () => { const r = await chat.evaluate(readSkillRows); return r.lines.some((l) => /^Reading/.test(l)) ? r : null; }, 10000) || await chat.evaluate(readSkillRows);
  check(live.lines.includes(`Reading ${SKILL_WORDS}`), `while a read of the skill runs, its line says "Reading ${SKILL_WORDS}"`, live.lines);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-skill-reading', { given: true, features: ['codex-skill-rows'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation in Focus view: the message "Write the release notes." and under it one line "Reading ${SKILL_WORDS}" with the shimmer or ring of work under way. Not: "Reading SKILL.md", words cut off or overlapping.` });
  await chat.click('#focusBtn', { timeout: 10000 }).catch(() => {});
  await closeTab(call, uri);
}

/* ---------- turn-skills-codex ---------- */

/* A Codex turn that reads two skills' SKILL.md, one by its whole path and one by its path in the folder the command ran
   in, and a file, then replies: under the reply, after its Copy, Bookmark and …, the line "Skills: release-notes ·
   deploy-check", each name a link to the SKILL.md the command read (lib/turn-skills.js). */
const TURN_SKILLS_REPLY = 'Release notes written; the deploy check passed.';
async function turnSkills(t) {
  const { call, check, shot, until } = t;
  const { readLines, checkLine } = require('./turn-skills');
  const opened = await codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for the line of the skills a turn read')) return;
  const { chat, uri } = opened;
  await pageSettled(t, chat);
  const now = Date.now();
  const at = (sec) => now - 60000 + sec * 1000;
  await post(chat, viewOf([
    { type: 'userMessage', text: 'Write the release notes and check the deploy.', at: at(1) }, { type: 'turnStart', turnId: 'ts1', at: at(1) },
    ...readOf('ts-a', SKILL_FILE, '/work/app', at(2)), ...readOf('ts-b', '.agents/skills/deploy-check/SKILL.md', '/work/app', at(4)),
    ...readOf('ts-c', '/work/app/CHANGELOG.md', '/work/app', at(6)),
    { type: 'text', delta: TURN_SKILLS_REPLY, at: at(8) }, { type: 'turnEnd', turnId: 'ts1', reason: 'endTurn', at: at(9) },
  ], now));
  const lines = await until(async () => { const l = await chat.evaluate(readLines).catch(() => []); return l.length ? l : null; }, 10000, 200) || await chat.evaluate(readLines);
  const line = checkLine(check, lines, [['release-notes', SKILL_FILE], ['deploy-check', '/work/app/.agents/skills/deploy-check/SKILL.md']], 'Codex');
  check(!!line && line.lines === 1, 'Codex: the line has room on one line after the buttons', line);
  await pointerAway(chat);
  await quiet(call);
  await shot('turn-skills-codex', { given: true, features: ['turn-skills-line'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation in a dark theme: the message "Write the release notes and check the deploy.", the rows "Read Release Notes skill", "Read Deploy Check skill" and "Read CHANGELOG.md", the reply "${TURN_SKILLS_REPLY}", and under it on the left the Copy, Bookmark and … icons followed by "Skills:" in grey and "release-notes · deploy-check" in the blue of a link. Not: the names over the icons, cut off, or on a line of their own away from the icons.` });
  await closeTab(call, uri);
}

/* The rows the looks of the last turn are drawn in (each with the photo icon a look's row has): its words, whether it is
   the gallery's row (cx-gallery), open (cx-gallery-open), put away (cx-gallery-more) and shown, the images in its
   gallery, the figures over it and whether its head says it is open; and whether the reply has come. */
function readLooks(reply) {
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => r.querySelector('.tool-head > .cx-photos'));
  return {
    rows: rows.map((r) => ({
      words: ((r.querySelector('.tool-name') || {}).textContent || '').trim(),
      gallery: r.classList.contains('cx-gallery'), open: r.classList.contains('cx-gallery-open'), away: r.classList.contains('cx-gallery-more'),
      shown: !r.hidden && getComputedStyle(r).display !== 'none',
      images: r.querySelectorAll('.cx-gallery-strip .tool-image').length,
      figures: ((r.querySelector('.call-figures') || {}).textContent || '').trim(),
      expanded: (r.querySelector('.tool-head') || { getAttribute: () => null }).getAttribute('aria-expanded'),
    })),
    replied: [...document.querySelectorAll('#log .msg.reply')].some((m) => m.textContent.includes(reply)),
  };
}
/* The words of the gallery's row as they roll (codex-timeline.js paintCount): its parts, the count's box and its first
   place (the digit, and the word or digit it replaced), the plural's ending, the animations each runs, and
   whether motion is reduced. */
function readRoll() {
  const row = [...document.querySelectorAll('#log .tool.cx-gallery')].find((r) => !r.hidden && getComputedStyle(r).display !== 'none');
  const name = row && row.querySelector('.tool-name');
  if (!name) return null;
  const num = name.querySelector('.cx-num');
  const place = num && num.querySelector('.cx-place');
  const digit = place && place.querySelector('.cx-digit');
  const ending = name.querySelector('.cx-ending');
  const anim = (n, pseudo) => (n ? getComputedStyle(n, pseudo || null).animationName : null);
  return { words: name.textContent.trim(), kids: [...name.children].map((k) => k.className), label: num ? num.getAttribute('aria-label') : null,
    from: place ? place.getAttribute('data-from') : null, word: place ? place.getAttribute('data-word') : null, digit: digit ? digit.textContent : null,
    ending: ending ? { text: ending.textContent, arrive: ending.classList.contains('cx-arrive') } : null,
    anim: { place: anim(place), digit: anim(digit), leaving: anim(place, '::before'), ending: anim(ending) },
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('vscode-reduce-motion') };
}
const oneGallery = (r, n) => {
  const shown = r.rows.filter((x) => x.shown);
  return shown.length === 1 && shown[0].words === `Viewed ${n} images` && shown[0].gallery && shown[0].open && shown[0].expanded === 'true' && shown[0].images === n
    && r.rows.filter((x) => !x.shown).every((x) => x.away);
};

async function galleryLive(t) {
  const { page, call, check, shot, until, frameWith, folder } = t;
  const image = path.join(folder, 'cx-tl-gallery.png');
  fs.writeFileSync(image, pngOf(96, 64));
  /* The stand-in sends the usage of the call that ran the script once `<go>.ran` is there, and the reply once
     `<go>.answer` is (test/fake-codex/gallery-run.js). */
  const go = path.join(folder, 'cx-tl-gallery-go');
  /* The second look waits for `<go>.look2` (GALLERY_GATED), so that the page shows the first alone before it. */
  const opened = await codexPage(t, { GALLERY_GO: go, GALLERY_IMAGE: image, LOOKS: '2', GALLERY_GATED: '1' }, 'Gallery stand-in');
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for a turn that looks at images from a script')) return;
  await opened.chat.fill('#input', galleryRun.LOOK_ASK);
  await opened.chat.press('#input', 'Enter');
  /* The first message starts the conversation in place of the one that waited for it: its page may be another. */
  const shownAs = (r, words) => { const shown = r.rows.filter((x) => x.shown); return shown.length === 1 && shown[0].words === words && shown[0].gallery; };
  const first = await until(async () => {
    const f = await frameWith(page, 'body[data-agent="Codex"] #log .tool.cx-gallery', 2000).catch(() => null);
    if (!f) return null;
    const r = await f.evaluate(readLooks, galleryRun.REPLY);
    return shownAs(r, 'Viewed an image') ? { f, r } : null;
  }, 40000);
  if (!check(!!first, 'the first look of the stand-in\'s script, while its turn runs, is its row, Viewed an image', first ? first.r : null)) return;
  fs.writeFileSync(`${go}.look2`, '');
  const looked = await until(async () => {
    const f = await frameWith(page, 'body[data-agent="Codex"] #log .tool.cx-gallery', 2000).catch(() => null);
    if (!f) return null;
    const r = await f.evaluate(readLooks, galleryRun.REPLY);
    return oneGallery(r, 2) ? { f, r } : null;
  }, 15000);
  if (!check(!!looked, 'the two looks of the stand-in\'s script are one row, Viewed 2 images, its images under it', looked ? looked.r : null)) return;
  const chat = looked.f;
  /* While the turn runs the count rolls as on Codex's page: the 2 comes in where "an" stood, which goes up and
     narrows to a digit's width, and the plural's s grows in and then fades in; where motion is reduced the words simply
     change, as on Codex's page. */
  const roll = await chat.evaluate(readRoll);
  check(!!roll && roll.words === 'Viewed 2 images' && (roll.reduced
    ? roll.kids.length === 0
    : roll.label === '2' && roll.from === 'an' && roll.word === 'true' && roll.digit === '2' && !!roll.ending && roll.ending.text === 's' && roll.ending.arrive
      && /\bcx-narrow\b/.test(roll.anim.place) && roll.anim.digit === 'cx-digit-in' && roll.anim.leaving === 'cx-digit-out'
      && /\bcx-ending-grow\b/.test(roll.anim.ending) && /\bcx-ending-fade\b/.test(roll.anim.ending)),
    'the second look while the turn runs rolls the count, as Codex\'s page rolls it: the 2 comes in where "an" stood, which goes up, and the plural\'s s grows in and fades in', roll);
  const readFrames = () => chat.evaluate(() => [...document.querySelectorAll('#log .tool.cx-gallery .cx-gallery-strip > .tool-image')].map((n) => {
    const img = n.querySelector('img');
    const f = n.getBoundingClientRect(), i = img ? img.getBoundingClientRect() : null;
    return { ready: n.classList.contains('cx-ready'), frame: Math.round(f.height * 10) / 10,
      image: i ? Math.round(i.height * 10) / 10 : null, edge: getComputedStyle(n).borderTopWidth, edgeColour: getComputedStyle(n).borderTopColor,
      inside: !!i && i.left >= f.left - 0.5 && i.right <= f.right + 0.5 && i.top >= f.top - 0.5 && i.bottom <= f.bottom + 0.5,
      over: i ? i.top - f.top : null, under: i ? f.bottom - i.bottom : null };
  }));
  const frames = (await until(async () => { const f = await readFrames(); return f.length === 2 && f.every((x) => x.ready) ? f : null; }, 8000)) || await readFrames();
  check(frames.length === 2 && frames.every((x) => x.ready && x.image > 0 && parseFloat(x.edge) > 0 && alphaOf(x.edgeColour) > 0 && x.inside && Math.abs(x.over - x.under) <= 1),
    'each image sits wholly inside its frame and centred in its height, and the frame has an edge that shows', frames);
  /* The script ends: the usage of the call that ran it comes, and the looks take its figures, their share of the
     context (ctx) with them, which they had none of before; the reply has not come. */
  const before = await chat.evaluate(readLooks, galleryRun.REPLY);
  if (!check(before.rows.length === 2 && before.rows.every((x) => !/\bctx\b/.test(x.figures)), 'before the script ends, the looks show no share of the context', before)) return;
  fs.writeFileSync(`${go}.ran`, '');
  const ran = await until(async () => { const r = await chat.evaluate(readLooks, galleryRun.REPLY); return r.rows.length === 2 && r.rows.every((x) => /\bctx\b/.test(x.figures)) ? r : null; }, 15000);
  if (!check(!!ran && !ran.replied, 'the usage of the call that ran the script gives the looks their figures, and the reply has not come', ran)) return;
  check(oneGallery(ran, 2) && !ran.rows.some((x) => x.shown && x.words === 'Viewed an image'),
    'as the script ends, still one row, Viewed 2 images, open with its chevron and both images under it, the other look put away: no row of an image\'s own', ran);
  await pointerAway(chat);
  await quiet(call);
  await shot('cx-tl-gallery-live', { features: ['codex-gallery-live'], part: '#workbench\\.parts\\.editor',
    expect: `A Codex conversation whose turn still runs: the message "${galleryRun.LOOK_ASK}", the line "I'll open the image 2 times in order.", then one row whose time line ends with "ctx 1%" and the model, a small icon of a photo over a tilted card, "Viewed 2 images" and a chevron after it, and under it, along a thin line down its left, two small dark blue pictures with a light band across the middle side by side; under them Working... . No row says "Viewed an image", and no other row stands under the gallery's. The reply "${galleryRun.REPLY}" is not there yet.` });
  /* The reply. */
  fs.writeFileSync(`${go}.answer`, '');
  const replied = await until(async () => { const r = await chat.evaluate(readLooks, galleryRun.REPLY); return r.replied ? r : null; }, 15000);
  check(!!replied && oneGallery(replied, 2), 'and once the reply has come, still the one row', replied);
  await closeTab(call, opened.uri);
  await dropStandIn(call);
}

/* Step `run`, wrapped so that the window gets its own Codex channel back however the step ends, including an early
   return after a failed check. The wrapper sits outside ownTabsClosed, so the tabs the step opened on the stand-in are
   closed before the channel goes back, in the same order the step itself uses. */
const standInDropped = (run) => async (t) => {
  try {
    return await run(t);
  } finally {
    await dropStandIn(t.call);
  }
};

/* However it ends, each step closes the chat tabs it opened by their ids (lib/own-tabs.js), and the plan step also
   closes its plan's tab: a tab left open is the page a later step finds first. Then the Codex channels setting
   goes back to its default (standInDropped), which a step that returned early left on its stand-in. */
module.exports = { plan: standInDropped(ownTabsClosed(plan, closePlanTabs)), cards: standInDropped(ownTabsClosed(cards)),
  commands: standInDropped(ownTabsClosed(commands)), requests: standInDropped(ownTabsClosed(requests)), thinking: standInDropped(ownTabsClosed(thinking)),
  live: standInDropped(ownTabsClosed(live)), galleryLive: standInDropped(ownTabsClosed(galleryLive)), focus: standInDropped(ownTabsClosed(focus)), skill: standInDropped(ownTabsClosed(skill)), turnSkills: standInDropped(ownTabsClosed(turnSkills)), handle, codexPage, closeTab, pageSettled, useStandIn, dropStandIn, pointerAway, viewOf, pngOf, cardEdgeOk, THINK };
