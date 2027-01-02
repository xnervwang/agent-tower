// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A narrow chat's log on each agent's page, for test/vscode/chat/run.js: with an editor beside the chat and the chat's
 * group about 395 pixels wide, the page is sent a turn with a thinking row that has its time, its delay from the
 * message (none on a Codex page) and its model, a command whose time line has its time, its delay and the turn's
 * figures (the context's share, the cost and the model), then an Agent Tower notice: the program's long line about commands left running. On a Codex page (the stand-in app-server of lib/cx-timeline-rows.js), a Claude Code page (the stand-in
 * claude of lib/t3-replies-common.js) and an OpenCode page alike, nothing of that turn runs past the log's column or under
 * the rail, and the log does not scroll sideways, so no scrollbar under it takes its height: the notice, Agent Tower's
 * card on every page, is folded to its one line, which starts with what happened ("No longer running"), those words
 * whole, the rest cut with an ellipsis where the column ends; the thinking row
 * wraps after its parts, its words with their arrow, on the Claude Code and OpenCode pages, and on a Codex page leaves
 * out its model, as the time line over the reply does, and keeps to one line, its time and its words with
 * their arrow; the command's time line wraps between its parts, each whole. A second thinking row after the command has
 * no time, as a conversation opened from history has none: it keeps no room for one, its first part starting at the
 * row's left edge and each of its lines at that edge. The time line over
 * the reply, one line, keeps the time, the turn's duration and the context share, each whole
 * and with no ellipsis: the cost and the model are left out of it in so narrow a log, and the hover of its figures
 * names them. The reply's Copy and Bookmark, on their row under its words, get the pointer at their centres, the
 * time line letting it through, there and again with the editor beside the chat closed and the chat as wide as the window.
 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const t3 = require('./t3-replies-common');
const { laidOut } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
/* The dialog the stand-in app-server's conversation brings up, put away with Cancel before a picture. */
const HOOKS_DIALOG = 'Trust the work plan hooks in Codex?';
/* The chat's group about this wide, as with an editor beside the chat in a window of common size. */
const NARROW_GROUP = 395;
const NOTICE = 'Agent Tower notice, not a message from the user: No longer running: 2 commands this conversation left running detached. '
  + 'Their exit codes cannot be known; look at their output if you need the result.';
/* A model each page names after the thinking row's delay, long enough that the row cannot keep to one line. */
/* The command each page's turn runs, as its agent names the call. */
const COMMANDS = { codex: ['exec_command', { command: 'npm run watch' }], claude: ['Bash', { command: 'npm run watch', description: 'Start the build watch' }],
  opencode: ['bash', { command: 'npm run watch', description: 'Start the build watch' }] };
const MODELS = { codex: 'gpt-5.5-codex-max', claude: 'claude/claude-opus-5-5-20261201', opencode: 'amazon-bedrock/anthropic.claude-opus-5-5-20261201-v1:0' };
/* The words of the thinking row drawn without a time. */
const UNTIMED = 'Checking that the watch has settled.';

/* The turn and the notice each page is drawn, as the view model gives them for `engine`, its times just past. */
function viewFor(engine) {
  const t0 = Date.now() - 30000;
  const events = [
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Start the build watch and tell me when it settles.', at: t0 },
    { type: 'turnStart', turnId: 'nl1', at: t0, modelId: MODELS[engine], effort: 'medium' },
    { type: 'reasoning', delta: 'Starting the watch in the background, then checking on it.', at: t0 + 12000, durationMs: 3000 },
    { type: 'usage', input: 61000, output: 400, contextUsed: 61400, contextWindow: 1000000, costUsd: 0.031 },
    { type: 'toolCall', id: 'nl1-call', name: COMMANDS[engine][0], input: COMMANDS[engine][1], at: t0 + 14000 },
    { type: 'toolResult', id: 'nl1-call', content: 'watching', at: t0 + 15000 },
    { type: 'reasoning', delta: UNTIMED, at: t0 + 15500, durationMs: 2000 },
    { type: 'text', delta: 'Started it; it is watching the build now.', at: t0 + 16000 },
    { type: 'turnEnd', turnId: 'nl1', reason: 'endTurn', at: t0 + 17000 },
    { type: 'userMessage', text: NOTICE, synthetic: true, at: t0 + 20000 },
  ];
  const view = vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 21000));
  /* The view model gives every row a time; the second thinking row is drawn without one, as a row from history. */
  return { ...view, items: view.items.map((it) => {
    if (it.kind !== 'reasoning' || it.text !== UNTIMED) return it;
    const { at, ...rest } = it;
    return rest;
  }) };
}

/* In the page: the buttons under the log's last reply that has them, each with what the pointer meets at its centre
   and whether that is the button itself (or a part of it). */
function actsHit() {
  const log = document.getElementById('log');
  const reply = [...log.querySelectorAll('.msg.reply.tl')].filter((r) => r.querySelector(':scope > .reply-acts > .reply-act')).pop();
  if (!reply) return [];
  return [...reply.querySelectorAll(':scope > .reply-acts > .reply-act')].filter((b) => b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none').map((b) => {
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { button: b.classList[1] || b.className, hit: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className || '').split(' ').join('.')}` : null, self: !!hit && b.contains(hit) };
  });
}

/* In the page: the log's column, whether the log scrolls sideways, its notices and its thinking rows, each with how
   far right its shown parts reach and on how many lines they sit. */
function narrowLog() {
  const log = document.getElementById('log');
  const cs = getComputedStyle(log);
  const r = log.getBoundingClientRect();
  const left = r.left + parseFloat(cs.paddingLeft);
  const right = r.right - parseFloat(cs.paddingRight);
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const rects = (nodes) => nodes.flatMap((n) => [...n.getClientRects()]).filter((x) => x.width > 0);
  /* The lines `rs` sit on, top first, each with where it starts: two boxes are on one line when they overlap by more
     than half the lower one's height. Words in two fonts on one line, as a row's time beside its words, have boxes
     whose middles lie a pixel or two apart, while two lines overlap by a pixel or two at most. */
  const rowsOf = (rs) => {
    const out = [];
    for (const q of [...rs].sort((a, b) => a.top - b.top)) {
      const x = out.find((y) => Math.min(y.bottom, q.bottom) - Math.max(y.top, q.top) > Math.min(y.bottom - y.top, q.height) / 2);
      if (x) { x.left = Math.min(x.left, q.left); x.top = Math.min(x.top, q.top); x.bottom = Math.max(x.bottom, q.bottom); } else out.push({ top: q.top, bottom: q.bottom, left: q.left });
    }
    return out;
  };
  const lines = (rs) => rowsOf(rs).length;
  const reach = (rs) => ({ right: Math.round(Math.max(...rs.map((x) => x.right))), left: Math.round(Math.min(...rs.map((x) => x.left))) });
  /* Where the words that say what happened, "No longer running", sit in the one line `w` of a notice: how far into its
     words they start, how far right their box reaches (a Range over them), and the right edge of what the line shows
     of its words, short of the ellipsis when the line is cut. */
  const STATUS = 'No longer running';
  const statusIn = (w) => {
    const walk = document.createTreeWalker(w, NodeFilter.SHOW_TEXT);
    let before = 0;
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      const at = t.data.indexOf(STATUS);
      if (at < 0) { before += t.data.length; continue; }
      const range = document.createRange();
      range.setStart(t, at);
      range.setEnd(t, at + STATUS.length);
      const box = range.getBoundingClientRect();
      const cs = getComputedStyle(w);
      const pen = document.createElement('canvas').getContext('2d');
      pen.font = cs.font;
      const ellipsis = w.scrollWidth > w.clientWidth ? pen.measureText('\u2026').width : 0;
      const edge = w.getBoundingClientRect().left + w.clientLeft + w.clientWidth - parseFloat(cs.paddingRight) - ellipsis;
      return { start: before + at, right: Math.round(box.right * 10) / 10, edge: Math.round(edge * 10) / 10, width: Math.round(box.width * 10) / 10 };
    }
    return null;
  };
  /* Each of Agent Tower's notices, its card (chat.js towerCard): how far its mark, its head and its one line reach,
     whether it is folded to that line, on how many lines the line's words sit, whether they are cut with an ellipsis,
     and where in them the words saying what happened are. */
  const sys = [...log.querySelectorAll('details.aside.tower-notice')].filter(shown).map((s) => {
    const words = s.querySelector('.tn-line .tn-words');
    const rs = rects([s.querySelector('.tn-mark'), s.querySelector('.tn-head'), s.querySelector('.tn-line')].filter(shown));
    return { ...reach(rs), lines: shown(words) ? lines(rects([words])) : 0, folded: !s.open && shown(words),
      cut: shown(words) ? words.scrollWidth > words.clientWidth && getComputedStyle(words).textOverflow === 'ellipsis' : null, words: s.textContent.slice(0, 60),
      status: shown(words) ? statusIn(words) : null };
  });
  const think = [...log.querySelectorAll('details.reasoning:not(.aside) > summary')].filter(shown).map((sm) => {
    const parts = [...sm.children].filter(shown);
    const label = sm.querySelector('.label');
    const caret = sm.querySelector('.thought-caret');
    const time = sm.querySelector(':scope > .time');
    const mid = (n) => { const b = [...n.getClientRects()].pop(); return b ? b.top + b.height / 2 : 0; };
    /* The gap between the time and the words when both are on one line; none otherwise. */
    const tb = time && shown(time) ? [...time.getClientRects()].pop() : null;
    const lb = label ? [...label.getClientRects()][0] : null;
    const timeGap = tb && lb && Math.abs((tb.top + tb.height / 2) - (lb.top + lb.height / 2)) < 6 ? Math.round((lb.left - tb.right) * 10) / 10 : null;
    /* Where the row's parts start: the left edge of the row's content box, and where each line of parts begins. */
    const sc = getComputedStyle(sm);
    const edge = sm.getBoundingClientRect().left + parseFloat(sc.borderLeftWidth) + parseFloat(sc.paddingLeft);
    return { ...reach(rects(parts)), lines: lines(rects(parts)), label: label ? label.textContent : '', elapsed: shown(sm.querySelector('.elapsed')),
      model: (sm.querySelector('.call-figures') || {}).textContent || '', modelShown: shown(sm.querySelector('.call-figures')), together: !caret || Math.abs(mid(caret) - mid(label)) < 6,
      time: time && time.textContent ? time.textContent : '', timeShown: shown(time), timeGap, edge: Math.round(edge * 10) / 10,
      starts: rowsOf(rects(parts)).map((x) => Math.round(x.left * 10) / 10) };
  });
  /* Each call's time line: how far its parts reach, on how many lines, and whether each part of its figures is on one. */
  const calls = [...log.querySelectorAll('.tool > .meta')].filter(shown).map((m) => {
    const parts = [...m.querySelectorAll(':scope > .time, :scope > .elapsed, :scope > .call-figures > :is(.fig, .dur), :scope > .stamp > .time, :scope > .stamp > .elapsed, :scope > .stamp > .call-figures > :is(.fig, .dur)')].filter(shown);
    return { ...reach(rects(parts)), lines: lines(rects(parts)), parts: parts.length, whole: parts.every((x) => lines(rects([x])) === 1),
      figures: (m.querySelector('.call-figures') || {}).textContent || '' };
  });
  /* The time line over the reply: whether it is cut short, the words it shows, and its figures' hover. */
  const rm = [...log.querySelectorAll('.msg.reply.tl:not(.remark) > .meta')].filter(shown).pop();
  const fig = rm && rm.querySelector('.figures');
  const reply = rm ? { cut: rm.scrollWidth > rm.clientWidth + 1, words: rm.innerText.replace(/\s+/g, ' ').trim(), tip: fig ? fig.title : '',
    parts: [...rm.querySelectorAll('.fig, .dur')].filter(shown).map((e) => e.className) } : null;
  /* A scrollbar under the log, which takes its height: the room between its client box and its border box. */
  const under = log.offsetHeight - log.clientHeight - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth);
  /* A Codex page paints its own parts over the rows, the notice's fold among them, in the frame after chat.js makes the
     rows (chat.js scheduleSide, media/codex-timeline.js paintTimeline); the time that pass puts under the reply says
     it has run. Other pages have no such pass. */
  const painted = document.body.dataset.agent !== 'Codex' || !!log.querySelector('.cx-reply-time');
  return { left: Math.round(left), right: Math.round(right), width: Math.round(right - left), sideways: log.scrollWidth > log.clientWidth + 1, under, painted, sys, think, calls, reply };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const file = path.join(folder, 'narrow-log-notes.txt');
  fs.writeFileSync(file, 'A file beside the chat, so that the chat is narrow.\n');
  const share = (px) => page.evaluate(({ w, sel }) => { const e = document.querySelector(sel); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.8, Math.max(0.15, w / all)) : 0.3; }, { w: px, sel: EDITOR });
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const besideFile = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: false }); return true;`, file);
  const closeFile = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => false);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const putAway = async () => {
    const box = page.locator('.monaco-dialog-box', { hasText: HOOKS_DIALOG }).first();
    if (!(await box.isVisible().catch(() => false))) return;
    await box.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
    await until(async () => !(await box.isVisible().catch(() => false)), 5000);
  };
  const closeChat = (id) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false);

  /* Each page: opens it, puts the editor beside it, draws the turn and the notice, checks and pictures its log. */
  const pages = [
    { engine: 'codex', agent: 'Codex', take: (o) => shot('nl1-codex-narrow-log', o),
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        const got = await cx.codexPage(t);
        const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
        return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
      },
      expect: 'The editor area: on the left a Codex conversation, about 400 pixels wide; on the right narrow-log-notes.txt. In the conversation: your message "Start the build watch and tell me when it settles.", then a thinking row on one line: its grey time, then after a space Thought for 3s and its arrow, with no delay, no model and no "·" after the time, then the command row "exec_command npm run watch", its name first with no line of times over it, as the Claude Code panel\'s new look draws a call\'s row, over the command "$ npm run watch" and its output "watching", then a second thinking row with no time and no model, Thought for 2s with its arrow starting at the row\'s left edge with no gap before it, then the reply "Started it; it is watching the build now." with its dim time line over it showing the time, the duration and ctx 6% with nothing after them and no ellipsis. Under that, Agent Tower\'s notice card: its mark at the left, "Agent Tower notice" and a time in small grey words, and under them one line in a grey bubble that starts "No longer running: 2 commands", the words No longer running whole, the line cut with an ellipsis before the right edge of the conversation. Nothing runs under the buttons at the conversation\'s right edge, and no line is cut off without an ellipsis.' },
    { engine: 'claude', agent: 'Claude Code', take: (o) => shot('nl2-claude-narrow-log', o),
      open: async () => {
        const c = await t3.open(t, 'narrow-log');
        return c ? { id: c.id, done: () => c.close() } : null;
      },
      expect: 'The editor area: on the left a Claude Code conversation, about 400 pixels wide; on the right narrow-log-notes.txt. In the conversation: your message "Start the build watch and tell me when it settles.", then a thinking row whose grey time, delay (12s), "·", ctx 6%, cost $0.031 and model (opus-5-5-20261201 medium) wrap only between those parts, each part whole and a "·" ending its line, with Thought for 3s and its small arrow after the model, on the line the parts end on or the next, then the command row "Bash Start the build watch", its name first with no line of times over it, as the Claude Code panel\'s new look draws a call\'s row, over the command "$ npm run watch" and its output "watching", then a second thinking row with no time, its figures and model (ctx 6%, cost $0.031, opus-5-5-20261201 medium) starting at the row\'s left edge with no gap before it, and Thought for 2s with its arrow after them or on the next line, also from that left edge, then the reply "Started it; it is watching the build now." with its dim time line over it showing the time, the duration and ctx 6% with nothing after them and no ellipsis. Under that, Agent Tower\'s notice card: its mark at the left, "Agent Tower notice" and a time in small grey words, and under them one line in a grey bubble that starts "No longer running: 2 commands", the words No longer running whole, the line cut with an ellipsis before the right edge of the conversation. Nothing runs under the buttons at the conversation\'s right edge.' },
    { engine: 'opencode', agent: 'OpenCode', take: (o) => shot('nl3-opencode-narrow-log', o),
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      },
      expect: 'The editor area: on the left an OpenCode conversation, about 400 pixels wide; on the right narrow-log-notes.txt. In the conversation: your message "Start the build watch and tell me when it settles.", then a thinking row whose grey time, delay (12s), ctx 6%, cost $0.03 and model (opus-5-5-20261201 medium) wrap only between those parts, each part whole and a "·" ending its line, with Thought for 3s and its small arrow after the model, on the line the parts end on or the next, then the command row "bash Start the build watch", its name first with no line of times over it, as the Claude Code panel\'s new look draws a call\'s row, over the command "$ npm run watch" and its output "watching", then a second thinking row with no time, its figures and model (ctx 6%, cost $0.03, opus-5-5-20261201 medium) starting at the row\'s left edge with no gap before it, and Thought for 2s with its arrow after them or on the next line, also from that left edge, then the reply "Started it; it is watching the build now." with its dim time line over it showing the time, the duration and ctx 6% with nothing after them and no ellipsis. Under that, Agent Tower\'s notice card: its mark at the left, "Agent Tower notice" and a time in small grey words, and under them one line in a grey bubble that starts "No longer running: 2 commands", the words No longer running whole, the line cut with an ellipsis before the right edge of the conversation. Nothing runs under the buttons at the conversation\'s right edge.' },
  ];

  for (const p of pages) {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const opened = await p.open();
    if (!check(!!opened && !!opened.id, `a new ${p.agent} conversation opens in a tab for the narrow log`, opened)) { if (opened) await opened.done(); continue; }
    await besideFile();
    /* The page read once the layout under it is done (lib/editor-room.js). */
    const find = () => frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
    await laidOut(t, find, async () => layout(await share(NARROW_GROUP)));
    let chat = await find();
    if (!check(!!chat, `the ${p.agent} page is found beside the editor`)) { await closeFile(); await opened.done(); continue; }
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
    const drawn = await until(async () => {
      const r = await chat.evaluate(narrowLog).catch(() => null);
      return r && r.painted && r.sys.length && r.think.length >= 2 && r.think.every((x) => x.label) && r.calls.length && r.calls[0].figures ? r : null;
    }, 15000, 300);
    const s = drawn || await chat.evaluate(narrowLog).catch(() => null);
    /* Read in a separate call: the page has no function of this file except the one it is given. */
    if (s) s.acts = await chat.evaluate(actsHit).catch((e) => [{ error: e.message }]);
    const inside = (x) => !!x && x.right <= s.right + 1 && x.left >= s.left - 1;
    check(!!drawn && s.width >= 220 && s.width <= 380, `the ${p.agent} page's log is narrow: its column is about 300 pixels wide`, s && { width: s.width });
    const notice = s && s.sys[0];
    check(!!notice && inside(notice), `on the ${p.agent} page the Agent Tower notice stays inside the log's column, short of the rail`, s && { column: [s.left, s.right], notice });
    check(!!notice && notice.folded && notice.lines === 1 && notice.cut,
      `on the ${p.agent} page the notice is Agent Tower's card folded to its one line, its words cut with an ellipsis where the column ends`, notice);
    const status = notice && notice.status;
    check(!!status && status.start === 0 && status.width > 0 && status.right <= status.edge + 0.5,
      `on the ${p.agent} page that one line starts with what happened, "No longer running", and those words are whole, short of the ellipsis`, notice);
    const row = s && s.think.find((x) => x.time);
    /* A Codex page's thinking row shows no delay from the message (codex-timeline.css), as on Codex's own page. */
    const delayed = p.engine === 'codex' ? !row || !row.elapsed : !!row && row.elapsed;
    check(!!row && inside(row) && delayed && !!row.model,
      p.engine === 'codex' ? 'on the Codex page the thinking row with its time and its model, and no delay, stays inside the log\'s column'
        : `on the ${p.agent} page the thinking row with its time, its delay and its model stays inside the log's column`, s && { column: [s.left, s.right], row });
    /* A Codex page's row leaves out its model in so narrow a log, as the time line under its reply does: no "·" is left to
       end a line, and the row keeps to one line. */
    if (p.engine === 'codex') check(!!row && row.lines === 1 && !row.modelShown && row.timeShown && row.timeGap !== null && row.timeGap >= 4 && row.together && /^Thought for 3s$/.test(row.label),
      'on the Codex page the thinking row leaves out its model, as the time line over the reply does, and keeps to one line: its time, a gap, then Thought for 3s with its arrow', row);
    else check(!!row && row.lines >= 2 && row.together && /^Thought for 3s$/.test(row.label), `on the ${p.agent} page the thinking row wraps after its parts, Thought for 3s with its arrow`, row);
    /* The row with no time: its first part is its model, at the row's left edge, where the words of a row that wraps
       start; if room were kept for a time, the model would start that far in, while its words on the next line would
       start at the edge. */
    const bare = s && s.think.find((x) => !x.time);
    check(!!bare && !bare.timeShown && !bare.elapsed && !!bare.model && inside(bare) && /^Thought for 2s$/.test(bare.label) && bare.together
      && bare.starts.length >= 1 && bare.starts.every((x) => Math.abs(x - bare.edge) <= 1),
    `on the ${p.agent} page a thinking row with no time, as one opened from history, keeps no room for it: its first part starts at the row's left edge and each of its lines starts at that edge`, s && { column: [s.left, s.right], bare });
    const call1 = s && s.calls[0];
    check(!!call1 && inside(call1) && /ctx \d+%/.test(call1.figures) && /cost /.test(call1.figures),
      `on the ${p.agent} page the command's time line with its time, its delay and the turn's figures stays inside the log's column`, s && { column: [s.left, s.right], call: call1 });
    check(!!call1 && call1.lines >= 2 && call1.whole, `on the ${p.agent} page the command's time line wraps between its parts, each part whole`, call1);
    const tail = s && s.reply;
    check(!!tail && !tail.cut && /ctx \d+%/.test(tail.words) && !/cost |opus|gpt-|claude/.test(tail.words) && tail.parts.every((c) => !/\b(cost|modelName)\b/.test(c))
      && /Model: /.test(tail.tip) && /Context: /.test(tail.tip),
      `on the ${p.agent} page the time line over the reply keeps its time, the duration and the context share, with no ellipsis; the cost and the model are left out of it and named in the hover of its figures`, tail);
    const hits = (a) => Array.isArray(a) && a.some((x) => x.button === 'reply-copy') && a.some((x) => x.button === 'reply-mark') && a.every((x) => x.self);
    check(!!s && hits(s.acts), `on the ${p.agent} page, in the narrow log, the reply's Copy and Bookmark get the pointer at their centres: the time line over their row lets it through`, s && s.acts);
    check(!!s && !s.sideways, `the ${p.agent} page's log does not scroll sideways`, s && { sideways: s.sideways });
    check(!!s && s.under === 0, `the ${p.agent} page's log has no scrollbar under it to take its height`, s && { under: s.under });
    await putAway();
    await page.mouse.move(2, 450);
    await p.take({ features: ['narrow log lines'], part: EDITOR, expect: p.expect });
    await closeFile();
    /* The editor beside the chat closed: the chat is as wide as the window. */
    chat = await find();
    const wideActs = chat ? await until(async () => { const a = await chat.evaluate(actsHit).catch(() => null); return hits(a) ? a : null; }, 5000) || await chat.evaluate(actsHit).catch(() => null) : null;
    check(hits(wideActs), `on the ${p.agent} page, as wide as the window, the reply's Copy and Bookmark take the pointer at their centres too`, wideActs);
    await opened.done();
  }
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
}

module.exports = { run, viewFor, narrowLog };
