// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three parts of a Claude Code page's log as the Claude Code panel's new look lays them out, for test/vscode/chat/run.js,
 * each drawn from view-model items the step gives the page (a reset), in a dark and a light theme:
 *   reply tails    two finished turns, on a Claude Code and an OpenCode page, as wide as the editor area and 262px wide:
 *                  the earlier turn's reply, whose Copy and Bookmark are hidden at rest, has its time line from the
 *                  words' left edge, as the other time lines of the column start there, with no empty room before it;
 *                  under the pointer its Copy and Bookmark show after the line, on its line, apart from it, and the
 *                  line does not move; the last reply keeps Copy and Bookmark at the words' left with its line after
 *                  them (media/claude-reply-room.css)
 *   running calls  a turn with Read, Grep, Glob, WebFetch, WebSearch and an MCP call running at once, 300px and 240px
 *                  wide so that some rows wrap to two lines, and again once they have all ended: from the last line of
 *                  each row's words to the first line of the next the room is the same, a row of two lines adding
 *                  only its second line
 *   agent caret    an Agent call whose subagent has ended, its row closed and opened, with the pointer on it and away:
 *                  never more than one caret after its title, one while the row is open or pointed at, none while it
 *                  is closed and the pointer is away, the caret clear of the title's last letter
 *                  (media/claude-sub-rows.css, media/claude-running-rows.css)
 * The theme and the layout are put back as they were.
 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const t3 = require('./t3-replies-common');
const { laidOut } = require('./editor-room');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']]);
const MODELS = { claude: 'claude/claude-opus-5-5-20261201', opencode: 'amazon-bedrock/anthropic.claude-opus-5-5-20261201-v1:0' };
const FIRST = 'Both read the whole file at once; the reader does it for the config only.';
const SECOND = 'The writer now streams the file in slices, so a large file no longer sits in memory whole.';
const OPENING = 'I will look at the readers, the tests, the docs and the issue at once.';
/* The calls of the running turn: [name, input]. */
const CALLS = Object.freeze([
  ['Read', { file_path: 'src/read.js' }],
  ['Grep', { pattern: 'readFileSync', path: 'src', output_mode: 'files_with_matches' }],
  ['Glob', { pattern: 'test/**/*.spec.js' }],
  ['WebFetch', { url: 'https://nodejs.org/api/readline.html', prompt: 'What does createInterface take?' }],
  ['WebSearch', { query: 'node stream large file line by line' }],
  ['mcp__tracker__get_issue', { id: 'PARSE-15' }],
]);
const AGENT = Object.freeze({ description: 'Stack path mark follow', prompt: 'Find every reader of the stack path.', subagent_type: 'Explore' });

/* The events of two finished turns, each a message and a reply with its figures. */
function twoTurns(engine, t0) {
  const turn = (id, at, ask, words) => [
    { type: 'userMessage', text: ask, at },
    { type: 'turnStart', turnId: id, at, modelId: MODELS[engine], effort: 'medium' },
    { type: 'text', delta: words, at: at + 2000 },
    { type: 'usage', input: 61000, output: 900, contextUsed: 61900, contextWindow: 1000000, costUsd: 0.042 },
    { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 4000 },
  ];
  return [{ type: 'ui.agent', engine }, ...turn('ct1', t0, 'Why is the parser slow on long files?', FIRST), ...turn('ct2', t0 + 20000, 'Then make it stream.', SECOND)];
}

/* The events of a turn whose six calls run at once; with `ended`, each has its result and the turn ends. */
function callsTurn(folder, t0, ended) {
  const full = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, (k === 'file_path' || k === 'path') ? path.join(folder, v) : v]));
  const out = [
    { type: 'ui.agent', engine: 'claude' },
    { type: 'userMessage', text: 'Look at everything that reads files.', at: t0 },
    { type: 'turnStart', turnId: 'cc1', at: t0, modelId: MODELS.claude, effort: 'medium' },
    { type: 'text', delta: OPENING, at: t0 + 1000 },
    ...CALLS.map(([name, input], i) => ({ type: 'toolCall', id: `cc1-call-${i}`, name, input: full(input), at: t0 + 1500 + i * 10 })),
  ];
  if (ended) {
    out.push(...CALLS.map((_, i) => ({ type: 'toolResult', id: `cc1-call-${i}`, content: 'Done.', at: t0 + 3000 + i * 10 })),
      { type: 'text', delta: 'All six came back.', at: t0 + 4000 },
      { type: 'turnEnd', turnId: 'cc1', reason: 'endTurn', at: t0 + 5000 });
  }
  return out;
}

/* The events of a turn with an Agent call whose subagent has ended, and a reply after it. */
function agentTurn(t0) {
  return [
    { type: 'ui.agent', engine: 'claude' },
    { type: 'userMessage', text: 'Find the readers of the stack path.', at: t0 },
    { type: 'turnStart', turnId: 'ca1', at: t0, modelId: MODELS.claude, effort: 'medium' },
    { type: 'toolCall', id: 'ca1-agent', name: 'Agent', input: AGENT, at: t0 + 500 },
    { type: 'subagent', childId: 'ca1-child', title: AGENT.description, status: 'running', toolId: 'ca1-agent' },
    { type: 'subagent', childId: 'ca1-child', status: 'done' },
    { type: 'toolResult', id: 'ca1-agent', content: 'Two readers: the parser and the writer.', at: t0 + 1500 },
    { type: 'text', delta: 'Two files read the stack path.', at: t0 + 2000 },
    { type: 'turnEnd', turnId: 'ca1', reason: 'endTurn', at: t0 + 3000 },
  ];
}

/* In the page: the box of the text under `root` (the union of its lines), or null. */
function readTails() {
  const log = document.getElementById('log');
  const cs = getComputedStyle(log);
  const lr = log.getBoundingClientRect();
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, mid: (b.top + b.bottom) / 2 }; };
  const textBox = (root) => {
    if (!root) return null;
    const r = document.createRange();
    let out = null;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim()) continue;
      r.selectNodeContents(n);
      for (const x of r.getClientRects()) {
        if (!x.width) continue;
        out = out ? { left: Math.min(out.left, x.left), right: Math.max(out.right, x.right), top: Math.min(out.top, x.top), bottom: Math.max(out.bottom, x.bottom) }
          : { left: x.left, right: x.right, top: x.top, bottom: x.bottom };
      }
    }
    if (out) out.mid = (out.top + out.bottom) / 2;
    return out;
  };
  const replies = [...log.querySelectorAll(':scope > .msg.reply.tl')].filter((n) => n.querySelector(':scope > .reply-acts'));
  return {
    theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark', width: log.clientWidth,
    column: { left: lr.left + parseFloat(cs.paddingLeft), right: lr.right - parseFloat(cs.paddingRight) },
    replies: replies.map((n) => {
      const meta = n.querySelector(':scope > .meta');
      const mb = box(meta);
      const line = textBox(meta);
      /* What shows of the line: its text, up to the edge that cuts it. */
      const shown = line && mb ? { left: line.left, right: Math.min(line.right, mb.right - parseFloat(getComputedStyle(meta).paddingRight)), top: line.top, bottom: line.bottom, mid: line.mid } : null;
      return { room: n.dataset.actsRoom || '', last: n.classList.contains('last-reply'), words: textBox(n.querySelector(':scope > .md')), line: shown, meta: mb,
        text: meta ? meta.textContent.replace(/\s+/g, ' ').trim() : '',
        buttons: [...n.querySelectorAll(':scope > .reply-acts > .reply-act')].map((b) => ({ ...box(b), opacity: getComputedStyle(b).opacity })) };
    }),
  };
}

/* In the page: each call row of the log, its tool's name and the box of its head's text. */
function readCalls() {
  const log = document.getElementById('log');
  const lines = (root) => {
    const r = document.createRange();
    let out = null;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim()) continue;
      const el = n.parentElement;
      if (!el || !el.getClientRects().length) continue;
      const s = getComputedStyle(el);
      if (s.visibility !== 'visible' || s.display === 'none') continue;
      r.selectNodeContents(n);
      for (const x of r.getClientRects()) {
        if (!x.width) continue;
        out = out ? { top: Math.min(out.top, x.top), bottom: Math.max(out.bottom, x.bottom) } : { top: x.top, bottom: x.bottom };
      }
    }
    return out;
  };
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: Math.round(b.top * 10) / 10, bottom: Math.round(b.bottom * 10) / 10, h: Math.round(b.height * 10) / 10 }; };
  const parts = (e) => [...e.children].map((k) => ({ cls: `${k.tagName.toLowerCase()}.${String(k.className && k.className.baseVal !== undefined ? k.className.baseVal : k.className).trim().replace(/\s+/g, '.')}`,
    display: getComputedStyle(k).display, hidden: k.hidden, ...box(k) }));
  const rows = [...log.querySelectorAll(':scope > .tool')].filter((n) => n.getClientRects().length);
  return {
    theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark', width: log.clientWidth, status: document.body.dataset.status || '',
    rows: rows.map((n) => {
      const head = n.querySelector(':scope > .tool-head');
      const text = head ? lines(head) : null;
      const s = getComputedStyle(n);
      return { name: (n.dataset.tool || (head && head.textContent) || '').trim().slice(0, 40), state: [...n.classList].filter((c) => /^state-|running|done|error/.test(c)).join(' '),
        text, row: box(n), pad: [s.paddingTop, s.paddingBottom, s.marginTop, s.marginBottom].join(' '), head: head ? box(head) : null, kids: parts(n), headKids: head ? parts(head) : [] };
    }),
  };
}

/* In the page: the Agent row, whether it is open, the carets after its title that show, and the end of the title. */
function readCaret() {
  const row = document.querySelector('#log .tool.agent-row') || document.querySelector('#log .tool[data-tool="Agent"]');
  if (!row) return null;
  const head = row.querySelector(':scope > .tool-head');
  const summary = head && head.querySelector('.tool-summary');
  const title = summary && [...summary.childNodes].find((n) => n.nodeType === 3 && n.data.trim());
  let end = null;
  if (title) { const r = document.createRange(); r.selectNodeContents(title); const rs = [...r.getClientRects()].filter((x) => x.width); end = rs.length ? rs[rs.length - 1] : null; }
  const seen = (e) => {
    const s = getComputedStyle(e);
    const b = e.getBoundingClientRect();
    const glyph = e.tagName.toLowerCase() === 'svg' ? (s.stroke !== 'none' && s.stroke !== 'transparent' && s.stroke !== 'rgba(0, 0, 0, 0)')
      : (getComputedStyle(e, '::before').content || 'none') !== 'none';
    return s.display !== 'none' && s.visibility === 'visible' && b.width > 0 && b.height > 0 && glyph;
  };
  const all = head ? [...head.querySelectorAll('.agent-caret')] : [];
  return { open: row.classList.contains('open'), classes: row.className, count: all.length,
    shown: all.filter(seen).map((e) => { const b = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase(), left: b.left, right: b.right, inTitle: !!summary && summary.contains(e) }; }),
    titleEnd: end ? end.right : null, theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder } = t;
  const file = path.join(folder, 'tail-rows-notes.txt');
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
  const near = (a, b, d = 1) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
  const apart = (a, b) => !!a && !!b && (a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
  const reset = (f, events, now) => { const v = vm.toView(vm.reduceAll(events, vm.initialState(), now)); return f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v); };
  const narrow = async (find, w) => {
    await single();
    if (w) { await besideFile(); await laidOut(t, await find(), async () => layout(await share(w))); }
    return find();
  };

  const pages = [
    { engine: 'claude', agent: 'Claude Code', open: async () => { const c = await t3.open(t, 'tail-rows'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'opencode', agent: 'OpenCode', open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
      return id ? { id, done: () => closeChat(id) } : null;
    } },
  ];
  try {
    for (const p of pages) {
      await theme(THEMES[0][0]);
      await single();
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `a new ${p.agent} conversation opens in a tab for its replies' time lines`, opened)) { if (opened) await opened.done(); continue; }
      const find = () => frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
      try {
        const t0 = Date.now() - 120000;
        for (const [name, kind] of THEMES) {
          await theme(name);
          for (const w of [0, 262]) {
            const f = await narrow(find, w);
            if (!check(!!f, `the ${p.agent} page is found ${w ? `${w}px` : 'as wide as the editor area'} wide`)) { if (w) await closeFile(); continue; }
            await reset(f, twoTurns(p.engine, t0), t0 + 30000);
            const where = `${p.agent}, ${w ? `${w}px` : 'editor-wide'}, ${kind}`;
            await pointerAway(page, f, until);
            const r = await until(async () => { const x = await f.evaluate(readTails).catch(() => null); return x && x.theme === kind && x.replies.length === 2 && x.replies.every((y) => y.line && y.words && y.buttons.length === 2) ? x : null; }, 15000, 300)
              || await f.evaluate(readTails).catch(() => null);
            if (!check(!!r && r.replies.length === 2, `${where}: both turns' replies are drawn with a time line and Copy and Bookmark`, r)) { if (w) await closeFile(); continue; }
            const [early, last] = r.replies;
            check(!early.last && early.buttons.every((b) => b.opacity === '0'), `${where}: the earlier reply's Copy and Bookmark are hidden at rest`, early);
            check(near(early.line.left, early.words.left, 1) && near(early.line.left, r.column.left, 1),
              `${where}: the earlier reply's time line starts at the words' left edge, with no empty room before it (${(early.line.left - early.words.left).toFixed(1)}px in)`, { early, column: r.column });
            check(last.last && last.buttons.every((b) => b.opacity === '1') && near(last.buttons[0].left, last.words.left - (w ? 3 : 5), 1)
              && last.line.left >= last.buttons[1].right + 4 && last.buttons.every((b) => apart(b, last.line)),
              `${where}: the last reply keeps Copy and Bookmark at the words' left and its time line after them`, last);
            /* The pointer on the earlier reply: its buttons come after its line, which does not move. */
            await f.hover('#log > .msg.reply.tl:not(.last-reply) > .md');
            const h = await until(async () => { const x = await f.evaluate(readTails).catch(() => null); return x && x.replies.length === 2 && x.replies[0].buttons.every((b) => b.opacity === '1') ? x : null; }, 5000, 200)
              || await f.evaluate(readTails).catch(() => null);
            const e2 = h && h.replies[0];
            check(!!e2 && e2.buttons.every((b) => b.opacity === '1') && e2.buttons.every((b) => apart(b, e2.line)) && e2.buttons[0].left >= e2.line.right
              && e2.buttons.every((b) => Math.abs(b.mid - e2.line.mid) <= 1.5) && e2.buttons.every((b) => b.right <= r.column.right + 1),
              `${where}: under the pointer the earlier reply's Copy and Bookmark show after its time line, on its line, apart from it and inside the column`, e2);
            check(!!e2 && near(e2.line.left, early.line.left, 0.5) && near(e2.line.top, early.line.top, 0.5),
              `${where}: and the time line does not move when they show`, { rest: early.line, hover: e2 && e2.line });
            if (kind === 'dark' && p.engine === 'claude') {
              const look = { features: ['claude-reply-tails'], part: EDITOR,
                expect: `A Claude Code conversation${w ? ' about 262 pixels wide, a text file on the right,' : ''} in a dark theme with two turns. Under the first reply one small grey time line that starts right at the left edge of the reply's words, like the other lines of the column, with Copy and Bookmark icons after it (the pointer is on that reply); under the last reply the Copy and Bookmark icons at the words' left edge and its time line after them. Not: a time line that starts some 50 pixels in with empty room before it.` };
              if (w) await shot('ctr2-claude-reply-tails-narrow', look);
              else await shot('ctr1-claude-reply-tails', look);
            }
            if (kind === 'light' && p.engine === 'opencode' && !w) {
              await shot('ctr3-opencode-reply-tails', { features: ['claude-reply-tails'], part: EDITOR,
                expect: 'An OpenCode conversation in a light theme with two turns: the first reply\'s time line starts at the left edge of its words, with Copy and Bookmark after it (the pointer is on that reply); the last reply has Copy and Bookmark at the words\' left and its time line after them.' });
            }
            await pointerAway(page, f, until);
            if (w) await closeFile();
          }
        }

        if (p.engine !== 'claude') continue;
        /* Six calls running at once, then ended: the same room between each row's words and the next row's. */
        for (const [name, kind] of THEMES) {
          await theme(name);
          for (const w of [300, 240, 0]) {
            for (const ended of [false, true]) {
              const f = await narrow(find, w);
              if (!check(!!f, `the Claude Code page is found ${w ? `${w}px` : 'as wide as the editor area'} wide`)) { if (w) await closeFile(); continue; }
              const t1 = Date.now() - 60000;
              await reset(f, callsTurn(folder, t1, ended), t1 + 6000);
              await pointerAway(page, f, until);
              const r = await until(async () => { const x = await f.evaluate(readCalls).catch(() => null); return x && x.theme === kind && x.rows.length === CALLS.length && x.rows.every((y) => y.text) ? x : null; }, 15000, 300)
                || await f.evaluate(readCalls).catch(() => null);
              const where = `${w ? `${w}px` : 'editor-wide'}, ${kind}, ${ended ? 'ended' : 'running'}`;
              if (!check(!!r && r.rows.length === CALLS.length, `${where}: the six calls are drawn as rows`, r)) { if (w) await closeFile(); continue; }
              const gaps = r.rows.slice(1).map((x, i) => Math.round((x.text.top - r.rows[i].text.bottom) * 10) / 10);
              const two = r.rows.filter((x) => x.text.bottom - x.text.top > 30).length;
              check(Math.max(...gaps) - Math.min(...gaps) <= 1.5,
                `${where}: from each row's last line of words to the next row's first line the room is the same (${gaps.join(', ')}px; ${two} rows of two lines or more)`, r);
              if (w === 300 && !ended && kind === 'dark') {
                await shot('ctr4-claude-calls-narrow', { features: ['claude-call-row-room'], part: EDITOR,
                  expect: 'A Claude Code conversation about 300 pixels wide in a dark theme, a text file on the right: the reply "I will look at the readers…" and under it six rows with orange dots running at once, Read, Grep, Glob, Web fetch (its address on a second line), Web search (its words on two lines) and Tracker MCP. The rows are evenly spaced: after a row of two lines the next row is as far below its second line as single rows are from each other. Not: a wider empty band under the Web fetch or Web search row.' });
              }
              if (w) await closeFile();
            }
          }
        }

        /* An Agent row whose subagent has ended: one caret at most, after its title, clear of it. */
        for (const [name, kind] of THEMES) {
          await theme(name);
          for (const w of [300, 0]) {
            const f = await narrow(find, w);
            if (!check(!!f, `the Claude Code page is found ${w ? `${w}px` : 'as wide as the editor area'} wide for the Agent row`)) { if (w) await closeFile(); continue; }
            const t2 = Date.now() - 60000;
            await reset(f, agentTurn(t2), t2 + 4000);
            const where = `${w ? `${w}px` : 'editor-wide'}, ${kind}`;
            const shown = await until(async () => { const x = await f.evaluate(readCaret).catch(() => null); return x && x.theme === kind && x.titleEnd ? x : null; }, 15000, 300);
            if (!check(!!shown, `${where}: the Agent call is drawn as a row with its title`, shown || await f.evaluate(readCaret).catch(() => null))) { if (w) await closeFile(); continue; }
            const states = [];
            await pointerAway(page, f, until);
            states.push(['closed, the pointer away', await f.evaluate(readCaret), 0]);
            await f.hover('#log .tool[data-tool="Agent"] > .tool-head');
            states.push(['closed, the pointer on it', await until(async () => { const x = await f.evaluate(readCaret); return x.shown.length ? x : null; }, 3000, 150) || await f.evaluate(readCaret), 1]);
            await f.click('#log .tool[data-tool="Agent"] > .tool-head');
            states.push(['open, the pointer on it', await until(async () => { const x = await f.evaluate(readCaret); return x.open ? x : null; }, 5000, 150) || await f.evaluate(readCaret), 1]);
            await pointerAway(page, f, until);
            await f.evaluate(() => { const e = document.activeElement; if (e && e.blur) e.blur(); });
            states.push(['open, the pointer away', await f.evaluate(readCaret), 1]);
            for (const [what, x, want] of states) {
              check(!!x && x.shown.length === want, `${where}: the Agent row ${what} shows ${want} caret${want === 1 ? '' : 's'} after its title (${x ? x.shown.length : '?'}: ${x ? x.shown.map((s) => s.tag).join(', ') : ''})`, x);
              if (x && x.shown.length === 1) {
                check(x.shown[0].left >= x.titleEnd + 1, `${where}: ${what}, the caret is clear of the title's last letter (${(x.shown[0].left - x.titleEnd).toFixed(1)}px after it)`, x);
              }
            }
            if (kind === 'dark' && !w) {
              await shot('ctr5-claude-agent-caret', { features: ['claude-agent-caret'], part: EDITOR,
                expect: `A Claude Code conversation in a dark theme with the row "Agent ${AGENT.description}" opened: one small down-pointing caret after "follow", a little apart from it, and under the row the box with "Prompt". Not: two carets, or a caret touching the last letter.` });
            }
            if (w) await closeFile();
          }
        }
      } finally {
        await opened.done();
      }
    }
  } finally {
    await single();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, twoTurns, callsTurn, agentTurn };
