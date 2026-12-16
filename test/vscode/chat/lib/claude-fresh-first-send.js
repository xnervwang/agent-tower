// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first Claude Code conversation in a home folder Claude Code has never run in, its first message sent the moment
 * the folder is trusted, for test/vscode/chat/run.js on the stand-in claude program (helper/claude-stand-in.js) with a
 * profile (stand-in-profiles/claude-fresh-first-send.js) whose model runs auto mode. The channel names a new Claude Code
 * folder (CLAUDE_CONFIG_DIR) and a name no conversation used before, so Claude Code keeps no trust of the workspace
 * folder there and no list of models is known for the channel; the program answers initialize only after
 * CLAUDE_STAND_IN_START_MS, so the message goes before it has listed its models. VS Code's modal box asks whether Claude
 * Code trusts the folder (the page's Review trust asks it again when an earlier step answered Don't trust in this
 * window); Trust folder is clicked and the message sent at once.
 *
 * As in Claude Code's panel, the message reaches the program once it is in auto mode, the mode pill says Auto, and no
 * line about auto mode shows over the box, since the conversation has a message. A second new conversation on
 * the channel starts its program in auto mode. The tabs are closed and the channel setting put back at the end.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CHANNEL = 'Stand-in fresh home';
const PROFILE = 'claude-fresh-first-send';
const TRUST = 'Trust this folder in Claude Code?';
const WORD = 'FRESHAUTO';
const AGAIN = 'FRESHAGAIN';
/* How long the program reads nothing after it starts: the message is sent well before it answers initialize. */
const START_MS = 4000;

/* In the page: the mode, whether the line about auto mode shows, whether the line about the folder's trust shows, and
   the conversation's messages and replies. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const mode = document.getElementById('mode');
  const line = document.querySelector('.cl-mode-line');
  const trust = document.querySelector('.trust-line');
  return { mode: mode ? mode.value : '', line: !!line && line.getClientRects().length > 0, untrusted: !!trust && !trust.hidden,
    users: [...document.querySelectorAll('#log .msg.user')].map(text), replies: [...document.querySelectorAll('#log .msg.reply')].map(text) };
}

/* t: { page, call, check, shot, until, frameWith, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, root } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const home = fs.mkdtempSync(path.join(root, 'fresh-home-'));
  const log = path.join(root, 'claude-fresh-first-send.jsonl');
  const entries = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  /* The programs started for a conversation (with --input-format), in the order they started. */
  const starts = () => entries().filter((l) => Array.isArray(l.args) && l.args.includes('--input-format'));
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const opened = [];
  const openNew = async () => {
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
    const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    if (id) opened.push(id);
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    return { id, f };
  };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  await setting('agentTower.chat.claude.channels', [{ name: CHANNEL, program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_CONFIG_DIR: home, CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_STAND_IN_START_MS: String(START_MS) } }]);
  const initial = await call('return vscode.workspace.getConfiguration().get("agentTower.chat.claude.initialPermissionMode");');
  try {
    const { id, f } = await openNew();
    if (!check(!!f, `fresh home: New Claude Code Conversation opens a Claude Code chat tab on the ${CHANNEL} channel`, { id })) return;

    // FS1. Claude Code asks about the folder, and the message goes the moment it is trusted.
    const box = page.locator('.monaco-dialog-box', { hasText: TRUST });
    const asked = await until(async () => {
      if ((await box.count()) > 0) return 'box';
      if ((await f.evaluate(readPage)).untrusted) return 'line';
      return starts().length ? 'started' : null;
    }, 30000, 100);
    if (asked === 'line') {
      await C.tap(f, '.trust-line .trust-review');
      await until(async () => ((await box.count()) > 0) || null, 15000, 100);
    }
    const boxed = (await box.count()) > 0;
    check(boxed, `fresh home: VS Code's modal box asks "${TRUST}" before the program starts`, { asked, initial });
    if (boxed) await box.locator('.monaco-button', { hasText: /^Trust folder$/ }).first().click();
    const sentAt = Date.now();
    const sent = await C.send(f, `Reply with the single word ${WORD}`);
    const reached = await until(() => entries().some((l) => typeof l.received === 'string' && l.received.includes(WORD)) || null, 30000, 200);
    const lines = entries();
    const first = starts()[0] || null;
    const mine = first ? lines.filter((l) => l.pid === first.pid) : [];
    const initAt = (mine.find((l) => typeof l.initAt === 'number') || {}).initAt || 0;
    const at = mine.findIndex((l) => typeof l.received === 'string' && l.received.includes(WORD));
    const modesBefore = mine.slice(0, Math.max(0, at)).filter((l) => typeof l.modeSet === 'string').map((l) => l.modeSet);
    check(sent && !!reached && !!first && !first.args.includes('--permission-mode'),
      'fresh home: the message reaches a program started in its own mode, as no model of the channel was listed yet', { sent, first: first && first.args, initial });
    check(initAt > sentAt, 'fresh home: the message was sent before the program answered initialize', { sentAt, initAt });
    check(at >= 0 && modesBefore[modesBefore.length - 1] === 'auto', 'fresh home: the program was switched to auto mode before it read the message', { modesBefore, mine });

    // FS2. The page says Auto, with no line about auto mode now that the conversation has a message.
    const auto = await until(async () => { const p = await f.evaluate(readPage); return p.mode === 'auto' && p.replies.some((r) => r.includes(WORD)) ? p : null; }, 30000, 200);
    check(!!auto && !auto.line, 'fresh home: the mode pill says Auto once the reply shows, with no line about auto mode over the message box', auto || await f.evaluate(readPage));
    await shot('fresh-first-send-01-auto', { features: ['claude-fresh-first-send'],
      expect: `A Claude Code chat tab with one message, "Reply with the single word ${WORD}", and the reply "${WORD}" under it. At the right of the message box's bottom row the mode pill shows the auto mode icon (an A in a ring) and "Auto". Not: "Manual" in the pill; no line "Auto mode is now the default" at the top of the box; no yellow line saying the folder is not trusted; no VS Code dialog over the window.` });

    // FS3. A conversation opened after it starts its program in auto mode; with the folder trusted, its page starts the
    // program as it opens.
    const had = starts().length;
    const next = await openNew();
    if (check(!!next.f, 'fresh home: a second new conversation opens on the channel', { id: next.id })) {
      const sent2 = await C.send(next.f, `Reply with the single word ${AGAIN}`);
      const started = await until(() => starts()[had] || null, 30000, 200);
      check(sent2 && !!started && started.args.includes('--permission-mode') && started.args[started.args.indexOf('--permission-mode') + 1] === 'auto',
        'fresh home: the next conversation\'s program starts in auto mode', started && started.args);
      const auto2 = await until(async () => { const p = await next.f.evaluate(readPage); return p.mode === 'auto' && p.replies.some((r) => r.includes(AGAIN)) ? p : null; }, 30000, 200);
      check(!!auto2, 'fresh home: and its mode pill says Auto', auto2 || await next.f.evaluate(readPage));
    }
  } finally {
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', opened).catch(() => false);
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
  }
}

module.exports = { run };
