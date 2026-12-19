// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box over a Codex conversation's context ring once the work plan has been put into its context, for
 * test/vscode/chat/run.js, against the stand-in app-server (test/fake-codex-app-server.js) as the first Codex channel,
 * with test/fake-codex/planhover.js giving the thread a rollout file that holds one work plan note: after a turn, the
 * line under Total in the box reads "Work plan: injected 1 time since the conversation began: N characters, about M
 * tokens, P% of the 120 in context", on each of three hovers more than 15 seconds apart;
 * and the information box (ℹ) keeps its six rows, none of them the work plan's. The channel setting goes back as it
 * was, and the tab closes by the id it is named by (lib/own-tabs.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pointerAway } = require('./pointer-away');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PLAN_ROLLOUT = path.join(ROOT, 'test', 'fake-codex', 'planhover.js');
const EDITOR = '#workbench\\.parts\\.editor';
const QUIET = 'agentTower.notifications.waiting';
const SIX = ['Session', 'Process', 'Project', 'Transcripts', 'On disk', 'Token mode'];
/* The work plan's note as the plugin's hook puts it into the context, and the turn's tokens in context (the stand-in's). */
const NOTE = "This conversation's work plan (rows not done):\n- [doing] Fix the parser\n- [todo] Add a check for empty rows";
const IN_CONTEXT = 120;

/* The line the box should end its figures with for NOTE, put in once. */
function expected() {
  const tokens = Math.round(NOTE.length / 4);
  return `Work plan: injected 1 time since the conversation began: ${NOTE.length} characters, about ${tokens} tokens, ${Math.round((100 * tokens) / IN_CONTEXT)}% of the ${IN_CONTEXT} in context`;
}

/* A rollout as Codex writes one, with the work plan's note among its developer messages. */
function writeRollout(file) {
  const at = new Date().toISOString();
  const rows = [
    { timestamp: at, type: 'session_meta', payload: { id: 'cx-planhover', timestamp: at, cwd: '/w', originator: 'codex_vscode', cli_version: '0.0.1' } },
    { timestamp: at, type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: NOTE }] } },
  ];
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}

/* In the page: the box over the ring, each of its lines' words in order (a row's name, count and share apart, as
   "Total 150"), and whether it is Codex's meter. */
function readBox() {
  const box = document.getElementById('ctxBox');
  if (!box || box.hidden) return null;
  const words = (n) => (n.children.length ? [...n.children].map((c) => c.textContent.trim()).filter(Boolean).join(' ') : n.textContent).replace(/\s+/g, ' ').trim();
  return { meter: box.classList.contains('cx-meter'), lines: [...box.children].map(words),
    plan: [...box.querySelectorAll('.cx-meter-plan')].map((n) => n.textContent) };
}

/* In the page: the information box's rows, [label, value], or null while it is closed. */
function readInfo() {
  const box = document.getElementById('infoBox');
  if (!box || box.hidden) return null;
  return [...box.querySelectorAll('.info-row')].map((r) => [(r.querySelector('.info-label') || {}).textContent || '', (r.querySelector('.info-value') || {}).textContent || '']);
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-planhover-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const rollout = path.join(dir, 'rollout-cx-planhover.jsonl');
  writeRollout(rollout);
  const want = expected();
  /* The window's chat tabs as the step began: the one it opens is closed by its id, whatever a step before left open. */
  const had = await chatTabs(call);
  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Plan hover stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: PLAN_ROLLOUT, FAKE_CODEX_PLAN_ROLLOUT: rollout } }]);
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
    if (!check(!!chat, 'a Codex page opens through the stand-in channel for the work plan line')) return;
    await chat.fill('#input', 'Fix the parser');
    await chat.press('#input', 'Enter');
    await sleep(1500);
    const done = await until(async () => {
      const f = await frame();
      return f && (await f.evaluate(() => document.body.dataset.status === 'idle' && document.body.textContent.includes('Running it.')).catch(() => false)) ? f : null;
    }, 40000);
    if (!check(!!done, 'the turn ends with its reply, its tokens counted')) return;
    chat = done;
    for (let i = 1; i <= 3; i++) {
      if (i > 1) await sleep(16000);
      await pointerAway(page, chat, until);
      await chat.hover('#ring');
      const box = await until(async () => {
        const b = await chat.evaluate(readBox).catch(() => null);
        return b && b.meter && b.plan.length ? b : null;
      }, 15000, 200);
      const seen = box || await chat.evaluate(readBox).catch(() => null);
      const lines = seen ? seen.lines : [];
      const total = lines.findIndex((l) => /^Total\b/.test(l));
      check(!!box && box.plan.length === 1 && box.plan[0] === want, `hover ${i}: the box over the ring has the work plan's line "${want}"`, seen);
      check(total >= 0 && lines[total + 1] === want, `hover ${i}: the work plan's line comes right under Total`, { total, lines });
      if (i === 1 && box) {
        await shot('cxph1-ring-plan', { features: ['codex ring work plan'], part: EDITOR,
          expect: `A Codex conversation tab whose reply says "Running it."; over the context ring in the row under the message box, its box: the model and the tokens in use, a bar, the context window, In context, Free, Auto-compact at and how far off it is, then This conversation with Input, Cached input, Output, Reasoning and Total, and under Total "${want}", then "Click to compact now."` });
      }
    }
    await pointerAway(page, chat, until);
    await sleep(400);
    await chat.evaluate(() => document.getElementById('infoBtn').click());
    const info = await until(() => chat.evaluate(readInfo).catch(() => null), 10000, 200);
    const labels = (info || []).map((r) => r[0]);
    check(JSON.stringify(labels) === JSON.stringify(SIX), 'the information box keeps its six rows: Session, Process, Project, Transcripts, On disk and Token mode', info);
    check(!labels.includes('Work plan'), 'the work plan is not a row of the information box', info);
    await chat.evaluate(() => { const b = document.getElementById('infoBox'); if (b && !b.hidden) document.getElementById('infoBtn').click(); }).catch(() => {});
  } finally {
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), expected, NOTE };
