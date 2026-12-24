// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's time line sits over its words, a line of its own before them, with Copy and Bookmark on their row under
 * the words, on a Claude Code page (the stand-in claude of lib/t3-replies-common.js), a Codex page (the stand-in
 * app-server of lib/cx-timeline-rows.js) and an OpenCode page, for test/vscode/chat/run.js. Each page is given a turn
 * as the view model builds it: your
 * message, an Agent call whose subagent has ended, a command, and a reply of several paragraphs with the turn's figures
 * (its time, the context's share, the cost and the model).
 *   wide      the reply's first line of words starts where your message's row and the command's row start (the
 *             column's left edge), and its time line is under its words, on one line with Copy and Bookmark: the
 *             middles of the three are level, within a page pixel (on every page the time line is over the words and
 *             the buttons are under them, at the row's right end on a Claude Code and an OpenCode page); no call's row has a line of times over its name,
 *             as the Claude Code panel's new look draws a call, and an Agent row whose subagent has ended shows no
 *             line of its start and end times under it, so that its time shows at most once
 *   headings  a reply that starts with a heading of each level, h1 to h6: its time line is still over its words on
 *             every page, in the reading ink without the heading's letter spacing, clear of the words and level with
 *             Copy and Bookmark (on every page the buttons under the words); and on a Claude Code and an OpenCode page a remark (a one-line reply before the call it
 *             tells of, which never starts with a heading) has its time line before its words, in the reading ink
 *             with no letter spacing
 *   compact   a turn that holds nothing but your /compact, its compaction drawn after it outside the turn, as a
 *             conversation reopened from its record has it: no line of the turn's figures (the model alone) shows
 *             for it, as the Claude Code panel's new look draws no line for a turn with no reply
 *   narrow    with the chat 262 and 393 pixels wide beside an editor, and as wide as the editor area, in a dark and a
 *             light theme: the time line and the buttons do not overlap, the time line ends in an ellipsis or wraps
 *             where it does not fit, and neither runs past the log's column, which does not scroll sideways
 *   streaming the reply comes in a word at a time, then the end of its text block, as each engine gives one there
 *             (textEnd), so that the page shows it whole however it holds back a reply still being written, and the
 *             figures last; the page is read on every frame as it draws it
 *             (a probe's ResizeObserver, as lib/claude-page-steady.js reads a page): from the frame before the
 *             figures come to the end, the top and left of the reply's first line of words, the top of its time line
 *             and the place of Copy and Bookmark, once they show, move by no more than a page pixel (a screen pixel in
 *             a zoomed-out window)
 * All its words and figures are made up. The layout and the theme go back as they were and each tab closes.
 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const t3 = require('./t3-replies-common');
const { laidOut } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
const HOOKS_DIALOG = 'Trust the work plan hooks in Codex?';
/* The chat's widths read, 0 being the editor area's own. */
const WIDTHS = Object.freeze([0, 393, 262]);
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']]);
const COMMANDS = { codex: ['exec_command', { command: 'npm test' }], claude: ['Bash', { command: 'npm test', description: 'Run the tests' }],
  opencode: ['bash', { command: 'npm test', description: 'Run the tests' }] };
const AGENTS = { codex: 'spawn_agent', claude: 'Agent', opencode: 'task' };
const MODELS = { codex: 'gpt-5.5-codex-max', claude: 'claude/claude-opus-5-5-20261201', opencode: 'amazon-bedrock/anthropic.claude-opus-5-5-20261201-v1:0' };
const REPLY = [
  'The tests pass now: the parser kept the trailing comma of the last field, which the writer then doubled.',
  'I changed the writer to drop a comma that ends a record before it joins the fields, and added a case with an empty last field so the old behaviour cannot come back unnoticed.',
  'Nothing else in the module reads that path, so the change stays inside the writer and its test file.',
].join('\n\n');

/* The events of the turn each page is drawn: up to the command's result (`head`), the reply a word at a time and the
   end of its text block (`words`), and its figures (`tail`). */
function turnOf(engine, t0) {
  const head = [
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Run the tests and fix what fails.', at: t0 },
    { type: 'turnStart', turnId: 'rm1', at: t0, modelId: MODELS[engine], effort: 'medium' },
    { type: 'toolCall', id: 'rm1-agent', name: AGENTS[engine], input: { description: 'Check the delete path', prompt: 'Check that delete rebuilds the index.' }, at: t0 + 500 },
    { type: 'subagent', childId: 'rm1-child', title: 'Check the delete path', status: 'running', toolId: 'rm1-agent' },
    { type: 'subagent', childId: 'rm1-child', status: 'done' },
    { type: 'toolResult', id: 'rm1-agent', content: 'Delete rebuilds the index.', at: t0 + 1500 },
    { type: 'toolCall', id: 'rm1-call', name: COMMANDS[engine][0], input: COMMANDS[engine][1], at: t0 + 2000 },
    { type: 'toolResult', id: 'rm1-call', content: '41 passing', at: t0 + 4000 },
  ];
  const parts = REPLY.split(/(?<= )/);
  const words = [...parts.map((w, i) => ({ type: 'text', delta: w, at: t0 + 5000 + i * 20 })), { type: 'textEnd' }];
  const tail = [
    { type: 'usage', input: 61000, output: 900, contextUsed: 61900, contextWindow: 1000000, costUsd: 0.042 },
    { type: 'turnEnd', turnId: 'rm1', reason: 'endTurn', at: t0 + 9000 },
  ];
  return { head, words, tail };
}

/* The events of a turn with only your /compact in it, placed after the turn `turn` gives, and then its compaction,
   outside the turn. */
function compactAfter(engine, t0) {
  return [
    { type: 'userMessage', text: '/compact', at: t0 + 20000 },
    { type: 'turnStart', turnId: 'rm2', at: t0 + 20000, modelId: MODELS[engine], effort: 'medium' },
    { type: 'turnEnd', turnId: 'rm2', reason: 'endTurn', at: t0 + 20500 },
    { type: 'compaction', status: 'completed', trigger: 'manual', preTokens: 30000, postTokens: 3000, at: t0 + 21000 },
  ];
}

/* The events of a turn whose reply starts with a heading of level `level`, and of one with a remark before a call. */
function headed(engine, t0, level) {
  return [
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Summarise the change.', at: t0 },
    { type: 'turnStart', turnId: 'rh1', at: t0, modelId: MODELS[engine], effort: 'medium' },
    { type: 'text', delta: 'Checking the writer first.', at: t0 + 1000 },
    { type: 'toolCall', id: 'rh1-call', name: COMMANDS[engine][0], input: COMMANDS[engine][1], at: t0 + 2000 },
    { type: 'toolResult', id: 'rh1-call', content: '41 passing', at: t0 + 3000 },
    { type: 'text', delta: `${'#'.repeat(level)} What changed\n\nThe writer drops a comma that ends a record.`, at: t0 + 4000 },
    { type: 'usage', input: 61000, output: 900, contextUsed: 61900, contextWindow: 1000000, costUsd: 0.042 },
    { type: 'turnEnd', turnId: 'rh1', reason: 'endTurn', at: t0 + 5000 },
  ];
}

/* In the page: the last reply's heading, its time line's place, ink and spacing, Copy and Bookmark, and the remark's
   time line and first word. */
function readHeaded() {
  const log = document.getElementById('log');
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, mid: (b.top + b.bottom) / 2 }; };
  const ink = (v) => { const x = document.createElement('span'); x.style.color = v; log.append(x); const c = getComputedStyle(x).color; x.remove(); return c; };
  const reply = [...log.querySelectorAll(':scope > .msg.reply:not(.remark)')].pop();
  const remark = log.querySelector(':scope > .msg.reply.remark-step');
  const timeOf = (row) => { const m = row && row.querySelector(':scope > .meta'); const t = m && m.querySelector('.time'); return { m, t }; };
  const r = timeOf(reply), k = timeOf(remark);
  const firstWord = (row) => { const md = row && row.querySelector(':scope > .md'); const n = md && document.createTreeWalker(md, NodeFilter.SHOW_TEXT, { acceptNode: (x) => (x.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) }).nextNode();
    if (!n) return null; const g = document.createRange(); const at = n.data.search(/\S/); g.setStart(n, at); g.setEnd(n, at + 1); return box(g); };
  return { read: ink('var(--at-ink-read)'),
    heading: reply ? (reply.querySelector(':scope > .md > :first-child') || {}).tagName || '' : '', md: box(reply && reply.querySelector(':scope > .md')),
    meta: box(r.m), color: r.t ? getComputedStyle(r.t).color : '', spacing: r.m ? getComputedStyle(r.m).letterSpacing : '',
    buttons: reply ? [...reply.querySelectorAll(':scope > .reply-acts > :is(.reply-copy, .reply-mark)')].map(box) : [],
    remark: remark ? { meta: box(k.m), word: firstWord(remark), color: k.t ? getComputedStyle(k.t).color : '', spacing: k.m ? getComputedStyle(k.m).letterSpacing : '',
      before: !!(k.m && k.m.nextElementSibling && k.m.nextElementSibling.classList.contains('md')) } : null };
}

/* In the page: the rows of turn figures drawn on their own and the compaction lines it shows. */
function readAlone() {
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  return { rows: [...document.querySelectorAll('#log > .figures-row')].filter(shown).map((r) => r.textContent.trim()),
    compactions: [...document.querySelectorAll('#log > .compaction')].filter(shown).length };
}

/* In the page: the reply's first line of words, its time line, Copy and Bookmark, and the rows it is compared with. */
function readLine() {
  const log = document.getElementById('log');
  const cs = getComputedStyle(log);
  const lr = log.getBoundingClientRect();
  const column = { left: lr.left + parseFloat(cs.paddingLeft), right: lr.right - parseFloat(cs.paddingRight) };
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, mid: (b.top + b.bottom) / 2 }; };
  const replies = [...log.querySelectorAll(':scope > .msg.reply')].filter(shown);
  const reply = replies[replies.length - 1] || null;
  const md = reply && reply.querySelector(':scope > .md');
  let first = null;
  if (md) {
    const walk = document.createTreeWalker(md, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    const n = walk.nextNode();
    if (n) { const r = document.createRange(); const at = n.data.search(/\S/); r.setStart(n, at); r.setEnd(n, at + 1); first = box(r); }
  }
  const meta = reply && reply.querySelector(':scope > .meta');
  let info = null;
  if (meta && shown(meta)) {
    const m = meta.getBoundingClientRect();
    const ms = getComputedStyle(meta);
    const r = document.createRange();
    r.selectNodeContents(meta);
    const rs = [...r.getClientRects()].filter((x) => x.width > 0);
    if (rs.length) {
      const left = Math.max(Math.min(...rs.map((x) => x.left)), m.left + parseFloat(ms.paddingLeft));
      const right = Math.min(Math.max(...rs.map((x) => x.right)), m.right - parseFloat(ms.paddingRight));
      info = { left, right, top: m.top, bottom: m.bottom, mid: (m.top + m.bottom) / 2,
        lines: new Set(rs.map((x) => Math.round(x.top + x.height / 2))).size,
        cut: meta.scrollWidth > meta.clientWidth + 1 && ms.textOverflow === 'ellipsis', text: meta.textContent };
    }
  }
  const acts = reply && reply.querySelector(':scope > .reply-acts');
  const buttons = acts ? [...acts.querySelectorAll(':scope > .reply-copy, :scope > .reply-mark')].map(box) : [];
  const user = [...log.querySelectorAll(':scope > .msg.user')].filter(shown).pop();
  const tool = [...log.querySelectorAll(':scope > .tool.tl')].filter(shown).pop();
  /* Each call's row: how high the line of times over its name is drawn, and how many lines of times it shows in all
     (that line, and under an Agent row the start and end times of its ended subagent). */
  const calls = [...log.querySelectorAll(':scope > .tool.tl:not(.other)')].filter(shown).map((row) => {
    const m = row.querySelector(':scope > .meta');
    const over = m && shown(m) ? m.getBoundingClientRect().height : 0;
    const under = [...row.querySelectorAll('.child-time, .agent-times')].filter((x) => shown(x) && x.textContent.trim()).length;
    return { name: (row.querySelector('.tool-name') || {}).textContent || '', over, times: (over > 0.5 ? 1 : 0) + under, sub: !!row.querySelector('.child, .agent-times') };
  });
  return { agent: document.body.dataset.agent, theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark',
    column, sideways: log.scrollWidth > log.clientWidth + 1, first, info, meta: box(meta), md: box(md), buttons,
    actsRight: acts ? acts.getBoundingClientRect().right : null, user: box(user), tool: box(tool), calls,
    words: md ? md.textContent.replace(/\s+/g, ' ').trim() : '', figures: !!(meta && meta.classList.contains('with-figures')) };
}

/* Reads the page on every frame: a 1px probe off the page changes its width on each animation frame, and its
   ResizeObserver, which runs after the frame's layout and before its paint, reads the reply as that frame draws it. */
function startFrames() {
  const st = { on: true, phase: 'words', samples: [] };
  window.__replyLine = st;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-10px;top:0;height:1px;width:1px;pointer-events:none';
  document.body.append(probe);
  const read = () => {
    const reply = [...document.querySelectorAll('#log > .msg.reply')].pop();
    if (!reply) return null;
    const md = reply.querySelector(':scope > .md');
    const n = md && document.createTreeWalker(md, NodeFilter.SHOW_TEXT, { acceptNode: (x) => (x.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) }).nextNode();
    let first = null;
    if (n) { const r = document.createRange(); const at = n.data.search(/\S/); r.setStart(n, at); r.setEnd(n, at + 1); const b = r.getBoundingClientRect(); first = { top: b.top, left: b.left }; }
    const meta = reply.querySelector(':scope > .meta');
    const mb = meta ? meta.getBoundingClientRect() : null;
    const buttons = [...reply.querySelectorAll(':scope > .reply-acts > :is(.reply-copy, .reply-mark)')].map((b) => { const x = b.getBoundingClientRect(); return { left: x.left, top: x.top }; });
    return { first, metaTop: mb ? mb.top : null, metaHeight: mb ? mb.height : null, buttons, figures: !!(meta && meta.classList.contains('with-figures')) };
  };
  const ro = new ResizeObserver(() => { if (st.on) { const s = read(); if (s) st.samples.push({ phase: st.phase, ...s }); } });
  ro.observe(probe);
  let w = 1;
  const tick = () => { if (!st.on) { ro.disconnect(); probe.remove(); return; } w = w === 1 ? 2 : 1; probe.style.width = `${w}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  return true;
}

/* Of the frames read, how far each part moved from the frame before the figures came: [part, most it moved]. */
function moves(samples) {
  const before = samples.filter((s) => s.phase === 'words').pop();
  const after = samples.filter((s) => s.phase === 'figures');
  if (!before || !after.length) return null;
  const buttonsAt = after.find((s) => s.buttons.length) || null;
  const far = (f) => Math.max(0, ...after.map(f).filter((v) => typeof v === 'number' && Number.isFinite(v)));
  return {
    frames: after.length, withFigures: after.filter((s) => s.figures).length, withButtons: after.filter((s) => s.buttons.length).length,
    firstTop: far((s) => (s.first && before.first ? Math.abs(s.first.top - before.first.top) : NaN)),
    firstLeft: far((s) => (s.first && before.first ? Math.abs(s.first.left - before.first.left) : NaN)),
    metaTop: far((s) => (s.metaTop != null && before.metaTop != null ? Math.abs(s.metaTop - before.metaTop) : NaN)),
    metaHeight: far((s) => (s.metaHeight != null && before.metaHeight != null ? Math.abs(s.metaHeight - before.metaHeight) : NaN)),
    buttons: buttonsAt ? far((s) => (s.buttons.length ? Math.max(...s.buttons.map((b, i) => Math.max(Math.abs(b.left - buttonsAt.buttons[i].left), Math.abs(b.top - buttonsAt.buttons[i].top)))) : NaN)) : NaN,
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const file = path.join(folder, 'reply-meta-notes.txt');
  fs.writeFileSync(file, 'A file beside the chat, so that the chat is narrow.\n');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const share = (px) => page.evaluate(({ w, sel }) => { const e = document.querySelector(sel); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.85, Math.max(0.1, w / all)) : 0.3; }, { w: px, sel: EDITOR });
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => false);
  const besideFile = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: false }); return true;`, file);
  const closeFile = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => false);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false);
  const putAway = async () => {
    const dlg = page.locator('.monaco-dialog-box', { hasText: HOOKS_DIALOG }).first();
    if (!(await dlg.isVisible().catch(() => false))) return;
    await dlg.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
    await until(async () => !(await dlg.isVisible().catch(() => false)), 5000);
  };
  const near = (a, b, d = 1) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
  const apart = (a, b) => !!a && !!b && (a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);

  const pages = [
    { engine: 'codex', agent: 'Codex', wide: (o) => shot('rm1-codex-reply-line', o), narrow: (o) => shot('rm2-codex-reply-line-narrow', o), live: (o) => shot('rm3-codex-reply-line-streaming', o),
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        const got = await cx.codexPage(t);
        const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
        return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
      } },
    { engine: 'claude', agent: 'Claude Code', wide: (o) => shot('rm4-claude-reply-line', o), narrow: (o) => shot('rm5-claude-reply-line-narrow', o), live: (o) => shot('rm6-claude-reply-line-streaming', o),
      open: async () => { const c = await t3.open(t, 'reply-meta'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'opencode', agent: 'OpenCode', wide: (o) => shot('rm7-opencode-reply-line', o), narrow: (o) => shot('rm8-opencode-reply-line-narrow', o), live: (o) => shot('rm9-opencode-reply-line-streaming', o),
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      } },
  ];

  for (const p of pages) {
    await theme(THEMES[0][0]);
    await single();
    const opened = await p.open();
    if (!check(!!opened && !!opened.id, `a new ${p.agent} conversation opens in a tab for the reply's time line`, opened)) { if (opened) await opened.done(); continue; }
    const find = () => frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
    let chat = await find();
    if (!check(!!chat, `the ${p.agent} page is found`)) { await opened.done(); continue; }
    const t0 = Date.now() - 60000;
    const turn = turnOf(p.engine, t0);
    const whole = vm.toView(vm.reduceAll([...turn.head, ...turn.words, ...turn.tail], vm.initialState(), t0 + 10000));
    const drawn = async () => until(async () => { const r = await chat.evaluate(readLine).catch(() => null); return r && r.figures && r.buttons.length === 2 && r.words.endsWith('test file.') ? r : null; }, 15000, 300);

    /* Wide: the reply's words at the column's edge, its time line under them on one line with Copy and Bookmark; on a
       Claude Code, an OpenCode and a Codex page the line over them and the buttons under them. */
    const over = p.engine === 'claude' || p.engine === 'opencode' || p.engine === 'codex';
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), whole);
    let r = await drawn();
    if (!check(!!r, `the ${p.agent} page draws the turn with its reply, its figures, Copy and Bookmark`, r || await chat.evaluate(readLine).catch(() => null))) { await opened.done(); continue; }
    const refs = [r.user, r.tool].filter(Boolean);
    check(!!r.first && refs.length > 0 && refs.every((x) => near(r.first.left, x.left)),
      `on the ${p.agent} page the reply's first line of words starts at the column's left edge, where your message's row and the command's row start`,
      { first: r.first && r.first.left, user: r.user && r.user.left, tool: r.tool && r.tool.left });
    if (over) {
      check(!!r.meta && !!r.md && r.meta.bottom <= r.md.top + 4 && near(r.meta.left, r.md.left), `on the ${p.agent} page the reply's time line is over its words, from their left edge`, { meta: r.meta, md: r.md });
      /* A Codex page keeps Codex's Copy and Bookmark at the row's left (codex-timeline.css). */
      if (p.engine === 'codex') {
        check(!!r.md && r.buttons.length === 2 && r.buttons.every((b) => b.top >= r.md.bottom - 4),
          `on the ${p.agent} page Copy and Bookmark are under the reply's words`, { md: r.md, buttons: r.buttons });
      } else {
        check(!!r.md && r.buttons.length === 2 && r.buttons.every((b) => b.top >= r.md.bottom - 4 && b.right <= r.column.right + 1 && b.left > r.md.left + (r.md.right - r.md.left) / 2),
          `on the ${p.agent} page Copy and Bookmark are under the reply's words, at the row's right end`, { md: r.md, buttons: r.buttons, column: r.column });
      }
    } else {
      check(!!r.meta && !!r.md && r.meta.top >= r.md.bottom - 4, `on the ${p.agent} page the reply's time line is under its words`, { meta: r.meta, md: r.md });
      check(!!r.info && r.buttons.length === 2 && r.buttons.every((b) => near(b.mid, r.info.mid)),
        `on the ${p.agent} page the time line, Copy and Bookmark are on one line, vertically centred within a page pixel of each other`, { info: r.info, buttons: r.buttons });
    }
    check(r.calls.length >= 2 && r.calls.every((x) => x.over <= 0.5), `on the ${p.agent} page no call's row has a line of times over its name`, r.calls);
    const agentRow = r.calls.find((x) => x.sub);
    check(!!agentRow && agentRow.times <= 1, `on the ${p.agent} page the Agent row of an ended subagent shows its time at most once`, r.calls);
    await putAway();
    await page.mouse.move(2, 450);
    await p.wide({ features: ['reply time line'], part: EDITOR,
      expect: `An ${p.agent} conversation as wide as the editor area: your message "Run the tests and fix what fails.", an Agent row "Check the delete path" and a command row (npm test, its output "41 passing"); neither row has a line of grey times over its name and the Agent row has none under it; then a reply of three paragraphs whose first words "The tests pass now" start at the same left edge as your message and the command row, with nothing before them on that line. ${over
        ? 'Over the reply\'s first paragraph one small grey line of its own: the time, the turn\'s duration, ctx, cost and the model in grey type, from the words\' left edge; under the last paragraph the copy and bookmark icons ' + (p.engine === 'codex' ? 'at its left' : 'at the right end') + ', nothing overlapping.'
        : 'Under the reply\'s last paragraph one small grey line: the copy and bookmark icons at its left, then the time, the turn\'s duration, ctx, cost and the model in grey type, all on that one line, nothing overlapping.'}` });

    /* A reply starting with a heading of each level, and a remark before a call. */
    for (let level = 1; level <= 6; level++) {
      const hv = vm.toView(vm.reduceAll(headed(p.engine, t0, level), vm.initialState(), t0 + 10000));
      await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), hv);
      const h = await until(async () => { const x = await chat.evaluate(readHeaded).catch(() => null); return x && x.heading === `H${level}` && x.buttons.length === 2 && x.meta ? x : null; }, 15000, 200)
        || await chat.evaluate(readHeaded).catch(() => null);
      const mid = (b) => (b.top + b.bottom) / 2;
      check(!!h && h.heading === `H${level}` && !!h.meta && (over ? h.meta.bottom <= h.md.top + 4 : h.meta.top >= h.md.bottom - 4) && h.color === h.read && h.spacing === 'normal',
        `on the ${p.agent} page a reply that starts with an h${level} has its time line ${over ? 'over' : 'under'} its words, in the reading ink without the heading's letter spacing`, h);
      if (over) {
        check(!!h && !!h.md && h.buttons.length === 2 && h.buttons.every((b) => b.top >= h.md.bottom - 4),
          `on the ${p.agent} page Copy and Bookmark of that reply are under its words`, h && { md: h.md, buttons: h.buttons });
      } else {
        check(!!h && !!h.meta && h.buttons.length === 2 && h.buttons.every((b) => Math.abs(mid(b) - mid(h.meta)) <= 1),
          `on the ${p.agent} page that time line is level with Copy and Bookmark`, h && { meta: h.meta, buttons: h.buttons });
      }
      /* A Claude Code page draws a short reply before a call as a remark step, as the Claude Code panel's new look does,
         its time line still before its words in the reading ink with no letter spacing; an OpenCode page keeps that reply
         a reply, and a Codex page's timeline is its own (chat.js markLines). */
      if (level === 1 && p.engine === 'claude') {
        check(!!h && !!h.remark && h.remark.before && !!h.remark.meta && !!h.remark.word && h.remark.meta.bottom <= h.remark.word.top + 4 && h.remark.color === h.read && h.remark.spacing === 'normal',
          `on the ${p.agent} page the short reply before a call is a remark step, its time line over its words in the reading ink with no letter spacing`, h && h.remark);
      } else if (level === 1 && p.engine !== 'codex') {
        check(!!h && !h.remark, `on the ${p.agent} page the short reply before a call is not made a remark`, h && h.remark);
      }
    }

    /* A turn of nothing but /compact: no line of its figures on their own. */
    const alone = vm.toView(vm.reduceAll([...turn.head, ...turn.words, ...turn.tail, ...compactAfter(p.engine, t0)], vm.initialState(), t0 + 30000));
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), alone);
    const a = await until(async () => { const x = await chat.evaluate(readAlone).catch(() => null); return x && x.compactions > 0 ? x : null; }, 15000, 300)
      || await chat.evaluate(readAlone).catch(() => null);
    check(!!a && a.compactions > 0 && a.rows.length === 0, `on the ${p.agent} page a turn with only /compact shows no line of figures`, a);

    /* Narrow: at each width and theme, the time line and the buttons apart and inside the column. */
    for (const [name, kind] of THEMES) {
      await theme(name);
      for (const w of WIDTHS) {
        if (w) {
          await single();
          await besideFile();
          await laidOut(t, find, async () => layout(await share(w)));
        } else await single();
        chat = await find();
        if (!chat) { check(false, `the ${p.agent} page is found ${w ? `${w} pixels wide` : 'as wide as the editor area'}`); continue; }
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), whole);
        r = await drawn() || await chat.evaluate(readLine).catch(() => null);
        const where = `${w ? `${w}px` : 'editor-wide'}, ${kind}`;
        const ok = !!r && !!r.info && r.buttons.length === 2;
        check(ok && r.buttons.every((b) => apart(b, r.info)), `on the ${p.agent} page (${where}) the time line and Copy and Bookmark do not overlap`, r && { info: r.info, buttons: r.buttons });
        check(ok && (r.info.cut || r.info.lines > 1 || r.info.right <= r.column.right + 1), `on the ${p.agent} page (${where}) the time line fits, or ends in an ellipsis, or wraps`, r && r.info);
        check(ok && r.info.right <= r.column.right + 1 && r.meta.right <= r.column.right + 1 && r.actsRight <= r.column.right + 1 && !r.sideways,
          `on the ${p.agent} page (${where}) the row stays inside the log's column, which does not scroll sideways`, r && { column: r.column, info: r.info, meta: r.meta, acts: r.actsRight, sideways: r.sideways });
        if (w === 262 && kind === 'light') {
          await putAway();
          await page.mouse.move(2, 450);
          await p.narrow({ features: ['reply time line'], part: EDITOR,
            expect: `On the left an ${p.agent} conversation about 262 pixels wide in a light theme, a text file on the right. The reply's words start at the conversation's left edge; ${over
              ? 'over them one small grey line of the time and figures, from that edge, which ends before the conversation\'s right edge or in "…"; under the words the copy and bookmark icons ' + (p.engine === 'codex' ? 'at the left' : 'at the right end') + '; nothing overlaps and nothing runs past the edge.'
              : 'under them one small grey line with the copy and bookmark icons at its left and after them the time and figures, which end in "…" before the conversation\'s right edge; nothing overlaps the icons and nothing runs past the edge.'}` });
        }
        if (w) await closeFile();
      }
    }
    await theme(THEMES[0][0]);
    await single();

    /* Streaming: the reply word by word, its figures last, read on every frame. */
    chat = await find();
    if (!chat) { check(false, `the ${p.agent} page is found for the streaming reply`); await opened.done(); continue; }
    let s = vm.reduceAll(turn.head, vm.initialState(), t0 + 5000);
    const post = (next) => chat.evaluate((x) => window.postMessage({ type: 'update', items: x.items, head: x.head }, '*'), { items: vm.changedItems(s, next), head: vm.head(next) });
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), vm.toView(s));
    await until(async () => chat.evaluate(() => !!document.querySelector('#log > .tool.tl')).catch(() => false), 10000, 200);
    await chat.evaluate(startFrames);
    let pictured = false;
    for (let i = 0; i < turn.words.length; i++) {
      const next = vm.reduceAll([turn.words[i]], s, t0 + 5000 + i * 20);
      await post(next);
      s = next;
      await sleep(25);
      if (!pictured && i === Math.floor(turn.words.length / 2)) {
        pictured = true;
        await p.live({ features: ['reply time line'], part: EDITOR,
          expect: `An ${p.agent} conversation as wide as the editor area with a reply still coming in: ${over
            ? 'a small grey line with the time (and the model) over its words, then its first words "The tests pass now" at the column\'s left edge and the words so far; no copy and bookmark icons yet, and no figures.'
            : 'its first words "The tests pass now" at the column\'s left edge, the words so far, and under them a small grey line with the time (and on some pages the model) placed after an empty space where the copy and bookmark icons will go; no icons yet, and no figures.'}` });
      }
    }
    const allIn = await until(async () => { const x = await chat.evaluate(readLine).catch(() => null); return x && x.words.endsWith('test file.') ? x : null; }, 15000, 100);
    check(!!allIn, `on the ${p.agent} page the streamed reply shows all its words`, allIn && allIn.words.slice(-40));
    await sleep(400);
    await chat.evaluate(() => { window.__replyLine.phase = 'figures'; });
    let fin = s;
    for (const ev of turn.tail) fin = vm.reduceAll([ev], fin, t0 + 9000);
    await post(fin);
    s = fin;
    await until(async () => { const x = await chat.evaluate(readLine).catch(() => null); return x && x.figures && x.buttons.length === 2 ? x : null; }, 10000, 100);
    await sleep(1200);
    const frames = await chat.evaluate(() => { window.__replyLine.on = false; return { samples: window.__replyLine.samples, dpr: window.devicePixelRatio || 1 }; });
    const tol = Math.max(1, 1 / frames.dpr) + 0.01;
    const m = moves(frames.samples);
    check(!!m && m.withFigures > 0 && m.withButtons > 0, `on the ${p.agent} page the frames read after the figures arrived show the figures, Copy and Bookmark`, m);
    check(!!m && m.firstTop <= tol && m.firstLeft <= tol, `on the ${p.agent} page the reply's first line of words does not move as the figures come in`, m);
    check(!!m && m.metaTop <= tol && m.metaHeight <= tol, `on the ${p.agent} page the reply's time line does not move or change its height as the figures come in`, m);
    check(!!m && m.buttons <= tol, `on the ${p.agent} page Copy and Bookmark do not move once they show`, m);
    await opened.done();
  }
  await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  await single();
}

module.exports = { run, turnOf, compactAfter, headed, readLine, readAlone, readHeaded, moves };
