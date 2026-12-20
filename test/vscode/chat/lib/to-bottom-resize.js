// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Jump to bottom button once the log's rows change height with no scroll (media/chat.js paintToBottom), on a Claude
 * Code and a Codex page, for test/vscode/chat/run.js on the stand-ins: a Claude Code conversation on
 * helper/claude-stand-in.js and a Codex one on test/fake-codex-app-server.js, each with one of your messages answered. A block three times the log's height goes in at the log's start, so that the log scrolls, and the log is
 * scrolled to its end: the button is hidden. A row then goes in before the working line with four buttons: More makes
 * it taller and Add puts a row of its own after it, each click going on to the log as a count of more lines does; Less
 * makes it short again and Take takes that row out, each keeping its click to itself as an output box's Show less does
 * (media/claude-out-tail.js):
 *   TB1  More pressed: the row grows by twice the log's height, the log stays where it was, the button shows
 *   TB2  Less pressed: the log is at its end again with no scroll, and the button is hidden
 *   TB3  Add pressed: a row twice the log's height after it, the log where it was, the button shows
 *   TB4  Take pressed: the log is at its end again with no scroll, and the button is hidden
 * The Claude Code page is pictured after TB2. What is put in is taken out again; the channels are put back as they were.
 *
 * An OpenCode page's log takes the button as a Claude Code page's does: the rows are this step's own, put straight into
 * the log, and paintToBottom with the log's observers is the same code on every page; an OpenCode page's own rule on
 * the button only colours the dot it shows for new rows below (media/opencode-chat.css), which this step does not read.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit, EDITOR } = require('./t1-menu');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const VIEW = 'agentTower.chat.chat';
const AGENTS = ['claude', 'codex'];
const NAMES = { claude: 'Claude Code', codex: 'Codex' };
const ASKS = { claude: 'Look around the project.', codex: 'Say hello.' };

/* Runs in the page: puts the block at the log's start and the row before the working line, scrolls the log to its end
   and reads it a few frames later. */
function putProbe() {
  const log = document.getElementById('log');
  const tall = () => Math.round(log.clientHeight * 2);
  const block = document.createElement('div');
  block.className = 'tbr-probe tbr-block';
  block.style.height = `${Math.round(log.clientHeight * 3)}px`;
  log.prepend(block);
  const row = document.createElement('div');
  row.className = 'tbr-probe tbr-row';
  const fill = document.createElement('div');
  fill.className = 'tbr-fill';
  fill.style.height = '0px';
  const button = (cls, words, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = words;
    b.addEventListener('click', fn);
    row.appendChild(b);
  };
  button('tbr-more', 'More', () => { fill.style.height = `${tall()}px`; });
  button('tbr-less', 'Less', (e) => { e.stopPropagation(); fill.style.height = '0px'; });
  button('tbr-add', 'Add', () => {
    const extra = document.createElement('div');
    extra.className = 'tbr-probe tbr-extra';
    extra.style.height = `${tall()}px`;
    row.after(extra);
  });
  button('tbr-take', 'Take', (e) => { e.stopPropagation(); const x = log.querySelector(':scope > .tbr-extra'); if (x) x.remove(); });
  row.appendChild(fill);
  log.insertBefore(row, log.querySelector(':scope > #status, :scope > #queued'));
  log.scrollTop = log.scrollHeight;
}
/* Runs in the page, a few frames after the last change: where the log is and whether the button shows. */
async function readEnd() {
  for (let n = 0; n < 4; n++) await new Promise((r) => requestAnimationFrame(() => r()));
  await new Promise((r) => setTimeout(r, 50));
  const log = document.getElementById('log');
  const jump = document.getElementById('toBottom');
  return { top: Math.round(log.scrollTop), height: log.scrollHeight, view: log.clientHeight, atEnd: log.scrollHeight - log.scrollTop - log.clientHeight < 2,
    shown: !!jump && !jump.hidden && jump.getClientRects().length > 0 };
}
function takeProbe() {
  for (const e of [...document.querySelectorAll('#log > .tbr-probe')]) e.remove();
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const openNew = {
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
  };
  /* The page of `agent` after your message `words` and its reply, found by what it shows: a new Codex conversation's
     tab is taken over by the thread its first message starts. */
  const answeredPage = async (agent, words) => {
    for (const fr of page.frames()) {
      try {
        if (await fr.evaluate((x) => document.body.dataset.agent === x.name && document.body.dataset.status === 'idle' && !!document.getElementById('input')
          && [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent.includes(x.words)) && !!document.querySelector('#log .msg.reply'),
        { name: NAMES[agent], words })) return fr;
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'to-bottom-resize-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  try {
    await k.standIn('Stand-in jump to bottom', '', path.join(root, 'to-bottom-resize-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, "jump to bottom: Claude Code's record marks the workspace folder as trusted", trust);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    for (const agent of AGENTS) {
      const what = `jump to bottom (${NAMES[agent]} page)`;
      const known = ((await tabs()) || []).map((x) => x.id);
      await openNew[agent]();
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `${what}: New ${NAMES[agent]} Conversation opens a page`, await tabs())) continue;
      made.push(id);
      let f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f, `${what}: the page loads`, id)) continue;
      await f.fill('#input', ASKS[agent]);
      await f.press('#input', 'Enter');
      f = await until(() => answeredPage(agent, ASKS[agent]), 60000, 500);
      if (!check(!!f, `${what}: the page shows your message and a reply`)) continue;
      const front = ((await tabs()) || []).find((y) => y.active);
      if (front && !made.includes(front.id)) made.push(front.id);
      await page.mouse.move(5, 5);
      /* The last updates of the turn come in first: one taken while the log follows its end scrolls it there. */
      await sleep(1500);
      try {
        await f.evaluate(putProbe);
        const start = await f.evaluate(readEnd);
        if (!check(!!start && start.atEnd && !start.shown && start.height > start.view * 3, `${what}: the log scrolls, is at its end, and the button is hidden`, start)) continue;
        await f.click('#log > .tbr-row > .tbr-more');
        const more = await f.evaluate(readEnd);
        check(more.top === start.top && !more.atEnd && more.shown, `${what}, TB1: a row grown with a click that goes on to the log leaves the log where it was, and the button shows`, { start, more });
        await f.click('#log > .tbr-row > .tbr-less');
        const less = await f.evaluate(readEnd);
        check(less.top === start.top && less.atEnd && !less.shown, `${what}, TB2: the row made short again with a click kept to itself, as Show less keeps it, leaves the log at its end with no scroll, and the button hidden`, { start, more, less });
        if (agent === 'claude') {
          await shot('to-bottom-resize-01-folded', { features: ['to-bottom-resize'], part: EDITOR,
            expect: 'A Claude Code chat tab scrolled to its end after a row near the end grew and was made short again: above the message box a short row with four small buttons More, Less, Add and Take, and no round button with a down arrow over the bottom of the log. Not: the round Jump to bottom button showing although the log is at its end.' });
        }
        await f.click('#log > .tbr-row > .tbr-add');
        const add = await f.evaluate(readEnd);
        check(add.top === start.top && !add.atEnd && add.shown, `${what}, TB3: a row put in after it with a click that goes on to the log leaves the log where it was, and the button shows`, { start, add });
        await f.click('#log > .tbr-row > .tbr-take');
        const take = await f.evaluate(readEnd);
        check(take.top === start.top && take.atEnd && !take.shown, `${what}, TB4: that row taken out with a click kept to itself leaves the log at its end with no scroll, and the button hidden`, { start, add, take });
      } finally {
        await f.evaluate(takeProbe).catch(() => {});
      }
      await sleep(200);
    }
  } finally {
    for (const id of made) await closeTab(id);
    await k.putBack(claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
    fs.rmSync(standDir, { recursive: true, force: true });
  }
}

module.exports = { run, putProbe, readEnd, takeProbe };
