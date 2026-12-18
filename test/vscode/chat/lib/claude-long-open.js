// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a long Claude Code conversation, for test/vscode/chat/run.js on the fake backend: a made-up transcript of
 * TURNS turns of work in the window's folder (lib/cc-compare-data.js long()), with the stand-in claude program
 * (helper/claude-stand-in.js) as the conversation's program, opened in a tab of its own with
 * agentTower.chat.openConversation. Claude Code's panel shows such a conversation about a second after it is asked for;
 * the step passes when the extension's page shows the conversation's last reply within OPEN_MS of the command (2 s, on
 * Windows 2.5 s). The time it took, the limit and the transcript's size are written to <out>/claude-long-open.json.
 */
const fs = require('fs');
const path = require('path');
const data = require('./cc-compare-data');
const kit = require('./t7-bg-kit');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ID = '4d1c7a2e-5b3f-4c6d-8e9a-0b1c2d3e4f5a';
const TURNS = 300;
/* How long the page may take to show the conversation's last reply after the command, by the system it runs on. A
   300-turn conversation's first open in a window took 1.3 to 1.5 s on the Linux test machine (c7a.2xlarge) and 1.7 s
   on the Windows one (Windows Server 2025 on an m7a.2xlarge; 2.1 s in a batch of other steps), and each limit is about
   one and a half times its machine's time, so that a slowdown of a half or more fails on either. Claude Code's panel,
   which shows such a conversation in about a second, is not timed beside it: a window has Claude Code's extension
   only when it runs the cc-compare steps, and agent-logos, which may run in the same window as this, checks that it
   is not installed. */
const OPEN_MS_ON = Object.freeze({ win32: 2500 });
const openMs = (platform = process.platform) => OPEN_MS_ON[platform] || 2000;
const OPEN_MS = openMs();
/* The words of the conversation's last reply, as long() writes it. */
const LAST = `Step ${TURNS} done`;

/* In the page: whether it shows conversation `id` and its log holds the words `last`. */
function showing({ id, last }) {
  const log = document.getElementById('log');
  return document.body.dataset.conversation === id && !!log && log.innerText.includes(last);
}

async function run(t) {
  const { page, call, check, shot, until, folder, home, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const closeAll = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => false);
  const seen = async () => {
    for (const fr of page.frames()) {
      try { if (await fr.evaluate(showing, { id: ID, last: LAST })) return fr; } catch (_) { /* not a page, or not loaded */ }
    }
    return null;
  };
  const file = data.write(home, folder, ID, data.long(ID, folder, Date.now() - 2 * 3600e3, TURNS));
  const observed = { turns: TURNS, bytes: fs.statSync(file).size, records: fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length, ms: -1, limit: OPEN_MS, platform: process.platform };
  try {
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }]);
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    if (!check(!!trust && trust.trusted, 'long-open: the workspace folder is trusted for Claude Code, as Claude Code records it', trust)) return;
    await closeAll();
    const t0 = Date.now();
    await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', ID).catch(() => false);
    const frame = await until(seen, 60000, 100);
    observed.ms = frame ? Date.now() - t0 : -1;
    fs.writeFileSync(path.join(out, 'claude-long-open.json'), `${JSON.stringify(observed, null, 2)}\n`);
    console.log(`  note  claude-long-open: ${TURNS} turns (${observed.records} records, ${observed.bytes} bytes) shown ${observed.ms} ms after the command`);
    check(!!frame && observed.ms <= OPEN_MS, `long-open: a Claude Code conversation of ${TURNS} turns shows its last reply within ${OPEN_MS / 1000} s of being opened`, observed);
    if (frame) {
      await shot('claude-long-open-01-shown', { features: ['claude-long-open'], part: kit.EDITOR,
        expect: `A Claude Code chat tab of a long conversation, scrolled to its end: the last turn's prompt "Step ${TURNS}: tidy module${TURNS}.js and run its tests.", its Read, Edit and Bash rows, and the reply "${LAST}:" with its list and code block as the last row. Not: an empty page, or a page still loading.` });
    }
  } finally {
    await closeAll();
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
  }
}

module.exports = { run, TURNS, OPEN_MS, openMs };
