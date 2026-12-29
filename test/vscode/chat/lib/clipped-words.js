// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two lines of a page in the Claude Code panel's look that cut words where the panel shows them whole, measured in the
 * window (chat/media/claude-log-gaps.css, chat.js verbRoomWords), for test/vscode/chat/run.js on the stand-ins: a
 * Claude Code conversation on the stand-in claude (lib/t3-replies-common.js) and an OpenCode one on the fake backend,
 * each in a tab in turn, posted a made-up conversation (lib/own-message-fold-room.js viewFor) and what the extension
 * posts for these lines.
 *
 *   worktree   a long worktree name in the bar under the page's header wraps, all of it shown, with Open still in the
 *              bar and clear of it, on both pages
 *   verb       on the Claude Code page, a turn's word from the settings (agentTower.chat.spinnerVerbs in 'replace'
 *              mode, as the extension posts it), longer than Claude Code's own verbs, shows whole, the time after it
 *
 * The tabs are closed.
 */
const fr = require('./own-message-fold-room');
const t3 = require('./t3-replies-common');

const EDITOR = '#workbench\\.parts\\.editor';
/* Too long for one line of the bar in any window the runs open (about 1700px of the name's type). */
const LONG_TREE = 'feature-reconcile-the-october-and-november-ledgers-against-the-monthly-totals-before-closing-the-books-and-'
  + 'sending-the-statements-to-every-region-with-the-corrections-from-the-december-review-folded-in-first';
const LONG_VERB = 'Reconciling the October ledgers against the totals';

/* In the page: the worktree bar's name and Open, as rectangles, and whether the name's words are all in sight. */
function readTree() {
  const bar = document.getElementById('worktreeBar');
  const name = bar && bar.querySelector('.worktree-name'), open = bar && bar.querySelector('.worktree-open');
  const label = bar && bar.querySelector('.worktree-words');
  /* How many lines an element's words take: the distinct tops of their line boxes. */
  const lineCount = (e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top))).size; };
  if (!bar || bar.hidden || !name || !open) return null;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width }; };
  const line = parseFloat(getComputedStyle(name).lineHeight) || parseFloat(getComputedStyle(name).fontSize) * 1.4;
  return { text: name.textContent, whole: name.scrollWidth <= name.clientWidth + 1 && name.scrollHeight <= name.clientHeight + 1,
    lines: Math.round(name.getBoundingClientRect().height / line), bar: rect(bar), name: rect(name), open: rect(open),
    labelLines: label ? lineCount(label) : 0 };
}

/* In the page: the working line's word and time, as rectangles, and whether the word's letters are all in sight. */
function readVerb() {
  const s = document.getElementById('status');
  const word = s && s.querySelector('.st-word'), time = s && s.querySelector('.st-time');
  if (!word || !word.textContent) return null;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width }; };
  return { text: word.textContent, whole: word.scrollWidth <= word.clientWidth + 1, word: rect(word), time: time ? rect(time) : null,
    status: document.body.dataset.status || '' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const picture = (key, opts) => {
    switch (key) {
      case 'claude': return shot('clipped-words-01-claude', opts);
      default: return shot('clipped-words-02-opencode', opts);
    }
  };
  const pages = [
    { engine: 'claude', agent: 'Claude Code',
      open: async () => { const c = await t3.open(t, 'clipped-words'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'opencode', agent: 'OpenCode',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      } },
  ];
  try {
    for (const p of pages) {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `clipped words: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        if (!check(!!chat, `clipped words: the ${p.agent} conversation's page`, opened.id)) continue;
        const at = `clipped words, ${p.agent} page`;
        const view = fr.viewFor(p.engine);
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), view);

        // The worktree's long name wraps whole, Open still in the bar and clear of it.
        const tree = () => chat.evaluate(readTree).catch(() => null);
        const postTree = () => chat.evaluate((name) => window.postMessage({ type: 'worktree', name }, '*'), LONG_TREE);
        await postTree();
        const w = await until(async () => { let r = await tree(); if (!r || r.text !== LONG_TREE) { await postTree(); r = await tree(); } return r && r.text === LONG_TREE ? r : null; }, 8000, 200);
        if (check(!!w, `${at}: the worktree bar shows the long name`, w || await tree())) {
          check(w.whole && w.lines >= 2, `${at}: the long worktree name wraps, all of it shown (${w.lines} lines)`, w);
          check(w.open.left >= w.name.right - 0.5 && w.open.right <= w.bar.right + 0.5 && w.name.left >= w.bar.left - 0.5,
            `${at}: Open stays in the bar, clear of the name`, w);
          check(w.labelLines === 1, `${at}: "In worktree" before the name keeps its one line`, w);
        }

        // On the Claude Code page, a long word of the settings' shows whole, the time after it.
        if (p.engine === 'claude') {
          const verb = () => chat.evaluate(readVerb).catch(() => null);
          const postVerb = () => chat.evaluate((x) => {
            window.postMessage({ type: 'verbs', verbs: [x.word], listed: [x.word], mode: 'replace' }, '*');
            /* A Claude Code page reads whether a turn runs from the head's `runs` (chat.js running()). */
            window.postMessage({ type: 'update', items: [], head: { ...x.head, status: 'working', runs: true, turnStartedAt: Date.now() - 7000 } }, '*');
          }, { word: LONG_VERB, head: view.head });
          await postVerb();
          const v = await until(async () => { let r = await verb(); if (!r || r.text !== `${LONG_VERB}…`) { await postVerb(); r = await verb(); } return r && r.text === `${LONG_VERB}…` ? r : null; }, 8000, 300);
          if (check(!!v, `${at}: the working line's word is the settings' long one`, v || await verb())) {
            check(v.whole, `${at}: the settings' long word shows whole, not cut to Claude Code's own widest verb`, v);
            check(!v.time || v.time.left >= v.word.right - 0.5, `${at}: the time comes after the word`, v);
          }
        }
        await page.mouse.move(2, 450).catch(() => {});
        await picture(p.engine, { part: EDITOR, features: ['clipped words'],
          expect: `A ${p.agent} chat tab: under the page's header the worktree bar, "In worktree" and then the long name starting "feature-reconcile-the-october" wrapped over two lines or more in its small box, all of it shown, with "Open" at the bar's right clear of it.${p.engine === 'claude' ? ` At the end of the conversation the working line: three dots, then "${LONG_VERB}…" whole, then the time.` : ''} Not: the name or the word cut short with an ellipsis, or Open over the name.` });
      } finally {
        await opened.done();
      }
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  }
}

module.exports = { run, readTree, readVerb };
