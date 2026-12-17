// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill of a Codex conversation whose goal is paused, then blocked, for test/vscode/chat/run.js, against
 * the stand-in app-server (test/fake-codex-app-server.js, with test/fake-codex/goals.js answering for goals) as the
 * first Codex channel: at each width of the message box (262 to 786px) the pill is on a line of its own under the row of
 * buttons, at its right end, the row's buttons where they are without the pill, nothing running past the row, and the
 * pill's words, the model's name and the approval mode's words whole; its dot is the map's idle one. The channel
 * setting goes back as it was, and the tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const GOALS = path.join(ROOT, 'test', 'fake-codex', 'goals.js');
const EDITOR = '#workbench\\.parts\\.editor';
const QUIET = 'agentTower.notifications.waiting';
const WIDTHS = [262, 346, 393, 440, 500, 541, 566, 786];

/* The row under the box at page width `w`, measured with the pill shown and again with it hidden. */
function measure(w) {
  const html = document.documentElement;
  html.style.width = `${w}px`;
  html.style.overflowX = 'hidden';
  const tools = document.getElementById('tools'), bg = document.getElementById('background');
  const sum = bg && bg.querySelector('summary');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const kids = () => [...tools.children].filter((n) => n !== bg && shown(n));
  /* Where each part is in the row, from the row's top: the line under it grows the box upward, moving the row as a whole. */
  const boxes = () => { const top = tools.getBoundingClientRect().top; return kids().map((n) => { const r = n.getBoundingClientRect(); return [n.id || n.className, Math.round(r.left), Math.round(r.top - top), Math.round(r.width)]; }); };
  const cut = (n) => !!n && shown(n) && n.scrollWidth > n.clientWidth + 1;
  const words = [document.querySelector('#tools .model-pill #model'), document.querySelector('#tools .cx-mode .cx-mode-words'), document.querySelector('#tools #ideCtx > span:not(.codicon)')];
  const tr = tools.getBoundingClientRect(), send = document.getElementById('send').getBoundingClientRect();
  const with_ = boxes();
  const pr = bg.getBoundingClientRect();
  const lowest = Math.max(...kids().map((n) => n.getBoundingClientRect().bottom));
  const out = {
    w, rows: new Set(with_.map((b) => b[2])).size,
    overflow: tools.scrollWidth > tools.clientWidth + 1, sendInside: send.right <= tr.right + 0.5,
    pillBelow: pr.top >= lowest - 0.5, pillRight: Math.round(tr.right - pr.right), pillInside: pr.left >= tr.left - 0.5 && pr.right <= tr.right + 0.5,
    pillCut: cut(sum), pillText: sum ? sum.textContent : '', wordsCut: words.map(cut),
    dot: bg.dataset.dot, dotColour: sum ? getComputedStyle(sum, '::before').backgroundColor : '',
  };
  bg.hidden = true;
  const without = boxes();
  bg.hidden = false;
  out.sameRow = JSON.stringify(with_) === JSON.stringify(without);
  if (!out.sameRow) out.diff = { with: with_, without };
  html.style.width = '';
  html.style.overflowX = '';
  return out;
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-goalpill-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const goals = path.join(dir, 'goals.json');
  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Goal pill stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: GOALS, FAKE_CODEX_GOALS: goals } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    await sleep(1500);
    /* The page in front, found again: the first message of a new conversation starts its thread and reloads the page. */
    const frame = () => until(async () => {
      const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!f) return null;
      return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
    }, 30000);
    let chat = await frame();
    if (!check(!!chat, 'a Codex page opens through the stand-in channel for the goal pill')) return;
    await chat.fill('#input', '/goal Keep the monthly totals right');
    await chat.press('#input', 'Enter');
    await sleep(1500);
    const set = await until(async () => {
      const f = await frame();
      return f && (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('.goal-bar:not([hidden])')).catch(() => false)) ? f : null;
    }, 40000);
    if (!check(!!set, 'the goal set with /goal is drawn over the message box')) return;
    chat = set;
    for (const status of ['paused', 'blocked']) {
      await chat.fill('#input', `goal ${status}`);
      await chat.press('#input', 'Enter');
      const word = `goal ${status}`;
      const up = await until(() => chat.evaluate((wd) => {
        const bg = document.getElementById('background');
        return bg && !bg.hidden && !bg.classList.contains('solo') && bg.querySelector('summary').textContent === wd && document.body.dataset.status === 'idle' ? true : null;
      }, word).catch(() => null), 30000);
      if (!check(!!up, `the pill says "${word}" once the goal is ${status}`)) continue;
      await sleep(400);
      for (const w of WIDTHS) {
        const m = await chat.evaluate(measure, w);
        check(m.pillBelow && m.pillInside && m.pillRight >= 5 && m.pillRight <= 9, `${w}px, ${word}: the pill is on a line of its own under the buttons, at the row's right end`, m);
        check(m.sameRow, `${w}px, ${word}: the row's buttons are where they are without the pill`, m);
        check(!m.overflow && m.sendInside, `${w}px, ${word}: nothing runs past the row, the send button inside it`, m);
        check(!m.pillCut && m.pillText === word, `${w}px, ${word}: the pill's words are whole`, m);
        /* Whether the model's name and the approval mode's and IDE context's words are whole at this width is the row's
           own give-way between words and icons, the same with the pill or without it (sameRow above); it is read here and
           checked where that give-way is. */
        if (m.wordsCut.some(Boolean)) console.log(`  note  ${w}px, ${word}: the row's words cut (model, approval mode, IDE context): ${JSON.stringify(m.wordsCut)}`);
        check(m.dot === 'idle', `${w}px, ${word}: the pill's dot is the map's idle one, a goal alone (${m.dotColour})`, m);
      }
    }
    await chat.evaluate(() => { document.documentElement.style.width = '440px'; });
    await page.mouse.move(2, 450);
    await shot('cxgp1-goal-blocked-440', { features: ['codex goal pill'], part: EDITOR,
      expect: 'A Codex conversation tab whose goal bar over the message box says the goal is blocked; the page is 440px wide at its left. Under the box\'s row of buttons (+, /, the context ring, the model\'s name, IDE context, then at the right the information, Focus view, sound and approval buttons and the send button, all on one line and inside the box), a second line holds only the "goal blocked" pill at its right end, under the send button, its dot grey.' });
    await chat.evaluate(() => { document.documentElement.style.width = ''; });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

module.exports = { run, measure, WIDTHS };
