// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a failed command, folded and open, on each agent's page, for test/vscode/chat/run.js: a Claude Code
 * conversation on the stand-in claude program (lib/t3-replies-common.js), an OpenCode one on the fake backend and a
 * Codex one on the stand-in app-server (lib/cx-timeline-rows.js), each given a turn of one shell call that failed with
 * exit code 1, as the view model gives it for that agent (the page's reset). The row folded (by a click on its head
 * where it starts open), with the pointer on its head: Copy command, the arrow and the "Exit code 1" pill are each
 * drawn, and none of them lies over another or over the words of the row's first line
 * (chat/media/claude-call-heads.css; a Codex page keeps its own row, chat/media/codex-timeline.css). A click opens the
 * row, and with the pointer on its head Copy command and the pill are apart there too. A picture of each folded row is
 * taken.
 */
const path = require('path');
const common = require('./t3-replies-common');
const cx = require('./cx-timeline-rows');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));

const COMMAND = 'cat missing.txt';
const SAID = 'cat: missing.txt: No such file or directory';
const ROW = '#log .tool.cc-shell';
const HEAD = `${ROW} > .tool-head`;

/* The turn drawn on a page: one shell call that failed with exit code 1, as `engine`'s program reports it (Claude
   Code's exit code first, OpenCode's and Codex's last), its times just past. */
function failedView(engine) {
  const t0 = Date.now() - 30000;
  const call = engine === 'claude' ? { name: 'Bash', input: { command: COMMAND, description: 'Show the missing file' }, out: `Exit code 1\n${SAID}` }
    : engine === 'codex' ? { name: 'shell', input: { command: `/bin/bash -lc '${COMMAND}'`, commandActions: [{ type: 'unknown', command: COMMAND }] }, out: `${SAID}\nExit code 1` }
      : { name: 'bash', input: { command: COMMAND, description: 'Show the missing file' }, out: `${SAID}\nExit code: 1` };
  const events = [{ type: 'ui.agent', engine }, { type: 'userMessage', text: 'Show the missing file.', at: t0 },
    { type: 'turnStart', turnId: 'fr1', at: t0 },
    { type: 'toolCall', id: 'call_fr1', name: call.name, input: call.input, at: t0 + 2000 },
    { type: 'toolResult', id: 'call_fr1', content: call.out, isError: true, at: t0 + 3000 },
    { type: 'text', delta: 'The file is missing.', at: t0 + 5000 }, { type: 'turnEnd', turnId: 'fr1', reason: 'endTurn', at: t0 + 6000 }];
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 7000));
}

/* In the page: the failed row's state, and the boxes of its Copy command, arrow and pill where each is drawn (its box
   shown, not transparent, and for the arrow a glyph in its ::before), with the boxes of the first line's words of its
   lead; which pairs of them lie over one another by more than half a pixel. */
function readRow() {
  const row = document.querySelector('#log .tool.cc-shell');
  if (!row) return null;
  const head = row.querySelector(':scope > .tool-head');
  const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const drawn = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && parseFloat(getComputedStyle(e).opacity) > 0;
  const copy = head.querySelector(':scope > .tool-copy');
  const chev = head.querySelector(':scope > .chev');
  const exit = head.querySelector(':scope > .exit-code');
  const glyph = chev ? getComputedStyle(chev, '::before') : null;
  const arrow = !!chev && drawn(chev) && !!glyph && glyph.content !== 'none' && glyph.content !== '""' && parseFloat(glyph.opacity) > 0;
  const parts = {};
  if (drawn(copy)) parts.copy = r(copy);
  if (arrow && chev.getBoundingClientRect().width > 0.5) parts.arrow = r(chev);
  if (drawn(exit)) parts.exit = r(exit);
  /* The row's name and words, in its lead on a Claude Code or OpenCode page and in the head itself on a Codex page. */
  const said = [...head.querySelectorAll('.tool-name, .tool-summary')].filter((e) => e.getClientRects().length > 0);
  const words = [];
  if (said.length) {
    const rects = said.flatMap((e) => { const range = document.createRange(); range.selectNodeContents(e); return [...range.getClientRects()]; }).filter((x) => x.width > 0.5);
    const top = rects.length ? Math.min(...rects.map((x) => x.top)) : 0;
    for (const x of rects) if (x.top < top + 4) words.push({ l: x.left, t: x.top, r: x.right, b: x.bottom });
  }
  const over = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
  const names = Object.keys(parts);
  const meets = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (over(parts[names[i]], parts[names[j]])) meets.push(`${names[i]}+${names[j]}`);
  for (const n of ['arrow', 'exit']) if (parts[n] && words.some((w) => over(w, parts[n]))) meets.push(`words+${n}`);
  return { open: row.classList.contains('open'), shut: row.classList.contains('shut-row'), hovered: head.matches(':hover'),
    exitText: exit ? exit.textContent : '', parts, meets, words: words.length };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false);
  const pages = [
    { agent: 'Claude Code', engine: 'claude', look: (o) => shot('failed-row-fold-01-claude', o), open: async () => {
      const c = await common.open(t, 'failed-row-fold');
      return c ? { id: c.id, done: () => c.close() } : null;
    } },
    { agent: 'OpenCode', engine: 'opencode', look: (o) => shot('failed-row-fold-02-opencode', o), open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
      return id ? { id, done: () => closeChat(id) } : null;
    } },
    { agent: 'Codex', engine: 'codex', look: (o) => shot('failed-row-fold-03-codex', o), open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      const got = await cx.codexPage(t);
      const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
      return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
    } },
  ];
  for (const p of pages) {
    const say = (what) => `failed row, ${p.agent} page: ${what}`;
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const opened = await p.open().catch(() => null);
    if (!check(!!opened && !!opened.id, say('a new conversation opens in a tab'), opened)) { if (opened) await opened.done(); continue; }
    try {
      const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 30000, opened.id);
      if (!check(!!chat, say('its page loads'))) continue;
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), failedView(p.engine));
      const drawn = await until(async () => { const x = await chat.evaluate(readRow).catch(() => null); return x && x.exitText === 'Exit code 1' ? x : null; }, 15000, 200)
        || await chat.evaluate(readRow).catch(() => null);
      if (!check(!!drawn && drawn.exitText === 'Exit code 1', say('the turn draws the failed command\'s row with "Exit code 1" at its end'), drawn)) continue;

      /* If the row starts open, a click on its head folds it and the pointer stays there; otherwise the pointer is put
         on it. */
      if (drawn.open) await chat.click(HEAD, { timeout: 8000 }).catch(() => {});
      else await chat.hover(HEAD, { timeout: 8000 }).catch(() => {});
      const shut = await until(async () => { const x = await chat.evaluate(readRow).catch(() => null); return x && !x.open && x.hovered && x.parts.copy ? x : null; }, 5000, 100)
        || await chat.evaluate(readRow).catch(() => null);
      check(!!shut && !shut.open && shut.hovered && !!shut.parts.copy && !!shut.parts.exit && !!shut.parts.arrow && shut.words > 0 && shut.meets.length === 0,
        say('folded, with the pointer on its head: Copy command, the arrow and the "Exit code 1" pill are each drawn, and none lies over another or over the first line\'s words'), shut);
      await p.look({ features: ['failed row folded'], part: common.EDITOR,
        expect: `A ${p.agent} conversation with one failed shell command's row, folded, the pointer on it: the row's words "Show the missing file" or the command at its left, and at its right end a copy icon, then the red "Exit code 1" pill whole, then a small right-pointing arrow; the three are apart from each other and from the words, none drawn over another. Not: the copy icon over the word "code", the arrow over the pill's "1".` });

      /* Opened again by a second click, with the pointer on its head. */
      await chat.click(HEAD, { timeout: 8000 }).catch(() => {});
      const open = await until(async () => { const x = await chat.evaluate(readRow).catch(() => null); return x && x.open && x.hovered && x.parts.copy ? x : null; }, 5000, 100)
        || await chat.evaluate(readRow).catch(() => null);
      check(!!open && open.open && !!open.parts.copy && !!open.parts.exit && !open.meets.some((m) => /exit|arrow/.test(m) && /copy/.test(m)),
        say('opened again, with the pointer on its head: Copy command and the pill are apart'), open);
    } finally {
      await opened.done();
    }
  }
}

module.exports = { run, readRow, failedView };
